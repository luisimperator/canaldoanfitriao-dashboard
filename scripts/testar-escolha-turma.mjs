// Testa a escolha de turma do /imersao e do /i/<codigo> com datas simuladas.
// Rodar: node scripts/testar-escolha-turma.mjs   (Node 22.18+: importa o .ts direto, type stripping)
import assert from "node:assert/strict";
import { destaqueAntes, emailDoLink, escolherTurmaAVenda, escolherTurmaDoComprador, escolherTurmaImersao, escolherTurmaPorCodigo } from "../src/lib/imersao-escolha.ts";
import { turmaParaCompra } from "../src/lib/imersao.ts";

// Espelho das linhas de imersao_turmas em produção (21/11/2026).
const CODIGO_28 = "9kONSWKrmvGQ";
const turmas = [
  { turma_data: "2026-11-21", fim_domingo: "2026-11-22T18:00:00Z", ativa: true, codigo: null },
  { turma_data: "2026-11-28", fim_domingo: "2026-11-29T18:00:00Z", ativa: true, codigo: CODIGO_28 },
];
const em = (iso) => new Date(iso);
const resumo = (e) =>
  e.tipo === "turma" || e.tipo === "encerrada" || e.tipo === "redireciona" ? `${e.tipo}:${e.turma.turma_data}` : e.tipo;

let ok = 0;
function caso(nome, obtido, esperado) {
  assert.equal(obtido, esperado, nome);
  ok++;
  console.log(`ok  ${nome} -> ${obtido}`);
}

// (a) e (b): /imersao ainda na turma 21
caso("(a) /imersao 2026-11-21T12:30Z", resumo(escolherTurmaImersao(turmas, em("2026-11-21T12:30:00Z"))), "turma:2026-11-21");
caso("(b) /imersao 2026-11-22T17:59Z", resumo(escolherTurmaImersao(turmas, em("2026-11-22T17:59:00Z"))), "turma:2026-11-21");
caso("(b') /imersao exatamente no fim 18:00Z", resumo(escolherTurmaImersao(turmas, em("2026-11-22T18:00:00Z"))), "turma:2026-11-21");
// (c): depois do fim da 21 -> redireciona pra 28 (turma com codigo ativa mais próxima; Gusta 27/11)
caso("(c) /imersao 2026-11-22T18:01Z", resumo(escolherTurmaImersao(turmas, em("2026-11-22T18:01:00Z"))), "redireciona:2026-11-28");
caso("(c') /imersao 2026-11-28T13:00Z (durante a 28)", resumo(escolherTurmaImersao(turmas, em("2026-11-28T13:00:00Z"))), "redireciona:2026-11-28");
caso("(c'') /imersao sem nenhuma turma antiga", resumo(escolherTurmaImersao(turmas.filter((t) => t.codigo), em("2026-11-28T13:00:00Z"))), "redireciona:2026-11-28");
caso("(c3) /imersao 2026-11-29T18:00Z (fim exato da 28)", resumo(escolherTurmaImersao(turmas, em("2026-11-29T18:00:00Z"))), "redireciona:2026-11-28");
// encerrada só quando não sobra turma ativa no futuro
caso("(c4) /imersao 2026-11-29T18:01Z (todas terminadas)", resumo(escolherTurmaImersao(turmas, em("2026-11-29T18:01:00Z"))), "encerrada:2026-11-28");
const com05 = [...turmas, { turma_data: "2026-12-05", fim_domingo: "2026-12-06T18:00:00Z", ativa: true, codigo: "OutroCodigo05" }];
caso("(c5) /imersao 2026-11-29T18:01Z com turma 05/12", resumo(escolherTurmaImersao(com05, em("2026-11-29T18:01:00Z"))), "redireciona:2026-12-05");
caso("(c6) /imersao 2026-11-27T22:00Z com 28 e 05/12 -> a mais próxima", resumo(escolherTurmaImersao(com05, em("2026-11-27T22:00:00Z"))), "redireciona:2026-11-28");
const inativa28 = turmas.map((t) => (t.codigo ? { ...t, ativa: false } : t));
caso("(c7) /imersao 2026-11-27T22:00Z com a 28 desativada", resumo(escolherTurmaImersao(inativa28, em("2026-11-27T22:00:00Z"))), "encerrada:2026-11-21");
caso("(c8) /imersao sem nenhuma turma", resumo(escolherTurmaImersao([], em("2026-11-27T22:00:00Z"))), "sem_turma");
// (d): /i/<codigo da 28> presa à 28
for (const iso of ["2026-11-21T12:30:00Z", "2026-11-22T18:01:00Z", "2026-11-28T13:00:00Z", "2026-11-29T17:59:00Z"]) {
  caso(`(d) /i/${CODIGO_28} ${iso}`, resumo(escolherTurmaPorCodigo(turmas, CODIGO_28, em(iso))), "turma:2026-11-28");
}
// fim_domingo da 28 no banco é 2026-11-29T18:00Z: até lá ainda é a 28; depois, encerrada.
caso(`(d) /i/${CODIGO_28} 2026-11-29T18:00Z (fim exato)`, resumo(escolherTurmaPorCodigo(turmas, CODIGO_28, em("2026-11-29T18:00:00Z"))), "turma:2026-11-28");
caso(`(d) /i/${CODIGO_28} 2026-11-29T18:01Z`, resumo(escolherTurmaPorCodigo(turmas, CODIGO_28, em("2026-11-29T18:01:00Z"))), "encerrada:2026-11-28");
caso(`(d) /i/${CODIGO_28} 2026-12-05T13:00Z`, resumo(escolherTurmaPorCodigo(turmas, CODIGO_28, em("2026-12-05T13:00:00Z"))), "encerrada:2026-11-28");
// (e): codigo errado -> 404 (inclui caixa diferente e vazio)
caso("(e) /i/codigo-errado", resumo(escolherTurmaPorCodigo(turmas, "codigo-errado", em("2026-11-28T13:00:00Z"))), "nao_encontrada");
caso("(e) /i/<codigo em minúsculas>", resumo(escolherTurmaPorCodigo(turmas, CODIGO_28.toLowerCase(), em("2026-11-28T13:00:00Z"))), "nao_encontrada");
caso("(e) /i/ vazio", resumo(escolherTurmaPorCodigo(turmas, "", em("2026-11-28T13:00:00Z"))), "nao_encontrada");

