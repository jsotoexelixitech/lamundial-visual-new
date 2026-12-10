/**
 * Monitor de expedientes Marketplace — cliente de Nexus (`/api/expedientes`).
 * Contrato: .antigravity/MONITOR-EXPEDIENTES-CONTRATO.md (v1.1, 7-nov-2026) + `diagnostico` de la IA
 * por requisito (validación automática contra la póliza).
 *
 * - Rutas internas: sesión del portal (JWT de Nexus en sessionStorage), igual que /api/portal/*.
 * - Rutas públicas (/publico/:token): sin sesión; el enlace firmado es la única credencial.
 * - Si el módulo está apagado (EXPEDIENTES_ENABLED), Nexus responde 404 o 503: se informa como
 *   `apagado`, no como error.
 */
import axios, { type AxiosError, type AxiosProgressEvent } from 'axios';
import { portalConfig } from './portal-config';
import {
  clasificarErrorPublico,
  clasificarErrorSesionPoliza,
  TEXTO_ACCESO_DEMASIADOS,
  TEXTO_ACCESO_NO_COINCIDE,
  TEXTO_SESION_TERMINO,
} from './expediente-sesion';
import { getToken } from './nexus-auth';
import {
  cuerpoProductores,
  normalizarCatalogoProductores,
  normalizarProductores,
  type ProductorCatalogo,
  type ProductorOcr,
} from './ocr-productores';
import {
  normalizarListado,
  parametrosHistorico,
  type FiltrosHistorico,
  type ListadoHistorico,
} from '@/pages/expedientes/historico-listado';

// ─── Tipos del contrato ────────────────────────────────────────────────────

// Un estado que Nexus agregue después se muestra tal cual: nunca se convierte a otro.
type OtroEstado = string & {};
/** `anulada` = el RECIBO está anulado en Sis2000 (no la póliza). */
export type EstadoPago = 'pagada' | 'pendiente' | 'anulada' | OtroEstado;
/** sin_informacion / descartada: Nexus los saca del monitor; si aún llegan, la pantalla los ignora. */
export type EstadoDocumental = 'completo' | 'incompleto' | 'sin_informacion' | OtroEstado;
/**
 * v12: no_aplica = no se exige en esa póliza (no falta ni cuenta); sobrescrito = el archivo guardado
 * es de otra persona (hay que pedirlo de nuevo).
 */
export type EstadoRequisitoConocido =
  | 'faltante'
  | 'recibido'
  | 'observado'
  | 'validado'
  | 'sin_informacion'
  | 'no_aplica'
  | 'sobrescrito';
export type EstadoRequisito = EstadoRequisitoConocido | OtroEstado;
/** cedula | licencia | certificado (configurable en Nexus: puede llegar otro tipo). */
export type TipoRequisito = string;
/** rcv | personas | patrimonial */
export type ProductoExpediente = string;
/** Área: C = canales (incluye gestores y puntos de comercialización), P = productores. */
export type AreaExpediente = string;
export type ModoValidacion = 'manual' | 'automatica';
export type Agrupacion = 'poliza' | 'asegurado';

/** Resultado de la validación automática con IA de un documento contra la póliza. */
export type ResultadoDiagnostico =
  | 'coincide'
  | 'no_coincide'
  | 'ilegible'
  | 'sin_certeza'
  | 'error_tecnico'
  /** v1.3: el OCR al emitir leyó lo mismo que el documento, pero la póliza salió con otro dato. */
  | 'datos_modificados'
  | OtroEstado;

/** Un dato comparado: lo que dice la póliza y lo que leyó la IA en el documento. */
export interface CampoDiagnostico {
  campo: string;
  etiqueta: string;
  enPoliza: string | null;
  enDocumento: string | null;
  /** v1.3: lo que leyó el OCR del documento al emitir (null si la emisión no lo envió). */
  enOcrAlEmitir: string | null;
  /** coincide | no_coincide | sin_dato_poliza | … | modificado_en_formulario (v1.3). */
  estado: string | null;
  /** null = la póliza no tiene ese dato para comparar. */
  coincide: boolean | null;
}

/** Diagnóstico de la IA. En la bandeja llegan solo `resultado` y `resumen`; en el detalle, completo. */
export interface Diagnostico {
  analizadoEn: string | null;
  proveedor: string | null;
  /** 0–1 (o 0–100) o texto (alta/media/baja). */
  confianza: number | string | null;
  resultado: ResultadoDiagnostico | null;
  campos: CampoDiagnostico[];
  resumen: string | null;
}

export interface Requisito {
  tipo: TipoRequisito;
  estado: EstadoRequisito;
  motivo?: string | null;
  /** Ruta o id del archivo en OCR (`documentos.<tipo>.ref` del registro de emisión). */
  ref?: string | null;
  /** URL firmada y temporal para ver el archivo (Nexus); si falta se usa `ref`. */
  urlFirmada?: string | null;
  /** Solo en el enlace público: producto de la póliza que pide este documento. */
  producto?: string | null;
  /** Validación automática con IA (null si todavía no se analizó). */
  diagnostico?: Diagnostico | null;
  /** Quién validó u observó: `ia` (o `auto`) = automática; otro valor = usuario. */
  actor?: string | null;
  /** v12: rótulo de Nexus (personas: «RIF del tomador», «Cédula del tomador», «Cédula del titular»). */
  label?: string | null;
  /**
   * 24-nov: el archivo guardado hoy ya no es el que se analizó (solo aviso; el estado no cambia).
   * `validadoEn` es la fecha en que se validó.
   */
  archivoCambiado?: { detectadoEn: string | null; motivo: 'otro' | 'no_existe'; validadoEn: string | null } | null;
}

export interface AseguradoResumen {
  documento?: string | null;
  nombre?: string | null;
  emailMasked?: string | null;
}

export interface ExpedienteItem {
  id: number | string;
  cnpoliza: string;
  cnrecibo?: string | null;
  producto: ProductoExpediente;
  /** canal | gestor | productor | desconocida */
  area: AreaExpediente;
  /** C | G | P (centidad); null si no hay dato del vendedor. Es el valor del filtro `area`. */
  areaCodigo?: string | null;
  vendedor?: string | null;
  asegurado: AseguradoResumen;
  estadoPago: EstadoPago;
  estadoDocumental: EstadoDocumental;
  requisitos: Requisito[];
  intentos: number;
  ultimoEnvio?: string | null;
  proximoEnvio?: string | null;
  noEnviar: boolean;
  /** Exclusiones que detienen los correos, la más específica primero (p. ej. canal 45). */
  noEnviarPor: ExclusionAplicada[];
  /** Fase 2: true o cantidad de cambios contra Sis2000. */
  cambiosDetectados?: boolean | number | null;
  /** v1.3: algún dato de la póliza se cambió en el formulario respecto a lo que leyó el OCR. */
  datosModificados: boolean;
  emitidaEn?: string | null;
}

export interface ExpedienteEvento {
  id?: number | string;
  tipo: string;
  actor?: string | null;
  motivo?: string | null;
  detalle?: unknown;
  requisito?: string | null;
  fecha?: string | null;
  createdAt?: string | null;
}

export interface ExpedienteNotificacion {
  id?: number | string;
  etapa?: number | string | null;
  canal?: string | null;
  estado: string;
  destinoMasked?: string | null;
  error?: string | null;
  fecha?: string | null;
  createdAt?: string | null;
}

export interface ExpedienteCambio {
  id?: number | string;
  campo: string;
  anterior?: unknown;
  nuevo?: unknown;
  origen?: string | null;
  fecha?: string | null;
  createdAt?: string | null;
}

export interface ExpedienteDetalle extends ExpedienteItem {
  eventos: ExpedienteEvento[];
  notificaciones: ExpedienteNotificacion[];
  cambios: ExpedienteCambio[];
  /** Opcional: si Nexus lo envía, evita pedir la configuración para saber el modo. */
  validacion?: ModoValidacion;
}

export interface PaginaExpedientes {
  items: ExpedienteItem[];
  total: number;
  page: number;
  pageSize: number;
}

/** Pólizas incompletas por motivo, en orden de prioridad (cuenta el primero que aplica). */
export interface DesgloseIncompletos {
  conErrores: number;
  datosCambiados: number;
  noLeidos: number;
  porValidar: number;
  analizando: number;
  faltanDocumentos: number;
  otros: number;
}
export type CategoriaIncompleto = keyof DesgloseIncompletos;

