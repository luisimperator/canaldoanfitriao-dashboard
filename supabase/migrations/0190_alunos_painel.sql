-- Aba Alunos do painel (Gusta, 18/12): lista de alunos e ficha por aluno com
-- o que o Max coletou (max_facts), os números do mês (max_metrics), compras
-- (sales + TMB) e o último contato com o Max. Só gestor (app_access.is_admin):
-- o porteiro (src/proxy.ts) barra a rota, a página confere de novo e as
-- funções abaixo só devolvem dado pra gestor (painel_eh_gestor) ou service
-- role. Nenhuma tabela do Max ganha policy nova: a leitura é por função.
--
-- max_facts guarda só o último valor de cada chave (unique contact_id,key).
-- Daqui pra frente, cada valor novo ou alterado entra em max_facts_historico
-- (trigger), sem mexer nos dados que já existem e sem nunca travar a escrita
-- do Max (erro no histórico é engolido).

-- 1) Histórico dos fatos -----------------------------------------------------
create table if not exists public.max_facts_historico (
  id bigint generated always as identity primary key,
  contact_id uuid not null,
  key text not null,
  valor_antigo text,
  valor_novo text,
  source text,
  mudou_em timestamptz not null default now()
);
create index if not exists max_facts_historico_contato_idx
  on public.max_facts_historico (contact_id, mudou_em desc);

alter table public.max_facts_historico enable row level security;
revoke all on public.max_facts_historico from public, anon, authenticated;

create or replace function public.max_facts_historico_grava()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  begin
    if tg_op = 'INSERT' then
      insert into public.max_facts_historico (contact_id, key, valor_antigo, valor_novo, source)
      values (new.contact_id, new.key, null, new.value, new.source);
    elsif new.value is distinct from old.value then
      insert into public.max_facts_historico (contact_id, key, valor_antigo, valor_novo, source)
      values (new.contact_id, new.key, old.value, new.value, new.source);
    end if;
  exception when others then
    null; -- o histórico nunca pode travar o Max
  end;
  return null;
end $$;
revoke all on function public.max_facts_historico_grava() from public, anon, authenticated;

drop trigger if exists max_facts_historico_trg on public.max_facts;
create trigger max_facts_historico_trg
  after insert or update of value on public.max_facts
  for each row execute function public.max_facts_historico_grava();

-- 2) Compras por chave de telefone e e-mail ----------------------------------
-- Produto agrupado como no painel: A5E, Gigantes, Black e o resto pelo nome.
create or replace function public.aluno_produto_grupo(p text)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select case
    when p ~* '^max\M' then 'Max IA'
    when p ~* 'black friday hist' then 'Black'
    when p ~* 'anfitri[aã]o 5 estrelas' then 'A5E'
    when p ~* 'gigantes' then 'Gigantes'
    when p ~* 'imers[aã]o' then 'Imersão'
    when p ~* 'encontro' then 'Encontro'
    when p ~* 'airbnb do zero' then 'Airbnb do Zero'
    when p ~* 'subloca' then 'Sublocação'
    when p ~* 'booking' then 'Booking'
    else 'Outros'
  end
$$;

-- Todas as compras (Eduzz/Asaas em sales, TMB em tmb_pedidos_raw), com a
-- chave de telefone (DDD + 8 últimos) e o e-mail em minúsculas.
create or replace function public.alunos_compras_base()
returns table(chave text, email text, product text, grupo text, sale_date date,
              amount numeric, fonte text, status text, paga boolean)
language sql stable security definer
set search_path = ''
as $$
  select public.lead_fone_chave(l.phone),
         lower(trim(coalesce(s.buyer_email, l.email))),
         s.product,
         public.aluno_produto_grupo(s.product),
         s.sale_date,
         s.amount,
         coalesce(s.fonte, 'eduzz'),
         s.status,
         s.status = 'paga'
    from public.sales s
    left join public.leads l on l.id = s.lead_id
  union all
  select public.lead_fone_chave(t.data->>'telefone'),
         lower(trim(t.email)),
         t.lancamento,
         public.aluno_produto_grupo(t.lancamento),
         coalesce(t.data_efetivado::date, t.criado_em::date),
         t.valor_total,
         'tmb',
         concat_ws(' / ', t.status_pedido, t.status_financeiro),
         t.status_pedido = 'Efetivado'
    from public.tmb_pedidos_raw t
$$;
revoke all on function public.alunos_compras_base() from public, anon, authenticated;

