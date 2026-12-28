// @produto/emails — e-mails transacionais PT + fila outbox.
//
// Base Open SaaS: e-mail transacional por provedor (lá SendGrid/
// Mailgun/SMTP via Wasp). Aqui ainda não há provedor pago nem domínio
// próprio, por isso:
//  - Templates em português simples, renderizados por lista branca de
//    campos (nunca NIF/alvará/telefone de terceiros num e-mail).
//  - Outbox: a mensagem nasce na base (email_outbox, migração 0008) na
//    mesma transação do facto que a causou; um job/worker processa a
//    fila com retry e backoff. Se o provedor falhar, o facto (ex.:
//    pagamento confirmado) não se perde nem se repete.
//  - Provedor injetável: { nome, enviar({para, assunto, texto, html}) }.
//    Agora só o modo log local (desenvolvimento/demo, não envia nada);
//    Resend/SMTP entram depois sem mudar templates nem fila — decisão
//    e conta de Samuel (precisa de domínio verificado para não cair
//    em spam).
//
// JS puro, sem dependências, sem rede, sem segredos.

export const TIPOS_EMAIL = Object.freeze([
  'boas_vindas_dono',
  'negocio_aprovado',
  'negocio_recusado',
  'pagamento_pendente',
  'pagamento_confirmado',
  'subscricao_a_expirar',
]);

export const ROTULOS_EMAIL = Object.freeze({
  boas_vindas_dono: 'Boas-vindas ao dono',
  negocio_aprovado: 'Negócio aprovado',
  negocio_recusado: 'Negócio não aprovado',
  pagamento_pendente: 'Pagamento pendente (instruções)',
  pagamento_confirmado: 'Pagamento confirmado',
  subscricao_a_expirar: 'Subscrição a expirar',
});

function escaparHtml(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function formatarKz(valor) {
  if (!Number.isFinite(valor)) return '—';
  return `${Math.round(valor).toLocaleString('pt-AO').replace(/\u00a0/g, ' ')} Kz`;
}

/** Data legível no dia de Luanda: "20 de janeiro de 2027". */
export function formatarDataLuanda(valor) {
  const d = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-AO', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Luanda',
  }).format(d);
}

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// Cada template lê SÓ os campos listados (lista branca): campos extra
// que venham no objeto (nif, alvara, telefone…) nunca chegam ao e-mail.
const TEMPLATES = {
  boas_vindas_dono: {
    campos: ['nomeDono', 'nomeNegocio'],
    obrigatorios: ['nomeNegocio'],
    assunto: () => 'Bem-vindo! O teu negócio foi registado',
    corpo: (d) => [
      `Olá${d.nomeDono ? ` ${d.nomeDono}` : ''},`,
      `O registo de "${d.nomeNegocio}" foi recebido e está em análise. `
        + 'Assim que for aprovado, passa a aparecer na busca e avisamos-te por e-mail.',
      'Entretanto, confirma o WhatsApp e os produtos na tua área de dono.',
    ],
  },
  negocio_aprovado: {
    campos: ['nomeDono', 'nomeNegocio'],
    obrigatorios: ['nomeNegocio'],
    assunto: (d) => `"${d.nomeNegocio}" já está visível na plataforma`,
    corpo: (d) => [
      `Olá${d.nomeDono ? ` ${d.nomeDono}` : ''},`,
      `Boas notícias: "${d.nomeNegocio}" foi aprovado e já aparece na busca. `
        + 'Quem procurar vai poder ver os teus produtos e falar contigo no WhatsApp.',
      'Mantém preços e stock atualizados na tua área de dono.',
    ],
  },
  negocio_recusado: {
    campos: ['nomeDono', 'nomeNegocio', 'motivo'],
    obrigatorios: ['nomeNegocio'],
    assunto: (d) => `Sobre o registo de "${d.nomeNegocio}"`,
    corpo: (d) => [
      `Olá${d.nomeDono ? ` ${d.nomeDono}` : ''},`,
      `O registo de "${d.nomeNegocio}" ainda não foi aprovado.`,
      d.motivo ? `Motivo: ${d.motivo}` : 'Corrige os dados em falta e volta a enviar.',
      'Depois de corrigir, o negócio volta para análise.',
    ],
  },
  pagamento_pendente: {
    campos: ['nomeNegocio', 'planoNome', 'valorKz', 'referencia', 'instrucoes'],
    obrigatorios: ['nomeNegocio', 'referencia'],
    assunto: (d) => `Pagamento pendente — ${d.planoNome || 'plano'} para "${d.nomeNegocio}"`,
    corpo: (d) => [
      `Para ativar o plano ${d.planoNome || ''} de "${d.nomeNegocio}", `
        + `paga ${formatarKz(d.valorKz)} com a referência ${d.referencia}.`,
      d.instrucoes || 'Usa a referência na descrição do pagamento e envia o comprovativo.',
      'A ativação é feita após a confirmação do pagamento.',
    ],
  },
  pagamento_confirmado: {
    campos: ['nomeNegocio', 'planoNome', 'valorKz', 'referencia', 'validoAte'],
    obrigatorios: ['nomeNegocio'],
    assunto: (d) => `Pagamento confirmado — ${d.planoNome || 'plano'} ativo`,
    corpo: (d) => [
      `Recebemos o pagamento de ${formatarKz(d.valorKz)}`
        + `${d.referencia ? ` (referência ${d.referencia})` : ''} `
        + `para "${d.nomeNegocio}".`,
      `O plano ${d.planoNome || ''} está ativo${d.validoAte ? ` até ${formatarDataLuanda(d.validoAte)}` : ''}.`,
      'Obrigado por fazeres parte da plataforma.',
    ],
  },
  subscricao_a_expirar: {
    campos: ['nomeNegocio', 'planoNome', 'validoAte', 'diasRestantes'],
    obrigatorios: ['nomeNegocio'],
    assunto: (d) => `O plano ${d.planoNome || ''} de "${d.nomeNegocio}" está a terminar`,
    corpo: (d) => [
      `O plano ${d.planoNome || ''} de "${d.nomeNegocio}" termina`
        + `${d.validoAte ? ` a ${formatarDataLuanda(d.validoAte)}` : ''}`
        + `${Number.isFinite(d.diasRestantes) ? ` (faltam ${d.diasRestantes} dias)` : ''}.`,
      'Renova para manteres o destaque. Sem renovação, o negócio continua '
        + 'no catálogo no plano Grátis — não desaparece da busca.',
    ],
  },
};

