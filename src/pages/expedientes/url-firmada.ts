/**
 * URL firmada de un documento del OCR (campo `urlFirmada` que entrega Nexus junto al `ref`).
 * Pura (sin imports) para poder probarla con `node --test`.
 * El `ref` sigue siendo la ruta canónica sin firma; la firma viaja aparte y vence (TTL corto).
 */
export function resolverUrlFirmada(urlFirmada: string | null | undefined, origen: string): string | null {
  const u = (urlFirmada ?? '').trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) return u;
  if (!u.startsWith('/') || u.startsWith('//')) return null;
  return `${origen.replace(/\/+$/, '')}${u}`;
}
