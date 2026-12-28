// Funções puras: recebem as abas, o estado e a hora, e não falam com o navegador.
import { hostDe } from './config.js';

const LIMITE_CARREGAMENTO = 60_000;

const dorme = (aba) => aba.discarded || aba.status === 'unloaded';

export function excluido(host, lista) {
  return lista.some((dominio) => host === dominio || host.endsWith(`.${dominio}`));
}

export function visiveis(abas) {
  const ids = new Set();
  const divididas = new Set();
  const divisao = (a) => (a.splitViewId === undefined || a.splitViewId === -1 ? null : `${a.windowId}:${a.splitViewId}`);
  for (const a of abas) {
    if (!a.active) continue;
    ids.add(a.id);
    if (divisao(a)) divididas.add(divisao(a));
  }
  for (const a of abas) if (divididas.has(divisao(a))) ids.add(a.id);
  return ids;
}

// A aba que o navegador costuma abrir quando a atual é fechada: a da direita ou, na última, a da esquerda.
export function proximas(abas) {
  const idsVisiveis = visiveis(abas);
  const ids = new Set();
  for (const janela of new Set(abas.map((a) => a.windowId))) {
    const daJanela = abas.filter((a) => a.windowId === janela).sort((a, b) => a.index - b.index);
    const ultimaVisivel = daJanela.findLastIndex((a) => idsVisiveis.has(a.id));
    if (ultimaVisivel === -1) continue;
    const proxima = daJanela[ultimaVisivel + 1] ?? daJanela.findLast((a) => !idsVisiveis.has(a.id));
    if (proxima) ids.add(proxima.id);
  }
  return ids;
}

export const poupadas = (abas, config) => new Set([...visiveis(abas), ...(config.manterProxima ? proximas(abas) : [])]);

// O descarte pedido por uma extensão não confere nada disso no navegador.
export function protecao(aba, config, idsVisiveis) {
  if (aba.active || idsVisiveis.has(aba.id)) return 'visivel';
  if (aba.autoDiscardable === false) return 'extensao';
  const host = hostDe(aba.url);
  if (!host) return 'pagina';
  if (/\.pdf$/i.test(new URL(aba.url).pathname)) return 'pdf';
  if (aba.audible) return 'som';
  if (aba.pinned && config.pouparFixadas) return 'fixada';
  if (excluido(host, config.excluidos)) return 'site';
  return null;
}

// Registro: { vista, desde, criadaEm, som, dormindo, tentarApos? }
// 'desde' é o início da contagem; null quando a aba está visível, dormindo ou carregando.
export function sincronizar(abas, registros, { agora, ativadas = [], iniciando = false }) {
  const idsVisiveis = visiveis(abas);
  const novos = {};
  for (const aba of abas) {
    const anterior = iniciando ? undefined : registros[aba.id];
    const r = anterior ? { ...anterior } : { vista: iniciando, desde: null, criadaEm: agora };
    const passou = ativadas.includes(aba.id);
    const acordou = Boolean(anterior?.dormindo) && !dorme(aba);
    const calou = Boolean(anterior?.som) && !aba.audible;

    if (idsVisiveis.has(aba.id) || passou || acordou) r.vista = true;
    if (idsVisiveis.has(aba.id) || dorme(aba)) r.desde = null;
    else if (passou || acordou || calou) r.desde = agora;
    else if (r.desde === null && (r.vista || aba.status === 'complete')) r.desde = agora;

    r.som = Boolean(aba.audible);
    r.dormindo = dorme(aba);
    novos[aba.id] = r;
  }
  return novos;
}

export function avaliar(aba, registro, config, idsVisiveis, agora) {
  if (dorme(aba)) return { acao: 'nada' };
  const motivo = protecao(aba, config, idsVisiveis);
  if (motivo) return { acao: 'protegida', motivo };
  const inicio = registro.desde ?? registro.criadaEm + LIMITE_CARREGAMENTO;
  const prazo = registro.vista ? config.vistaMin * 60_000 : config.naoVistaSeg * 1000;
  const ate = Math.max(inicio + prazo, registro.tentarApos ?? 0);
  return agora >= ate ? { acao: 'dormir' } : { acao: 'esperar', ate };
}
