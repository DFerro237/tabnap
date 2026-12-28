// Testa a extensão em um navegador Chromium real, com perfil temporário.
// Uso: NAVEGADOR=<caminho do executável> npm run test:navegador
// Opcional: CAPTURAS=<pasta> guarda imagens da janela da extensão; SEM_JANELA=1 roda sem abrir janela.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const executavel = process.env.NAVEGADOR;
if (!executavel) {
  console.error('Defina NAVEGADOR com o caminho do Brave, Chrome ou outro Chromium.');
  process.exit(2);
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const pedidos = {};
const servidor = createServer((req, res) => {
  const nome = req.url.slice(1);
  pedidos[nome] = (pedidos[nome] ?? 0) + 1;
  const som = nome === 'som' ? '<script>const c=new AudioContext(),o=c.createOscillator(),g=c.createGain();g.gain.value=.002;o.frequency.value=60;o.connect(g).connect(c.destination);o.start()</script>' : '';
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(`<!doctype html><title>pagina ${nome}</title>${nome}${som}`);
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const porta = servidor.address().port;
const pagina = (nome, host = '127.0.0.1') => `http://${host}:${porta}/${nome}`;

const perfil = mkdtempSync(join(tmpdir(), 'tabnap-'));
const navegador = spawn(executavel, [
  `--user-data-dir=${perfil}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run',
  '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--window-size=1000,700',
  ...(process.env.SEM_JANELA ? ['--headless=new'] : []), 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });

// Protocolo de depuração por canal próprio: mensagens JSON separadas por byte nulo.
let sequencia = 0;
let resto = '';
const pendentes = new Map();
navegador.stdio[4].setEncoding('utf8').on('data', (dados) => {
  const partes = (resto + dados).split('\0');
  resto = partes.pop();
  for (const parte of partes) {
    const m = JSON.parse(parte);
    const p = pendentes.get(m.id);
    if (!p) continue;
    pendentes.delete(m.id);
    if (m.error) p.falha(new Error(m.error.message));
    else p.ok(m.result);
  }
});
const cdp = (method, params = {}, sessionId) => new Promise((ok, falha) => {
  const id = ++sequencia;
  pendentes.set(id, { ok, falha });
  navegador.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  setTimeout(() => { if (pendentes.delete(id)) falha(new Error(`sem resposta: ${method}`)); }, 15000).unref();
});
const conectar = async (targetId) => (await cdp('Target.attachToTarget', { targetId, flatten: true })).sessionId;
const achar = async (teste, prazo = 8000) => {
  for (const fim = Date.now() + prazo; Date.now() < fim; await espera(200)) {
    const alvo = (await cdp('Target.getTargets')).targetInfos.find(teste);
    if (alvo) return alvo;
  }
  throw new Error('alvo não encontrado');
};
const executar = async (sessao, expression) => {
  const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessao);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};

const resultados = [];
const conferir = (nome, ok, detalhe = '') => {
  resultados.push(ok);
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${nome}${detalhe ? ` (${detalhe})` : ''}`);
};

try {
  await espera(2000);
  const { id } = await cdp('Extensions.loadUnpacked', { path: fileURLToPath(new URL('../extensao', import.meta.url)) });
  const ehServico = (t) => t.type === 'service_worker' && t.url.includes(id);
  // Uma página da própria extensão serve de controle e não mantém o serviço acordado.
  await achar(ehServico);
  const { targetId: alvoControle } = await cdp('Target.createTarget', { url: `chrome-extension://${id}/janela.html`, newWindow: true, background: true });
  const controle = await conectar(alvoControle);
  // Em computador ocupado, a janela demora a abrir.
  const janelaPronta = async () => {
    for (let i = 0; i < 60; i++, await espera(250)) if (await executar(controle, `Boolean(globalThis.chrome?.storage?.local) && document.getElementById('naoVistaSeg')?.value !== ''`).catch(() => false)) return;
    throw new Error('a janela da extensão não abriu');
  };
  await janelaPronta();
  const js = (corpo) => executar(controle, `(async () => { ${corpo} })()`);

  await js(`await chrome.storage.local.set({ config: { naoVistaSeg: 5, vistaMin: 1, excluidos: ['localhost'] } })`);
  await cdp('Page.reload', {}, controle);
  await espera(300);
  await janelaPronta();
  const janela = await js(`return (await chrome.tabs.query({})).find((t) => t.url === 'about:blank').windowId`);
  // O identificador da aba pode mudar quando ela dorme; por isso as abas são localizadas pela página.
  const criar = async (nome, extra = {}, host) => {
    await js(`await chrome.tabs.create(${JSON.stringify({ windowId: janela, url: pagina(nome, host), active: false, ...extra })})`);
    return nome;
  };
  const mapa = async () => new Map((await js(`return (await chrome.tabs.query({})).map((t) => ({ id: t.id, url: t.url, titulo: t.title, dormindo: t.discarded, ativa: t.active, som: t.audible }))`))
    .map((t) => [t.url.startsWith('http') ? new URL(t.url).pathname.slice(1) : t.id, t]));
  const idDe = async (nome) => (await mapa()).get(nome).id;

  const vista = await criar('vista', { active: true });
  await espera(1000);
  const base = await criar('base', { active: true });
  const saiuDaVista = Date.now();
  const som = await criar('som');
  const fixada = await criar('fixada', { pinned: true });
  const excluida = await criar('excluida', {}, 'localhost');
  const fila = await Promise.all(Array.from({ length: 10 }, (_, i) => criar(`fila${i}`)));
  const criadas = Date.now();

  let abas;
  let primeira = null;
  for (const fim = criadas + 60000; Date.now() < fim; await espera(500)) {
    abas = await mapa();
    const n = fila.filter((i) => abas.get(i)?.dormindo).length;
    if (n && !primeira) primeira = Date.now() - criadas;
    if (n === fila.length) break;
  }
  conferir('10 abas em 2º plano dormem em até 60 s', fila.every((i) => abas.get(i)?.dormindo), `primeira em ${(primeira / 1000).toFixed(1)} s, todas em ${((Date.now() - criadas) / 1000).toFixed(1)} s`);
  conferir('títulos preservados', fila.every((i, n) => abas.get(i)?.titulo === `pagina fila${n}`));

  const antesClique = pedidos.fila0;
  await js(`await chrome.tabs.update(${await idDe(fila[0])}, { active: true })`);
  await espera(1500);
  conferir('ativar uma aba dormindo a recarrega', pedidos.fila0 === antesClique + 1 && !(await mapa()).get(fila[0]).dormindo, `${pedidos.fila0 - antesClique} pedido novo`);

  // Abre uma aba ligada à vizinha e a fecha: o navegador escolhe a vizinha sozinho.
  const antesFechar = pedidos.fila5;
  await js(`const t = await chrome.tabs.get(${await idDe(fila[5])});
    const n = await chrome.tabs.create({ windowId: t.windowId, url: 'about:blank', index: t.index + 1, openerTabId: t.id, active: true });
    await new Promise((r) => setTimeout(r, 500)); await chrome.tabs.remove(n.id);`);
  await espera(1500);
  abas = await mapa();
  conferir('fechar a aba ativa acorda a vizinha', abas.get(fila[5]).ativa && !abas.get(fila[5]).dormindo && pedidos.fila5 === antesFechar + 1,
    `ativa: ${[...abas].filter(([, a]) => a.ativa).map(([n]) => n)}; ${pedidos.fila5 - antesFechar} pedido novo`);
  await js(`await chrome.tabs.update(${await idDe(base)}, { active: true })`);

  if (process.env.CAPTURAS) {
    for (const tema of ['light', 'dark']) {
      await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema }] }, controle);
      await cdp('Emulation.setDeviceMetricsOverride', { width: 340, height: 580, deviceScaleFactor: 2, mobile: false }, controle);
      const { data } = await cdp('Page.captureScreenshot', { format: 'png' }, controle);
      writeFileSync(join(process.env.CAPTURAS, `janela-${tema}.png`), Buffer.from(data, 'base64'));
    }
  }
  const textoContagem = await js(`return document.getElementById('contagem').textContent`);
  abas = await mapa();
  const dormindo = [...abas.values()].filter((a) => a.dormindo).length;
  conferir('contagem da janela', textoContagem.startsWith(`${dormindo} aba`) && textoContagem.includes(`${abas.size - dormindo} acordada`), textoContagem);

  await espera(Math.max(0, saiuDaVista + 40000 - Date.now()));
  conferir('aba já vista continua acordada aos 40 s', !(await mapa()).get(vista).dormindo);
  for (const fim = saiuDaVista + 90000; Date.now() < fim; await espera(500)) {
    abas = await mapa();
    if (abas.get(vista).dormindo) break;
  }
  conferir('aba já vista dorme depois de 1 min', abas.get(vista).dormindo, `${((Date.now() - saiuDaVista) / 1000).toFixed(1)} s`);
  conferir('aba com som fica acordada', !abas.get(som).dormindo && abas.get(som).som);
  conferir('aba fixada fica acordada', !abas.get(fixada).dormindo);
  conferir('site excluído fica acordado', !abas.get(excluida).dormindo);
  conferir('aba ativa fica acordada', !abas.get(base).dormindo);

  await js(`document.getElementById('dormirOutras').click(); await new Promise((r) => setTimeout(r, 1500));`);
  abas = await mapa();
  conferir('botão põe as outras para dormir e respeita as proteções',
    abas.get(fila[0]).dormindo && abas.get(fila[5]).dormindo && !abas.get(som).dormindo && !abas.get(fixada).dormindo && !abas.get(excluida).dormindo && !abas.get(base).dormindo,
    await js(`return document.getElementById('aviso').textContent`));

  const digitar = (campo, valor) => js(`const c = document.getElementById('${campo}'); c.value = '${valor}'; c.dispatchEvent(new Event('change')); await new Promise((r) => setTimeout(r, 200));
    return [c.value, document.getElementById('aviso').textContent, (await chrome.storage.local.get('config')).config.${campo}]`);
  conferir('valor fora do limite volta ao anterior', JSON.stringify(await digitar('naoVistaSeg', '4')) === JSON.stringify(['5', 'Use de 5 a 600 segundos', 5]));
  conferir('valor válido é salvo na hora', JSON.stringify(await digitar('vistaMin', '3')) === JSON.stringify(['3', '', 3]));

  // Digita e fecha a janela sem sair do campo, como quem clica fora dela.
  const { targetId: outra } = await cdp('Target.createTarget', { url: `chrome-extension://${id}/janela.html`, newWindow: true });
  const s = await conectar(outra);
  await espera(800);
  // Sem isso, com a tela bloqueada a página conta como oculta e os temporizadores atrasam.
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }, s);
  await executar(s, `const c = document.getElementById('vistaMin'); c.focus(); c.select()`);
  await cdp('Input.insertText', { text: '45' }, s);
  await espera(800);
  await cdp('Target.closeTarget', { targetId: outra });
  await espera(300);
  conferir('valor digitado é salvo mesmo fechando a janela', (await js(`return (await chrome.storage.local.get('config')).config.vistaMin`)) === 45);
  await js(`await chrome.storage.local.set({ config: { excluidos: ['a.com', 'b.com', 'c.com'] } })`);
  await cdp('Page.reload', {}, controle);
  await espera(300);
  await janelaPronta();
  conferir('remover um site mantém o foco na lista', await js(`document.querySelector('details').open = true; document.querySelectorAll('#lista button')[1].click();
    await new Promise((r) => setTimeout(r, 300)); return document.activeElement.getAttribute('aria-label')`) === 'Remover c.com');
  conferir('desligada, o botão de dormir agora fica desativado', await js(`document.getElementById('ligada').click(); await new Promise((r) => setTimeout(r, 300)); return document.getElementById('dormirOutras').disabled`));
  conferir('retomar vídeos vem desligada e sem acesso ao YouTube', await js(`return !document.getElementById('retomarVideos').checked && !(await chrome.permissions.getAll()).origins.length`));
  console.log(`info  divisão de tela informada pelo navegador: ${await js(`return 'splitViewId' in (await chrome.tabs.query({}))[0]`)}`);
} catch (erro) {
  conferir(`execução interrompida: ${erro.message}`, false);
} finally {
  await cdp('Browser.close').catch(() => navegador.kill());
  servidor.closeAllConnections();
  servidor.close();
  await espera(1500);
  try {
    rmSync(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch {
    console.log(`info  pasta temporária não apagada: ${perfil}`);
  }
}
console.log(`${resultados.filter(Boolean).length} de ${resultados.length} cenários ok`);
process.exit(resultados.every(Boolean) ? 0 : 1);
