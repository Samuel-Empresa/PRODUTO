// Camada de dados da área do gerente: SÓ LEITURA (modelo de Samuel,
// 2026-12-28). Quem gere é a equipa interna no Payload; o gerente
// visualiza o seu negócio/produtos/estado/métricas e pede alterações.
// Não há funções de escrita aqui — qualquer tentativa antiga cai em
// bloquearEscritaGerente (@produto/dono). A RLS/trigger do Supabase
// continuam como estão (isolamento owner_id, anti-auto-aprovação).
import { MODO_DEMO, rest, meuId } from './supabase.js';
import { metricasDoNegocio, eventosDemoMetricas } from '@produto/metricas';
import {
  DONO_DEMO_ID, estadoDemoInicial, negociosDoDono, negocioDoDono,
  produtosDoNegocio, bloquearEscritaGerente,
} from '@produto/dono';

const CHAVE_DEMO = 'produto-dono-demo-v1';

function lerDemo() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CHAVE_DEMO));
    if (guardado?.negocios && guardado?.produtos) return guardado;
  } catch { /* primeira vez */ }
  return estadoDemoInicial();
}

async function exigirMeuId() {
  const id = await meuId();
  if (!id) throw new Error('Sessão expirada. Entra outra vez.');
  return id;
}

// ---------- Negócios do gerente (leitura) ----------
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

// ---------- Produtos/serviços (leitura) ----------
export async function listarProdutosDoNegocio(negocioId) {
  if (MODO_DEMO) {
    const estado = lerDemo();
    if (!negocioDoDono(estado.negocios, DONO_DEMO_ID, negocioId)) return [];
    return produtosDoNegocio(estado.produtos, negocioId);
  }
  return rest(`products?select=*&business_id=eq.${encodeURIComponent(negocioId)}&order=created_at.desc`);
}

// ---------- Categorias (leitura pública) ----------
export async function listarCategorias() {
  if (MODO_DEMO) return lerDemo().categorias;
  return rest('categories?select=*&order=name');
}

// ---------- Métricas do negócio (leitura) ----------
export async function listarMetricasDoNegocio(negocioId) {
  if (MODO_DEMO) {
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

// ---------- Escrita: bloqueada (gerente só visualiza) ----------
// Mantidas para qualquer chamada antiga falhar com mensagem clara.
export async function guardarMeuNegocio() { bloquearEscritaGerente(); }
export async function criarMeuNegocio() { bloquearEscritaGerente(); }
export async function guardarProduto() { bloquearEscritaGerente(); }
export async function apagarProduto() { bloquearEscritaGerente(); }
