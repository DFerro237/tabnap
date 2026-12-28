import { criarServico } from './servico.js';

const servico = criarServico(chrome);
servico.ligar();
servico.processar().catch((erro) => console.warn('TabNap:', erro.message));
