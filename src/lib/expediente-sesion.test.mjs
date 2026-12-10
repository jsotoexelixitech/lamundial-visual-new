/** `node --test src/lib/expediente-sesion.test.mjs` (Node >= 23.6). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLAVE_SESION,
  clasificarErrorPublico,
  guardarSesion,
  leerSesion,
  planCierre,
  vencimientoMasCercano,
} from './expediente-sesion.ts';

const memoria = () => {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
};

test('guarda y lee una sesión vigente; una vencida o dañada se borra', () => {
  const a = memoria();
  const ahora = Date.parse('2026-12-08T10:00:00Z');
  guardarSesion(a, { sesion: 's1.1.2', expiraEn: '2026-12-08T10:05:00Z' });
  assert.equal(leerSesion(a, ahora)?.sesion, 's1.1.2');
  assert.equal(leerSesion(a, ahora + 6 * 60_000), null);
  assert.equal(a.getItem(CLAVE_SESION), null);
  a.setItem(CLAVE_SESION, '{no json');
  assert.equal(leerSesion(a, ahora), null);
  assert.equal(leerSesion(null, ahora), null);
});

test('vencimiento más cercano ignora nulos y fechas inválidas', () => {
  assert.equal(vencimientoMasCercano(null, undefined, 'x'), null);
  assert.equal(
    vencimientoMasCercano('2026-12-08T10:05:00Z', null, '2026-12-08T10:03:00Z'),
    Date.parse('2026-12-08T10:03:00Z'),
  );
});

test('plan de cierre: gana lo que ocurra primero', () => {
  const p1 = planCierre(1000, 600_000, 60_000, null);
  assert.deepEqual(p1, { cierraEn: 601_000, avisaEn: 541_000, motivo: 'inactividad' });
  const p2 = planCierre(1000, 600_000, 60_000, 5000);
  assert.deepEqual(p2, { cierraEn: 5000, avisaEn: null, motivo: 'vencimiento' });
});

test('clasifica errores por code y luego por mensaje del 410', () => {
  assert.equal(clasificarErrorPublico(410, 'enlace_usado', ''), 'enlace_usado');
  assert.equal(clasificarErrorPublico(401, 'sesion_vencida', ''), 'sesion_vencida');
  assert.equal(clasificarErrorPublico(410, 'enlace_revocado', ''), 'enlace_vencido');
  assert.equal(clasificarErrorPublico(404, 'enlace_invalido', ''), 'enlace_invalido');
  assert.equal(clasificarErrorPublico(410, '', 'Este enlace ya fue utilizado.'), 'enlace_usado');
  assert.equal(clasificarErrorPublico(410, '', 'Enlace vencido'), null);
});

// ─── Acceso sin código (póliza o placa): sesión en header, inactividad, textos en usted ───
import { readFileSync } from 'node:fs';
import {
  anotarActividad,
  borrarSesion,
  clasificarErrorSesionPoliza,
  TEXTO_ACCESO_NO_COINCIDE,
  TEXTO_SESION_TERMINO,
  urlSinToken,
} from './expediente-sesion.ts';

test('F5: la sesión sin código conserva modo y última actividad (el reloj no se reinicia)', () => {
  const a = memoria();
  const ahora = Date.parse('2026-12-08T10:00:00Z');
  guardarSesion(a, { sesion: 'abc', expiraEn: '2026-12-08T10:30:00Z', modo: 'poliza' });
  anotarActividad(a, ahora - 4 * 60_000);
  const s = leerSesion(a, ahora);
  assert.equal(s?.modo, 'poliza');
  assert.equal(s?.ultimaActividad, ahora - 4 * 60_000);
  // Con esa actividad guardada, el cierre por inactividad llega 6 min después de recargar, no 10.
  const plan = planCierre(s.ultimaActividad, 10 * 60_000, 60_000, null);
  assert.equal(plan.cierraEn, ahora + 6 * 60_000);
});

test('cerrar borra la sesión del almacenamiento', () => {
  const a = memoria();
  guardarSesion(a, { sesion: 'abc', expiraEn: '2099-01-01T00:00:00Z', modo: 'poliza' });
  borrarSesion(a);
  assert.equal(leerSesion(a), null);
  assert.equal(a.getItem(CLAVE_SESION), null);
});

test('anotarActividad no crea sesión si no existe', () => {
  const a = memoria();
  anotarActividad(a, 1);
  assert.equal(a.getItem(CLAVE_SESION), null);
});

test('errores sin código: 401 = sesión terminada; 422 y 409 no revelan nada; 429 aparte', () => {
  assert.equal(clasificarErrorSesionPoliza(401, 'sesion_vencida'), 'sesion_vencida');
  assert.equal(clasificarErrorSesionPoliza(401, ''), 'sesion_vencida');
  assert.equal(clasificarErrorSesionPoliza(422, 'datos_no_coinciden'), 'no_coincide');
  assert.equal(clasificarErrorSesionPoliza(429, 'demasiados_intentos'), 'demasiados');
  assert.equal(clasificarErrorSesionPoliza(409, 'tipo_no_pendiente'), 'tipo_no_pendiente');
  assert.equal(clasificarErrorSesionPoliza(413, ''), 'archivo_grande');
  assert.equal(clasificarErrorSesionPoliza(415, 'archivo_no_valido'), 'archivo_no_valido');
  assert.equal(clasificarErrorSesionPoliza(200, ''), null);
});

test('?t= se quita de la URL conservando ruta y el resto', () => {
  assert.equal(urlSinToken('https://x.com/expediente?t=SECRETO'), '/expediente');
  assert.equal(urlSinToken('https://x.com/expediente?t=SECRETO&a=1#h'), '/expediente?a=1#h');
});

test('textos al cliente en usted y sin «vendedor»', () => {
  for (const t of [TEXTO_SESION_TERMINO, TEXTO_ACCESO_NO_COINCIDE]) {
    assert.doesNotMatch(t, /vendedor|\bti\b|\btu\b|\busa\b/i);
  }
  assert.match(TEXTO_SESION_TERMINO, /^Su sesión terminó\. Para continuar, ingrese de nuevo su cédula o RIF y su número de póliza o placa\.$/);
});

test('la sesión sin código viaja en el header y nunca en la URL', () => {
  const src = readFileSync(new URL('./expedientes-api.ts', import.meta.url), 'utf8').replace(/\r/g, '');
  const ini = src.indexOf('// ─── Público sin código');
  assert.ok(ini > 0);
  const bloque = src.slice(ini);
  assert.match(bloque, /X-Expediente-Sesion/);
  assert.doesNotMatch(bloque, /encodeURIComponent\(sesion\)/);
  assert.doesNotMatch(bloque, /[?&]t=/);
  assert.match(bloque, /keepalive: true/);
});

test('la página quita ?t= antes de llamar al API y no usa mensajes del servidor en el acceso', () => {
  const pag = readFileSync(new URL('../pages/ExpedientePublicoPage.tsx', import.meta.url), 'utf8').replace(/\r/g, '');
  assert.ok(pag.indexOf('urlSinToken(') < pag.indexOf('abrirSesionPublica(tokenInicial)'));
  const acc = readFileSync(new URL('../pages/expedientes/AccesoPoliza.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(acc, /err\.message/);
});

test('sin código: «Seguir aquí» y la actividad renuevan la sesión en el servidor (latido)', () => {
  const pag = readFileSync(new URL('../pages/ExpedientePublicoPage.tsx', import.meta.url), 'utf8').replace(/\r/g, '');
  assert.match(pag, /const latido = useCallback/);
  assert.match(pag, /latido\(true\);\n\s+setSegundosAviso\(null\)/); // seguirAqui
  assert.match(pag, /anotarActividad\(almacenSesion\(\), ultimaActividad\.current\);\n\s+latido\(\);/);
});
