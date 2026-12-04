-- Fichas do formulário público link.canaldoanfitriao.com.br/diagnostico
-- (leads pra call). Só os gestores do painel (app_access.is_admin) leem;
-- a escrita é só pela rota do servidor (service role). Anônimo não vê nada.

create or replace function public.painel_eh_gestor()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select a.is_admin from public.app_access a where a.user_id = auth.uid()), false)
$$;
revoke all on function public.painel_eh_gestor() from public, anon;
grant execute on function public.painel_eh_gestor() to authenticated, service_role;

create table public.diagnostico_fichas (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  status text not null default 'incompleto' check (status in ('incompleto','perfil','sem_perfil')),
  nome text, whatsapp text, whatsapp_chave text, email text, cidade text,
  imoveis_faixa text, imoveis_tipo text, faturamento_faixa text,
  dificuldade text, meta_12m text, horas_semana text, investir text, decide_com text, periodo text,
  respostas jsonb not null default '{}'::jsonb,
  ultima_pergunta integer,
  utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text,
  fbclid text, fbp text, fbc text, origem text, landing_url text, user_agent text,
  mailchimp_ok boolean, mailchimp_erro text, mailchimp_em timestamptz,
  teste boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  enviado_em timestamptz
);
create index diagnostico_fichas_created_idx on public.diagnostico_fichas (created_at desc);
create index diagnostico_fichas_email_idx on public.diagnostico_fichas (lower(email));
create index diagnostico_fichas_wa_idx on public.diagnostico_fichas (whatsapp_chave);

create or replace function public.diagnostico_fichas_touch()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger diagnostico_fichas_updated_at before update on public.diagnostico_fichas
  for each row execute function public.diagnostico_fichas_touch();

alter table public.diagnostico_fichas enable row level security;
revoke all on public.diagnostico_fichas from anon, authenticated;
grant select on public.diagnostico_fichas to authenticated;
create policy diagnostico_fichas_select_gestor on public.diagnostico_fichas
  for select to authenticated using (public.painel_eh_gestor());

-- Compras do CdA da pessoa da ficha (public.sales), por e-mail ou por
-- telefone (DDD + 8 últimos dígitos do leads.phone). Só gestor.
create or replace function public.diagnostico_compras(p_ficha uuid)
returns table(sale_date date, product text, status text, amount numeric, fonte text, casou_por text)
language plpgsql stable security definer
set search_path = ''
as $$
declare f public.diagnostico_fichas;
begin
  if not public.painel_eh_gestor() and coalesce(auth.role(),'') <> 'service_role' then
    return;
  end if;
  select * into f from public.diagnostico_fichas where id = p_ficha;
  if not found then return; end if;
  return query
  select s.sale_date, s.product, s.status, s.amount, s.fonte,
         case when f.email is not null and lower(s.buyer_email) = lower(f.email) then 'e-mail' else 'telefone' end
  from public.sales s
  left join public.leads l on l.id = s.lead_id
  where (f.email is not null and lower(s.buyer_email) = lower(trim(f.email)))
     or (f.whatsapp_chave is not null and l.phone is not null and
         (left(regexp_replace(regexp_replace(l.phone,'\D','','g'),'^55(?=\d{10,11}$)',''),2) || right(regexp_replace(l.phone,'\D','','g'),8)) = f.whatsapp_chave)
  order by s.sale_date desc
  limit 100;
end $$;
revoke all on function public.diagnostico_compras(uuid) from public, anon;
grant execute on function public.diagnostico_compras(uuid) to authenticated, service_role;
