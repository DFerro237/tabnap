import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PADRAO, LIMITES, normalizar, validarTempo, hostDe } from '../extensao/config.js';

test('valores iniciais', () => {
  assert.deepEqual(PADRAO, {
    ligada: true, naoVistaSeg: 10, vistaMin: 2, pouparFixadas: true, manterProxima: false,
    excluidos: ['meet.google.com', 'teams.microsoft.com', 'teams.live.com', 'teams.cloud.microsoft',
      'zoom.us', 'web.whatsapp.com', 'claude.ai', 'chatgpt.com'],
  });
  assert.deepEqual(LIMITES, { naoVistaSeg: [5, 600], vistaMin: [1, 120] });
});
test('configuração incompleta ou corrompida', () => {
  for (const b of [undefined, null, 'x', 5, []]) assert.deepEqual(normalizar(b), PADRAO);
  const c = normalizar({ vistaMin: 9, naoVistaSeg: 'abc', ligada: 'sim', excluidos: ['a.com', 7, '', 'A.com'] });
  assert.equal(c.vistaMin, 9);
  assert.equal(c.naoVistaSeg, 10);
  assert.equal(c.ligada, true);
  assert.deepEqual(c.excluidos, ['a.com']);
  assert.equal(normalizar({ vistaMin: 500 }).vistaMin, 2);
});
test('lista vazia escolhida pelo usuário é respeitada', () => assert.deepEqual(normalizar({ excluidos: [] }).excluidos, []));
test('alterar o resultado não altera os valores iniciais', () => {
  normalizar({}).excluidos.push('x.com');
  assert.ok(!normalizar({}).excluidos.includes('x.com'));
});
test('limites dos tempos', () => {
  assert.equal(validarTempo('naoVistaSeg', '5'), 5);
  assert.equal(validarTempo('naoVistaSeg', ' 600 '), 600);
  for (const t of ['4', '601', '', '1.5', 'abc', '-10', '1e2']) assert.equal(validarTempo('naoVistaSeg', t), null, t);
  assert.equal(validarTempo('vistaMin', '120'), 120);
  for (const t of ['0', '121']) assert.equal(validarTempo('vistaMin', t), null, t);
});
test('hostDe', () => {
  assert.equal(hostDe('https://www.YouTube.com/watch?v=1'), 'youtube.com');
  assert.equal(hostDe('http://127.0.0.1:8080/a'), '127.0.0.1');
  for (const u of ['brave://settings', 'chrome-extension://abc/x.html', 'file:///C:/a.pdf', '', undefined]) assert.equal(hostDe(u), null, u);
});
