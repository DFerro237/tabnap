import { LIMITES } from './config.js';
import { excluido } from './regras.js';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export const contagem = (dormindo, acordadas) =>
  `${plural(dormindo, 'aba dormindo', 'abas dormindo')} · ${plural(acordadas, 'acordada', 'acordadas')}`;

export const foramDormir = (n) => (n ? plural(n, 'aba foi dormir', 'abas foram dormir') : 'Nenhuma aba para dormir agora');

export const foraDoLimite = (campo) =>
  `Use de ${LIMITES[campo][0]} a ${LIMITES[campo][1]} ${campo === 'vistaMin' ? 'minutos' : 'segundos'}`;

export const semSite = (host, lista) => lista.filter((dominio) => !excluido(host, [dominio]));
