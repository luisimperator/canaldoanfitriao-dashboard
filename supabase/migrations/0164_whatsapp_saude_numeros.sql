-- Saúde dos números do WhatsApp (API oficial) na página Custo do WhatsApp
-- (Fernando, 30/11: "consegue adicionar um medidor de saude nos nossos numeros
-- do Meta no painel. Pode ser no Custo do Whatsapp").
--
-- SÓ LEITURA na Meta: o painel só faz GET pelo token do Vault (whatsapp_graph)
-- e nunca mexe em número, modelo ou configuração da conta.
--   · por número: qualidade (verde/amarelo/vermelho), limite de envio, status
--     do número, status do nome de exibição e se a Meta deixa enviar
--     (health_status.can_send_message), com os avisos que ela dá.
--   · por conta (WABA): revisão da conta e modelos pausados, desativados ou
--     com qualidade baixa.
-- Guarda uma linha por número por dia (a leitura mais recente do dia e a PIOR
-- qualidade vista no dia), pra dar pra ver piora no histórico.
-- Lê de hora em hora (pg_cron, minuto 41).
--
-- Os erros 138024/138025 (ligação por SIP não configurada) a Meta devolve em
-- todo número; o CdA não usa ligação pela API, então ficam fora dos avisos.

create table if not exists public.whatsapp_saude_numeros (
  dia date not null,                 -- dia de Brasília
  phone_id text not null,
  waba_id text not null,
  numero text,
  nome text,
  qualidade text,                    -- GREEN, YELLOW, RED, UNKNOWN (última leitura do dia)
  pior_qualidade text,               -- a pior vista no dia
  limite text,                       -- TIER_250, TIER_1K, TIER_10K, TIER_100K, TIER_UNLIMITED
  status text,                       -- CONNECTED, FLAGGED, RESTRICTED, ...
  nome_status text,                  -- APPROVED, PENDING_REVIEW, DECLINED, ...
  pode_enviar text,                  -- AVAILABLE, LIMITED, BLOCKED
  avisos text[] not null default '{}',
  atualizado_em timestamptz not null default now(),
  primary key (dia, phone_id)
);

create table if not exists public.whatsapp_saude_contas (
  dia date not null,
  waba_id text not null,
  nome text,
  revisao text,                      -- account_review_status
  pode_enviar text,
  modelos integer not null default 0,
  pausados integer not null default 0,
  desativados integer not null default 0,
  qualidade_baixa integer not null default 0,
  atualizado_em timestamptz not null default now(),
  primary key (dia, waba_id)
);

alter table public.whatsapp_templates add column if not exists qualidade text;

alter table public.whatsapp_saude_numeros enable row level security;
alter table public.whatsapp_saude_contas enable row level security;
revoke all on public.whatsapp_saude_numeros from anon, authenticated;
revoke all on public.whatsapp_saude_contas from anon, authenticated;

-- GREEN < YELLOW < RED (desconhecido não conta como piora).
create or replace function public.whatsapp_qualidade_peso(p text)
returns int
language sql
immutable
as $$
  select case upper(coalesce(p, '')) when 'GREEN' then 1 when 'YELLOW' then 2 when 'RED' then 3 else 0 end
$$;

create or replace function public.sync_whatsapp_saude()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_dia date := (now() at time zone 'America/Sao_Paulo')::date;
  v_waba record;
  v_resp jsonb;
  v_p jsonb;
  v_ent jsonb;
  v_avisos text[];
  v_caminho text;
  v_pag int;
  v_ids text[];
  n_num int := 0;
  n_tpl int := 0;
  v_erros text[] := '{}';
  c_campos constant text := 'id,display_phone_number,verified_name,quality_rating,status,name_status,'
    || 'messaging_limit_tier,whatsapp_business_manager_messaging_limit,health_status';
begin
  perform http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS', '10000');
  perform http_set_curlopt('CURLOPT_TIMEOUT_MS', '30000');

  -- As contas vêm da whatsapp_wabas (a sync de custos já mantém a lista).
  for v_waba in select waba_id, nome from whatsapp_wabas loop
    -- Números da conta.
    begin
      v_resp := whatsapp_graph('GET', v_waba.waba_id || '/phone_numbers?fields=' || c_campos || '&limit=50', null);
      if v_resp ? 'error' then
        raise exception '%', v_resp->'error'->>'message';
      end if;
      for v_p in select x from jsonb_array_elements(v_resp->'data') x loop
        -- Avisos do próprio número (tira o ruído do SIP).
        v_avisos := '{}';
        for v_ent in
          select e from jsonb_array_elements(coalesce(v_p->'health_status'->'entities', '[]')) e
          where e->>'entity_type' = 'PHONE_NUMBER'
        loop
          v_avisos := v_avisos || coalesce(array(
            select jsonb_array_elements_text(coalesce(v_ent->'additional_info', '[]'))), '{}');
          v_avisos := v_avisos || coalesce(array(
            select er->>'error_description'
            from jsonb_array_elements(coalesce(v_ent->'errors', '[]')) er
            where coalesce(er->>'error_code', '') not in ('138024', '138025')), '{}');
        end loop;

        insert into whatsapp_saude_numeros as s
          (dia, phone_id, waba_id, numero, nome, qualidade, pior_qualidade, limite, status,
           nome_status, pode_enviar, avisos, atualizado_em)
        values (
          v_dia, v_p->>'id', v_waba.waba_id, v_p->>'display_phone_number', v_p->>'verified_name',
          v_p->>'quality_rating', v_p->>'quality_rating',
          coalesce(v_p->>'whatsapp_business_manager_messaging_limit', v_p->>'messaging_limit_tier'),
          v_p->>'status', v_p->>'name_status', v_p->'health_status'->>'can_send_message', v_avisos, now())
        on conflict (dia, phone_id) do update set
          waba_id = excluded.waba_id, numero = excluded.numero, nome = excluded.nome,
          qualidade = excluded.qualidade,
          pior_qualidade = case
            when whatsapp_qualidade_peso(excluded.qualidade) > whatsapp_qualidade_peso(s.pior_qualidade)
            then excluded.qualidade else s.pior_qualidade end,
          limite = excluded.limite, status = excluded.status, nome_status = excluded.nome_status,
          pode_enviar = excluded.pode_enviar, avisos = excluded.avisos, atualizado_em = now();
        n_num := n_num + 1;
      end loop;
    exception when others then
      v_erros := v_erros || (coalesce(v_waba.nome, v_waba.waba_id) || ' números: ' || sqlerrm);
    end;

    -- Modelos da conta: status e qualidade.
    begin
      v_ids := '{}';
      v_caminho := v_waba.waba_id || '/message_templates?fields=id,name,category,status,quality_score&limit=250';
      v_pag := 0;
      while v_caminho is not null and v_pag < 20 loop
        v_resp := whatsapp_graph('GET', v_caminho, null);
        if v_resp ? 'error' then
          raise exception '%', v_resp->'error'->>'message';
        end if;
        insert into whatsapp_templates (template_id, waba_id, nome, categoria, status, qualidade, atualizado_em)
        select x->>'id', v_waba.waba_id, x->>'name', x->>'category', x->>'status',
               x->'quality_score'->>'score', now()
        from jsonb_array_elements(v_resp->'data') x
        on conflict (template_id) do update
          set waba_id = excluded.waba_id, nome = excluded.nome, categoria = excluded.categoria,
              status = excluded.status, qualidade = excluded.qualidade, atualizado_em = now();
        v_ids := v_ids || array(select x->>'id' from jsonb_array_elements(v_resp->'data') x);
        v_caminho := case when v_resp->'paging'->'cursors'->>'after' is not null and v_resp->'paging'->>'next' is not null
          then v_waba.waba_id || '/message_templates?fields=id,name,category,status,quality_score&limit=250&after='
               || (v_resp->'paging'->'cursors'->>'after')
          end;
        v_pag := v_pag + 1;
      end loop;
      n_tpl := n_tpl + coalesce(array_length(v_ids, 1), 0);

      v_resp := whatsapp_graph('GET', v_waba.waba_id || '?fields=name,account_review_status,health_status', null);

      insert into whatsapp_saude_contas as c
        (dia, waba_id, nome, revisao, pode_enviar, modelos, pausados, desativados, qualidade_baixa, atualizado_em)
      select v_dia, v_waba.waba_id, coalesce(v_resp->>'name', v_waba.nome), v_resp->>'account_review_status',
             v_resp->'health_status'->>'can_send_message',
             count(*),
             count(*) filter (where t.status = 'PAUSED'),
             count(*) filter (where t.status in ('DISABLED', 'FLAGGED')),
             count(*) filter (where t.qualidade in ('YELLOW', 'RED')),
             now()
      from whatsapp_templates t
      where t.template_id = any(v_ids)
      on conflict (dia, waba_id) do update set
        nome = excluded.nome, revisao = excluded.revisao, pode_enviar = excluded.pode_enviar,
        modelos = excluded.modelos, pausados = excluded.pausados, desativados = excluded.desativados,
        qualidade_baixa = excluded.qualidade_baixa, atualizado_em = now();
    exception when others then
      v_erros := v_erros || (coalesce(v_waba.nome, v_waba.waba_id) || ' modelos: ' || sqlerrm);
    end;
  end loop;

  insert into webhook_log (source, note, body)
  values ('whatsapp_saude',
          format('saúde lida: %s números, %s modelos%s', n_num, n_tpl,
                 case when cardinality(v_erros) > 0 then ' · ERROS: ' || array_to_string(v_erros, ' · ') else '' end),
          jsonb_build_object('numeros', n_num, 'modelos', n_tpl, 'erros', to_jsonb(v_erros)));

  return jsonb_build_object('numeros', n_num, 'modelos', n_tpl, 'erros', to_jsonb(v_erros));
end;
$$;

revoke all on function public.sync_whatsapp_saude() from public, anon, authenticated;

-- O que a tela lê: estado atual de cada número, histórico e modelos com problema.
create or replace function public.painel_whatsapp_saude(p_dias int default 30)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  with ultimo as (
    select max(dia) as dia from whatsapp_saude_numeros
  )
  select jsonb_build_object(
    'atualizado_em', (select max(atualizado_em) from whatsapp_saude_numeros),
    'numeros', coalesce((
      select jsonb_agg(to_jsonb(n) || jsonb_build_object('conta', w.nome) order by w.nome, n.numero)
      from whatsapp_saude_numeros n
      join ultimo u on n.dia = u.dia
      left join whatsapp_wabas w on w.waba_id = n.waba_id
      where n.atualizado_em > now() - interval '1 day'
    ), '[]'::jsonb),
    'contas', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.nome)
      from whatsapp_saude_contas c
      join ultimo u on c.dia = u.dia
      where c.atualizado_em > now() - interval '1 day'
    ), '[]'::jsonb),
    'historico', coalesce((
      select jsonb_agg(jsonb_build_object(
        'dia', n.dia, 'phone_id', n.phone_id, 'numero', n.numero, 'pior_qualidade', n.pior_qualidade,
        'limite', n.limite, 'status', n.status, 'pode_enviar', n.pode_enviar) order by n.dia, n.numero)
      from whatsapp_saude_numeros n
      where n.dia >= (now() at time zone 'America/Sao_Paulo')::date - greatest(p_dias, 1)
    ), '[]'::jsonb),
    'modelos_problema', coalesce((
      select jsonb_agg(jsonb_build_object(
        'template_id', t.template_id, 'nome', t.nome, 'categoria', t.categoria, 'status', t.status,
        'qualidade', t.qualidade, 'conta', w.nome) order by t.status, t.nome)
      from whatsapp_templates t
      left join whatsapp_wabas w on w.waba_id = t.waba_id
      where t.atualizado_em > now() - interval '1 day'
        and (t.status in ('PAUSED', 'DISABLED', 'FLAGGED') or t.qualidade in ('YELLOW', 'RED'))
    ), '[]'::jsonb)
  )
$$;

revoke all on function public.painel_whatsapp_saude(int) from public, anon, authenticated;
grant execute on function public.painel_whatsapp_saude(int) to service_role;

select cron.unschedule('whatsapp-saude') where exists (select 1 from cron.job where jobname = 'whatsapp-saude');
select cron.schedule('whatsapp-saude', '41 * * * *',
  $$set statement_timeout = '5min'; select public.sync_whatsapp_saude()$$);
