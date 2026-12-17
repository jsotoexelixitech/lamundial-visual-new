import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { MundialBrand } from '@/components/brand/MundialBrand';
import { VitrinaBackdrop } from '@/components/dashboard/VitrinaBackdrop';
import {
  descartarInvitadoVencido,
  getCurrentUser,
  invitadoPermitido,
  startGuestSession,
} from '@/lib/nexus-auth';
import { LoginPageNeutra } from '@/pages/LoginPageNeutra';

/** `/login?acceso=credenciales`: muestra el login aunque la sesión invitada esté encendida. */
function pideCredenciales(): boolean {
  return new URLSearchParams(window.location.search).get('acceso') === 'credenciales';
}

/**
 * /login con marca neutra: entra sin pantalla de login con la sesión invitada de Nexus
 * (productor fijo configurado en el servidor). Muestra el login Auros de siempre si Nexus no
 * la da (apagada o mal configurada), si se pide con ?acceso=credenciales o si en esta pestaña
 * alguien cerró sesión.
 */
export const EntradaNeutraPage: React.FC = () => {
  const navigate = useNavigate();
  const [conSesion] = useState(() => {
    descartarInvitadoVencido();
    return !!getCurrentUser();
  });
  const [mostrarLogin, setMostrarLogin] = useState(
    () => !invitadoPermitido() || pideCredenciales(),
  );
  const iniciado = useRef(false);

  useEffect(() => {
    if (conSesion || mostrarLogin || iniciado.current) return;
    iniciado.current = true;
    startGuestSession()
      .then(() => navigate('/dashboard', { replace: true }))
      .catch(() => setMostrarLogin(true));
  }, [conSesion, mostrarLogin, navigate]);

  if (conSesion) return <Navigate to="/dashboard" replace />;
  if (mostrarLogin) return <LoginPageNeutra />;

  return (
    <div className="lm-desk lm-sso">
      <VitrinaBackdrop />
      <div className="lm-sso-card" role="status" aria-live="polite">
        <MundialBrand subtitle="Marketplace de emisión" isotipoClassName="h-11 w-11" />
        <Loader2 size={28} className="lm-sso-icon animate-spin" aria-hidden />
        <p className="lm-sso-title">Abriendo el marketplace…</p>
        <p className="lm-sso-text">Estamos cargando los productos disponibles.</p>
      </div>
    </div>
  );
};

export default EntradaNeutraPage;