-- 3) Lista (só gestor) --------------------------------------------------------
-- Busca (nome, telefone, e-mail), filtro por produto ('A5E', 'Gigantes',
-- 'Black', 'sem_compra') e paginação (o PostgREST corta em 1.000 linhas);
-- "total" é o total filtrado, repetido em cada linha.
drop function if exists public.alunos_lista();
create or replace function public.alunos_lista(p_busca text default null, p_produto text default null,
                                               p_limite int default 100, p_offset int default 0)
returns table(contact_id uuid, nome text, telefone text, email text, cidade text,
              imoveis text, papel text, produtos jsonb, ultimo_contato timestamptz,
              meses_com_numeros int, fatos int, total bigint)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_busca text := nullif(lower(trim(coalesce(p_busca, ''))), '');
  v_dig text := nullif(regexp_replace(coalesce(p_busca, ''), '\D', '', 'g'), '');
begin
  if not public.painel_eh_gestor() and coalesce(auth.role(), '') <> 'service_role' then
    return;
  end if;
  return query
  with contatos as materialized (
    select c.id, c.name, c.phone, public.lead_fone_chave(c.phone) as chave, c.last_seen_at
      from public.max_contacts c
     where c.source in ('whatsapp', 'app')
       and c.phone not in ('5511961859863', '5511931453251', '5511980594374', '5511995867183')
  ),
  leads_ch as materialized (
    select public.lead_fone_chave(l.phone) as chave, lower(trim(l.email)) as email
      from public.leads l
     where l.merged_into is null and l.email is not null and l.email <> '' and l.phone is not null
  ),
  emails as materialized (
    select ct.id, min(lc.email) as email
      from contatos ct join leads_ch lc on lc.chave = ct.chave
     group by ct.id
  ),
  emails_todos as materialized (
    select ct.id, lc.email from contatos ct join leads_ch lc on lc.chave = ct.chave
  ),
  compras as materialized (select * from public.alunos_compras_base() b where b.paga),
  casadas as materialized (
    select ct.id, cp.grupo, cp.sale_date from contatos ct join compras cp on cp.chave = ct.chave
    union all
    select et.id, cp.grupo, cp.sale_date from emails_todos et join compras cp on cp.email = et.email
  ),
  prod as materialized (
    select x.id, jsonb_agg(jsonb_build_object('p', x.grupo, 'd', x.d) order by x.d) as produtos,
           array_agg(x.grupo) as grupos
      from (select k.id, k.grupo, min(k.sale_date) as d from casadas k group by k.id, k.grupo) x
     group by x.id
  ),
  ult as materialized (
    select m.contact_id, max(m.created_at) as em
      from public.max_messages m
     where m.direction = 'in'
     group by m.contact_id
  ),
  fat as materialized (
    select f.contact_id,
           max(f.value) filter (where f.key = 'cidade') as cidade,
           max(f.value) filter (where f.key = 'imoveis') as imoveis,
           max(f.value) filter (where f.key = 'papel') as papel,
           count(*) filter (where not f.skipped)::int as n
      from public.max_facts f
     group by f.contact_id
  ),
  met as materialized (
    select mm.contact_id, count(*)::int as n from public.max_metrics mm group by mm.contact_id
  ),
  base as (
    select ct.id, ct.name, ct.phone, e.email, fa.cidade, fa.imoveis, fa.papel,
           coalesce(p.produtos, '[]'::jsonb) as produtos, p.grupos,
           coalesce(u.em, ct.last_seen_at) as ultimo,
           coalesce(me.n, 0) as nm, coalesce(fa.n, 0) as nf
      from contatos ct
      left join emails e on e.id = ct.id
      left join prod p on p.id = ct.id
      left join ult u on u.contact_id = ct.id
      left join fat fa on fa.contact_id = ct.id
      left join met me on me.contact_id = ct.id
     where u.em is not null or fa.n > 0 or me.n > 0
  ),
  filtrada as (
    select b.* from base b
     where (v_busca is null
            or lower(coalesce(b.name, '')) like '%' || v_busca || '%'
            or lower(coalesce(b.email, '')) like '%' || v_busca || '%'
            or exists (select 1 from emails_todos et where et.id = b.id and et.email like '%' || v_busca || '%')
            or (v_dig is not null and length(v_dig) >= 4 and b.phone like '%' || v_dig || '%'))
       and (p_produto is null or p_produto = ''
            or (p_produto = 'sem_compra' and b.grupos is null)
            or (p_produto <> 'sem_compra' and p_produto = any (coalesce(b.grupos, '{}'::text[]))))
  )
  select f.id, f.name, f.phone, f.email, f.cidade, f.imoveis, f.papel, f.produtos, f.ultimo,
         f.nm, f.nf, count(*) over ()
    from filtrada f
   order by f.ultimo desc nulls last
   limit greatest(1, least(coalesce(p_limite, 100), 1000))
  offset greatest(0, coalesce(p_offset, 0));
