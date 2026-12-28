// @produto/planos — planos, subscrições e pagamentos (bases Open SaaS
// adaptadas a Angola, 2026-12-28).
//
// O que vem do Open SaaS (wasp-lang/open-saas, MIT): planos com
// entitlements, estado de subscrição sincronizado a partir do provedor
// de pagamento (webhooks podem chegar tarde/repetidos/fora de ordem —
// nunca confiar só no payload), papéis admin/utilizador, e-mails
// transacionais e jobs em fundo. Ver docs/open-saas-adaptacao.md.
//
// O que muda aqui:
//  - A subscrição é do NEGÓCIO, não do utilizador (um dono pode ter
//    vários negócios; o destaque é do negócio na busca).
//  - Stripe não abre conta a empresas baseadas em Angola, por isso o
//    primeiro método é manual: Multicaixa Express / transferência com
//    referência, confirmado pelo admin num clique. A camada de
//    pagamentos é agnóstica: manual hoje, Multicaixa GPO/referência ou
//    Stripe/Polar amanhã entram como adaptadores que produzem os
//    mesmos eventos normalizados.
//  - Grátis é o plano base para sempre (catálogo gratuito para
//    utilizadores e negócios); pago só compra destaque e IA extra,
//    nunca o direito de estar no catálogo.
//
// JS puro, sem dependências: corre no browser (admin/dono), no Worker
// e em Node (testes). Nada aqui fala com rede nem guarda segredos.

const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Planos por defeito. `precoMensalKz: null` = preço ainda por decidir
 * por Samuel (o admin define na tabela `plans`/ecrã de planos; nenhum
 * preço inventado vira cobrança). Limites `null` = sem limite.
 * Os valores de entitlements são o ponto de partida editável no admin,
 * não uma promessa comercial fechada.
 */
export const PLANOS = Object.freeze([
  Object.freeze({
    id: 'gratis',
    nome: 'Grátis',
    descricao: 'Estar no catálogo, aparecer na busca e receber contactos WhatsApp.',
    precoMensalKz: 0,
    periodoDias: null,
    entitlements: Object.freeze({
      maxProdutos: 20,
      maxFotos: 5,
      nivelDestaque: 0, // 0 = ordem normal da busca
      seloDestaque: false,
      iaPro: false, // assistente IA do dono (descrições, respostas)
      iaMensagensMes: 0,
    }),
  }),
  Object.freeze({
    id: 'destaque',
    nome: 'Destaque',
    descricao: 'Anúncio: aparece à frente na busca da categoria/bairro, com selo.',
    precoMensalKz: null,
    periodoDias: 30,
    entitlements: Object.freeze({
      maxProdutos: 100,
      maxFotos: 30,
      nivelDestaque: 1,
      seloDestaque: true,
      iaPro: false,
      iaMensagensMes: 0,
    }),
  }),
  Object.freeze({
    id: 'ia-pro',
    nome: 'IA Pro',
    descricao: 'Destaque máximo + assistente IA do dono (descrições, promoções, respostas).',
    precoMensalKz: null,
    periodoDias: 30,
    entitlements: Object.freeze({
      maxProdutos: null,
      maxFotos: null,
      nivelDestaque: 2,
      seloDestaque: true,
      iaPro: true,
      iaMensagensMes: 500,
    }),
  }),
]);

export const PLANO_GRATIS = PLANOS[0];

/** Estados da subscrição (espelho simplificado dos do Open SaaS). */
export const ESTADOS_SUBSCRICAO = Object.freeze([
  'pendente_pagamento', // criada, à espera de confirmação do pagamento
  'ativa', // paga e dentro do período
  'expirada', // período acabou sem renovação
  'cancelada', // cancelada (pode manter acesso até ao fim do período)
]);

export const ESTADOS_PAGAMENTO = Object.freeze([
  'pendente', 'confirmado', 'recusado', 'expirado', 'reembolsado',
]);

