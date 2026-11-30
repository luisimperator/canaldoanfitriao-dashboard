-- 0166: "já conhecidos" (pessoa nova x reentrada no gráfico de Leads) em cache.
--
-- leads_ja_conhecidos() cruza todos os leads com lead_aparicoes e leva ~7 s.
-- Pelo PostgREST (statement_timeout 8 s do authenticator) a chamada do painel
-- estourava e voltava vazia, e todo mundo que já estava na base aparecia como
-- pessoa nova. Agora o resultado fica numa tabela, atualizada a cada 15 min
-- pelo pg_cron, e leads_ja_conhecidos_ids() só lê a tabela.

create table if not exists public.leads_ja_conhecidos_cache (
  id uuid primary key,
  primeira_vez date,
  fonte text,
  atualizado_em timestamptz not null default now()
);

alter table public.leads_ja_conhecidos_cache enable row level security;
revoke all on table public.leads_ja_conhecidos_cache from public, anon, authenticated;
grant select on table public.leads_ja_conhecidos_cache to service_role;

create or replace function public.atualizar_leads_ja_conhecidos()
returns integer
language plpgsql
security definer
set search_path = public
set statement_timeout = '120s'
as $$
declare
  n integer;
begin
  create temporary table _ljc on commit drop as
    select id, primeira_vez, fonte from public.leads_ja_conhecidos();
  delete from public.leads_ja_conhecidos_cache c where not exists (select 1 from _ljc t where t.id = c.id);
  insert into public.leads_ja_conhecidos_cache (id, primeira_vez, fonte, atualizado_em)
    select id, primeira_vez, fonte, now() from _ljc
  on conflict (id) do update
    set primeira_vez = excluded.primeira_vez, fonte = excluded.fonte, atualizado_em = excluded.atualizado_em;
  select count(*) into n from _ljc;
  return n;
end;
$$;

revoke all on function public.atualizar_leads_ja_conhecidos() from public, anon, authenticated;
grant execute on function public.atualizar_leads_ja_conhecidos() to service_role;

create or replace function public.leads_ja_conhecidos_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(id), '{}') from public.leads_ja_conhecidos_cache
$$;

revoke all on function public.leads_ja_conhecidos_ids() from public, anon, authenticated;
grant execute on function public.leads_ja_conhecidos_ids() to service_role;

select public.atualizar_leads_ja_conhecidos();

-- a cada 15 min, depois da fusão pelo telefone (job fundir-leads-telefone)
select cron.schedule(
  'leads-ja-conhecidos-cache',
  '2-59/15 * * * *',
  $c$ select public.atualizar_leads_ja_conhecidos() $c$
);
