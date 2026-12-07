import { CheckCircle2, ChevronRight, FileWarning, PencilLine, ScanSearch, XCircle } from 'lucide-react';
import type { Indicadores } from '@/lib/expedientes-api';
import { numero } from './expedientes-format';
import type { SolicitudFiltro } from './BandejaExpedientes';

type Filtro = SolicitudFiltro['filtro'] | null;

interface Tarjeta {
  clave: string;
  tono: 'rojo' | 'violeta' | 'azul';
  Icono: typeof XCircle;
  titulo: string;
  texto: string;
  n: number;
  filtro: Filtro;
}

/** Lo que pide atención hoy, de más a menos grave. Las cifras son las de Indicadores (pólizas). */
function tarjetas(d: Indicadores): Tarjeta[] {
  const lista: Tarjeta[] = [
    {
      clave: 'errados',
      tono: 'rojo',
      Icono: XCircle,
      titulo: 'Con algún documento errado',
      texto: 'No coinciden con la póliza o son ilegibles: hay que pedirlos de nuevo.',
      n: d.conErrores,
      filtro: 'conErrores',
    },
    {
      clave: 'sobrescritos',
      tono: 'rojo',
      Icono: FileWarning,
      titulo: 'Con un documento sobrescrito',
      texto: 'El archivo guardado es de otra persona: solicitar el documento otra vez.',
      n: d.sobrescritos,
      filtro: 'sobrescritos',
    },
    {
      clave: 'cambiados',
      tono: 'violeta',
      Icono: PencilLine,
      titulo: 'Con datos cambiados',
      texto: 'Los datos cambiaron en el formulario después de leer el documento: revisar.',
      n: d.datosModificados,
      filtro: 'datosModificados',
    },
  ];
  // Con validación manual, lo recibido espera a un analista.
  if (d.validacion === 'manual') {
    lista.push({
      clave: 'porvalidar',
      tono: 'azul',
      Icono: ScanSearch,
      titulo: 'Por validar',
      texto: 'Documentos recibidos que esperan la revisión de un analista.',
      n: d.porValidar,
      filtro: null,
    });
  }
  return lista;
}

/**
 * «Qué atender hoy»: primera respuesta de la pantalla. Cada tarjeta lleva a Incompletos con ese
 * filtro ya puesto. Solo presentación: las cifras vienen de `obtenerIndicadores`.
 */
export function AtencionHoy({
  datos,
  cargando,
  onIr,
}: {
  datos: Indicadores | null;
  cargando: boolean;
  onIr: (filtro: Filtro) => void;
}) {
  if (!datos) {
    return cargando ? (
      <section className="mx-hoy" aria-label="Qué atender hoy" aria-busy>
        <h2 className="mx-hoy-tit">Qué atender hoy</h2>
        <div className="mx-hoy-grid" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="mx-hoy-esq">
              <span className="mx-esqueleto-linea" style={{ width: '55%' }} />
              <span className="mx-esqueleto-linea" style={{ width: '85%' }} />
            </div>
          ))}
        </div>
      </section>
    ) : null;
  }
  const urgentes = tarjetas(datos).filter((t) => t.n > 0);
  return (
    <section className={`mx-hoy ${cargando ? 'is-cargando' : ''}`} aria-label="Qué atender hoy">
      <div className="mx-hoy-cab">
        <h2 className="mx-hoy-tit">Qué atender hoy</h2>
        {datos.incompletos > 0 && (
          <button type="button" className="mx-btn mx-btn--ghost mx-btn--sm" onClick={() => onIr(null)}>
            Ver los {numero(datos.incompletos)} incompletos
            <ChevronRight size={14} aria-hidden />
          </button>
        )}
      </div>
      {urgentes.length > 0 && (
        <p className="mx-hoy-nota">
          Cada tarjeta abre la lista con ese filtro. Una póliza puede estar en más de una tarjeta; la barra de
          arriba la cuenta una sola vez, en su primer motivo.
        </p>
      )}
      {urgentes.length === 0 ? (
        <p className="mx-hoy-ok" role="status">
          <CheckCircle2 size={18} aria-hidden />
          <span>
            <strong>Sin pendientes urgentes.</strong> No hay pólizas con documentos errados, sobrescritos o con datos
            cambiados.
          </span>
        </p>
      ) : (
        <ul className="mx-hoy-grid">
          {urgentes.map(({ clave, tono, Icono, titulo, texto, n, filtro }) => (
            <li key={clave}>
              <button
                type="button"
                className={`mx-hoy-card mx-hoy-card--${tono}`}
                onClick={() => onIr(filtro)}
                aria-label={`${titulo}: ${numero(n)} ${n === 1 ? 'póliza' : 'pólizas'}. Abrir en Incompletos`}
              >
                <span className="mx-hoy-icono" aria-hidden>
                  <Icono size={20} />
                </span>
                <span className="mx-hoy-cuerpo">
                  <span className="mx-hoy-n mx-num">{numero(n)}</span>
                  <span className="mx-hoy-nombre">{titulo}</span>
                  <span className="mx-hoy-texto">{texto}</span>
                </span>
                <ChevronRight size={16} aria-hidden className="mx-hoy-chev" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
