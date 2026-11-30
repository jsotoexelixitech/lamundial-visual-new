// Textos de ayuda del monitor de expedientes (solo presentación).
// Cada definición sale de cómo el propio código calcula o describe la cifra; lo que no está
// claro se dice en términos neutros. Nunca se insinúa que el asegurado sea responsable de un
// documento pendiente: se habla de documentos «pendientes».
import type { Tono } from './expedientes-format';

export interface AyudaTexto {
  /** Título corto del popover. */
  titulo: string;
  /** Qué cuenta y de dónde sale. */
  texto: string;
  /** Qué hacer si el número es alto (opcional). */
  accion?: string;
}

export const AYUDAS: Record<string, AyudaTexto> = {
  // ── Resumen superior ──
  'resumen.avance': {
    titulo: 'Avance de expedientes completos',
    texto:
      'Completos entre el total de pólizas del monitor. El porcentaje se redondea hacia abajo: nunca marca 100 % si falta alguna póliza.',
  },
  'resumen.total': {
    titulo: 'Total',
    texto:
      'Pólizas emitidas por el Marketplace que pasaron por el OCR. Es la base del monitor y se cumple: Total = Completos + Incompletos. Respeta los filtros de fecha y área si los hay.',
  },
  'resumen.completos': {
    titulo: 'Completos',
    texto:
      'Pólizas con todos los documentos requeridos validados, por la IA o a mano. Los validados por IA son una parte de esta cifra.',
  },
  'resumen.incompletos': {
    titulo: 'Incompletos',
    texto:
      'Pólizas a las que les falta al menos un documento por recibir, validar o corregir. Cada una cuenta una sola vez, en el primer motivo que aplica.',
    accion: 'Si es alto, mira el desglose por motivo y empieza por los que piden atención.',
  },
  'resumen.pendientesPago': {
    titulo: 'Pendientes de pago',
    texto:
      'Pólizas emitidas como pendientes de cobro. Es otra dimensión: no suma con el estado documental, así que una póliza completa o incompleta puede estar pendiente de pago.',
  },
  'cat.conErrores': {
    titulo: 'Con errores',
    texto: 'Algún documento no coincide con la póliza, es ilegible o necesita revisión.',
    accion: 'Si es alto, abre Incompletos y filtra por «Con errores»: cada documento indica qué debe corregirse.',
  },
  'cat.datosCambiados': {
    titulo: 'Datos cambiados',
    texto: 'Los datos de la póliza cambiaron después de leer el documento (se editaron en el formulario).',
    accion: 'Si es alto, abre el detalle de la póliza y compara los datos emitidos con los del documento.',
  },
  'cat.noLeidos': {
    titulo: 'No se pudo leer',
    texto: 'El sistema no pudo leer un archivo; se reintenta solo.',
    accion: 'Si una póliza se queda aquí, revisa el archivo desde el detalle.',
  },
  'cat.porValidar': {
    titulo: 'Por validar',
    texto: 'Pólizas con documentos que esperan revisión de un analista (validación manual).',
    accion: 'Si es alto, hay documentos en cola para revisar.',
  },
  'cat.analizando': {
    titulo: 'Analizando',
    texto: 'Pólizas con documentos que la IA está revisando.',
    accion: 'Suele resolverse sin intervención; revisa solo si una póliza se queda así por mucho tiempo.',
  },
  'cat.faltanDocumentos': {
    titulo: 'Faltan documentos',
    texto: 'Pólizas con documentos pendientes de recibir; todavía no hay nada por corregir.',
    accion: 'Los recordatorios salen solos; revisa el embudo de recordatorios en Indicadores.',
  },
  'cat.otros': {
    titulo: 'Otros',
    texto: 'Pólizas que no encajan en los grupos anteriores. Solo se muestra si hay alguna.',
  },

  // ── Tarjetas de Indicadores ──
  'kpi.completitud': {
    titulo: 'Expedientes completos',
    texto:
      'Pólizas con todos los documentos validados entre las que tienen documentos que revisar (completas + incompletas). El porcentaje se redondea hacia abajo.',
    accion: 'Si es bajo, mira «Piden atención» y «Documentos por estado» para ubicar dónde se detiene.',
  },
  'kpi.atencion': {
    titulo: 'Piden atención',
    texto:
      'Con errores: algún documento no coincide, es ilegible o la IA no tuvo certeza. Datos cambiados: la póliza salió con datos distintos a los leídos del documento. Cada póliza cuenta una vez.',
    accion: 'Si es alto, abre Incompletos y revisa primero las que tienen errores.',
  },
  'kpi.completados7': {
    titulo: 'Completados en 7 días',
    texto:
      'Expedientes que quedaron completos en los últimos 7 días, sin importar cuándo se emitió la póliza. El gráfico muestra 30 días (hora de Caracas) y los 7 últimos van en verde.',
  },
  'kpi.tiempoMedio': {
    titulo: 'Tiempo medio para completar',
    texto:
      'Días, en promedio, desde la emisión hasta la fecha en que el expediente quedó completo. Una póliza antigua validada hace poco suma todos esos días.',
    accion: 'Si sube, revisa si se validaron pólizas antiguas o si hay documentos que tardan en llegar.',
  },
  'kpi.recuperacion': {
    titulo: 'Recuperación por recordatorios',
    texto:
      'De las pólizas a las que se envió al menos un correo de la cadencia, cuántas tienen hoy el expediente completo. El correo de prueba no cuenta.',
    accion: 'Si es baja, revisa el embudo de recordatorios: correos que no llegaron o cadencia agotada.',
  },

  // ── Bloques plegables de Indicadores ──
  'bloque.emisor': {
    titulo: 'Por emisor',
    texto:
      'Pólizas del período según quién las emitió (el mismo «Emitida por» de la bandeja), ordenadas por incompletas. Las de la red de cada canal se muestran con su canal. Hasta 50 filas.',
  },
  'bloque.ocr': {
    titulo: 'Pasaron por el OCR',
    texto:
      'Pólizas emitidas en el período. «Pasaron»: las que están en el monitor. «No pasaron»: las emitidas sin lectura de documentos, que quedan fuera del monitor.',
  },
  'bloque.embudo': {
    titulo: 'Embudo de recordatorios',
    texto:
      'Pólizas distintas según el resultado de los correos de la cadencia (solicitud inicial y recordatorios). Una póliza puede aparecer en más de un resultado si tuvo varios envíos.',
    accion: '«Cadencia agotada»: se enviaron todas las etapas y sigue incompleta; conviene dar seguimiento directo.',
  },
  'bloque.documentos': {
    titulo: 'Documentos por estado',
    texto:
      'Cuántos documentos hay de cada tipo en cada estado: validados, recibidos, observados y no cargados. La cifra del título suma los no cargados y los observados.',
    accion: 'Si un tipo concentra «no cargados» u «observados», es el documento a priorizar.',
  },
  'bloque.canales': {
    titulo: 'Pólizas sin documentos por canal y productor',
    texto:
      'Pólizas del período por canal y por productor, ordenadas por porcentaje de incompletos y luego por cantidad. Un clic en un nombre abre sus pólizas en la bandeja.',
    accion: 'Si un canal o productor concentra incompletos, entra con un clic y revisa sus pólizas.',
  },
  'bloque.producto': {
    titulo: 'Por producto',
    texto: 'Pólizas del período por producto, con su estado documental (completos e incompletos).',
  },
  'bloque.ultimos30': {
    titulo: 'Últimos 30 días',
    texto:
      'Emitidas por día y completadas por día, en hora de Caracas. Cada gráfico tiene su propia escala, así que no se comparan entre sí.',
  },
  'bloque.historico': {
    titulo: 'Histórico del año',
    texto:
      'Pólizas cargadas desde Sis2000 por canales digitales y cuántas pasaron por el OCR. Es una vista de consulta del año.',
  },

  // ── Pestaña Histórico 2026 ──
  'hist.total': {
    titulo: 'Pólizas del año',
    texto: 'Pólizas emitidas en Sis2000 por canales digitales en el año, según los filtros elegidos.',
  },
  'hist.paso': {
    titulo: 'Pasaron por el OCR',
    texto: 'Pólizas con documentos en el OCR; ya están dentro del monitor.',
  },
  'hist.nopaso': {
    titulo: 'No pasaron',
    texto: 'Pólizas sin documentos en el OCR. Las «por clasificar» son las que aún no se han ubicado en un grupo.',
  },
  'hist.pct': {
    titulo: '% que pasó por el OCR',
    texto: 'Las que pasaron por el OCR entre las que pasaron y las que no. Se redondea hacia abajo.',
  },
  // ── Áreas de Indicadores (Consolidado / Canales alternos / Productores) ──
  'area.todas': {
    titulo: 'Consolidado',
    texto:
      'Todas las pólizas del monitor: Canales alternos + Productores + las pólizas sin datos de quién las emitió. Los gestores cuentan dentro de su canal.',
    accion: 'Úsalo para ver el panorama completo; cambia a un área para ver solo sus cifras.',
  },
  'area.C': {
    titulo: 'Canales alternos',
    texto:
      'Pólizas emitidas por canales alternos, incluidos sus gestores y puntos de comercialización. Las tarjetas y gráficos de abajo pasan a mostrar solo esta área.',
    accion: 'Si los incompletos son altos, abre el ranking por canal y toca un canal para filtrar la bandeja.',
  },
  'area.P': {
    titulo: 'Productores',
    texto:
      'Pólizas emitidas por productores. Las tarjetas y gráficos de abajo pasan a mostrar solo esta área.',
    accion: 'Si los incompletos son altos, abre el ranking por productor y toca uno para filtrar la bandeja.',
  },
  'area.sinDatos': {
    titulo: 'Sin datos de quién la emitió',
    texto:
      'Pólizas que no traen el canal ni el productor que las emitió. Solo cuentan en Consolidado, no tienen área propia.',
  },
  'area.tarjeta': {
    titulo: 'Detalle por área',
    texto:
      'Cada tarjeta resume un área: estado documental, motivos de incompletos, pago y recordatorios. El total es de pólizas emitidas en el rango de fechas.',
  },
};

