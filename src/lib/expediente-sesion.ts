/**
 * Utilidades puras de la sesión corta de la página pública de expedientes.
 * Sin dependencias del portal: se prueban con `node --test src/lib/expediente-sesion.test.mjs`.
 */

export const CLAVE_SESION = 'expediente_sesion';

export interface SesionPublica {
  sesion: string;
  /** ISO. */
  expiraEn: string;
}

type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function leerSesion(almacen: Almacen | null | undefined, ahora = Date.now()): SesionPublica | null {
  if (!almacen) return null;
  try {
    const crudo = almacen.getItem(CLAVE_SESION);
    if (!crudo) return null;
    const o = JSON.parse(crudo) as Partial<SesionPublica>;
    if (typeof o.sesion !== 'string' || !o.sesion || typeof o.expiraEn !== 'string') {
      almacen.removeItem(CLAVE_SESION);
      return null;
    }
    const t = Date.parse(o.expiraEn);
    if (!Number.isFinite(t) || t <= ahora) {
      almacen.removeItem(CLAVE_SESION);
      return null;
    }
    return { sesion: o.sesion, expiraEn: o.expiraEn };
  } catch {
    return null;
  }
}

export function guardarSesion(almacen: Almacen | null | undefined, s: SesionPublica): void {
  try {
    almacen?.setItem(CLAVE_SESION, JSON.stringify(s));
  } catch {
    /* almacenamiento bloqueado: la sesión queda solo en memoria */
  }
}

export function borrarSesion(almacen: Almacen | null | undefined): void {
  try {
    almacen?.removeItem(CLAVE_SESION);
  } catch {
    /* nada */
  }
}

/** Instante (ms) del vencimiento más cercano entre las fechas ISO válidas; null si no hay. */
export function vencimientoMasCercano(...isos: (string | null | undefined)[]): number | null {
  const ts = isos
    .map((i) => (i ? Date.parse(i) : NaN))
    .filter((t) => Number.isFinite(t));
  return ts.length ? Math.min(...ts) : null;
}

export interface PlanCierre {
  /** Cuándo cerrar por inactividad o vencimiento (el primero). */
  cierraEn: number;
  /** Cuándo avisar (1 min antes del cierre por inactividad); null si ya pasó. */
  avisaEn: number | null;
  motivo: 'inactividad' | 'vencimiento';
}

/** Calcula el cierre: lo que ocurra primero entre la inactividad y el vencimiento de la sesión. */
export function planCierre(
  ultimaActividad: number,
  inactividadMs: number,
  avisoMs: number,
  vencimiento: number | null,
): PlanCierre {
  const porInactividad = ultimaActividad + inactividadMs;
  if (vencimiento !== null && vencimiento <= porInactividad) {
    return { cierraEn: vencimiento, avisaEn: null, motivo: 'vencimiento' };
  }
  return { cierraEn: porInactividad, avisaEn: porInactividad - avisoMs, motivo: 'inactividad' };
}

export interface ErrorPublicoInfo {
  kind: 'enlace_usado' | 'sesion_vencida' | 'enlace_vencido' | 'enlace_invalido' | null;
}

/** Lee `code` y luego el status. Devuelve null si no es un caso propio de la sesión/enlace. */
export function clasificarErrorPublico(
  status: number | undefined,
  code: string,
  mensaje: string,
): ErrorPublicoInfo['kind'] {
  const c = code.toLowerCase();
  if (c === 'enlace_usado') return 'enlace_usado';
  if (c === 'sesion_vencida') return 'sesion_vencida';
  if (c === 'enlace_vencido' || c === 'enlace_revocado') return 'enlace_vencido';
  if (c === 'enlace_invalido') return 'enlace_invalido';
  if (!c && status === 410 && /utiliz|recibimos/i.test(mensaje)) return 'enlace_usado';
  return null;
}
