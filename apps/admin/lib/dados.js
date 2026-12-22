// Camada de dados do admin: Supabase REST (com login admin) ou MODO DEMO
// com dados fictícios marcados, guardados só no browser (localStorage),
// para Samuel visualizar sem anon key. A interface é a mesma nos dois.
import { MODO_DEMO, rest } from './supabase.js';
import { transicaoEstado } from '@produto/registo';
import { prioridadesCaptura, MINIMO_PRIVACIDADE } from '@produto/procura';

// v2: buscas demo novas (com datas e repetições) para as prioridades de
// captura aparecerem; estado demo antigo no browser é descartado.
const CHAVE_DEMO = 'produto-admin-demo-v2';

// Dados FICTÍCIOS de demonstração (is_exemplo: true).
const DEMO_INICIAL = {
  categorias: [
    { id: 'cat-alimentar', slug: 'alimentar', name: 'Alimentar' },
    { id: 'cat-beleza', slug: 'beleza', name: 'Beleza' },
    { id: 'cat-telemoveis', slug: 'telemoveis-electronica', name: 'Telemóveis e electrónica' },
  ],
  negocios: [
    { id: 'neg-1', slug: 'mercearia-exemplo', name: 'Mercearia Exemplo (fictício)', category_id: 'cat-alimentar', bairro: 'Sapú 2', cidade: 'Luanda', whatsapp: '+244923000001', status: 'ativo', ativo: true, is_exemplo: true, created_at: '2026-12-20T10:00:00Z' },
    { id: 'neg-2', slug: 'barbearia-exemplo', name: 'Barbearia Exemplo (fictício)', category_id: 'cat-beleza', bairro: 'Kilamba Kiaxi', cidade: 'Luanda', whatsapp: '+244923000002', status: 'ativo', ativo: true, is_exemplo: true, created_at: '2026-12-20T11:00:00Z' },
    { id: 'neg-3', slug: 'loja-telemoveis-exemplo', name: 'Loja de Telemóveis Exemplo (fictício)', category_id: 'cat-telemoveis', bairro: 'Viana', cidade: 'Luanda', whatsapp: '+244923000003', status: 'pendente', ativo: false, is_exemplo: true, created_at: '2026-12-21T08:00:00Z' },
    { id: 'neg-4', slug: 'padaria-exemplo', name: 'Padaria Exemplo (fictício)', category_id: 'cat-alimentar', bairro: 'Cazenga', cidade: 'Luanda', whatsapp: '+244923000004', status: 'pendente', ativo: false, is_exemplo: true, created_at: '2026-12-21T09:00:00Z' },
  ],
  produtos: [
    { id: 'prod-1', business_id: 'neg-1', name: 'Arroz branco 1 kg (fictício)', tipo: 'produto', price_kz: 750, stock: 40, unidade: 'kg', ativo: true, is_exemplo: true },
    { id: 'prod-2', business_id: 'neg-2', name: 'Corte de cabelo (fictício)', tipo: 'servico', price_kz: 2000, stock: null, unidade: null, ativo: true, is_exemplo: true },
    { id: 'prod-3', business_id: 'neg-3', name: 'Samsung A14 usado (fictício)', tipo: 'produto', price_kz: 85000, stock: 2, unidade: null, ativo: false, is_exemplo: true },
  ],
  // Buscas FICTÍCIAS: com resposta (arroz), sem resposta repetida
  // (gerador, telemóvel em Viana, corte no Cazenga) e raras que o limiar
  // de privacidade esconde (painel solar ×2, remédio ×1).
  buscas: [
    { query: 'arroz 1 kg 750 kz', resultados: 3, created_at: '2026-12-20T09:00:00Z' },
    { query: 'arroz', resultados: 5, created_at: '2026-12-20T10:00:00Z' },
    { query: 'arroz', resultados: 4, created_at: '2026-12-20T11:00:00Z' },
    { query: 'arroz', resultados: 6, created_at: '2026-12-21T08:00:00Z' },
    { query: 'gerador silencioso', resultados: 0, created_at: '2026-12-19T15:00:00Z' },
    { query: 'gerador silencioso', resultados: 0, created_at: '2026-12-20T15:00:00Z' },
    { query: 'gerador silencioso', resultados: 0, created_at: '2026-12-20T18:00:00Z' },
    { query: 'gerador silencioso', resultados: 0, created_at: '2026-12-21T07:00:00Z' },
    { query: 'celular samsung barato em Viana', resultados: 0, created_at: '2026-12-20T12:00:00Z' },
    { query: 'celular samsung em Viana', resultados: 0, created_at: '2026-12-20T16:00:00Z' },
    { query: 'telemovel samsung em Viana', resultados: 1, created_at: '2026-12-21T09:00:00Z' },
    { query: 'fone samsung na Viana', resultados: 0, created_at: '2026-12-21T10:00:00Z' },
    { query: 'corte de cabelo no Cazenga', resultados: 0, created_at: '2026-12-19T10:00:00Z' },
    { query: 'corte de cabelo no Cazenga', resultados: 0, created_at: '2026-12-20T10:30:00Z' },
    { query: 'corte cabelo no Cazenga', resultados: 0, created_at: '2026-12-21T11:00:00Z' },
    { query: 'sapatilhas', resultados: 2, created_at: '2026-12-18T14:00:00Z' },
    { query: 'sapatilhas', resultados: 2, created_at: '2026-12-19T14:00:00Z' },
    { query: 'tenis', resultados: 1, created_at: '2026-12-20T14:00:00Z' },
    { query: 'painel solar 200w', resultados: 0, created_at: '2026-12-20T13:00:00Z' },
    { query: 'painel solar 200w', resultados: 0, created_at: '2026-12-21T13:00:00Z' },
    { query: 'remedio para dor', resultados: 0, created_at: '2026-12-21T12:00:00Z' },
  ],
};

