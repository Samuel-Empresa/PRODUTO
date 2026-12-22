'use client';
import { useEffect, useState } from 'react';
import { listarProdutos, listarNegocios, guardarProduto } from '../../lib/dados.js';
import { validarProduto, formatarPrecoKz } from '@produto/registo';

const VAZIO = { nome: '', tipo: 'produto', preco: '', stock: '', unidade: '', business_id: '' };

export default function Produtos() {
  const [produtos, setProdutos] = useState([]);
  const [negocios, setNegocios] = useState([]);
  const [form, setForm] = useState(VAZIO);
  const [editando, setEditando] = useState(null);
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');

  const carregar = () => Promise.all([listarProdutos(), listarNegocios()])
    .then(([ps, ns]) => { setProdutos(ps); setNegocios(ns); })
    .catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  const nomeNegocio = (id) => negocios.find((n) => n.id === id)?.name ?? '—';

  async function submeter(e) {
    e.preventDefault();
    setErro(''); setMensagem('');
    const { ok, erros: ev, dados } = validarProduto(form);
    if (!form.business_id) ev.business_id = 'Escolhe o negócio.';
    setErros(ev);
    if (!ok || ev.business_id) return;
    try {
      await guardarProduto({
        ...(editando ? { id: editando.id } : {}),
        business_id: form.business_id,
        name: dados.nome, tipo: dados.tipo, price_kz: dados.precoKz,
        stock: dados.stock, unidade: dados.unidade,
        ativo: editando?.ativo ?? true,
      });
      setMensagem(editando ? 'Produto atualizado.' : 'Produto criado.');
      setForm(VAZIO); setEditando(null);
      carregar();
    } catch (err) { setErro(err.message); }
  }

  async function alternarAtivo(p) {
    setErro('');
    try {
      await guardarProduto({ id: p.id, ativo: !p.ativo });
      carregar();
    } catch (e) { setErro(e.message); }
  }

  function editar(p) {
    setEditando(p);
    setForm({ nome: p.name, tipo: p.tipo, preco: p.price_kz ?? '',
      stock: p.stock ?? '', unidade: p.unidade ?? '', business_id: p.business_id });
  }

  const campo = (nome) => ({
    value: form[nome],
    onChange: (e) => setForm({ ...form, [nome]: e.target.value }),
  });
  const erroCampo = (nome) => erros[nome] && <span className="erro">{erros[nome]}</span>;

  return (
    <>
      <h1>Produtos e serviços</h1>
      {erro && <p className="erro">{erro}</p>}
      {mensagem && <p className="sucesso">{mensagem}</p>}
      <div className="cartao" style={{ overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Nome</th><th>Negócio</th><th>Tipo</th><th>Preço</th><th>Stock</th><th>Ativo</th><th>Ações</th></tr></thead>
          <tbody>
            {produtos.map((p) => (
              <tr key={p.id}>
                <td>{p.name}{p.is_exemplo ? ' (fictício)' : ''}</td>
                <td>{nomeNegocio(p.business_id)}</td>
                <td>{p.tipo}</td>
                <td>{p.price_kz != null ? formatarPrecoKz(p.price_kz) : '—'}</td>
                <td>{p.stock ?? '—'}</td>
                <td>{p.ativo ? 'sim' : 'não'}</td>
                <td><div className="acoes">
                  <button className="secundario" onClick={() => editar(p)}>Editar</button>
                  <button className="secundario" onClick={() => alternarAtivo(p)}>
                    {p.ativo ? 'Desativar' : 'Ativar'}</button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="cartao">
        <h2>{editando ? `Editar: ${editando.name}` : 'Novo produto/serviço'}</h2>
        <form onSubmit={submeter} noValidate>
          <label>Negócio *
            <select {...campo('business_id')}>
              <option value="">Escolhe o negócio</option>
              {negocios.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </select>{erroCampo('business_id')}</label>
          <label>Nome * <input {...campo('nome')} />{erroCampo('nome')}</label>
          <label>Tipo
            <select {...campo('tipo')}>
              <option value="produto">Produto</option>
              <option value="servico">Serviço</option>
            </select>{erroCampo('tipo')}</label>
          <label>Preço (Kz) <input {...campo('preco')} placeholder="Ex.: 1.500,50" />{erroCampo('preco')}</label>
          <label>Stock <input {...campo('stock')} inputMode="numeric" />{erroCampo('stock')}</label>
          <label>Unidade <input {...campo('unidade')} placeholder="kg, litro, unidade…" /></label>
          <div className="acoes">
            <button type="submit">{editando ? 'Guardar alterações' : 'Criar produto'}</button>
            {editando && <button type="button" className="secundario"
              onClick={() => { setEditando(null); setForm(VAZIO); }}>Cancelar</button>}
          </div>
        </form>
      </div>
    </>
  );
}