export interface Indicadores {
  total: number;
  completos: number;
  incompletos: number;
  sinInformacion: number;
  pagadas: number;
  pendientesPago: number;
  /** 24-nov: recibo anulado en Sis2000 (no cuenta como pendiente de pago). */
  reciboAnulado: number;
  /** 24-nov: con un documento cuyo archivo guardado hoy ya no es el analizado. */
  archivoCambiado: number;
  porValidar: number;
  observados: number;
  sinCorreo: number;
  noEnviar: number;
  intentos: number;
  recuperados: number;
  aseguradosUnicos: number;
  /** Validación automática con IA. */
  validadosIa: number;
  conErrores: number;
  /** Con documentos recibidos que la IA está revisando (sin los de error técnico). */
  analizando: number;
  /** Con algún archivo que el OCR no pudo leer (error técnico; se reintenta solo). */
  noLeidos: number;
  /** v1.3: pólizas con datos cambiados en el formulario respecto al documento. */
  datosModificados: number;
  /** v12: pólizas con un documento sobrescrito por el de otra persona (pedirlo de nuevo). */
  sobrescritos: number;
  /**
   * Por qué siguen incompletas: cada póliza incompleta en UNA sola categoría, así la suma es
   * `incompletos`. Los contadores sueltos de arriba se pisan («con algún documento en X»).
   * `null` si Nexus aún no lo manda.
   */
  desglose: DesgloseIncompletos | null;
  /** Modo de validación; `undefined` si Nexus aún no lo manda. */
  validacion?: ModoValidacion;
  /** No pasaron por el OCR: fuera del monitor. `null` si Nexus aún no lo manda. */
  descartadas: number | null;
  /** Emisiones registradas en Nexus en el mismo rango de fechas (sin filtro de área). */
  emisionesNexus: number | null;
  /** El total por quién emitió: canales (con sus gestores), productores o sin datos. */
  porArea: { canales: number; productores: number; sinDatos: number } | null;
  /** v1.4: KPI agregados con el mismo filtro. Puede faltar si Nexus aún no lo publica. */
  kpis?: KpisExpedientes;
  /** Por quién emitió («Emitida por»). `null` si Nexus aún no lo manda (no se muestra). */
  porEmisor: RankingEmisor[] | null;
  /** Pasaron / no pasaron por el OCR. `null` si Nexus aún no lo manda (no se muestra). */
  ocr: ClasificacionOcr | null;
}

/** Texto del grupo de pólizas sin canal ni productor identificado. */
export const EMISOR_SIN_IDENTIFICAR = 'Emisor sin identificar';

/** Fila del ranking por emisor: el mismo texto «Emitida por» de la bandeja. */
export interface RankingEmisor {
  emisor: string;
  /** Canal (incluye gestores), productor o null (sin identificar). */
  grupo: 'canal' | 'productor' | null;
  /** «Canal 27» / «Productor 215»; null si no se conoce. */
  contexto: string | null;
  total: number;
  completos: number;
  incompletos: number;
  /** 0..1: incompletos / total. */
  pctIncompletos: number | null;
}

/** Pólizas del período que pasaron por el OCR (en el monitor) y las que no (descartadas). */
export interface ClasificacionOcr {
  pasaron: number;
  noPasaron: number;
  total: number;
  /** 0..1; null si no hay pólizas. */
  pctPasaron: number | null;
  pctNoPasaron: number | null;
}

/** Fila del ranking por canal o por productor (dónde quedan pólizas sin documentos). */
export interface RankingActor {
  /** ccanalalt / cproductor, o SIN_IDENTIFICAR. */
  codigo: string;
  nombre: string | null;
  total: number;
  completos: number;
  incompletos: number;
  /** 0..1: incompletos / total. */
  pctIncompletos: number | null;
}


/** `null` = Nexus no pudo calcular el dato: la pantalla dice «sin dato». */
export interface KpisExpedientes {
  /** 0..1: completos / (completos + incompletos). */
  tasaCompletitud: number | null;
  tiempoMedioCompletarDias: number | null;
  completadosUltimos7Dias: number;
  /** 0..1: recuperados / expedientes que recibieron recordatorio. */
  tasaRecuperacion: number | null;
  recordatorios: {
    recibieron: number;
    recuperados: number;
    enviados: number;
    error: number;
    bloqueados: number;
    sinCorreo: number;
    agotados: number;
    excluidos: number;
    noEnviar: number;
  };
  porProducto: { producto: string; total: number; completos: number; incompletos: number }[];
  porDocumento: { tipo: string; faltante: number; recibido: number; observado: number; validado: number }[];
  /** Por canal (gestores y puntos de comercialización cuentan en su canal) y por productor. */
  porCanal: RankingActor[];
  porProductor: RankingActor[];
  /** Últimos 30 días, hora Caracas. */
  tendencia: { fecha: string; emitidas: number; completadas: number }[];
}

export interface AlcanceConfig {
  canales: boolean;
  gestores: boolean;
  productores: boolean;
  /** Pólizas sin datos del vendedor (registros anteriores). */
  desconocida: boolean;
}

export interface ExpedientesConfig {
  alcance: AlcanceConfig;
  validacion: ModoValidacion;
  cadenciaDias: number[];
  destinatariosResumen: string[];
  horaDiaria: string;
  horaResumen: string;
  requisitosPorProducto: Record<string, string[]>;
}

export interface CambioConfig {
  id?: number | string;
  campo?: string | null;
  anterior?: unknown;
  nuevo?: unknown;
  actor?: string | null;
  motivo?: string | null;
  fecha?: string | null;
  createdAt?: string | null;
}

export interface ConfigConHistorial {
  config: ExpedientesConfig;
  cambios: CambioConfig[];
}

/** canal = ccanalalt · gestor = cgestor · intermediario = cproductor. */
export type TipoActor = 'canal' | 'gestor' | 'intermediario';
export type AlcanceExclusion = 'asegurado' | 'poliza' | TipoActor;
export const ALCANCES_EXCLUSION: AlcanceExclusion[] = [
  'asegurado',
  'poliza',
  'canal',
  'gestor',
  'intermediario',
];

export interface Exclusion {
  id: number | string;
  alcance: AlcanceExclusion;
  valor: string;
  motivo: string;
  actor?: string | null;
  createdAt?: string | null;
}

/** Por qué una póliza no recibe correos (bandeja y detalle). */
export interface ExclusionAplicada {
  id?: number | string;
  alcance: AlcanceExclusion;
  valor: string;
  motivo?: string | null;
}

/** Canal, gestor o intermediario presente en los expedientes guardados. */
export interface Actor {
  tipo: TipoActor;
  valor: string;
  nombre: string | null;
  polizas: number;
  excluido: boolean;
}

export interface ResultadoLote {
  creadas: number;
  omitidas: { valor: string; motivo: string }[];
}

export interface FiltrosBandeja {
  estadoDoc: EstadoDocumental;
  estadoPago?: EstadoPago | '';
  area?: string;
  producto?: string;
  desde?: string;
  hasta?: string;
  /** No está en el contrato v1: Nexus puede ignorarlo. */
  vendedor?: string;
  q?: string;
  agrupar?: Agrupacion;
  /** Canal del ranking de Indicadores (incluye sus gestores y puntos de comercialización). */
  canal?: string;
  /** Productor del ranking de Indicadores. */
  productor?: string;
  /** Solo pólizas con algún documento errado. Se envía como `conErrores=true`. */
  conErrores?: boolean;
  /** v1.3: solo pólizas con datos cambiados en el formulario. Se envía como `datosModificados=true`. */
  datosModificados?: boolean;
  /** v12: solo pólizas con un documento sobrescrito. Se envía como `sobrescritos=true`. */
  sobrescritos?: boolean;
  /** 24-nov: solo pólizas con un documento cuyo archivo guardado hoy ya no es el analizado. */
  archivoCambiado?: boolean;
  page: number;
  pageSize: number;
}

export interface FiltrosIndicadores {
  area?: string;
  desde?: string;
  hasta?: string;
}

export interface ExpedientePublico {
  nombre: string | null;
  poliza: string | null;
  /** rcv | personas | patrimonial; solo para nombrar los documentos. */
  producto: string | null;
  requisitos: Requisito[];
  /** ISO: cuándo se cierra la sesión corta; null si Nexus no lo informa. */
  sesionExpiraEn?: string | null;
}

// ─── Errores ───────────────────────────────────────────────────────────────

export type ExpedientesErrorKind =
  | 'apagado'
  | 'sesion'
  | 'permiso'
  | 'no_encontrado'
  | 'validacion'
  | 'archivo_grande'
  | 'enlace_vencido'
  | 'enlace_invalido'
  | 'enlace_usado'
  | 'sesion_vencida'
  | 'demora'
  | 'red'
  | 'servidor';

export class ExpedientesError extends Error {
  readonly kind: ExpedientesErrorKind;
  readonly status?: number;

  constructor(kind: ExpedientesErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'ExpedientesError';
    this.kind = kind;
    this.status = status;
  }
}

export function isExpedientesError(err: unknown): err is ExpedientesError {
  return err instanceof ExpedientesError;
}

/** Contexto de la llamada: cambia cómo se lee un 404. */
type Contexto = 'coleccion' | 'recurso' | 'publico';

const MENSAJES: Record<ExpedientesErrorKind, string> = {
  apagado: 'El monitor de expedientes todavía no está activo en este ambiente.',
  sesion: 'Tu sesión venció. Vuelve a entrar desde el menú de La Mundial.',
  permiso: 'No tienes permiso para esta acción.',
  no_encontrado: 'No encontramos este expediente.',
  validacion: 'Revisa los datos e intenta de nuevo.',
  archivo_grande: 'El archivo supera el tamaño permitido (25 MB).',
  enlace_vencido: 'Este enlace ya venció.',
  enlace_invalido: 'Este enlace no es válido.',
  enlace_usado: 'Ya recibimos sus documentos. No necesita hacer nada más.',
  sesion_vencida: 'Por seguridad, la página se cerró. Abra de nuevo el enlace que le enviamos.',
  demora:
    'La carga está tardando más de lo normal. Puede que su documento ya haya llegado: revise la lista actualizada.',
  red: 'No hay conexión con el servicio. Revisa tu conexión e intenta de nuevo.',
  servidor: 'El servicio no respondió como esperábamos. Intenta de nuevo en unos minutos.',
};

function textoDe(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const b = body as { message?: unknown; error?: unknown; code?: unknown };
  if (typeof b.message === 'string') return b.message;
  if (typeof b.error === 'string') return b.error;
  return '';
}