/**
 * Métodos de pagamento conhecidos. `disponivelAgora` diz o que já se
 * pode usar sem contrato novo; os outros são adaptadores futuros e
 * exigem decisão/conta de Samuel (banco/GPO, PSP ou MoR).
 */
export const METODOS_PAGAMENTO = Object.freeze([
  Object.freeze({
    id: 'manual_transferencia', nome: 'Transferência manual',
    disponivelAgora: true, automatico: false,
    requer: 'Conta bancária da empresa; admin confirma pelo comprovativo/extrato.',
  }),
  Object.freeze({
    id: 'manual_multicaixa', nome: 'Multicaixa Express (manual)',
    disponivelAgora: true, automatico: false,
    requer: 'Número Multicaixa Express da empresa; admin confirma a receção.',
  }),
  Object.freeze({
    id: 'multicaixa_gpo', nome: 'Multicaixa Express online (GPO)',
    disponivelAgora: false, automatico: true,
    requer: 'Adesão ao banco (GPO da EMIS) ou PSP; webhook/callback de confirmação.',
  }),
  Object.freeze({
    id: 'multicaixa_referencia', nome: 'Referência Multicaixa',
    disponivelAgora: false, automatico: true,
    requer: 'Entidade pedida ao banco, em regra via intermediário/PSP.',
  }),
  Object.freeze({
    id: 'stripe', nome: 'Stripe (futuro)',
    disponivelAgora: false, automatico: true,
    requer: 'Stripe não lista Angola para contas de empresa; só via entidade noutro país.',
  }),
  Object.freeze({
    id: 'polar', nome: 'Polar (futuro)',
    disponivelAgora: false, automatico: true,
    requer: 'Merchant of record; verificar payout para Angola e taxas antes de decidir.',
  }),
]);

export function obterPlano(planoId, planos = PLANOS) {
  return planos.find((p) => p.id === planoId) ?? PLANO_GRATIS;
}

export function obterMetodo(metodoId) {
  return METODOS_PAGAMENTO.find((m) => m.id === metodoId) ?? null;
}

function paraData(valor) {
  if (valor instanceof Date) return valor;
  if (typeof valor === 'string' || typeof valor === 'number') return new Date(valor);
  return new Date(NaN);
}
const iso = (d) => paraData(d).toISOString();

/**
 * Estado que vale AGORA, calculado das datas (a coluna guardada pode
 * estar atrasada se nenhum job correu): ativa fora do período conta
 * como expirada; cancelada com `cancela_no_fim` mantém acesso até
 * `periodo_fim` (como o cancelAtPeriodEnd do Open SaaS).
 */
export function estadoEfetivo(subscricao, agora = new Date()) {
  if (!subscricao || typeof subscricao !== 'object') return null;
  const agoraMs = paraData(agora).getTime();
  const fimMs = subscricao.periodo_fim ? paraData(subscricao.periodo_fim).getTime() : NaN;
  switch (subscricao.estado) {
    case 'ativa':
      return Number.isFinite(fimMs) && fimMs <= agoraMs ? 'expirada' : 'ativa';
    case 'cancelada':
      return subscricao.cancela_no_fim && Number.isFinite(fimMs) && fimMs > agoraMs
        ? 'ativa' : 'cancelada';
    case 'pendente_pagamento':
    case 'expirada':
      return subscricao.estado;
    default:
      return null;
  }
}

/** Tem direito aos entitlements pagos agora? */
export function temAcessoPago(subscricao, agora = new Date()) {
  return estadoEfetivo(subscricao, agora) === 'ativa'
    && subscricao.plano_id !== 'gratis';
}

/**
 * Entitlements que valem para um negócio: os do plano pago só com
 * subscrição ativa; em qualquer outro estado cai para o grátis
 * (nunca fica sem catálogo por falta de pagamento).
 */
