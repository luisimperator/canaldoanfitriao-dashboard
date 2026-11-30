-- WhatsApp do Max (aba /whatsapp-max): leitor só leitura das conversas do Max,
-- lendo o espelho max_messages/max_contacts (o mesmo do app do Max).
--
-- O espelho grava como mensagem "in" alguns registros internos do agente
-- (resultado de comando "Exec completed ...", lembrete "[cron:...]") e como
-- "out" os avisos de troca de modelo. Não são do cliente nem do Max: a página
-- esconde tudo o que max_msg_interna() reconhece.

create or replace function public.max_msg_interna(b text)
returns boolean
language sql
immutable parallel safe
as $$
  select coalesce(
       b ~* '^\s*exec (completed|failed|denied|started|timed out|aborted)\M'
    or b ~  '^\s*\[cron:'
    or b ~* '^\s*(model switched from|selected model|model fallback)\M'
    or b ~* '^\s*(NO_REPLY|HEARTBEAT_OK)\s*$'
    or b ~* '^\s*system:\s'
    or b ~* '^\s*\[(subagent|queued|system message)'
    or b ~* 'continuing your interrupted request'
  , false)
$$;

-- Quem é a pessoa, pelo telefone (lead_fone_chave = DDD + 8 últimos dígitos):
-- equipe (donos no Max), assinante do Max IA, aluno (mesma regra de aluno do
-- Téo: material educacional pago, ou membro dos grupos A5E/Gigantes) ou lead.
create or replace function public.max_whatsapp_lista(p_limite int default 1000)
returns table (
  contact_id uuid,
  nome text,
  telefone text,
  perfil text,
  produtos text,
  ultima_em timestamptz,
  ultimo_texto text,
  ultimo_tipo text,
  ultimo_de text,
  ultimo_canal text,
  total bigint,
  usa_app boolean
)
language sql
stable
as $$
  with msgs as materialized (
    -- O texto interno sempre começa com a marca: basta olhar o começo
    -- (há mensagens com PDF inteiro extraído, de dezenas de KB).
    select m.contact_id, m.created_at, m.seq, left(m.body, 400) as body, m.kind, m.direction, m.channel
      from public.max_messages m
     where not public.max_msg_interna(left(m.body, 400))
  ),
  ult as materialized (
    select distinct on (contact_id) contact_id, created_at, body, kind, direction, channel
      from msgs
     order by contact_id, created_at desc, seq desc
  ),
  qtd as materialized (
    select contact_id, count(*) as total, bool_or(channel = 'app') as usa_app
      from msgs group by contact_id
  ),
  contatos as materialized (
    select c.id, c.name, c.phone, public.lead_fone_chave(c.phone) as chave
      from public.max_contacts c
  ),
  compras as materialized (
    select public.lead_fone_chave(l.phone) as chave,
           bool_or(s.product ~* '^max\M') as max_ia,
           bool_or(s.product ~* '(anfitri[aã]o 5 estrelas|gigantes|subloca|booking|black friday hist|decora[cç][aã]o|fotografia|imers[aã]o|encontro|airbnb do zero)') as aluno,
           string_agg(distinct case
             when s.product ~* '^max\M' then 'Max IA'
             when s.product ~* 'black friday hist' then 'Black'
             when s.product ~* 'anfitri[aã]o 5 estrelas' then 'A5E'
             when s.product ~* 'gigantes' then 'Gigantes'
             when s.product ~* 'imers[aã]o' then 'Imersão'
             when s.product ~* 'encontro' then 'Encontro'
             when s.product ~* 'airbnb do zero' then 'Airbnb do Zero'
             when s.product ~* 'subloca' then 'Sublocação'
             when s.product ~* 'booking' then 'Booking'
           end, ', ') as produtos
      from public.sales s
      join public.leads l on l.id = s.lead_id
     where s.status = 'paga' and l.phone is not null
     group by 1
  ),
  membros as materialized (
    select chave,
           string_agg(distinct case grupo when 'a5e' then 'grupo A5E' when 'gigantes' then 'grupo Gigantes' else grupo end, ', ') as grupos
      from (select public.lead_fone_chave(telefone) as chave, grupo from public.foley_membros) f
     where chave is not null
     group by chave
  )
  select c.id,
         c.name,
         c.phone,
         case
           when c.phone in ('5511961859863', '5511931453251', '5511980594374', '5511995867183') then 'equipe'
           when coalesce(cp.max_ia, false) then 'assinante'
           when coalesce(cp.aluno, false) or mb.chave is not null then 'aluno'
           else 'lead'
         end,
         nullif(concat_ws(', ', cp.produtos, mb.grupos), ''),
         u.created_at,
         left(u.body, 160),
         u.kind,
         case when u.direction = 'in' then 'cliente' else 'max' end,
         u.channel,
         q.total,
         q.usa_app
    from ult u
    join contatos c on c.id = u.contact_id
    join qtd q on q.contact_id = u.contact_id
    left join compras cp on cp.chave = c.chave
    left join membros mb on mb.chave = c.chave
   order by u.created_at desc
   limit greatest(1, least(coalesce(p_limite, 1000), 2000))
$$;

revoke all on function public.max_whatsapp_lista(int) from public, anon, authenticated;
grant execute on function public.max_whatsapp_lista(int) to service_role;
