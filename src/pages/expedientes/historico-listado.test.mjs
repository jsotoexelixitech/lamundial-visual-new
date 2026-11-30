/**
 * Pruebas de la pestaña «Histórico 2026»: normalización de la respuesta de Nexus y textos.
 * `node --test src/pages/expedientes/historico-listado.test.mjs` (Node ≥ 23.6).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  etiquetaEmisor,
  fechaIngresoTexto,
  filtrosActivos,
  mesTexto,
  normalizarListado,
  parametrosHistorico,
  pctTexto,
} from './historico-listado.ts';

const cifras = { total: 10, pasoOcr: 3, noPasoOcr: 6, pendientes: 1, errores: 0 };

test('normaliza el listado y calcula el porcentaje si Nexus no lo manda', () => {
  const r = normalizarListado({
    total: 10,
    page: 2,
    pageSize: 25,
    etiquetasOrigen: { nexus: 'Nexus' },
    items: [
      {
        id: 1,
        poliza: '5-1-0000000001',
        ramo: 5,
        origen: 'nexus',
        fechaIngreso: '2026-02-10T10:05:00.000Z',
        mes: '2026-02',
        resultado: 'paso_ocr',
        expedienteId: 44,
        canal: { codigo: '7', nombre: 'Canal Siete' },
        productor: null,
      },
      { id: 'x', canal: { codigo: '' } },
    ],
    resumen: {
      totales: cifras,
      porMes: [{ ...cifras, mes: '2026-02' }],
      porOrigen: [{ ...cifras, origen: 'nexus', etiqueta: 'Nexus' }],
      porRamo: [{ ...cifras, ramo: 5 }, { ...cifras, ramo: null }],
      porEmisor: [{ ...cifras, canal: '7', canalNombre: null, productor: null }],
    },
  });
  assert.ok(r);
  assert.equal(r.page, 2);
  assert.equal(r.items[0].expedienteId, 44);
  assert.deepEqual(r.items[0].canal, { codigo: '7', nombre: 'Canal Siete' });
  assert.equal(r.items[1].canal, null);
  assert.equal(r.items[1].expedienteId, null);
  assert.equal(r.resumen.totales.pctPasoOcr, 3 / 9);
  assert.equal(r.resumen.porRamo[1].ramo, null);
});

test('sin resumen (Nexus anterior) devuelve null', () => {
  assert.equal(normalizarListado({ total: 3, items: [] }), null);
  assert.equal(normalizarListado(null), null);
});

test('parámetros: solo lo que tiene valor; cuenta los filtros activos', () => {
  const f = { mes: '2026-01', ramo: '', q: ' 5-1 ', orden: 'desc', page: 3 };
  assert.deepEqual(parametrosHistorico(f), { mes: '2026-01', q: '5-1', orden: 'desc', page: 3 });
  assert.equal(filtrosActivos(f), 2);
  assert.equal(filtrosActivos({}), 0);
});

test('textos: mes, porcentaje hacia abajo, emisor y fecha sin convertir zona', () => {
  assert.equal(mesTexto('2026-03'), 'mar 2026');
  assert.equal(mesTexto('raro'), 'raro');
  assert.equal(pctTexto(null), '—');
  assert.equal(pctTexto(0.999), '99 %');
  assert.equal(etiquetaEmisor({ canal: '7', canalNombre: 'Canal Siete', productor: null }), 'Canal Siete');
  assert.equal(etiquetaEmisor({ canal: '7', canalNombre: null, productor: '321' }), 'Canal 7 · productor 321');
  assert.equal(etiquetaEmisor({ canal: null, canalNombre: null, productor: null }), 'Sin emisor');
  assert.equal(fechaIngresoTexto('2026-02-10T10:05:00.000Z'), '10/02/2026 10:05');
});
