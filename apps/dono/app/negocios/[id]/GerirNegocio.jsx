'use client';
// Componente cliente da rota /negocios/[id]. Com export estático
// (output:'export') só existe o HTML placeholder gerado por
// generateStaticParams (ver page.jsx); no Cloudflare Pages o
// _redirects serve esse HTML para qualquer id, por isso o id real
// lê-se do URL no browser, não dos params estáticos.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  obterMeuNegocio, guardarMeuNegocio, listarProdutosDoNegocio,
  guardarProduto, apagarProduto, listarCategorias,
} from '../../../lib/dados.js';
import {
  estadoParaDono, disponibilidadeProduto, horarioParaTexto, coordenadasParaTexto,
  validarEdicaoNegocio, validarProdutoDono,
} from '@produto/dono';
import { formatarPrecoKz, MUNICIPIOS_LUANDA } from '@produto/registo';
import MetricasNegocio from '../../../components/MetricasNegocio.jsx';

const PRODUTO_VAZIO = {
  nome: '', tipo: 'produto', preco: '', stock: '', unidade: '',
  categoriaId: '', descricao: '', condicoes: '', disponivel: true,
};

export default function GerirNegocio() {
  // Id real lido do URL (o HTML servido é o placeholder estático).
  const [id, setId] = useState(null);
  useEffect(() => {
    const m = window.location.pathname.match(/\/negocios\/([^/]+)/);
    setId(m ? decodeURIComponent(m[1]) : null);
  }, []);
  const [negocio, setNegocio] = useState(undefined); // undefined=a carregar, null=não é meu
  const [produtos, setProdutos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [form, setForm] = useState(null);
  const [erros, setErros] = useState({});
  const [produtoForm, setProdutoForm] = useState(PRODUTO_VAZIO);
  const [editando, setEditando] = useState(null);
  const [errosProduto, setErrosProduto] = useState({});
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');

  const carregar = () => Promise.all([
    obterMeuNegocio(id), listarProdutosDoNegocio(id), listarCategorias(),
  ]).then(([n, ps, cs]) => {
    setNegocio(n); setProdutos(ps); setCategorias(cs);
    if (n) {
      setForm({
        nome: n.name ?? '', descricao: n.description ?? '', bairro: n.bairro ?? '',
        municipio: n.municipio ?? '', endereco: n.endereco ?? '', localizacaoMapa: coordenadasParaTexto(n),
        whatsapp: n.whatsapp ?? '', horario: horarioParaTexto(n.horario),
        categoriaId: n.category_id ?? '', telefone: n.telefone ?? '',
        condicoesEntrega: n.condicoes_entrega ?? '',
        condicoesGarantia: n.condicoes_garantia ?? '', promocao: n.promocao ?? '',
        termosUrl: n.termos_url ?? '', livroReclamacoesUrl: n.livro_reclamacoes_url ?? '',
      });
    }
  }).catch((e) => setErro(e.message));
  useEffect(() => { if (id) carregar(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (negocio === undefined) return <p className="muted">A carregar…</p>;
  if (negocio === null) {
    return (
      <div className="cartao">
        <h1>Negócio não encontrado</h1>
        <p>Este negócio não existe ou não pertence à tua conta.</p>
        <Link href="/">← Os meus negócios</Link>
      </div>
    );
  }

  const estado = estadoParaDono(negocio.status);
  const nomeCategoria = (cid) => categorias.find((c) => c.id === cid)?.name ?? '—';
  const campo = (nome) => ({
    value: form[nome],
    onChange: (e) => setForm({ ...form, [nome]: e.target.value }),
  });
  const campoProduto = (nome) => ({
    value: produtoForm[nome],
    onChange: (e) => setProdutoForm({ ...produtoForm, [nome]: e.target.value }),
  });
  const erroCampo = (nome) => erros[nome] && <span className="erro">{erros[nome]}</span>;
  const erroCampoProduto = (nome) =>
    errosProduto[nome] && <span className="erro">{errosProduto[nome]}</span>;

  async function guardarNegocio(e) {
    e.preventDefault();
    setErro(''); setMensagem('');
    const { ok, erros: ev, dados } = validarEdicaoNegocio(form);
    setErros(ev);
    if (!ok) return;
    try {
      await guardarMeuNegocio(id, dados);
      setMensagem('Dados do negócio guardados.');
      carregar();
    } catch (err) { setErro(err.message); }
  }

  async function submeterProduto(e) {
    e.preventDefault();
    setErro(''); setMensagem('');
    const { ok, erros: ev, dados } = validarProdutoDono(produtoForm);
    setErrosProduto(ev);
    if (!ok) return;
    try {
      await guardarProduto(editando?.id ?? null, id, dados);
      setMensagem(editando ? 'Produto atualizado.' : 'Produto criado.');
      setProdutoForm(PRODUTO_VAZIO); setEditando(null);
      carregar();
    } catch (err) { setErro(err.message); }
  }

  function editarProduto(p) {
    setEditando(p);
    setProdutoForm({
      nome: p.name, tipo: p.tipo, preco: p.price_kz ?? '', stock: p.stock ?? '',
      unidade: p.unidade ?? '', categoriaId: p.category_id ?? '',
      descricao: p.description ?? '', condicoes: p.condicoes ?? '', disponivel: p.ativo !== false,
    });
  }

  async function alternarDisponivel(p) {
    setErro(''); setMensagem('');
    try {
      await guardarProduto(p.id, id, {
        nome: p.name, tipo: p.tipo, precoKz: p.price_kz, stock: p.stock,
        unidade: p.unidade, categoriaId: p.category_id,
        descricao: p.description, condicoes: p.condicoes, ativo: !p.ativo,
      });
      carregar();
    } catch (err) { setErro(err.message); }
  }

  async function apagar(p) {
    if (!window.confirm(`Apagar "${p.name}"? Não dá para desfazer.`)) return;
    setErro(''); setMensagem('');
    try {
      await apagarProduto(p.id, id);
      setMensagem('Produto apagado.');
      if (editando?.id === p.id) { setEditando(null); setProdutoForm(PRODUTO_VAZIO); }
      carregar();
    } catch (err) { setErro(err.message); }
  }

  return (
    <>
      <p><Link href="/">← Os meus negócios</Link></p>
      <h1>{negocio.name}{negocio.is_exemplo ? ' (fictício)' : ''}</h1>
      <p>
        <span className={`estado estado-${negocio.status}`}>{estado.rotulo}</span>
        {' — '}{estado.explicacao}
      </p>
      {negocio.status === 'recusado' && negocio.motivo_recusa && (
        <p className="erro">Motivo da recusa: {negocio.motivo_recusa}</p>
      )}
      {erro && <p className="erro">{erro}</p>}
      {mensagem && <p className="sucesso">{mensagem}</p>}

      <MetricasNegocio negocioId={id} />

      <div className="cartao">
        <h2>Dados do negócio</h2>
        <form onSubmit={guardarNegocio} noValidate>
          <label>Nome * <input {...campo('nome')} />{erroCampo('nome')}</label>
          <label>Categoria
            <select {...campo('categoriaId')}>
              <option value="">Escolhe a categoria</option>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          <label>Bairro * <input {...campo('bairro')} />{erroCampo('bairro')}</label>
          <label>Município
            <select {...campo('municipio')}>
              <option value="">Escolhe o município</option>
              {MUNICIPIOS_LUANDA.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>{erroCampo('municipio')}</label>
          <label>Endereço <input {...campo('endereco')} placeholder="Ex.: Rua 12, junto ao mercado" />{erroCampo('endereco')}</label>
          <label>Localização no mapa <input {...campo('localizacaoMapa')} placeholder="Cola o link do Google Maps do negócio" />{erroCampo('localizacaoMapa')}
            <span className="muted">Opcional. Ajuda os clientes perto de ti a encontrar-te e mostra a distância nas buscas.</span></label>
          <label>WhatsApp * <input {...campo('whatsapp')} placeholder="Ex.: 923 456 789" />{erroCampo('whatsapp')}</label>
          <label>Telefone <input {...campo('telefone')} /></label>
          <label>Horário <input {...campo('horario')} placeholder="Ex.: Seg–Sáb 08h–20h" />{erroCampo('horario')}</label>
          <label>Descrição <textarea rows={3} {...campo('descricao')} />{erroCampo('descricao')}</label>
          <label>Condições de entrega <input {...campo('condicoesEntrega')} /></label>
          <label>Condições de garantia <input {...campo('condicoesGarantia')} /></label>
          <label>Promoção atual <input {...campo('promocao')} /></label>
          <label>Termos e condições (link) <input {...campo('termosUrl')} placeholder="https://…" />{erroCampo('termosUrl')}
            <span className="muted">Opcional. Só se o negócio tiver página de termos.</span></label>
          <label>Livro de reclamações (link) <input {...campo('livroReclamacoesUrl')} placeholder="https://…" />{erroCampo('livroReclamacoesUrl')}
            <span className="muted">Opcional. Aparece na página pública do negócio.</span></label>
          <button type="submit">Guardar dados</button>
        </form>
        <p className="muted">O estado (em análise / visível / suspenso) é
        decidido pela equipa e não pode ser alterado aqui.</p>
      </div>

      <div className="cartao" style={{ overflowX: 'auto' }}>
        <h2>Produtos e serviços ({produtos.length})</h2>
        {produtos.length === 0 && <p className="muted">Ainda sem produtos. Adiciona o primeiro abaixo.</p>}
        {produtos.length > 0 && (
          <table>
            <thead><tr>
              <th>Nome</th><th>Categoria</th><th>Tipo</th><th>Preço</th>
              <th>Stock</th><th>Disponibilidade</th><th>Ações</th>
            </tr></thead>
            <tbody>
              {produtos.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}{p.is_exemplo ? ' (fictício)' : ''}
                    {p.description && <div className="muted">{p.description}</div>}</td>
                  <td>{nomeCategoria(p.category_id)}</td>
                  <td>{p.tipo === 'servico' ? 'Serviço' : 'Produto'}</td>
                  <td>{p.price_kz != null ? formatarPrecoKz(p.price_kz) : '—'}</td>
                  <td>{p.stock ?? '—'}{p.unidade ? ` ${p.unidade}` : ''}</td>
                  <td>{disponibilidadeProduto(p).rotulo}</td>
                  <td><div className="acoes">
                    <button className="secundario" onClick={() => editarProduto(p)}>Editar</button>
                    <button className="secundario" onClick={() => alternarDisponivel(p)}>
                      {p.ativo ? 'Ocultar' : 'Mostrar'}</button>
                    <button className="perigo" onClick={() => apagar(p)}>Apagar</button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="cartao">
        <h2>{editando ? `Editar: ${editando.name}` : 'Novo produto/serviço'}</h2>
        <form onSubmit={submeterProduto} noValidate>
          <label>Nome * <input {...campoProduto('nome')} />{erroCampoProduto('nome')}</label>
          <label>Tipo
            <select {...campoProduto('tipo')}>
              <option value="produto">Produto</option>
              <option value="servico">Serviço</option>
            </select>{erroCampoProduto('tipo')}</label>
          <label>Categoria *
            <select {...campoProduto('categoriaId')}>
              <option value="">Escolhe a categoria</option>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>{erroCampoProduto('categoria')}</label>
          <label>Preço (Kz) * <input {...campoProduto('preco')} placeholder="Ex.: 750 ou 1.500,50" />{erroCampoProduto('preco')}</label>
          <label>Stock <input {...campoProduto('stock')} inputMode="numeric" placeholder="Vazio = sem limite" />{erroCampoProduto('stock')}</label>
          <label>Unidade <input {...campoProduto('unidade')} placeholder="kg, litro, unidade…" /></label>
          <label>Descrição <textarea rows={2} {...campoProduto('descricao')} />{erroCampoProduto('descricao')}</label>
          <label>Condições <input {...campoProduto('condicoes')} placeholder="Ex.: troca em 7 dias com fatura" />{erroCampoProduto('condicoes')}
            <span className="muted">Opcional. Aparece junto ao produto na página pública.</span></label>
          <label className="check">
            <input type="checkbox" checked={produtoForm.disponivel}
              onChange={(e) => setProdutoForm({ ...produtoForm, disponivel: e.target.checked })} />
            Disponível (aparece nas buscas quando o negócio está aprovado)
          </label>
          <div className="acoes">
            <button type="submit">{editando ? 'Guardar alterações' : 'Criar produto'}</button>
            {editando && <button type="button" className="secundario"
              onClick={() => { setEditando(null); setProdutoForm(PRODUTO_VAZIO); }}>Cancelar</button>}
          </div>
        </form>
      </div>
    </>
  );
}
