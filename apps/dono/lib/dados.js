// Camada de dados da área do dono: Supabase REST (com login do dono,
// RLS owner_id = auth.uid()) ou MODO DEMO com dados fictícios marcados,
// guardados só no browser (localStorage), para Samuel visualizar sem
// anon key. A interface é a mesma nos dois modos; a lógica de
// isolamento/payloads vive em @produto/dono (testada).
import { MODO_DEMO, rest, meuId } from './supabase.js';
import { metricasDoNegocio, eventosDemoMetricas } from '@produto/metricas';
import {
  DONO_DEMO_ID, estadoDemoInicial, negociosDoDono, negocioDoDono,
  produtosDoNegocio, payloadEdicaoNegocio, payloadNovoNegocio,
  payloadProduto, demoGuardarNegocio, demoCriarNegocio,
  demoGuardarProduto, demoApagarProduto,
} from '@produto/dono';

const CHAVE_DEMO = 'produto-dono-demo-v1';
const novoId = () => `demo-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

function lerDemo() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CHAVE_DEMO));
    if (guardado?.negocios && guardado?.produtos) return guardado;
  } catch { /* primeira vez */ }
  return estadoDemoInicial();
}
function gravarDemo(estado) {
  localStorage.setItem(CHAVE_DEMO, JSON.stringify(estado));
}

async function exigirMeuId() {
  const id = await meuId();
  if (!id) throw new Error('Sessão expirada. Entra outra vez.');
  return id;
}

// ---------- Negócios do dono ----------
export async function listarMeusNegocios() {
  if (MODO_DEMO) return negociosDoDono(lerDemo().negocios, DONO_DEMO_ID);
  const uid = await exigirMeuId();
  // Filtro explícito + RLS ("dono le o seu negocio"): só os meus.
  return rest(`businesses?select=*&owner_id=eq.${uid}&order=created_at.desc`);
}

export async function obterMeuNegocio(negocioId) {
  if (MODO_DEMO) return negocioDoDono(lerDemo().negocios, DONO_DEMO_ID, negocioId);
  const uid = await exigirMeuId();
  const linhas = await rest(
    `businesses?select=*&id=eq.${encodeURIComponent(negocioId)}&owner_id=eq.${uid}`);
  return linhas?.[0] ?? null;
}

// dados já validados por validarEdicaoNegocio (@produto/dono).
export async function guardarMeuNegocio(negocioId, dados) {
  const payload = payloadEdicaoNegocio(dados); // sem campos de moderação
  if (MODO_DEMO) {
    gravarDemo(demoGuardarNegocio(lerDemo(), DONO_DEMO_ID, negocioId, payload));
    return;
  }
  const uid = await exigirMeuId();
  const linhas = await rest(
    `businesses?id=eq.${encodeURIComponent(negocioId)}&owner_id=eq.${uid}`,
    { metodo: 'PATCH', corpo: payload });
  if (!linhas?.length) throw new Error('Este negócio não é teu ou já não existe.');
}

// dados de validarNovoNegocio; nasce pendente (trigger), admin aprova.
export async function criarMeuNegocio(dados, categoriaId) {
  if (MODO_DEMO) {
    const { estado, negocio } = demoCriarNegocio(
      lerDemo(), DONO_DEMO_ID, dados, categoriaId, novoId());
    gravarDemo(estado);
    return negocio;
  }
  const uid = await exigirMeuId();
  const linhas = await rest('businesses', {
    metodo: 'POST', corpo: payloadNovoNegocio(dados, uid, categoriaId),
  });
  const negocio = linhas?.[0] ?? null;
  // NIF vai para business_private (sem leitura pública; RLS do dono).
  if (negocio && dados.nif) {
    await rest('business_private', {
      metodo: 'POST', corpo: { business_id: negocio.id, nif: dados.nif },
    });
  }
  return negocio;
}

// ---------- Produtos/serviços ----------
export async function listarProdutosDoNegocio(negocioId) {
  if (MODO_DEMO) {
    const estado = lerDemo();
    if (!negocioDoDono(estado.negocios, DONO_DEMO_ID, negocioId)) return [];
    return produtosDoNegocio(estado.produtos, negocioId);
  }
  // RLS "dono gere produtos": só produtos de negócios meus.
  return rest(`products?select=*&business_id=eq.${encodeURIComponent(negocioId)}&order=created_at.desc`);
}

// dados de validarProdutoDono; produtoId null = criar.
export async function guardarProduto(produtoId, negocioId, dados) {
  if (MODO_DEMO) {
    gravarDemo(demoGuardarProduto(
      lerDemo(), DONO_DEMO_ID, produtoId, negocioId, dados, novoId()));
    return;
  }
  const payload = payloadProduto(dados, negocioId);
  if (produtoId) {
    const linhas = await rest(
      `products?id=eq.${encodeURIComponent(produtoId)}&business_id=eq.${encodeURIComponent(negocioId)}`,
      { metodo: 'PATCH', corpo: payload });
    if (!linhas?.length) throw new Error('Este produto não é teu ou já não existe.');
  } else {
    await rest('products', { metodo: 'POST', corpo: payload });
  }
}

export async function apagarProduto(produtoId, negocioId) {
  if (MODO_DEMO) {
    gravarDemo(demoApagarProduto(lerDemo(), DONO_DEMO_ID, produtoId));
    return;
  }
  const linhas = await rest(
    `products?id=eq.${encodeURIComponent(produtoId)}&business_id=eq.${encodeURIComponent(negocioId)}`,
    { metodo: 'DELETE' });
  if (!linhas?.length) throw new Error('Este produto não é teu ou já não existe.');
}

// ---------- Categorias (leitura pública) ----------
export async function listarCategorias() {
  if (MODO_DEMO) return lerDemo().categorias;
  return rest('categories?select=*&order=name');
}

// ---------- Métricas do negócio (US-012/US-013) ----------
// Contactos WhatsApp + visualizações dos últimos 7/30 dias, agregados
// por @produto/metricas. Sem dados pessoais: os eventos são só
// {business_id, tipo, created_at} (migração 0005). Em modo real lê com
// a sessão do dono — a RLS só deixa ver eventos dos negócios dele.
export async function listarMetricasDoNegocio(negocioId) {
  if (MODO_DEMO) {
    // Isolamento como o resto: negócio de outro dono não tem métricas aqui.
    if (!negocioDoDono(lerDemo().negocios, DONO_DEMO_ID, negocioId)) return null;
    return metricasDoNegocio(eventosDemoMetricas([negocioId]), negocioId);
  }
  const desde = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const eventos = await rest(
    `business_events?select=business_id,tipo,created_at`
    + `&business_id=eq.${encodeURIComponent(negocioId)}`
    + `&created_at=gte.${encodeURIComponent(desde)}`
    + `&order=created_at.desc&limit=10000`);
  return metricasDoNegocio(eventos ?? [], negocioId);
}