/**
 * Renderiza um template: { ok, assunto, texto, html } ou { ok:false,
 * erro }. HTML simples com escape de todos os valores do utilizador.
 */
export function renderizarEmail(tipo, dados = {}, { nomePlataforma = 'PRODUTO' } = {}) {
  const template = TEMPLATES[tipo];
  if (!template) return { ok: false, erro: `Template desconhecido: ${tipo}` };
  const limpos = {};
  for (const campo of template.campos) {
    limpos[campo] = typeof dados[campo] === 'number' ? dados[campo] : texto(dados[campo]);
  }
  for (const campo of template.obrigatorios) {
    if (!limpos[campo]) return { ok: false, erro: `Falta o campo "${campo}" para o e-mail ${tipo}.` };
  }
  const paragrafos = template.corpo(limpos).filter(Boolean);
  const assinatura = `— Equipa ${nomePlataforma}`;
  return {
    ok: true,
    tipo,
    assunto: template.assunto(limpos),
    texto: [...paragrafos, assinatura].join('\n\n'),
    html: [...paragrafos, assinatura]
      .map((p) => `<p>${escaparHtml(p)}</p>`).join('\n'),
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const emailValido = (email) => typeof email === 'string' && EMAIL_RE.test(email.trim());

/**
 * Cria a linha da outbox (formato da tabela email_outbox). A chave de
 * idempotência é estável por facto (tipo + destinatário + referência
 * do facto), para o mesmo acontecimento nunca gerar dois e-mails.
 */
export function criarMensagemOutbox({
  tipo, para, dados = {}, businessId = null, referenciaFato = '',
  agora = new Date(), nomePlataforma,
} = {}) {
  if (!emailValido(para)) return { ok: false, erro: 'E-mail do destinatário inválido.' };
  const render = renderizarEmail(tipo, dados, { nomePlataforma });
  if (!render.ok) return render;
  const destinatario = para.trim().toLowerCase();
  return {
    ok: true,
    mensagem: {
      tipo,
      destinatario,
      business_id: businessId,
      assunto: render.assunto,
      corpo_texto: render.texto,
      corpo_html: render.html,
      estado: 'pendente',
      tentativas: 0,
      proxima_tentativa_em: new Date(agora).toISOString(),
      enviado_em: null,
      ultimo_erro: null,
      chave_idempotencia: `${tipo}:${destinatario}:${referenciaFato || dados.referencia || ''}`,
      created_at: new Date(agora).toISOString(),
    },
  };
}

/** Backoff entre tentativas: 5, 10, 20, 40… minutos, teto 6 horas. */
export function minutosBackoff(tentativas) {
  return Math.min(5 * 2 ** Math.max(0, tentativas - 1), 360);
}

/**
 * Processa a fila com um provedor injetado. Não muta as mensagens de
 * entrada. Falha do provedor agenda nova tentativa; ao fim de
 * `maxTentativas` fica 'falhado' para o admin ver no ecrã de e-mails
 * (nunca desaparece em silêncio).
 */
export async function processarOutbox(mensagens = [], provedor, {
  agora = new Date(), maxTentativas = 5, limite = 50,
} = {}) {
  if (!provedor || typeof provedor.enviar !== 'function') {
    return { ok: false, erro: 'Provedor de e-mail não configurado.', mensagens, resumo: null };
  }
  const agoraMs = new Date(agora).getTime();
  const resultado = [];
  const resumo = { enviados: 0, reagendados: 0, falhados: 0, ignorados: 0 };
  let processadas = 0;
  for (const m of mensagens) {
    const devida = m.estado === 'pendente'
      && new Date(m.proxima_tentativa_em ?? m.created_at).getTime() <= agoraMs;
    if (!devida || processadas >= limite) {
      if (m.estado === 'pendente') resumo.ignorados += 1;
      resultado.push(m);
      continue;
    }
    processadas += 1;
    try {
      const envio = await provedor.enviar({
        para: m.destinatario, assunto: m.assunto,
        texto: m.corpo_texto, html: m.corpo_html,
      });
      resumo.enviados += 1;
      resultado.push({
        ...m, estado: 'enviado', tentativas: m.tentativas + 1,
        enviado_em: new Date(agoraMs).toISOString(), ultimo_erro: null,
        id_externo: envio?.idExterno ?? null,
      });
    } catch (erro) {
      const tentativas = m.tentativas + 1;
      const mensagemErro = String(erro?.message ?? erro).slice(0, 300);
      if (tentativas >= maxTentativas) {
        resumo.falhados += 1;
        resultado.push({ ...m, estado: 'falhado', tentativas, ultimo_erro: mensagemErro });
      } else {
        resumo.reagendados += 1;
        resultado.push({
          ...m, tentativas, ultimo_erro: mensagemErro,
          proxima_tentativa_em: new Date(agoraMs + minutosBackoff(tentativas) * 60000).toISOString(),
        });
      }
    }
  }
  return { ok: true, mensagens: resultado, resumo };
}

/**
 * Provedor de desenvolvimento/demo: regista em memória (e opcionalmente
 * no log) e NÃO envia nada. É o modo até Samuel escolher provedor e
 * ter domínio verificado.
 */
export function criarProvedorLog({ registar } = {}) {
  const enviados = [];
  return {
    nome: 'log-local',
    enviados,
    async enviar(mensagem) {
      enviados.push({ ...mensagem });
      registar?.(`[email log] para=${mensagem.para} assunto="${mensagem.assunto}"`);
      return { idExterno: `log-${enviados.length}` };
    },
  };
}

/** Provedor futuro ainda sem conta/chave: falha alto e claro. */
export function criarProvedorNaoConfigurado(nome = 'resend') {
  return {
    nome,
    async enviar() {
      throw new Error(`Provedor de e-mail "${nome}" ainda não configurado (conta/chave/domínio por decidir).`);
    },
  };
}

/** Mensagens FICTÍCIAS para o ecrã demo de e-mails do admin. */
export function dadosDemoEmails(agora = new Date()) {
  const amostras = [
    ['boas_vindas_dono', 'dono.exemplo@exemplo.ao',
      { nomeDono: 'Exemplo', nomeNegocio: 'Mercearia Exemplo (fictício)' }],
    ['negocio_aprovado', 'dono.exemplo@exemplo.ao',
      { nomeNegocio: 'Mercearia Exemplo (fictício)' }],
    ['pagamento_confirmado', 'dono.exemplo@exemplo.ao',
      {
        nomeNegocio: 'Mercearia Exemplo (fictício)', planoNome: 'Destaque',
        valorKz: 5000, referencia: 'PROD-DEMO-01',
        validoAte: new Date(new Date(agora).getTime() + 20 * 86400000).toISOString(),
      }],
    ['subscricao_a_expirar', 'barbearia.exemplo@exemplo.ao',
      {
        nomeNegocio: 'Barbearia Exemplo (fictício)', planoNome: 'IA Pro',
        diasRestantes: 5,
        validoAte: new Date(new Date(agora).getTime() + 5 * 86400000).toISOString(),
      }],
  ];
  return amostras.map(([tipo, para, dados], i) => {
    const { mensagem } = criarMensagemOutbox({
      tipo, para, dados, agora, referenciaFato: `demo-${i + 1}`,
    });
    return {
      ...mensagem, id: `email-demo-${i + 1}`, is_exemplo: true,
      estado: i < 2 ? 'enviado' : 'pendente',
      tentativas: i < 2 ? 1 : 0,
      enviado_em: i < 2 ? new Date(agora).toISOString() : null,
    };
  });
}