/** Una línea bajo el selector de área de Indicadores. */
export const DESCRIPCION_AREA: Record<string, string> = {
  todas: 'Viendo todas las pólizas del monitor (canales alternos, productores y sin datos de emisor).',
  C: 'Viendo solo las pólizas de canales alternos (con sus gestores y puntos de comercialización).',
  P: 'Viendo solo las pólizas de productores.',
};

// ── Una línea por pestaña ──

export const DESCRIPCION_PESTANA: Record<string, string> = {
  indicadores:
    'Cifras por área del estado documental, el pago y los recordatorios. Sirve para ver dónde se concentran las pólizas pendientes y entrar a la bandeja desde un canal o productor.',
  incompletos:
    'Pólizas con algún documento por recibir, validar o corregir. Abre una para ver qué pide cada documento; los filtros ayudan a priorizar.',
  completos: 'Pólizas con todos sus documentos validados. Sirve para consultar y verificar cada expediente.',
  historico:
    'Pólizas del año emitidas en Sis2000 por canales digitales, según hayan pasado o no por el OCR. Es una vista de consulta.',
  configuracion:
    'Ajustes del monitor, solo para administradores: validación, exclusiones de recordatorios y su historial.',
};

// ── Glosario ──

export interface EntradaGlosario {
  termino: string;
  desc: string;
  tono: Tono;
}

