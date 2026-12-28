// Rota dinâmica com export estático (output:'export'): gera-se um
// único HTML placeholder (/negocios/demo/). No Cloudflare Pages,
// public/_redirects serve esse HTML para qualquer /negocios/<id>
// (rewrite 200, URL intacto) e o componente cliente lê o id real
// do URL. Os dados vêm do Supabase REST no browser (RLS por dono),
// por isso nenhum dado de negócio fica gravado no HTML.
import GerirNegocio from './GerirNegocio.jsx';

export function generateStaticParams() {
  return [{ id: 'demo' }];
}

export default function PaginaNegocio() {
  return <GerirNegocio />;
}
