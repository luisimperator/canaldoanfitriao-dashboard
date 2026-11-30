-- Leads duplicados pelo TELEFONE (Fernando, 30/11).
--
-- A 0046 juntou a mesma pessoa pelo e-mail, mas o WhatsApp cria um contato novo
-- no Unnichat a cada template que sai pra um número sem conversa aberta (ex.:
-- "inscrição confirmada" da imersão, campanha de ex-alunos). Esse contato chega
-- sem e-mail, o webhook não acha ninguém e nasce uma segunda linha só com o
-- telefone. Na semana 23-29/11 foram ~44 compradores da imersão contados duas
-- vezes no gráfico de Leads.
--
-- Diferente da 0046, aqui NADA é apagado: a duplicata fica na tabela com
-- `merged_into` apontando pra linha principal (o contato do Unnichat continua
-- achando a linha dele, lead_events e conversations seguem indexados pelo
-- unnichat_id dela). Cada fusão fica em `leads_fusoes` com a foto das duas
-- linhas antes, e `desfazer_fusao_lead` / `desfazer_fusoes_lote` voltam atrás.
--
-- Chave do telefone: DDD + 8 últimos dígitos (sem o 55 e sem depender do 9º
-- dígito), a mesma do casamento com a imersão no painel (data.ts chaveFone).
--
-- Só funde linha SEM e-mail. Duas linhas com e-mails diferentes no mesmo
-- telefone podem ser duas pessoas (casal, número da empresa, teste da equipe):
-- ficam como estão.

-- ---------------------------------------------------------------------------
-- 1. Chave do telefone
-- ---------------------------------------------------------------------------

create or replace function public.lead_fone_chave(p text)
 returns text
 language sql
 immutable
 parallel safe
as $function$
  select case
           when length(d) between 10 and 11
            and left(d, 1) <> '0' and substr(d, 2, 1) <> '0'
             then left(d, 2) || right(d, 8)
         end
    from (
      select case when length(x) in (12, 13) and left(x, 2) = '55' then substr(x, 3) else x end as d
        from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as x) a
    ) b
$function$;

alter table public.leads add column if not exists merged_into uuid references public.leads(id);
alter table public.leads add column if not exists merged_at timestamptz;
create index if not exists leads_merged_into_idx on public.leads (merged_into) where merged_into is not null;
create index if not exists leads_fone_chave_idx on public.leads (public.lead_fone_chave(phone));
create index if not exists leads_email_idx on public.leads (email) where email is not null;

comment on column public.leads.merged_into is
  'Duplicata (mesma pessoa pelo telefone): aponta pra linha principal. Não conta como pessoa; ver leads_fusoes.';

-- ---------------------------------------------------------------------------
-- 2. Onde a pessoa já apareceu (e-mail e/ou telefone, e quando)
-- ---------------------------------------------------------------------------

create or replace view public.lead_aparicoes with (security_invoker = true) as
  select lower(trim(l.email)) as email, public.lead_fone_chave(l.phone) as chave,
         'lead'::text as fonte, l.created_at::timestamptz as visto_em, l.id as lead_id
    from public.leads l
  union all
  select lower(trim(l.email)), public.lead_fone_chave(l.extra->>'whatsapp'), 'lead_whatsapp', l.created_at::timestamptz, l.id
    from public.leads l where l.extra ? 'whatsapp'
  union all
  select lower(trim(i.email)), public.lead_fone_chave(i.telefone), 'imersao', coalesce(i.pago_em, i.created_at), null
    from public.imersao_compradores i
  union all
  select lower(trim(e.data->'buyer'->>'email')), public.lead_fone_chave(e.data->'buyer'->>'phone'), 'eduzz', e.created_at, null
    from public.eduzz_sales_raw e
  union all
  select lower(trim(t.email)), public.lead_fone_chave(t.data->>'telefone'), 'tmb', t.criado_em, null
    from public.tmb_pedidos_raw t
  union all
  select lower(trim(a.email_comprador)), null, 'assinatura', a.inicio::timestamptz, null
    from public.assinaturas_eduzz a
  union all
  select lower(trim(m.email)), public.lead_fone_chave(m.telefone), 'grupo', m.visto_em, null
    from public.foley_membros m
  union all
  select lower(trim(c.email)), public.lead_fone_chave(c.telefone), 'campanha_alunos', c.sorteado_em, null
    from public.campanha_alunos c
  union all
  select lower(trim(u.email)), public.lead_fone_chave(u.phone), 'unnichat', u.imported_at, null
    from public.unnichat_contacts u
  union all
  select lower(trim(c.email)), public.lead_fone_chave(c.phone), 'conversa', null, null
    from public.conversations c;

