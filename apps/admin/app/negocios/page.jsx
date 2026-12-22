'use client';
import { useEffect, useState } from 'react';
import { listarNegocios, listarCategorias, guardarNegocio, moderarNegocio } from '../../lib/dados.js';
import { validarRegisto, MUNICIPIOS_LUANDA, gerarSlug } from '@produto/registo';

const VAZIO = { nome: '', categoria: 'alimentar', bairro: '', municipio: '',
  whatsapp: '', nif: '', horario: '', produto: '', preco: '' };

export default function Negocios() {
  const [negocios, setNegocios] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [form, setForm] = useState(VAZIO);
  const [editando, setEditando] = useState(null);
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');

  const carregar = () => Promise.all([listarNegocios(), listarCategorias()])
    .then(([ns, cs]) => { setNegocios(ns); setCategorias(cs); })
    .catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  const nomeCategoria = (id) => categorias.find((c) => c.id === id)?.name ?? '—';

  async function submeter(e) {
    e.preventDefault();
    setErro(''); setMensagem('');
    const { ok, erros: errosValidacao, dados } = validarRegisto(form);
    setErros(errosValidacao);
    if (!ok) return;
    const categoria = categorias.find((c) => c.slug === dados.categoria);
    try {
      await guardarNegocio({
        ...(editando ? { id: editando.id } : {}),
        name: dados.nome,
        slug: editando?.slug ?? dados.slug ?? gerarSlug(dados.nome),
        category_id: categoria?.id ?? null,
        bairro: dados.bairro, cidade: dados.cidade,
        whatsapp: dados.whatsapp, horario: dados.horario,
        description: dados.descricao ?? null,
      });
      setMensagem(editando
        ? 'Negócio atualizado.'
        : 'Negócio criado como pendente — aprova em Moderação para ficar visível.');
      setForm(VAZIO); setEditando(null);
      carregar();
    } catch (err) { setErro(err.message); }
  }

  async function agir(negocio, acao) {
    setErro(''); setMensagem('');
    try {
      await moderarNegocio(negocio, acao);
      setMensagem(`"${negocio.name}" atualizado.`);
      carregar();
    } catch (e) { setErro(e.message); }
  }

  function editar(n) {
    setEditando(n);
    setForm({ ...VAZIO, nome: n.name, bairro: n.bairro ?? '',
      whatsapp: n.whatsapp ?? '', municipio: n.municipio ?? '' });
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  }

  const campo = (nome) => ({
    value: form[nome],
    onChange: (e) => setForm({ ...form, [nome]: e.target.value }),
  });
  const erroCampo = (nome) => erros[nome] && <span className="erro">{erros[nome]}</span>;

  return (
    <>
      <h1>Negócios</h1>
      {erro && <p className="erro">{erro}</p>}
      {mensagem && <p className="sucesso">{mensagem}</p>}
      <div className="cartao" style={{ overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Nome</th><th>Categoria</th><th>Bairro</th><th>WhatsApp</th><th>Estado</th><th>Ações</th></tr></thead>
          <tbody>
            {negocios.map((n) => (
              <tr key={n.id}>
                <td>{n.name}{n.is_exemplo ? ' (fictício)' : ''}</td>
                <td>{nomeCategoria(n.category_id)}</td>
                <td>{n.bairro ?? '—'}</td>
                <td>{n.whatsapp ?? '—'}</td>
                <td className="estado">{n.status}{n.ativo ? '' : ' (invisível)'}</td>
                <td><div className="acoes">
                  <button className="secundario" onClick={() => editar(n)}>Editar</button>
                  {n.status === 'ativo' && <button className="secundario" onClick={() => agir(n, 'suspender')}>Desativar</button>}
                  {n.status === 'suspenso' && <button onClick={() => agir(n, 'reativar')}>Ativar</button>}
                  {n.status === 'pendente' && <button onClick={() => agir(n, 'aprovar')}>Aprovar</button>}
                  {n.status === 'recusado' && <button className="secundario" onClick={() => agir(n, 'reavaliar')}>Reavaliar</button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="cartao">
        <h2>{editando ? `Editar: ${editando.name}` : 'Novo negócio (entra pendente)'}</h2>
        <form onSubmit={submeter} noValidate>
          <label>Nome * <input {...campo('nome')} />{erroCampo('nome')}</label>
          <label>Categoria *
            <select {...campo('categoria')}>
              {categorias.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>{erroCampo('categoria')}</label>
          <label>Bairro * <input {...campo('bairro')} placeholder="Ex.: Sapú 2" />{erroCampo('bairro')}</label>
          <label>Município *
            <select {...campo('municipio')}>
              <option value="">Escolhe o município</option>
              {MUNICIPIOS_LUANDA.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>{erroCampo('municipio')}</label>
          <label>WhatsApp * <input {...campo('whatsapp')} placeholder="923 456 789" />{erroCampo('whatsapp')}</label>
          <label>NIF (opcional, privado) <input {...campo('nif')} />{erroCampo('nif')}</label>
          <label>Horário <input {...campo('horario')} placeholder="Seg–Sáb 08h–20h" />{erroCampo('horario')}</label>
          <div className="acoes">
            <button type="submit">{editando ? 'Guardar alterações' : 'Criar negócio'}</button>
            {editando && <button type="button" className="secundario"
              onClick={() => { setEditando(null); setForm(VAZIO); }}>Cancelar</button>}
          </div>
        </form>
      </div>
    </>
  );
}
