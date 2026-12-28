import exemploJson from '../data/catalogo-exemplo.json';
import { analisarHorario, horarioParaTexto } from './horario.ts';
import type { Catalogo, HorarioEstruturado, Negocio, Produto } from './tipos';
import { estaEsgotado } from './disponibilidade.ts';

/**
 * Fonte de dados do MVP.
 * - Se PUBLIC_SUPABASE_URL e PUBLIC_SUPABASE_ANON_KEY existirem, tenta ler
 *   do Supabase via REST (tabelas businesses/products/categories do esquema
 *   em supabase/migrations/0001_esquema_inicial.sql, leitura pública por RLS).
 * - Se não existirem, se a rede falhar ou se vier vazio, usa o JSON local
 *   de exemplo (claramente fictício).
 * Nunca usa service_role nem pede credenciais ao utilizador.
 */

export function catalogoExemplo(): Catalogo {
  // O JSON de exemplo guarda o horário no mesmo formato estruturado
  // da base real; texto legível e selo derivam dele como nos reais.
  const negocios = (exemploJson.negocios as unknown as Negocio[]).map((n) => {
    const h = horarioDoRegisto((n as { horario?: unknown }).horario);
    return { ...n, horario: h.horario, horarioEstruturado: h.horarioEstruturado, exemplo: true };
  });
  return { negocios, fonte: 'exemplo' };
}

function texto(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v : undefined;
}

/**
 * Horário vindo da base/exemplo → texto legível + estruturado validado.
 * - Estruturado {seg:{abre,fecha},...} (o que registo/dono gravam):
 *   texto derivado ("Seg–Sáb 08h–20h") e estruturado para o selo
 *   aberto/fechado. Antes isto caía fora: os valores não são strings,
 *   por isso negócios reais não mostravam horário nenhum.
 * - Formato antigo da seed {seg_sab: '07:00-20:00'}: analisarHorario
 *   também o aceita (é o que os negócios de exemplo na base têm).
 * - Texto livre ou {texto: '...'} (dados antigos/manuais): mostra-se
 *   tal como está, sem selo — não se inventa estado a partir de texto.
 * - Outro objeto com valores texto: junta-se como antes, sem selo.
 */
