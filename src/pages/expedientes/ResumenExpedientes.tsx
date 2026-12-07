import type { CSSProperties } from 'react';
import type { CategoriaIncompleto, Indicadores } from '@/lib/expedientes-api';
import { categoriasVisibles, numero } from './expedientes-format';
import { AyudaInfo } from './ayuda-ui';
import { CargandoMonitor, NumeroAnimado, useMontado } from './kpi-anim';
import type { SolicitudFiltro } from './BandejaExpedientes';

type FiltroBandeja = SolicitudFiltro['filtro'] | null;

/** Motivo → filtro de la bandeja de Incompletos (los demás abren Incompletos sin filtro). */
const FILTRO_MOTIVO: Partial<Record<CategoriaIncompleto, SolicitudFiltro['filtro']>> = {
  conErrores: 'conErrores',
  datosCambiados: 'datosModificados',
};

/** Hacia abajo: nunca 100 % si falta alguna póliza. */
const pctCompletos = (d: Indicadores) => (d.total > 0 ? Math.floor((d.completos / d.total) * 100) : 0);

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/**
 * Cuadre con Nexus: cuántas de las emisiones registradas están en el monitor y por qué falta
 * el resto. Sin el dato de Nexus (versión anterior) no se muestra.
 */
function textoCuadre(d: Indicadores): string | null {
  if (d.emisionesNexus == null) return null;
  const descartadas = d.descartadas ?? 0;
  const partes = [
    `${numero(d.total)} en el monitor de ${numero(d.emisionesNexus)} ${plural(
      d.emisionesNexus,
      'póliza registrada',
      'pólizas registradas',
    )} en Nexus.`,
  ];
  if (descartadas > 0) {
    partes.push(
      `${numero(descartadas)} ${plural(
        descartadas,
        'no se controla porque no pasó',
        'no se controlan porque no pasaron',
      )} por el OCR.`,
    );
  }
  const resto = d.emisionesNexus - d.total - descartadas;
  if (resto > 0) {
    partes.push(`${numero(resto)} ${plural(resto, 'queda', 'quedan')} fuera por el alcance configurado o por conciliar.`);
  }
  return partes.join(' ');
}

interface Tramo {
  clave: string;
  label: string;
  n: number;
  ayuda: string;
  /** Qué abre el clic: la pestaña Completos o Incompletos (con filtro si lo hay). */
  ir: () => void;
  sub?: string;
}

/**
 * Resumen del monitor en una sola franja, visible en todas las pestañas: avance (completos de
 * total), una barra por motivo y su leyenda. Se lee como una suma: Total = Completos + Incompletos,
 * y cada póliza incompleta cuenta una sola vez, en el primer motivo que aplica (desglose de Nexus).
 * El pago va aparte: es otra dimensión y no suma con lo documental. Usa las mismas cifras que ya
 * cargó la página (sin otra consulta a Nexus). Clic en un motivo: abre Incompletos.
 */
