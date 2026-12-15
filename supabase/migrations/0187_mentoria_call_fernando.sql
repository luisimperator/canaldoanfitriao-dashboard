-- 0187 Call de mentoria com o Fernando marcada pelo Max (Gusta, 15/12/2026 11h52, grupo Max o Concierge - Tech Support).
-- Mesmo desenho do Diagnóstico de 04/12 (0177/0178/0181), mas:
--   * só pra telefone LIBERADO pelos sócios (mentoria_call_liberados: quem liberou e quando);
--   * horários com DATA nos próximos dias úteis, calculados por um robô sem IA (Foley) a partir da agenda
--     pessoal do Fernando (CalDAV luis.imperator) + Gravações, dentro da janela de teo_config.mentoria_call;
--   * ficha montada pelo Max na conversa (sem formulário), gravada por mentoria_max_ficha;
--   * só com o Fernando (nunca vendedor). O robô do Foley cria Teams + eventos e manda link/lembrete pela conversa do Max.
-- Papel max_diag_ponte (DSN já na VPS do Max) ganha EXECUTE só nas funções mentoria_max_*.

alter table public.teo_config add column if not exists mentoria_call jsonb;
update public.teo_config set mentoria_call = jsonb_build_object(
  'ligado', false,                       -- liga valendo só com ok dos sócios (trava 2)
  'janela', jsonb_build_object('dias_semana', jsonb_build_array(1,2,3,4,5), 'inicio', '13:30', 'fim', '18:00'),
  'janela_status', 'PROVISÓRIA (igual ao diagnóstico de 04/12): falta o Fernando confirmar',
  'duracao', 45, 'intervalo', 15, 'antecedencia_h', 3, 'dias_uteis', 5, 'passo_min', 30,
  'pular_datas', jsonb_build_array('2026-12-24','2026-12-25','2026-12-31','2027-01-01'),
  'sala', 'teams', 'telefones_teste', jsonb_build_array('5511995867183'))
where id = 1 and mentoria_call is null;

create table if not exists public.mentoria_call_liberados (
  chave text primary key,                -- diag_chave(telefone)
  telefone text not null,
  nome text,
  liberado_por text not null,            -- 'Gusta', 'Fernando'
  liberado_em timestamptz not null default now(),
  motivo text,
  ativo boolean not null default true,
  teste boolean not null default false
);

create table if not exists public.mentoria_call_livres (
  inicio timestamptz primary key,
  calculado_em timestamptz not null default now()
);

