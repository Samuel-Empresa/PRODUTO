'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { listarMeusNegocios, listarCategorias, criarMeuNegocio } from '../lib/dados.js';
import { estadoParaDono, validarNovoNegocio } from '@produto/dono';
import { CATEGORIAS, MUNICIPIOS_LUANDA } from '@produto/registo';

const VAZIO = {
  nome: '', categoria: '', bairro: '', municipio: '', whatsapp: '',
  horario: '', descricao: '', nif: '',
};

export default function MeusNegocios() {
  const [negocios, setNegocios] = useState(null);
  const [categorias, setCategorias] = useState([]);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [form, setForm] = useState(VAZIO);
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');

  const carregar = () => Promise.all([listarMeusNegocios(), listarCategorias()])
    .then(([ns, cs]) => { setNegocios(ns); setCategorias(cs); })
    .catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  const nomeCategoria = (id) => categorias.find((c) => c.id === id)?.name ?? '—';

  async function submeter(e) {
    e.preventDefault();
    setErro(''); setMensagem('');
    const { ok, erros: ev, dados, categoriaId } = validarNovoNegocio(form, categorias);
    setErros(ev);
    if (!ok) return;
    try {
      await criarMeuNegocio(dados, categoriaId);
      setMensagem('Negócio registado. Está em análise: só aparece nas buscas depois de aprovado pela equipa.');
      setForm(VAZIO); setMostrarForm(false);
      carregar();
    } catch (err) { setErro(err.message); }
  }

  const campo = (nome) => ({
    value: form[nome],
    onChange: (e) => setForm({ ...form, [nome]: e.target.value }),
  });
  const erroCampo = (nome) => erros[nome] && <span className="erro">{erros[nome]}</span>;

  return (
    <>
      <h1>Os meus negócios</h1>
      {erro && <p className="erro">{erro}</p>}
      {mensagem && <p className="sucesso">{mensagem}</p>}
      {negocios === null && !erro && <p className="muted">A carregar…</p>}
      {negocios?.length === 0 && (
        <div className="cartao">
          <p>Ainda não tens nenhum negócio nesta conta. Regista o primeiro:
          entra em análise e, depois de aprovado, aparece nas buscas.</p>
        </div>
      )}
      {negocios?.map((n) => {
        const estado = estadoParaDono(n.status);
        return (
          <div className="cartao" key={n.id}>
            <h2 style={{ marginTop: 0 }}>
              <Link href={`/negocios/${n.id}`}>{n.name}</Link>
              {n.is_exemplo ? ' (fictício)' : ''}
            </h2>
            <p className="muted" style={{ margin: '0.2rem 0' }}>
              {nomeCategoria(n.category_id)} · {n.bairro ?? '—'}, Luanda · {n.whatsapp ?? 'sem WhatsApp'}
            </p>
            <p style={{ margin: '0.2rem 0' }}>
              <span className={`estado estado-${n.status}`}>{estado.rotulo}</span>
              {' — '}{estado.explicacao}
            </p>
            {n.status === 'recusado' && n.motivo_recusa && (
              <p className="erro">Motivo: {n.motivo_recusa}</p>
            )}
            <div className="acoes" style={{ marginTop: '0.6rem' }}>
              <Link href={`/negocios/${n.id}`}><button>Gerir negócio e produtos</button></Link>
            </div>
          </div>
        );
      })}

      {!mostrarForm && (
        <button onClick={() => setMostrarForm(true)}>Registar novo negócio</button>
      )}
      {mostrarForm && (
        <div className="cartao">
          <h2>Registar novo negócio</h2>
          <p className="muted">Entra em análise (pendente). A equipa aprova
          antes de aparecer nas buscas — não é possível aprovar o próprio registo.</p>
          <form onSubmit={submeter} noValidate>
            <label>Nome do negócio * <input {...campo('nome')} />{erroCampo('nome')}</label>
            <label>Categoria *
              <select {...campo('categoria')}>
                <option value="">Escolhe a categoria</option>
                {CATEGORIAS.map((c) => <option key={c.slug} value={c.slug}>{c.nome}</option>)}
              </select>{erroCampo('categoria')}</label>
            <label>Bairro * <input {...campo('bairro')} placeholder="Ex.: Sapú 2" />{erroCampo('bairro')}</label>
            <label>Município *
              <select {...campo('municipio')}>
                <option value="">Escolhe o município</option>
                {MUNICIPIOS_LUANDA.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>{erroCampo('municipio')}</label>
            <label>WhatsApp * <input {...campo('whatsapp')} placeholder="Ex.: 923 456 789" />{erroCampo('whatsapp')}</label>
            <label>Horário <input {...campo('horario')} placeholder="Ex.: Seg–Sáb 08h–20h" />{erroCampo('horario')}</label>
            <label>Descrição <textarea rows={3} {...campo('descricao')} />{erroCampo('descricao')}</label>
            <label>NIF (opcional, nunca aparece publicamente)
              <input {...campo('nif')} />{erroCampo('nif')}</label>
            <div className="acoes">
              <button type="submit">Registar para análise</button>
              <button type="button" className="secundario"
                onClick={() => setMostrarForm(false)}>Cancelar</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
