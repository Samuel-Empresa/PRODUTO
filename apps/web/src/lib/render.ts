import { formatarKz, linkLocalizacao, linkWhatsApp } from './catalogo';
import { formatarDistancia, type Resultado } from './busca';
import type { Negocio } from './tipos';
import { idNegocioReal } from './metricas';
import { dadosPartilha, linkWhatsAppPartilha, textoPartilha } from './partilha';
import { horarioParaTexto } from './horario';
import { promocaoAtiva, textoPrazoPromocao } from './condicoes';
import { estadoStock, rotuloStock } from './disponibilidade';
import { telefoneDoNegocio } from './contato';
import { linkPublicoSeguro } from './links';
import { fotoSegura, temaCapa, type IconeCapa } from './capa';
import { embedVideoSeguro } from './video';
import type { Produto } from './tipos';

// Promoção do dono, só se estiver a valer. Vai com data-promocao-ate
// para o cliente a esconder se expirar depois do build (lib/condicoes.ts).
function linhaPromocao(negocio: Negocio): string {
  if (!promocaoAtiva(negocio.promocao, negocio.promocaoAte)) return '';
  const prazo = textoPrazoPromocao(negocio.promocaoAte);
  const ate = negocio.promocaoAte
    ? ` data-promocao-ate="${escapar(negocio.promocaoAte)}"` : '';
  return `<p class="promocao"${ate}><strong>Promoção:</strong> ${escapar(negocio.promocao!.trim())}${prazo ? ` <small>(${escapar(prazo)})</small>` : ''}</p>`;
}

// Selo aberto/fechado: vai escondido e vazio do build (que não sabe a
// hora da visita) com o horário estruturado em JSON no data-*; o
// cliente preenche-o à hora de Luanda (lib/horario.ts ligarHorarios,
// ligado no Base). Sem JS fica só o horário em texto, nunca um selo
// errado. Sem horário estruturado não há selo.
// Selo de stock do dono: "Esgotado"/"Em stock", sem número exacto.
// Sem stock registado (ou serviço) não há selo — não se inventa.
function seloStock(produto: Produto): string {
  const rotulo = rotuloStock(produto);
  if (!rotulo) return '';
  return `<p class="meta-stock"><span class="selo-stock ${estadoStock(produto)}">${rotulo}</span></p>`;
}

function seloHorario(negocio: Negocio): string {
  if (!negocio.horarioEstruturado) return '';
  return `<span class="selo-horario" data-horario-estado="${escapar(JSON.stringify(negocio.horarioEstruturado))}" hidden></span>`;
}

// Atributo para contar o clique WhatsApp nas métricas do dono
// (lib/metricas.ts). Negócio fictício de exemplo não gera eventos.
function metricaWhatsApp(negocio: Negocio): string {
  return !negocio.exemplo && idNegocioReal(negocio.id)
    ? ` data-metrica-whatsapp="${escapar(negocio.id)}"` : '';
}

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

// Ícones simples da capa (SVG inline, traço 1.8, sem biblioteca):
// cesta (alimentar), tesoura (beleza), telemóvel, t-shirt (moda),
// cruz (farmácia), loja (geral). Decorativos: aria-hidden.
const ICONES_CAPA: Record<IconeCapa, string> = {
  alimentar: '<path d="M4 9h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8L4 9Z"/><path d="M8 9l3.2-5M16 9l-3.2-5M8.5 13v3M12 13v3M15.5 13v3"/>',
  beleza: '<circle cx="6" cy="7" r="2.6"/><circle cx="6" cy="17" r="2.6"/><path d="M8.2 8.8 20 19M8.2 15.2 20 5"/>',
  telemovel: '<rect x="7" y="2.5" width="10" height="19" rx="2.4"/><path d="M10.5 5h3M12 18.6h.01"/>',
  moda: '<path d="M8.5 4 3.8 7.2l2 3.3 2-1.2V20h8.4V9.3l2 1.2 2-3.3L15.5 4a3.6 3.6 0 0 1-7 0Z"/>',
  farmacia: '<path d="M10 3.5h4V10h6.5v4H14v6.5h-4V14H3.5v-4H10Z"/>',
  loja: '<path d="M4.5 9.5 6 4h12l1.5 5.5a3.4 3.4 0 0 1-6.7 1 3.4 3.4 0 0 1-6.6 0 3.4 3.4 0 0 1-1.7-.9Z"/><path d="M5.5 12.5V20h13v-7.5M9.5 20v-4.5h5V20"/>',
};

