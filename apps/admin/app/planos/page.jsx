'use client';
// Gestão sem código (bases Open SaaS adaptadas): planos/preços,
// subscrições, pagamentos manuais (confirmar Multicaixa/transferência
// num clique), utilizadores/papéis, e-mails e definições — em
// português simples, sobre packages/planos + packages/emails.
//
// Modo demo (sem variáveis Supabase): tudo funciona com dados
// FICTÍCIOS guardados só neste browser. Modo real: lê/grava
// plans/subscriptions/payments/email_outbox via REST com a sessão do
// admin (RLS da migração 0008; até ela ser aplicada, mostra o erro
// sem partir o resto). Utilizadores/papéis e definições ainda são
// locais/demo mesmo em modo real — ver docs/open-saas-adaptacao.md.
import { useEffect, useMemo, useState } from 'react';
import { MODO_DEMO, rest } from '../../lib/supabase.js';
import {
  dadosDemoPlanos, resumoPlanos, estadoEfetivo, diasRestantes,
  confirmarPagamento, recusarPagamento, cancelarSubscricao,
  formatarKz, obterPlano, METODOS_PAGAMENTO, ROTULOS_PAPEL,
} from '@produto/planos';
import {
  TIPOS_EMAIL, ROTULOS_EMAIL, renderizarEmail, dadosDemoEmails,
  processarOutbox, criarProvedorLog,
} from '@produto/emails';

const CHAVE_DEMO = 'produto-admin-planos-demo-v1';
const SEPARADORES = [
  ['planos', 'Planos e preços'],
  ['subscricoes', 'Subscrições'],
  ['pagamentos', 'Pagamentos'],
  ['utilizadores', 'Utilizadores e papéis'],
  ['emails', 'E-mails'],
  ['definicoes', 'Definições'],
];
const ROTULO_ESTADO = {
  pendente_pagamento: 'À espera de pagamento', ativa: 'Ativa',
  expirada: 'Expirada', cancelada: 'Cancelada',
  pendente: 'Pendente', confirmado: 'Confirmado', recusado: 'Recusado',
  enviado: 'Enviado', falhado: 'Falhado',
};
const dia = (iso) => (iso ? iso.slice(0, 10) : '—');
const nomeMetodo = (id) => METODOS_PAGAMENTO.find((m) => m.id === id)?.nome ?? id;

function estadoInicial() {
  const demo = dadosDemoPlanos();
  return {
    ...demo,
    emails: dadosDemoEmails(),
    utilizadores: [
      { id: 'util-demo-1', email: 'admin@exemplo.ao', papel: 'admin', is_exemplo: true },
      { id: 'util-demo-2', email: 'moderador@exemplo.ao', papel: 'moderador', is_exemplo: true },
      { id: 'util-demo-3', email: 'dono.mercearia@exemplo.ao', papel: 'dono', is_exemplo: true },
    ],
    definicoes: {
      nomePlataforma: 'PRODUTO', multicaixaExpress: '', iban: '',
      provedorEmail: 'log-local', diasAvisoExpiracao: 7,
    },
  };
}

