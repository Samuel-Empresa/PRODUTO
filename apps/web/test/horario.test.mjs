import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analisarHorario, estadoHorario, horarioParaTexto, preencherSelosHorario,
} from "../src/lib/horario.ts";

// Semana de referência: 2026-12-21 é segunda … 2026-12-27 é domingo.
// `luanda(dia, hora)` = esse dia/hora em Luanda (UTC+1), como instante.
const luanda = (dia, hora, minuto = 0) =>
  new Date(Date.UTC(2026, 11, dia, hora - 1, minuto));

const SEG_SAB = {
  seg: { abre: "08:00", fecha: "20:00" }, ter: { abre: "08:00", fecha: "20:00" },
  qua: { abre: "08:00", fecha: "20:00" }, qui: { abre: "08:00", fecha: "20:00" },
  sex: { abre: "08:00", fecha: "20:00" }, sab: { abre: "08:00", fecha: "20:00" },
};
const TODOS = { ...SEG_SAB, dom: { abre: "08:00", fecha: "20:00" } };
const SEMPRE = Object.fromEntries(
  ["seg", "ter", "qua", "qui", "sex", "sab", "dom"]
    .map((d) => [d, { abre: "00:00", fecha: "24:00" }]),
);

test("horario: parse válido normaliza (ordem dos dias, padding, 00:00→24:00)", () => {
  assert.deepEqual(
    analisarHorario({ sab: { abre: "8:00", fecha: "20:00" }, seg: { abre: "08:00", fecha: "00:00" } }),
    { seg: { abre: "08:00", fecha: "24:00" }, sab: { abre: "08:00", fecha: "20:00" } },
  );
  // Fecho depois da meia-noite é aceite tal como está.
  assert.deepEqual(analisarHorario({ sex: { abre: "18:00", fecha: "02:00" } }),
    { sex: { abre: "18:00", fecha: "02:00" } });
  // Chaves desconhecidas não estragam o resto.
  assert.deepEqual(
    analisarHorario({ texto: "antigo", seg: { abre: "08:00", fecha: "20:00" } }),
    { seg: { abre: "08:00", fecha: "20:00" } },
  );
});

test("horario: formato antigo da seed {seg_sab:'07:00-20:00'} também entra", () => {
  // É o formato dos negócios de exemplo que estão hoje na base.
  assert.deepEqual(analisarHorario({ seg_sab: "07:00-20:00" }), {
    seg: { abre: "07:00", fecha: "20:00" }, ter: { abre: "07:00", fecha: "20:00" },
    qua: { abre: "07:00", fecha: "20:00" }, qui: { abre: "07:00", fecha: "20:00" },
    sex: { abre: "07:00", fecha: "20:00" }, sab: { abre: "07:00", fecha: "20:00" },
  });
  assert.equal(horarioParaTexto({ seg_sab: "07:00-20:00" }), "Seg–Sáb 07h–20h");
  assert.deepEqual(estadoHorario({ seg_sab: "07:00-20:00" }, luanda(23, 10)),
    { aberto: true, texto: "Aberto agora · fecha às 20h" });
  assert.deepEqual(analisarHorario({ seg: "08:00-20:00" }),
    { seg: { abre: "08:00", fecha: "20:00" } });
  // Conflito no mesmo dia ou intervalo ao contrário: não adivinhar.
  assert.equal(analisarHorario({
    seg_sab: "07:00-20:00", seg: { abre: "09:00", fecha: "18:00" },
  }), undefined);
  assert.equal(analisarHorario({ sab_seg: "07:00-20:00" }), undefined);
  assert.equal(analisarHorario({ seg_sab: "manhã-tarde" }), undefined);
});

