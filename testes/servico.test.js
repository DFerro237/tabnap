import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarServico } from '../extensao/servico.js';
import { navegadorFalso } from './navegador-falso.js';

const SEG = 1000;
const MIN = 60 * SEG;

async function preparar(montar) {
  const n = navegadorFalso();
  montar?.(n);
  const s = criarServico(n.api, () => n.agora);
  s.ligar();
  await s.processar();
  return { n, s };
}
// Muda algo depois que o serviço decidiu e antes do primeiro descarte: a 1ª consulta decide, a 2ª confere.
const antesDoDescarte = (n, mudanca) => { n.consultas = 0; n.aoConsultar = (vez) => { if (vez === 2) mudanca(); }; };
const avancar = async ({ n, s }, ate) => { n.agora = ate; await s.processar(); };

test('10 abas abertas em 2º plano dormem em 10 s e a ativa fica', async () => {
  const c = await preparar((n) => n.aba(1, { active: true }));
  for (let i = 2; i <= 11; i++) c.n.aba(i);
  await c.s.processar();
  await avancar(c, 10 * SEG - 1);
  assert.deepEqual(c.n.descartadas, []);
  await avancar(c, 10 * SEG);
  assert.deepEqual(c.n.descartadas, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(c.n.abas[0].discarded, false);
});

test('um alarme só, no vencimento mais próximo; nenhum sem pendência', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  assert.deepEqual(c.n.alarme, { nome: 'tabnap', when: 2 * MIN });
  c.n.aba(3);
  await avancar(c, 5 * SEG);
  assert.equal(c.n.alarme.when, 15 * SEG);
  await avancar(c, 15 * SEG);
  assert.equal(c.n.alarme.when, 2 * MIN);
  await avancar(c, 2 * MIN);
  assert.equal(c.n.alarme, null);
});

test('o alarme, ao tocar, põe a aba para dormir', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  c.n.agora = 2 * MIN;
  await Promise.all(c.n.api.alarms.onAlarm.disparar({ name: 'tabnap' }));
  await c.s.processar();
  assert.deepEqual(c.n.descartadas, [2]);
});

test('Ctrl+Tab rápido: aba por onde passou ganha 2 min', async () => {
  const c = await preparar((n) => n.aba(1, { active: true }));
  c.n.aba(2); c.n.aba(3);
  await c.s.processar();
  c.n.agora = 5 * SEG;
  c.n.ativar(3);
  c.n.api.tabs.onActivated.disparar({ tabId: 2, windowId: 1 });
  c.n.api.tabs.onActivated.disparar({ tabId: 3, windowId: 1 });
  await c.s.processar();
  await avancar(c, 60 * SEG);
  assert.deepEqual(c.n.descartadas, []);
  await avancar(c, 5 * SEG + 2 * MIN);
  assert.deepEqual(c.n.descartadas, [1, 2]);
});

test('aba ativada entre a decisão e o descarte não dorme', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  antesDoDescarte(c.n, () => c.n.ativar(2));
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.descartadas, []);
});

test('som que começou entre a decisão e o descarte protege a aba', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  antesDoDescarte(c.n, () => { c.n.abas[1].audible = true; });
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.descartadas, []);
});

test('serviço recriado continua a contagem', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  c.n.agora = 1 * MIN;
  const s = criarServico(c.n.reiniciarServico(), () => c.n.agora);
  s.ligar();
  await s.processar();
  c.n.agora = 2 * MIN;
  await s.processar();
  assert.deepEqual(c.n.descartadas, [2]);
});

test('falha em uma aba não impede as outras e tenta de novo em 60 s', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); n.aba(3); n.aba(4); });
  c.n.falhar.add(2); c.n.semEfeito.add(3);
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.descartadas, [4]);
  assert.equal(c.n.alarme.when, 3 * MIN);
  c.n.falhar.clear(); c.n.semEfeito.clear();
  await avancar(c, 3 * MIN);
  assert.deepEqual(c.n.descartadas, [4, 2, 3]);
});

test('aba fechada no meio do caminho não atrapalha', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); n.aba(3); });
  antesDoDescarte(c.n, () => c.n.abas.splice(1, 1));
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.descartadas, [3]);
});

test('troca de identificador preserva o registro', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  c.n.agora = 1 * MIN;
  c.n.abas[1].id = 20;
  c.n.api.tabs.onReplaced.disparar(20, 2);
  await c.s.processar();
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.descartadas, [20]);
});