export function entitlementsDe(subscricao, agora = new Date(), planos = PLANOS) {
  if (!temAcessoPago(subscricao, agora)) return { ...PLANO_GRATIS.entitlements };
  return { ...obterPlano(subscricao.plano_id, planos).entitlements };
}

export function podeAdicionar(entitlements, campo, quantidadeAtual) {
  const limite = entitlements?.[campo];
  if (limite === null || limite === undefined) return true; // sem limite
  return Number(quantidadeAtual) < limite;
}
export const podeAdicionarProduto = (e, atual) => podeAdicionar(e, 'maxProdutos', atual);
export const podeAdicionarFoto = (e, atual) => podeAdicionar(e, 'maxFotos', atual);

/** Dias inteiros que faltam para o período acabar (null sem período). */
export function diasRestantes(subscricao, agora = new Date()) {
  const fim = subscricao?.periodo_fim ? paraData(subscricao.periodo_fim).getTime() : NaN;
  if (!Number.isFinite(fim)) return null;
  return Math.ceil((fim - paraData(agora).getTime()) / DIA_MS);
}

/** Subscrição ativa a expirar dentro de N dias (para e-mail de aviso). */
export function aExpirarEm(subscricao, dias = 7, agora = new Date()) {
  if (estadoEfetivo(subscricao, agora) !== 'ativa') return false;
  const restantes = diasRestantes(subscricao, agora);
  return restantes !== null && restantes <= dias;
}

/**
 * Referência de pagamento legível para o dono pôr na descrição da
 * transferência/Multicaixa: PROD-AAAAMMDD-XXXXXX. O sufixo é injetável
 * para testes; em produção vem de aleatório do servidor. A unicidade
 * final é garantida pela constraint unique na base de dados.
 */
export function gerarReferencia(agora = new Date(), sufixo) {
  const d = paraData(agora);
  const data = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const aleatorio = sufixo ?? Math.random().toString(36).slice(2, 8).toUpperCase();
  const limpo = String(aleatorio).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6).padEnd(6, '0');
  return `PROD-${data}-${limpo}`;
}

/**
 * Cria subscrição pendente + pagamento pendente (fluxo manual e base
 * dos automáticos). O valor vem do plano definido pelo admin
 * (`valorKz` explícito ou `plano.precoMensalKz`); sem preço definido
 * recusa — nunca inventa um valor para cobrar.
 */
export function criarSubscricaoPendente({
  businessId, planoId, metodo = 'manual_multicaixa', valorKz,
  agora = new Date(), diasParaPagar = 7, sufixoReferencia, planos = PLANOS,
} = {}) {
  const plano = planos.find((p) => p.id === planoId);
  if (!businessId || typeof businessId !== 'string') {
    return { ok: false, erro: 'Falta o negócio.' };
  }
  if (!plano || plano.id === 'gratis') {
    return { ok: false, erro: 'Escolhe um plano pago (Destaque ou IA Pro).' };
  }
  if (!obterMetodo(metodo)) return { ok: false, erro: 'Método de pagamento desconhecido.' };
  const valor = valorKz ?? plano.precoMensalKz;
  if (!Number.isFinite(valor) || valor <= 0) {
    return { ok: false, erro: 'Preço do plano ainda por definir pelo admin.' };
  }
  const inicio = paraData(agora);
  const referencia = gerarReferencia(inicio, sufixoReferencia);
  return {
    ok: true,
    subscricao: {
      business_id: businessId,
      plano_id: plano.id,
      estado: 'pendente_pagamento',
      metodo_pagamento: metodo,
      periodo_inicio: null,
      periodo_fim: null,
      cancela_no_fim: false,
      created_at: iso(inicio),
    },
    pagamento: {
      business_id: businessId,
      valor_kz: valor,
      moeda: 'AOA',
      metodo,
      estado: 'pendente',
      referencia,
      expira_em: iso(new Date(inicio.getTime() + diasParaPagar * DIA_MS)),
      confirmado_por: null,
      confirmado_em: null,
      created_at: iso(inicio),
    },
  };
}

