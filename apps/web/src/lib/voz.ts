/**
 * Busca por voz (Web Speech API) — ligação ao browser.
 * As decisões testáveis (limpar transcrição, melhor alternativa,
 * interino vs final, mensagens de erro) vivem em packages/busca/src/voz.js
 * e são testadas em Node; aqui fica só o ciclo de vida do reconhecimento.
 * Sem suporte ou com erro: mensagem em português e a escrita continua —
 * a voz é um atalho, nunca um beco sem saída.
 */
import {
  construtorReconhecimento,
  extrairTranscricaoEvento,
  mensagemErroVoz,
} from './pacote-busca.ts';

export interface OpcoesVoz {
  /** texto interino enquanto a pessoa fala (mostrar no campo) */
  aoOuvir: (texto: string) => void;
  /** transcrição final limpa, pronta a pesquisar */
  aoTerminar: (texto: string) => void;
  /** estado/erro em português para mostrar ('' limpa) */
  aoEstado: (mensagem: string) => void;
  /** a ouvir ou não (para aria-pressed e desactivar cliques) */
  aoMudarEscuta: (aOuvir: boolean) => void;
}

/** true se este browser tem reconhecimento de voz. */
export function vozDisponivel(ambiente: unknown = globalThis): boolean {
  return construtorReconhecimento(ambiente) !== null;
}

/**
 * Cria o controlador de voz. `ambiente` é injectável para testes
 * (um SpeechRecognition falso); no browser é o window.
 */
export function criarBuscaVoz(opcoes: OpcoesVoz, ambiente: unknown = globalThis) {
  const Reconhecimento = construtorReconhecimento(ambiente) as
    | (new () => Record<string, unknown>)
    | null;
  let aOuvir = false;
  let atual: Record<string, unknown> | null = null;

  return {
    disponivel: Reconhecimento !== null,
    get aOuvir() {
      return aOuvir;
    },
    /** Para a escuta (segundo toque no microfone). */
    parar(): void {
      if (!aOuvir || !atual) return;
      try {
        (atual.stop as () => void)();
      } catch { /* já parou */ }
      aOuvir = false;
      atual = null;
      opcoes.aoMudarEscuta(false);
      opcoes.aoEstado('');
    },
    iniciar(): boolean {
      if (!Reconhecimento) {
        opcoes.aoEstado(
          'Neste browser a busca por voz não está disponível. Escreve o que procuras.',
        );
        return false;
      }
      if (aOuvir) return false;
      const rec = new Reconhecimento();
      atual = rec;
      rec.lang = 'pt-AO';
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      aOuvir = true;
      opcoes.aoMudarEscuta(true);
      opcoes.aoEstado('A ouvir… diz o que procuras.');

      rec.onresult = (ev: unknown) => {
        const transcricao = extrairTranscricaoEvento(ev);
        if (transcricao.texto) opcoes.aoOuvir(transcricao.texto);
        if (transcricao.devePesquisar) opcoes.aoTerminar(transcricao.texto);
      };
      rec.onerror = (ev: { error?: string }) => {
        opcoes.aoEstado(mensagemErroVoz(ev?.error ?? '').mensagem);
      };
      rec.onend = () => {
        aOuvir = false;
        atual = null;
        opcoes.aoMudarEscuta(false);
      };
      try {
        (rec.start as () => void)();
      } catch {
        aOuvir = false;
        atual = null;
        opcoes.aoMudarEscuta(false);
        opcoes.aoEstado(mensagemErroVoz('aborted').mensagem);
        return false;
      }
      return true;
    },
  };
}
