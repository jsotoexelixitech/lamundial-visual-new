/**
 * Histórico 2026 (pestaña): tipos, normalización de la respuesta de Nexus y reglas de lectura.
 * Sin imports del portal: se prueba con `node --test historico-listado.test.mjs`.
 * Solo cifras y números de póliza: Nexus no manda datos personales.
 */

export interface CifrasListado {
  total: number;
  pasoOcr: number;
  noPasoOcr: number;
  pendientes: number;
  errores: number;
  /** 0..1 sobre las ya clasificadas (pasó + no pasó); null si no hay ninguna. */
  pctPasoOcr: number | null;
}

export interface ItemHistorico {
  id: number;
  poliza: string;
  ramo: number | null;
  programa: string | null;
  origen: string;
  origenEtiqueta: string;
  fechaIngreso: string;
  mes: string;
  resultado: string;
  resultadoEtiqueta: string;
  ubicacionOcr: string | null;
  expedienteId: number | null;
  canal: { codigo: string; nombre: string | null } | null;
  productor: string | null;
}

export interface EmisorHistorico extends CifrasListado {
  canal: string | null;
  canalNombre: string | null;
  productor: string | null;
}

export interface ListadoHistorico {
  total: number;
  page: number;
  pageSize: number;
  items: ItemHistorico[];
  etiquetasOrigen: Record<string, string>;
  resumen: {
    totales: CifrasListado;
    porMes: (CifrasListado & { mes: string })[];
    porOrigen: (CifrasListado & { origen: string; etiqueta: string })[];
    porRamo: (CifrasListado & { ramo: number | null })[];
    porEmisor: EmisorHistorico[];
  };
}

export interface FiltrosHistorico {
  mes?: string;
  ramo?: string;
  origen?: string;
  resultado?: string;
  canal?: string;
  productor?: string;
  q?: string;
  orden?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const numONull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const texto = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;
const lista = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [];

export function cifrasListado(v: unknown): CifrasListado {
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

/** null si la respuesta no trae el resumen (Nexus anterior al listado). */
export function normalizarListado(v: unknown): ListadoHistorico | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const res = (r.resumen && typeof r.resumen === 'object' ? r.resumen : null) as Record<string, unknown> | null;
  if (!res || !res.totales) return null;
  const etiquetas: Record<string, string> = {};
  if (r.etiquetasOrigen && typeof r.etiquetasOrigen === 'object') {
    for (const [k, e] of Object.entries(r.etiquetasOrigen as Record<string, unknown>)) {
      if (typeof e === 'string' && e.trim()) etiquetas[k] = e.trim();
    }
  }
  return {
    total: num(r.total),
    page: Math.max(1, num(r.page) || 1),
    pageSize: Math.max(1, num(r.pageSize) || 25),
    etiquetasOrigen: etiquetas,
    items: lista(r.items).map((i) => {
      const c = i.canal && typeof i.canal === 'object' ? (i.canal as Record<string, unknown>) : null;
      return {
        id: num(i.id),
        poliza: String(i.poliza ?? ''),
        ramo: numONull(i.ramo),
        programa: texto(i.programa),
        origen: String(i.origen ?? ''),
        origenEtiqueta: texto(i.origenEtiqueta) ?? String(i.origen ?? ''),
        fechaIngreso: String(i.fechaIngreso ?? ''),
        mes: String(i.mes ?? ''),
        resultado: String(i.resultado ?? ''),
        resultadoEtiqueta: texto(i.resultadoEtiqueta) ?? String(i.resultado ?? ''),
        ubicacionOcr: texto(i.ubicacionOcr),
        expedienteId: numONull(i.expedienteId),
        canal: c && texto(c.codigo) ? { codigo: String(c.codigo), nombre: texto(c.nombre) } : null,
        productor: texto(i.productor),
      };
    }),
    resumen: {
      totales: cifrasListado(res.totales),
      porMes: lista(res.porMes).map((m) => ({ ...cifrasListado(m), mes: String(m.mes ?? '') })),
      porOrigen: lista(res.porOrigen).map((o) => ({
        ...cifrasListado(o),
        origen: String(o.origen ?? ''),
        etiqueta: texto(o.etiqueta) ?? String(o.origen ?? ''),
      })),
      porRamo: lista(res.porRamo).map((x) => ({ ...cifrasListado(x), ramo: numONull(x.ramo) })),
      porEmisor: lista(res.porEmisor).map((e) => ({
        ...cifrasListado(e),
        canal: texto(e.canal),
        canalNombre: texto(e.canalNombre),
        productor: texto(e.productor),
      })),
    },
  };
}

/** Parámetros de la URL: solo lo que tiene valor. */
export function parametrosHistorico(f: FiltrosHistorico): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null) continue;
    const s = typeof v === 'number' ? v : String(v).trim();
    if (s === '') continue;
    out[k] = s;
  }
  return out;
}

/** Cantidad de filtros activos (sin contar orden ni paginación). */
export function filtrosActivos(f: FiltrosHistorico): number {
  return (['mes', 'ramo', 'origen', 'resultado', 'canal', 'productor', 'q'] as const).filter(
    (k) => (f[k] ?? '').toString().trim() !== '',
  ).length;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** '2026-03' → 'mar 2026'. */
export function mesTexto(m: string): string {
  const [anio, mm] = m.split('-');
  const nombre = MESES[Number(mm) - 1];
  return nombre && anio ? `${nombre} ${anio}` : m;
}

/** Porcentaje entero hacia abajo (nunca 100 % si falta algo); '—' sin clasificadas. */
export function pctTexto(r: number | null): string {
  return r == null ? '—' : `${Math.floor(r * 100)} %`;
}

/** Etiqueta del emisor: nombre del canal si lo hay; si no, el código; productor aparte. */
export function etiquetaEmisor(e: { canal: string | null; canalNombre: string | null; productor: string | null }): string {
  const base = e.canal ? (e.canalNombre ?? `Canal ${e.canal}`) : e.productor ? 'Sin canal' : 'Sin emisor';
  return e.productor ? `${base} · productor ${e.productor}` : base;
}

/** 'AAAA-MM-DD HH:mm' (la fecha viene sin zona: se lee tal cual, sin convertir). */
export function fechaIngresoTexto(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
}

export const RESULTADOS: { value: string; label: string }[] = [
  { value: 'paso_ocr', label: 'Pasó por el OCR' },
  { value: 'no_paso_ocr', label: 'No pasó por el OCR' },
  { value: 'pendiente', label: 'Pendiente de clasificar' },
  { value: 'error', label: 'Error al consultar' },
];
