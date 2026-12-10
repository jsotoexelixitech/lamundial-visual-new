/** `node --test src/pages/expedientes/url-firmada.test.mjs` (Node >= 23.6). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolverUrlFirmada } from './url-firmada.ts';

test('ruta relativa: antepone el origen del OCR', () => {
  assert.equal(
    resolverUrlFirmada('/ocr/files/a%20b/c.pdf?exp=1&sig=ab', 'https://x.test/'),
    'https://x.test/ocr/files/a%20b/c.pdf?exp=1&sig=ab',
  );
});
test('URL absoluta: se respeta', () => {
  assert.equal(resolverUrlFirmada('https://y.test/ocr/files/a?exp=1&sig=a', 'https://x.test'), 'https://y.test/ocr/files/a?exp=1&sig=a');
});
test('vacía, nula o rara: null (respaldo a la URL actual)', () => {
  assert.equal(resolverUrlFirmada(null, 'https://x.test'), null);
  assert.equal(resolverUrlFirmada('  ', 'https://x.test'), null);
  assert.equal(resolverUrlFirmada('//evil.test/x', 'https://x.test'), null);
  assert.equal(resolverUrlFirmada('files/a', 'https://x.test'), null);
});
