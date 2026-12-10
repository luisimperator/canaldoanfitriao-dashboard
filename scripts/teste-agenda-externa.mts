// Teste do leitor de iCal da agenda própria do vendedor (src/lib/agenda-externa.ts).
// Rodar: node scripts/teste-agenda-externa.mts  (Node 22.6+ roda TypeScript direto)
import assert from "node:assert/strict";
// @ts-ignore -- o Node roda o .ts direto; o tsc do Next não precisa
import { ocupadosDoIcs } from "../src/lib/agenda-externa.ts";
const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VTIMEZONE
TZID:America/Sao_Paulo
END:VTIMEZONE
BEGIN:VEVENT
DTSTART;TZID=America/Sao_Paulo:20261211T110000
DTEND;TZID=America/Sao_Paulo:20261211T114000
UID:a1
SUMMARY:Call lead\\, Maria
BEGIN:VALARM
TRIGGER:-PT10M
END:VALARM
END:VEVENT
BEGIN:VEVENT
DTSTART:20261211T170000Z
DTEND:20261211T173000Z
UID:a2
SUMMARY:UTC 14h
END:VEVENT
BEGIN:VEVENT
DTSTART;VALUE=DATE:20261211
DTEND;VALUE=DATE:20261212
UID:a3
SUMMARY:dia inteiro
END:VEVENT
BEGIN:VEVENT
DTSTART;TZID=America/Sao_Paulo:20261211T150000
DTEND;TZID=America/Sao_Paulo:20261211T160000
TRANSP:TRANSPARENT
UID:a4
SUMMARY:livre
END:VEVENT
BEGIN:VEVENT
DTSTART;TZID=America/Sao_Paulo:20261211T160000
DTEND;TZID=America/Sao_Paulo:20261211T163000
STATUS:CANCELLED
UID:a5
SUMMARY:cancelado
END:VEVENT
BEGIN:VEVENT
DTSTART;TZID=America/Sao_Paulo:20261102T090000
DTEND;TZID=America/Sao_Paulo:20261102T093000
RRULE:FREQ=WEEKLY;BYDAY=MO,FR
EXDATE;TZID=America/Sao_Paulo:20261214T090000
UID:a6
SUMMARY:semanal seg/sex 9h
END:VEVENT
BEGIN:VEVENT
DTSTART;TZID=America/Sao_Paulo:20261201T080000
DURATION:PT20M
RRULE:FREQ=DAILY;UNTIL=20261212T000000Z
UID:a7
SUMMARY:diario ate 11/12
END:VEVENT
BEGIN:VEVENT
DTSTART;TZID=America/Sao_Paulo:20261211T120000
DTEND;TZID=America/Sao_Paulo:20261211T123000
RECURRENCE-ID;TZID=America/Sao_Paulo:20261211T080000
UID:a7
SUMMARY:diario movido pra 12h
END:VEVENT
END:VCALENDAR`;
const de = Date.parse("2026-12-10T00:00:00-03:00"), ate = Date.parse("2026-12-15T23:59:00-03:00");
const fmt = (ms: number) => new Date(ms - 3*3600e3).toISOString().slice(5,16).replace("T"," ");
const got = ocupadosDoIcs(ics, de, ate).map((e) => `${fmt(e.ini)}-${fmt(e.fim).slice(6)} ${e.titulo}`);
assert.deepEqual(got, [
  "12-10 08:00-08:20 diario ate 11/12", // diário (dia 11 foi movido; dia 12 passou do UNTIL)
  "12-11 09:00-09:30 semanal seg/sex 9h", // seg 14/12 está no EXDATE
  "12-11 11:00-11:40 Call lead, Maria",
  "12-11 12:00-12:30 diario movido pra 12h", // RECURRENCE-ID substitui o das 8h
  "12-11 14:00-14:30 UTC 14h",
  // fora: dia inteiro, TRANSP:TRANSPARENT, STATUS:CANCELLED
]);
console.log("ok", got.length, "eventos");