export function ResumenExpedientes({
  datos,
  cargando,
  onIrCompletos,
  onIrIncompletos,
}: {
  datos: Indicadores | null;
  cargando: boolean;
  onIrCompletos: () => void;
  onIrIncompletos: (filtro: FiltroBandeja) => void;
}) {
  const listo = useMontado(120);

  if (!datos) {
    return cargando ? (
      <section className="mx-rb" aria-label="Resumen de expedientes" aria-busy>
        <CargandoMonitor texto="Cargando el resumen de expedientes" />
      </section>
    ) : null;
  }

  const pct = pctCompletos(datos);
  const verIa = datos.validacion !== 'manual' || datos.validadosIa > 0;
  const desglose = datos.desglose;
  const cuadre = textoCuadre(datos);

  const completos: Tramo = {
    clave: 'completos',
    label: 'Completos',
    n: datos.completos,
    ayuda: 'resumen.completos',
    ir: onIrCompletos,
    sub: verIa && datos.completos > 0 ? `${numero(datos.validadosIa)} por IA` : undefined,
  };
  // Sin desglose (Nexus anterior) los incompletos van en un solo tramo.
  const motivos: Tramo[] = desglose
    ? categoriasVisibles(desglose, datos.validacion).map((c) => ({
        clave: c.key,
        label: c.label,
        n: desglose[c.key],
        ayuda: `cat.${c.key}`,
        ir: () => onIrIncompletos(FILTRO_MOTIVO[c.key] ?? null),
      }))
    : [
        {
          clave: 'incompletos',
          label: 'Incompletos',
          n: datos.incompletos,
          ayuda: 'resumen.incompletos',
          ir: () => onIrIncompletos(null),
        },
      ];
  const tramos = [completos, ...motivos];
  const descBarra = `${numero(datos.completos)} de ${numero(datos.total)} completos. ${motivos
    .filter((m) => m.n > 0)
    .map((m) => `${m.label}: ${numero(m.n)}`)
    .join('. ')}.`;

  const item = (t: Tramo) => (
    <li key={t.clave} className={`mx-rb-item ${t.n === 0 ? 'is-cero' : ''}`}>
      {t.n > 0 ? (
        <button
          type="button"
          className="mx-rb-btn"
          onClick={t.ir}
          title={t.clave === 'completos' ? 'Abrir Completos' : 'Abrir en Incompletos'}
        >
          <span className={`mx-rb-punto mx-rb--${t.clave}`} aria-hidden />
          <span className="mx-rb-label">{t.label}</span>
          <strong className="mx-num">{numero(t.n)}</strong>
          {t.sub && <span className="mx-rb-sub">{t.sub}</span>}
        </button>
      ) : (
        <span className="mx-rb-btn">
          <span className={`mx-rb-punto mx-rb--${t.clave}`} aria-hidden />
          <span className="mx-rb-label">{t.label}</span>
          <strong className="mx-num">0</strong>
        </span>
      )}
      <AyudaInfo id={t.ayuda} />
    </li>
  );

  return (
    <section className={`mx-rb ${cargando ? 'is-cargando' : ''}`} aria-label="Resumen de expedientes" aria-busy={cargando}>
      <div className="mx-rb-cab">
        <p className="mx-rb-avance">
          <strong className="mx-rb-grande mx-num">
            <NumeroAnimado valor={datos.completos} />
          </strong>
          <span>
            de <strong className="mx-num">{numero(datos.total)}</strong> expedientes completos
          </span>
          <span className="mx-rb-pct mx-num">{pct} %</span>
          <AyudaInfo id="resumen.avance" />
        </p>
        <p className="mx-rb-pago">
          <span>Pago, aparte:</span>
          <strong className="mx-num">{numero(datos.pendientesPago)}</strong>
          <span>{plural(datos.pendientesPago, 'pendiente de pago', 'pendientes de pago')}</span>
          <AyudaInfo id="resumen.pendientesPago" />
        </p>
      </div>

      <div className="mx-rb-barra" role="img" aria-label={descBarra}>
        {tramos.map((t) =>
          t.n > 0 ? (
            <span
              key={t.clave}
              className={`mx-rb-seg mx-rb--${t.clave}`}
              style={{ flexGrow: listo ? t.n : 0 } as CSSProperties}
              title={`${t.label}: ${numero(t.n)}`}
            />
          ) : null,
        )}
        <span className="mx-rb-seg mx-rb-relleno" style={{ flexGrow: listo ? 0 : 1 }} />
      </div>

      <div className="mx-rb-leyenda">
        <ul className="mx-rb-grupo">{item(completos)}</ul>
        <span className="mx-rb-sep" aria-hidden />
        <div className="mx-rb-incomp">
          <p className="mx-rb-grupo-tit">
            <span>
              Incompletos <strong className="mx-num">{numero(datos.incompletos)}</strong>
            </span>
            <AyudaInfo id="resumen.incompletos" />
            {desglose && <span className="mx-rb-grupo-nota">por motivo</span>}
          </p>
          <ul className="mx-rb-grupo">{motivos.map(item)}</ul>
        </div>
      </div>

      <p className="mx-rb-pie">
        <span className="mx-num">
          {numero(datos.total)} {plural(datos.total, 'póliza', 'pólizas')} = {numero(datos.completos)} completas +{' '}
          {numero(datos.incompletos)} incompletas
        </span>
        <AyudaInfo id="resumen.total" />
        {desglose && <span>· Cada incompleta cuenta una sola vez, en su primer motivo.</span>}
        {cuadre && <span className="mx-rb-cuadre">{cuadre}</span>}
      </p>
    </section>
  );
}
