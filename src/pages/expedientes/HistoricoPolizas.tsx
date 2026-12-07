import { AyudaInfo } from './ayuda-ui';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, ExternalLink, Info, Loader2, Search, X } from 'lucide-react';
import {
  descargarHistoricoExcel,
  isExpedientesError,
  obtenerHistoricoPolizas,
  ExpedientesError,
} from '@/lib/expedientes-api';
import { AvisoError, Vacio } from './expedientes-ui';
import { numero } from './expedientes-format';
import { BarraAnimada, CargandoMonitor, NumeroAnimado, useMontado } from './kpi-anim';
import {
  etiquetaEmisor,
  fechaIngresoTexto,
  filtrosActivos,
  mesTexto,
  pctTexto,
  RESULTADOS,
  type CifrasListado,
  type FiltrosHistorico,
  type ItemHistorico,
  type ListadoHistorico,
} from './historico-listado';

const TAMANOS = [25, 50, 100];
const FILTROS_INICIALES: FiltrosHistorico = { orden: 'desc', page: 1, pageSize: 25 };

const chipResultado: Record<string, string> = {
  paso_ocr: 'mx-chip--doc-ok',
  no_paso_ocr: 'mx-chip--neutral',
  pendiente: 'mx-chip--neutral',
  error: 'mx-chip--alerta',
};

function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Opciones de los filtros: se acumulan para que no desaparezcan al filtrar. */
interface Opciones {
  meses: Set<string>;
  origenes: Map<string, string>;
  ramos: Set<number>;
  canales: Map<string, string>;
}

const nuevasOpciones = (): Opciones => ({
  meses: new Set(),
  origenes: new Map(),
  ramos: new Set(),
  canales: new Map(),
});

function acumularOpciones(o: Opciones, d: ListadoHistorico): Opciones {
  const r = d.resumen;
  const sig: Opciones = {
    meses: new Set(o.meses),
    origenes: new Map(o.origenes),
    ramos: new Set(o.ramos),
    canales: new Map(o.canales),
  };
  r.porMes.forEach((m) => m.mes && sig.meses.add(m.mes));
  r.porOrigen.forEach((x) => x.origen && sig.origenes.set(x.origen, x.etiqueta));
  r.porRamo.forEach((x) => x.ramo != null && sig.ramos.add(x.ramo));
  r.porEmisor.forEach((e) => e.canal && sig.canales.set(e.canal, e.canalNombre ?? `Canal ${e.canal}`));
  return sig;
}

