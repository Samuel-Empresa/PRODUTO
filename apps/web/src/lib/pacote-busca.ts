/**
 * Ponte para o pacote partilhado packages/busca (lógica pura, sem rede):
 * a mesma extração de intenção, sinónimos PT-AO e parsing de voz que o
 * Worker usa e que os testes em Node cobrem. Sem duplicar regras aqui.
 */
// @ts-ignore — JS puro fora da raiz do Astro; tipos declarados abaixo.
import * as pacote from '../../../../packages/busca/src/index.js';

export interface IntencaoPacote {
  textoOriginal: string;
  termos: string[];
  termosExpandidos: string[];
  precoMaxKz: number | null;
  precoMinKz: number | null;
  precoAlvoKz: number | null;
  querMaisBarato: boolean;
  querPerto: boolean;
  distanciaMaxKm: number | null;
  quantidade: number | null;
  unidade: string | null;
  comStock: boolean;
  querSemelhante: boolean;
  referencia: string | null;
  querPreco: boolean;
  bairro: string | null;
  ordenacao: 'preco' | 'distancia' | 'relevancia';
}

export interface TranscricaoEvento {
  texto: string;
  textoFinal: string;
  textoInterino: string;
  final: boolean;
  confianca: number | null;
  devePesquisar: boolean;
}

const p = pacote as unknown as {
  extrairIntencao: (pergunta: string) => IntencaoPacote;
  canonicalizarTermo: (termo: string) => string;
  expandirTermos: (termos: string[]) => string[];
  normalizarTexto: (texto: string) => string;
  limparTranscricao: (bruto: string) => string;
  extrairTranscricaoEvento: (evento: unknown) => TranscricaoEvento;
  construtorReconhecimento: (ambiente: unknown) => (new () => unknown) | null;
  mensagemErroVoz: (codigo: string) => { mensagem: string; fallbackTexto: boolean };
};

export const extrairIntencaoPacote = p.extrairIntencao;
export const canonicalizarTermo = p.canonicalizarTermo;
export const expandirTermos = p.expandirTermos;
export const normalizarTexto = p.normalizarTexto;
export const limparTranscricao = p.limparTranscricao;
export const extrairTranscricaoEvento = p.extrairTranscricaoEvento;
export const construtorReconhecimento = p.construtorReconhecimento;
export const mensagemErroVoz = p.mensagemErroVoz;
