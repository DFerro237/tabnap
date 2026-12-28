import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contagem, foramDormir, foraDoLimite, semSite } from '../extensao/textos.js';

test('contagem concorda com o número', () => {
  assert.equal(contagem(9, 2), '9 abas dormindo · 2 acordadas');
  assert.equal(contagem(1, 1), '1 aba dormindo · 1 acordada');
  assert.equal(contagem(0, 3), '0 abas dormindo · 3 acordadas');
});
test('resultado do botão', () => {
  assert.equal(foramDormir(3), '3 abas foram dormir');
  assert.equal(foramDormir(1), '1 aba foi dormir');
  assert.equal(foramDormir(0), 'Nenhuma aba para dormir agora');
});
test('avisos de limite usam os limites da configuração', () => {
  assert.equal(foraDoLimite('naoVistaSeg'), 'Use de 5 a 600 segundos');
  assert.equal(foraDoLimite('vistaMin'), 'Use de 1 a 120 minutos');
});
test('voltar a dormir remove a entrada que cobre o site, mesmo do domínio pai', () => {
  assert.deepEqual(semSite('us02web.zoom.us', ['zoom.us', 'claude.ai']), ['claude.ai']);
  assert.deepEqual(semSite('zoom.us', ['us02web.zoom.us', 'zoom.us']), ['us02web.zoom.us']);
});