-- Ponte telefone -> e-mail: toda fonte que traz os dois juntos.
create or replace view public.lead_pontes with (security_invoker = true) as
  select distinct email, chave, fonte
    from public.lead_aparicoes
   where email like '%@%' and chave is not null;

revoke all on public.lead_aparicoes, public.lead_pontes from anon, authenticated;

-- A view junta 10 fontes e recalcula a chave de tudo: cara demais pra rodar a
-- cada contato. Cópia com índice, refeita pelo retroativo/cron.
create table if not exists public.lead_pontes_cache (
  email text not null,
  chave text not null,
  fonte text not null,
  primary key (chave, email, fonte)
);
alter table public.lead_pontes_cache enable row level security;

create or replace function public.atualizar_lead_pontes()
 returns int
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare n int;
begin
  delete from lead_pontes_cache;
  insert into lead_pontes_cache (email, chave, fonte)
  select distinct email, chave, fonte from lead_pontes;
  get diagnostics n = row_count;
  return n;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Log das fusões (é o que permite desfazer)
-- ---------------------------------------------------------------------------

create table if not exists public.leads_fusoes (
  id bigserial primary key,
  lote text not null,
  motivo text not null,             -- 'retroativo' | 'ingestao' | 'cron'
  chave text,
  ponte text,                       -- 'fone_igual' | 'imersao' | 'eduzz' | ...
  principal_id uuid not null references public.leads(id),
  duplicata_id uuid not null references public.leads(id),
  principal_antes jsonb not null,
  duplicata_antes jsonb not null,
  vendas_movidas uuid[] not null default '{}',
  feito_em timestamptz not null default now(),
  desfeito_em timestamptz
);
create index if not exists leads_fusoes_dup_idx on public.leads_fusoes (duplicata_id);
create index if not exists leads_fusoes_lote_idx on public.leads_fusoes (lote);
alter table public.leads_fusoes enable row level security;

-- ---------------------------------------------------------------------------
-- 4. Quem é a linha principal de um telefone
-- ---------------------------------------------------------------------------

