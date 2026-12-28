import { LIMITES, hostDe, normalizar, validarTempo } from './config.js';
import { excluido } from './regras.js';
import { contagem, foramDormir, foraDoLimite, semSite } from './textos.js';
import { PERMISSAO } from './youtube.js';

const $ = (id) => document.getElementById(id);
const ler = async () => normalizar((await chrome.storage.local.get('config')).config);
const CHAVES = ['pouparFixadas', 'manterProxima'];
let config = await ler();
let host = null;

async function salvar(parcial) {
  config = { ...(await ler()), ...parcial };
  await chrome.storage.local.set({ config });
}

async function mudar(parcial) {
  await salvar(parcial);
  desenhar();
}

function desenhar() {
  $('ligada').checked = config.ligada;
  $('estado').textContent = config.ligada ? 'ligada' : 'desligada';
  $('dormirOutras').disabled = !config.ligada;
  for (const campo of CHAVES) $(campo).checked = config[campo];
  for (const campo of Object.keys(LIMITES)) $(campo).value = config[campo];

  $('site').textContent = host ?? 'Esta página não dorme';
  $('alternarSite').disabled = !host;
  $('alternarSite').textContent = host && excluido(host, config.excluidos) ? 'Voltar a dormir neste site' : 'Nunca dormir neste site';

  $('total').textContent = config.excluidos.length;
  $('lista').replaceChildren(...config.excluidos.map((dominio, posicao) => {
    const nome = document.createElement('span');
    nome.textContent = dominio;
    const remover = document.createElement('button');
    remover.type = 'button';
    remover.textContent = 'Remover';
    remover.setAttribute('aria-label', `Remover ${dominio}`);
    remover.addEventListener('click', async () => {
      await mudar({ excluidos: config.excluidos.filter((d) => d !== dominio) });
      // Quem usa o teclado continua no item seguinte, e não no começo da janela.
      const botoes = [...$('lista').querySelectorAll('button')];
      (botoes[posicao] ?? botoes.at(-1) ?? document.querySelector('summary')).focus();
    });
    const item = document.createElement('li');
    item.append(nome, remover);
    return item;
  }));
}

async function contar() {
  const abas = await chrome.tabs.query({});
  const dormindo = abas.filter((a) => a.discarded || a.status === 'unloaded').length;
  $('contagem').textContent = contagem(dormindo, abas.length - dormindo);
}

$('ligada').addEventListener('change', (e) => mudar({ ligada: e.target.checked }));
for (const campo of CHAVES) $(campo).addEventListener('change', (e) => mudar({ [campo]: e.target.checked }));
// A chave é a própria permissão: a janela pode fechar durante o pedido e nada se perde.
const mostrarRetomar = async () => { $('retomarVideos').checked = await chrome.permissions.contains(PERMISSAO); };
$('retomarVideos').addEventListener('change', async (e) => {
  try {
    await chrome.permissions[e.target.checked ? 'request' : 'remove'](PERMISSAO);
  } finally {
    mostrarRetomar();
  }
});
for (const [campo, [min, max]] of Object.entries(LIMITES)) {
  $(campo).min = min;
  $(campo).max = max;
  // Salva enquanto se digita, porque clicar fora fecha a janela antes de o campo avisar a mudança.
  // A pausa evita que "120" passe por "1" no caminho.
  let pausa;
  $(campo).addEventListener('input', (e) => {
    clearTimeout(pausa);
    const valor = validarTempo(campo, e.target.value);
    if (valor !== null) pausa = setTimeout(() => salvar({ [campo]: valor }), 400);
  });
  $(campo).addEventListener('change', (e) => {
    clearTimeout(pausa);
    const valor = validarTempo(campo, e.target.value);
    $('aviso').textContent = valor === null ? foraDoLimite(campo) : '';
    if (valor === null) desenhar();
    else mudar({ [campo]: valor });
  });
}
$('alternarSite').addEventListener('click', () => {
  const lista = config.excluidos;
  mudar({ excluidos: excluido(host, lista) ? semSite(host, lista) : [...lista, host] });
});
$('dormirOutras').addEventListener('click', async () => {
  $('dormirOutras').disabled = true;
  try {
    const { dormiram } = await chrome.runtime.sendMessage({ tipo: 'dormirOutras' });
    $('aviso').textContent = foramDormir(dormiram);
  } finally {
    $('dormirOutras').disabled = !config.ligada;
  }
  contar();
});
for (const evento of ['onCreated', 'onRemoved', 'onUpdated', 'onReplaced']) chrome.tabs[evento].addListener(contar);

const [atual] = await chrome.tabs.query({ active: true, currentWindow: true });
host = hostDe(atual?.url);
desenhar();
mostrarRetomar();
contar();