export default function Planos() {
  const [separador, setSeparador] = useState('planos');
  const [estado, setEstado] = useState(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    (async () => {
      if (MODO_DEMO) {
        try {
          const guardado = JSON.parse(localStorage.getItem(CHAVE_DEMO));
          if (guardado?.planos) { setEstado(guardado); return; }
        } catch { /* primeira vez */ }
        setEstado(estadoInicial());
        return;
      }
      try {
        const [plans, subscriptions, payments, outbox, negocios] = await Promise.all([
          rest('plans?select=*&order=ordem'),
          rest('subscriptions?select=*&order=created_at.desc'),
          rest('payments?select=*&order=created_at.desc'),
          rest('email_outbox?select=*&order=created_at.desc&limit=100'),
          rest('businesses?select=id,name'),
        ]);
        const nomeNegocio = Object.fromEntries(negocios.map((n) => [n.id, n.name]));
        const base = estadoInicial();
        setEstado({
          ...base,
          planos: plans.map((p) => ({
            id: p.id, nome: p.nome, descricao: p.descricao,
            precoMensalKz: p.preco_mensal_kz === null ? null : Number(p.preco_mensal_kz),
            periodoDias: p.periodo_dias, entitlements: p.entitlements ?? {},
          })),
          subscricoes: subscriptions.map((s) => ({
            ...s, plano_id: s.plan_id, negocio_nome: nomeNegocio[s.business_id] ?? s.business_id,
          })),
          pagamentos: payments.map((p) => ({
            ...p, valor_kz: Number(p.valor_kz),
            negocio_nome: nomeNegocio[p.business_id] ?? p.business_id,
          })),
          emails: outbox,
        });
      } catch (e) {
        setErro(`Não consegui ler planos/subscrições do Supabase (${e.message}). `
          + 'Se a migração 0008 ainda não foi aplicada, é esperado — o resto do admin continua a funcionar.');
        setEstado(estadoInicial());
      }
    })();
  }, []);

  const gravar = (novo) => {
    setEstado(novo);
    if (MODO_DEMO) localStorage.setItem(CHAVE_DEMO, JSON.stringify(novo));
  };
  const resumo = useMemo(
    () => (estado ? resumoPlanos(estado.subscricoes, estado.pagamentos) : null),
    [estado],
  );
  if (!estado) return <p>A carregar…</p>;

  const dizer = (msg) => { setAviso(msg); setErro(''); };

  // ---------- ações ----------
  async function guardarPlano(plano) {
    const planos = estado.planos.some((p) => p.id === plano.id)
      ? estado.planos.map((p) => (p.id === plano.id ? plano : p))
      : [...estado.planos, plano];
    if (!MODO_DEMO) {
      const corpo = {
        id: plano.id, nome: plano.nome, descricao: plano.descricao,
        preco_mensal_kz: plano.precoMensalKz, periodo_dias: plano.periodoDias,
        entitlements: plano.entitlements,
      };
      const existe = estado.planos.some((p) => p.id === plano.id);
      await rest(existe ? `plans?id=eq.${plano.id}` : 'plans', {
        metodo: existe ? 'PATCH' : 'POST', corpo,
      });
    }
    gravar({ ...estado, planos });
    dizer(`Plano "${plano.nome}" guardado${MODO_DEMO ? ' (demo, só neste browser)' : ''}.`);
  }

  async function confirmar(pagamento) {
    const subscricao = estado.subscricoes.find((s) => s.id === pagamento.subscription_id)
      ?? estado.subscricoes.find((s) => s.business_id === pagamento.business_id
        && s.estado === 'pendente_pagamento');
    if (!subscricao) { setErro('Pagamento sem subscrição ligada.'); return; }
    const r = confirmarPagamento({
      subscricao, pagamento, confirmadoPor: MODO_DEMO ? 'admin-demo' : null,
      planos: estado.planos,
    });
    if (!r.ok) { setErro(r.erro); return; }
    if (!MODO_DEMO) {
      await rest(`payments?id=eq.${pagamento.id}`, {
        metodo: 'PATCH',
        corpo: { estado: 'confirmado', confirmado_em: r.pagamento.confirmado_em },
      });
      await rest(`subscriptions?id=eq.${subscricao.id}`, {
        metodo: 'PATCH',
        corpo: {
          estado: 'ativa', cancela_no_fim: false,
          periodo_inicio: r.subscricao.periodo_inicio, periodo_fim: r.subscricao.periodo_fim,
        },
      });
    }
    gravar({
      ...estado,
      pagamentos: estado.pagamentos.map((p) => (p.id === pagamento.id ? r.pagamento : p)),
      subscricoes: estado.subscricoes.map((s) => (s.id === subscricao.id ? r.subscricao : s)),
    });
    dizer(`Pagamento de ${formatarKz(pagamento.valor_kz)} confirmado — `
      + `${obterPlano(subscricao.plano_id, estado.planos).nome} ativo até ${dia(r.subscricao.periodo_fim)}.`);
  }

  async function recusar(pagamento) {
    const r = recusarPagamento({ pagamento });
    if (!r.ok) { setErro(r.erro); return; }
    if (!MODO_DEMO) {
      await rest(`payments?id=eq.${pagamento.id}`, { metodo: 'PATCH', corpo: { estado: 'recusado' } });
    }
    gravar({
      ...estado,
      pagamentos: estado.pagamentos.map((p) => (p.id === pagamento.id ? r.pagamento : p)),
    });
    dizer('Pagamento recusado. A subscrição continua à espera de pagamento.');
  }

  async function mudarSubscricao(subscricao, acao) {
    let nova = subscricao;
    if (acao === 'cancelar') {
      const r = cancelarSubscricao(subscricao);
      if (!r.ok) { setErro(r.erro); return; }
      nova = r.subscricao;
    } else if (acao === 'ativar30') {
      const agora = new Date();
      nova = {
        ...subscricao, estado: 'ativa', cancela_no_fim: false,
        periodo_inicio: agora.toISOString(),
        periodo_fim: new Date(agora.getTime() + 30 * 86400000).toISOString(),
      };
    } else if (acao === 'expirar') {
      nova = { ...subscricao, estado: 'expirada', cancela_no_fim: false };
    }
    if (!MODO_DEMO) {
      await rest(`subscriptions?id=eq.${subscricao.id}`, {
        metodo: 'PATCH',
        corpo: {
          estado: nova.estado, cancela_no_fim: nova.cancela_no_fim,
          periodo_inicio: nova.periodo_inicio, periodo_fim: nova.periodo_fim,
        },
      });
    }
    gravar({
      ...estado,
      subscricoes: estado.subscricoes.map((s) => (s.id === subscricao.id ? nova : s)),
    });
    dizer(`Subscrição de ${subscricao.negocio_nome}: ${ROTULO_ESTADO[estadoEfetivo(nova)] ?? nova.estado}.`);
  }

  async function processarFilaEmails() {
    const provedor = criarProvedorLog();
    const r = await processarOutbox(estado.emails, provedor);
    if (!r.ok) { setErro(r.erro); return; }
    gravar({ ...estado, emails: r.mensagens });
    dizer(`Fila de e-mails processada em modo log (nada foi enviado de verdade): `
      + `${r.resumo.enviados} marcados enviados, ${r.resumo.reagendados} reagendados, `
      + `${r.resumo.falhados} falhados.`);
  }

  return (
    <>
      <h1>Planos, subscrições e pagamentos</h1>
      <p className="muted">
        Gestão sem código: preços, destaque, confirmação manual de
        Multicaixa/transferência, papéis, e-mails e definições.
        {MODO_DEMO
          ? ' MODO DEMO: dados fictícios, guardados só neste browser; preços demo não são os preços finais.'
          : ' Modo real ligado ao Supabase (migração 0008).'}
      </p>
      {erro && <p className="erro">{erro}</p>}
      {aviso && <p className="sucesso">{aviso}</p>}

      <div className="grelha">
        <div className="cartao"><div className="numero">{resumo.porEstado.ativa}</div>Subscrições ativas</div>
        <div className="cartao"><div className="numero">{resumo.pagamentosPendentes}</div>Pagamentos por confirmar</div>
        <div className="cartao"><div className="numero">{resumo.aExpirar7Dias}</div>A expirar em 7 dias</div>
        <div className="cartao"><div className="numero">{formatarKz(resumo.receitaConfirmadaKz)}</div>Receita confirmada</div>
      </div>

      <nav className="acoes" style={{ marginBottom: '1rem' }}>
        {SEPARADORES.map(([id, rotulo]) => (
          <button key={id} type="button"
            className={separador === id ? '' : 'secundario'}
            onClick={() => setSeparador(id)}>{rotulo}</button>
        ))}
      </nav>

      {separador === 'planos' && (
        <SecaoPlanos planos={estado.planos} guardar={guardarPlano} />
      )}
      {separador === 'subscricoes' && (
        <SecaoSubscricoes estado={estado} mudar={mudarSubscricao} />
      )}
      {separador === 'pagamentos' && (
        <SecaoPagamentos estado={estado} confirmar={confirmar} recusar={recusar} />
      )}
      {separador === 'utilizadores' && (
        <SecaoUtilizadores estado={estado} gravar={gravar} dizer={dizer} />
      )}
      {separador === 'emails' && (
        <SecaoEmails estado={estado} gravar={gravar} processar={processarFilaEmails} />
      )}
      {separador === 'definicoes' && (
        <SecaoDefinicoes estado={estado} gravar={gravar} dizer={dizer} />
      )}
    </>
  );
}