end $$;
revoke all on function public.alunos_lista(text, text, int, int) from public, anon;
grant execute on function public.alunos_lista(text, text, int, int) to authenticated, service_role;

-- 4) Ficha (só gestor) ---------------------------------------------------------
-- Um jsonb com: contato, fatos (com data), histórico de fatos, números do mês,
-- compras (todas, com status), mensagens do Max com link de aula (Nutror) e
-- mensagens do aluno com link de anúncio (Airbnb/Booking). O recorte dos
-- links é feito na página.
create or replace function public.alunos_ficha(p_contact uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.max_contacts;
  v_chave text;
  v_emails text[];
begin
  if not public.painel_eh_gestor() and coalesce(auth.role(), '') <> 'service_role' then
    return null;
  end if;
  select * into c from public.max_contacts where id = p_contact;
  if not found then return null; end if;
  v_chave := public.lead_fone_chave(c.phone);
  select array_agg(distinct lower(trim(l.email))) into v_emails
    from public.leads l
   where v_chave is not null and l.merged_into is null and l.email is not null and l.email <> ''
     and public.lead_fone_chave(l.phone) = v_chave;

  return jsonb_build_object(
    'contato', jsonb_build_object(
      'id', c.id, 'nome', c.name, 'telefone', c.phone, 'emails', coalesce(to_jsonb(v_emails), '[]'::jsonb),
      'desde', c.created_at, 'visto_em', c.last_seen_at,
      'usa_app', exists (select 1 from public.max_messages m where m.contact_id = c.id and m.channel = 'app'),
      'mensagens', (select count(*) from public.max_messages m where m.contact_id = c.id),
      'ultimo_contato', (select max(m.created_at) from public.max_messages m where m.contact_id = c.id and m.direction = 'in')
    ),
    'fatos', coalesce((
      select jsonb_agg(jsonb_build_object('key', f.key, 'value', f.value, 'skipped', f.skipped, 'source', f.source,
                                          'criado', f.created_at, 'atualizado', f.updated_at) order by f.created_at)
        from public.max_facts f where f.contact_id = c.id), '[]'::jsonb),
    'historico', coalesce((
      select jsonb_agg(jsonb_build_object('key', h.key, 'de', h.valor_antigo, 'para', h.valor_novo, 'em', h.mudou_em) order by h.mudou_em desc)
        from (select * from public.max_facts_historico h where h.contact_id = c.id order by h.mudou_em desc limit 200) h), '[]'::jsonb),
    'metricas', coalesce((
      select jsonb_agg(jsonb_build_object('mes', mm.month, 'faturamento', mm.revenue, 'ocupacao', mm.occupancy,
                                          'diaria', mm.daily_rate, 'source', mm.source, 'atualizado', mm.updated_at) order by mm.month)
        from public.max_metrics mm where mm.contact_id = c.id), '[]'::jsonb),
    'compras', coalesce((
      select jsonb_agg(jsonb_build_object('produto', b.product, 'grupo', b.grupo, 'data', b.sale_date, 'valor', b.amount,
                                          'fonte', b.fonte, 'status', b.status, 'paga', b.paga) order by b.sale_date desc)
        from public.alunos_compras_base() b
       where (v_chave is not null and b.chave = v_chave) or (v_emails is not null and b.email = any (v_emails))), '[]'::jsonb),
    'aulas', coalesce((
      select jsonb_agg(jsonb_build_object('em', m.created_at, 'texto', m.body) order by m.created_at)
        from (select m.created_at, left(m.body, 6000) as body from public.max_messages m
               where m.contact_id = c.id and m.direction = 'out' and m.body like '%nutror.com/curso/%'
               order by m.created_at desc limit 150) m), '[]'::jsonb),
    'anuncios', coalesce((
      select jsonb_agg(jsonb_build_object('em', m.created_at, 'texto', m.body) order by m.created_at)
        from (select m.created_at, left(m.body, 3000) as body from public.max_messages m
               where m.contact_id = c.id and m.direction = 'in'
                 and m.body ~* '(airbnb\.[a-z.]+/|abnb\.me/|booking\.com/)'
               order by m.created_at desc limit 100) m), '[]'::jsonb)
  );
end $$;
revoke all on function public.alunos_ficha(uuid) from public, anon;
grant execute on function public.alunos_ficha(uuid) to authenticated, service_role;
