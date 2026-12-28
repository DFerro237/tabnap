export const LIMITES = { naoVistaSeg: [5, 600], vistaMin: [1, 120] };

export const PADRAO = {
  ligada: true,
  naoVistaSeg: 10,
  vistaMin: 2,
  pouparFixadas: true,
  manterProxima: false,
  excluidos: [
    'meet.google.com', 'teams.microsoft.com', 'teams.live.com', 'teams.cloud.microsoft',
    'zoom.us', 'web.whatsapp.com', 'claude.ai', 'chatgpt.com',
  ],
};

const dentroDoLimite = (campo, valor) =>
  Number.isInteger(valor) && valor >= LIMITES[campo][0] && valor <= LIMITES[campo][1];

export function normalizar(bruto) {
  const b = bruto && typeof bruto === 'object' ? bruto : {};
  const booleano = (campo) => (typeof b[campo] === 'boolean' ? b[campo] : PADRAO[campo]);
  const tempo = (campo) => (dentroDoLimite(campo, b[campo]) ? b[campo] : PADRAO[campo]);
  const lista = Array.isArray(b.excluidos) ? b.excluidos : PADRAO.excluidos;
  return {
    ligada: booleano('ligada'),
    naoVistaSeg: tempo('naoVistaSeg'),
    vistaMin: tempo('vistaMin'),
    pouparFixadas: booleano('pouparFixadas'),
    manterProxima: booleano('manterProxima'),
    excluidos: [...new Set(lista.filter((s) => typeof s === 'string').map((s) => s.trim().toLowerCase()).filter(Boolean))],
  };
}

export function validarTempo(campo, texto) {
  const limpo = String(texto).trim();
  const valor = /^\d+$/.test(limpo) ? Number(limpo) : NaN;
  return dentroDoLimite(campo, valor) ? valor : null;
}

export function hostDe(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  return u.hostname.replace(/\.$/, '').replace(/^www\./, '');
}
