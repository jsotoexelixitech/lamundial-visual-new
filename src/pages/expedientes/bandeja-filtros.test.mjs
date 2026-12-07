/**
 * Pruebas de los chips de filtros y la frase del resultado de la bandeja.
 * `node --test src/pages/expedientes/bandeja-filtros.test.mjs` (Node ≥ 23.6).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chipsFiltros, fraseResultado, fechaIso } from './bandeja-filtros.ts';

const vacio = {
  conErrores: false, datosModificados: false, sobrescritos: false, archivoCambiado: false,
  estadoPago: '', area: '', producto: '', desde: '', hasta: '', vendedor: '', q: '', actor: null,
};
const et = { area: (v) => `A(${v})`, producto: (v) => `P(${v})` };

test('sin filtros no hay chips y la frase es solo el conteo', () => {
  const chips = chipsFiltros(vacio, et);
  assert.deepEqual(chips, []);
  assert.equal(fraseResultado(1234, 'incompleto', chips), '1.234 expedientes incompletos');
  assert.equal(fraseResultado(1, 'completo', chips), '1 expediente completo');
});

test('cada filtro activo genera su chip con la clave para quitarlo', () => {
  const chips = chipsFiltros(
    { ...vacio, conErrores: true, estadoPago: 'pendiente', area: 'P', desde: '2026-11-03', q: ' 123 ', actor: { grupo: 'canal', nombre: 'Rio Vida' } },
    et,
  );
  assert.deepEqual(chips.map((c) => c.clave), ['actor', 'q', 'conErrores', 'estadoPago', 'area', 'desde']);
  assert.equal(chips[0].texto, 'Canal: Rio Vida');
  assert.equal(chips[1].texto, 'Búsqueda: «123»');
  assert.equal(chips[5].texto, 'Desde 03/11/2026');
  assert.match(fraseResultado(24, 'incompleto', chips), /^24 expedientes incompletos · Canal: Rio Vida/);
});

test('fechaIso deja intacto lo que no es aaaa-mm-dd', () => {
  assert.equal(fechaIso('2026-01-05'), '05/01/2026');
  assert.equal(fechaIso('xx'), 'xx');
});
