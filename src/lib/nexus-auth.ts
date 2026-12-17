import axios from 'axios';
import { portalConfig } from './portal-config';
import { conMarca } from './marca';

const api = axios.create({ baseURL: portalConfig.nexusApiUrl });

// ─── Tipos ────────────────────────────────────────────────────────────────
export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: {
    id: number;
    nombre: string;
    email: string;
    empresa?: string;
    role?: string;
    /** Entró desde el menú de Sis2000 (sin login en el portal). */
    sso?: boolean;
    /** Nombre del canal enviado por Sis2000 en el SSO (xcanal). */
    canal?: string | null;
    /** Rol Sis2000 (crol) cuando entra desde el backoffice: técnico vs productor. */
    crol?: string | null;
  };
}

export interface SsoDelegatePayload {
  target: 'ocr' | 'emision' | 'formulario' | 'pagos';
  cproductor?: string;
  cusuario?: string;
  cramo?: number;
  ccanalalt_in?: string;
  cscanalalt_in?: number | string;
  cgestor_in?: string;
  /** Gestor productor-gestor (ej. "348-342"), igual que el marketplace SysIP. */
  cgestor?: string;
  csubitem?: string;
  product?: 'rcv' | 'funerario' | 'patrimoniales';
  centidad?: string;
  citem?: string;
  cproducto?: string;
  xform?: string;
  xproducto?: string;
  /** Rol Sis2000: Emisión muestra el selector de productor solo al técnico. */
  crol?: string;
}

export interface SsoDelegateResponse {
  success: boolean;
  redirect_url: string;
  empresa: string;
  modulo: string;
}

/** Producto lanzable desde GET /api/portal/products */
export interface PortalProductDto {
  key: string;
  label: string;
  description: string;
  target: 'ocr' | 'emision' | 'formulario' | 'pagos';
  product: 'rcv' | 'funerario' | 'patrimoniales';
  defaultCramo: number;
  moduleLabel: string;
  submoduloId: number;
  submoduloNombre: string;
  cproducto: string;
  cramo: number;
  xform?: string;
  xlogo?: string;
  cproductor?: string;
  cusuario?: string;
  cgestor?: string;
  centidad?: string;
  citem?: string;
  ccanalaltIn?: string;
  cscanalaltIn?: string;
  mmontoInicial?: string;
  xfraccionamiento?: string;
  xurlPresentacion?: string;
  marketplaceUrl?: string;
  marketplaceQr?: string;
  /** sso = módulo Exélixi · sysip = formulario del marketplace La Mundial (marketplaceUrl). */
  launchMode?: 'sso' | 'sysip';
}

export interface PortalCanalDto {
  centidad: string;
  citem: string;
  cproductor: string;
  cusuario: string;
  source: string;
}

// ─── Auth ──────────────────────────────────────────────────────────────────

/** Login con credenciales Nexus. Guarda token en sessionStorage. */
export async function login(payload: LoginPayload): Promise<LoginResponse> {
  const { data } = await api.post<LoginResponse>('/api/auth/login', payload);
  sessionStorage.setItem('portal_token', data.token);
  sessionStorage.setItem('portal_user', JSON.stringify(data.user));
  sessionStorage.removeItem('portal_sso');
  sessionStorage.removeItem(GUEST_FLAG);
  sessionStorage.removeItem(GUEST_VENCE);
  return data;
}

/** Login con usuario/clave del marketplace La Mundial (Sis2000). Misma sesión que login(). */
export async function loginSis2000(xlogin: string, xcontrasena: string): Promise<LoginResponse> {
  const { data } = await api.post<LoginResponse>('/api/portal/login-sis2000', {
    xlogin,
    xcontrasena,
  });
  sessionStorage.setItem('portal_token', data.token);
  sessionStorage.setItem('portal_user', JSON.stringify(data.user));
  sessionStorage.removeItem('portal_sso');
  sessionStorage.removeItem(GUEST_FLAG);
  sessionStorage.removeItem(GUEST_VENCE);
  return data;
}

const SSO_FLAG = 'portal_sso';
const GUEST_FLAG = 'portal_invitado';
/** Quien cerró sesión en esta pestaña ve el login, no la sesión invitada. */
const SIN_INVITADO_FLAG = 'portal_sin_invitado';
/** Hora (ms) en que vence la sesión invitada: el token de Nexus va cifrado y no se puede leer. */
const GUEST_VENCE = 'portal_invitado_vence';
/** Nexus da 2 h a la sesión demo; se renueva un poco antes. */
const GUEST_DURACION_MS = 110 * 60 * 1000;