test("horario: parse inválido ou sem dados → undefined (não inventar)", () => {
  for (const invalido of [
    undefined, null, "", "Seg–Sáb 08h–20h", 42, [], {},
    { texto: "Seg–Sáb 08h–20h" },
    { seg: "08h–20h" },
    { seg: { abre: "08:00" } },
    { seg: { abre: "25:00", fecha: "26:00" } },
    { seg: { abre: "08:60", fecha: "20:00" } },
    { seg: { abre: "24:00", fecha: "24:00" } },
    { seg: { abre: "08:00", fecha: "08:00" } },
    // Um dia malformado invalida tudo: metade do horário podia mentir.
    { ...SEG_SAB, dom: { abre: "manhã", fecha: "tarde" } },
  ]) {
    assert.equal(analisarHorario(invalido), undefined, JSON.stringify(invalido));
  }
});

test("horario: texto legível (intervalo, todos os dias, 24h, dias diferentes)", () => {
  assert.equal(horarioParaTexto(SEG_SAB), "Seg–Sáb 08h–20h");
  assert.equal(horarioParaTexto(Object.fromEntries(
    Object.keys(TODOS).map((d) => [d, { abre: "07:00", fecha: "22:00" }]),
  )), "Todos os dias 07h–22h");
  assert.equal(horarioParaTexto(SEMPRE), "24h");
  assert.equal(horarioParaTexto({
    seg: { abre: "08:00", fecha: "18:30" }, ter: { abre: "08:00", fecha: "18:30" },
    qua: { abre: "08:00", fecha: "18:30" }, qui: { abre: "08:00", fecha: "18:30" },
    sex: { abre: "08:00", fecha: "18:30" }, sab: { abre: "09:00", fecha: "14:00" },
  }), "Seg–Sex 08h–18h30 · Sáb 09h–14h");
  // Dias não seguidos com a mesma hora; um só dia; 24h parcial.
  assert.equal(horarioParaTexto({
    seg: { abre: "08:00", fecha: "20:00" }, qua: { abre: "08:00", fecha: "20:00" },
    sex: { abre: "08:00", fecha: "20:00" },
  }), "Seg, Qua, Sex 08h–20h");
  assert.equal(horarioParaTexto({ dom: { abre: "09:00", fecha: "14:00" } }),
    "Dom 09h–14h");
  assert.equal(horarioParaTexto({
    seg: { abre: "00:00", fecha: "24:00" }, ter: { abre: "00:00", fecha: "24:00" },
  }), "Seg–Ter 24h");
  assert.equal(horarioParaTexto(undefined), undefined);
  assert.equal(horarioParaTexto({}), undefined);
});

test("horario: estado durante o dia (antes, durante, à hora de fechar, depois)", () => {
  // Quarta 2026-12-23, Seg–Sáb 08h–20h.
  assert.deepEqual(estadoHorario(SEG_SAB, luanda(23, 7)),
    { aberto: false, texto: "Fechado · abre hoje às 08h" });
  assert.deepEqual(estadoHorario(SEG_SAB, luanda(23, 8)),
    { aberto: true, texto: "Aberto agora · fecha às 20h" });
  assert.deepEqual(estadoHorario(SEG_SAB, luanda(23, 19, 59)),
    { aberto: true, texto: "Aberto agora · fecha às 20h" });
  assert.deepEqual(estadoHorario(SEG_SAB, luanda(23, 20)),
    { aberto: false, texto: "Fechado · abre amanhã às 08h" });
  assert.deepEqual(estadoHorario(SEG_SAB, luanda(23, 23)),
    { aberto: false, texto: "Fechado · abre amanhã às 08h" });
});

test("horario: domingo fechado → abre segunda; sábado à noite diz o dia", () => {
  assert.deepEqual(estadoHorario(SEG_SAB, luanda(27, 10)), // domingo
    { aberto: false, texto: "Fechado · abre amanhã às 08h" });
  assert.deepEqual(estadoHorario(SEG_SAB, luanda(26, 21)), // sábado depois de fechar
    { aberto: false, texto: "Fechado · abre segunda-feira às 08h" });
  // Só abre à sexta: de sábado diz o dia da semana, não "amanhã".
  assert.deepEqual(
    estadoHorario({ sex: { abre: "18:00", fecha: "23:00" } }, luanda(26, 10)),
    { aberto: false, texto: "Fechado · abre sexta-feira às 18h" },
  );
});

