/**
 * Filtros de la bandeja descritos en palabras: chips quitables y la frase del resultado.
 * Solo presentación (no toca la consulta). Sin dependencias para poder probarlo con `node --test`.
 */

export type ClaveFiltro =
  | 'conErrores'
  | 'datosModificados'
  | 'sobrescritos'
  | 'archivoCambiado'
  | 'estadoPago'
  | 'area'
  | 'producto'
  | 'desde'
  | 'hasta'
  | 'vendedor'
  | 'q'
  | 'actor';

export interface EntradaFiltros {
  conErrores: boolean;
  datosModificados: boolean;
  sobrescritos: boolean;
  archivoCambiado: boolean;
  estadoPago: string;
  area: string;
  producto: string;
  desde: string;
  hasta: string;
  vendedor: string;
  q: string;
  /** Canal o productor elegido en Indicadores. */
  actor?: { grupo: 'canal' | 'productor'; nombre: string } | null;
}

export interface Etiquetas {
  area: (v: string) => string;
  producto: (v: string) => string;
}

export interface ChipFiltro {
  clave: ClaveFiltro;
  texto: string;
}

const PAGO: Record<string, string> = {
  pagada: 'Pagada',
  pendiente: 'Pendiente de pago',
  anulada: 'Recibo anulado',
};

/** dd/mm/aaaa a partir de aaaa-mm-dd (sin pasar por Date: evita corrimientos por zona horaria). */
export function fechaIso(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Un chip por cada filtro activo, en el orden en que se leen. */
export function chipsFiltros(f: EntradaFiltros, et: Etiquetas): ChipFiltro[] {
  const c: ChipFiltro[] = [];
  if (f.actor) c.push({ clave: 'actor', texto: `${f.actor.grupo === 'canal' ? 'Canal' : 'Productor'}: ${f.actor.nombre}` });
  if (f.q.trim()) c.push({ clave: 'q', texto: `Búsqueda: «${f.q.trim()}»` });
  if (f.conErrores) c.push({ clave: 'conErrores', texto: 'Con documentos errados' });
  if (f.datosModificados) c.push({ clave: 'datosModificados', texto: 'Datos cambiados' });
  if (f.sobrescritos) c.push({ clave: 'sobrescritos', texto: 'Documento sobrescrito' });
  if (f.archivoCambiado) c.push({ clave: 'archivoCambiado', texto: 'Archivo cambiado' });
  if (f.estadoPago) c.push({ clave: 'estadoPago', texto: PAGO[f.estadoPago] ?? f.estadoPago });
  if (f.area) c.push({ clave: 'area', texto: `Área: ${et.area(f.area)}` });
  if (f.producto) c.push({ clave: 'producto', texto: `Producto: ${et.producto(f.producto)}` });
  if (f.vendedor.trim()) c.push({ clave: 'vendedor', texto: `Emitida por: ${f.vendedor.trim()}` });
  if (f.desde) c.push({ clave: 'desde', texto: `Desde ${fechaIso(f.desde)}` });
  if (f.hasta) c.push({ clave: 'hasta', texto: `Hasta ${fechaIso(f.hasta)}` });
  return c;
}

/** «24 expedientes incompletos con documentos errados · Área: Productor». */
export function fraseResultado(
  total: number,
  estadoDoc: 'incompleto' | 'completo',
  chips: ChipFiltro[],
): string {
  const n = new Intl.NumberFormat('es-VE').format(total);
  const sustantivo =
    estadoDoc === 'completo'
      ? total === 1 ? 'expediente completo' : 'expedientes completos'
      : total === 1 ? 'expediente incompleto' : 'expedientes incompletos';
  if (chips.length === 0) return `${n} ${sustantivo}`;
  return `${n} ${sustantivo} · ${chips.map((x) => x.texto).join(' · ')}`;
}