// (f): /imersao/obrigado -> turma À VENDA (corte = inicio_sabado, sábado 10h SP = 13:00Z)
const vendas = [
  { turma_data: "2026-11-21", inicio_sabado: "2026-11-21T13:00:00Z", ativa: true, codigo: null },
  { turma_data: "2026-11-28", inicio_sabado: "2026-11-28T13:00:00Z", ativa: true, codigo: CODIGO_28 },
];
const v05 = { turma_data: "2026-12-05", inicio_sabado: "2026-12-05T13:00:00Z", ativa: true, codigo: "OutroCodigo05" };
const resumoV = (e) => (e.tipo === "redireciona" ? `redireciona:${e.turma.codigo}` : `${e.tipo}:${e.turma?.turma_data ?? "-"}`);
caso("(f) obrigado 2026-11-27T22:00Z (sexta) -> 28", resumoV(escolherTurmaAVenda(vendas, em("2026-11-27T22:00:00Z"))), `redireciona:${CODIGO_28}`);
caso("(f) obrigado 2026-11-22T15:00Z (domingo da 21) -> 28", resumoV(escolherTurmaAVenda(vendas, em("2026-11-22T15:00:00Z"))), `redireciona:${CODIGO_28}`);
caso("(f) obrigado 2026-11-28T12:59:59Z (9h59 SP) -> 28", resumoV(escolherTurmaAVenda(vendas, em("2026-11-28T12:59:59Z"))), `redireciona:${CODIGO_28}`);
caso("(f) obrigado 2026-11-28T13:00Z (10h em ponto, sem 05/12) -> confirmação", resumoV(escolherTurmaAVenda(vendas, em("2026-11-28T13:00:00Z"))), "sem_turma_a_venda:-");
caso("(f) obrigado 2026-11-28T15:00Z (sem 05/12) -> confirmação", resumoV(escolherTurmaAVenda(vendas, em("2026-11-28T15:00:00Z"))), "sem_turma_a_venda:-");
caso("(f) obrigado 2026-11-27T22:00Z com 28 e 05/12 -> 28", resumoV(escolherTurmaAVenda([...vendas, v05], em("2026-11-27T22:00:00Z"))), `redireciona:${CODIGO_28}`);
caso("(f) obrigado 2026-11-28T13:00Z com 05/12 -> 05/12", resumoV(escolherTurmaAVenda([...vendas, v05], em("2026-11-28T13:00:00Z"))), "redireciona:OutroCodigo05");
caso("(f) obrigado 2026-11-29T20:00Z com 05/12 -> 05/12", resumoV(escolherTurmaAVenda([...vendas, v05], em("2026-11-29T20:00:00Z"))), "redireciona:OutroCodigo05");
caso("(f) obrigado depois do corte com 05/12 SEM codigo -> confirmação", resumoV(escolherTurmaAVenda([...vendas, { ...v05, codigo: null }], em("2026-11-28T13:01:00Z"))), "sem_turma_a_venda:2026-12-05");
caso("(f) obrigado depois do corte com 05/12 desativada -> confirmação", resumoV(escolherTurmaAVenda([...vendas, { ...v05, ativa: false }], em("2026-11-28T13:01:00Z"))), "sem_turma_a_venda:-");
caso("(f) obrigado antes do corte com a 28 desativada e 05/12 -> 05/12", resumoV(escolherTurmaAVenda([vendas[0], { ...vendas[1], ativa: false }, v05], em("2026-11-27T22:00:00Z"))), "redireciona:OutroCodigo05");
caso("(f) obrigado sem nenhuma turma", resumoV(escolherTurmaAVenda([], em("2026-11-27T22:00:00Z"))), "sem_turma_a_venda:-");
caso("(f) obrigado com inicio_sabado no formato do banco (+00)", resumoV(escolherTurmaAVenda([{ ...vendas[1], inicio_sabado: "2026-11-28 13:00:00+00" }], em("2026-11-28T12:59:00Z"))), `redireciona:${CODIGO_28}`);