function lerDemo() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CHAVE_DEMO));
    if (guardado?.negocios) return guardado;
  } catch { /* primeira vez */ }
  return structuredClone(DEMO_INICIAL);
}
function gravarDemo(estado) {
  localStorage.setItem(CHAVE_DEMO, JSON.stringify(estado));
}
const novoId = () => `demo-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

// ---------- Negócios ----------
export async function listarNegocios() {
  if (MODO_DEMO) return lerDemo().negocios;
  return rest('businesses?select=*&order=created_at.desc');
}

export async function guardarNegocio(negocio) {
  if (MODO_DEMO) {
    const estado = lerDemo();
    if (negocio.id) {
      estado.negocios = estado.negocios.map((n) => (n.id === negocio.id ? { ...n, ...negocio } : n));
    } else {
      estado.negocios.unshift({
        ...negocio, id: novoId(), status: 'pendente', ativo: false,
        is_exemplo: true, created_at: new Date().toISOString(),
      });
    }
    gravarDemo(estado);
    return;
  }
  const { id, ...campos } = negocio;
  if (id) await rest(`businesses?id=eq.${id}`, { metodo: 'PATCH', corpo: campos });
  else await rest('businesses', { metodo: 'POST', corpo: campos });
}

// aprovar | recusar | suspender | reativar | reavaliar (packages/registo)
export async function moderarNegocio(negocio, acao, motivo) {
  const { ok, estado: novoEstado, erro } = transicaoEstado(negocio.status, acao);
  if (!ok) throw new Error(erro);
  const campos = {
    status: novoEstado,
    ativo: novoEstado === 'ativo',
    motivo_recusa: acao === 'recusar' ? (motivo || null) : null,
  };
  if (MODO_DEMO) {
    const estado = lerDemo();
    estado.negocios = estado.negocios.map((n) => (n.id === negocio.id ? { ...n, ...campos } : n));
    gravarDemo(estado);
    return;
  }
  await rest(`businesses?id=eq.${negocio.id}`, { metodo: 'PATCH', corpo: campos });
}

// ---------- Produtos ----------
export async function listarProdutos() {
  if (MODO_DEMO) return lerDemo().produtos;
  return rest('products?select=*&order=created_at.desc');
}

export async function guardarProduto(produto) {
  if (MODO_DEMO) {
    const estado = lerDemo();
    if (produto.id) {
      estado.produtos = estado.produtos.map((p) => (p.id === produto.id ? { ...p, ...produto } : p));
    } else {
      estado.produtos.unshift({ ...produto, id: novoId(), is_exemplo: true });
    }
    gravarDemo(estado);
    return;
  }
  const { id, ...campos } = produto;
  if (id) await rest(`products?id=eq.${id}`, { metodo: 'PATCH', corpo: campos });
  else await rest('products', { metodo: 'POST', corpo: campos });
}

// ---------- Categorias ----------
export async function listarCategorias() {
  if (MODO_DEMO) return lerDemo().categorias;
  return rest('categories?select=*&order=name');
}

export async function guardarCategoria(categoria) {
  if (MODO_DEMO) {
    const estado = lerDemo();
    if (categoria.id) {
      estado.categorias = estado.categorias.map((c) => (c.id === categoria.id ? { ...c, ...categoria } : c));
    } else {
      estado.categorias.push({ ...categoria, id: novoId() });
    }
    gravarDemo(estado);
    return;
  }
  const { id, ...campos } = categoria;
  if (id) await rest(`categories?id=eq.${id}`, { metodo: 'PATCH', corpo: campos });
  else await rest('categories', { metodo: 'POST', corpo: campos });
}

// ---------- Estatísticas de busca ----------
export async function estatisticasBusca() {
  const buscas = MODO_DEMO
    ? lerDemo().buscas
    : await rest('search_history?select=query,resultados,created_at&order=created_at.desc&limit=1000');
  const porConsulta = new Map();
  for (const b of buscas) {
    const chave = b.query.trim().toLowerCase();
    const atual = porConsulta.get(chave) ?? { query: chave, vezes: 0, semResultado: 0 };
    atual.vezes += 1;
    if (!b.resultados) atual.semResultado += 1;
    porConsulta.set(chave, atual);
  }
  const todas = [...porConsulta.values()];
  return {
    total: buscas.length,
    // Mesmo limiar de privacidade das prioridades: consulta rara (que pode
    // identificar quem procurou) não aparece nem na lista de frequentes.
    frequentes: [...todas].filter((c) => c.vezes >= MINIMO_PRIVACIDADE)
      .sort((a, b) => b.vezes - a.vezes).slice(0, 10),
    // Procura sem resposta → prioridades de captura (packages/procura):
    // só agregados por termo normalizado/categoria/bairro, nunca
    // consultas individuais. Em demo são as buscas fictícias acima.
    procura: prioridadesCaptura(buscas),
  };
}