/**
 * Entrada desde el menú de Sis2000: canjea el pase (?nexus_token=) por la sesión del portal.
 * La sesión queda marcada como SSO: sin login ni cierre de sesión en el portal.
 */
export async function startSsoSession(nexusToken: string): Promise<LoginResponse> {
  const { data } = await api.post<LoginResponse>('/api/portal/sso-session', {
    nexus_token: nexusToken,
  });
  sessionStorage.setItem('portal_token', data.token);
  sessionStorage.setItem('portal_user', JSON.stringify(data.user));
  sessionStorage.setItem(SSO_FLAG, '1');
  sessionStorage.removeItem(GUEST_FLAG);
  sessionStorage.removeItem(GUEST_VENCE);
  return data;
}

/**
 * Marca neutra sin login: Nexus entrega un pase invitado (productor fijo configurado en el
 * servidor) y se canjea igual que un SSO. Falla si el invitado está apagado (404).
 */
export async function startGuestSession(): Promise<LoginResponse> {
  const { data } = await api.post<{ data?: { nexus_token?: string } }>('/api/portal/invitado');
  const pase = data?.data?.nexus_token;
  if (!pase) throw new Error('Acceso invitado no disponible.');
  const sesion = await startSsoSession(pase);
  sessionStorage.setItem(GUEST_FLAG, '1');
  sessionStorage.setItem(GUEST_VENCE, String(Date.now() + GUEST_DURACION_MS));
  return sesion;
}

/** La sesión es la invitada de la marca neutra (al vencer, /login pide un pase nuevo). */
export function isGuestSession(): boolean {
  return sessionStorage.getItem(GUEST_FLAG) === '1';
}

/** La sesión invitada se puede abrir sola en /login (nadie cerró sesión en esta pestaña). */
export function invitadoPermitido(): boolean {
  return sessionStorage.getItem(SIN_INVITADO_FLAG) !== '1';
}

/** Sesión invitada vencida: se descarta para que /login pida un pase nuevo (sin login). */
export function descartarInvitadoVencido(): void {
  if (!isGuestSession()) return;
  const vence = Number(sessionStorage.getItem(GUEST_VENCE));
  if (Number.isFinite(vence) && vence > Date.now()) return;
  sessionStorage.removeItem('portal_token');
  sessionStorage.removeItem('portal_user');
}

/** A dónde ir sin sesión: la invitada vuelve a /login (se abre sola), SSO a /sso. */
export function rutaSinSesion(): '/login' | '/sso' {
  if (isGuestSession()) return '/login';
  return isSsoSession() ? '/sso' : '/login';
}

/** La sesión viene del menú de Sis2000 (se mantiene aunque la sesión venza). */
export function isSsoSession(): boolean {
  return sessionStorage.getItem(SSO_FLAG) === '1';
}

/** Cierra sesión — limpia sessionStorage. */
export function logout(): void {
  sessionStorage.removeItem('portal_token');
  sessionStorage.removeItem('portal_user');
  sessionStorage.setItem(SIN_INVITADO_FLAG, '1');
}

