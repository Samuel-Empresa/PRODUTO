'use client';
import { useEffect, useState } from 'react';
import { listarCategorias, guardarCategoria } from '../../lib/dados.js';
import { gerarSlug } from '@produto/registo';

export default function Categorias() {
  const [categorias, setCategorias] = useState([]);
  const [nome, setNome] = useState('');
  const [editando, setEditando] = useState(null);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');

  const carregar = () => listarCategorias().then(setCategorias)
    .catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  async function submeter(e) {
    e.preventDefault();
    setErro(''); setMensagem('');
    if (nome.trim().length < 2) { setErro('Nome da categoria é obrigatório.'); return; }
    try {
      await guardarCategoria({
        ...(editando ? { id: editando.id } : {}),
        name: nome.trim(),
        slug: editando?.slug ?? gerarSlug(nome),
      });
      setMensagem(editando ? 'Categoria atualizada.' : 'Categoria criada.');
      setNome(''); setEditando(null);
      carregar();
    } catch (err) { setErro(err.message); }
  }

  return (
    <>
      <h1>Categorias</h1>
      {erro && <p className="erro">{erro}</p>}
      {mensagem && <p className="sucesso">{mensagem}</p>}
      <div className="cartao">
        <table>
          <thead><tr><th>Nome</th><th>Slug</th><th>Ações</th></tr></thead>
          <tbody>
            {categorias.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td><td className="muted">{c.slug}</td>
                <td><button className="secundario"
                  onClick={() => { setEditando(c); setNome(c.name); }}>Editar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="cartao">
        <h2>{editando ? `Editar: ${editando.name}` : 'Nova categoria'}</h2>
        <form onSubmit={submeter}>
          <label>Nome * <input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
          <div className="acoes">
            <button type="submit">{editando ? 'Guardar' : 'Criar categoria'}</button>
            {editando && <button type="button" className="secundario"
              onClick={() => { setEditando(null); setNome(''); }}>Cancelar</button>}
          </div>
        </form>
      </div>
    </>
  );
}