// Faixa da espera: "Começamos às 10:00" só no dia (início 28/11 13:00Z = 10:00 SP).
const ini28 = em("2026-11-28T13:00:00Z");
caso("faixa 21/11 08:45 SP (semana antes)", destaqueAntes(ini28, em("2026-11-21T11:45:00Z")), "Começa no próximo sábado");
caso("faixa 21/11 23:30 SP", destaqueAntes(ini28, em("2026-11-22T02:30:00Z")), "Começa no próximo sábado");
caso("faixa 25/11 (quarta)", destaqueAntes(ini28, em("2026-11-25T15:00:00Z")), "Começa no próximo sábado");
caso("faixa 27/11 (sexta)", destaqueAntes(ini28, em("2026-11-27T22:00:00Z")), "Começa amanhã");
caso("faixa 28/11 00:10 SP", destaqueAntes(ini28, em("2026-11-28T03:10:00Z")), "Começamos às 10:00");
caso("faixa 28/11 09:00 SP", destaqueAntes(ini28, em("2026-11-28T12:00:00Z")), "Começamos às 10:00");
caso("faixa 2 semanas antes", destaqueAntes(ini28, em("2026-11-14T15:00:00Z")), "Começa sábado, 28/11");

// Turma de quem compra (corte = sábado 10h SP = 13:00Z, início real do evento).
for (const [iso, esperado] of [
  ["2026-11-21T11:59:00Z", "2026-11-21"],
  ["2026-11-21T12:30:00Z", "2026-11-21"], // 9h30 SP
  ["2026-11-21T12:59:59Z", "2026-11-21"],
  ["2026-11-21T13:00:00Z", "2026-11-28"], // 10h SP em ponto
  ["2026-11-21T13:01:00Z", "2026-11-28"],
  ["2026-11-20T23:00:00Z", "2026-11-21"], // sexta
  ["2026-11-22T15:00:00Z", "2026-11-28"], // domingo
]) {
  caso(`turmaParaCompra ${iso}`, turmaParaCompra(em(iso)), esperado);
}

