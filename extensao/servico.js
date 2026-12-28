import { normalizar } from './config.js';
import { avaliar, protecao, sincronizar, visiveis } from './regras.js';

const ALARME = 'tabnap';
const NOVA_TENTATIVA = 60_000;
const MUDANCAS = ['status', 'audible', 'pinned', 'url', 'discarded', 'autoDiscardable', 'splitViewId'];

export function criarServico(api, agora = Date.now) {
  let fila = Promise.resolve();
  let agendada = null; // execução ainda não iniciada, que absorve os eventos seguintes

  const naFila = (tarefa) => {
    const resultado = fila.then(tarefa);
    fila = resultado.catch(() => {});
    return resultado;
  };

  const lerConfig = async () => normalizar((await api.storage.local.get('config')).config);

  // Confere tudo de novo com a aba no estado atual: o usuário pode ter acabado de chegar nela.
  async function descartar(id, config, idsVisiveis) {
    try {
      const aba = await api.tabs.get(id);
      if (aba.discarded || protecao(aba, config, idsVisiveis)) return 'mudou';
      return (await api.tabs.discard(id)) ? 'dormiu' : 'falhou';
    } catch {
      return 'falhou';
    }
  }

  async function executar({ ativadas, iniciando, trocas }) {
    const config = await lerConfig();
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

    const idsVisiveis = visiveis(abas);
    let proximo = Infinity;
    let falhou = false;
    for (const aba of config.ligada ? abas : []) {
      const decisao = avaliar(aba, registros[aba.id], config, idsVisiveis, instante);
      if (decisao.acao === 'esperar') proximo = Math.min(proximo, decisao.ate);
      if (decisao.acao !== 'dormir') continue;
      if ((await descartar(aba.id, config, idsVisiveis)) === 'falhou') {
        registros[aba.id].tentarApos = instante + NOVA_TENTATIVA;
        proximo = Math.min(proximo, instante + NOVA_TENTATIVA);
        falhou = true;
      }
    }
    if (falhou) await api.storage.session.set({ registros });
    if (proximo === Infinity) await api.alarms.clear(ALARME);
    else await api.alarms.create(ALARME, { when: proximo });
  }

  function processar({ ativadas = [], iniciando = false, trocas = [] } = {}) {
    if (!agendada) {
      const pedido = { ativadas: [], iniciando: false, trocas: [] };
      agendada = { pedido };
      agendada.promessa = naFila(() => {
        agendada = null;
        return executar(pedido);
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
    const idsVisiveis = visiveis(abas);
    let dormiram = 0;
    for (const aba of abas) {
      if (aba.discarded || aba.status === 'unloaded' || protecao(aba, config, idsVisiveis)) continue;
      if ((await descartar(aba.id, config, idsVisiveis)) === 'dormiu') dormiram++;
    }
    return dormiram;
  });

  function ligar() {
    const reagir = (opcoes) => { processar(opcoes).catch((erro) => console.warn('TabNap:', erro.message)); };
    api.tabs.onCreated.addListener(() => reagir());
    api.tabs.onRemoved.addListener(() => reagir());
    api.tabs.onAttached.addListener(() => reagir());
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