function codigoDe(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const b = body as { code?: unknown; error?: unknown };
  if (typeof b.code === 'string') return b.code.toLowerCase();
  if (typeof b.error === 'string') return b.error.toLowerCase();
  return '';
}

function toExpedientesError(err: unknown, ctx: Contexto): ExpedientesError {
  if (err instanceof ExpedientesError) return err;
  if (!axios.isAxiosError(err)) {
    return new ExpedientesError('servidor', MENSAJES.servidor);
  }
  const status = err.response?.status;
  const body = err.response?.data;
  const msg = textoDe(body);
  const code = codigoDe(body);
  const pista = `${code} ${msg}`.toLowerCase();

  if (!err.response) return new ExpedientesError('red', MENSAJES.red);

  if (ctx === 'publico') {
    // Primero el `code` de Nexus; sin él, el mensaje de un 410 distingue «ya recibido» de «vencido».
    const claro = clasificarErrorPublico(status, code, msg);
    if (claro) return new ExpedientesError(claro, MENSAJES[claro], status);
    if (status === 503) return new ExpedientesError('apagado', MENSAJES.apagado, status);
    if (status === 410 || /venc|expir/.test(pista)) {
      return new ExpedientesError('enlace_vencido', MENSAJES.enlace_vencido, status);
    }
    if (status === 413) return new ExpedientesError('archivo_grande', MENSAJES.archivo_grande, status);
    if (status === 400 || status === 415 || status === 422) {
      return new ExpedientesError('validacion', msg || MENSAJES.validacion, status);
    }
    if (status === 401 || status === 403 || status === 404) {
      return new ExpedientesError('enlace_invalido', MENSAJES.enlace_invalido, status);
    }
    return new ExpedientesError('servidor', MENSAJES.servidor, status);
  }

  if (status === 503) return new ExpedientesError('apagado', MENSAJES.apagado, status);
  if (status === 404) {
    // Módulo apagado = 404 "Ruta no encontrada" en las rutas internas; en un recurso un 404
    // con otro mensaje es "no existe".
    if (
      ctx === 'coleccion' ||
      /ruta no encontrada|deshabilit|apagad|disabled|not enabled|cannot (get|post|put|delete)/.test(pista)
    ) {
      return new ExpedientesError('apagado', MENSAJES.apagado, status);
    }
    return new ExpedientesError('no_encontrado', msg || MENSAJES.no_encontrado, status);
  }
  if (status === 401) return new ExpedientesError('sesion', MENSAJES.sesion, status);
  if (status === 403) return new ExpedientesError('permiso', msg || MENSAJES.permiso, status);
  if (status === 413) return new ExpedientesError('archivo_grande', MENSAJES.archivo_grande, status);
  if (status === 400 || status === 409 || status === 415 || status === 422) {
    return new ExpedientesError('validacion', msg || MENSAJES.validacion, status);
  }
  return new ExpedientesError('servidor', msg || MENSAJES.servidor, status);
}

// ─── Cliente HTTP ──────────────────────────────────────────────────────────

const BASE = '/api/expedientes';
const TIMEOUT_MS = 30_000;
const TIMEOUT_UPLOAD_MS = 120_000;

const api = axios.create({ baseURL: portalConfig.nexusApiUrl, timeout: TIMEOUT_MS });
/** Sin cabecera de sesión: la página pública nunca usa el JWT del portal. */
const apiPublica = axios.create({ baseURL: portalConfig.nexusApiUrl, timeout: TIMEOUT_MS });

/**
 * QA sin login: Nexus con EXPEDIENTES_ACCESO_LIBRE responde 200 a `/config` sin sesión.
 * Solo se activa por `probarAccesoLibre()`; en producción Nexus responde 401 y queda apagado.
 */
let accesoLibre = false;

export function esAccesoLibre(): boolean {
  return accesoLibre;
}

/** Sin sesión: prueba `GET /config` sin Authorization. 200 = modo completo sin login (QA). */
export async function probarAccesoLibre(): Promise<boolean> {
  try {
    const r = await apiPublica.get(`${BASE}/config`, { validateStatus: () => true });
    const body = r.data as { status?: unknown } | null;
    accesoLibre = r.status === 200 && body?.status === 'success';
  } catch {
    accesoLibre = false;
  }
  return accesoLibre;
}

/**
 * QA: un JWT vencido que quedó guardado de un ingreso anterior no debe tapar el acceso libre.
 * Si Nexus responde 401 con token y `/config` sin sesión da 200, se sigue sin token.
 * En producción el acceso libre no existe: el 401 sigue siendo «sesión vencida».
 */
let ignorarTokenGuardado = false;

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const cfg = error.config as (typeof error.config & { _sinToken?: boolean }) | undefined;
  const conToken = !!cfg?.headers?.has('Authorization');
  if (error.response?.status === 401 && cfg && !cfg._sinToken && conToken && (await probarAccesoLibre())) {
    ignorarTokenGuardado = true;
    cfg._sinToken = true;
    cfg.headers.delete('Authorization');
    return api.request(cfg);
  }
  return Promise.reject(error);
});

export interface AccesoMonitor {
  /** La sesión está en la lista EXPEDIENTES_USUARIOS de Nexus (o QA abierto). */
  acceso: boolean;
  /** «OCR por canal» editable (EXPEDIENTES_OCR_CANAL_ESCRITURA). */
  ocrPorCanalEscritura: boolean;
}

/**
 * ¿Esta sesión puede ver el monitor? GET /api/expedientes/acceso. Cualquier respuesta que no sea
 * un sí explícito (403, 404 del módulo apagado, Nexus sin el endpoint) cuenta como sin acceso.
 * Solo un 401 sube como error de sesión (sesión vencida).
 */
export async function obtenerAccesoMonitor(): Promise<AccesoMonitor> {
  const token = ignorarTokenGuardado ? null : getToken();
  try {
    const r = await api.get(`${BASE}/acceso`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      validateStatus: () => true,
    });
    if (r.status === 401) {
      // QA: un JWT vencido guardado no debe tapar el acceso libre (mismo criterio que el interceptor).
      if (token && (await probarAccesoLibre())) {
        ignorarTokenGuardado = true;
        return obtenerAccesoMonitor();
      }
      throw new ExpedientesError('sesion', MENSAJES.sesion, 401);
    }
    const d = (r.data as { data?: { acceso?: unknown; ocrPorCanalEscritura?: unknown } } | null)?.data;
    return {
      acceso: r.status === 200 && d?.acceso === true,
      ocrPorCanalEscritura: r.status === 200 && d?.ocrPorCanalEscritura === true,
    };
  } catch (err) {
    if (err instanceof ExpedientesError) throw err;
    throw toExpedientesError(err, 'coleccion');
  }
}

function authHeaders(): Record<string, string> {
  const token = ignorarTokenGuardado ? null : getToken();
  if (token) return { Authorization: `Bearer ${token}` };
  if (accesoLibre) return {};
  throw new ExpedientesError('sesion', MENSAJES.sesion, 401);
}

/** Nexus responde `{ status, data }` (o `{ success, data }` en /api/portal): devuelve `data`. */
function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in body) {
    const b = body as { status?: unknown; success?: unknown; data: T; message?: unknown };
    if (b.success === false || b.status === 'error' || b.status === 'fail') {
      throw new ExpedientesError(
        'servidor',
        typeof b.message === 'string' ? b.message : MENSAJES.servidor,
      );
    }
    if ('status' in b || 'success' in b) return b.data;
  }
  return body as T;
}

function limpiarParams(params: object): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    out[k] = typeof v === 'number' ? v : String(v).trim();
    if (out[k] === '') delete out[k];
  }
  return out;
}

const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

function texto(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/** Estado tal como llega (en minúsculas). Sin dato = sin_informacion; nunca faltante ni incompleto. */
function estadoDe(v: unknown): string {
  return texto(v)?.toLowerCase() ?? 'sin_informacion';
}

/** `ref` del archivo: en el requisito (ref/url/file.url) o en el mapa `documentos` del detalle. */
function urlFirmadaDe(r: Record<string, unknown>, documentos?: Record<string, unknown>): string | null {
  const archivo = (r.file ?? r.archivo) as { urlFirmada?: unknown } | undefined;
  const doc = documentos?.[String(r.tipo ?? '')] as
    | { urlFirmada?: unknown; file?: { urlFirmada?: unknown } }
    | undefined;
  return (
    texto(r.urlFirmada) ??
    texto(archivo?.urlFirmada) ??
    texto(doc?.urlFirmada) ??
    texto(doc?.file?.urlFirmada)
  );
}

function refDe(r: Record<string, unknown>, documentos?: Record<string, unknown>): string | null {
  const archivo = (r.file ?? r.archivo) as { url?: unknown } | undefined;
  const doc = documentos?.[String(r.tipo ?? '')] as
    | { ref?: unknown; url?: unknown; file?: { url?: unknown } }
    | undefined;
  return (
    texto(r.ref) ??
    texto(r.url) ??
    texto(archivo?.url) ??
    texto(doc?.ref) ??
    texto(doc?.url) ??
    texto(doc?.file?.url)
  );
}

/** Valor de un dato comparado, como texto (números y fechas tal cual llegan). */
function valorCampo(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return null;
  }
}

function normalizarCampos(raw: unknown): CampoDiagnostico[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .map((c) => {
      const campo = String(c.campo ?? '');
      return {
        campo,
        etiqueta: texto(c.etiqueta) ?? (campo ? campo.replace(/_/g, ' ') : 'Dato'),
        enPoliza: valorCampo(c.enPoliza),
        enDocumento: valorCampo(c.enDocumento),
        enOcrAlEmitir: valorCampo(c.enOcrAlEmitir),
        estado: texto(c.estado)?.toLowerCase() ?? null,
        coincide: typeof c.coincide === 'boolean' ? c.coincide : null,
      };
    });
}

