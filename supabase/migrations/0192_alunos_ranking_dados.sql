-- Ranking por dados coletados na aba Alunos (Gusta, 18/12: "tem como rankear
-- por pessoas que tem mais dados coletados?"). Mesma lista da alunos_lista
-- (0190), mais o placar do que o Max já sabe de cada pessoa:
--   fatos  = dados preenchidos (max_facts, sem os pulados)
--   meses  = meses com números (max_metrics: faturamento/ocupação/diária)
--   links  = links de anúncio/perfil (Airbnb/Booking) que o aluno mandou, sem repetir
--   aulas  = aulas (Nutror) que o Max indicou, sem repetir
--   dados  = a soma dos quatro
-- p_ordem = 'dados' ordena pelo placar (empate: último contato); senão,
-- último contato, como antes. Função nova (a alunos_lista fica intacta pra
-- não quebrar a versão no ar durante o deploy). Só gestor, como a 0190.

create or replace function public.alunos_lista_dados(p_busca text default null, p_produto text default null,
                                                     p_limite int default 100, p_offset int default 0,
                                                     p_ordem text default null)
returns table(contact_id uuid, nome text, telefone text, email text, cidade text,
              imoveis text, papel text, produtos jsonb, ultimo_contato timestamptz,
              meses_com_numeros int, fatos int, links int, aulas int, dados int,
              total bigint)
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
  -- Links de anúncio/perfil (Airbnb/Booking) que o aluno mandou, sem repetir
  -- (anúncio do Airbnb pelo id; o resto sem a query string).
  lnk as materialized (
    select x.contact_id, count(distinct x.k)::int as n
      from (
        select m.contact_id,
               coalesce('airbnb:' || substring(u.url from '(?i)airbnb\.[a-z.]+/rooms/(?:plus/)?(\d+)'),
                        case when u.url ~* 'abnb\.me/' then u.url else split_part(u.url, '?', 1) end) as k
          from public.max_messages m
          cross join lateral (
            select regexp_replace(r[1], '[.,;:!?]+$', '') as url
              from regexp_matches(m.body, 'https?://[^\s<>()\]*"'']+', 'g') r
          ) u
         where m.direction = 'in'
           and m.body ~* '(airbnb\.[a-z.]+/|abnb\.me/|booking\.com/)'
           and (u.url ~* 'airbnb\.[a-z.]+/(h/[^/?#]+|rooms/|users/show/)'
                or u.url ~* 'abnb\.me/'
                or u.url ~* 'booking\.com/hotel/')
      ) x
     group by x.contact_id
  ),
  -- Aulas (Nutror) que o Max indicou, sem repetir.
  aul as materialized (
    select m.contact_id, count(distinct u.url)::int as n
      from public.max_messages m
      cross join lateral (
        select regexp_replace(r[1], '[.,;:!?]+$', '') as url
          from regexp_matches(m.body, 'https?://[^\s<>()\]*"'']+', 'g') r
      ) u
     where m.direction = 'out' and m.body like '%nutror.com/curso/%' and u.url like '%nutror.com/curso/%'
     group by m.contact_id
  ),
  base as (
    select ct.id, ct.name, ct.phone, e.email, fa.cidade, fa.imoveis, fa.papel,
           coalesce(p.produtos, '[]'::jsonb) as produtos, p.grupos,
           coalesce(u.em, ct.last_seen_at) as ultimo,
           coalesce(me.n, 0) as nm, coalesce(fa.n, 0) as nf,
           coalesce(lk.n, 0) as nl, coalesce(au.n, 0) as na
      from contatos ct
      left join emails e on e.id = ct.id
      left join prod p on p.id = ct.id
      left join ult u on u.contact_id = ct.id
      left join fat fa on fa.contact_id = ct.id
      left join met me on me.contact_id = ct.id
      left join lnk lk on lk.contact_id = ct.id
      left join aul au on au.contact_id = ct.id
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
         f.nm, f.nf, f.nl, f.na, (f.nf + f.nm + f.nl + f.na)::int, count(*) over ()
    from filtrada f
   order by case when p_ordem = 'dados' then f.nf + f.nm + f.nl + f.na end desc nulls last,
            f.ultimo desc nulls last
   limit greatest(1, least(coalesce(p_limite, 100), 1000))
  offset greatest(0, coalesce(p_offset, 0));
end $$;
revoke all on function public.alunos_lista_dados(text, text, int, int, text) from public, anon;
grant execute on function public.alunos_lista_dados(text, text, int, int, text) to authenticated, service_role;
