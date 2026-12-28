import { normalizar } from './config.js';
import { avaliar, poupadas, protecao, proximas, sincronizar } from './regras.js';
import { desfazerPreparo, prepararAbas } from './youtube.js';

const ALARME = 'tabnap';
const NOVA_TENTATIVA = 60_000;
const PAUSA_PROXIMA = 1500; // quem passa rápido por várias abas não acorda uma a cada passo
const MUDANCAS = ['status', 'audible', 'pinned', 'url', 'discarded', 'autoDiscardable', 'splitViewId'];

export function criarServico(api, agora = Date.now) {
  let fila = Promise.resolve();
  let agendada = null; // execução ainda não iniciada, que absorve os eventos seguintes
  let sobras = null; // pedido de uma execução que falhou, para não perder visitas nem trocas

  let esperaProxima;

  const naFila = (tarefa) => {
    const resultado = fila.then(tarefa);
    fila = resultado.catch(() => {});
    return resultado;
  };

  const lerConfig = async () => normalizar((await api.storage.local.get('config')).config);

  // Confere tudo de novo no estado atual: o usuário pode ter acabado de chegar na aba ou mudado a configuração.
  async function descartar(id) {
    try {
      const config = await lerConfig();
      const abas = await api.tabs.query({});
      const aba = abas.find((a) => a.id === id);
      if (!config.ligada || !aba || aba.discarded || protecao(aba, config, poupadas(abas, config))) return 'mudou';
      if (agendada?.pedido.ativadas.includes(id)) return 'mudou';
      return (await api.tabs.discard(id)) ? 'dormiu' : 'falhou';
    } catch {
      return 'falhou';
    }
  }

  const proximasDormindo = (abas, config) => {
    if (!config.ligada || !config.manterProxima) return [];
    const ids = proximas(abas);
    return abas.filter((a) => ids.has(a.id) && a.discarded);
  };

  async function acordarProximas() {
    const alvos = proximasDormindo(await api.tabs.query({}), await lerConfig());
    await Promise.allSettled(alvos.map((a) => api.tabs.reload(a.id)));
  }

  async function executar({ ativadas, iniciando, trocas }) {
    const config = await lerConfig();
    await api.action.setBadgeText({ text: config.ligada ? '' : 'OFF' });
    const sessao = await api.storage.session.get(['registros', 'iniciado']);
    const anteriores = sessao.registros ?? {};
    for (const [novo, antigo] of trocas) {
      if (!anteriores[antigo]) continue;
      anteriores[novo] = anteriores[antigo];
      delete anteriores[antigo];
    }
    const abas = await api.tabs.query({});
    const instante = agora();
    const registros = sincronizar(abas, anteriores, { agora: instante, ativadas, iniciando: iniciando || !sessao.iniciado });
    await api.storage.session.set({ registros, iniciado: true });

    const idsPoupados = poupadas(abas, config);
    let proximo = Infinity;
    let falhou = false;
    const prontas = [];
    for (const aba of config.ligada ? abas : []) {
      const decisao = avaliar(aba, registros[aba.id], config, idsPoupados, instante);
      if (decisao.acao === 'esperar') proximo = Math.min(proximo, decisao.ate);
      if (decisao.acao === 'dormir') prontas.push(aba);
    }
    const acordadas = [];
    await prepararAbas(api, prontas);
    for (const aba of prontas) {
      const resultado = await descartar(aba.id);
      if (resultado !== 'dormiu') acordadas.push(aba);
      if (resultado === 'falhou') {
        registros[aba.id].tentarApos = instante + NOVA_TENTATIVA;
        proximo = Math.min(proximo, instante + NOVA_TENTATIVA);
        falhou = true;
      }
    }
    await desfazerPreparo(api, acordadas);
    if (falhou) await api.storage.session.set({ registros });
    clearTimeout(esperaProxima);
    if (proximasDormindo(abas, config).length) esperaProxima = setTimeout(() => naFila(acordarProximas), PAUSA_PROXIMA);
    if (proximo === Infinity) await api.alarms.clear(ALARME);
    else await api.alarms.create(ALARME, { when: proximo });
  }

  function processar({ ativadas = [], iniciando = false, trocas = [] } = {}) {
    if (!agendada) {
      const pedido = { ativadas: [], iniciando: false, trocas: [] };
      agendada = { pedido };
      agendada.promessa = naFila(async () => {
        agendada = null;
        if (sobras) {
          pedido.ativadas.unshift(...sobras.ativadas);
          pedido.trocas.unshift(...sobras.trocas);
          pedido.iniciando ||= sobras.iniciando;
          sobras = null;
        }
        try {
          await executar(pedido);
        } catch (erro) {
          sobras = pedido;
          await api.alarms.create(ALARME, { when: agora() + NOVA_TENTATIVA });
          throw erro;
        }
      });
    }
    const { pedido, promessa } = agendada;
    pedido.ativadas.push(...ativadas);
    pedido.trocas.push(...trocas);
    pedido.iniciando ||= iniciando;
    return promessa;
  }

  const dormirOutras = () => naFila(async () => {
    const config = await lerConfig();
    const abas = await api.tabs.query({});
    const idsPoupados = poupadas(abas, config);
    const prontas = config.ligada
      ? abas.filter((aba) => !aba.discarded && aba.status !== 'unloaded' && !protecao(aba, config, idsPoupados))
      : [];
    await prepararAbas(api, prontas);
    const acordadas = [];
    for (const aba of prontas) {
      if ((await descartar(aba.id)) !== 'dormiu') acordadas.push(aba);
    }
    await desfazerPreparo(api, acordadas);
    return prontas.length - acordadas.length;
  });

  function ligar() {
    const reagir = (opcoes) => { processar(opcoes).catch((erro) => console.warn('TabNap:', erro.message)); };
    api.tabs.onCreated.addListener(() => reagir());
    api.tabs.onRemoved.addListener(() => reagir());
    api.tabs.onAttached.addListener(() => reagir());
    api.tabs.onMoved.addListener(() => reagir());
    api.tabs.onActivated.addListener(({ tabId }) => reagir({ ativadas: [tabId] }));
    api.tabs.onReplaced.addListener((novo, antigo) => reagir({ trocas: [[novo, antigo]] }));
    api.tabs.onUpdated.addListener((_id, mudanca) => {
      if (MUDANCAS.some((campo) => campo in mudanca)) reagir();
    });
    api.alarms.onAlarm.addListener(() => reagir());
    api.storage.onChanged.addListener((mudancas, area) => {
      if (area === 'local' && mudancas.config) reagir();
    });
    api.runtime.onStartup.addListener(() => reagir({ iniciando: true }));
    api.runtime.onInstalled.addListener(() => reagir());
    api.runtime.onMessage.addListener((mensagem, _remetente, responder) => {
      if (mensagem?.tipo !== 'dormirOutras') return undefined;
      dormirOutras().then((dormiram) => responder({ dormiram }), () => responder({ dormiram: 0 }));
      return true; // a resposta vem depois
    });
  }

  return { ligar, processar, dormirOutras };
}