export interface GrupoGlosario {
  titulo: string;
  items: EntradaGlosario[];
}

export const GLOSARIO: GrupoGlosario[] = [
  {
    titulo: 'Estado de cada documento',
    items: [
      { termino: 'Validado', desc: 'Documento correcto, revisado por la IA o a mano.', tono: 'verde' },
      { termino: 'Recibido / Analizando', desc: 'El archivo llegó y se está revisando.', tono: 'azul' },
      { termino: 'Por validar', desc: 'Espera la revisión de un analista (validación manual).', tono: 'azul' },
      { termino: 'Revisar', desc: 'La IA no tuvo certeza: conviene una mirada humana.', tono: 'ambar' },
      { termino: 'Observado', desc: 'Tiene una observación pendiente de atender.', tono: 'ambar' },
      { termino: 'Errado', desc: 'El documento no coincide con los datos de la póliza.', tono: 'rojo' },
      { termino: 'Ilegible', desc: 'No se puede leer el archivo; se necesita uno nuevo.', tono: 'rojo' },
      {
        termino: 'Sobrescrito',
        desc: 'El archivo guardado corresponde a otra persona (lo pisó otra emisión); hay que solicitarlo de nuevo.',
        tono: 'rojo',
      },
      { termino: 'Datos cambiados', desc: 'La póliza salió con datos distintos a los leídos del documento.', tono: 'violeta' },
      { termino: 'No cargado', desc: 'Documento pendiente de recibir.', tono: 'gris' },
      { termino: 'No aplica', desc: 'No se exige en esa póliza (por ejemplo, titular igual al tomador).', tono: 'gris' },
    ],
  },
  {
    titulo: 'Estado de la póliza',
    items: [
      { termino: 'Expediente completo', desc: 'Todos los documentos requeridos están validados.', tono: 'verde' },
      { termino: 'Expediente incompleto', desc: 'Falta algún documento por recibir, validar o corregir.', tono: 'ambar' },
      { termino: 'Sin información', desc: 'La emisión no informó documentos.', tono: 'gris' },
    ],
  },
  {
    titulo: 'Pago (aparte del estado documental)',
    items: [
      { termino: 'Pendiente de pago', desc: 'Emitida como pendiente de cobro.', tono: 'ambar' },
      { termino: 'Pagada', desc: 'Con el cobro registrado.', tono: 'verde' },
      { termino: 'Recibo anulado', desc: 'El recibo está anulado en Sis2000; la póliza no está anulada.', tono: 'gris' },
    ],
  },
];