test('desligada não desativa nem agenda; ao ligar, volta', async () => {
  const c = await preparar((n) => { n.local.config = { ligada: false }; n.aba(1, { active: true }); n.aba(2); });
  await avancar(c, 10 * MIN);
  assert.deepEqual(c.n.descartadas, []);
  assert.equal(c.n.alarme, null);
  await c.n.api.storage.local.set({ config: { ligada: true } });
  await c.s.processar();
  assert.deepEqual(c.n.descartadas, [2]);
});

test('remover exclusão faz a aba voltar a contar', async () => {
  const c = await preparar((n) => { n.local.config = { excluidos: ['site2.com'] }; n.aba(1, { active: true }); n.aba(2); });
  await avancar(c, 10 * MIN);
  assert.deepEqual(c.n.descartadas, []);
  assert.equal(c.n.alarme, null);
  await c.n.api.storage.local.set({ config: { excluidos: [] } });
  await c.s.processar();
  assert.deepEqual(c.n.descartadas, [2]);
});

test('abas restauradas ao abrir o navegador não contam como nunca vistas', async () => {
  const c = await preparar((n) => n.aba(1, { active: true }));
  c.n.aba(2);
  await c.s.processar();
  c.n.agora = 3 * SEG;
  c.n.api.runtime.onStartup.disparar();
  await c.s.processar();
  await avancar(c, 60 * SEG);
  assert.deepEqual(c.n.descartadas, []);
  await avancar(c, 3 * SEG + 2 * MIN);
  assert.deepEqual(c.n.descartadas, [2]);
});

test('dormirOutras ignora o tempo, respeita proteção e devolve a quantidade', async () => {
  const c = await preparar((n) => {
    n.aba(1, { active: true }); n.aba(2); n.aba(3, { audible: true }); n.aba(4, { pinned: true });
    n.aba(5, { url: 'https://zoom.us/j/1' }); n.aba(6, { windowId: 2 }); n.aba(7, { discarded: true });
  });
  assert.equal(await c.s.dormirOutras(), 2);
  assert.deepEqual(c.n.descartadas, [2, 6]);
});

test('mensagem da janela dispara dormirOutras; outras são ignoradas', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  const resposta = await new Promise((ok) => {
    assert.deepEqual(c.n.api.runtime.onMessage.disparar({ tipo: 'dormirOutras' }, {}, ok), [true]);
  });
  assert.deepEqual(resposta, { dormiram: 1 });
  assert.notEqual(c.n.api.runtime.onMessage.disparar({ tipo: 'x' }, {}, () => {})[0], true);
});

test('onUpdated só acorda o serviço para mudanças que importam', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  const antes = c.n.alarmesCriados;
  c.n.api.tabs.onUpdated.disparar(2, { title: 'novo' }, {});
  c.n.api.tabs.onUpdated.disparar(2, { favIconUrl: 'x' }, {});
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(c.n.alarmesCriados, antes);
  c.n.api.tabs.onUpdated.disparar(2, { audible: true }, {});
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(c.n.alarmesCriados, antes + 1);
});

test('um erro não trava a fila', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  const original = c.n.api.tabs.query;
  c.n.api.tabs.query = async () => { throw new Error('x'); };
  c.n.alarme = null;
  await assert.rejects(c.s.processar());
  assert.deepEqual(c.n.alarme, { nome: 'tabnap', when: 60 * SEG }, 'tenta de novo sozinho');
  c.n.api.tabs.query = original;
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.descartadas, [2]);
});

test('metade da tela dividida que acabou de aparecer não dorme', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2, { splitViewId: 5 }); n.aba(3, { splitViewId: 5 }); });
  antesDoDescarte(c.n, () => c.n.ativar(3));
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.descartadas, []);
});

test('desligar ou excluir o site no meio da execução vale na hora', async () => {
  for (const config of [{ ligada: false }, { excluidos: ['site2.com', 'site3.com'] }]) {
    const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); n.aba(3); });
    // A execução lê a configuração antes da 1ª consulta; a mudança chega logo depois.
    c.n.consultas = 0;
    c.n.aoConsultar = (vez) => { if (vez === 1) c.n.local.config = config; };
    await avancar(c, 2 * MIN);
    assert.deepEqual(c.n.descartadas, [], JSON.stringify(config));
  }
});

test('aba visitada e deixada no meio da execução ganha novo prazo', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  antesDoDescarte(c.n, () => c.n.api.tabs.onActivated.disparar({ tabId: 2, windowId: 1 }));
  await avancar(c, 2 * MIN);
  await c.s.processar();
  assert.deepEqual(c.n.descartadas, []);
  await avancar(c, 4 * MIN);
  assert.deepEqual(c.n.descartadas, [2]);
});