/** Pestaña «Histórico 2026»: todas las pólizas de Sis2000 del año, según si pasaron por el OCR. */
export function HistoricoPolizas({
  onAbrir,
  activa = true,
  onLista,
}: {
  onAbrir: (expedienteId: number) => void;
  /** Pestaña visible: solo esa informa su lista al detalle (anterior / siguiente). */
  activa?: boolean;
  onLista?: (ids: string[]) => void;
}) {
  const idp = useId();
  const [filtros, setFiltros] = useState<FiltrosHistorico>(FILTROS_INICIALES);
  const [busqueda, setBusqueda] = useState('');
  const [datos, setDatos] = useState<ListadoHistorico | null>(null);
  const [error, setError] = useState<ExpedientesError | null>(null);
  const [cargando, setCargando] = useState(true);
  const [reintento, setReintento] = useState(0);
  const [opciones, setOpciones] = useState<Opciones>(nuevasOpciones);
  const [exportando, setExportando] = useState(false);
  const [errorExcel, setErrorExcel] = useState<string | null>(null);
  const peticion = useRef(0);

  // Solo los renglones con expediente se pueden abrir: esos son los del anterior / siguiente.
  useEffect(() => {
    if (!activa || !datos) return;
    onLista?.(datos.items.filter((it) => it.expedienteId != null).map((it) => String(it.expedienteId)));
  }, [activa, datos, onLista]);

  useEffect(() => {
    const n = ++peticion.current;
    setCargando(true);
    obtenerHistoricoPolizas(filtros)
      .then((d) => {
        if (n !== peticion.current) return;
        setDatos(d);
        setError(null);
        setOpciones((o) => acumularOpciones(o, d));
      })
      .catch((err: unknown) => {
        if (n !== peticion.current) return;
        setError(
          isExpedientesError(err)
            ? err
            : new ExpedientesError('servidor', 'No se pudo cargar el histórico de pólizas.'),
        );
      })
      .finally(() => {
        if (n === peticion.current) setCargando(false);
      });
  }, [filtros, reintento]);

  const cambiar = useCallback((cambio: Partial<FiltrosHistorico>) => {
    setFiltros((f) => ({ ...f, ...cambio, page: 'page' in cambio ? cambio.page : 1 }));
  }, []);

  const limpiar = () => {
    setBusqueda('');
    setFiltros((f) => ({ ...FILTROS_INICIALES, orden: f.orden, pageSize: f.pageSize }));
  };

  const exportar = async () => {
    setExportando(true);
    setErrorExcel(null);
    try {
      const { blob, nombre } = await descargarHistoricoExcel(filtros);
      descargar(blob, nombre);
    } catch (err) {
      setErrorExcel(isExpedientesError(err) ? err.message : 'No se pudo descargar el Excel.');
    } finally {
      setExportando(false);
    }
  };

  const activos = filtrosActivos(filtros);
  const meses = useMemo(() => [...opciones.meses].sort(), [opciones.meses]);
  const ramos = useMemo(() => [...opciones.ramos].sort((a, b) => a - b), [opciones.ramos]);
  const canales = useMemo(
    () => [...opciones.canales.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es')),
    [opciones.canales],
  );

  const t = datos?.resumen.totales;
  const paginas = datos ? Math.max(1, Math.ceil(datos.total / datos.pageSize)) : 1;
  const desdeN = datos && datos.total ? (datos.page - 1) * datos.pageSize + 1 : 0;
  const hastaN = datos ? Math.min(datos.total, datos.page * datos.pageSize) : 0;

  return (
    <div className="mx-hist" aria-busy={cargando}>
      <div className="mx-aviso mx-aviso--info" role="note">
        <Info size={18} aria-hidden className="shrink-0 mt-0.5" />
        <p>
          <strong>Histórico 2026</strong> cuenta <strong>todas las pólizas del año</strong> emitidas por canales
          digitales en Sis2000, hayan generado un expediente o no. «Pasaron por el OCR» en la pestaña Indicadores
          cuenta solo los <strong>expedientes</strong> del Marketplace que ya están en el monitor; por eso las cifras
          son distintas.
        </p>
      </div>

      <section className="mx-panel mx-hist-filtros" aria-label="Filtros del histórico">
        <form
          className="mx-hist-form"
          onSubmit={(e) => {
            e.preventDefault();
            cambiar({ q: busqueda.trim() });
          }}
        >
          <label className="mx-field mx-hist-buscar" htmlFor={`${idp}-q`}>
            <span>Buscar póliza</span>
            <span className="mx-hist-buscar-caja">
              <Search size={15} aria-hidden />
              <input
                id={`${idp}-q`}
                className="mx-input"
                type="search"
                inputMode="search"
                placeholder="Número de póliza"
                maxLength={30}
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </span>
          </label>
          <label className="mx-field" htmlFor={`${idp}-mes`}>
            <span>Mes</span>
            <select id={`${idp}-mes`} className="mx-input" value={filtros.mes ?? ''} onChange={(e) => cambiar({ mes: e.target.value })}>
              <option value="">Todos</option>
              {meses.map((m) => (
                <option key={m} value={m}>
                  {mesTexto(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="mx-field" htmlFor={`${idp}-res`}>
            <span>Resultado del OCR</span>
            <select
              id={`${idp}-res`}
              className="mx-input"
              value={filtros.resultado ?? ''}
              onChange={(e) => cambiar({ resultado: e.target.value })}
            >
              <option value="">Todos</option>
              {RESULTADOS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <label className="mx-field" htmlFor={`${idp}-ori`}>
            <span>Origen</span>
            <select
              id={`${idp}-ori`}
              className="mx-input"
              value={filtros.origen ?? ''}
              onChange={(e) => cambiar({ origen: e.target.value })}
            >
              <option value="">Todos</option>
              {[...opciones.origenes.entries()].map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="mx-field" htmlFor={`${idp}-ramo`}>
            <span>Ramo</span>
            <select id={`${idp}-ramo`} className="mx-input" value={filtros.ramo ?? ''} onChange={(e) => cambiar({ ramo: e.target.value })}>
              <option value="">Todos</option>
              {ramos.map((r) => (
                <option key={r} value={String(r)}>
                  Ramo {r}
                </option>
              ))}
            </select>
          </label>
          <label className="mx-field" htmlFor={`${idp}-canal`}>
            <span>Canal</span>
            <select
              id={`${idp}-canal`}
              className="mx-input"
              value={filtros.canal ?? ''}
              onChange={(e) => cambiar({ canal: e.target.value })}
            >
              <option value="">Todos</option>
              {canales.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <div className="mx-hist-acciones">
            <button type="submit" className="mx-btn mx-btn--primary">
              <Search size={15} aria-hidden /> Buscar
            </button>
            {(activos > 0 || busqueda) && (
              <button type="button" className="mx-btn mx-btn--ghost" onClick={limpiar}>
                <X size={15} aria-hidden /> Quitar filtros{activos ? ` (${activos})` : ''}
              </button>
            )}
            <button type="button" className="mx-btn mx-btn--ok mx-hist-excel" onClick={exportar} disabled={exportando || !datos}>
              {exportando ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Download size={15} aria-hidden />}
              {exportando ? 'Preparando Excel…' : 'Exportar Excel'}
            </button>
          </div>
        </form>
        {(filtros.productor || filtros.canal) && (
          <p className="mx-hist-nota">
            Filtrando por {filtros.canal ? `canal ${opciones.canales.get(filtros.canal) ?? filtros.canal}` : ''}
            {filtros.canal && filtros.productor ? ' y ' : ''}
            {filtros.productor ? `productor ${filtros.productor}` : ''}.{' '}
            <button type="button" className="mx-link" onClick={() => cambiar({ canal: '', productor: '' })}>
              Quitar
            </button>
          </p>
        )}
        {errorExcel && (
          <p className="mx-hist-nota is-error" role="alert">
            {errorExcel}
          </p>
        )}
      </section>

      {error && !datos ? (
        <AvisoError error={error} onReintentar={() => setReintento((n) => n + 1)} />
      ) : !datos ? (
        <CargandoMonitor texto="Cargando el histórico de pólizas" />
      ) : (
        <div className={`mx-hist-datos ${cargando ? 'is-recargando' : ''}`}>
          {error && <AvisoError error={error} onReintentar={() => setReintento((n) => n + 1)} />}
          {cargando && <CargandoMonitor texto="Actualizando el histórico" className="mx-cargando--fino" />}

          <TarjetasTotales t={datos.resumen.totales} />

          {t && t.total === 0 ? (
            <div className="mx-panel">
              <Vacio
                titulo="Sin pólizas para estos filtros"
                texto="Prueba con otro mes, origen o resultado, o quita los filtros."
                pistas={['El histórico muestra solo pólizas del año cargadas desde Sis2000.']}
                accion={activos > 0 || busqueda ? { texto: 'Quitar los filtros', onClick: limpiar } : undefined}
              />
            </div>
          ) : (
            <>
              <section className="mx-panel mx-hist-bloque" aria-label="Pólizas por mes">
                <h3 className="mx-h2">Por mes</h3>
                <GraficaMeses filas={datos.resumen.porMes} />
              </section>

              <div className="mx-hist-dos">
                <section className="mx-panel mx-hist-bloque" aria-label="Pólizas por origen">
                  <h3 className="mx-h2">Por origen</h3>
                  <DesgloseFilas
                    filas={datos.resumen.porOrigen.map((o) => ({
                      clave: o.origen,
                      nombre: o.etiqueta,
                      c: o,
                      accion: () => cambiar({ origen: o.origen }),
                    }))}
                  />
                </section>
                <section className="mx-panel mx-hist-bloque" aria-label="Pólizas por ramo">
                  <h3 className="mx-h2">Por ramo</h3>
                  <DesgloseFilas
                    filas={datos.resumen.porRamo.map((r) => ({
                      clave: String(r.ramo ?? 'sin'),
                      nombre: r.ramo != null ? `Ramo ${r.ramo}` : 'Sin ramo',
                      c: r,
                      accion: r.ramo != null ? () => cambiar({ ramo: String(r.ramo) }) : undefined,
                    }))}
                  />
                </section>
              </div>

              <section className="mx-panel mx-hist-bloque" aria-label="Pólizas por emisor">
                <h3 className="mx-h2">Por emisor (canal / productor)</h3>
                <p className="mx-hist-nota">Quien emitió la póliza en Sis2000. Toca una fila para filtrar por ese emisor.</p>
                <div className="mx-ranking-scroll">
                  <table className="mx-ranking-tabla">
                    <thead>
                      <tr>
                        <th scope="col">Emisor</th>
                        <th scope="col">Pólizas</th>
                        <th scope="col">Pasó OCR</th>
                        <th scope="col">No pasó</th>
                        <th scope="col">% pasó</th>
                      </tr>
                    </thead>
                    <tbody>
                      {datos.resumen.porEmisor.slice(0, 15).map((e) => (
                        <tr key={`${e.canal ?? ''}|${e.productor ?? ''}`}>
                          <th scope="row">
                            <button
                              type="button"
                              className="mx-link"
                              onClick={() => cambiar({ canal: e.canal ?? '', productor: e.productor ?? '' })}
                            >
                              {etiquetaEmisor(e)}
                            </button>
                          </th>
                          <td className="mx-num">{numero(e.total)}</td>
                          <td className="mx-num">{numero(e.pasoOcr)}</td>
                          <td className="mx-num">{numero(e.noPasoOcr)}</td>
                          <td className="mx-num">{pctTexto(e.pctPasoOcr)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {datos.resumen.porEmisor.length > 15 && (
                  <p className="mx-hist-nota">
                    Se muestran los 15 emisores con más pólizas; el Excel trae los {datos.resumen.porEmisor.length}{' '}
                    principales.
                  </p>
                )}
              </section>

              <section className="mx-panel mx-hist-bloque" aria-label="Detalle de pólizas">
                <div className="mx-hist-detalle-cab">
                  <h3 className="mx-h2">Detalle</h3>
                  <label className="mx-field mx-hist-orden" htmlFor={`${idp}-orden`}>
                    <span>Orden por fecha</span>
                    <select
                      id={`${idp}-orden`}
                      className="mx-input mx-input--sm"
                      value={filtros.orden ?? 'desc'}
                      onChange={(e) => cambiar({ orden: e.target.value as 'asc' | 'desc' })}
                    >
                      <option value="desc">Más recientes primero</option>
                      <option value="asc">Más antiguas primero</option>
                    </select>
                  </label>
                </div>
                <TablaDetalle items={datos.items} onAbrir={onAbrir} />
                <ListaDetalle items={datos.items} onAbrir={onAbrir} />
                <div className="mx-paginacion">
                  <span className="mx-num">
                    {numero(desdeN)}–{numero(hastaN)} de {numero(datos.total)}
                  </span>
                  <div className="mx-paginacion-ctrl">
                    <label className="flex items-center gap-1.5" htmlFor={`${idp}-size`}>
                      <span className="text-xs">Por página</span>
                      <select
                        id={`${idp}-size`}
                        className="mx-input mx-input--sm"
                        value={filtros.pageSize ?? 25}
                        onChange={(e) => cambiar({ pageSize: Number(e.target.value) })}
                      >
                        {TAMANOS.map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="mx-btn mx-btn--ghost mx-btn--sm"
                        disabled={datos.page <= 1 || cargando}
                        onClick={() => cambiar({ page: datos.page - 1 })}
                        aria-label="Página anterior"
                      >
                        <ChevronLeft size={16} aria-hidden />
                      </button>
                      <span className="mx-num text-xs whitespace-nowrap">
                        Página {datos.page} de {paginas}
                      </span>
                      <button
                        type="button"
                        className="mx-btn mx-btn--ghost mx-btn--sm"
                        disabled={datos.page >= paginas || cargando}
                        onClick={() => cambiar({ page: datos.page + 1 })}
                        aria-label="Página siguiente"
                      >
                        <ChevronRight size={16} aria-hidden />
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Tarjetas de totales ────────────────────────────────────────────────────

function TarjetasTotales({ t }: { t: CifrasListado }) {
  const base = t.pasoOcr + t.noPasoOcr;
  const pct = base > 0 ? Math.floor((t.pasoOcr / base) * 100) : 0;
  const porClasificar = t.pendientes + t.errores;
  return (
    <div className="mx-hist-tarjetas" role="list" aria-label="Totales del histórico">
      <article className="mx-hist-card" role="listitem" style={{ ['--i' as string]: 0 }}>
        <h3>Pólizas del año <AyudaInfo id="hist.total" /></h3>
        <p className="mx-hist-valor">
          <NumeroAnimado valor={t.total} />
        </p>
        <p className="mx-hist-sub">Emitidas en Sis2000 por canales digitales.</p>
      </article>
      <article className="mx-hist-card is-verde" role="listitem" style={{ ['--i' as string]: 1 }}>
        <h3>Pasaron por el OCR <AyudaInfo id="hist.paso" /></h3>
        <p className="mx-hist-valor">
          <NumeroAnimado valor={t.pasoOcr} />
        </p>
        <p className="mx-hist-sub">Con documentos en el OCR.</p>
      </article>
      <article className="mx-hist-card is-azul" role="listitem" style={{ ['--i' as string]: 2 }}>
        <h3>No pasaron <AyudaInfo id="hist.nopaso" /></h3>
        <p className="mx-hist-valor">
          <NumeroAnimado valor={t.noPasoOcr} />
        </p>
        <p className="mx-hist-sub">
          Sin documentos en el OCR
          {porClasificar > 0 ? ` · ${numero(porClasificar)} por clasificar` : ''}.
        </p>
      </article>
      <article className="mx-hist-card is-violeta" role="listitem" style={{ ['--i' as string]: 3 }}>
        <h3>% que pasó por el OCR <AyudaInfo id="hist.pct" /></h3>
        <p className="mx-hist-valor">
          {t.pctPasoOcr == null ? (
            '—'
          ) : (
            <>
              <NumeroAnimado valor={pct} />
              <small> %</small>
            </>
          )}
        </p>
        <BarraAnimada porcentaje={pct} tono="violeta" etiqueta="Porcentaje de pólizas que pasó por el OCR" />
      </article>
    </div>
  );
}

// ─── Gráfica por mes (barras apiladas pasó / no pasó) ───────────────────────

function GraficaMeses({ filas }: { filas: (CifrasListado & { mes: string })[] }) {
  const listo = useMontado(80);
  const max = Math.max(1, ...filas.map((f) => f.total));
  return (
    <figure className="mx-hist-graf">
      <div
        className="mx-hist-meses"
        role="img"
        aria-label={`Pólizas por mes: ${filas
          .map((f) => `${mesTexto(f.mes)} ${f.pasoOcr} pasaron y ${f.noPasoOcr} no pasaron`)
          .join('; ')}`}
      >
        {filas.map((f, i) => {
          const otros = f.pendientes + f.errores;
          const alto = listo ? `${(f.total / max) * 100}%` : '0%';
          return (
            <div
              key={f.mes}
              className="mx-hist-mes"
              title={`${mesTexto(f.mes)}: ${numero(f.total)} pólizas · ${numero(f.pasoOcr)} pasaron · ${numero(f.noPasoOcr)} no pasaron · ${pctTexto(f.pctPasoOcr)}`}
            >
              <span className="mx-hist-mes-total mx-num">{numero(f.total)}</span>
              <div className="mx-hist-mes-pista">
                <div className="mx-hist-mes-col" style={{ height: alto, transitionDelay: `${i * 50}ms` }}>
                  <span className="is-no" style={{ flexGrow: f.noPasoOcr }} />
                  {otros > 0 && <span className="is-otro" style={{ flexGrow: otros }} />}
                  <span className="is-si" style={{ flexGrow: f.pasoOcr }} />
                </div>
              </div>
              <span className="mx-hist-mes-pct mx-num">{pctTexto(f.pctPasoOcr)}</span>
              <span className="mx-hist-mes-nombre">{mesTexto(f.mes).split(' ')[0]}</span>
            </div>
          );
        })}
      </div>
      <figcaption>
        <ul className="mx-graf-leyenda mx-hist-leyenda">
          <li>
            <span className="mx-graf-muestra is-verde" aria-hidden />
            Pasó por el OCR
          </li>
          <li>
            <span className="mx-graf-muestra is-tinta" aria-hidden />
            No pasó por el OCR
          </li>
          <li>
            <span className="mx-graf-muestra is-gris" aria-hidden />
            Por clasificar
          </li>
        </ul>
        <span className="mx-hist-nota">El porcentaje de cada mes es sobre las pólizas ya clasificadas.</span>
      </figcaption>
    </figure>
  );
}

// ─── Desglose por origen / ramo ─────────────────────────────────────────────

function DesgloseFilas({
  filas,
}: {
  filas: { clave: string; nombre: string; c: CifrasListado; accion?: () => void }[];
}) {
  const listo = useMontado(80);
  const max = Math.max(1, ...filas.map((f) => f.c.total));
  return (
    <ul className="mx-hist-desglose">
      {filas.map(({ clave, nombre, c, accion }, i) => {
        const w = (n: number) => (listo ? `${(n / max) * 100}%` : '0%');
        return (
          <li key={clave}>
            <div className="mx-hist-desglose-cab">
              {accion ? (
                <button type="button" className="mx-link" onClick={accion}>
                  {nombre}
                </button>
              ) : (
                <span>{nombre}</span>
              )}
              <span className="mx-num">
                {numero(c.total)} · {pctTexto(c.pctPasoOcr)}
              </span>
            </div>
            <div
              className="mx-hist-desglose-barra"
              role="img"
              aria-label={`${nombre}: ${c.pasoOcr} pasaron, ${c.noPasoOcr} no pasaron, ${c.pendientes + c.errores} por clasificar`}
            >
              <span className="is-si" style={{ width: w(c.pasoOcr), transitionDelay: `${i * 60}ms` }} />
              <span className="is-no" style={{ width: w(c.noPasoOcr), transitionDelay: `${i * 60}ms` }} />
              <span className="is-otro" style={{ width: w(c.pendientes + c.errores), transitionDelay: `${i * 60}ms` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ─── Detalle: tabla (escritorio) y lista (teléfono) ─────────────────────────

function EnlaceExpediente({ it, onAbrir }: { it: ItemHistorico; onAbrir: (id: number) => void }) {
  if (it.expedienteId == null) return <span className="mx-muted">—</span>;
  return (
    <button type="button" className="mx-link mx-hist-enlace" onClick={() => onAbrir(it.expedienteId as number)}>
      Ver expediente <ExternalLink size={12} aria-hidden />
    </button>
  );
}

function ChipResultado({ it }: { it: ItemHistorico }) {
  return <span className={`mx-chip ${chipResultado[it.resultado] ?? 'mx-chip--neutral'}`}>{it.resultadoEtiqueta}</span>;
}

const emisorDe = (it: ItemHistorico) =>
  it.canal ? (it.canal.nombre ?? `Canal ${it.canal.codigo}`) : it.productor ? `Productor ${it.productor}` : '—';

function TablaDetalle({ items, onAbrir }: { items: ItemHistorico[]; onAbrir: (id: number) => void }) {
  return (
    <div className="mx-ranking-scroll mx-hist-tabla">
      <table className="mx-ranking-tabla">
        <thead>
          <tr>
            <th scope="col">Póliza</th>
            <th scope="col">Ingreso</th>
            <th scope="col">Ramo</th>
            <th scope="col">Origen</th>
            <th scope="col">Emisor</th>
            <th scope="col">OCR</th>
            <th scope="col">Expediente</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id}>
              <th scope="row" className="mx-num">
                {it.poliza}
              </th>
              <td className="mx-num">{fechaIngresoTexto(it.fechaIngreso)}</td>
              <td className="mx-num">{it.ramo ?? '—'}</td>
              <td>{it.origenEtiqueta}</td>
              <td>{emisorDe(it)}</td>
              <td>
                <ChipResultado it={it} />
              </td>
              <td>
                <EnlaceExpediente it={it} onAbrir={onAbrir} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ListaDetalle({ items, onAbrir }: { items: ItemHistorico[]; onAbrir: (id: number) => void }) {
  return (
    <ul className="mx-hist-lista">
      {items.map((it) => (
        <li key={it.id} className="mx-hist-item">
          <div className="mx-hist-item-cab">
            <strong className="mx-num">{it.poliza}</strong>
            <ChipResultado it={it} />
          </div>
          <p className="mx-hist-item-fila">
            {fechaIngresoTexto(it.fechaIngreso)} · Ramo {it.ramo ?? '—'}
          </p>
          <p className="mx-hist-item-fila">
            {it.origenEtiqueta} · {emisorDe(it)}
          </p>
          {it.expedienteId != null && <EnlaceExpediente it={it} onAbrir={onAbrir} />}
        </li>
      ))}
    </ul>
  );
}
