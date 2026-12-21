import exemploJson from '../data/catalogo-exemplo.json';
import type { Catalogo, Negocio, Produto } from './tipos';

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
  const negocios = (exemploJson.negocios as Negocio[]).map((n) => ({
    ...n,
    exemplo: true,
  }));
  return { negocios, fonte: 'exemplo' };
}

function texto(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v : undefined;
}

function horarioTexto(h: unknown): string | undefined {
  if (typeof h === 'string') return texto(h);
  if (h && typeof h === 'object') {
    const o = h as Record<string, unknown>;
    if (typeof o.texto === 'string') return o.texto;
    const partes = Object.entries(o)
      .filter(([, v]) => typeof v === 'string')
      .map(([k, v]) => `${k}: ${v as string}`);
    return partes.length ? partes.join(' · ') : undefined;
  }
  return undefined;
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
          descricao: texto(p.description) ?? texto(p.condicoes),
          tags: [],
        }))
    : [];
  return {
    id: String(row.id),
    slug: String(row.slug ?? row.id),
    nome: String(row.name ?? 'Negócio'),
    categoria: texto(row.categories?.name) ?? 'Negócio local',
    descricao: texto(row.description),
    bairro: texto(row.bairro),
    municipio: texto(row.municipio),
    cidade: texto(row.cidade) ?? 'Luanda',
    endereco: texto(row.endereco),
    horario: horarioTexto(row.horario),
    whatsapp: texto(row.whatsapp),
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
    ? `Olá, vi "${produto.nome}" (${formatarKz(produto.precoKz)}) no catálogo e gostaria de saber mais. Ainda está disponível?`
    : `Olá, vi o vosso negócio "${negocio.nome}" no catálogo e gostaria de saber mais.`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(textoMsg)}`;
}

export function linkLocalizacao(negocio: Negocio): string {
  if (negocio.latitude != null && negocio.longitude != null) {
    return `https://www.google.com/maps/search/?api=1&query=${negocio.latitude},${negocio.longitude}`;
  }
  const q = [negocio.nome, negocio.bairro, negocio.cidade]
    .filter(Boolean)
    .join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