function SecaoPlanos({ planos, guardar }) {
  const [novo, setNovo] = useState({ nome: '', preco: '' });
  return (
    <>
      {planos.map((plano) => (
        <FormularioPlano key={plano.id} plano={plano} guardar={guardar} />
      ))}
      <div className="cartao">
        <h2>Criar plano novo</h2>
        <form onSubmit={(e) => {
          e.preventDefault();
          const id = novo.nome.trim().toLowerCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          if (!id) return;
          guardar({
            id, nome: novo.nome.trim(), descricao: '',
            precoMensalKz: novo.preco === '' ? null : Number(novo.preco),
            periodoDias: 30,
            entitlements: {
              maxProdutos: 50, maxFotos: 15, nivelDestaque: 1,
              seloDestaque: true, iaPro: false, iaMensagensMes: 0,
            },
          });
          setNovo({ nome: '', preco: '' });
        }}>
          <label>Nome do plano
            <input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} required />
          </label>
          <label>Preço por mês (Kz)
            <input type="number" min="0" value={novo.preco}
              onChange={(e) => setNovo({ ...novo, preco: e.target.value })} />
          </label>
          <button type="submit">Criar plano</button>
        </form>
      </div>
    </>
  );
}

function FormularioPlano({ plano, guardar }) {
  const [form, setForm] = useState({
    nome: plano.nome,
    preco: plano.precoMensalKz ?? '',
    periodoDias: plano.periodoDias ?? 30,
    maxProdutos: plano.entitlements.maxProdutos ?? '',
    maxFotos: plano.entitlements.maxFotos ?? '',
    nivelDestaque: plano.entitlements.nivelDestaque ?? 0,
    iaPro: Boolean(plano.entitlements.iaPro),
  });
  const campo = (nome) => ({
    value: form[nome],
    onChange: (e) => setForm({ ...form, [nome]: e.target.value }),
  });
  return (
    <div className="cartao">
      <h2>{plano.nome} <span className="muted">({plano.id})</span>
        {plano.precoDemo && <span className="muted"> — preço demo, por decidir</span>}</h2>
      <p className="muted">{plano.descricao}</p>
      <form onSubmit={(e) => {
        e.preventDefault();
        guardar({
          ...plano, nome: form.nome,
          precoMensalKz: form.preco === '' ? null : Number(form.preco),
          periodoDias: plano.id === 'gratis' ? null : Number(form.periodoDias),
          entitlements: {
            ...plano.entitlements,
            maxProdutos: form.maxProdutos === '' ? null : Number(form.maxProdutos),
            maxFotos: form.maxFotos === '' ? null : Number(form.maxFotos),
            nivelDestaque: Number(form.nivelDestaque),
            seloDestaque: Number(form.nivelDestaque) > 0,
            iaPro: form.iaPro,
          },
        });
      }}>
        <label>Nome <input {...campo('nome')} required /></label>
        <label>Preço por mês (Kz, vazio = por decidir)
          <input type="number" min="0" {...campo('preco')} /></label>
        {plano.id !== 'gratis' && (
          <label>Dias de cada período
            <input type="number" min="1" {...campo('periodoDias')} /></label>
        )}
        <label>Máx. produtos (vazio = sem limite)
          <input type="number" min="0" {...campo('maxProdutos')} /></label>
        <label>Máx. fotos (vazio = sem limite)
          <input type="number" min="0" {...campo('maxFotos')} /></label>
        <label>Nível de destaque na busca (0 = normal)
          <input type="number" min="0" max="5" {...campo('nivelDestaque')} /></label>
        <label>
          <input type="checkbox" checked={form.iaPro}
            onChange={(e) => setForm({ ...form, iaPro: e.target.checked })} />
          {' '}Assistente IA do dono incluído
        </label>
        <button type="submit">Guardar plano</button>
      </form>
    </div>
  );
}

