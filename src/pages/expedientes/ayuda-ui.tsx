import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, ChevronDown, CircleHelp } from 'lucide-react';
import { AYUDAS, DESCRIPCION_PESTANA, GLOSARIO } from './ayudas-texto';
import './expedientes-ayuda.css';

/*
 * Ayudas visibles del monitor (solo presentación, no tocan datos ni llamadas).
 * - AyudaInfo: botón «?» con popover (clic, teclado y toque; Esc y clic fuera cierran).
 * - DescripcionPestana: una línea bajo las pestañas.
 * - PanelComoLeer: glosario plegable, abierto la primera vez y recordado plegado.
 */

const ANCHO = 300;
const MARGEN = 8;

/**
 * «?» junto a una cifra o bloque. El popover se pinta aparte (portal dentro de .mx-app) con
 * posición fija, para que no lo recorten las tarjetas con overflow oculto. Si va dentro de un
 * <summary> (bloques plegables), el clic no pliega ni despliega el bloque.
 */
export function AyudaInfo({ id, oscuro = false }: { id: string; oscuro?: boolean }) {
  const ayuda = AYUDAS[id];
  const [abierto, setAbierto] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; flecha: number; arriba: boolean } | null>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const dialogoId = useId();

  const cerrar = useCallback((devolverFoco: boolean) => {
    setAbierto(false);
    if (devolverFoco) boton.current?.focus();
  }, []);

  const colocar = useCallback(() => {
    const b = boton.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const ancho = Math.min(ANCHO, window.innerWidth - MARGEN * 2);
    const centro = r.left + r.width / 2;
    const left = Math.max(MARGEN, Math.min(centro - ancho / 2, window.innerWidth - ancho - MARGEN));
    const alto = caja.current?.offsetHeight ?? 160;
    const arriba = r.bottom + 10 + alto > window.innerHeight && r.top - 10 - alto > 0;
    setPos({
      top: arriba ? r.top - 10 - alto : r.bottom + 10,
      left,
      flecha: Math.max(14, Math.min(centro - left, ancho - 14)),
      arriba,
    });
  }, []);

  useLayoutEffect(() => {
    if (abierto) colocar();
  }, [abierto, colocar]);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      const t = e.target as Node;
      if (caja.current?.contains(t) || boton.current?.contains(t)) return;
      cerrar(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        cerrar(true);
      }
    };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', tecla, true);
    window.addEventListener('resize', colocar);
    window.addEventListener('scroll', colocar, true);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', tecla, true);
      window.removeEventListener('resize', colocar);
      window.removeEventListener('scroll', colocar, true);
    };
  }, [abierto, cerrar, colocar]);

  if (!ayuda) return null;
  const destino = (boton.current?.closest('.mx-app') as HTMLElement | null) ?? document.body;

  return (
    <>
      <button
        ref={boton}
        type="button"
        className={`mx-ayuda-btn ${oscuro ? 'is-oscuro' : ''} ${abierto ? 'is-abierto' : ''}`}
        aria-label={`Ayuda: ${ayuda.titulo}`}
        aria-expanded={abierto}
        aria-controls={abierto ? dialogoId : undefined}
        aria-haspopup="dialog"
        onClick={(e) => {
          // Dentro de un <summary>: no plegar ni desplegar el bloque.
          e.preventDefault();
          e.stopPropagation();
          setAbierto((a) => !a);
        }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <CircleHelp size={14} aria-hidden />
      </button>
      {abierto &&
        createPortal(
          <div
            ref={caja}
            id={dialogoId}
            role="dialog"
            aria-label={ayuda.titulo}
            className={`mx-ayuda-pop ${pos?.arriba ? 'is-arriba' : ''}`}
            style={{
              top: pos?.top ?? 0,
              left: pos?.left ?? 0,
              width: Math.min(ANCHO, window.innerWidth - MARGEN * 2),
              visibility: pos ? 'visible' : 'hidden',
              ['--flecha' as string]: `${pos?.flecha ?? 20}px`,
            }}
          >
            <p className="mx-ayuda-pop-tit">{ayuda.titulo}</p>
            <p>{ayuda.texto}</p>
            {ayuda.accion && (
              <p className="mx-ayuda-pop-accion">
                <strong>Qué hacer: </strong>
                {ayuda.accion}
              </p>
            )}
            <button type="button" className="mx-ayuda-pop-cerrar" onClick={() => cerrar(true)}>
              Entendido
            </button>
          </div>,
          destino,
        )}
    </>
  );
}

/** Una línea bajo las pestañas: qué se ve en la pestaña activa y para qué sirve. */
export function DescripcionPestana({ tab }: { tab: string }) {
  const texto = DESCRIPCION_PESTANA[tab];
  if (!texto) return null;
  return (
    <p className="mx-tab-desc" key={tab} id="mx-tab-desc">
      {texto}
    </p>
  );
}

const CLAVE_PLEGADO = 'mx-ayuda-glosario-plegado';

function leerPlegado(): boolean {
  try {
    // Plegado por defecto: solo se abre si el usuario lo dejó abierto.
    return window.localStorage.getItem(CLAVE_PLEGADO) !== '0';
  } catch {
    return true;
  }
}

/** «¿Cómo leer este monitor?»: glosario de estados y pasos. Plegado por defecto. */
export function PanelComoLeer() {
  const [abierto, setAbierto] = useState(() => !leerPlegado());
  const cuerpoId = useId();
  const alternar = () => {
    const nuevo = !abierto;
    setAbierto(nuevo);
    try {
      window.localStorage.setItem(CLAVE_PLEGADO, nuevo ? '0' : '1');
    } catch {
      /* sin almacenamiento: se queda en la sesión */
    }
  };
  return (
    <section className={`mx-comoleer ${abierto ? 'is-abierto' : ''}`} aria-label="Cómo leer este monitor">
      <button type="button" className="mx-comoleer-cab" aria-expanded={abierto} aria-controls={cuerpoId} onClick={alternar}>
        <BookOpen size={16} aria-hidden />
        <span>¿Cómo leer este monitor?</span>
        <small>{abierto ? 'Ocultar' : 'Ver glosario de estados'}</small>
        <ChevronDown size={16} aria-hidden className="mx-comoleer-chev" />
      </button>
      {abierto && (
        <div id={cuerpoId} className="mx-comoleer-cuerpo">
          <p className="mx-comoleer-intro">
            Cada póliza tiene un expediente con los documentos que se piden al emitirla. El resumen de arriba cuenta
            pólizas: <strong>Total = Completos + Incompletos</strong>. El pago se lee aparte.
          </p>
          <div className="mx-comoleer-grupos">
            {GLOSARIO.map((g) => (
              <div key={g.titulo} className="mx-comoleer-grupo">
                <h3>{g.titulo}</h3>
                <dl>
                  {g.items.map((i) => (
                    <div key={i.termino}>
                      <dt>
                        <span className={`mx-gl-chip is-${i.tono}`}>{i.termino}</span>
                      </dt>
                      <dd>{i.desc}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
          <p className="mx-comoleer-pie">
            Los motivos de «Incompletos» (con errores, datos cambiados, por validar…) se explican con el «?» de cada cifra.
          </p>
        </div>
      )}
    </section>
  );
}