function iconeCapa(icone: IconeCapa, tamanho: number): string {
  return `<svg width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES_CAPA[icone]}</svg>`;
}

/**
 * Capa grande do topo do cartão (padrão Discover: imagem larga,
 * cantos arredondados). Foto real do Payload se existir e for segura;
 * senão capa CSS determinística por categoria — nunca uma foto falsa
 * a fingir ser o negócio. Selos (promoção/esgotado) sobre a capa,
 * marcador "Guardar" no canto, como nos cartões de receitas.
 */
export function capaCartao(negocio: Negocio, produto?: Produto): string {
  const foto = fotoSegura(produto?.fotoUrl) ?? fotoSegura(negocio.fotoUrl);
  const tema = temaCapa(negocio.categoria, negocio.nome);
  const esgotado = produto ? estadoStock(produto) === 'esgotado' : false;
  const promo = promocaoAtiva(negocio.promocao, negocio.promocaoAte);
  const selos = [
    promo ? '<span class="capa-selo capa-selo-promo">Promoção</span>' : '',
    esgotado ? '<span class="capa-selo capa-selo-esgotado">Esgotado</span>' : '',
    negocio.exemplo ? '<span class="capa-selo">Exemplo fictício</span>' : '',
  ].join('');
  const guardar = `<button type="button" class="btn-guardar" data-guardar="${escapar(negocio.slug)}" aria-pressed="false" aria-label="Guardar ${escapar(negocio.nome)} neste telemóvel"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h11V21L12 16.6 6.5 21Z"/></svg><span class="sr-only" data-guardar-rotulo>Guardar</span></button>`;
  const sobre = `<div class="capa-sobre">${selos ? `<div class="capa-selos">${selos}</div>` : '<span></span>'}${guardar}</div>`;
  if (foto) {
    return `<div class="capa-wrap"><div class="capa capa-foto"><img src="${escapar(foto)}" alt="" loading="lazy" decoding="async" /></div>${sobre}</div>`;
  }
  return `<div class="capa-wrap"><div class="capa" style="background:linear-gradient(135deg,${tema.cores[0]},${tema.cores[1]})" aria-hidden="true">
      <span class="capa-icone">${iconeCapa(tema.icone, 64)}</span>
      <span class="capa-iniciais">${escapar(iniciais(negocio.nome))}</span>
      <span class="capa-rotulo">${escapar(tema.rotulo)}${negocio.bairro ? ` · ${escapar(negocio.bairro)}` : ''}</span>
    </div>${sobre}</div>`;
}

// Botão de partilha do cartão (ícone, como no Discover): reutiliza a
// partilha existente (lib/partilha.ts, delegação no Base). As opções
// WhatsApp/copiar abrem por baixo, tal como no detalhe.
function partilhaCartao(negocio: Negocio): string {
  const dados = dadosPartilha(negocio);
  return `<section class="partilha partilha-cartao" aria-label="Partilhar ${escapar(negocio.nome)}">
      <button type="button" class="btn-partilhar-icone" data-partilha data-nome="${escapar(dados.nome)}"${dados.categoria ? ` data-categoria="${escapar(dados.categoria)}"` : ''}${dados.bairro ? ` data-bairro="${escapar(dados.bairro)}"` : ''} data-slug="${escapar(dados.slug)}" aria-label="Partilhar ${escapar(negocio.nome)}" aria-expanded="false"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="5.5" r="2.6"/><circle cx="18" cy="18.5" r="2.6"/><path d="m8.3 10.8 7.4-4M8.3 13.2l7.4 4"/></svg><span>Partilhar</span></button>
      <div class="partilha-opcoes" hidden>
        {/* href final montado no cliente por ligarPartilha (domínio
            real); no HTML inicial fica "#" para não confundir com os
            links de contacto wa.me/<número> dos cartões. */}
        <a class="acao-whatsapp" data-partilha-whatsapp href="#" target="_blank" rel="noopener noreferrer" aria-label="Partilhar ${escapar(negocio.nome)} no WhatsApp">WhatsApp</a>
        <button type="button" class="acao-copiar" data-partilha-copiar aria-label="Copiar link de ${escapar(negocio.nome)}">Copiar link</button>
        <span class="partilha-estado" role="status" aria-live="polite"></span>
      </div>
    </section>`;
}