function SecaoSubscricoes({ estado, mudar }) {
  return (
    <div className="cartao">
      <h2>Subscrições dos negócios</h2>
      {estado.subscricoes.length === 0 && <p className="muted">Ainda sem subscrições.</p>}
      {estado.subscricoes.length > 0 && (
        <table>
          <thead><tr><th>Negócio</th><th>Plano</th><th>Estado</th><th>Até</th><th>Ações</th></tr></thead>
          <tbody>
            {estado.subscricoes.map((s) => {
              const efetivo = estadoEfetivo(s);
              const restantes = diasRestantes(s);
              return (
                <tr key={s.id}>
                  <td>{s.negocio_nome}</td>
                  <td>{obterPlano(s.plano_id, estado.planos).nome}</td>
                  <td><span className="estado">{ROTULO_ESTADO[efetivo] ?? efetivo}</span>
                    {s.cancela_no_fim && efetivo === 'ativa' && ' (cancelada no fim)'}</td>
                  <td>{dia(s.periodo_fim)}
                    {restantes !== null && efetivo === 'ativa' && ` (${restantes} dias)`}</td>
                  <td><div className="acoes">
                    {efetivo !== 'ativa' && (
                      <button type="button" onClick={() => mudar(s, 'ativar30')}>Ativar 30 dias</button>
                    )}
                    {efetivo === 'ativa' && (
                      <button type="button" className="secundario" onClick={() => mudar(s, 'cancelar')}>Cancelar</button>
                    )}
                    {efetivo === 'ativa' && (
                      <button type="button" className="perigo" onClick={() => mudar(s, 'expirar')}>Expirar já</button>
                    )}
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="muted">Sem renovação, o negócio volta ao plano Grátis — continua no catálogo.</p>
    </div>
  );
}

function SecaoPagamentos({ estado, confirmar, recusar }) {
  const pendentes = estado.pagamentos.filter((p) => p.estado === 'pendente');
  const outros = estado.pagamentos.filter((p) => p.estado !== 'pendente');
  const linha = (p, comAcoes) => (
    <tr key={p.id}>
      <td>{p.negocio_nome}<br /><span className="muted">{p.referencia}</span></td>
      <td>{formatarKz(p.valor_kz)}</td>
      <td>{nomeMetodo(p.metodo)}</td>
      <td><span className="estado">{ROTULO_ESTADO[p.estado] ?? p.estado}</span>
        {p.confirmado_em && <><br /><span className="muted">{dia(p.confirmado_em)}</span></>}</td>
      <td>{comAcoes && (
        <div className="acoes">
          <button type="button" onClick={() => confirmar(p)}>Confirmar pagamento</button>
          <button type="button" className="perigo" onClick={() => recusar(p)}>Recusar</button>
        </div>
      )}</td>
    </tr>
  );
  return (
    <>
      <div className="cartao">
        <h2>Por confirmar ({pendentes.length})</h2>
        <p className="muted">Confere o comprovativo/extrato com a referência e confirma num clique —
          a subscrição ativa logo.</p>
        {pendentes.length === 0 && <p className="muted">Nada por confirmar.</p>}
        {pendentes.length > 0 && (
          <table><thead><tr><th>Negócio / referência</th><th>Valor</th><th>Método</th><th>Estado</th><th>Ações</th></tr></thead>
            <tbody>{pendentes.map((p) => linha(p, true))}</tbody></table>
        )}
      </div>
      <div className="cartao">
        <h2>Histórico</h2>
        {outros.length === 0 && <p className="muted">Ainda sem pagamentos tratados.</p>}
        {outros.length > 0 && (
          <table><thead><tr><th>Negócio / referência</th><th>Valor</th><th>Método</th><th>Estado</th><th /></tr></thead>
            <tbody>{outros.map((p) => linha(p, false))}</tbody></table>
        )}
      </div>
    </>
  );
}

function SecaoUtilizadores({ estado, gravar, dizer }) {
  const [novo, setNovo] = useState({ email: '', papel: 'moderador' });
  return (
    <div className="cartao">
      <h2>Utilizadores e papéis</h2>
      <p className="muted">
        Administrador gere tudo; moderador vê moderação e estatísticas
        (não confirma pagamentos nem mexe em planos); dono gere só os
        seus negócios. {MODO_DEMO
          ? 'Demo: alterações só neste browser.'
          : 'Em modo real, gravar papéis ainda exige a função de servidor prevista (ver docs) — esta lista é local.'}
      </p>
      <table>
        <thead><tr><th>E-mail</th><th>Papel</th></tr></thead>
        <tbody>
          {estado.utilizadores.map((u) => (
            <tr key={u.id}>
              <td>{u.email}{u.is_exemplo && ' (fictício)'}</td>
              <td>
                <select value={u.papel} aria-label={`Papel de ${u.email}`}
                  onChange={(e) => {
                    gravar({
                      ...estado,
                      utilizadores: estado.utilizadores.map((x) => (
                        x.id === u.id ? { ...x, papel: e.target.value } : x)),
                    });
                    dizer(`${u.email} passou a ${ROTULOS_PAPEL[e.target.value]}.`);
                  }}>
                  {Object.entries(ROTULOS_PAPEL).map(([id, rotulo]) => (
                    <option key={id} value={id}>{rotulo}</option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form style={{ marginTop: '1rem' }} onSubmit={(e) => {
        e.preventDefault();
        gravar({
          ...estado,
          utilizadores: [...estado.utilizadores, {
            id: `util-${Date.now()}`, email: novo.email.trim(), papel: novo.papel,
          }],
        });
        dizer(`Utilizador ${novo.email} adicionado como ${ROTULOS_PAPEL[novo.papel]}.`);
        setNovo({ email: '', papel: 'moderador' });
      }}>
        <label>E-mail <input type="email" required value={novo.email}
          onChange={(e) => setNovo({ ...novo, email: e.target.value })} /></label>
        <label>Papel
          <select value={novo.papel} onChange={(e) => setNovo({ ...novo, papel: e.target.value })}>
            {Object.entries(ROTULOS_PAPEL).map(([id, rotulo]) => (
              <option key={id} value={id}>{rotulo}</option>
            ))}
          </select>
        </label>
        <button type="submit">Adicionar utilizador</button>
      </form>
    </div>
  );
}

function SecaoEmails({ estado, gravar, processar }) {
  const [tipoPreview, setTipoPreview] = useState('pagamento_confirmado');
  const preview = renderizarEmail(tipoPreview, {
    nomeDono: 'Exemplo', nomeNegocio: 'Mercearia Exemplo (fictício)',
    motivo: 'Falta confirmar o bairro.', planoNome: 'Destaque',
    valorKz: 5000, referencia: 'PROD-EXEMPLO',
    validoAte: new Date(Date.now() + 30 * 86400000).toISOString(), diasRestantes: 5,
    instrucoes: 'Paga por Multicaixa Express com a referência na descrição.',
  }, { nomePlataforma: estado.definicoes.nomePlataforma });
  return (
    <>
      <div className="cartao">
        <h2>Modelos de e-mail (pré-visualização)</h2>
        <div className="acoes">
          {TIPOS_EMAIL.map((tipo) => (
            <button key={tipo} type="button"
              className={tipoPreview === tipo ? '' : 'secundario'}
              onClick={() => setTipoPreview(tipo)}>{ROTULOS_EMAIL[tipo]}</button>
          ))}
        </div>
        {preview.ok && (
          <>
            <p><strong>Assunto:</strong> {preview.assunto}</p>
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{preview.texto}</pre>
          </>
        )}
        <p className="muted">Editar o texto dos modelos ainda é código
          (packages/emails) — registado no plano em docs/open-saas-adaptacao.md.</p>
      </div>
      <div className="cartao">
        <h2>Fila de envio (outbox)</h2>
        <p className="muted">Provedor atual: {estado.definicoes.provedorEmail}
          {estado.definicoes.provedorEmail === 'log-local'
            && ' — modo log: processar marca como enviado mas nada sai de verdade.'}</p>
        <button type="button" onClick={processar}>Processar fila agora</button>
        {estado.emails.length > 0 && (
          <table style={{ marginTop: '1rem' }}>
            <thead><tr><th>Tipo</th><th>Para</th><th>Assunto</th><th>Estado</th><th>Ações</th></tr></thead>
            <tbody>
              {estado.emails.map((m) => (
                <tr key={m.id ?? m.chave_idempotencia}>
                  <td>{ROTULOS_EMAIL[m.tipo] ?? m.tipo}</td>
                  <td>{m.destinatario}</td>
                  <td>{m.assunto}</td>
                  <td><span className="estado">{ROTULO_ESTADO[m.estado] ?? m.estado}</span>
                    {m.ultimo_erro && <><br /><span className="muted">{m.ultimo_erro}</span></>}</td>
                  <td>{m.estado === 'falhado' && (
                    <button type="button" className="secundario" onClick={() => gravar({
                      ...estado,
                      emails: estado.emails.map((x) => (x === m
                        ? { ...x, estado: 'pendente', tentativas: 0, ultimo_erro: null } : x)),
                    })}>Tentar outra vez</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function SecaoDefinicoes({ estado, gravar, dizer }) {
  const [form, setForm] = useState(estado.definicoes);
  const campo = (nome) => ({
    value: form[nome],
    onChange: (e) => setForm({ ...form, [nome]: e.target.value }),
  });
  return (
    <div className="cartao">
      <h2>Definições</h2>
      <p className="muted">
        {MODO_DEMO
          ? 'Demo: guardadas só neste browser.'
          : 'Ainda guardadas só neste browser; a tabela de definições no servidor está no plano (docs/open-saas-adaptacao.md).'}
        {' '}Nunca ponhas chaves/segredos aqui.
      </p>
      <form onSubmit={(e) => {
        e.preventDefault();
        gravar({ ...estado, definicoes: { ...form, diasAvisoExpiracao: Number(form.diasAvisoExpiracao) } });
        dizer('Definições guardadas.');
      }}>
        <label>Nome da plataforma <input {...campo('nomePlataforma')} /></label>
        <label>Número Multicaixa Express para receber pagamentos
          <input {...campo('multicaixaExpress')} placeholder="9xx xxx xxx" /></label>
        <label>IBAN para transferências
          <input {...campo('iban')} placeholder="AO06 …" /></label>
        <label>Provedor de e-mail
          <select {...campo('provedorEmail')}>
            <option value="log-local">Log local (não envia — demo/desenvolvimento)</option>
            <option value="resend">Resend (precisa de conta e domínio)</option>
            <option value="smtp">SMTP (precisa de servidor e conta)</option>
          </select>
        </label>
        <label>Avisar subscrição a expirar (dias antes)
          <input type="number" min="1" max="30" {...campo('diasAvisoExpiracao')} /></label>
        <button type="submit">Guardar definições</button>
      </form>
      <h3>Métodos de pagamento</h3>
      <table>
        <thead><tr><th>Método</th><th>Estado</th><th>O que precisa</th></tr></thead>
        <tbody>
          {METODOS_PAGAMENTO.map((m) => (
            <tr key={m.id}>
              <td>{m.nome}</td>
              <td>{m.disponivelAgora ? 'Disponível (manual)' : 'Futuro'}</td>
              <td className="muted">{m.requer}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