-- Linha ativa (sem merged_into) COM e-mail que tem esse telefone, direto ou por
-- ponte (o mesmo e-mail apareceu com esse telefone na imersão, Eduzz, TMB...).
-- Uma só = ela. Mais de uma = ambíguo, não funde. Nenhuma = a linha sem e-mail
-- mais antiga com esse telefone (dois contatos do WhatsApp da mesma pessoa).
create or replace function public.lead_principal_por_fone(p_chave text, p_excluir uuid DEFAULT NULL::uuid, p_criado date DEFAULT NULL::date, p_criado_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(principal uuid, ponte text, ambiguo boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_n int;
  v_id uuid;
  v_ponte text;
begin
  if p_chave is null then return; end if;

  with c as (
    select l.id, 'fone_igual'::text as ponte
      from leads l
     where lead_fone_chave(l.phone) = p_chave
       and l.merged_into is null and l.email is not null
       and (p_excluir is null or l.id <> p_excluir)
    union all
    select l.id, min(pc.fonte)
      from lead_pontes_cache pc
      join leads l on l.email = pc.email
     where pc.chave = p_chave
       and l.merged_into is null
       and (p_excluir is null or l.id <> p_excluir)
       and lead_fone_chave(l.phone) is distinct from p_chave
     group by l.id
  )
  select count(distinct c.id), min(c.id::text)::uuid, min(c.ponte) into v_n, v_id, v_ponte from c;

  if v_n = 1 then
    principal := v_id; ponte := v_ponte; ambiguo := false; return next; return;
  elsif v_n > 1 then
    principal := null; ponte := null; ambiguo := true; return next; return;
  end if;

  select l.id into v_id
    from leads l
   where lead_fone_chave(l.phone) = p_chave
     and l.merged_into is null
     and l.email is null
     and (p_excluir is null or l.id <> p_excluir)
     and (p_criado is null or (l.created_at, l.id::text) < (p_criado, coalesce(p_criado_id::text, '')))
   order by l.created_at, l.id
   limit 1;
  if v_id is not null then
    principal := v_id; ponte := 'fone_igual'; ambiguo := false; return next;
  end if;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Fundir duas linhas (sem apagar nada)
-- ---------------------------------------------------------------------------

create or replace function public.lead_tags_uniao(a jsonb, b jsonb)
 returns jsonb
 language sql
 immutable
as $function$
  select coalesce(jsonb_agg(distinct t order by t), '[]'::jsonb)
    from (
      select jsonb_array_elements_text(case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) t
      union
      select jsonb_array_elements_text(case when jsonb_typeof(b) = 'array' then b else '[]'::jsonb end)
    ) u
$function$;

create or replace function public.fundir_lead(
  p_principal uuid, p_dup uuid, p_motivo text, p_ponte text default null, p_lote text default null
)
 returns bigint
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  p leads;
  d leads;
  v_vendas uuid[];
  v_tags jsonb;
  v_ids jsonb;
  v_extra jsonb;
  v_fid bigint;
begin
  select * into p from leads where id = p_principal for update;
  select * into d from leads where id = p_dup for update;
  if p.id is null or d.id is null or p.id = d.id
     or p.merged_into is not null or d.merged_into is not null then
    return null;
  end if;
  -- trava de segurança: duas linhas com e-mails diferentes nunca se fundem
  if p.email is not null and d.email is not null and p.email <> d.email then
    return null;
  end if;

  select coalesce(array_agg(s.id), '{}') into v_vendas from sales s where s.lead_id = d.id;

  insert into leads_fusoes (lote, motivo, chave, ponte, principal_id, duplicata_id,
                            principal_antes, duplicata_antes, vendas_movidas)
  values (coalesce(p_lote, p_motivo || '-' || to_char(now(), 'YYYYMMDD')), p_motivo,
          lead_fone_chave(coalesce(d.phone, p.phone)), p_ponte, p.id, d.id,
          to_jsonb(p), to_jsonb(d), v_vendas)
  returning id into v_fid;

  -- as vendas seguem a pessoa
  update sales set lead_id = p.id where lead_id = d.id;

  v_tags := lead_tags_uniao(p.extra->'tags', d.extra->'tags');
  select coalesce(jsonb_agg(distinct x), '[]'::jsonb) into v_ids
    from (
      select p.unnichat_id x where p.unnichat_id is not null
      union select d.unnichat_id where d.unnichat_id is not null
      union select jsonb_array_elements_text(case when jsonb_typeof(p.extra->'unnichat_ids') = 'array' then p.extra->'unnichat_ids' else '[]' end)
    ) z;

  -- campos do extra: o da principal vale; a duplicata só completa o que falta
  v_extra := (coalesce(d.extra, '{}'::jsonb) - 'tags' - 'unnichat_ids') || coalesce(p.extra, '{}'::jsonb);
  if jsonb_array_length(v_tags) > 0 then v_extra := v_extra || jsonb_build_object('tags', v_tags); end if;
  if jsonb_array_length(v_ids) > 1 then v_extra := v_extra || jsonb_build_object('unnichat_ids', v_ids); end if;

  update leads set
    created_at     = least(p.created_at, d.created_at),
    name           = coalesce(p.name, d.name),
    phone          = coalesce(p.phone, d.phone),
    seller_id      = coalesce(p.seller_id, d.seller_id),
    mql_at         = least(p.mql_at, d.mql_at),
    pipeline_stage = coalesce(p.pipeline_stage, d.pipeline_stage),
    status = case when (case d.status when 'convertido' then 5 when 'quente' then 4 when 'perdido' then 3
                                      when 'lista_espera' then 2 else 1 end)
                     > (case p.status when 'convertido' then 5 when 'quente' then 4 when 'perdido' then 3
                                      when 'lista_espera' then 2 else 1 end)
                  then d.status else p.status end,
    extra          = v_extra,
    updated_at     = now()
  where id = p.id;

  update leads set merged_into = p.id, merged_at = now() where id = d.id;
  return v_fid;
end;
$function$;

-- Duplicata que recebe evento novo do Unnichat: as tags/telefone dela vão pra
-- principal de novo (a duplicata continua com o estado próprio).
create or replace function public.reabsorver_lead(p_dup uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare d leads;
begin
  select * into d from leads where id = p_dup;
  if d.id is null or d.merged_into is null then return; end if;
  update leads p set
    extra = case when jsonb_array_length(lead_tags_uniao(p.extra->'tags', d.extra->'tags')) > 0
                 then coalesce(p.extra, '{}'::jsonb) || jsonb_build_object('tags', lead_tags_uniao(p.extra->'tags', d.extra->'tags'))
                 else p.extra end,
    phone = coalesce(p.phone, d.phone),
    name = coalesce(p.name, d.name),
    mql_at = least(p.mql_at, d.mql_at),
    updated_at = now()
  where p.id = d.merged_into;
end;
$function$;

-- Chamada pelo webhook do Unnichat depois de gravar o contato: duplicata já
-- fundida reabsorve; linha nova sem e-mail com telefone de alguém da base é
-- fundida na hora. Devolve o id da principal (ou null).
create or replace function public.fundir_contato_por_fone(p_unnichat_id text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r leads;
  c record;
begin
  select * into r from leads where unnichat_id = p_unnichat_id;
  if r.id is null then return null; end if;
  if r.merged_into is not null then
    perform reabsorver_lead(r.id);
    return r.merged_into;
  end if;
  if r.email is not null or lead_fone_chave(r.phone) is null then return null; end if;
  -- pessoa que já tem duplicatas apontando pra ela é principal: não vira duplicata
  if exists (select 1 from leads x where x.merged_into = r.id) then return null; end if;
  select * into c from lead_principal_por_fone(lead_fone_chave(r.phone), r.id, r.created_at, r.id);
  if c.principal is null then return null; end if;
  perform fundir_lead(c.principal, r.id, 'ingestao', c.ponte, 'ingestao-' || to_char(now(), 'YYYYMMDD'));
  return c.principal;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Retroativo (dry-run por padrão)
-- ---------------------------------------------------------------------------

create or replace function public.fundir_leads_por_telefone(p_executar boolean default false, p_lote text default null)
 returns table(duplicata uuid, principal uuid, chave text, ponte text, criado date, situacao text)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r record;
  c record;
  v_lote text := coalesce(p_lote, 'retroativo-' || to_char(now(), 'YYYYMMDD-HH24MI'));
begin
  perform atualizar_lead_pontes();
  for r in
    select l.id, l.created_at, lead_fone_chave(l.phone) k
      from leads l
     where l.merged_into is null
       and l.email is null
       and lead_fone_chave(l.phone) is not null
       and not exists (select 1 from leads x where x.merged_into = l.id)
     order by l.created_at, l.id
  loop
    select * into c from lead_principal_por_fone(r.k, r.id, r.created_at, r.id);
    if c.ambiguo then
      duplicata := r.id; principal := null; chave := r.k; ponte := null; criado := r.created_at;
      situacao := 'ambiguo'; return next;
    elsif c.principal is not null then
      duplicata := r.id; principal := c.principal; chave := r.k; ponte := c.ponte; criado := r.created_at;
      situacao := 'funde';
      if p_executar then
        if fundir_lead(c.principal, r.id, case when p_lote like 'cron%' then 'cron' else 'retroativo' end, c.ponte, v_lote) is null then
          situacao := 'pulado';
        end if;
      end if;
      return next;
    end if;
  end loop;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 7. Desfazer
-- ---------------------------------------------------------------------------

-- Volta a duplicata a ser linha própria, devolve as vendas e restaura os campos
-- da principal como estavam antes da fusão. Lote: desfaz da última pra primeira.
create or replace function public.desfazer_fusao_lead(p_fusao bigint)
 returns boolean
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare f leads_fusoes; a jsonb;
begin
  select * into f from leads_fusoes where id = p_fusao and desfeito_em is null for update;
  if f.id is null then return false; end if;
  a := f.principal_antes;
  update leads set merged_into = null, merged_at = null where id = f.duplicata_id;
  update sales set lead_id = f.duplicata_id where id = any(f.vendas_movidas);
  update leads set
    created_at     = (a->>'created_at')::date,
    name           = a->>'name',
    phone          = a->>'phone',
    status         = a->>'status',
    seller_id      = nullif(a->>'seller_id', '')::uuid,
    mql_at         = nullif(a->>'mql_at', '')::timestamptz,
    pipeline_stage = a->>'pipeline_stage',
    extra          = a->'extra',
    updated_at     = now()
  where id = f.principal_id;
  update leads_fusoes set desfeito_em = now() where id = f.id;
  return true;
end;
$function$;

create or replace function public.desfazer_fusoes_lote(p_lote text)
 returns int
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare r record; n int := 0;
begin
  for r in select id from leads_fusoes where lote = p_lote and desfeito_em is null order by id desc loop
    if desfazer_fusao_lead(r.id) then n := n + 1; end if;
  end loop;
  return n;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 8. Gráfico: quem já estava na base antes de virar lead
-- ---------------------------------------------------------------------------

-- Linha ativa cujo e-mail ou telefone já tinha aparecido em QUALQUER fonte
-- (outro lead, compra Eduzz/TMB, imersão, assinatura, grupo, campanha) antes
-- do dia em que ela entrou. O resto é pessoa nova.
create or replace function public.leads_ja_conhecidos()
 returns table(id uuid, primeira_vez date, fonte text)
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  with l as (
    select l.id, l.created_at, lower(trim(l.email)) email, lead_fone_chave(l.phone) chave
      from leads l where l.merged_into is null
  ),
  ap as (
    select a.email, a.chave, a.fonte, (a.visto_em at time zone 'UTC')::date dia, a.lead_id
      from lead_aparicoes a where a.visto_em is not null
  ),
  hits as (
    select l.id, ap.dia, ap.fonte from l join ap on ap.email = l.email
     where l.email is not null and ap.dia < l.created_at and ap.lead_id is distinct from l.id
    union all
    select l.id, ap.dia, ap.fonte from l join ap on ap.chave = l.chave
     where l.chave is not null and ap.dia < l.created_at and ap.lead_id is distinct from l.id
  )
  select distinct on (h.id) h.id, h.dia, h.fonte from hits h order by h.id, h.dia
$function$;

revoke all on function public.fundir_leads_por_telefone(boolean, text) from anon, authenticated;
revoke all on function public.fundir_lead(uuid, uuid, text, text, text) from anon, authenticated;
revoke all on function public.desfazer_fusao_lead(bigint) from anon, authenticated;
revoke all on function public.desfazer_fusoes_lote(text) from anon, authenticated;
revoke all on function public.fundir_contato_por_fone(text) from anon, authenticated;
revoke all on function public.reabsorver_lead(uuid) from anon, authenticated;
revoke all on function public.leads_ja_conhecidos() from anon, authenticated;
revoke all on function public.atualizar_lead_pontes() from anon, authenticated;
revoke all on function public.lead_principal_por_fone(text, uuid, date, uuid) from anon, authenticated;
-- Mesma coisa em uma linha só (array), pro painel não paginar a função cara.
create or replace function public.leads_ja_conhecidos_ids()
 returns uuid[]
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select coalesce(array_agg(id), '{}') from leads_ja_conhecidos()
$function$;
revoke all on function public.leads_ja_conhecidos_ids() from anon, authenticated;
grant execute on function public.leads_ja_conhecidos_ids() to service_role;
grant execute on function public.leads_ja_conhecidos() to service_role;

-- Só o servidor (service_role) chama estas funções.
do $g$
declare f text;
begin
  foreach f in array array[
    'public.fundir_leads_por_telefone(boolean, text)', 'public.fundir_lead(uuid, uuid, text, text, text)',
    'public.desfazer_fusao_lead(bigint)', 'public.desfazer_fusoes_lote(text)', 'public.fundir_contato_por_fone(text)',
    'public.reabsorver_lead(uuid)', 'public.leads_ja_conhecidos()', 'public.leads_ja_conhecidos_ids()',
    'public.lead_principal_por_fone(text, uuid, date, uuid)', 'public.atualizar_lead_pontes()']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end
$g$;

-- ---------------------------------------------------------------------------
-- 9. Rede de segurança: o webhook funde na hora, mas o lead com e-mail pode
-- chegar DEPOIS do contato do WhatsApp (Mailchimp sincroniza de 2 em 2h) e a
-- ponte da imersão/Eduzz só existe depois da compra. A cada 15 min refaz a
-- ponte e funde o que ficou pra trás (lote cron-AAAAMMDD, desfazível).
-- ---------------------------------------------------------------------------
select cron.unschedule('fundir-leads-telefone') where exists (select 1 from cron.job where jobname = 'fundir-leads-telefone');
select cron.schedule('fundir-leads-telefone', '*/15 * * * *',
  $$ select count(*) from public.fundir_leads_por_telefone(true, 'cron-' || to_char(now(), 'YYYYMMDD')) where situacao = 'funde' $$);
