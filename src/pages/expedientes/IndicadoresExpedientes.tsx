import React, { useEffect, useRef, useState } from 'react';
import { Building2, ChevronDown, Layers, UserRound } from 'lucide-react';
import {
  obtenerHistorico,
  obtenerIndicadores,
  isExpedientesError,
  ExpedientesError,
  type HistoricoExpedientes,
  type Indicadores,
} from '@/lib/expedientes-api';
import { AvisoError, BarraApilada, BarrasH, Esqueleto, type TonoGrafico } from './expedientes-ui';
import { categoriasVisibles, numero } from './expedientes-format';
import { useReanimar } from './expedientes-anim';
import { CargandoMonitor, NumeroAnimado } from './kpi-anim';
import { AyudaInfo } from './ayuda-ui';
import { DESCRIPCION_AREA } from './ayudas-texto';
import {
  BloqueHistorico,
  BloqueOcr,
  EsqueletoKpi,
  KpiPrincipales,
  PanelEmisores,
  PanelesKpi,
  type GrupoRanking,
} from './IndicadoresKpi';

type Icono = React.ComponentType<{ size?: number; 'aria-hidden'?: boolean; className?: string }>;

/** Solo dos áreas: Canales (incluye gestores y puntos de comercialización) y Productores. */
const AREAS: { key: string; area?: string; titulo: string; Icon: Icono }[] = [
  { key: 'todas', titulo: 'Consolidado', Icon: Layers },
  { key: 'C', area: 'C', titulo: 'Canales alternos', Icon: Building2 },
  { key: 'P', area: 'P', titulo: 'Productores', Icon: UserRound },
];

type Resultado = { ok: true; data: Indicadores } | { ok: false; error: ExpedientesError };