/**
 * Cartão do feed estilo Discover, adaptado ao catálogo de Luanda:
 * capa grande no topo → título grande (produto) → fonte/metadados
 * (negócio · bairro · distância, selo aberto) → preço → descrição
 * curta → ações (WhatsApp, localização, partilhar). O mesmo cartão
 * serve feed inicial, resultados de busca e listas bairro/categoria.
 */
export function cartaoResultado(r: Resultado): string {
  const { negocio, produto } = r;
  const wa = linkWhatsApp(negocio, produto);
  const tel = telefoneDoNegocio(negocio);
  const dist = formatarDistancia(r.distanciaKm);
  const selo = seloHorario(negocio);
  const fonte = [negocio.nome, negocio.bairro, dist].filter(Boolean).join(' · ');
  return `<article class="cartao">
    ${capaCartao(negocio, produto)}
    <div class="cartao-corpo">
      <h3 class="cartao-titulo"><a href="${(import.meta.env?.BASE_URL ?? '/')}negocio/${encodeURIComponent(negocio.slug)}/" aria-label="Saber mais sobre ${escapar(negocio.nome)}">${escapar(produto.nome)}</a></h3>
      <p class="cartao-fonte"><span class="avatar avatar-mini" style="background:${corAvatar(negocio.nome)}" aria-hidden="true">${escapar(iniciais(negocio.nome))}</span><span>${escapar(fonte)}</span>${selo}</p>
      <p class="preco">${escapar(formatarKz(produto.precoKz))}${produto.unidade ? ` <small>/ ${escapar(produto.unidade)}</small>` : ''}</p>
      ${seloStock(produto)}
      ${produto.descricao ? `<p class="descricao">${escapar(produto.descricao)}</p>` : ''}
      ${linhaPromocao(negocio)}
      <div class="acoes">
        ${wa ? `<a class="acao-whatsapp"${metricaWhatsApp(negocio)} href="${wa}" target="_blank" rel="noopener noreferrer" aria-label="Conversar no WhatsApp com ${escapar(negocio.nome)} sobre ${escapar(produto.nome)}">Conversar WhatsApp</a>` : tel ? `<a class="acao-whatsapp" href="${tel.link}" aria-label="Ligar para ${escapar(negocio.nome)}">Ligar ${escapar(tel.exibicao)}</a>` : `<a class="acao-saber" href="${(import.meta.env?.BASE_URL ?? '/')}negocio/${encodeURIComponent(negocio.slug)}/">Saber mais</a>`}
        <a class="acao-local" href="${linkLocalizacao(negocio)}" target="_blank" rel="noopener noreferrer" aria-label="Ver localização de ${escapar(negocio.nome)} no mapa">Localização</a>
      </div>
      ${partilhaCartao(negocio)}
    </div>
  </article>`;
}

