-- Diagnóstico da operação com o Fernando (Gusta, 04/12): convite pelo Unnichat,
-- o Téo marca o horário, o robô do Foley cria a agenda (Google, com Meet) e
-- manda o link e o lembrete. Só service role (Téo e Foley) mexe nestas tabelas.

-- Quem recebeu o convite (template diag_*), pela chave do telefone (DDD + 8 últimos).
create table if not exists public.diagnostico_convites (
  chave text primary key,
  telefone text not null,
  contact_id text,
  nome text,
  template text not null,
  lote text,
  enviado_em timestamptz not null default now()
);

-- Horários marcados pelo Téo (um lead por horário).
create table if not exists public.diagnostico_agenda (
  id uuid primary key default gen_random_uuid(),
  contact_id text not null,
  nome text,
  telefone text,
  email text,
  ficha_id uuid,
  inicio timestamptz,
  status text not null default 'marcado' check (status in ('marcado', 'cancelado', 'outro_dia', 'feito')),
  pedido text,
  evento_luis text,
  evento_gravacoes text,
  meet_url text,
  link_enviado_em timestamptz,
  lembrete_em timestamptz,
  avisado_em timestamptz,
  cancelado_em timestamptz,
  removido_em timestamptz,
  criado_em timestamptz not null default now()
);
create unique index if not exists diagnostico_agenda_um_por_horario
  on public.diagnostico_agenda (inicio) where status = 'marcado';
create index if not exists diagnostico_agenda_contato on public.diagnostico_agenda (contact_id);

alter table public.diagnostico_convites enable row level security;
alter table public.diagnostico_agenda enable row level security;
revoke all on public.diagnostico_convites from anon, authenticated;
revoke all on public.diagnostico_agenda from anon, authenticated;

-- Liga/desliga sem deploy: {"ate": ISO, "horarios": [ISO...], "duracao": 45, "telefones_teste": [...]}
alter table public.teo_config add column if not exists diagnostico jsonb;
