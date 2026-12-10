import React, { useEffect, useState } from 'react';
import { FileSearch, Loader2 } from 'lucide-react';
import {
  abrirSesionPoliza,
  accesoPolizaDisponible,
  isExpedientesError,
  TIPOS_DOCUMENTO_ACCESO,
  type SesionPoliza,
  type TipoDocumentoAcceso,
} from '@/lib/expedientes-api';
import { TEXTO_ACCESO_DEMASIADOS, TEXTO_ACCESO_NO_COINCIDE } from '@/lib/expediente-sesion';

/** Siempre un texto local (en usted): nunca el `message` que envía el servidor. */
function mensajeDe(err: unknown): string {
  if (isExpedientesError(err)) {
    if (err.kind === 'red') return 'No hay conexión. Revise su conexión a internet e intente de nuevo.';
    if (err.kind === 'apagado') return 'Por ahora no podemos atenderle por aquí. Intente de nuevo más tarde.';
    if (err.status === 429) return TEXTO_ACCESO_DEMASIADOS;
    if (err.kind === 'validacion') return TEXTO_ACCESO_NO_COINCIDE;
  }
  return 'No pudimos completar la solicitud. Intente de nuevo en unos minutos.';
}

/**
 * Ingreso sin código al correo: documento de identidad + número de póliza o placa del vehículo.
 * Al coincidir, el servidor crea una sesión corta (vence por inactividad) y `onAcceso` la recibe.
 * `aviso`: texto previo (p. ej. «Su sesión terminó…») que se muestra sobre el formulario.
 */
export function AccesoPoliza({
  onAcceso,
  aviso,
}: {
  onAcceso: (sesion: SesionPoliza) => void;
  aviso?: string | null;
}) {
  const [tipoDoc, setTipoDoc] = useState<TipoDocumentoAcceso>('V');
  const [documento, setDocumento] = useState('');
  const [poliza, setPoliza] = useState('');
  const [placa, setPlaca] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const docLimpio = documento.replace(/\D/g, '');
  const docValido = /^\d{5,12}$/.test(docLimpio);

  const entrar = async () => {
    if (!docValido) {
      setError('Indique su número de documento, solo números (entre 5 y 12 dígitos).');
      return;
    }
    if (!poliza.trim() && !placa.trim()) {
      setError('Indique el número de póliza o la placa del vehículo.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      // Se usa póliza o placa, nunca las dos.
      const polizaOk = poliza.trim();
      onAcceso(
        await abrirSesionPoliza({
          tipoDoc,
          numeroDoc: docLimpio,
          ...(polizaOk ? { poliza: polizaOk } : { placa: placa.trim() }),
        }),
      );
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form
      className="mxp-acceso mxp-entra"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void entrar();
      }}
    >
      <span className="mxp-error-icono" aria-hidden>
        <FileSearch size={30} />
      </span>
      <h1 className="mxp-error-titulo">Ingrese con su póliza o placa</h1>
      {aviso && (
        <p className="mxp-acceso-error" role="status">
          {aviso}
        </p>
      )}
      <p className="mxp-error-texto">
        Indique su documento de identidad y el número de su póliza. Si es un seguro de vehículo, también puede usar la
        placa. Los datos deben coincidir con los de su póliza.
      </p>

      <div className="mxp-acceso-campos">
        <label className="mx-field mxp-acceso-tipo">
          <span>Tipo</span>
          <select
            className="mx-input mxp-acceso-input"
            value={tipoDoc}
            onChange={(e) => setTipoDoc(e.target.value as TipoDocumentoAcceso)}
            aria-label="Tipo de documento"
          >
            {TIPOS_DOCUMENTO_ACCESO.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.etiqueta}
              </option>
            ))}
          </select>
        </label>
        <label className="mx-field mxp-acceso-num">
          <span>Número de documento</span>
          <input
            className="mx-input mxp-acceso-input"
            inputMode="numeric"
            autoComplete="off"
            maxLength={15}
            placeholder="Ej.: 12345678"
            value={documento}
            onChange={(e) => {
              setDocumento(e.target.value.replace(/[^\d.\s-]/g, ''));
              setError(null);
            }}
          />
        </label>
      </div>

      <label className="mx-field">
        <span>Número de póliza</span>
        <input
          className="mx-input mxp-acceso-input"
          autoComplete="off"
          maxLength={40}
          placeholder="Ej.: 18-1-0000123456"
          value={poliza}
          onChange={(e) => {
            setPoliza(e.target.value);
            setError(null);
          }}
        />
      </label>
      <label className="mx-field">
        <span>o placa del vehículo</span>
        <input
          className="mx-input mxp-acceso-input"
          autoComplete="off"
          maxLength={12}
          placeholder="Ej.: AB123CD"
          value={placa}
          onChange={(e) => {
            setPlaca(e.target.value.toUpperCase());
            setError(null);
          }}
        />
      </label>

      {error && (
        <p className="mxp-acceso-error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="mx-btn mx-btn--primary mxp-btn-grande mxp-acceso-btn" disabled={enviando}>
        {enviando ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <FileSearch size={16} aria-hidden />}
        Ingresar
      </button>
      <p className="mxp-acceso-nota">Si no logra ingresar, comuníquese con su asesor de seguros.</p>
    </form>
  );
}

/** Página /expediente/poliza: solo muestra el formulario si el backend lo tiene encendido. */
export function AccesoPolizaGuardado({
  onAcceso,
  aviso,
}: {
  onAcceso: (sesion: SesionPoliza) => void;
  aviso?: string | null;
}) {
  const [estado, setEstado] = useState<'cargando' | 'si' | 'no'>('cargando');
  useEffect(() => {
    let vivo = true;
    void accesoPolizaDisponible().then((ok) => {
      if (vivo) setEstado(ok ? 'si' : 'no');
    });
    return () => {
      vivo = false;
    };
  }, []);
  if (estado === 'cargando') {
    return (
      <div className="mxp-acceso mxp-entra" role="status">
        <Loader2 size={22} className="animate-spin" aria-hidden />
      </div>
    );
  }
  if (estado === 'no') {
    return (
      <div className="mxp-acceso mxp-entra">
        <p className="mxp-error-texto">
          Este acceso no está disponible por ahora. Comuníquese con su asesor de seguros.
        </p>
      </div>
    );
  }
  return <AccesoPoliza onAcceso={onAcceso} aviso={aviso} />;
}
