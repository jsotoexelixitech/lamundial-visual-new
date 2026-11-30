import React, { useEffect, useRef, useState } from 'react';
import './expedientes-kpi.css';

/*
 * Piezas de animación de los KPI del monitor. Adaptadas del Perfil Comercial (perfil-comercial-ui,
 * rama feat/kpi-animaciones, src/components/kpi/): copiadas, sin dependencia cruzada.
 * - Los números cuentan desde el valor anterior (0 la primera vez): al refrescar no «reinician».
 * - Barras y gráficos crecen desde 0 con transición CSS.
 * - Cargando: barra de progreso que se frena cerca del 95 % y nunca vuelve a 0, con onda continua.
 * - Todo se apaga con «reducir movimiento» (prefers-reduced-motion).
 */

export const prefiereSinMovimiento = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Cuenta desde el valor anterior (0 la primera vez) hasta `objetivo` con easing suave. */
export function useConteo(objetivo: number, duracion = 1000, retraso = 0): number {
  const destino = Number.isFinite(objetivo) ? objetivo : 0;
  const [valor, setValor] = useState(prefiereSinMovimiento() ? destino : 0);
  const actual = useRef(prefiereSinMovimiento() ? destino : 0);

  useEffect(() => {
    const fijar = (v: number) => {
      actual.current = v;
      setValor(v);
    };
    if (prefiereSinMovimiento()) {
      fijar(destino);
      return;
    }
    let raf = 0;
    let inicio: number | null = null;
    const desde = actual.current;
    const paso = (ts: number) => {
      if (inicio === null) inicio = ts;
      const p = Math.min(1, (ts - inicio) / duracion);
      const e = 1 - Math.pow(1 - p, 3); // easeOutCubic
      fijar(p >= 1 ? destino : desde + (destino - desde) * e);
      if (p < 1) raf = requestAnimationFrame(paso);
    };
    const t = window.setTimeout(() => {
      raf = requestAnimationFrame(paso);
    }, retraso);
    return () => {
      window.clearTimeout(t);
      cancelAnimationFrame(raf);
    };
  }, [destino, duracion, retraso]);

  return valor;
}

/** true un frame después de montar: deja que anchos y alturas crezcan desde 0 con transition. */
export function useMontado(retraso = 0): boolean {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    if (prefiereSinMovimiento()) {
      setListo(true);
      return;
    }
    let raf = 0;
    const t = window.setTimeout(() => {
      raf = requestAnimationFrame(() => setListo(true));
    }, retraso);
    return () => {
      window.clearTimeout(t);
      cancelAnimationFrame(raf);
    };
  }, [retraso]);
  return listo;
}

const numeroEs = (v: number) => Math.round(v).toLocaleString('es-VE');

/** Número que sube hasta su valor; el valor final queda escrito para lectores de pantalla. */
export function NumeroAnimado({
  valor,
  formato = numeroEs,
  duracion = 1000,
  retraso = 0,
  className,
}: {
  valor: number;
  formato?: (v: number) => string;
  duracion?: number;
  retraso?: number;
  className?: string;
}) {
  const v = useConteo(valor, duracion, retraso);
  const mostrado = Number.isInteger(valor) ? Math.round(v) : v;
  return (
    <span className={`mx-num ${className ?? ''}`}>
      <span aria-hidden>{formato(mostrado)}</span>
      <span className="sr-only">{formato(valor)}</span>
    </span>
  );
}

export type TonoBarra = 'verde' | 'azul' | 'violeta' | 'rojo' | 'ambar' | 'gris';

/** Barra de progreso que crece desde 0 al montar y se reacomoda con suavidad al cambiar. */
export function BarraAnimada({
  porcentaje,
  tono = 'azul',
  retraso = 0,
  etiqueta,
  className = '',
}: {
  porcentaje: number;
  tono?: TonoBarra;
  retraso?: number;
  /** Texto para lectores de pantalla (la barra es decorativa si no lo lleva). */
  etiqueta?: string;
  className?: string;
}) {
  const listo = useMontado(retraso);
  const ancho = Math.max(0, Math.min(100, Number.isFinite(porcentaje) ? porcentaje : 0));
  return (
    <div
      className={`mx-kbarra ${className}`}
      {...(etiqueta
        ? { role: 'progressbar', 'aria-label': etiqueta, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.floor(ancho) }
        : { 'aria-hidden': true })}
    >
      <div className={`mx-kbarra-relleno is-${tono}`} style={{ width: listo ? `${ancho}%` : '0%' }} />
    </div>
  );
}

/** Segundos desde que empezó la carga (la barra avanza sin reiniciarse). */
function useSegundos(): number {
  const [s, setS] = useState(0);
  useEffect(() => {
    const inicio = Date.now();
    const t = window.setInterval(() => setS((Date.now() - inicio) / 1000), 250);
    return () => window.clearInterval(t);
  }, []);
  return s;
}

/**
 * Estado de carga con progreso: avanza rápido al inicio y se frena cerca del 95 %
 * (95·(1−e^(−t/12))); nunca vuelve a 0 mientras espera a Nexus. La onda es continua.
 */
export function CargandoMonitor({
  texto,
  oscuro = false,
  className = '',
}: {
  texto: string;
  /** Sobre la cabecera oscura del monitor. */
  oscuro?: boolean;
  className?: string;
}) {
  const seg = useSegundos();
  const avance = 95 * (1 - Math.exp(-seg / 12));
  return (
    <div className={`mx-cargando ${oscuro ? 'is-oscuro' : ''} ${className}`} role="status" aria-live="polite" aria-busy="true">
      <p className="mx-cargando-texto">
        <span className="mx-cargando-orbita" aria-hidden />
        {texto.replace(/\.+$/, '')}
        <span className="mx-cargando-puntos" aria-hidden>
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </span>
      </p>
      <div className="mx-cargando-fila">
        <div
          className="mx-cargando-pista"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(avance)}
          aria-label={texto}
        >
          <div style={{ width: `${Math.max(4, avance)}%` }} />
        </div>
        <span className="mx-cargando-seg mx-num">{Math.floor(seg)} s</span>
      </div>
    </div>
  );
}
