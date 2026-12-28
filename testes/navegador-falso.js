// Imita em memória a parte da API do navegador que o serviço usa.
const evento = () => {
  const ouvintes = [];
  return { addListener: (f) => ouvintes.push(f), disparar: (...a) => ouvintes.map((f) => f(...a)), ouvintes };
};

const area = (dados, aoMudar) => ({
  dados,
  async get(chave) {
    const chaves = [chave].flat();
    return structuredClone(Object.fromEntries(chaves.filter((c) => c in dados).map((c) => [c, dados[c]])));
  },
  async set(novo) {
    const mudancas = {};
    for (const [c, v] of Object.entries(structuredClone(novo))) {
      mudancas[c] = { oldValue: dados[c], newValue: v };
      dados[c] = v;
    }
    aoMudar?.(mudancas);
  },
});

export function navegadorFalso() {
  const n = { agora: 0, abas: [], descartadas: [], alarme: null, falhar: new Set(), semEfeito: new Set(), aoConsultar: null, consultas: 0, permitido: false, anotadas: [], escurecidas: [], recarregadas: [], iconePreso: false, aoAnotar: null };
  const eventos = ['onCreated', 'onActivated', 'onUpdated', 'onRemoved', 'onReplaced', 'onAttached', 'onMoved'];
  const armazenamentoMudou = evento();

  const montar = () => ({
    tabs: {
      ...Object.fromEntries(eventos.map((e) => [e, evento()])),
      query: async () => { n.aoConsultar?.(++n.consultas); return structuredClone(n.abas); },
      reload: async (id) => {
        n.recarregadas.push(id);
        Object.assign(n.abas.find((a) => a.id === id), { discarded: false, status: 'complete' });
      },
      get: async (id) => structuredClone(n.abas.find((a) => a.id === id)),
      discard: async (id) => {
        if (n.falhar.has(id)) throw new Error('falhou');
        if (n.semEfeito.has(id)) return undefined;
        const a = n.abas.find((x) => x.id === id);
        if (!a) throw new Error(`No tab with id: ${id}.`);
        a.discarded = true;
        n.descartadas.push(id);
        return structuredClone(a);
      },
    },
    alarms: {
      onAlarm: evento(),
      create: async (nome, { when }) => { n.alarme = { nome, when }; n.alarmesCriados = (n.alarmesCriados ?? 0) + 1; },
      clear: async () => { n.alarme = null; return true; },
    },
    storage: {
      local: area(n.local, (m) => armazenamentoMudou.disparar(m, 'local')),
      session: area(n.sessao),
      onChanged: armazenamentoMudou,
    },
    action: { setBadgeText: async ({ text }) => { n.selo = text; } },
    permissions: { contains: async () => n.permitido },
    scripting: {
      executeScript: async ({ target: { tabId }, func, args = [], injectImmediately }) => {
        if (!injectImmediately) throw new Error('esperaria a página terminar de carregar');
        if (func.name === 'anotarPonto') { n.anotadas.push(tabId); return n.aoAnotar?.(tabId); }
        const a = n.abas.find((x) => x.id === tabId);
        if (func.name === 'escurecerIcone') { n.escurecidas.push(tabId); if (!n.iconePreso) a.favIconUrl = args[0]; }
        if (func.name === 'restaurarIcone') a.favIconUrl = 'normal';
        return undefined;
      },
    },
    runtime: { onStartup: evento(), onInstalled: evento(), onMessage: evento() },
  });
  n.local = {};
  n.sessao = {};
  n.api = montar();
  // O navegador encerra o serviço ocioso: os ouvintes somem, o armazenamento fica.
  n.reiniciarServico = () => { armazenamentoMudou.ouvintes.length = 0; n.api = montar(); return n.api; };

  n.aba = (id, extra = {}) => {
    const a = {
      id, index: n.abas.length, windowId: 1, active: false, status: 'complete', url: `https://site${id}.com/segredo`, title: `Título ${id}`,
      audible: false, pinned: false, discarded: false, autoDiscardable: true, ...extra,
    };
    n.abas.push(a);
    return a;
  };
  n.ativar = (id) => {
    const alvo = n.abas.find((a) => a.id === id);
    for (const a of n.abas) if (a.windowId === alvo.windowId) a.active = a.id === id;
    alvo.discarded = false;
  };
  return n;
}