/**
 * Confirma um pagamento (o clique do admin no fluxo manual; o webhook
 * verificado nos automáticos) e ativa/renova a subscrição. Idempotente:
 * confirmar outra vez o mesmo pagamento não estende o período outra
 * vez (lição do webhook repetido do Open SaaS). Renovação soma o
 * período ao fim atual se ainda estiver ativa, para o dono não perder
 * dias já pagos.
 */
export function confirmarPagamento({
  subscricao, pagamento, agora = new Date(), confirmadoPor = null,
  periodoDias, planos = PLANOS,
} = {}) {
  if (!subscricao || !pagamento) return { ok: false, erro: 'Falta a subscrição ou o pagamento.' };
  if (pagamento.estado === 'confirmado') {
    return { ok: true, jaConfirmado: true, subscricao, pagamento };
  }
  if (pagamento.estado !== 'pendente') {
    return { ok: false, erro: `Pagamento ${pagamento.estado} não pode ser confirmado.` };
  }
  if (!Number.isFinite(pagamento.valor_kz) || pagamento.valor_kz <= 0) {
    return { ok: false, erro: 'Pagamento sem valor válido.' };
  }
  const plano = obterPlano(subscricao.plano_id, planos);
  const dias = periodoDias ?? plano.periodoDias ?? 30;
  const agoraData = paraData(agora);
  const fimAtual = subscricao.periodo_fim ? paraData(subscricao.periodo_fim).getTime() : NaN;
  const base = estadoEfetivo(subscricao, agoraData) === 'ativa' && Number.isFinite(fimAtual)
    ? fimAtual : agoraData.getTime();
  return {
    ok: true,
    jaConfirmado: false,
    pagamento: {
      ...pagamento, estado: 'confirmado',
      confirmado_por: confirmadoPor, confirmado_em: iso(agoraData),
    },
    subscricao: {
      ...subscricao,
      estado: 'ativa',
      cancela_no_fim: false,
      periodo_inicio: subscricao.periodo_inicio && base !== agoraData.getTime()
        ? subscricao.periodo_inicio : iso(agoraData),
      periodo_fim: iso(new Date(base + dias * DIA_MS)),
    },
  };
}

export function recusarPagamento({ pagamento, agora = new Date() } = {}) {
  if (!pagamento || pagamento.estado !== 'pendente') {
    return { ok: false, erro: 'Só um pagamento pendente pode ser recusado.' };
  }
  return { ok: true, pagamento: { ...pagamento, estado: 'recusado', recusado_em: iso(agora) } };
}

/**
 * Cancela: com `noFimDoPeriodo` mantém destaque até `periodo_fim`
 * (padrão, já pagou); sem isso corta já. Expirar é o job diário/admin
 * a fechar subscrições cujo período acabou.
 */
export function cancelarSubscricao(subscricao, { noFimDoPeriodo = true } = {}) {
  if (!subscricao || !['ativa', 'pendente_pagamento'].includes(subscricao.estado)) {
    return { ok: false, erro: 'Esta subscrição não pode ser cancelada.' };
  }
  return {
    ok: true,
    subscricao: {
      ...subscricao, estado: 'cancelada',
      cancela_no_fim: Boolean(noFimDoPeriodo && subscricao.periodo_fim),
    },
  };
}

export function expirarSubscricao(subscricao, agora = new Date()) {
  if (estadoEfetivo(subscricao, agora) !== 'expirada' || subscricao.estado === 'expirada') {
    return { ok: false, erro: 'A subscrição ainda não expirou.' };
  }
  return { ok: true, subscricao: { ...subscricao, estado: 'expirada', cancela_no_fim: false } };
}

