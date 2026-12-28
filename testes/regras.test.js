import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar } from '../extensao/config.js';
import { excluido, visiveis, protecao, sincronizar, avaliar, proximas } from '../extensao/regras.js';

const CONFIG = normalizar({});
const aba = (id, extra = {}) => ({
  id, windowId: 1, active: false, status: 'complete', url: `https://site${id}.com/`, title: `t${id}`,
  audible: false, pinned: false, discarded: false, autoDiscardable: true, ...extra,
});
const decidir = (abas, registros, id, agora, config = CONFIG) =>
  avaliar(abas.find((a) => a.id === id), registros[id], config, visiveis(abas), agora);

test('exclusão vale para subdomínio, não para nome parecido', () => {
  assert.ok(excluido('zoom.us', ['zoom.us']));
  assert.ok(excluido('us02web.zoom.us', ['zoom.us']));
  assert.ok(!excluido('notzoom.us', ['zoom.us']));
  assert.ok(!excluido('zoom.us.golpe.com', ['zoom.us']));
});

test('cada proteção devolve o seu motivo', () => {
  const casos = {
    visivel: { active: true },
    som: { audible: true, mutedInfo: { muted: true } },
    fixada: { pinned: true },
    site: { url: 'https://us02web.zoom.us/j/1' },
    pagina: { url: 'brave://settings' },
    pdf: { url: 'https://a.com/Conta.PDF?x=1' },
    extensao: { autoDiscardable: false },
  };
  for (const [motivo, extra] of Object.entries(casos)) {
    const a = aba(1, extra);
    assert.equal(protecao(a, CONFIG, visiveis([a])), motivo);
  }
  assert.equal(protecao(aba(1), CONFIG, new Set()), null);
  assert.equal(protecao(aba(1, { url: 'https://a.com/pdf?f=x.pdf' }), CONFIG, new Set()), null);
});
test('fixada só protege com a opção ligada', () => {
  assert.equal(protecao(aba(1, { pinned: true }), normalizar({ pouparFixadas: false }), new Set()), null);
});
test('aba ainda sem endereço fica protegida', () => assert.equal(protecao(aba(1, { url: '' }), CONFIG, new Set()), 'pagina'));

test('visíveis: ativa de cada janela e a outra metade da tela dividida', () => {
  const abas = [
    aba(1, { active: true, splitViewId: 7 }), aba(2, { splitViewId: 7 }), aba(3, { splitViewId: 8 }), aba(4, { splitViewId: -1 }),
    aba(5, { windowId: 2, active: true, splitViewId: -1 }), aba(6, { windowId: 2, splitViewId: 7 }), aba(7, { windowId: 2 }),
  ];
  assert.deepEqual([...visiveis(abas)].sort(), [1, 2, 5]);
});