create table if not exists public.mentoria_call_fichas (
  chave text primary key,
  telefone text not null,
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.mentoria_calls (
  id uuid primary key default gen_random_uuid(),
  contact_id text not null,              -- 'mentoria:<telefone>'
  telefone text not null,
  nome text,
  email text,
  inicio timestamptz,
  status text not null check (status in ('marcado','cancelado','outro_dia','feito')),
  ficha jsonb,
  decide_com text,
  pedido text,
  canal text not null default 'max' check (canal in ('max')),
  teste boolean not null default false,
  evento_gravacoes text, evento_luis text, teams_evento text, meet_url text, teo_call_id uuid,
  link_enviado_em timestamptz, briefing_em timestamptz, briefing_1h_em timestamptz, lembrete_em timestamptz,
  avisado_em timestamptz, cancelado_em timestamptz, removido_em timestamptz,
  criado_em timestamptz not null default now()
);
create unique index if not exists mentoria_calls_um_por_horario on public.mentoria_calls (inicio) where status = 'marcado';
create index if not exists mentoria_calls_contato on public.mentoria_calls (contact_id);
alter table public.mentoria_call_liberados enable row level security;
alter table public.mentoria_call_livres enable row level security;
alter table public.mentoria_call_fichas enable row level security;
alter table public.mentoria_calls enable row level security;

-- Campos que o Max PRECISA ter antes de marcar (Gusta 15/12: "o Fernando tem que chegar sabendo quem é a pessoa").
create or replace function public._mc_campos() returns text[] language sql immutable as $$
  select array['imoveis','cidade','gestao','faturamento','dificuldade','objetivo','decide_com','email']
$$;

create or replace function public._mc_cfg() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(mentoria_call, '{}'::jsonb) from teo_config where id = 1
$$;

create or replace function public._mc_teste(tel text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from jsonb_array_elements_text(coalesce(public._mc_cfg()->'telefones_teste', '[]')) t
                 where public.diag_chave(t) = public.diag_chave(tel))
$$;

create or replace function public._mc_liberado(tel text) returns mentoria_call_liberados language sql stable
security definer set search_path = public as $$
  select * from mentoria_call_liberados where chave = public.diag_chave(tel) and ativo
$$;

-- pode marcar agora? liberado pelos sócios E (processo ligado OU telefone de teste)
create or replace function public._mc_pode(tel text) returns boolean language sql stable security definer set search_path = public as $$
  select (public._mc_liberado(tel)).chave is not null
     and (coalesce((public._mc_cfg()->>'ligado')::boolean, false) or public._mc_teste(tel))
$$;

create or replace function public._mc_rotulo(h timestamptz) returns text language sql stable as $$
  select (array['domingo','segunda','terça','quarta','quinta','sexta','sábado'])[extract(dow from h at time zone 'America/Sao_Paulo')::int + 1]
         || ' ' || to_char(h at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
$$;

-- Livres que valem pra este telefone: calculados pelo robô há menos de 40 min, >= antecedência,
-- e sem encostar (duração + intervalo) em outra call de mentoria ou diagnóstico marcada depois do cálculo.
create or replace function public._mc_livres(tel text) returns timestamptz[] language sql stable
security definer set search_path = public as $$
  with c as (select (coalesce((public._mc_cfg()->>'duracao')::int, 45) + coalesce((public._mc_cfg()->>'intervalo')::int, 15)) * interval '1 minute' bloco,
                    coalesce((public._mc_cfg()->>'antecedencia_h')::int, 3) * interval '1 hour' ant)
  select coalesce(array_agg(l.inicio order by l.inicio), '{}') from mentoria_call_livres l, c
  where l.calculado_em > now() - interval '40 minutes' and l.inicio > now() + c.ant
    and not exists (select 1 from mentoria_calls m where m.status = 'marcado' and m.contact_id <> 'mentoria:' || public._diag_max_tel(tel)
                    and m.inicio > l.inicio - c.bloco and m.inicio < l.inicio + c.bloco)
    and not exists (select 1 from diagnostico_agenda d where d.status = 'marcado'
                    and d.inicio > l.inicio - c.bloco and d.inicio < l.inicio + c.bloco)
$$;

create or replace function public._mc_faltando(dados jsonb) returns text[] language sql immutable as $$
  select coalesce(array_agg(k), '{}') from unnest(public._mc_campos()) k
  where coalesce(trim(dados->>k), '') = ''
$$;

create or replace function public.mentoria_max_ver(p_tel text) returns jsonb language plpgsql stable
security definer set search_path = public as $$
declare l mentoria_call_liberados; f mentoria_call_fichas; a record; lv timestamptz[]; calc timestamptz; begin
  l := public._mc_liberado(p_tel);
  select * into f from mentoria_call_fichas where chave = public.diag_chave(p_tel);
  select inicio, status, meet_url into a from mentoria_calls
   where contact_id = 'mentoria:' || public._diag_max_tel(p_tel) and status in ('marcado','outro_dia') order by criado_em desc limit 1;
  lv := case when public._mc_pode(p_tel) then public._mc_livres(p_tel) else '{}' end;
  select max(calculado_em) into calc from mentoria_call_livres;
  return jsonb_build_object(
    'liberado', l.chave is not null,
    'liberado_por', case when l.chave is not null then l.liberado_por || ' em ' || to_char(l.liberado_em at time zone 'America/Sao_Paulo', 'DD/MM') end,
    'ligado', public._mc_pode(p_tel),
    'ficha', coalesce(f.dados, '{}'::jsonb),
    'ficha_faltando', to_jsonb(public._mc_faltando(coalesce(f.dados, '{}'::jsonb))),
    'livres', (select coalesce(jsonb_agg(jsonb_build_object('hora', to_char(h at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'),
                                                            'rotulo', public._mc_rotulo(h)) order by h), '[]'::jsonb)
               from unnest(lv[1:12]) h),
    'agenda_atualizada', case when calc > now() - interval '40 minutes' then true else false end,
    'duracao_min', coalesce((public._mc_cfg()->>'duracao')::int, 45),
    'marcado', case when a.status = 'marcado' then jsonb_build_object('quando', public._mc_rotulo(a.inicio), 'link_ja_saiu', a.meet_url is not null) end,
    'outro_dia_pedido', coalesce(a.status = 'outro_dia', false));
end $$;

-- Grava/complementa a ficha (merge). Chaves fora da lista vão em 'outros'.
create or replace function public.mentoria_max_ficha(p_tel text, p_dados jsonb) returns jsonb language plpgsql
security definer set search_path = public as $$
declare d jsonb; begin
  if (public._mc_liberado(p_tel)).chave is null then return jsonb_build_object('ok', false, 'motivo', 'telefone não liberado pelos sócios pra call com o Fernando'); end if;
  insert into mentoria_call_fichas (chave, telefone, dados) values (public.diag_chave(p_tel), public._diag_max_tel(p_tel), coalesce(p_dados, '{}'))
  on conflict (chave) do update set dados = mentoria_call_fichas.dados || coalesce(excluded.dados, '{}'), atualizado_em = now()
  returning dados into d;
  return jsonb_build_object('ok', true, 'ficha', d, 'ficha_faltando', to_jsonb(public._mc_faltando(d)));
end $$;

-- Marca (ou remarca) "DD/MM HH:MM". Um por horário; precisa de ficha completa.
create or replace function public.mentoria_max_marcar(p_tel text, p_quando text, p_nome text) returns jsonb language plpgsql
security definer set search_path = public as $$
declare tel text := public._diag_max_tel(p_tel); f mentoria_call_fichas; m text[]; h timestamptz; lv timestamptz[]; falta text[]; tst boolean; begin
  if (public._mc_liberado(p_tel)).chave is null then return jsonb_build_object('ok', false, 'motivo', 'telefone não liberado pelos sócios pra call com o Fernando'); end if;
  if not public._mc_pode(p_tel) then return jsonb_build_object('ok', false, 'motivo', 'processo desligado agora (falta o ok dos sócios)'); end if;
  select * into f from mentoria_call_fichas where chave = public.diag_chave(p_tel);
  falta := public._mc_faltando(coalesce(f.dados, '{}'));
  if array_length(falta, 1) > 0 then return jsonb_build_object('ok', false, 'motivo', 'ficha incompleta', 'ficha_faltando', to_jsonb(falta)); end if;
  m := regexp_match(coalesce(p_quando, ''), '(\d{1,2})/(\d{1,2})\D+(\d{1,2})[:h](\d{2})');
  if m is null then return jsonb_build_object('ok', false, 'motivo', 'use "DD/MM HH:MM" (ex.: "17/12 14:00")'); end if;
  h := make_timestamptz(extract(year from now() at time zone 'America/Sao_Paulo')::int, m[2]::int, m[1]::int, m[3]::int, m[4]::int, 0, 'America/Sao_Paulo');
  if h < now() - interval '30 days' then h := h + interval '1 year'; end if;
  lv := public._mc_livres(p_tel);
  if not (h = any(lv)) then
    return jsonb_build_object('ok', false, 'motivo', 'horário não está livre na agenda do Fernando',
      'livres', (select coalesce(jsonb_agg(jsonb_build_object('hora', to_char(x at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'), 'rotulo', public._mc_rotulo(x)) order by x), '[]') from unnest(lv[1:12]) x));
  end if;
  tst := public._mc_teste(p_tel) or coalesce((public._mc_liberado(p_tel)).teste, false);
  begin
    update mentoria_calls set status = 'cancelado', cancelado_em = now(), pedido = coalesce(pedido, '') || ' (remarcada)'
     where contact_id = 'mentoria:' || tel and status = 'marcado';
    insert into mentoria_calls (contact_id, telefone, nome, email, inicio, status, ficha, decide_com, canal, teste)
    values ('mentoria:' || tel, tel, coalesce(nullif(trim(p_nome), ''), f.dados->>'nome', (public._mc_liberado(p_tel)).nome),
            lower(f.dados->>'email'), h, 'marcado', f.dados, f.dados->>'decide_com', 'max', tst);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'motivo', 'esse horário acabou de ser ocupado');
  end;
  return jsonb_build_object('ok', true, 'quando', public._mc_rotulo(h), 'duracao_min', coalesce((public._mc_cfg()->>'duracao')::int, 45),
    'aviso', 'o link da sala (Teams) chega pela conversa em até 3 min, mandado pelo sistema; não escreva link. O lembrete 1h antes também sai sozinho.');
end $$;

create or replace function public.mentoria_max_desmarcar(p_tel text, p_motivo text) returns jsonb language plpgsql
security definer set search_path = public as $$
declare n int; begin
  update mentoria_calls set status = 'cancelado', cancelado_em = now(), pedido = p_motivo
   where contact_id = 'mentoria:' || public._diag_max_tel(p_tel) and status = 'marcado';
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0, 'motivo', case when n > 0 then 'desmarcada, horário liberado (o robô tira das agendas)' else 'não havia call marcada' end);
end $$;

create or replace function public.mentoria_max_outro_dia(p_tel text, p_nome text, p_pedido text) returns jsonb language plpgsql
security definer set search_path = public as $$
declare tel text := public._diag_max_tel(p_tel); f mentoria_call_fichas; begin
  if (public._mc_liberado(p_tel)).chave is null then return jsonb_build_object('ok', false, 'motivo', 'telefone não liberado pelos sócios pra call com o Fernando'); end if;
  select * into f from mentoria_call_fichas where chave = public.diag_chave(p_tel);
  insert into mentoria_calls (contact_id, telefone, nome, email, status, ficha, pedido, canal, teste)
  values ('mentoria:' || tel, tel, coalesce(nullif(trim(p_nome), ''), f.dados->>'nome'), lower(f.dados->>'email'), 'outro_dia', f.dados, p_pedido, 'max',
          public._mc_teste(p_tel) or coalesce((public._mc_liberado(p_tel)).teste, false));
  return jsonb_build_object('ok', true, 'motivo', 'anotado; o Foley vê a agenda do Fernando com os sócios e você retorna com o horário');
end $$;

revoke all on function public._mc_cfg(), public._mc_teste(text), public._mc_liberado(text), public._mc_pode(text), public._mc_livres(text),
  public.mentoria_max_ver(text), public.mentoria_max_ficha(text, jsonb), public.mentoria_max_marcar(text, text, text),
  public.mentoria_max_desmarcar(text, text), public.mentoria_max_outro_dia(text, text, text) from public, anon, authenticated;
grant execute on function public.mentoria_max_ver(text), public.mentoria_max_ficha(text, jsonb), public.mentoria_max_marcar(text, text, text),
  public.mentoria_max_desmarcar(text, text), public.mentoria_max_outro_dia(text, text, text) to max_diag_ponte;

-- Liberados iniciais
insert into public.mentoria_call_liberados (chave, telefone, nome, liberado_por, liberado_em, motivo, teste) values
  (public.diag_chave('5521967774307'), '5521967774307', 'Ludimila Rodrigues', 'Gusta', '2026-12-15 11:52-03',
   'aluna Gigantes e A5E; áudio do Gusta no Max o Concierge - Tech Support 15/12 11h52', false),
  (public.diag_chave('5511995867183'), '5511995867183', 'Teste Foley', 'Foley (teste)', now(), 'chip do Foley, só teste', true)
on conflict (chave) do nothing;

alter table public.mentoria_calls add column if not exists briefing text;