/**
 * Evento normalizado de um provedor automático (Multicaixa GPO,
 * referência, Stripe, Polar). O adaptador do provedor tem de verificar
 * a assinatura e reler o estado no provedor ANTES de chamar isto
 * (padrão syncUserSubscription do Open SaaS); aqui só se aplica o
 * evento já verificado, com idempotência por `evento.id`.
 */
export const TIPOS_EVENTO_PROVEDOR = Object.freeze([
  'pagamento.confirmado', 'pagamento.falhado',
  'subscricao.cancelada', 'subscricao.expirada',
]);

export function aplicarEventoProvedor({
  evento, subscricao, pagamento, idsProcessados = [], agora = new Date(), planos = PLANOS,
} = {}) {
  if (!evento?.id || !TIPOS_EVENTO_PROVEDOR.includes(evento.tipo)) {
    return { ok: false, erro: 'Evento de provedor desconhecido.' };
  }
  if (idsProcessados.includes(evento.id)) {
    return { ok: true, duplicado: true, subscricao, pagamento };
  }
  const base = { ok: true, duplicado: false, idsProcessados: [...idsProcessados, evento.id] };
  switch (evento.tipo) {
    case 'pagamento.confirmado': {
      const r = confirmarPagamento({
        subscricao, pagamento, agora, confirmadoPor: evento.provedor ?? 'provedor', planos,
      });
      return r.ok ? { ...base, subscricao: r.subscricao, pagamento: r.pagamento } : r;
    }
    case 'pagamento.falhado':
      return { ...base, subscricao, pagamento: { ...pagamento, estado: 'recusado' } };
    case 'subscricao.cancelada': {
      const r = cancelarSubscricao(subscricao, { noFimDoPeriodo: evento.noFimDoPeriodo !== false });
      return r.ok ? { ...base, subscricao: r.subscricao, pagamento } : r;
    }
    case 'subscricao.expirada':
      return {
        ...base, pagamento,
        subscricao: { ...subscricao, estado: 'expirada', cancela_no_fim: false },
      };
    default:
      return { ok: false, erro: 'Evento de provedor desconhecido.' };
  }
}

/** Instruções de pagamento manual em português simples para o dono. */
export function instrucoesPagamentoManual(pagamento, definicoes = {}) {
  if (!pagamento) return '';
  const valor = formatarKz(pagamento.valor_kz);
  const destino = pagamento.metodo === 'manual_transferencia'
    ? `para o IBAN ${definicoes.iban || '(IBAN por definir nas definições)'}`
    : `para o número Multicaixa Express ${definicoes.multicaixaExpress || '(número por definir nas definições)'}`;
  return `Paga ${valor} ${destino} e escreve a referência ${pagamento.referencia} `
    + 'na descrição. Depois envia o comprovativo; a ativação é feita após confirmação.';
}

export function formatarKz(valor) {
  if (!Number.isFinite(valor)) return '—';
  return `${Math.round(valor).toLocaleString('pt-AO').replace(/\u00a0/g, ' ')} Kz`;
}

/** Resumo para o ecrã do admin: contagens por estado/plano + receita. */
export function resumoPlanos(subscricoes = [], pagamentos = [], agora = new Date()) {
  const porEstado = Object.fromEntries(ESTADOS_SUBSCRICAO.map((e) => [e, 0]));
  const porPlano = {};
  let aExpirar7Dias = 0;
  for (const s of subscricoes) {
    const estado = estadoEfetivo(s, agora);
    if (estado) porEstado[estado] += 1;
    if (estado === 'ativa') porPlano[s.plano_id] = (porPlano[s.plano_id] ?? 0) + 1;
    if (aExpirarEm(s, 7, agora)) aExpirar7Dias += 1;
  }
  const confirmados = pagamentos.filter((p) => p.estado === 'confirmado');
  return {
    porEstado,
    porPlano,
    aExpirar7Dias,
    pagamentosPendentes: pagamentos.filter((p) => p.estado === 'pendente').length,
    receitaConfirmadaKz: confirmados.reduce((soma, p) => soma + (p.valor_kz || 0), 0),
  };
}