function horarioDoRegisto(h: unknown): {
  horario?: string;
  horarioEstruturado?: HorarioEstruturado;
} {
  const estruturado = analisarHorario(h);
  if (estruturado) {
    return { horario: horarioParaTexto(estruturado), horarioEstruturado: estruturado };
  }
  if (typeof h === 'string') return { horario: texto(h) };
  if (h && typeof h === 'object') {
    const o = h as Record<string, unknown>;
    if (typeof o.texto === 'string') return { horario: texto(o.texto) };
    const partes = Object.entries(o)
      .filter(([, v]) => typeof v === 'string')
      .map(([k, v]) => `${k}: ${v as string}`);
    return { horario: partes.length ? partes.join(' · ') : undefined };
  }
  return {};
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapearNegocio(row: any): Negocio {
  const produtos: Produto[] = Array.isArray(row.products)
    ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
      row.products
        .filter((p: any) => p.ativo !== false)
        .map((p: any) => ({
          id: String(p.id),
          nome: String(p.name ?? 'Produto'),
          tipo: p.tipo === 'servico' ? 'servico' : 'produto',
          precoKz:
            p.price_kz === null || p.price_kz === undefined
              ? null
              : Number(p.price_kz),
          unidade: texto(p.unidade),
          // Stock do dono: antes caía fora e o esgotado aparecia
          // como disponível (lib/disponibilidade.ts).
          stock:
            typeof p.stock === 'number' && Number.isFinite(p.stock) && p.stock >= 0
              ? p.stock
              : null,
          descricao: texto(p.description),
          // Foto real quando o Payload/CMS a entregar (lib/capa.ts
          // valida); sem coluna/foto, o cartão usa a capa CSS.
          fotoUrl: texto(p.foto_url) ?? texto(p.fotoUrl),
          condicoes: texto(p.condicoes),
          tags: [],
        }))
    : [];
  const horario = horarioDoRegisto(row.horario);
  return {
    id: String(row.id),
    slug: String(row.slug ?? row.id),
    nome: String(row.name ?? 'Negócio'),
    categoria: texto(row.categories?.name) ?? 'Negócio local',
    descricao: texto(row.description),
    fotoUrl: texto(row.foto_url) ?? texto(row.fotoUrl),
    bairro: texto(row.bairro),
    municipio: texto(row.municipio),
    cidade: texto(row.cidade) ?? 'Luanda',
    endereco: texto(row.endereco),
    horario: horario.horario,
    horarioEstruturado: horario.horarioEstruturado,
    whatsapp: texto(row.whatsapp),
    // Telefone alternativo do dono: antes caía fora e quem não usa
    // WhatsApp não tinha como ligar (lib/contato.ts valida).
    telefone: texto(row.telefone),
    // Condições que o dono preenche na área do dono: antes caíam fora
    // do mapeamento e nunca apareciam na página pública.
    condicoesEntrega: texto(row.condicoes_entrega),
    condicoesGarantia: texto(row.condicoes_garantia),
    promocao: texto(row.promocao),
    promocaoAte: texto(row.promocao_ate),
    videoUrl: texto(row.video_url) ?? texto(row.videoUrl),
    termosUrl: texto(row.termos_url),
    livroReclamacoesUrl: texto(row.livro_reclamacoes_url),
    latitude: typeof row.latitude === 'number' ? row.latitude : null,
    longitude: typeof row.longitude === 'number' ? row.longitude : null,
    tags: [],
    produtos,
    exemplo: row.is_exemplo === true,
  };
}

export async function carregarCatalogo(): Promise<Catalogo> {
  const url = import.meta.env.PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
  const anon = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return catalogoExemplo();

  try {
    const query =
      'select=*,categories(name,slug),products(*)&ativo=eq.true&order=name.asc';
    const res = await fetch(`${url}/rest/v1/businesses?${query}`, {
      headers: { apikey: anon, Authorization: `Bearer ${anon}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return catalogoExemplo();
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return catalogoExemplo();
    return { negocios: rows.map(mapearNegocio), fonte: 'supabase' };
  } catch {
    return catalogoExemplo();
  }
}

export function formatarKz(preco: number | null | undefined): string {
  if (preco === null || preco === undefined || Number.isNaN(preco)) {
    return 'Preço a confirmar';
  }
  const inteiro = Math.round(preco);
  return `${inteiro.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} Kz`;
}

export function linkWhatsApp(negocio: Negocio, produto?: Produto): string | null {
  const numero = (negocio.whatsapp ?? '').replace(/\D/g, '');
  if (!numero) return null;
  const textoMsg = produto
    ? estaEsgotado(produto)
      ? `Olá, vi "${produto.nome}" (${formatarKz(produto.precoKz)}) no catálogo, mas aparece esgotado. Quando volta a estar disponível?`
      : `Olá, vi "${produto.nome}" (${formatarKz(produto.precoKz)}) no catálogo e gostaria de saber mais. Ainda está disponível?`
    : `Olá, vi o vosso negócio "${negocio.nome}" no catálogo e gostaria de saber mais.`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(textoMsg)}`;
}

export function linkLocalizacao(negocio: Negocio): string {
  if (negocio.latitude != null && negocio.longitude != null) {
    return `https://www.google.com/maps/search/?api=1&query=${negocio.latitude},${negocio.longitude}`;
  }
  // Com endereço indicado pelo dono, a pesquisa no mapa usa a rua —
  // antes só nome+bairro, mesmo quando o endereço já vinha da base.
  const q = [negocio.nome, negocio.endereco, negocio.bairro, negocio.cidade]
    .filter(Boolean)
    .join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
