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