/**
 * `diagnostico` del requisito (también acepta `resultado`/`resumen` sueltos en el requisito).
 * Sin resultado ni resumen = todavía no se analizó (null).
 */
function normalizarDiagnostico(r: Record<string, unknown>): Diagnostico | null {
  const d = (r.diagnostico && typeof r.diagnostico === 'object' ? r.diagnostico : null) as
    | Record<string, unknown>
    | null;
  const resultado = texto(d?.resultado ?? r.resultado)?.toLowerCase() ?? null;
  const resumen = texto(d?.resumen ?? r.resumen);
  if (!resultado && !resumen) return null;
  const conf = d?.confianza;
  return {
    analizadoEn: texto(d?.analizadoEn),
    proveedor: texto(d?.proveedor),
    confianza:
      typeof conf === 'number' && Number.isFinite(conf)
        ? conf
        : typeof conf === 'string' && conf.trim()
          ? conf.trim()
          : null,
    resultado,
    campos: normalizarCampos(d?.campos),
    resumen,
  };
}

function normalizarRequisitos(raw: unknown, documentos?: unknown): Requisito[] {
  if (!Array.isArray(raw)) return [];
  const docs =
    documentos && typeof documentos === 'object' ? (documentos as Record<string, unknown>) : undefined;
  return raw
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
    .map((r) => ({
      tipo: String(r.tipo ?? ''),
      estado: estadoDe(r.estado),
      motivo: typeof r.motivo === 'string' ? r.motivo : null,
      ref: refDe(r, docs),
      urlFirmada: urlFirmadaDe(r, docs),
      diagnostico: normalizarDiagnostico(r),
      actor: texto(r.actor) ?? texto(r.validadoPor),
      label: texto(r.label),
      archivoCambiado: archivoCambiadoDe(r.archivoCambiado, r.validadoEn),
    }));
}

function archivoCambiadoDe(raw: unknown, validadoEn: unknown): Requisito['archivoCambiado'] {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  return {
    detectadoEn: texto(m.detectadoEn),
    motivo: m.motivo === 'no_existe' ? 'no_existe' : 'otro',
    validadoEn: texto(m.validadoEn) ?? texto(validadoEn),
  };
}

function normalizarItem(raw: Record<string, unknown>): ExpedienteItem {
  const aseg = (raw.asegurado && typeof raw.asegurado === 'object'
    ? raw.asegurado
    : {}) as AseguradoResumen;
  const estadoPago = texto(raw.estadoPago)?.toLowerCase() ?? '';
  const estadoDocumental = estadoDe(raw.estadoDocumental);
  const requisitos = normalizarRequisitos(raw.requisitos, raw.documentos);
  return {
    id: (raw.id as number | string) ?? String(raw.cnpoliza ?? ''),
    cnpoliza: String(raw.cnpoliza ?? ''),
    cnrecibo: (raw.cnrecibo as string | null | undefined) ?? null,
    producto: String(raw.producto ?? ''),
    area: String(raw.area ?? ''),
    areaCodigo: texto(raw.areaCodigo)?.toUpperCase() ?? null,
    vendedor: (raw.vendedor as string | null | undefined) ?? null,
    asegurado: {
      documento: aseg.documento ?? null,
      nombre: aseg.nombre ?? null,
      emailMasked: aseg.emailMasked ?? null,
    },
    estadoPago,
    estadoDocumental,
    requisitos,
    intentos: num(raw.intentos),
    ultimoEnvio: (raw.ultimoEnvio as string | null | undefined) ?? null,
    proximoEnvio: (raw.proximoEnvio as string | null | undefined) ?? null,
    noEnviar: Boolean(raw.noEnviar),
    noEnviarPor: exclusionesAplicadas(raw.noEnviarPor),
    cambiosDetectados: (raw.cambiosDetectados as boolean | number | null | undefined) ?? null,
    datosModificados:
      raw.datosModificados === true ||
      requisitos.some((r) => r.diagnostico?.resultado === 'datos_modificados'),
    emitidaEn: (raw.emitidaEn as string | null | undefined) ?? null,
  };
}

function arreglo<T>(raw: unknown): T[] {
  return Array.isArray(raw) ? (raw as T[]) : [];
}

function alcanceDe(v: unknown): AlcanceExclusion {
  const s = String(v ?? '').toLowerCase();
  return (ALCANCES_EXCLUSION as string[]).includes(s) ? (s as AlcanceExclusion) : 'asegurado';
}

function exclusionesAplicadas(raw: unknown): ExclusionAplicada[] {
  return arreglo<unknown>(raw)
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      id: x.id as number | string | undefined,
      alcance: alcanceDe(x.alcance),
      valor: String(x.valor ?? ''),
      motivo: texto(x.motivo),
    }));
}

// ─── Monitor (sesión del portal) ───────────────────────────────────────────

export async function listarExpedientes(f: FiltrosBandeja): Promise<PaginaExpedientes> {
  try {
    const { conErrores, datosModificados, sobrescritos, archivoCambiado, ...resto } = f;
    const { data } = await api.get(BASE, {
      headers: authHeaders(),
      params: limpiarParams({
        ...resto,
        conErrores: conErrores ? 'true' : undefined,
        datosModificados: datosModificados ? 'true' : undefined,
        sobrescritos: sobrescritos ? 'true' : undefined,
        archivoCambiado: archivoCambiado ? 'true' : undefined,
      }),
    });
    const raw = unwrap<unknown>(data);
    if (Array.isArray(raw)) {
      return {
        items: raw.map((r) => normalizarItem(r as Record<string, unknown>)),
        total: raw.length,
        page: f.page,
        pageSize: f.pageSize,
      };
    }
    const obj = (raw ?? {}) as Record<string, unknown>;
    const lista = arreglo<Record<string, unknown>>(obj.items ?? obj.rows ?? obj.data);
    const meta = (obj.meta ?? obj.pagination ?? {}) as Record<string, unknown>;
    return {
      items: lista.map(normalizarItem),
      total: num(obj.total ?? obj.count ?? meta.total, lista.length),
      page: num(obj.page ?? meta.page, f.page),
      pageSize: num(obj.pageSize ?? meta.pageSize, f.pageSize),
    };
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

/** null/indefinido o no numérico = sin dato (nunca se convierte en 0). */
const numONull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const lista = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [];

/** Reparto del total por quién emitió; null si Nexus aún no lo manda. */
function normalizarDesglose(v: unknown): DesgloseIncompletos | null {
  if (!v || typeof v !== 'object') return null;
  const d = v as Record<string, unknown>;
  return {
    conErrores: num(d.conErrores),
    datosCambiados: num(d.datosCambiados),
    noLeidos: num(d.noLeidos),
    porValidar: num(d.porValidar),
    analizando: num(d.analizando),
    faltanDocumentos: num(d.faltanDocumentos),
    otros: num(d.otros),
  };
}

function normalizarPorArea(v: unknown): Indicadores['porArea'] {
  if (!v || typeof v !== 'object') return null;
  const p = v as Record<string, unknown>;
  return { canales: num(p.canales), productores: num(p.productores), sinDatos: num(p.sinDatos) };
}

/** Ranking por emisor; null si Nexus aún no lo manda. Nunca muestra un login ni un correo. */
export function normalizarPorEmisor(v: unknown): RankingEmisor[] | null {
  if (!Array.isArray(v)) return null;
  return lista(v).map((t) => {
    const texto = typeof t.emisor === 'string' ? t.emisor.trim() : '';
    const valido = !!texto && !texto.includes('@');
    const grupo = t.grupo === 'canal' || t.grupo === 'productor' ? t.grupo : null;
    const contexto = typeof t.contexto === 'string' && t.contexto.trim() ? t.contexto.trim() : null;
    return {
      emisor: valido ? texto : EMISOR_SIN_IDENTIFICAR,
      grupo: valido ? grupo : null,
      contexto: valido ? contexto : null,
      total: num(t.total),
      completos: num(t.completos),
      incompletos: num(t.incompletos),
      pctIncompletos: numONull(t.pctIncompletos),
    };
  });
}

/** Pasaron / no pasaron por el OCR; null si Nexus aún no lo manda o viene incompleto. */
export function normalizarOcr(v: unknown): ClasificacionOcr | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const pasaron = numONull(o.pasaron);
  const noPasaron = numONull(o.noPasaron);
  if (pasaron == null || noPasaron == null) return null;
  const total = pasaron + noPasaron;
  const pct = (n: number) => (total > 0 ? n / total : null);
  return {
    pasaron,
    noPasaron,
    total,
    pctPasaron: numONull(o.pctPasaron) ?? pct(pasaron),
    pctNoPasaron: numONull(o.pctNoPasaron) ?? pct(noPasaron),
  };
}

/** v1.4: KPI de Nexus. Si Nexus aún no los publica, undefined (la pantalla lo avisa). */
function normalizarKpis(v: unknown): KpisExpedientes | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const k = v as Record<string, unknown>;
  const rec = (k.recordatorios ?? {}) as Record<string, unknown>;
  const ranking = (x: unknown): RankingActor[] =>
    lista(x).map((t) => ({
      codigo: String(t.codigo ?? ''),
      nombre: typeof t.nombre === 'string' && t.nombre.trim() ? t.nombre.trim() : null,
      total: num(t.total),
      completos: num(t.completos),
      incompletos: num(t.incompletos),
      pctIncompletos: numONull(t.pctIncompletos),
    }));
  return {
    tasaCompletitud: numONull(k.tasaCompletitud),
    tiempoMedioCompletarDias: numONull(k.tiempoMedioCompletarDias),
    completadosUltimos7Dias: num(k.completadosUltimos7Dias),
    tasaRecuperacion: numONull(k.tasaRecuperacion),
    recordatorios: {
      recibieron: num(rec.recibieron),
      recuperados: num(rec.recuperados),
      enviados: num(rec.enviados),
      error: num(rec.error),
      bloqueados: num(rec.bloqueados),
      sinCorreo: num(rec.sinCorreo),
      agotados: num(rec.agotados),
      excluidos: num(rec.excluidos),
      noEnviar: num(rec.noEnviar),
    },
    porProducto: lista(k.porProducto).map((p) => ({
      producto: String(p.producto ?? ''),
      total: num(p.total),
      completos: num(p.completos),
      incompletos: num(p.incompletos),
    })),
    porDocumento: lista(k.porDocumento).map((d) => ({
      tipo: String(d.tipo ?? ''),
      faltante: num(d.faltante),
      recibido: num(d.recibido),
      observado: num(d.observado),
      validado: num(d.validado),
    })),
    porCanal: ranking(k.porCanal),
    porProductor: ranking(k.porProductor),
    tendencia: lista(k.tendencia).map((t) => ({
      fecha: String(t.fecha ?? ''),
      emitidas: num(t.emitidas),
      completadas: num(t.completadas),
    })),
  };
}

