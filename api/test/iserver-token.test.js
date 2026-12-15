// Test 2026-12-07: iServer kantor membalas tokens.json sebagai teks polos (bukan JSON).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bacaToken, createTokenManager } from '../src/iserver/token.js';

test('bacaToken: teks polos, string JSON, objek JSON; HTML/kosong ditolak', () => {
  assert.equal(bacaToken('PUGEIPsgAMabc_123-xyz.'), 'PUGEIPsgAMabc_123-xyz.');
  assert.equal(bacaToken('"abc123"'), 'abc123');
  assert.equal(bacaToken('{"token":"abc123"}'), 'abc123');
  assert.equal(bacaToken('  abc123\n'), 'abc123');
  assert.equal(bacaToken('<html>error</html>'), null);
  assert.equal(bacaToken(''), null);
  assert.equal(bacaToken('{"error":1}'), null);
});

test('createTokenManager: respons teks polos dipakai sebagai token dan di-cache', async () => {
  let n = 0;
  const fetchFn = async () => { n++; return new Response('TOKENPOLOS123', { status: 200, headers: { 'content-type': 'text/plain' } }); };
  const m = createTokenManager({ url: 'http://x/iserver', user: 'u', password: 'p', clientType: 'RequestIP', tokenMinutes: 60, fetchFn });
  assert.equal(await m.getToken(), 'TOKENPOLOS123');
  assert.equal(await m.getToken(), 'TOKENPOLOS123');
  assert.equal(n, 1);
});

test('respons tidak dikenali: pesan error tidak memuat isi respons', async () => {
  const fetchFn = async () => new Response('<html>bukan token RAHASIA</html>', { status: 200 });
  const m = createTokenManager({ url: 'http://x/iserver', user: 'u', password: 'p', clientType: 'RequestIP', tokenMinutes: 60, fetchFn });
  await assert.rejects(m.getToken(), (e) => e.message === 'Respons token iServer tidak dikenali' && !e.message.includes('RAHASIA'));
});