test("horario: 24h sempre aberto; fechar à meia-noite", () => {
  for (const [dia, hora] of [[23, 3], [27, 0], [25, 23]]) {
    assert.deepEqual(estadoHorario(SEMPRE, luanda(dia, hora)),
      { aberto: true, texto: "Aberto agora · 24h" });
  }
  const ateMeiaNoite = Object.fromEntries(
    Object.keys(TODOS).map((d) => [d, { abre: "08:00", fecha: "24:00" }]),
  );
  assert.deepEqual(estadoHorario(ateMeiaNoite, luanda(23, 23)),
    { aberto: true, texto: "Aberto agora · fecha à meia-noite" });
  assert.deepEqual(estadoHorario(ateMeiaNoite, luanda(24, 0, 30)),
    { aberto: false, texto: "Fechado · abre hoje às 08h" });
});

test("horario: fecho depois da meia-noite atravessa o dia", () => {
  const noite = { sex: { abre: "18:00", fecha: "02:00" } };
  assert.deepEqual(estadoHorario(noite, luanda(25, 23)), // sexta à noite
    { aberto: true, texto: "Aberto agora · fecha amanhã às 02h" });
  assert.deepEqual(estadoHorario(noite, luanda(26, 1)), // sábado de madrugada
    { aberto: true, texto: "Aberto agora · fecha às 02h" });
  assert.deepEqual(estadoHorario(noite, luanda(26, 3)),
    { aberto: false, texto: "Fechado · abre sexta-feira às 18h" });
});

test("horario: hora de Luanda, não a do telemóvel de quem visita", () => {
  // 23:30 UTC de quarta = 00:30 de quinta em Luanda.
  const madrugadaQuinta = { qui: { abre: "00:00", fecha: "06:00" } };
  assert.deepEqual(
    estadoHorario(madrugadaQuinta, new Date("2026-12-23T23:30:00Z")),
    { aberto: true, texto: "Aberto agora · fecha às 06h" },
  );
  // Uma hora antes em UTC ainda é quarta 23:30 em Luanda: fechado.
  assert.deepEqual(
    estadoHorario(madrugadaQuinta, new Date("2026-12-23T22:30:00Z")),
    { aberto: false, texto: "Fechado · abre amanhã à meia-noite" },
  );
  // 07:30 UTC = 08:30 em Luanda: já abriu, mesmo que o relógio UTC diga 07h.
  assert.deepEqual(estadoHorario(SEG_SAB, new Date("2026-12-23T07:30:00Z")),
    { aberto: true, texto: "Aberto agora · fecha às 20h" });
});

test("horario: sem dados → sem estado (sem selo)", () => {
  for (const semDados of [undefined, null, {}, "Seg–Sáb 08h–20h", { seg: "08h–20h" }]) {
    assert.equal(estadoHorario(semDados, luanda(23, 10)), undefined);
  }
  assert.equal(estadoHorario(SEG_SAB, new Date("não é data")), undefined);
});

test("horario: preencher selos no cliente (válido mostra, inválido esconde)", () => {
  const selo = (json) => ({
    textContent: "", hidden: true,
    getAttribute: () => json,
    classList: {
      classes: new Set(),
      toggle(nome, forcar) {
        if (forcar) this.classes.add(nome); else this.classes.delete(nome);
      },
    },
  });
  const aberto = selo(JSON.stringify(SEG_SAB));
  const partido = selo("{json partido");
  const raiz = { querySelectorAll: () => [aberto, partido] };
  preencherSelosHorario(raiz, luanda(23, 10)); // quarta 10h em Luanda
  assert.equal(aberto.hidden, false);
  assert.equal(aberto.textContent, "Aberto agora · fecha às 20h");
  assert.ok(aberto.classList.classes.has("aberto"));
  assert.equal(partido.hidden, true);
  assert.equal(partido.textContent, "");
});