export function detalheNegocio(negocio: Negocio): string {
  const wa = linkWhatsApp(negocio);
  const tel = telefoneDoNegocio(negocio);
  const produtos = negocio.produtos
    .map((p) => {
      const waP = linkWhatsApp(negocio, p);
      // Miniatura à direita (padrão dos resultados): foto do produto
      // do Payload ou capa CSS pequena da categoria.
      const fotoP = fotoSegura(p.fotoUrl);
      const temaP = temaCapa(negocio.categoria, p.nome);
      const mini = fotoP
        ? `<span class="miniatura"><img src="${escapar(fotoP)}" alt="" loading="lazy" decoding="async" /></span>`
        : `<span class="miniatura" style="background:linear-gradient(135deg,${temaP.cores[0]},${temaP.cores[1]})" aria-hidden="true">${iconeCapa(temaP.icone, 30)}</span>`;
      return `<article class="cartao cartao-produto">
        <div class="produto-linha"><div class="produto-texto">
          <p class="produto-nome">${escapar(p.nome)}</p>
          <p class="preco">${escapar(formatarKz(p.precoKz))}${p.unidade ? ` <small>/ ${escapar(p.unidade)}</small>` : ''}</p>
          ${seloStock(p)}
        </div>${mini}</div>
        ${p.descricao ? `<p class="descricao">${escapar(p.descricao)}</p>` : ''}
        ${p.condicoes ? `<p class="descricao"><strong>Condições:</strong> ${escapar(p.condicoes)}</p>` : ''}
        ${waP ? `<div class="acoes" style="grid-template-columns:1fr"><a class="acao-whatsapp"${metricaWhatsApp(negocio)} href="${waP}" target="_blank" rel="noopener noreferrer" aria-label="Conversar no WhatsApp com ${escapar(negocio.nome)} sobre ${escapar(p.nome)}">Conversar WhatsApp</a></div>` : tel ? `<div class="acoes" style="grid-template-columns:1fr"><a class="acao-whatsapp" href="${tel.link}" aria-label="Ligar para ${escapar(negocio.nome)} sobre ${escapar(p.nome)}">Ligar ${escapar(tel.exibicao)}</a></div>` : ''}
      </article>`;
    })
    .join('');
  const horarioTexto = negocio.horario ?? horarioParaTexto(negocio.horarioEstruturado);
  const selo = seloHorario(negocio);
  const info = [
    negocio.endereco ? `<li><strong>Endereço:</strong> ${escapar(negocio.endereco)}</li>` : '',
    negocio.bairro ? `<li><strong>Bairro:</strong> ${escapar(negocio.bairro)}${negocio.municipio ? `, ${escapar(negocio.municipio)}` : ''} — ${escapar(negocio.cidade)}</li>` : '',
    horarioTexto ? `<li><strong>Horário:</strong> ${escapar(horarioTexto)}${selo ? ` ${selo}` : ''}</li>` : '',
    tel ? `<li><strong>Telefone:</strong> <a href="${tel.link}">${escapar(tel.exibicao)}</a></li>` : '',
    negocio.condicoesEntrega ? `<li><strong>Entrega:</strong> ${escapar(negocio.condicoesEntrega)}</li>` : '',
    negocio.condicoesGarantia ? `<li><strong>Garantia:</strong> ${escapar(negocio.condicoesGarantia)}</li>` : '',
    linkPublicoSeguro(negocio.termosUrl) ? `<li><a href="${escapar(linkPublicoSeguro(negocio.termosUrl)!)}" target="_blank" rel="noopener noreferrer">Termos e condições</a></li>` : '',
    linkPublicoSeguro(negocio.livroReclamacoesUrl) ? `<li><a href="${escapar(linkPublicoSeguro(negocio.livroReclamacoesUrl)!)}" target="_blank" rel="noopener noreferrer">Livro de reclamações</a></li>` : '',
    `<li><strong>Categoria:</strong> ${escapar(negocio.categoria)}</li>`,
  ].join('');
  // Partilha pública da página (lib/partilha.ts): só nome/categoria/
  // bairro/slug nos data-*; o URL absoluto e o href final do WhatsApp
  // são montados no cliente (o build não conhece o domínio real).
  const dados = dadosPartilha(negocio);
  const partilha = `<section class="partilha" aria-label="Partilhar este negócio">
        <button type="button" class="acao-partilhar" data-partilha data-nome="${escapar(dados.nome)}"${dados.categoria ? ` data-categoria="${escapar(dados.categoria)}"` : ''}${dados.bairro ? ` data-bairro="${escapar(dados.bairro)}"` : ''} data-slug="${escapar(dados.slug)}" aria-label="Partilhar ${escapar(negocio.nome)}" aria-expanded="false">Partilhar</button>
        <div class="partilha-opcoes" hidden>
          <a class="acao-whatsapp" data-partilha-whatsapp href="${escapar(linkWhatsAppPartilha(textoPartilha(dados), ''))}" target="_blank" rel="noopener noreferrer" aria-label="Partilhar ${escapar(negocio.nome)} no WhatsApp">WhatsApp</a>
          <button type="button" class="acao-copiar" data-partilha-copiar aria-label="Copiar link de ${escapar(negocio.nome)}">Copiar link</button>
          <span class="partilha-estado" role="status" aria-live="polite"></span>
        </div>
      </section>`;
  return `<header class="negocio-hero"><div class="inner">
      ${capaCartao(negocio)}
      <p class="cartao-fonte negocio-fonte"><span class="avatar avatar-mini" style="background:${corAvatar(negocio.nome)}" aria-hidden="true">${escapar(iniciais(negocio.nome))}</span><span>${escapar([negocio.categoria, negocio.bairro, negocio.cidade].filter(Boolean).join(' · '))}</span>${selo}</p>
      <h1>${escapar(negocio.nome)}</h1>
      <p>${escapar(negocio.descricao ?? '')}</p>
      ${negocio.exemplo ? '<p class="aviso-exemplo">Negócio fictício de exemplo — dados inventados para demonstrar o MVP.</p>' : ''}
    </div></header>
    <main class="negocio-corpo" id="conteudo" tabindex="-1">
      <ul class="info-lista">${info}</ul>
      ${videoNegocio(negocio)}
      ${linhaPromocao(negocio)}
      ${partilha}
      <h2>Produtos e serviços</h2>
      <div class="catalogo">${produtos || '<p class="vazio">Este negócio ainda não tem produtos no catálogo.</p>'}</div>
      <div class="cta-fixo">
        ${wa ? `<a class="acao-whatsapp"${metricaWhatsApp(negocio)} href="${wa}" target="_blank" rel="noopener noreferrer" aria-label="Conversar no WhatsApp com ${escapar(negocio.nome)}">Conversar WhatsApp</a>` : tel ? `<a class="acao-whatsapp" href="${tel.link}" aria-label="Ligar para ${escapar(negocio.nome)}">Ligar ${escapar(tel.exibicao)}</a>` : '<span></span>'}
        <a class="acao-local" style="background:#fff" href="${linkLocalizacao(negocio)}" target="_blank" rel="noopener noreferrer" aria-label="Ver localização de ${escapar(negocio.nome)} no mapa">Localização</a>
      </div>
    </main>`;
}

