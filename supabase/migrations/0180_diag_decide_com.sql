-- Gusta 04/12 14h26: quem decide junto (sócio/cônjuge) no Diagnóstico, também no convite direto (sem formulário).
alter table public.diagnostico_agenda add column if not exists decide_com text;