/**
 * Dados FICTÍCIOS para o modo demo do admin (marcados na interface,
 * nunca gravados na base real). Datas relativas a `agora` para os
 * estados fazerem sentido em qualquer dia.
 */
export function dadosDemoPlanos(agora = new Date()) {
  const t = paraData(agora).getTime();
  const dia = (n) => iso(new Date(t + n * DIA_MS));
  const subscricoes = [
    {
      id: 'sub-demo-1', business_id: 'neg-1', negocio_nome: 'Mercearia Exemplo (fictício)',
      plano_id: 'destaque', estado: 'ativa', metodo_pagamento: 'manual_multicaixa',
      periodo_inicio: dia(-10), periodo_fim: dia(20), cancela_no_fim: false, is_exemplo: true,
    },
    {
      id: 'sub-demo-2', business_id: 'neg-2', negocio_nome: 'Barbearia Exemplo (fictício)',
      plano_id: 'ia-pro', estado: 'ativa', metodo_pagamento: 'manual_transferencia',
      periodo_inicio: dia(-25), periodo_fim: dia(5), cancela_no_fim: false, is_exemplo: true,
    },
    {
      id: 'sub-demo-3', business_id: 'neg-3', negocio_nome: 'Loja de Telemóveis Exemplo (fictício)',
      plano_id: 'destaque', estado: 'pendente_pagamento', metodo_pagamento: 'manual_multicaixa',
      periodo_inicio: null, periodo_fim: null, cancela_no_fim: false, is_exemplo: true,
    },
    {
      id: 'sub-demo-4', business_id: 'neg-4', negocio_nome: 'Padaria Exemplo (fictício)',
      plano_id: 'destaque', estado: 'expirada', metodo_pagamento: 'manual_transferencia',
      periodo_inicio: dia(-60), periodo_fim: dia(-30), cancela_no_fim: false, is_exemplo: true,
    },
  ];
  const pagamentos = [
    {
      id: 'pag-demo-1', subscription_id: 'sub-demo-1', business_id: 'neg-1',
      negocio_nome: 'Mercearia Exemplo (fictício)', valor_kz: 5000, moeda: 'AOA',
      metodo: 'manual_multicaixa', estado: 'confirmado', referencia: gerarReferencia(new Date(t - 10 * DIA_MS), 'DEMO01'),
      confirmado_em: dia(-10), is_exemplo: true,
    },
    {
      id: 'pag-demo-2', subscription_id: 'sub-demo-2', business_id: 'neg-2',
      negocio_nome: 'Barbearia Exemplo (fictício)', valor_kz: 12000, moeda: 'AOA',
      metodo: 'manual_transferencia', estado: 'confirmado', referencia: gerarReferencia(new Date(t - 25 * DIA_MS), 'DEMO02'),
      confirmado_em: dia(-25), is_exemplo: true,
    },
    {
      id: 'pag-demo-3', subscription_id: 'sub-demo-3', business_id: 'neg-3',
      negocio_nome: 'Loja de Telemóveis Exemplo (fictício)', valor_kz: 5000, moeda: 'AOA',
      metodo: 'manual_multicaixa', estado: 'pendente', referencia: gerarReferencia(agora, 'DEMO03'),
      expira_em: dia(7), is_exemplo: true,
    },
  ];
  // Preços demo só para o ecrã funcionar; os reais são decisão de Samuel.
  const planos = PLANOS.map((p) => ({
    ...p,
    entitlements: { ...p.entitlements },
    precoMensalKz: p.id === 'destaque' ? 5000 : p.id === 'ia-pro' ? 12000 : 0,
    precoDemo: p.id !== 'gratis',
  }));
  return { planos, subscricoes, pagamentos };
}

export * from './roles.js';