/** Resultado em lista estilo página de pesquisa (capturas Samuel):
 *  favicon circular + negócio + bairro/URL pequeno, título azul
 *  grande, snippet cinzento, linha preço · stock · horário.
 *  Sem estrelas inventadas: só dados reais do catálogo. */
export function resultadoLista(r: Resultado): string {
  const { negocio, produto } = r;
  const wa = linkWhatsApp(negocio, produto);
  const tel = telefoneDoNegocio(negocio);
  const dist = formatarDistancia(r.distanciaKm);
  const rotulo = rotuloStock(produto);
  const meta = [
    formatarKz(produto.precoKz) + (produto.unidade ? ` / ${produto.unidade}` : ''),
    rotulo,
    dist,
  ].filter(Boolean).join(' · ');
  const foto = fotoSegura(produto.fotoUrl) ?? fotoSegura(negocio.fotoUrl);
  const tema = temaCapa(negocio.categoria, produto.nome);
  const mini = foto
    ? `<span class="res-mini"><img src="${escapar(foto)}" alt="" loading="lazy" decoding="async" /></span>`
    : `<span class="res-mini" style="background:linear-gradient(135deg,${tema.cores[0]},${tema.cores[1]})" aria-hidden="true">${iconeCapa(tema.icone, 34)}</span>`;
  return `<article class="res-item">
    <div class="res-fonte">
      <span class="res-favicon" style="background:${corAvatar(negocio.nome)}" aria-hidden="true">${escapar(iniciais(negocio.nome))}</span>
      <span class="res-fonte-texto"><span class="res-negocio">${escapar(negocio.nome)}</span>
      <span class="res-url">${escapar([negocio.bairro, negocio.municipio, negocio.cidade].filter(Boolean).join(' · '))}</span></span>
      <span class="res-dots" aria-hidden="true">⋮</span>
    </div>
    <div class="res-corpo"><div class="res-texto">
      <h3 class="res-titulo"><a href="${(import.meta.env?.BASE_URL ?? '/')}negocio/${encodeURIComponent(negocio.slug)}/">${escapar(produto.nome)} — ${escapar(negocio.nome)}</a></h3>
      <p class="res-snippet">${escapar(produto.descricao ?? negocio.descricao ?? '')}</p>
      <p class="res-meta">${escapar(meta)} ${seloHorario(negocio)}</p>
      <p class="res-acoes">${wa ? `<a class="res-wa"${metricaWhatsApp(negocio)} href="${wa}" target="_blank" rel="noopener noreferrer">Conversar WhatsApp</a>` : tel ? `<a class="res-wa" href="${tel.link}">Ligar ${escapar(tel.exibicao)}</a>` : ''}<a href="${linkLocalizacao(negocio)}" target="_blank" rel="noopener noreferrer">Localização</a></p>
    </div>${mini}</div>
  </article>`;
}

