// Pausa de fim de ano (Gusta 18/12): turma 26/12 desativada (ativa=false) e vendas fechadas
// a partir de 19/12 13:00Z. Rodar: node scripts/testar-pausa-fim-ano.mjs
import assert from "node:assert/strict";
import { escolherTurmaAVenda, escolherTurmaDoComprador, escolherTurmaImersao, escolherTurmaPorCodigo } from "../src/lib/imersao-escolha.ts";
import { vendasImersaoFechadas } from "../src/lib/imersao.ts";
const T = [
  { turma_data: "2026-12-12", inicio_sabado: "2026-12-12T13:00:00Z", fim_domingo: "2026-12-13T18:00:00Z", ativa: true, codigo: "am0wnCtN2OcI" },
  { turma_data: "2026-12-19", inicio_sabado: "2026-12-19T13:00:00Z", fim_domingo: "2026-12-20T18:00:00Z", ativa: true, codigo: "uaIc6lN9YTnl" },
  { turma_data: "2026-12-26", inicio_sabado: "2026-12-26T13:00:00Z", fim_domingo: "2026-12-27T18:00:00Z", ativa: false, codigo: "kdFViZR22ZNw" },
];
const r = (e) => (e.turma ? `${e.tipo}:${e.turma.turma_data}` : e.tipo);
let ok = 0;
const caso = (n, a, b) => { assert.equal(a, b, n); ok++; console.log(`ok  ${n} -> ${a}`); };
const em = (s) => new Date(s);
// /imersao/obrigado
caso("obrigado sex 18/12 14h", r(escolherTurmaAVenda(T, em("2026-12-18T17:00:00Z"))), "redireciona:2026-12-19");
caso("obrigado sáb 19/12 09h59", r(escolherTurmaAVenda(T, em("2026-12-19T12:59:59Z"))), "redireciona:2026-12-19");
caso("obrigado sáb 19/12 10h00 (pós-corte)", r(escolherTurmaAVenda(T, em("2026-12-19T13:00:00Z"))), "sem_turma_a_venda");
// /imersao (link fixo)
caso("/imersao sáb 19/12 10h30", r(escolherTurmaImersao(T, em("2026-12-19T13:30:00Z"))), "redireciona:2026-12-19");
caso("/imersao dom 20/12 14h59", r(escolherTurmaImersao(T, em("2026-12-20T17:59:00Z"))), "redireciona:2026-12-19");
caso("/imersao seg 21/12", r(escolherTurmaImersao(T, em("2026-12-21T12:00:00Z"))), "encerrada:2026-12-19");
// /i/<codigo>
caso("/i/ da 19 sáb 10h30", r(escolherTurmaPorCodigo(T, "uaIc6lN9YTnl", em("2026-12-19T13:30:00Z"))), "turma:2026-12-19");
caso("/i/ da 19 dom 14h", r(escolherTurmaPorCodigo(T, "uaIc6lN9YTnl", em("2026-12-20T17:00:00Z"))), "turma:2026-12-19");
caso("/i/ da 26 (desativada)", r(escolherTurmaPorCodigo(T, "kdFViZR22ZNw", em("2026-12-19T13:30:00Z"))), "encerrada:2026-12-26");
// /imersao/minha-sala
caso("minha-sala comprador 19 sex", r(escolherTurmaDoComprador(T, ["2026-12-19"], em("2026-12-18T17:00:00Z"))), "turma:2026-12-19");
caso("minha-sala comprador 19 dom 9h", r(escolherTurmaDoComprador(T, ["2026-12-19"], em("2026-12-20T12:00:00Z"))), "turma:2026-12-19");
caso("minha-sala comprador 12+19 sáb", r(escolherTurmaDoComprador(T, ["2026-12-12", "2026-12-19"], em("2026-12-19T13:30:00Z"))), "turma:2026-12-19");
// trava de vendas
caso("vendas fechadas sáb 09h59:59", String(vendasImersaoFechadas(em("2026-12-19T12:59:59Z"))), "false");
caso("vendas fechadas sáb 10h00:00", String(vendasImersaoFechadas(em("2026-12-19T13:00:00Z"))), "true");
caso("vendas fechadas sex 18/12 agora", String(vendasImersaoFechadas(em("2026-12-18T14:30:00Z"))), "false");
caso("vendas fechadas jan/2027", String(vendasImersaoFechadas(em("2027-01-10T12:00:00Z"))), "true");
console.log(`\n${ok} casos ok`);