/** Devuelve el usuario actual desde sessionStorage. */
export function getCurrentUser(): LoginResponse['user'] | null {
  const raw = sessionStorage.getItem('portal_user');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Devuelve el token actual. */
export function getToken(): string | null {
  return sessionStorage.getItem('portal_token');
}

// ─── SSO Delegate ─────────────────────────────────────────────────────────

/**
 * Llama a POST /api/auth/sso-delegate
 * Se usa el token activo de sesión para generar la conexión SSO sin requerir API Key manual.
 */
/** SSO con sesión del usuario (empresa y permisos en Nexus Admin). */
export async function ssoDelegate(payload: SsoDelegatePayload): Promise<SsoDelegateResponse> {
  const token = getToken();
  if (!token) {
    throw new Error('Sesión expirada. Vuelve a iniciar sesión.');
  }

  const { data } = await api.post<SsoDelegateResponse>('/api/auth/sso-delegate', payload, {
    headers: { Authorization: `Bearer ${token}` },
  });
  // Marca neutra: el módulo que se abre también va sin La Mundial (marca=neutra).
  if (data?.redirect_url) return { ...data, redirect_url: conMarca(data.redirect_url) };
  return data;
}

export interface PortalMeData {
  user: {
    id: number;
    nombre: string;
    email: string;
    role: string;
  };
  empresa: {
    id: number;
    nombre: string;
  };
  canal?: PortalCanalDto;
  portalPerfil?: Record<string, unknown> | null;
  empresaPortalConfig?: Record<string, unknown> | null;
}

export async function fetchPortalMe(): Promise<PortalMeData | null> {
  const token = getToken();
  if (!token) return null;
  try {
    const { data } = await api.get<{ success: boolean; data: PortalMeData }>('/api/portal/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    return data.data ?? null;
  } catch {
    return null;
  }
}

export async function fetchPortalProducts(): Promise<PortalProductDto[]> {
  const token = getToken();
  if (!token) return [];
  try {
    const { data } = await api.get<{ success: boolean; data: PortalProductDto[] }>(
      '/api/portal/products',
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return data.data ?? [];
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.data && typeof err.response.data === 'object') {
      const body = err.response.data as { message?: string };
      if (body.message) {
        throw new Error(body.message);
      }
    }
    throw err;
  }
}

// ─── Portal audit (nexus-api endpoint nuevo) ──────────────────────────────

export interface AuditPayload {
  accion: string;
  producto?: string;
  detalle?: Record<string, unknown>;
}

export async function registerAudit(payload: AuditPayload): Promise<void> {
  const token = getToken();
  if (!token) return;
  try {
    await api.post('/api/portal/audit', payload, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // audit no bloquea el flujo
  }
}

export async function getAuditLogs(): Promise<AuditLog[]> {
  const token = getToken();
  if (!token) return [];
  const { data } = await api.get<AuditLog[] | { success?: boolean; data?: AuditLog[] }>(
    '/api/portal/audit',
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object' && Array.isArray(data.data)) return data.data;
  return [];
}

export interface AuditLog {
  id: number;
  accion: string;
  producto: string | null;
  detalle: Record<string, unknown> | null;
  createdAt: string;
}

// ─── Administración de usuarios (portal corporativo) ───────────────────────

export interface PortalManagedUser {
  id: number;
  nombre: string;
  email: string;
  role: string;
  roleId: number;
  activo: boolean;
  portalPerfil?: Record<string, unknown> | null;
}

export interface PortalRoleOption {
  id: number;
  nombre: string;
}

function authHeaders() {
  const token = getToken();
  if (!token) throw new Error('Sesión expirada. Vuelve a iniciar sesión.');
  return { Authorization: `Bearer ${token}` };
}

export async function fetchPortalRoles(): Promise<PortalRoleOption[]> {
  const { data } = await api.get<{ success: boolean; data: PortalRoleOption[] }>(
    '/api/portal/roles',
    { headers: authHeaders() },
  );
  return data.data ?? [];
}

export async function fetchPortalUsers(): Promise<PortalManagedUser[]> {
  const { data } = await api.get<{
    success: boolean;
    data: { users: PortalManagedUser[] };
  }>('/api/portal/users', { headers: authHeaders() });
  return data.data?.users ?? [];
}

export type CreatePortalUserPayload = {
  nombre: string;
  email: string;
  password?: string;
  roleId: number;
  portalPerfil?: Record<string, unknown>;
};

export async function createPortalUser(
  payload: CreatePortalUserPayload,
): Promise<{ user: PortalManagedUser; temporaryPassword: string | null }> {
  const { data } = await api.post<{
    success: boolean;
    data: {
      id: number;
      nombre: string;
      email: string;
      roleId: number;
      temporaryPassword: string | null;
    };
  }>('/api/portal/users', payload, { headers: authHeaders() });
  const u = data.data;
  return {
    user: {
      id: u.id,
      nombre: u.nombre,
      email: u.email,
      roleId: u.roleId,
      role: '',
      activo: true,
    },
    temporaryPassword: u.temporaryPassword,
  };
}

export async function updatePortalUser(
  id: number,
  payload: Partial<CreatePortalUserPayload> & { activo?: boolean },
): Promise<void> {
  await api.put(`/api/portal/users/${id}`, payload, { headers: authHeaders() });
}

export async function togglePortalUserStatus(id: number): Promise<void> {
  await api.patch(`/api/portal/users/${id}/status`, {}, { headers: authHeaders() });
}
