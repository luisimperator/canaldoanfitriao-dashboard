-- Aplicações da Mentoria Alfaiate (formulário público
-- link.canaldoanfitriao.com.br/aplicacao, Fernando 07/12). Mesmo desenho do
-- public.diagnostico_fichas: só gestor do painel (app_access.is_admin) lê; a
-- escrita é só pela rota do servidor (service role). Anônimo não vê nada.
-- avisado_em: preenchido pelo robô local do Foley (foley-aplicacao-aviso)
-- depois de mandar a aplicação no grupo High Ticket do WhatsApp.

create table public.aplicacoes (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  status text not null default 'incompleta' check (status in ('incompleta','enviada')),
  lead text,
  nome text, whatsapp text, whatsapp_chave text, email text,
  decisores text, cidade_imoveis text, modelo text, faturamento_faixa text,
  meta_12m text, trava text, pagamento text, inicio text, por_que_agora text,
  respostas jsonb not null default '{}'::jsonb,
  ultima_pergunta integer,
  utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text,
  origem text, landing_url text, user_agent text,
  teste boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  enviado_em timestamptz,
  avisado_em timestamptz
);
create index aplicacoes_created_idx on public.aplicacoes (created_at desc);
create index aplicacoes_aviso_idx on public.aplicacoes (enviado_em) where avisado_em is null;

create or replace function public.aplicacoes_touch()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger aplicacoes_updated_at before update on public.aplicacoes
  for each row execute function public.aplicacoes_touch();

alter table public.aplicacoes enable row level security;
revoke all on public.aplicacoes from anon, authenticated;
grant select on public.aplicacoes to authenticated;
create policy aplicacoes_select_gestor on public.aplicacoes
  for select to authenticated using (public.painel_eh_gestor());