// (g): /imersao/minha-sala?e=<email> -> turma que a pessoa COMPROU e ainda não terminou
const T3 = [
  { turma_data: "2026-11-21", fim_domingo: "2026-11-22T18:00:00Z", ativa: true, codigo: null },
  { turma_data: "2026-11-28", fim_domingo: "2026-11-29T18:00:00Z", ativa: true, codigo: CODIGO_28 },
  { turma_data: "2026-12-05", fim_domingo: "2026-12-06T18:00:00Z", ativa: true, codigo: "OutroCodigo05" },
];
const resumoC = (e) => (e.tipo === "sem_compra" ? "sem_compra" : `${e.tipo}:${e.turma.turma_data}`);
caso("(g) comprador da 28, sáb 28 11h SP (depois do corte)", resumoC(escolherTurmaDoComprador(T3, ["2026-11-28"], em("2026-11-28T14:00:00Z"))), "turma:2026-11-28");
caso("(g) comprador da 05, sáb 28 11h SP", resumoC(escolherTurmaDoComprador(T3, ["2026-12-05"], em("2026-11-28T14:00:00Z"))), "turma:2026-12-05");
caso("(g) comprou 28 e 05, dom 29 -> 28", resumoC(escolherTurmaDoComprador(T3, ["2026-11-28", "2026-12-05"], em("2026-11-29T15:00:00Z"))), "turma:2026-11-28");
caso("(g) comprou 28 e 05, seg 30 -> 05", resumoC(escolherTurmaDoComprador(T3, ["2026-12-05", "2026-11-28"], em("2026-11-30T12:00:00Z"))), "turma:2026-12-05");
caso("(g) comprou 21 e 28, sex 27 -> 28", resumoC(escolherTurmaDoComprador(T3, ["2026-11-21", "2026-11-28"], em("2026-11-27T22:00:00Z"))), "turma:2026-11-28");
caso("(g) só a 28, seg 30 (já terminou) -> encerrada 28, nunca a 05", resumoC(escolherTurmaDoComprador(T3, ["2026-11-28"], em("2026-11-30T12:00:00Z"))), "encerrada:2026-11-28");
caso("(g) só a 28, fim exato 18:00Z -> ainda 28", resumoC(escolherTurmaDoComprador(T3, ["2026-11-28"], em("2026-11-29T18:00:00Z"))), "turma:2026-11-28");
caso("(g) 28 desativada -> encerrada 28", resumoC(escolherTurmaDoComprador(T3.map((t) => (t.turma_data === "2026-11-28" ? { ...t, ativa: false } : t)), ["2026-11-28"], em("2026-11-28T14:00:00Z"))), "encerrada:2026-11-28");
caso("(g) sem compra", resumoC(escolherTurmaDoComprador(T3, [], em("2026-11-28T14:00:00Z"))), "sem_compra");
caso("(g) compra numa turma que não existe em imersao_turmas", resumoC(escolherTurmaDoComprador(T3, ["2026-10-10"], em("2026-11-28T14:00:00Z"))), "sem_compra");
caso("(g) emailDoLink maiúsculo/espaço", emailDoLink("  Fulano@Gmail.com "), "fulano@gmail.com");
caso("(g) emailDoLink + virou espaço", emailDoLink("fulano imersao@gmail.com"), "fulano+imersao@gmail.com");
caso("(g) emailDoLink merge tag crua", String(emailDoLink("*|EMAIL|*")), "null");
caso("(g) emailDoLink vazio", String(emailDoLink(null)), "null");
caso("(g) emailDoLink sem @", String(emailDoLink("naoeumemail")), "null");

console.log(`\n${ok} casos ok`);