export function IndicadoresExpedientes({
  recargaKey,
  onElegirActor,
}: {
  recargaKey: number;
  /** Clic en un canal o productor del ranking: la bandeja se filtra por ese código. */
  onElegirActor?: (grupo: GrupoRanking, codigo: string, nombre: string) => void;
}) {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [res, setRes] = useState<Record<string, Resultado> | null>(null);
  const [cargando, setCargando] = useState(true);
  const [reintento, setReintento] = useState(0);
  /** Área de las tarjetas de KPI (los datos ya vienen en la misma carga; cambiar no consulta). */
  const [areaKpi, setAreaKpi] = useState('todas');
  /** Sube con cada respuesta nueva: vuelve a animar cifras, barras y anillos. */
  const [version, setVersion] = useState(0);
  const peticion = useRef(0);
  const animRef = useReanimar<HTMLDivElement>(`${version}|${areaKpi}`);
  const [escritorio] = useState(esEscritorio);
  /** Histórico de Sis2000: no depende del área ni de las fechas; null = Nexus sin la carga. */
  const [historico, setHistorico] = useState<HistoricoExpedientes | null>(null);

  useEffect(() => {
    let vigente = true;
    obtenerHistorico()
      .then((h) => {
        if (vigente) setHistorico(h);
      })
      // Bloque secundario: si falla, la pestaña sigue igual sin él.
      .catch(() => {
        if (vigente) setHistorico(null);
      });
    return () => {
      vigente = false;
    };
  }, [recargaKey, reintento]);

  useEffect(() => {
    const n = ++peticion.current;
    setCargando(true);
    void Promise.allSettled(
      AREAS.map((a) => obtenerIndicadores({ area: a.area, desde, hasta })),
    ).then((rs) => {
      if (n !== peticion.current) return;
      const out: Record<string, Resultado> = {};
      rs.forEach((r, i) => {
        out[AREAS[i].key] =
          r.status === 'fulfilled'
            ? { ok: true, data: r.value }
            : {
                ok: false,
                error: isExpedientesError(r.reason)
                  ? r.reason
                  : new ExpedientesError('servidor', 'No se pudieron cargar los indicadores.'),
              };
      });
      setRes(out);
      setVersion((v) => v + 1);
      setCargando(false);
    });
  }, [desde, hasta, recargaKey, reintento]);

  const errores = res ? Object.values(res).filter((r): r is { ok: false; error: ExpedientesError } => !r.ok) : [];
  const errorGlobal = errores.length === AREAS.length ? errores[0].error : null;
  const kpiRes = res?.[areaKpi];

  return (
    <div className="grid gap-4">
      <div className="mx-panel">
        <div className="mx-panel-head">
          <div>
            <h2 className="mx-h2">Indicadores por área</h2>
            <p className="text-xs mx-muted mt-0.5">
              Pólizas emitidas en el período. Sin fechas, se muestra el acumulado.
            </p>
          </div>
          <div className="mx-fechas">
            <label className="mx-field" htmlFor="mx-ind-desde">
              <span>Emitida desde</span>
              <input
                id="mx-ind-desde"
                type="date"
                className="mx-input"
                value={desde}
                max={hasta || undefined}
                onChange={(e) => setDesde(e.target.value)}
              />
            </label>
            <label className="mx-field" htmlFor="mx-ind-hasta">
              <span>Emitida hasta</span>
              <input
                id="mx-ind-hasta"
                type="date"
                className="mx-input"
                value={hasta}
                min={desde || undefined}
                onChange={(e) => setHasta(e.target.value)}
              />
            </label>
          </div>
        </div>
      </div>

      {cargando && !res ? (
        <>
          <CargandoMonitor texto="Cargando indicadores" />
          <EsqueletoKpi />
          <div className="mx-panel">
            <Esqueleto filas={3} texto="Cargando indicadores…" />
          </div>
        </>
      ) : errorGlobal ? (
        <AvisoError error={errorGlobal} onReintentar={() => setReintento((n) => n + 1)} />
      ) : (
        <div ref={animRef} className={`grid gap-4 mx-ind-datos ${cargando ? 'is-recargando' : ''}`} aria-busy={cargando}>
          <div className="mx-kpi-areas mx-kpi-areas--tarjetas" role="group" aria-label="Área de los indicadores principales">
            {AREAS.map((a, i) => {
              const r = res?.[a.key];
              const activa = areaKpi === a.key;
              return (
                <div key={a.key} className={`mx-area-op ${activa ? 'is-activa' : ''}`} style={{ animationDelay: `${i * 70}ms` }}>
                  <button
                    type="button"
                    className="mx-kpi-area mx-area-btn"
                    aria-pressed={activa}
                    onClick={() => setAreaKpi(a.key)}
                  >
                    <span className="mx-area-ico" aria-hidden>
                      <a.Icon size={16} aria-hidden />
                    </span>
                    <span className="mx-area-txt">
                      <span className="mx-area-tit">{a.titulo}</span>
                      <span className="mx-area-num">
                        {r?.ok ? (
                          <>
                            <NumeroAnimado valor={r.data.total} retraso={i * 90} className="mx-num" /> pólizas
                          </>
                        ) : (
                          '—'
                        )}
                      </span>
                    </span>
                  </button>
                  <AyudaInfo id={`area.${a.key}`} oscuro={activa} />
                </div>
              );
            })}
          </div>
          <p className="mx-area-desc" aria-live="polite">
            {DESCRIPCION_AREA[areaKpi]}
          </p>
          {!kpiRes ? null : !kpiRes.ok ? (
            <AvisoError error={kpiRes.error} onReintentar={() => setReintento((n) => n + 1)} />
          ) : (
            <>
              {areaKpi === 'todas' && <RepartoConsolidado d={kpiRes.data} />}
              <KpiPrincipales d={kpiRes.data} clave={`${version}|${areaKpi}`} />
              <BloqueOcr d={kpiRes.data} escritorio={escritorio} />
              <PanelesKpi d={kpiRes.data} escritorio={escritorio} onElegirActor={onElegirActor} />
              <PanelEmisores d={kpiRes.data} escritorio={escritorio} />
            </>
          )}
          {historico && <BloqueHistorico h={historico} escritorio={escritorio} />}
          <Comparativo res={res} />
          <div className="mx-kpi-grid">
            {AREAS.map((a) => (
              <TarjetaArea
                key={a.key}
                titulo={a.titulo}
                Icon={a.Icon}
                resultado={res?.[a.key]}
                abiertaInicial={a.key === 'todas' || esEscritorio()}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const esEscritorio = () =>
  typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 1024px)').matches;

/**
 * Consolidado = Canales alternos + Productores + pólizas sin datos de quién la emitió
 * (estas últimas no tienen pestaña propia). Los gestores cuentan en su canal.
 */
function RepartoConsolidado({ d }: { d: Indicadores }) {
  const p = d.porArea;
  if (!p) return null;
  const partes = [
    { label: 'Canales alternos', valor: p.canales, ayuda: 'area.C' },
    { label: 'Productores', valor: p.productores, ayuda: 'area.P' },
    { label: 'Sin datos de quién la emitió', valor: p.sinDatos, ayuda: 'area.sinDatos' },
  ];
  const total = partes.reduce((s, x) => s + (x.valor || 0), 0);
  return (
    <div className="mx-kpi-reparto">
      <ul aria-label="Pólizas del consolidado según quién la emitió">
        {partes.map((x, i) => {
          const pct = total > 0 ? Math.floor(((x.valor || 0) * 100) / total) : 0;
          return (
            <li key={x.label} className="mx-reparto-item" style={{ animationDelay: `${i * 80}ms` }}>
              <span className="mx-reparto-cab">
                <span>{x.label}</span>
                <AyudaInfo id={x.ayuda} />
              </span>
              <strong className="mx-num">
                <NumeroAnimado valor={x.valor || 0} retraso={i * 90} />
              </strong>
              <span className="mx-reparto-pct">{pct} % del consolidado</span>
              <span className="mx-reparto-barra" aria-hidden>
                <span style={{ width: `${pct}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
      <p>Las pólizas sin datos de quién las emitió solo cuentan en Consolidado.</p>
    </div>
  );
}

/**
 * Documentos: con el desglose de Nexus, los mismos motivos y cifras del resumen (cada póliza
 * incompleta en uno solo, así suman los incompletos); sin él, los contadores anteriores.
 */
function filasDocumentos(d: Indicadores): { label: string; valor: number; tono?: TonoGrafico }[] {
  const ia = { label: 'Validados por IA', valor: d.validadosIa, tono: 'verde' as const };
  // v12: pólizas con un documento sobrescrito (ya cuentan en «Con errores»): hay que pedirlo de nuevo.
  const sobrescritos = d.sobrescritos
    ? [{ label: 'Documento sobrescrito (pedirlo de nuevo)', valor: d.sobrescritos, tono: 'rojo' as const }]
    : [];
  // 24-nov: documentos validados cuyo archivo guardado hoy ya no es el analizado (solo aviso).
  const archivoCambiado = d.archivoCambiado
    ? [{ label: 'Archivo cambiado después de validar', valor: d.archivoCambiado, tono: 'ambar' as const }]
    : [];
  const desglose = d.desglose;
  if (desglose) {
    return [
      ...categoriasVisibles(desglose, d.validacion).map((c) => ({
        label: c.label,
        valor: desglose[c.key],
        tono: c.tono,
      })),
      ...sobrescritos,
      ...archivoCambiado,
      ia,
    ];
  }
  return [
    { label: 'Con errores', valor: d.conErrores, tono: 'rojo' },
    ...sobrescritos,
    ...archivoCambiado,
    { label: 'Datos cambiados', valor: d.datosModificados ?? 0, tono: 'violeta' },
    { label: 'Observados', valor: d.observados, tono: 'ambar' },
    ...filasValidacion(d),
    ia,
  ];
}

/** Filas de validación según el modo: «Por validar» solo en manual; en automática, la IA. */
function filasValidacion(d: Indicadores): { label: string; valor: number; tono: 'azul' | 'gris' }[] {
  const porValidar = { label: 'Por validar', valor: d.porValidar, tono: 'azul' as const };
  const analizando = { label: 'Analizando', valor: d.analizando, tono: 'azul' as const };
  if (d.validacion === 'manual') return [porValidar];
  if (d.validacion === 'automatica')
    return [analizando, { label: 'No se pudo leer', valor: d.noLeidos, tono: 'gris' }];
  return [porValidar, analizando];
}

/** Estado documental de las áreas, lado a lado, para comparar de un vistazo. */
function Comparativo({ res }: { res: Record<string, Resultado> | null }) {
  const areas = AREAS.filter((a) => a.area);
  return (
    <section className="mx-panel" aria-labelledby="mx-ind-comp">
      <div className="mx-panel-head">
        <h3 id="mx-ind-comp" className="mx-h2">
          Estado documental por área
        </h3>
      </div>
      <div className="mx-ind-comparativo">
        {areas.map((a) => {
          const r = res?.[a.key];
          return (
            <div key={a.key} className="min-w-0">
              <p className="mx-ind-area-tit">
                {a.titulo}
                {r?.ok && <span className="mx-num">{numero(r.data.total)} pólizas</span>}
              </p>
              {!r ? null : !r.ok ? (
                <p className="text-xs mx-muted">No se pudo cargar esta área.</p>
              ) : (
                <BarraApilada titulo={`Estado documental · ${a.titulo}`} segmentos={segDocumental(r.data)} tituloOculto />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

const segDocumental = (d: Indicadores) => [
  { label: 'Completos', valor: d.completos, tono: 'verde' as const },
  { label: 'Incompletos', valor: d.incompletos, tono: 'ambar' as const },
];

/**
 * Tarjeta de un área, plegable: en el móvil solo el consolidado arranca abierto para que la
 * pestaña no quede tan larga; el total se ve siempre en el encabezado.
 */
function TarjetaArea({
  titulo,
  Icon,
  resultado,
  abiertaInicial,
}: {
  titulo: string;
  Icon: Icono;
  resultado?: Resultado;
  abiertaInicial: boolean;
}) {
  const [abierta, setAbierta] = useState(abiertaInicial);
  return (
    <details
      className="mx-panel mx-ind-tarjeta"
      open={abierta}
      onToggle={(e) => setAbierta((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>
        <span className="grid place-items-center h-9 w-9 rounded-lg bg-[#F0F2F8] text-[#0F1A5A] shrink-0">
          <Icon size={17} aria-hidden />
        </span>
        <h3 className="mx-h2">{titulo}</h3>
        <AyudaInfo id="area.tarjeta" />
        {resultado?.ok && (
          <span className="mx-ind-total">
            <strong>{numero(resultado.data.total)}</strong>
            <span>pólizas emitidas</span>
          </span>
        )}
        <ChevronDown
          size={18}
          className={`mx-plegable-chev ${resultado?.ok ? '' : 'ml-auto'}`}
          aria-hidden
        />
      </summary>
      <div className="mx-ind-cuerpo">
        {!resultado ? null : !resultado.ok ? (
          <AvisoError error={resultado.error} />
        ) : (
          <Contenido d={resultado.data} />
        )}
      </div>
    </details>
  );
}

/**
 * Las cifras del área en cuatro gráficos sencillos, cada uno con su número visible.
 * El color sigue el mismo código de estados del monitor; pago y recordatorios van en tinta neutra.
 */
function Contenido({ d }: { d: Indicadores }) {
  return (
    <>
      <BarraApilada titulo="Estado documental" segmentos={segDocumental(d)} />
      <BarrasH
        titulo={
          d.desglose
            ? 'Incompletos por motivo y validados por IA'
            : 'Documentos: atención y validación'
        }
        filas={filasDocumentos(d)}
      />
      <BarraApilada
        titulo="Pago"
        segmentos={[
          { label: 'Pagadas', valor: d.pagadas, tono: 'tinta' },
          { label: 'Pendientes de pago', valor: d.pendientesPago, tono: 'gris' },
          ...(d.reciboAnulado ? [{ label: 'Recibo anulado', valor: d.reciboAnulado, tono: 'ambar' as const }] : []),
        ]}
      />
      <BarrasH
        titulo="Recordatorios"
        filas={[
          { label: 'Intentos de envío', valor: d.intentos },
          { label: 'Recuperados', valor: d.recuperados },
          { label: 'Sin correo', valor: d.sinCorreo },
          { label: 'No enviar', valor: d.noEnviar },
        ]}
      />
      <p className="text-xs mx-muted">
        <strong className="mx-num text-[#091133] text-sm">{numero(d.aseguradosUnicos)}</strong>{' '}
        asegurados únicos
      </p>
    </>
  );
}
