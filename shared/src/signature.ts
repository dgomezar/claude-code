/**
 * Firma del cliente sull'informativa privacy, disegnata con il dito.
 * Si salva come tratti vettoriali (comandi SVG "M x y L x y …" a coordinate intere): pochi KB, nessun file immagine.
 */
export interface Signature {
  /** Un elemento per ogni tratto. */
  paths: string[];
  /** Dimensioni del riquadro in cui è stata disegnata (per ridisegnarla in proporzione). */
  width: number;
  height: number;
  /** Data e ora della firma (ISO). */
  signedAt: string;
}

/** Limite di dimensione della firma: ben sotto i 400 KB di un elemento DynamoDB. */
export const MAX_SIGNATURE_CHARS = 60_000;

const PATH_RE = /^M\d{1,4} \d{1,4}( L\d{1,4} \d{1,4})*$/;

/** Controlla una firma arrivata dall'esterno; restituisce undefined se assente o non valida. */
export function sanitizeSignature(x: unknown): Signature | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const s = x as Record<string, unknown>;
  if (!Array.isArray(s.paths) || s.paths.length === 0 || s.paths.length > 500) return undefined;
  if (!s.paths.every((p) => typeof p === 'string' && PATH_RE.test(p))) return undefined;
  if (s.paths.reduce((n: number, p: string) => n + p.length, 0) > MAX_SIGNATURE_CHARS) return undefined;
  const dim = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 4000;
  if (!dim(s.width) || !dim(s.height)) return undefined;
  if (typeof s.signedAt !== 'string' || Number.isNaN(Date.parse(s.signedAt))) return undefined;
  return { paths: s.paths as string[], width: Math.round(s.width as number), height: Math.round(s.height as number), signedAt: new Date(s.signedAt).toISOString() };
}

/** Converte una lista di punti in un tratto SVG. */
export function pointsToPath(points: { x: number; y: number }[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${Math.max(0, Math.round(p.x))} ${Math.max(0, Math.round(p.y))}`).join(' ');
}

/** Documento SVG autonomo con la firma (per scaricarla o archiviarla). */
export function signatureToSvg(sig: Signature): string {
  const paths = sig.paths.map((d) => `<path d="${d}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sig.width} ${sig.height}" width="${sig.width}" height="${sig.height}">`
    + `<g fill="none" stroke="#111" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`;
}