test('visita registrada em execução que falhou não se perde', async () => {
  const c = await preparar((n) => n.aba(1, { active: true }));
  c.n.aba(2);
  await c.s.processar();
  const original = c.n.api.tabs.query;
  c.n.api.tabs.query = async () => { throw new Error('x'); };
  await assert.rejects(c.s.processar({ ativadas: [2] }));
  c.n.api.tabs.query = original;
  await avancar(c, 20 * SEG);
  assert.deepEqual(c.n.descartadas, []);
});

test('desligada, dormirOutras não desativa nada', async () => {
  const c = await preparar((n) => { n.local.config = { ligada: false }; n.aba(1, { active: true }); n.aba(2); });
  assert.equal(await c.s.dormirOutras(), 0);
  assert.deepEqual(c.n.descartadas, []);
});

test('nada gravado contém endereço ou título', async () => {
  const c = await preparar((n) => { n.aba(1, { active: true }); n.aba(2); });
  await avancar(c, 2 * MIN);
  const gravado = JSON.stringify([c.n.local, c.n.sessao]);
  assert.doesNotMatch(gravado, /site\d|segredo|Título/);
});

const VIDEO = 'https://www.youtube.com/watch?v=abc';
const comVideo = (permitido) => preparar((n) => { n.permitido = permitido; n.aba(1, { active: true }); n.aba(2, { url: VIDEO }); n.aba(3); });

test('com a permissão, anota o ponto do vídeo antes de dormir, e só nele', async () => {
  const c = await comVideo(true);
  c.n.aoAnotar = () => assert.deepEqual(c.n.descartadas, []);
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.anotadas, [2]);
  assert.deepEqual(c.n.descartadas, [2, 3]);
});

test('sem a permissão, não toca na página e dorme igual', async () => {
  const c = await comVideo(false);
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.anotadas, []);
  assert.deepEqual(c.n.descartadas, [2, 3]);
});

test('aba protegida não tem a página tocada', async () => {
  const c = await preparar((n) => { n.permitido = true; n.aba(1, { active: true, url: VIDEO }); n.aba(2, { url: VIDEO, audible: true }); });
  await avancar(c, 2 * MIN);
  assert.equal(await c.s.dormirOutras(), 0);
  assert.deepEqual(c.n.anotadas, []);
});

// Avança o relógio falso até a promessa terminar e devolve quanto tempo passou.
async function cronometrar(t, tarefa) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let fim = false;
  const promessa = tarefa().finally(() => { fim = true; });
  let passou = 0;
  for (; !fim && passou < MIN; passou += 100) {
    await new Promise((r) => setImmediate(r));
    if (!fim) t.mock.timers.tick(100);
  }
  await promessa;
  t.mock.timers.reset();
  return passou;
}

test('página pesada, que leva 3 s para responder, ainda tem o ponto anotado', async (t) => {
  const c = await comVideo(true);
  let anotou = false;
  c.n.aoAnotar = () => new Promise((r) => { setTimeout(() => { anotou = !c.n.descartadas.includes(2); r(); }, 3 * SEG); });
  await cronometrar(t, () => avancar(c, 2 * MIN));
  assert.equal(anotou, true);
  assert.deepEqual(c.n.descartadas, [2, 3]);
});

test('falha ao anotar não impede a aba de dormir', async () => {
  const c = await comVideo(true);
  c.n.aoAnotar = () => { throw new Error('página de erro'); };
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.descartadas, [2, 3]);
});

test('várias páginas travadas não somam espera e dormem', async (t) => {
  const c = await preparar((n) => { n.permitido = true; n.aba(1, { active: true }); for (let i = 2; i <= 6; i++) n.aba(i, { url: VIDEO }); });
  c.n.aoAnotar = () => new Promise(() => {});
  assert.ok(await cronometrar(t, () => avancar(c, 2 * MIN)) <= 11 * SEG);
  assert.deepEqual(c.n.descartadas, [2, 3, 4, 5, 6]);
});

test('pessoa que chega na aba enquanto o ponto é anotado não a vê dormir', async () => {
  const c = await comVideo(true);
  c.n.aoAnotar = () => c.n.ativar(2);
  await avancar(c, 2 * MIN);
  assert.ok(!c.n.descartadas.includes(2));
});

test('com a permissão, a aba do YouTube dorme com o ícone escurecido; as outras não são tocadas', async () => {
  const c = await preparar((n) => { n.permitido = true; n.aba(1, { active: true }); n.aba(2, { url: 'https://www.youtube.com/' }); n.aba(3); });
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.escurecidas, [2]);
  assert.match(c.n.abas[1].favIconUrl, /^data:/);
  assert.deepEqual(c.n.descartadas, [2, 3]);
});

