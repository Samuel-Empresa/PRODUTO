// Parsing da transcrição de voz (Web Speech API) — lógica pura e testável
// sem browser. O frontend liga isto ao SpeechRecognition real; aqui ficam
// as decisões: limpar a transcrição, escolher a melhor alternativa, ler o
// evento (interino/final) e traduzir erros para português com fallback
// para escrita. A intenção (preço/perto/mais barato) é extraída depois,
// do texto limpo, pela mesma extrairIntencao do texto escrito — falar
// "setecentos e cinquenta kwanzas" tem de funcionar como escrever 750KZ.

/**
 * Limpa uma transcrição bruta para pesquisar:
 * - espaços e pontuação final;
 * - modelos partidos pelo reconhecimento: "s 20" -> "s20", "a 14" -> "a14"
 *   (mas "a 750 kz" fica: é preço, não modelo);
 * - moeda colada ao número: "750 kz" continua legível para a intenção;
 * - muletas iniciais comuns ("olha", "eh", "por favor") fora.
 */
export function limparTranscricao(bruto) {
  let t = String(bruto ?? "").replace(/\s+/g, " ").trim();
  if (!t) return "";
  t = t.replace(/^(olha|eh|hum|entao|por favor|faz favor)[,.\s]+/i, "");
  // Modelo: letra isolada + número de 1-2 dígitos, sem moeda/unidade a seguir.
  t = t.replace(
    /\b([a-zA-Z])\s+(\d{1,2})\b(?!\s*(?:kz|kwanzas?|kg|kilos?|quilos?|km|litros?)\b)/g,
    (todo, letra, numero) => {
      // "a 14" é modelo; "a 5" sozinho é mais provável quantidade/preço solto.
      if ((letra.toLowerCase() === "a" || letra.toLowerCase() === "o") && numero.length < 2) {
        return todo;
      }
      return `${letra.toLowerCase()}${numero}`;
    },
  );
  t = t.replace(/[?.!]+$/, "").trim();
  return t;
}

/**
 * Escolhe a melhor alternativa de reconhecimento.
 * alternativas: [{ transcript, confidence }] (formato da Web Speech API).
 * Maior confiança ganha; sem confiança utilizável, a primeira (é a que o
 * motor prefere) — nunca inventa texto.
 */
export function escolherMelhorTranscricao(alternativas) {
  const lista = (Array.isArray(alternativas) ? alternativas : [])
    .map((a) => ({
      texto: limparTranscricao(a?.transcript ?? a?.texto ?? ""),
      confianca:
        typeof a?.confidence === "number" && Number.isFinite(a.confidence)
          ? a.confidence
          : null,
    }))
    .filter((a) => a.texto);
  if (lista.length === 0) return { texto: "", confianca: null };
  const comConfianca = lista.filter((a) => a.confianca != null && a.confianca > 0);
  if (comConfianca.length === 0) return lista[0];
  return comConfianca.reduce((melhor, atual) =>
    atual.confianca > melhor.confianca ? atual : melhor,
  );
}

/**
 * Lê um evento de SpeechRecognition (ou objeto equivalente nos testes):
 * { results: [ { isFinal, length, 0: {transcript, confidence}, ... } ] }
 * Devolve o texto interino (para mostrar enquanto fala), o final (para
 * pesquisar) e se já se pode pesquisar. Nunca rebenta com eventos tortos.
 */
export function extrairTranscricaoEvento(evento) {
  const resultados = evento?.results;
  const lista = resultados ? Array.from(resultados) : [];
  let textoFinal = "";
  let textoInterino = "";
  let confianca = null;
  let final = false;

  for (const resultado of lista) {
    if (!resultado) continue;
    const alternativas = [];
    const total = typeof resultado.length === "number" ? resultado.length : 0;
    for (let i = 0; i < total; i += 1) {
      if (resultado[i]) alternativas.push(resultado[i]);
    }
    if (alternativas.length === 0 && resultado.transcript) {
      alternativas.push(resultado);
    }
    const melhor = escolherMelhorTranscricao(alternativas);
    if (!melhor.texto) continue;
    if (resultado.isFinal) {
      textoFinal = textoFinal ? `${textoFinal} ${melhor.texto}` : melhor.texto;
      confianca = melhor.confianca;
      final = true;
    } else {
      textoInterino = textoInterino ? `${textoInterino} ${melhor.texto}` : melhor.texto;
    }
  }

  const texto = limparTranscricao(textoFinal || textoInterino);
  return {
    texto,
    textoFinal: limparTranscricao(textoFinal),
    textoInterino: limparTranscricao(textoInterino),
    final: final && Boolean(textoFinal),
    confianca,
    devePesquisar: final && texto.length >= 2,
  };
}

/** O browser suporta reconhecimento de voz? (objeto tipo window) */
export function vozSuportada(ambiente) {
  return Boolean(
    ambiente &&
      (typeof ambiente.SpeechRecognition === "function" ||
        typeof ambiente.webkitSpeechRecognition === "function"),
  );
}

/** Construtor de reconhecimento do ambiente, ou null (fallback: escrever). */
export function construtorReconhecimento(ambiente) {
  if (!ambiente) return null;
  return ambiente.SpeechRecognition ?? ambiente.webkitSpeechRecognition ?? null;
}

/**
 * Erro de voz -> mensagem em português + fallback. A escrita funciona
 * sempre; a voz é um atalho, nunca um beco sem saída.
 */
export function mensagemErroVoz(codigo) {
  const mensagens = {
    "not-allowed": "O browser não deu permissão para o microfone. Escreve o que procuras.",
    "service-not-allowed": "A busca por voz não está autorizada neste browser. Escreve o que procuras.",
    "no-speech": "Não ouvi nada. Tenta outra vez ou escreve o que procuras.",
    "audio-capture": "Não encontrei microfone. Escreve o que procuras.",
    network: "A busca por voz precisa de internet e falhou. Escreve o que procuras.",
    aborted: "Busca por voz interrompida. Escreve o que procuras.",
    "language-not-supported": "A voz em português não está disponível neste browser. Escreve o que procuras.",
  };
  return {
    mensagem:
      mensagens[codigo] ?? "Não consegui ouvir. Tenta outra vez ou escreve o que procuras.",
    fallbackTexto: true,
  };
}
