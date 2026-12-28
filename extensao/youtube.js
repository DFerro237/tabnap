// Guarda o ponto do vídeo no endereço da aba, para o YouTube retomar dali quando ela acordar.
// Só funciona se a pessoa ligar a opção, que é a própria permissão do navegador.
export const PERMISSAO = { permissions: ['scripting'], origins: ['https://www.youtube.com/*'] };

const ESPERA = 10_000; // página pesada em 2º plano chega a levar alguns segundos

export function ehVideo(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return u.origin === 'https://www.youtube.com' && u.pathname === '/watch' && u.searchParams.has('v');
}

// Vai sozinha para a página: não pode usar nada de fora dela.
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

// Nunca falha nem prende a fila: sem o ponto, a aba dorme do mesmo jeito.
async function guardar(api, aba) {
  let prazo;
  try {
    await Promise.race([
      api.scripting.executeScript({ target: { tabId: aba.id }, func: anotarPonto }),
      new Promise((ok) => { prazo = setTimeout(ok, ESPERA); }),
    ]);
  } catch {
    // Página de erro ou aba que acabou de fechar.
  } finally {
    clearTimeout(prazo);
  }
}

export async function guardarPontos(api, abas) {
  const videos = abas.filter((aba) => ehVideo(aba.url));
  if (!videos.length || !(await api.permissions.contains(PERMISSAO))) return;
  await Promise.all(videos.map((aba) => guardar(api, aba)));
}