/** Cartão de grelha 2 colunas (capturas: imagem quadrada arredondada,
 *  bookmark no canto, título azul, fonte, meta). */
export function cartaoGrelha(r: Resultado): string {
  const { negocio, produto } = r;
  const foto = fotoSegura(produto.fotoUrl) ?? fotoSegura(negocio.fotoUrl);
  const tema = temaCapa(negocio.categoria, produto.nome);
  const img = foto
    ? `<span class="grelha-img"><img src="${escapar(foto)}" alt="" loading="lazy" decoding="async" /></span>`
    : `<span class="grelha-img" style="background:linear-gradient(135deg,${tema.cores[0]},${tema.cores[1]})" aria-hidden="true">${iconeCapa(tema.icone, 52)}</span>`;
  return `<article class="grelha-cartao">
    <div class="grelha-img-wrap">${img}
      <button type="button" class="btn-guardar grelha-guardar" data-guardar="${escapar(negocio.slug)}" aria-pressed="false" aria-label="Guardar ${escapar(negocio.nome)}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h11V21L12 16.6 6.5 21Z"/></svg><span class="sr-only" data-guardar-rotulo>Guardar</span></button>
    </div>
    <h3 class="grelha-titulo"><a href="${(import.meta.env?.BASE_URL ?? '/')}negocio/${encodeURIComponent(negocio.slug)}/">${escapar(produto.nome)}</a></h3>
    <p class="grelha-fonte">${escapar(negocio.nome)}${negocio.bairro ? ` · ${escapar(negocio.bairro)}` : ''}</p>
    <p class="grelha-meta">${escapar(formatarKz(produto.precoKz))}${rotuloStock(produto) ? ` · ${escapar(rotuloStock(produto)!)}` : ''}</p>
  </article>`;
}

/** Vídeo real do negócio (YouTube-nocookie/Vimeo). Sem video_url
 *  válido não há bloco nenhum — nunca um vídeo inventado. */
export function videoNegocio(negocio: Negocio): string {
  const video = embedVideoSeguro(negocio.videoUrl);
  if (!video) return '';
  return `<section class="video-negocio" aria-label="Vídeo de ${escapar(negocio.nome)}">
      <div class="video-moldura"><iframe src="${escapar(video.embed)}" title="Vídeo de ${escapar(negocio.nome)}" loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
    </section>`;
}