export async function obtenerIndicadores(f: FiltrosIndicadores): Promise<Indicadores> {
  try {
    const { data } = await api.get(`${BASE}/indicadores`, {
      headers: authHeaders(),
      params: limpiarParams(f),
    });
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    return {
      // «Sin información» ya no se muestra: si Nexus aún la manda, no suma al total.
      total: Math.max(0, num(r.total) - num(r.sinInformacion)),
      completos: num(r.completos),
      incompletos: num(r.incompletos),
      sinInformacion: 0,
      pagadas: num(r.pagadas),
      pendientesPago: num(r.pendientesPago),
      reciboAnulado: num(r.reciboAnulado),
      archivoCambiado: num(r.archivoCambiado),
      porValidar: num(r.porValidar),
      observados: num(r.observados),
      sinCorreo: num(r.sinCorreo),
      noEnviar: num(r.noEnviar),
      intentos: num(r.intentos),
      recuperados: num(r.recuperados),
      aseguradosUnicos: num(r.aseguradosUnicos),
      validadosIa: num(r.validadosIa ?? r.validadosIA ?? r.validadosPorIa),
      conErrores: num(r.conErrores ?? r.errados),
      analizando: num(r.analizando ?? r.enAnalisis),
      noLeidos: num(r.noLeidos),
      datosModificados: num(r.datosModificados),
      sobrescritos: num(r.sobrescritos),
      desglose: normalizarDesglose(r.desglose),
      validacion:
        r.validacion === 'manual' || r.validacion === 'automatica' ? r.validacion : undefined,
      descartadas: numONull(r.descartadas),
      emisionesNexus: numONull(r.emisionesNexus),
      porArea: normalizarPorArea(r.porArea),
      kpis: normalizarKpis(r.kpis),
      porEmisor: normalizarPorEmisor(r.porEmisor),
      ocr: normalizarOcr(r.ocr),
    };
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

// ─── Histórico 2026 (carga histórica de Sis2000; solo cifras) ──────────────

export interface CifrasHistorico {
  total: number;
  pasoOcr: number;
  noPasoOcr: number;
  pendientes: number;
  errores: number;
  /** 0..1 sobre las ya clasificadas (pasó + no pasó); null sin clasificadas. */
  pctPasoOcr: number | null;
}

export interface HistoricoExpedientes {
  habilitada: boolean;
  carga: {
    /** sin_iniciar | en_curso | completada | detenida */
    estado: string;
    desde: string | null;
    hasta: string | null;
    filasLeidas: number;
    ultimaCorrida: string | null;
    completadaEn: string | null;
    enCurso: boolean;
  };
  /** Código de origen → etiqueta (nexus, nest_api, marketplace_sysip). */
  etiquetasOrigen: Record<string, string>;
  totales: CifrasHistorico;
  porMes: (CifrasHistorico & { mes: string })[];
  porOrigen: (CifrasHistorico & { origen: string })[];
  filas: (CifrasHistorico & { mes: string; origen: string })[];
}

function cifrasHistorico(v: unknown): CifrasHistorico {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const pasoOcr = num(o.pasoOcr);
  const noPasoOcr = num(o.noPasoOcr);
  const base = pasoOcr + noPasoOcr;
  return {
    total: num(o.total),
    pasoOcr,
    noPasoOcr,
    pendientes: num(o.pendientes),
    errores: num(o.errores),
    pctPasoOcr: numONull(o.pctPasoOcr) ?? (base > 0 ? pasoOcr / base : null),
  };
}

/** null si Nexus no manda el resumen (backend anterior a la carga histórica). */
export function normalizarHistorico(v: unknown): HistoricoExpedientes | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  if (!r.totales || typeof r.totales !== 'object') return null;
  const c = (r.carga && typeof r.carga === 'object' ? r.carga : {}) as Record<string, unknown>;
  const etiquetas: Record<string, string> = {};
  if (r.etiquetasOrigen && typeof r.etiquetasOrigen === 'object') {
    for (const [k, e] of Object.entries(r.etiquetasOrigen as Record<string, unknown>)) {
      if (typeof e === 'string' && e.trim()) etiquetas[k] = e.trim();
    }
  }
  return {
    habilitada: r.habilitada === true,
    carga: {
      estado: texto(c.estado) ?? 'sin_iniciar',
      desde: texto(c.desde),
      hasta: texto(c.hasta),
      filasLeidas: num(c.filasLeidas),
      ultimaCorrida: texto(c.ultimaCorrida),
      completadaEn: texto(c.completadaEn),
      enCurso: c.enCurso === true,
    },
    etiquetasOrigen: etiquetas,
    totales: cifrasHistorico(r.totales),
    porMes: lista(r.porMes).map((m) => ({ ...cifrasHistorico(m), mes: String(m.mes ?? '') })),
    porOrigen: lista(r.porOrigen).map((o) => ({ ...cifrasHistorico(o), origen: String(o.origen ?? '') })),
    filas: lista(r.filas).map((f) => ({
      ...cifrasHistorico(f),
      mes: String(f.mes ?? ''),
      origen: String(f.origen ?? ''),
    })),
  };
}

/** Resumen de la carga histórica. null si este Nexus aún no tiene el endpoint (404). */
export async function obtenerHistorico(): Promise<HistoricoExpedientes | null> {
  try {
    const { data } = await api.get(`${BASE}/historico`, { headers: authHeaders() });
    return normalizarHistorico(unwrap<unknown>(data));
  } catch (err) {
    const e = toExpedientesError(err, 'coleccion');
    if (e.status === 404 || e.kind === 'apagado') return null;
    throw e;
  }
}

/** Pólizas del histórico 2026 (paginadas, con filtros) y su resumen. Lanza si Nexus no responde. */
export async function obtenerHistoricoPolizas(f: FiltrosHistorico): Promise<ListadoHistorico> {
  try {
    const { data } = await api.get(`${BASE}/historico/polizas`, {
      headers: authHeaders(),
      params: parametrosHistorico(f),
    });
    const r = normalizarListado(unwrap<unknown>(data));
    if (!r) throw new ExpedientesError('servidor', 'Nexus todavía no tiene el listado del histórico.');
    return r;
  } catch (err) {
    if (isExpedientesError(err)) throw err;
    throw toExpedientesError(err, 'coleccion');
  }
}

/** Excel del histórico (hojas Detalle y Resumen) con los mismos filtros. */
export async function descargarHistoricoExcel(
  f: FiltrosHistorico,
): Promise<{ blob: Blob; nombre: string }> {
  try {
    const { page: _p, pageSize: _s, ...filtros } = f;
    const res = await api.get(`${BASE}/historico/polizas/excel`, {
      headers: authHeaders(),
      params: parametrosHistorico(filtros),
      responseType: 'blob',
      timeout: TIMEOUT_UPLOAD_MS,
    });
    const cab = String(res.headers?.['content-disposition'] ?? '');
    const nombre = /filename="?([^";]+)"?/i.exec(cab)?.[1] ?? 'historico-polizas.xlsx';
    return { blob: res.data as Blob, nombre };
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

export async function obtenerExpediente(id: number | string): Promise<ExpedienteDetalle> {
  try {
    const { data } = await api.get(`${BASE}/${encodeURIComponent(String(id))}`, {
      headers: authHeaders(),
    });
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    const validacion = String(r.validacion ?? '').toLowerCase();
    return {
      ...normalizarItem(r),
      eventos: arreglo<ExpedienteEvento>(r.eventos),
      notificaciones: arreglo<ExpedienteNotificacion>(r.notificaciones),
      cambios: arreglo<ExpedienteCambio>(r.cambios),
      validacion:
        validacion === 'manual' || validacion === 'automatica'
          ? (validacion as ModoValidacion)
          : undefined,
    };
  } catch (err) {
    throw toExpedientesError(err, 'recurso');
  }
}

export async function validarRequisito(id: number | string, tipo: string): Promise<void> {
  try {
    await api.post(
      `${BASE}/${encodeURIComponent(String(id))}/requisitos/${encodeURIComponent(tipo)}/validar`,
      {},
      { headers: authHeaders() },
    );
  } catch (err) {
    throw toExpedientesError(err, 'recurso');
  }
}

export async function observarRequisito(
  id: number | string,
  tipo: string,
  motivo: string,
): Promise<void> {
  try {
    await api.post(
      `${BASE}/${encodeURIComponent(String(id))}/requisitos/${encodeURIComponent(tipo)}/observar`,
      { motivo: motivo.trim() },
      { headers: authHeaders() },
    );
  } catch (err) {
    throw toExpedientesError(err, 'recurso');
  }
}

/**
 * Carga desde el monitor (usuario con sesión): el documento entra igual que el del asegurado,
 * queda a nombre del usuario y pasa por la misma validación (IA o manual).
 */
export async function subirDocumentoMonitor(
  id: number | string,
  tipo: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<void> {
  const fd = new FormData();
  fd.append('tipo', tipo);
  fd.append('file', file);
  try {
    await api.post(`${BASE}/${encodeURIComponent(String(id))}/upload`, fd, {
      headers: authHeaders(),
      timeout: TIMEOUT_UPLOAD_MS,
      onUploadProgress: progreso(onProgress),
    });
  } catch (err) {
    throw toExpedientesError(err, 'recurso');
  }
}

// ─── Configuración y exclusiones (administrador) ───────────────────────────

const CONFIG_POR_DEFECTO: ExpedientesConfig = {
  alcance: { canales: true, gestores: true, productores: false, desconocida: true },
  validacion: 'automatica',
  cadenciaDias: [0, 3, 7, 14],
  destinatariosResumen: [],
  horaDiaria: '08:00',
  horaResumen: '23:00',
  requisitosPorProducto: {
    rcv: ['cedula', 'licencia', 'certificado'],
    personas: ['cedula'],
    patrimonial: ['cedula'],
  },
};

function normalizarConfig(raw: Record<string, unknown>): ExpedientesConfig {
  const alc = (raw.alcance ?? {}) as Partial<AlcanceConfig>;
  const val = String(raw.validacion ?? '').toLowerCase();
  return {
    alcance: {
      canales: alc.canales ?? CONFIG_POR_DEFECTO.alcance.canales,
      gestores: alc.gestores ?? CONFIG_POR_DEFECTO.alcance.gestores,
      productores: alc.productores ?? CONFIG_POR_DEFECTO.alcance.productores,
      desconocida: alc.desconocida ?? CONFIG_POR_DEFECTO.alcance.desconocida,
    },
    // Por defecto, validación automática con IA.
    validacion: val === 'manual' ? 'manual' : 'automatica',
    cadenciaDias: Array.isArray(raw.cadenciaDias)
      ? raw.cadenciaDias.map((d) => num(d)).filter((d) => d >= 0)
      : CONFIG_POR_DEFECTO.cadenciaDias,
    destinatariosResumen: Array.isArray(raw.destinatariosResumen)
      ? raw.destinatariosResumen.map(String)
      : [],
    horaDiaria: typeof raw.horaDiaria === 'string' ? raw.horaDiaria : CONFIG_POR_DEFECTO.horaDiaria,
    horaResumen:
      typeof raw.horaResumen === 'string' ? raw.horaResumen : CONFIG_POR_DEFECTO.horaResumen,
    requisitosPorProducto:
      raw.requisitosPorProducto && typeof raw.requisitosPorProducto === 'object'
        ? (raw.requisitosPorProducto as Record<string, string[]>)
        : CONFIG_POR_DEFECTO.requisitosPorProducto,
  };
}

export async function obtenerConfig(): Promise<ConfigConHistorial> {
  try {
    const { data } = await api.get(`${BASE}/config`, { headers: authHeaders() });
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    // Acepta `{ ...config, cambios }` o `{ config, cambios|historial }`.
    const cfg = (r.config && typeof r.config === 'object' ? r.config : r) as Record<string, unknown>;
    return {
      config: normalizarConfig(cfg),
      cambios: arreglo<CambioConfig>(r.cambios ?? r.historial ?? cfg.cambios ?? cfg.historial),
    };
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

export async function guardarConfig(config: ExpedientesConfig, motivo: string): Promise<void> {
  try {
    await api.put(
      `${BASE}/config`,
      { ...config, motivo: motivo.trim() },
      { headers: authHeaders() },
    );
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

export async function listarExclusiones(alcance?: AlcanceExclusion): Promise<Exclusion[]> {
  try {
    const { data } = await api.get(`${BASE}/exclusiones`, {
      headers: authHeaders(),
      params: limpiarParams({ alcance }),
    });
    const raw = unwrap<unknown>(data);
    const lista = Array.isArray(raw)
      ? raw
      : arreglo<unknown>((raw as Record<string, unknown> | null)?.items);
    return lista
      .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
      .map((e) => ({
        id: e.id as number | string,
        alcance: alcanceDe(e.alcance),
        valor: String(e.valor ?? e.documento ?? e.cnpoliza ?? ''),
        motivo: String(e.motivo ?? ''),
        actor: (e.actor as string | null | undefined) ?? null,
        createdAt: (e.createdAt as string | null | undefined) ?? (e.fecha as string | null) ?? null,
      }));
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

export async function crearExclusion(
  alcance: AlcanceExclusion,
  valor: string,
  motivo: string,
): Promise<void> {
  const v = valor.trim();
  try {
    await api.post(
      `${BASE}/exclusiones`,
      {
        alcance,
        valor: v,
        // Alias por si Nexus nombra el campo según el alcance.
        ...(alcance === 'poliza' ? { cnpoliza: v } : { documento: v }),
        motivo: motivo.trim(),
      },
      { headers: authHeaders() },
    );
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

/** Selección múltiple: un motivo común; Nexus crea una exclusión propia por valor. */
export async function crearExclusionesLote(
  alcance: AlcanceExclusion,
  valores: string[],
  motivo: string,
): Promise<ResultadoLote> {
  try {
    const { data } = await api.post(
      `${BASE}/exclusiones/lote`,
      {
        alcance,
        valores: valores.map((v) => v.trim()).filter(Boolean),
        motivo: motivo.trim(),
      },
      { headers: authHeaders() },
    );
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    return {
      creadas: arreglo<unknown>(r.creadas).length,
      omitidas: arreglo<Record<string, unknown>>(r.omitidas).map((o) => ({
        valor: String(o?.valor ?? ''),
        motivo: String(o?.motivo ?? ''),
      })),
    };
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

/** Canales, gestores o intermediarios presentes en los expedientes (Nexus no consulta Sis2000). */
export async function listarActores(tipo: TipoActor): Promise<Actor[]> {
  try {
    const { data } = await api.get(`${BASE}/actores`, {
      headers: authHeaders(),
      params: { tipo },
    });
    return arreglo<Record<string, unknown>>(unwrap<unknown>(data))
      .filter((a) => !!a && typeof a === 'object' && !!texto(a.valor))
      .map((a) => ({
        tipo,
        valor: String(a.valor).trim(),
        nombre: texto(a.nombre),
        polizas: num(a.polizas),
        excluido: Boolean(a.excluido),
      }));
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

/** Búsqueda en todas las pólizas (sin filtro de estado) para elegir asegurados o pólizas. */
export async function buscarExpedientes(q: string, pageSize = 50): Promise<ExpedienteItem[]> {
  try {
    const { data } = await api.get(BASE, {
      headers: authHeaders(),
      params: limpiarParams({ q, page: 1, pageSize }),
    });
    const raw = unwrap<unknown>(data);
    const lista = Array.isArray(raw)
      ? raw
      : arreglo<unknown>((raw as Record<string, unknown> | null)?.items);
    return lista
      .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
      .map(normalizarItem);
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

export async function eliminarExclusion(id: number | string, motivo: string): Promise<void> {
  try {
    await api.delete(`${BASE}/exclusiones/${encodeURIComponent(String(id))}`, {
      headers: authHeaders(),
      params: { motivo: motivo.trim() },
      data: { motivo: motivo.trim() },
    });
  } catch (err) {
    throw toExpedientesError(err, 'recurso');
  }
}

// ─── OCR por canal (administrador; misma config que el parametrizador del OCR) ─

/** Productos del flujo con config OCR propia. */
export type ProductoOcr = 'rcv' | 'funerario' | 'patrimoniales';

export type { ProductorCatalogo, ProductorOcr };

export interface CanalOcr {
  codigo: string;
  nombre: string | null;
  /** false: está en la config del OCR pero ya no entre los canales activos. */
  enCatalogo: boolean;
  ocrOpcional: boolean;
  /** Puntos de comercialización activos del canal (siguen su configuración). */
  puntos: number;
}

export interface PuntoComercializacion {
  codigo: string;
  nombre: string | null;
}

export interface PuntosDeCanal {
  total: number;
  pagina: number;
  porPagina: number;
  puntos: PuntoComercializacion[];
}

export interface CambioOcrPorCanal {
  id: number | string;
  fecha: string | null;
  actor: string | null;
  motivo: string | null;
  agregados: string[];
  quitados: string[];
  /** Productores que pasaron a OCR opcional / volvieron a obligatorio en ese cambio. */
  productoresAgregados: string[];
  productoresQuitados: string[];
}

export interface OcrPorCanal {
  empresaNombre: string | null;
  producto: ProductoOcr;
  canales: CanalOcr[];
  /** Códigos con OCR opcional tal como están guardados. */
  opcionales: string[];
  /** Productores (cproductor) con OCR opcional; los no listados quedan obligatorios. */
  productores: ProductorOcr[];
  /** Códigos de productor con OCR opcional tal como están guardados. */
  productoresOpcionales: string[];
  /** false: Nexus aún no maneja productores (versión anterior): no se muestra la sección. */
  productoresSoportado: boolean;
  /** Catálogo de productores para la lista con buscador; null si Nexus no lo entregó. */
  catalogoProductores: ProductorCatalogo[] | null;
  cambios: CambioOcrPorCanal[];
  /** Nexus permite guardar (EXPEDIENTES_OCR_CANAL_ESCRITURA). Sin el dato: solo lectura. */
  escrituraHabilitada: boolean;
}

function codigos(v: unknown): string[] {
  return arreglo<unknown>(v)
    .map((c) => (c == null ? '' : String(c).trim()))
    .filter(Boolean);
}

function normalizarOcrPorCanal(raw: unknown, producto: ProductoOcr): OcrPorCanal {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    empresaNombre: texto(r.empresaNombre),
    producto,
    canales: arreglo<Record<string, unknown>>(r.canales)
      .filter((c) => !!c && typeof c === 'object')
      .map((c) => ({
        codigo: c.codigo == null ? '' : String(c.codigo).trim(),
        nombre: texto(c.nombre),
        enCatalogo: c.enCatalogo !== false,
        ocrOpcional: Boolean(c.ocrOpcional),
        puntos: Number.isFinite(Number(c.puntos)) ? Math.max(0, Number(c.puntos)) : 0,
      }))
      .filter((c) => c.codigo),
    opcionales: codigos(r.opcionales),
    productores: normalizarProductores(r.productores),
    productoresOpcionales: codigos(r.productoresOpcionales),
    productoresSoportado: Array.isArray(r.productoresOpcionales),
    catalogoProductores: normalizarCatalogoProductores(r.catalogoProductores),
    cambios: arreglo<Record<string, unknown>>(r.cambios)
      .filter((c) => !!c && typeof c === 'object')
      .map((c, i) => ({
        id: (c.id as number | string | undefined) ?? i,
        fecha: texto(c.fecha),
        actor: texto(c.actor),
        motivo: texto(c.motivo),
        agregados: codigos(c.agregados),
        quitados: codigos(c.quitados),
        productoresAgregados: codigos(c.productoresAgregados),
        productoresQuitados: codigos(c.productoresQuitados),
      })),
    escrituraHabilitada: r.escrituraHabilitada === true,
  };
}

export async function obtenerOcrPorCanal(producto: ProductoOcr): Promise<OcrPorCanal> {
  try {
    const { data } = await api.get(`${BASE}/ocr-por-canal`, {
      headers: authHeaders(),
      params: { producto },
    });
    return normalizarOcrPorCanal(unwrap<unknown>(data), producto);
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

/** Puntos de comercialización de un canal, paginados y con filtro opcional (solo lectura). */
export async function obtenerPuntosCanal(
  canal: string,
  pagina: number,
  q = '',
): Promise<PuntosDeCanal> {
  try {
    const { data } = await api.get(`${BASE}/ocr-por-canal/puntos`, {
      headers: authHeaders(),
      params: { canal, pagina, porPagina: 50, ...(q.trim() ? { q: q.trim() } : {}) },
    });
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
    return {
      total: num(r.total, 0),
      pagina: num(r.pagina, pagina),
      porPagina: num(r.porPagina, 50),
      puntos: arreglo<Record<string, unknown>>(r.puntos)
        .filter((p) => !!p && typeof p === 'object')
        .map((p) => ({
          codigo: p.codigo == null ? '' : String(p.codigo).trim(),
          nombre: texto(p.nombre),
        }))
        .filter((p) => p.codigo),
    };
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

/**
 * Guarda la lista completa de canales con OCR opcional. `base` es la lista que se cargó:
 * si alguien guardó antes (aquí o en el panel del OCR), Nexus responde 409 y no pisa nada.
 * `productores` (opcional): lista completa de productores con OCR opcional y la que se cargó;
 * sin él, Nexus no toca los productores (cambio masivo de canales).
 */
export async function guardarOcrPorCanal(
  producto: ProductoOcr,
  canales: string[],
  base: string[],
  motivo: string,
  productores?: { lista: ProductorOcr[]; base: string[] },
): Promise<OcrPorCanal> {
  try {
    const { data } = await api.put(
      `${BASE}/ocr-por-canal`,
      {
        producto,
        canales,
        base,
        motivo: motivo.trim(),
        ...(productores ? cuerpoProductores(productores.lista, productores.base) : {}),
      },
      { headers: authHeaders() },
    );
    // Si Nexus aceptó el cambio, la escritura está habilitada (el PUT no repite el dato).
    return { ...normalizarOcrPorCanal(unwrap<unknown>(data), producto), escrituraHabilitada: true };
  } catch (err) {
    throw toExpedientesError(err, 'coleccion');
  }
}

// ─── Público (enlace firmado, sin sesión) ──────────────────────────────────

export interface SesionAbierta {
  sesion: string;
  expiraEn: string;
  minutos: number;
}

/** Cambia el token del enlace (o el de verificar-codigo) por una sesión corta. */
export async function abrirSesionPublica(token: string): Promise<SesionAbierta> {
  try {
    const { data } = await apiPublica.post(`${BASE}/publico/sesion`, { token });
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    const sesion = texto(r.sesion);
    const expiraEn = texto(r.expiraEn);
    if (!sesion || !expiraEn) throw new ExpedientesError('servidor', MENSAJES.servidor);
    return { sesion, expiraEn, minutos: Number(r.minutos) > 0 ? Number(r.minutos) : 0 };
  } catch (err) {
    throw toExpedientesError(err, 'publico');
  }
}

/** `sesion` es la sesión corta (no el token del enlace). */
export async function obtenerExpedientePublico(sesion: string): Promise<ExpedientePublico> {
  try {
    const { data } = await apiPublica.get(`${BASE}/publico/${encodeURIComponent(sesion)}`);
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    const aseg = (r.asegurado ?? {}) as { nombre?: string };
    // El enlace puede cubrir varias pólizas del asegurado: cada documento toma el producto
    // de la póliza que lo pide (para nombrarlo bien: certificado de circulación en RCV).
    const polizas = arreglo<{ producto?: unknown; requisitos?: unknown }>(r.polizas);
    const productoDe = (tipo: string): string | null => {
      const p = polizas.find((x) =>
        arreglo<{ tipo?: unknown }>(x.requisitos).some((q) => q.tipo === tipo),
      );
      return texto(p?.producto)?.toLowerCase() ?? null;
    };
    const requisitos = normalizarRequisitos(r.requisitos).map((q) => ({
      ...q,
      producto: productoDe(q.tipo),
    }));
    // Si Nexus no envía el producto: la licencia solo se exige en RCV.
    const producto =
      texto(r.producto)?.toLowerCase() ??
      (requisitos.some((q) => q.tipo.toLowerCase() === 'licencia') ? 'rcv' : null);
    return {
      nombre: (r.nombre as string | undefined) ?? aseg.nombre ?? null,
      producto,
      poliza:
        (r.polizaMasked as string | undefined) ??
        (r.poliza as string | undefined) ??
        (r.cnpolizaMasked as string | undefined) ??
        (r.cnpoliza as string | undefined) ??
        null,
      requisitos,
      sesionExpiraEn: texto(r.sesionExpiraEn),
    };
  } catch (err) {
    throw toExpedientesError(err, 'publico');
  }
}

export interface ResultadoCargaPublica {
  /** La IA aún no terminó: el documento quedó recibido y se revisa después. */
  enRevision: boolean;
  /** El enlace ya no admite más cargas (se recibió todo). */
  enlaceConsumido: boolean;
}

/** `sesion` es la sesión corta (no el token del enlace). */
export async function subirDocumentoPublico(
  sesion: string,
  tipo: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<ResultadoCargaPublica> {
  const fd = new FormData();
  fd.append('tipo', tipo);
  fd.append('file', file);
  let enviado = false;
  const cb = progreso(onProgress);
  try {
    const { data } = await apiPublica.post(`${BASE}/publico/${encodeURIComponent(sesion)}/upload`, fd, {
      timeout: TIMEOUT_UPLOAD_MS,
      onUploadProgress: (e: AxiosProgressEvent) => {
        if (e.total && e.loaded >= e.total) enviado = true;
        cb?.(e);
      },
    });
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    return { enRevision: r.enRevision === true, enlaceConsumido: r.enlaceConsumido === true };
  } catch (err) {
    // Cortó por tiempo, o se envió completo y no hubo respuesta: el documento pudo llegar.
    if (
      axios.isAxiosError(err) &&
      (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' || (!err.response && enviado))
    ) {
      throw new ExpedientesError('demora', MENSAJES.demora);
    }
    throw toExpedientesError(err, 'publico');
  }
}

// ─── Público: acceso por cédula + código al correo registrado ─────────────

export type TipoDocumentoAcceso = 'V' | 'E' | 'J' | 'P';
export const TIPOS_DOCUMENTO_ACCESO: { valor: TipoDocumentoAcceso; etiqueta: string }[] = [
  { valor: 'V', etiqueta: 'V - Venezolano' },
  { valor: 'E', etiqueta: 'E - Extranjero' },
  { valor: 'J', etiqueta: 'J - Jurídico' },
  { valor: 'P', etiqueta: 'P - Pasaporte' },
];

export interface SolicitudCodigoAcceso {
  /** Siempre el mismo texto, existan o no pólizas: la cédula sola no revela nada. */
  mensaje: string;
  vigenciaMinutos: number;
  reenvioSegundos: number;
}

const MSG_DEMASIADOS = 'Demasiados intentos. Espere unos minutos e intente de nuevo.';

/** 400, 409, 422 y 429 se muestran con el texto de Nexus; el resto como en la página pública. */
function errorAcceso(err: unknown): ExpedientesError {
  if (axios.isAxiosError(err) && err.response) {
    const status = err.response.status;
    const msg = textoDe(err.response.data);
    if (status === 429) return new ExpedientesError('validacion', msg || MSG_DEMASIADOS, status);
    // «El código no es válido o ya venció» no es un enlace vencido: se muestra tal cual.
    if (status === 400 || status === 409 || status === 422) {
      return new ExpedientesError('validacion', msg || MENSAJES.validacion, status);
    }
  }
  return toExpedientesError(err, 'publico');
}

export async function solicitarCodigoAcceso(
  tipoDoc: TipoDocumentoAcceso,
  documento: string,
): Promise<SolicitudCodigoAcceso> {
  try {
    const { data } = await apiPublica.post(`${BASE}/publico/verificar`, { tipoDoc, documento });
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    return {
      mensaje:
        texto(r.mensaje) ??
        'Si los datos coinciden con una póliza con documentos pendientes, enviamos un código al correo registrado.',
      vigenciaMinutos: Number(r.vigenciaMinutos) > 0 ? Number(r.vigenciaMinutos) : 10,
      reenvioSegundos: Number(r.reenvioSegundos) > 0 ? Number(r.reenvioSegundos) : 60,
    };
  } catch (err) {
    throw errorAcceso(err);
  }
}

/** Código válido → token del enlace temporal; la página sigue en `/expediente?t=…`. */
export async function verificarCodigoAcceso(
  tipoDoc: TipoDocumentoAcceso,
  documento: string,
  codigo: string,
): Promise<{ token: string; expiraEn: string | null }> {
  try {
    const { data } = await apiPublica.post(`${BASE}/publico/verificar-codigo`, {
      tipoDoc,
      documento,
      codigo,
    });
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    const token = texto(r.token);
    if (!token) throw new ExpedientesError('servidor', MENSAJES.servidor);
    return { token, expiraEn: texto(r.expiraEn) };
  } catch (err) {
    throw errorAcceso(err);
  }
}

function progreso(cb?: (pct: number) => void) {
  if (!cb) return undefined;
  return (e: AxiosProgressEvent) => {
    if (e.total) cb(Math.min(100, Math.round((e.loaded / e.total) * 100)));
  };
}

// ─── Archivos ──────────────────────────────────────────────────────────────

export const MAX_ARCHIVO_MB = 25;
const MAX_ARCHIVO_BYTES = MAX_ARCHIVO_MB * 1024 * 1024;
const EXTENSIONES = ['jpg', 'jpeg', 'png', 'heic', 'heif', 'pdf'];
const MIMES = ['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'application/pdf'];

/** Valor para `<input type="file" accept>`. HEIC a veces llega sin MIME: se incluye la extensión. */
export const ACCEPT_ARCHIVOS =
  'image/jpeg,image/png,image/heic,image/heif,application/pdf,.jpg,.jpeg,.png,.heic,.heif,.pdf';

/** Devuelve el motivo de rechazo o null si el archivo se puede enviar. */
export function validarArchivo(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const tipoOk = MIMES.includes(file.type) || EXTENSIONES.includes(ext);
  if (!tipoOk) return 'Formato no admitido. Usa una foto JPG, PNG o HEIC, o un PDF.';
  if (file.size === 0) return 'El archivo está vacío. Intenta con otro.';
  if (file.size > MAX_ARCHIVO_BYTES) {
    return `El archivo pesa más de ${MAX_ARCHIVO_MB} MB. Intenta con una foto o un PDF más liviano.`;
  }
  return null;
}

// ─── Público sin código: sesión opaca en header `X-Expediente-Sesion` (nunca en la URL) ───

const HEADER_SESION = 'X-Expediente-Sesion';

export interface SesionPoliza {
  sesion: string;
  expiraEn: string;
  /** Minutos sin actividad tras los cuales el servidor vence la sesión. */
  inactividadMin: number;
}

/** Convierte un error de las rutas sin código a un `ExpedientesError` con texto LOCAL (usted). */
function errorSesionPoliza(err: unknown): ExpedientesError {
  if (err instanceof ExpedientesError) return err;
  if (axios.isAxiosError(err) && err.response) {
    const clase = clasificarErrorSesionPoliza(err.response.status, codigoDe(err.response.data));
    const status = err.response.status;
    switch (clase) {
      case 'sesion_vencida':
        return new ExpedientesError('sesion_vencida', TEXTO_SESION_TERMINO, status);
      case 'no_coincide':
        return new ExpedientesError('validacion', TEXTO_ACCESO_NO_COINCIDE, status);
      case 'demasiados':
        return new ExpedientesError('validacion', TEXTO_ACCESO_DEMASIADOS, status);
      case 'tipo_no_pendiente':
        return new ExpedientesError('validacion', 'Ese documento ya fue recibido o no es necesario.', status);
      case 'archivo_grande':
        return new ExpedientesError('archivo_grande', 'El archivo supera el tamaño permitido (10 MB).', status);
      case 'archivo_no_valido':
        return new ExpedientesError(
          'validacion',
          'No pudimos leer el archivo. Envíe una foto JPG, PNG o HEIC, o un PDF.',
          status,
        );
      case 'apagado':
        return new ExpedientesError('apagado', 'Por ahora no podemos atenderle por aquí. Intente de nuevo más tarde.', status);
      default:
        return new ExpedientesError('servidor', MENSAJES.servidor, status);
    }
  }
  return toExpedientesError(err, 'publico');
}

/** ¿Está encendido el acceso sin código (cédula/RIF + póliza o placa)? Ante cualquier fallo: no. */
export async function accesoPolizaDisponible(): Promise<boolean> {
  try {
    const { data } = await apiPublica.get(`${BASE}/publico/acceso-poliza/estado`);
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    return r.habilitado === true;
  } catch {
    return false;
  }
}

/** Cédula/RIF + póliza o placa → sesión corta (se renueva con cada acción, vence por inactividad). */
export async function abrirSesionPoliza(datos: {
  tipoDoc: TipoDocumentoAcceso;
  numeroDoc: string;
  poliza?: string;
  placa?: string;
}): Promise<SesionPoliza> {
  try {
    const { data } = await apiPublica.post(`${BASE}/publico/acceso-poliza`, datos);
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    const sesion = texto(r.sesion);
    const expiraEn = texto(r.expiraEn);
    if (!sesion || !expiraEn) throw new ExpedientesError('servidor', MENSAJES.servidor);
    const min = Number(r.inactividadMin);
    return { sesion, expiraEn, inactividadMin: Number.isFinite(min) && min > 0 ? min : 10 };
  } catch (err) {
    throw errorSesionPoliza(err);
  }
}

/** Vista mínima: primer nombre, póliza enmascarada y requisitos con su estado. */
export async function obtenerVistaSesionPoliza(sesion: string): Promise<ExpedientePublico> {
  try {
    const { data } = await apiPublica.get(`${BASE}/publico/sesion/vista`, {
      headers: { [HEADER_SESION]: sesion },
    });
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    return {
      nombre: texto(r.primerNombre),
      producto: texto(r.producto)?.toLowerCase() ?? null,
      poliza: texto(r.polizaMascara),
      // El servidor dice "pendiente"; la página usa "faltante".
      requisitos: normalizarRequisitos(r.requisitos).map((q) => ({
        ...q,
        estado: q.estado === 'pendiente' ? 'faltante' : q.estado,
      })),
      sesionExpiraEn: texto(r.expiraEn),
    };
  } catch (err) {
    throw errorSesionPoliza(err);
  }
}

/** Sube un documento con la sesión en el header. Respuesta: `{ok, tipo, estado:'recibido', quedan}`. */
export async function subirDocumentoSesionPoliza(
  sesion: string,
  tipo: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<ResultadoCargaPublica> {
  const fd = new FormData();
  fd.append('tipo', tipo);
  fd.append('file', file);
  let enviado = false;
  const cb = progreso(onProgress);
  try {
    const { data } = await apiPublica.post(`${BASE}/publico/sesion/upload`, fd, {
      headers: { [HEADER_SESION]: sesion },
      timeout: TIMEOUT_UPLOAD_MS,
      onUploadProgress: (e: AxiosProgressEvent) => {
        if (e.total && e.loaded >= e.total) enviado = true;
        cb?.(e);
      },
    });
    const r = (unwrap<Record<string, unknown>>(data) ?? {}) as Record<string, unknown>;
    return { enRevision: true, enlaceConsumido: Number(r.quedan) === 0 };
  } catch (err) {
    if (
      axios.isAxiosError(err) &&
      (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' || (!err.response && enviado))
    ) {
      throw new ExpedientesError('demora', MENSAJES.demora);
    }
    throw errorSesionPoliza(err);
  }
}

/** Cierra la sesión en el servidor (revoca). `keepalive` permite hacerlo al cerrar la pestaña. */
export function cerrarSesionPoliza(sesion: string): void {
  try {
    const base = String(portalConfig.nexusApiUrl ?? '').replace(/\/+$/, '');
    void fetch(`${base}${BASE}/publico/sesion/cerrar`, {
      method: 'POST',
      headers: { [HEADER_SESION]: sesion },
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* nada: el servidor la vence por inactividad */
  }
}
