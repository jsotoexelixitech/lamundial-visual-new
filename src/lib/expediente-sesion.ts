/**
 * Utilidades puras de la sesión corta de la página pública de expedientes.
 * Sin dependencias del portal: se prueban con `node --test src/lib/expediente-sesion.test.mjs`.
 */

export const CLAVE_SESION = 'expediente_sesion';

export interface SesionPublica {
  sesion: string;
  /** ISO. */
  expiraEn: string;
  /** `poliza` = acceso sin código (credencial por header). Ausente = flujo con código/enlace. */
  modo?: 'poliza';
  /** ms epoch de la última actividad: tras recargar (F5) el reloj de inactividad NO se reinicia. */
  ultimaActividad?: number;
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
    const ua =
      typeof o.ultimaActividad === 'number' && Number.isFinite(o.ultimaActividad) ? o.ultimaActividad : undefined;
    return {
      sesion: o.sesion,
      expiraEn: o.expiraEn,
      ...(o.modo === 'poliza' ? { modo: 'poliza' as const } : {}),
      ...(ua !== undefined ? { ultimaActividad: ua } : {}),
    };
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

/** Anota la última actividad en la sesión guardada (para que F5 no reinicie el reloj de inactividad). */
export function anotarActividad(almacen: Almacen | null | undefined, ts: number): void {
  try {
    const crudo = almacen?.getItem(CLAVE_SESION);
    if (!almacen || !crudo) return;
    const o = JSON.parse(crudo) as SesionPublica;
    almacen.setItem(CLAVE_SESION, JSON.stringify({ ...o, ultimaActividad: ts }));
  } catch {
    /* nada */
  }
}

/** Texto único cuando la sesión sin código termina (inactividad, vencimiento, cierre o 401). */
export const TEXTO_SESION_TERMINO =
  'Su sesión terminó. Para continuar, ingrese de nuevo su cédula o RIF y su número de póliza o placa.';

/** Mensajes locales del acceso por póliza o placa: nunca se muestra el texto que envía el servidor. */
export const TEXTO_ACCESO_NO_COINCIDE =
  'No encontramos documentos pendientes con los datos indicados. Verifique su cédula o RIF y su número de póliza o placa.';
export const TEXTO_ACCESO_DEMASIADOS = 'Demasiados intentos. Espere unos minutos e intente de nuevo.';

export type ErrorSesionPoliza =
  | 'sesion_vencida'
  | 'no_coincide'
  | 'demasiados'
  | 'tipo_no_pendiente'
  | 'archivo_grande'
  | 'archivo_no_valido'
  | 'apagado';

/** Clasifica un error de las rutas de sesión sin código (credencial en header). */
export function clasificarErrorSesionPoliza(status: number | undefined, code: string): ErrorSesionPoliza | null {
  const c = code.toLowerCase();
  if (status === 401 || c === 'sesion_vencida') return 'sesion_vencida';
  if (status === 429 || c === 'demasiados_intentos') return 'demasiados';
  if (c === 'datos_no_coinciden') return 'no_coincide';
  if (c === 'tipo_no_pendiente' || status === 409) return 'tipo_no_pendiente';
  if (status === 413) return 'archivo_grande';
  if (c === 'archivo_no_valido' || status === 415) return 'archivo_no_valido';
  if (status === 422) return 'no_coincide';
  if (status === 404 || status === 503) return 'apagado';
  return null;
}

/** Quita `?t=` de una URL (el token jamás debe quedar en la barra ni en el historial). */
export function urlSinToken(href: string): string {
  const u = new URL(href, 'https://x.invalid');
  u.searchParams.delete('t');
  return u.pathname + u.search + u.hash;
}
