// Links públicos escritos pelo dono (termos, livro de reclamações).
// Colunas desde a migração 0001, mas nunca chegavam à página pública.
// Só http(s) sem credenciais vira link; o resto não se mostra.
export function linkPublicoSeguro(bruto?: string | null): string | null {
  const texto = (bruto ?? '').trim();
  if (!texto || texto.length > 500) return null;
  try {
    const url = new URL(texto);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