/** Cartão da aba Negócios: o negócio em si (sem duplicar produtos). */
export function cartaoNegocio(negocio: Negocio): string {
  const wa = linkWhatsApp(negocio);
  const tel = telefoneDoNegocio(negocio);
  const fonte = [negocio.categoria, negocio.bairro, negocio.municipio].filter(Boolean).join(' · ');
  const nProdutos = negocio.produtos.length;
  return `<article class="cartao">
    ${capaCartao(negocio)}
    <div class="cartao-corpo">
      <h3 class="cartao-titulo"><a href="${(import.meta.env?.BASE_URL ?? '/')}negocio/${encodeURIComponent(negocio.slug)}/">${escapar(negocio.nome)}</a></h3>
      <p class="cartao-fonte"><span>${escapar(fonte)}</span>${seloHorario(negocio)}</p>
      ${negocio.descricao ? `<p class="descricao">${escapar(negocio.descricao)}</p>` : ''}
      <p class="meta">${nProdutos === 1 ? '1 produto/serviço no catálogo' : `${nProdutos} produtos/serviços no catálogo`}</p>
      ${linhaPromocao(negocio)}
      <div class="acoes">
        ${wa ? `<a class="acao-whatsapp"${metricaWhatsApp(negocio)} href="${wa}" target="_blank" rel="noopener noreferrer" aria-label="Conversar no WhatsApp com ${escapar(negocio.nome)}">Conversar WhatsApp</a>` : tel ? `<a class="acao-whatsapp" href="${tel.link}" aria-label="Ligar para ${escapar(negocio.nome)}">Ligar ${escapar(tel.exibicao)}</a>` : `<a class="acao-saber" href="${(import.meta.env?.BASE_URL ?? '/')}negocio/${encodeURIComponent(negocio.slug)}/">Saber mais</a>`}
        <a class="acao-local" href="${linkLocalizacao(negocio)}" target="_blank" rel="noopener noreferrer" aria-label="Ver localização de ${escapar(negocio.nome)} no mapa">Localização</a>
      </div>
      ${partilhaCartao(negocio)}
    </div>
  </article>`;
}

/** Cartão da aba Imagens: tocar abre o visualizador (data-imagem-*).
 *  Sem foto real usa a ilustração da categoria, identificada como tal. */
export function cartaoImagem(r: Resultado): string {
  const { negocio, produto } = r;
  const foto = fotoSegura(produto.fotoUrl) ?? fotoSegura(negocio.fotoUrl);
  const tema = temaCapa(negocio.categoria, produto.nome);
  const img = foto
    ? `<span class="grelha-img"><img src="${escapar(foto)}" alt="" loading="lazy" decoding="async" /></span>`
    : `<span class="grelha-img" style="background:linear-gradient(135deg,${tema.cores[0]},${tema.cores[1]})" aria-hidden="true">${iconeCapa(tema.icone, 52)}</span>`;
  const wa = linkWhatsApp(negocio, produto);
  const tel = telefoneDoNegocio(negocio);
  return `<article class="grelha-cartao">
    <button type="button" class="imagem-abrir" data-imagem-abrir
      data-foto="${escapar(foto ?? '')}" data-produto="${escapar(produto.nome)}"
      data-preco="${escapar(formatarKz(produto.precoKz))}" data-negocio="${escapar(negocio.nome)}"
      data-slug="${escapar(negocio.slug)}" data-ilustracao="${foto ? '' : '1'}"
      data-whatsapp="${escapar(wa ?? '')}" data-telefone="${escapar(tel?.link ?? '')}"
      data-telefone-exibicao="${escapar(tel?.exibicao ?? '')}"
      data-localizacao="${escapar(linkLocalizacao(negocio))}"
      aria-label="Ver ${escapar(produto.nome)} de ${escapar(negocio.nome)}">
      ${img}
      ${foto ? '' : '<span class="imagem-selo">Ilustração</span>'}
    </button>
    <h3 class="grelha-titulo"><a href="${(import.meta.env?.BASE_URL ?? '/')}negocio/${encodeURIComponent(negocio.slug)}/">${escapar(produto.nome)}</a></h3>
    <p class="grelha-fonte">${escapar(negocio.nome)}${negocio.bairro ? ` · ${escapar(negocio.bairro)}` : ''}</p>
    <p class="grelha-meta">${escapar(formatarKz(produto.precoKz))}</p>
  </article>`;
}
