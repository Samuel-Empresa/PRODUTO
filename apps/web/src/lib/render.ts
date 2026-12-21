import { formatarKz, linkLocalizacao, linkWhatsApp } from './catalogo';
import { formatarDistancia, type Resultado } from './busca';
import type { Negocio } from './tipos';

export function escapar(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

function iniciais(nome: string): string {
  return nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

const CORES = ['#0b6e4f', '#b45309', '#1d4ed8', '#9333ea', '#be123c', '#0f766e'];
function corAvatar(nome: string): string {
  let h = 0;
  for (const c of nome) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return CORES[h % CORES.length];
}

export function cartaoResultado(r: Resultado): string {
  const { negocio, produto } = r;
  const wa = linkWhatsApp(negocio, produto);
  const dist = formatarDistancia(r.distanciaKm);
  const meta = [negocio.categoria, negocio.bairro, dist].filter(Boolean).join(' · ');
  return `<article class="cartao">
    <div class="cartao-topo">
      <div class="avatar" style="background:${corAvatar(negocio.nome)}" aria-hidden="true">${escapar(iniciais(negocio.nome))}</div>
      <div><h3>${escapar(negocio.nome)}</h3><p class="meta">${escapar(meta)}</p></div>
    </div>
    <p class="produto-nome">${escapar(produto.nome)}</p>
    <p class="preco">${escapar(formatarKz(produto.precoKz))}${produto.unidade ? ` <small>/ ${escapar(produto.unidade)}</small>` : ''}</p>
    ${produto.descricao ? `<p class="descricao">${escapar(produto.descricao)}</p>` : ''}
    <div class="acoes">
      <a class="acao-saber" href="${import.meta.env.BASE_URL}negocio/${encodeURIComponent(negocio.slug)}/">Saber mais</a>
      ${wa ? `<a class="acao-whatsapp" href="${wa}" target="_blank" rel="noopener">Conversar WhatsApp</a>` : '<span></span>'}
      <a class="acao-local" href="${linkLocalizacao(negocio)}" target="_blank" rel="noopener">Localização</a>
    </div>
  </article>`;
}

export function detalheNegocio(negocio: Negocio): string {
  const wa = linkWhatsApp(negocio);
  const produtos = negocio.produtos
    .map((p) => {
      const waP = linkWhatsApp(negocio, p);
      return `<article class="cartao">
        <p class="produto-nome">${escapar(p.nome)}</p>
        <p class="preco">${escapar(formatarKz(p.precoKz))}${p.unidade ? ` <small>/ ${escapar(p.unidade)}</small>` : ''}</p>
        ${p.descricao ? `<p class="descricao">${escapar(p.descricao)}</p>` : ''}
        ${waP ? `<div class="acoes" style="grid-template-columns:1fr"><a class="acao-whatsapp" href="${waP}" target="_blank" rel="noopener">Conversar WhatsApp</a></div>` : ''}
      </article>`;
    })
    .join('');
  const info = [
    negocio.endereco ? `<li><strong>Endereço:</strong> ${escapar(negocio.endereco)}</li>` : '',
    negocio.bairro ? `<li><strong>Bairro:</strong> ${escapar(negocio.bairro)}${negocio.municipio ? `, ${escapar(negocio.municipio)}` : ''} — ${escapar(negocio.cidade)}</li>` : '',
    negocio.horario ? `<li><strong>Horário:</strong> ${escapar(negocio.horario)}</li>` : '',
    `<li><strong>Categoria:</strong> ${escapar(negocio.categoria)}</li>`,
  ].join('');
  return `<header class="negocio-hero"><div class="inner">
      <div class="avatar" style="background:${corAvatar(negocio.nome)}" aria-hidden="true">${escapar(iniciais(negocio.nome))}</div>
      <h1>${escapar(negocio.nome)}</h1>
      <p>${escapar(negocio.descricao ?? '')}</p>
      ${negocio.exemplo ? '<p class="aviso-exemplo">Negócio fictício de exemplo — dados inventados para demonstrar o MVP.</p>' : ''}
    </div></header>
    <main class="negocio-corpo">
      <ul class="info-lista">${info}</ul>
      <h2>Produtos e serviços</h2>
      <div class="catalogo">${produtos || '<p class="vazio">Este negócio ainda não tem produtos no catálogo.</p>'}</div>
      <div class="cta-fixo">
        ${wa ? `<a class="acao-whatsapp" href="${wa}" target="_blank" rel="noopener">Conversar WhatsApp</a>` : '<span></span>'}
        <a class="acao-local" style="background:#fff" href="${linkLocalizacao(negocio)}" target="_blank" rel="noopener">Localização</a>
      </div>
    </main>`;
}
