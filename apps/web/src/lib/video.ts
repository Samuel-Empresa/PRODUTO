/**
 * Vídeos dos negócios: só embeds de fontes permitidas (YouTube sem
 * cookies e Vimeo), a partir de um URL escrito pelo dono/equipa.
 * Qualquer outro URL não vira iframe — no máximo link externo seguro.
 * Nunca se inventam vídeos: sem video_url, a aba mostra estado vazio.
 */

export interface VideoSeguro {
  /** URL de embed para iframe */
  embed: string;
  fonte: 'youtube' | 'vimeo';
}

const ID_YOUTUBE = /^[A-Za-z0-9_-]{6,20}$/;

export function embedVideoSeguro(bruto?: string | null): VideoSeguro | null {
  const texto = (bruto ?? '').trim();
  if (!texto || texto.length > 500) return null;
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const host = url.hostname.replace(/^www\.|^m\./, '');

  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    let id = url.searchParams.get('v') ?? '';
    if (!id) {
      const m = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/);
      id = m?.[1] ?? '';
    }
    if (!ID_YOUTUBE.test(id)) return null;
    return { embed: `https://www.youtube-nocookie.com/embed/${id}`, fonte: 'youtube' };
  }
  if (host === 'youtu.be') {
    const id = url.pathname.replace(/^\//, '');
    if (!ID_YOUTUBE.test(id)) return null;
    return { embed: `https://www.youtube-nocookie.com/embed/${id}`, fonte: 'youtube' };
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = url.pathname.match(/\/(?:video\/)?(\d{5,15})/);
    if (!m) return null;
    return { embed: `https://player.vimeo.com/video/${m[1]}`, fonte: 'vimeo' };
  }
  return null;
}
