// Antes de uma aba do YouTube dormir: guarda o ponto do vídeo no endereço, para retomar dali,
// e escurece o ícone. Ao acordar, a página recarrega e o ícone normal volta sozinho.
// Só funciona se a pessoa ligar a opção, que é a própria permissão do navegador.
export const PERMISSAO = { permissions: ['scripting'], origins: ['https://www.youtube.com/*'] };

const ESPERA = 10_000; // página pesada em 2º plano chega a levar alguns segundos

// O anel tracejado imita o sinal do navegador, que só aparece quando é ele que põe a aba para dormir.
export const ICONE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14.5" fill="none" stroke="#8a8d98" stroke-width="2.4" stroke-dasharray="5 4.1"/><g opacity=".6"><rect x="7" y="10" width="18" height="12.6" rx="3.6" fill="#b0444c"/><path d="M14 13v6.6l5.6-3.3z" fill="#fff"/></g></svg>')}`;

export function ehYouTube(url) {
  try {
    return new URL(url).origin === 'https://www.youtube.com';
  } catch {
    return false;
  }
}

// As três funções seguintes vão sozinhas para a página: não podem usar nada de fora delas.
export function anotarPonto() {
  const url = new URL(location.href);
  const video = document.querySelector('video.html5-main-video');
  if (url.pathname !== '/watch' || !video || !Number.isFinite(video.duration)) return;
  if (document.querySelector('.ad-showing') || document.querySelector('.ytp-time-display.ytp-live')) return;
  if (video.ended) url.searchParams.delete('t');
  else if (video.currentTime >= 1) url.searchParams.set('t', `${Math.floor(video.currentTime)}s`);
  else return;
  history.replaceState(history.state, '', url.href);
}

export function escurecerIcone(icone) {
  if (document.getElementById('tabnap-icone')) return;
  for (const link of document.querySelectorAll('link[rel~="icon"]')) {
    link.dataset.tabnapRel = link.rel;
    link.rel = 'tabnap';
  }
  document.head.append(Object.assign(document.createElement('link'), { id: 'tabnap-icone', rel: 'icon', href: icone }));
}

export function restaurarIcone() {
  document.getElementById('tabnap-icone')?.remove();
  for (const link of document.querySelectorAll('link[data-tabnap-rel]')) {
    link.rel = link.dataset.tabnapRel;
    delete link.dataset.tabnapRel;
  }
}

const pausa = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

// Sem injectImmediately, o navegador esperaria a página terminar de carregar.
const rodar = (api, id, func, args = []) => api.scripting.executeScript({ target: { tabId: id }, func, args, injectImmediately: true });

async function preparar(api, { id, status }) {
  await rodar(api, id, anotarPonto);
  await rodar(api, id, escurecerIcone, [ICONE]);
  if (status !== 'complete') return; // o ícone só troca na barra depois que a página carrega
  // O navegador leva um instante para trocar o ícone na barra; se a aba dormir antes, fica o antigo.
  for (let i = 0; i < ESPERA / 100 && !(await api.tabs.get(id)).favIconUrl?.startsWith('data:'); i++) await pausa(100);
}

async function noYouTube(api, abas, tarefa) {
  const alvos = abas.filter((aba) => ehYouTube(aba.url));
  if (!alvos.length || !(await api.permissions.contains(PERMISSAO))) return;
  // Nunca falha nem prende a fila: página de erro, travada ou recém-fechada dorme do mesmo jeito.
  let prazo;
  const limite = new Promise((ok) => { prazo = setTimeout(ok, ESPERA); });
  await Promise.race([Promise.allSettled(alvos.map(tarefa)), limite]);
  clearTimeout(prazo);
}

export const prepararAbas = (api, abas) => noYouTube(api, abas, (aba) => preparar(api, aba));

export const desfazerPreparo = (api, abas) =>
  noYouTube(api, abas, (aba) => rodar(api, aba.id, restaurarIcone));