test('nunca vista: 10 s depois de carregar', () => {
  let abas = [aba(1, { active: true })];
  let r = sincronizar(abas, {}, { agora: 0, iniciando: true });
  abas = [...abas, aba(2, { status: 'loading' })];
  r = sincronizar(abas, r, { agora: 500 });
  assert.equal(r[2].vista, false);
  assert.equal(r[2].desde, null);
  abas[1] = aba(2);
  r = sincronizar(abas, r, { agora: 1000 });
  assert.deepEqual(decidir(abas, r, 2, 10999), { acao: 'esperar', ate: 11000 });
  assert.deepEqual(decidir(abas, r, 2, 11000), { acao: 'dormir' });
});
test('nunca vista que não termina de carregar: 60 s mais 10 s desde a criação', () => {
  const abas = [aba(2, { status: 'loading' })];
  const r = sincronizar(abas, {}, { agora: 1000 });
  assert.deepEqual(decidir(abas, r, 2, 5000), { acao: 'esperar', ate: 71000 });
  assert.deepEqual(decidir(abas, r, 2, 71000), { acao: 'dormir' });
});
test('já vista: 2 min depois de sair', () => {
  let r = sincronizar([aba(1, { active: true }), aba(2)], {}, { agora: 0 });
  const abas = [aba(1), aba(2, { active: true })];
  r = sincronizar(abas, r, { agora: 1000 });
  assert.deepEqual(decidir(abas, r, 1, 120999), { acao: 'esperar', ate: 121000 });
  assert.deepEqual(decidir(abas, r, 1, 121000), { acao: 'dormir' });
  assert.deepEqual(decidir(abas, r, 2, 999999), { acao: 'protegida', motivo: 'visivel' });
});
test('sincronizar sem mudança não recomeça a contagem', () => {
  const abas = [aba(1)];
  let r = sincronizar(abas, {}, { agora: 0, iniciando: true });
  r = sincronizar(abas, r, { agora: 90000 });
  assert.deepEqual(decidir(abas, r, 1, 120000), { acao: 'dormir' });
});
test('voltar à aba zera a contagem', () => {
  let r = sincronizar([aba(1)], {}, { agora: 0, iniciando: true });
  r = sincronizar([aba(1, { active: true })], r, { agora: 100000 });
  r = sincronizar([aba(1)], r, { agora: 110000 });
  assert.deepEqual(decidir([aba(1)], r, 1, 120000), { acao: 'esperar', ate: 230000 });
});
test('passar rápido pela aba conta como vista a partir de agora', () => {
  let r = sincronizar([aba(1, { active: true }), aba(2), aba(3)], {}, { agora: 0 });
  const abas = [aba(1), aba(2), aba(3, { active: true })];
  r = sincronizar(abas, r, { agora: 5000, ativadas: [2, 3] });
  assert.equal(r[2].vista, true);
  assert.deepEqual(decidir(abas, r, 2, 15000), { acao: 'esperar', ate: 125000 });
});
test('som que termina em 2º plano recomeça a contagem', () => {
  let r = sincronizar([aba(1)], {}, { agora: 0, iniciando: true });
  const tocando = [aba(1, { audible: true })];
  r = sincronizar(tocando, r, { agora: 10000 });
  assert.deepEqual(decidir(tocando, r, 1, 500000), { acao: 'protegida', motivo: 'som' });
  r = sincronizar([aba(1)], r, { agora: 500000 });
  assert.deepEqual(decidir([aba(1)], r, 1, 500001), { acao: 'esperar', ate: 620000 });
});
test('iniciando: abas carregadas contam como vistas a partir de agora, mesmo com registro antigo', () => {
  const abas = [aba(1), aba(2)];
  const r = sincronizar(abas, { 2: { vista: false, desde: 0, criadaEm: 0, som: false, dormindo: false } }, { agora: 50000, iniciando: true });
  for (const id of [1, 2]) assert.deepEqual(decidir(abas, r, id, 50000), { acao: 'esperar', ate: 170000 });
});
test('aba dormindo recarregada em 2º plano conta como vista a partir de agora', () => {
  let r = sincronizar([aba(1, { discarded: true })], {}, { agora: 0 });
  r = sincronizar([aba(1, { status: 'loading' })], r, { agora: 9000 });
  assert.deepEqual(decidir([aba(1)], r, 1, 9000), { acao: 'esperar', ate: 129000 });
});
test('aba fechada sai dos registros', () => {
  const r = sincronizar([aba(1), aba(2)], {}, { agora: 0 });
  assert.deepEqual(Object.keys(sincronizar([aba(2)], r, { agora: 1 })), ['2']);
});
test('aba que já dorme: nada a fazer', () => {
  for (const extra of [{ discarded: true }, { status: 'unloaded' }]) {
    const abas = [aba(1, extra)];
    assert.deepEqual(decidir(abas, sincronizar(abas, {}, { agora: 0 }), 1, 999999), { acao: 'nada' });
  }
});
test('nova tentativa só depois do prazo', () => {
  const abas = [aba(1)];
  const r = sincronizar(abas, {}, { agora: 0, iniciando: true });
  r[1].tentarApos = 180000;
  assert.deepEqual(decidir(abas, r, 1, 121000), { acao: 'esperar', ate: 180000 });
  assert.deepEqual(decidir(abas, r, 1, 180000), { acao: 'dormir' });
});
test('sincronizar não altera o que recebeu', () => {
  const antes = sincronizar([aba(1)], {}, { agora: 0 });
  const copia = structuredClone(antes);
  sincronizar([aba(1, { active: true })], antes, { agora: 5 });
  assert.deepEqual(antes, copia);
});

test('próxima aba: a da direita; na última, a da esquerda', () => {
  const a = (id, index, extra = {}) => ({ id, index, windowId: 1, active: false, ...extra });
  const ids = (abas) => [...proximas(abas)].sort();
  assert.deepEqual(ids([a(1, 0), a(2, 1, { active: true }), a(3, 2), a(4, 3)]), [3]);
  assert.deepEqual(ids([a(1, 0), a(2, 1), a(3, 2, { active: true })]), [2]);
  assert.deepEqual(ids([a(1, 0, { active: true })]), []);
  // uma por janela
  assert.deepEqual(ids([a(1, 0, { active: true }), a(2, 1), a(3, 0, { windowId: 2, active: true }), a(4, 1, { windowId: 2 })]), [2, 4]);
  // tela dividida conta como uma só, em qualquer das metades
  const d = { splitViewId: 7 };
  assert.deepEqual(ids([a(1, 0), a(2, 1, { active: true, ...d }), a(3, 2, d), a(4, 3)]), [4]);
  assert.deepEqual(ids([a(1, 0), a(2, 1, d), a(3, 2, { active: true, ...d })]), [1]);
  // a ordem vem da posição, não da lista recebida
  assert.deepEqual(ids([a(4, 3), a(3, 2), a(1, 0), a(2, 1, { active: true })]), [3]);
});