test('aba que acabou não dormindo volta ao ícone normal', async () => {
  const c = await comVideo(true);
  c.n.aoAnotar = () => c.n.ativar(2);
  await avancar(c, 2 * MIN);
  assert.equal(c.n.abas[1].favIconUrl, 'normal');
  const d = await comVideo(true);
  d.n.falhar.add(2);
  await avancar(d, 2 * MIN);
  assert.equal(d.n.abas[1].favIconUrl, 'normal');
});

test('ícone que não troca a tempo não impede a aba de dormir', async (t) => {
  const c = await comVideo(true);
  c.n.iconePreso = true;
  assert.ok(await cronometrar(t, () => avancar(c, 2 * MIN)) <= 11 * SEG);
  assert.deepEqual(c.n.descartadas, [2, 3]);
});

test('página ainda carregando: anota o ponto e dorme sem esperar o ícone', async (t) => {
  const c = await comVideo(true);
  c.n.abas[1].status = 'loading';
  c.n.iconePreso = true;
  assert.ok(await cronometrar(t, () => c.s.dormirOutras()) <= SEG);
  assert.deepEqual(c.n.anotadas, [2]);
  assert.deepEqual(c.n.descartadas, [2, 3]);
});

test('dormirOutras também escurece', async () => {
  const c = await comVideo(true);
  assert.equal(await c.s.dormirOutras(), 2);
  assert.deepEqual(c.n.escurecidas, [2]);
});

// Abas 1 a 5 na ordem, com a 2 em uso.
const comProxima = (config = {}) => preparar((n) => {
  n.local.config = { manterProxima: true, ...config };
  for (let i = 1; i <= 5; i++) n.aba(i, { active: i === 2 });
});
const irPara = async (c, id) => { c.n.ativar(id); await c.s.processar({ ativadas: [id] }); };

test('próxima aba fica acordada; as outras dormem', async () => {
  const c = await comProxima();
  await avancar(c, 2 * MIN);
  assert.deepEqual(c.n.descartadas, [1, 4, 5]);
  assert.equal(await c.s.dormirOutras(), 0);
});

test('desligada, que é o padrão, a próxima dorme como as outras e nada é recarregado', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const c = await comProxima({ manterProxima: undefined });
  await avancar(c, 2 * MIN);
  t.mock.timers.tick(10 * SEG);
  assert.deepEqual(c.n.descartadas, [1, 3, 4, 5]);
  assert.deepEqual(c.n.recarregadas, []);
});

test('ao trocar de aba, a nova próxima acorda depois de uma pausa e a antiga volta a dormir no prazo', async (t) => {
  const c = await comProxima();
  await avancar(c, 2 * MIN);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await irPara(c, 3);
  assert.deepEqual(c.n.recarregadas, []);
  t.mock.timers.tick(1500);
  await c.s.processar();
  assert.deepEqual(c.n.recarregadas, [4]);
  await irPara(c, 1);
  t.mock.timers.tick(1500);
  await c.s.processar();
  assert.equal(c.n.abas[1].discarded, false, 'a aba 2 é a próxima da 1');
  await avancar(c, 5 * MIN);
  assert.equal(c.n.abas[3].discarded, true);
});

test('passar rápido por várias abas acorda só a próxima da última', async (t) => {
  const c = await preparar((n) => {
    n.local.config = { manterProxima: true };
    for (let i = 1; i <= 8; i++) n.aba(i, { active: i === 1, discarded: i > 1 });
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const id of [2, 3, 4, 5]) { await irPara(c, id); t.mock.timers.tick(300); }
  t.mock.timers.tick(1500);
  await c.s.processar();
  assert.deepEqual(c.n.recarregadas, [6]);
});

test('extensão desligada não acorda ninguém', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const c = await preparar((n) => { n.local.config = { manterProxima: true, ligada: false }; n.aba(1, { active: true }); n.aba(2, { discarded: true }); });
  t.mock.timers.tick(5 * SEG);
  await c.s.processar();
  assert.deepEqual(c.n.recarregadas, []);
});

test('o ícone da barra avisa quando a extensão está desligada', async () => {
  const c = await preparar((n) => { n.local.config = { ligada: false }; n.aba(1, { active: true }); });
  assert.equal(c.n.selo, 'OFF');
  c.n.local.config = { ligada: true };
  await c.s.processar();
  assert.equal(c.n.selo, '');
});
