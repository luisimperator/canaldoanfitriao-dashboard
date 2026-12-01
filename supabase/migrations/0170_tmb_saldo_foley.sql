-- Saldo e previsão da TMB pelo Foley (Fernando, 01/12: "o Foley pode
-- atualizar pra vocês o que vcs quiserem num cron diário (...) já pode engatar
-- isso aí"). A API da TMB só tem /api/pedidos: não dá saldo, extrato nem
-- repasse. O Foley entra todo dia no painel da TMB e manda um retrato pelo
-- POST /api/foley/tmb.
--
-- • tmb_saldo: um retrato por envio (saldo disponível pra saque, a liberar,
--   previsão de repasse por dia, saques que o painel mostra).
-- • politica_distribuicao_com: com retrato de até 36 h, a TMB deixa de entrar
--   pela média dos saques. Entra o saldo parado lá (menos o que já pingou no
--   Inter depois do retrato) + a previsão por dia; depois do último dia da
--   previsão volta a média. Sem retrato, tudo como antes.

create table if not exists public.tmb_saldo (
  id bigserial primary key,
  criado_em timestamptz not null default now(),
  saldo_disponivel numeric not null default 0,
  saldo_a_liberar numeric,
  previsao jsonb not null default '[]'::jsonb,
  saques jsonb not null default '[]'::jsonb,
  observacao text,
  fonte text not null default 'foley',
  payload jsonb
);
alter table public.tmb_saldo enable row level security;
create index if not exists tmb_saldo_criado_em_idx on public.tmb_saldo (criado_em desc);

create or replace function public.tmb_saldo_registrar(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_saldo numeric;
  v_prev jsonb := '[]'::jsonb;
  v_saques jsonb := '[]'::jsonb;
  v_id bigint;
  e jsonb;
begin
  begin
    v_saldo := (p->>'saldo_disponivel')::numeric;
  exception when others then
    return jsonb_build_object('ok', false, 'erro', 'saldo_disponivel tem que ser número (ex.: 12345.67)');
  end;
  if v_saldo is null or v_saldo < 0 then
    return jsonb_build_object('ok', false, 'erro', 'mande saldo_disponivel (número >= 0)');
  end if;
  if jsonb_typeof(p->'previsao') = 'array' then
    for e in select * from jsonb_array_elements(p->'previsao') loop
      begin
        v_prev := v_prev || jsonb_build_array(jsonb_build_object(
          'data', (e->>'data')::date, 'valor', (e->>'valor')::numeric));
      exception when others then
        return jsonb_build_object('ok', false, 'erro', 'previsao: cada item é {"data":"AAAA-MM-DD","valor":123.45}');
      end;
    end loop;
  end if;
  if jsonb_typeof(p->'saques') = 'array' then
    v_saques := p->'saques';
  end if;
  insert into tmb_saldo (saldo_disponivel, saldo_a_liberar, previsao, saques, observacao, payload)
  values (v_saldo, nullif(p->>'saldo_a_liberar','')::numeric, v_prev, v_saques,
          left(p->>'observacao', 500), p)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id,
    'saldo_disponivel', v_saldo, 'dias_de_previsao', jsonb_array_length(v_prev),
    'previsao_total', (select coalesce(sum((x->>'valor')::numeric), 0) from jsonb_array_elements(v_prev) x));
end;
$$;
revoke all on function public.tmb_saldo_registrar(jsonb) from public, anon, authenticated;

create or replace function public.politica_distribuicao_com(
  p_data date,
  p_saidas_extras jsonb default '[]'::jsonb,
  p_cofre_extra numeric default 0
)
returns jsonb
language sql
stable security definer
set search_path = public
as $function$
  with cfg as (select * from politica_caixa where id = 1),
  h as (select (now() at time zone 'America/Sao_Paulo')::date as d0),
  horizonte as (
    select (date_trunc('month', p_data) + ((select horizonte_meses from cfg) || ' months')::interval
            - interval '1 day')::date as fim
  ),
  prov as (select provisao_caixa() as j),
  caixa as (
    select (j->>'saldo_inter')::numeric
         + coalesce((j->'saldo_eduzz_extrato'->>'valor')::numeric, 0)
         -- dinheiro nosso que saiu da Eduzz e ainda não pingou no Inter
         + coalesce((j->>'saques_transito_total')::numeric, 0)
         -- saldo parado no Asaas; retrato velho não vale (viraria contagem
         -- dupla com o Inter depois que a raspagem cai lá)
         + coalesce((select s.saldo from asaas_saldo s
                     where s.id = 1 and s.atualizado_em > now() - interval '3 hours'), 0) as hoje
    from prov
  ),
  entradas as (
    select (d->>'dia')::date as dia, (d->>'valor')::numeric as valor
    from prov, jsonb_array_elements(j->'pago_por_dia') d
    union all
    select (d->>'dia')::date, (d->>'valor')::numeric
    from prov, jsonb_array_elements(j->'a_vencer_por_dia') d
  ),
  -- só as que ainda não saíram do banco, inclusive as vencidas; mais as
  -- saídas que a prévia do mês que vem acrescenta
  saidas_cad as (
    select (s->>'data')::date as dia, (s->>'valor')::numeric as valor, false as extra
    from prov, jsonb_array_elements(j->'saidas_programadas') s
    union all
    select (e->>'dia')::date, (e->>'valor')::numeric, true
    from jsonb_array_elements(coalesce(p_saidas_extras, '[]'::jsonb)) e
  ),
  -- Retrato do painel da TMB que o Foley manda todo dia (0170). Velho (>36 h)
  -- não vale: aí a TMB volta a entrar só pela média dos saques.
  tmb_snap as (
    select s.criado_em, s.saldo_disponivel, s.previsao
    from tmb_saldo s
    where s.criado_em > now() - interval '36 hours'
    order by s.criado_em desc limit 1
  ),
  -- saque da TMB que pingou no Inter depois do retrato já está no saldo do
  -- Inter: tira do saldo da TMB pra não contar duas vezes
  tmb_saque_depois as (
    select coalesce(sum(t.amount), 0) as valor
    from fin_transactions t, tmb_snap s
    where t.direction = 'in'
      and (coalesce(t.counterparty,'') || ' ' || coalesce(t.description,'')) ~* '\mtmb\M'
      and t.created_at > s.criado_em
  ),
  tmb_parado as (
    select greatest(coalesce((select saldo_disponivel from tmb_snap), 0)
                    - (select valor from tmb_saque_depois), 0) as valor
  ),
  tmb_prev as (
    select (e->>'data')::date as dia, (e->>'valor')::numeric as valor
    from tmb_snap s, jsonb_array_elements(coalesce(s.previsao, '[]'::jsonb)) e
    where (e->>'data')::date > (select d0 from h)
  ),
  -- até onde a previsão da TMB cobre; depois disso volta a média
  tmb_cobre as (
    select case when exists (select 1 from tmb_snap)
                then greatest(coalesce((select max(dia) from tmb_prev), (select d0 from h)), (select d0 from h))
                else (select d0 from h) end as ate
  ),
  rotina as (select despesa_rotina_mensal() / 30.0 as por_dia),
  nova as (select entrada_liquida_diaria() * (select fator_receita_nova from cfg) as por_dia),
  -- TMB: média do que caiu no Inter nos últimos 90 dias (parcelas já
  -- vendidas, líquido de taxa e inadimplência), sem o desconto da receita nova
  tmb as (
    select coalesce(sum(t.amount), 0) / 90.0 as por_dia
    from fin_transactions t, h
    where t.direction = 'in'
      and (coalesce(t.counterparty,'') || ' ' || coalesce(t.description,'')) ~* '\mtmb\M'
      and t.transaction_date between h.d0 - 90 and h.d0 - 1
  ),
  dias as (select generate_series((select d0 from h), (select fim from horizonte), interval '1 day')::date as dia),
  curva as (
    select d.dia,
      (select hoje from caixa)
      + coalesce((select sum(valor) from entradas e where e.dia > (select d0 from h) and e.dia <= d.dia), 0)
      + (select por_dia from nova) * (d.dia - (select d0 from h))
      + (select valor from tmb_parado)
      + coalesce((select sum(valor) from tmb_prev p where p.dia <= d.dia), 0)
      + (select por_dia from tmb) * greatest(d.dia - (select ate from tmb_cobre), 0)
      - coalesce((select sum(valor) from saidas_cad s where s.dia <= d.dia), 0)
      - (select por_dia from rotina) * (d.dia - (select d0 from h)) as saldo
    from dias d
  ),
  vale as (
    select min(saldo) as menor, (array_agg(dia order by saldo))[1] as dia_menor
    from curva where dia >= p_data
  ),
  caixa_na_data as (select saldo from curva where dia = p_data),
  reserva_anterior as (
    select (select reserva_inicial from cfg) + coalesce(sum(valor), 0) + coalesce(p_cofre_extra, 0) as acumulada
    from reserva_mensal where mes < date_trunc('month', p_data)::date
  ),
  colchao as (
    select greatest((select acumulada from reserva_anterior), (select piso_operacional from cfg)) as exigido
  ),
  bolo as (
    select greatest(round((select menor from vale) - (select exigido from colchao), 2), 0) as total
  ),
  fatias as (
    select
      least(
        round((select total from bolo) * (select percentual_reserva_distribuicao from cfg), 2),
        greatest(round(meta_reserva() - (select acumulada from reserva_anterior), 2), 0)
      ) as para_cofre
  )
  select jsonb_build_object(
    'hoje', (select d0 from h),
    'data_distribuicao', p_data,
    'horizonte', (select fim from horizonte),
    'caixa_hoje', round((select hoje from caixa), 2),
    'caixa_na_data', round((select saldo from caixa_na_data), 2),
    'menor_caixa_do_periodo', round((select menor from vale), 2),
    'dia_do_vale', (select dia_menor from vale),
    'despesa_rotina_mes', round(despesa_rotina_mensal(), 2),
    'despesa_total_mes', round(despesa_total_mensal(), 2),
    'entrada_nova_por_dia', round((select por_dia from nova), 2),
    'entrada_tmb_por_dia', round((select por_dia from tmb), 2),
    'piso_operacional', (select piso_operacional from cfg),
    'cofre_antes', round((select acumulada from reserva_anterior), 2),
    'colchao_exigido', round((select exigido from colchao), 2),
    'percentual_reserva', (select percentual_reserva_distribuicao from cfg),
    'disponivel_total', (select total from bolo),
    'vai_pro_cofre', (select para_cofre from fatias),
    'a_distribuir', round((select total from bolo) - (select para_cofre from fatias), 2),
    'cofre_depois', round((select acumulada from reserva_anterior) + (select para_cofre from fatias), 2),
    'meta_valor', round(meta_reserva(), 2),
    'progresso_meta', case when meta_reserva() > 0 then round(
      100 * ((select acumulada from reserva_anterior) + (select para_cofre from fatias)) / meta_reserva(), 1)
      else null end,
    'saidas_previstas_periodo', (select coalesce(round(sum(valor)), 0) from saidas_cad),
    'saidas_vencidas', (select coalesce(round(sum(valor)), 0) from saidas_cad where dia < (select d0 from h)),
    'entradas_contratadas_periodo', (select coalesce(round(sum(valor)), 0) from entradas where dia > (select d0 from h)),
    -- De onde sai o saldo do dia do vale (Fernando, 28/11: "alguma receita vai
    -- existir" — a receita estava na conta, mas não aparecia na tela).
    'composicao', (
      select jsonb_build_object(
        'dia', v.dia_menor,
        'dias', v.dia_menor - (select d0 from h),
        'caixa_hoje', round((select hoje from caixa), 2),
        'entradas_contratadas', round(coalesce((select sum(valor) from entradas e
                                  where e.dia > (select d0 from h) and e.dia <= v.dia_menor), 0), 2),
        'vendas_novas', round((select por_dia from nova) * (v.dia_menor - (select d0 from h)), 2),
        'tmb', round((select valor from tmb_parado)
                     + coalesce((select sum(valor) from tmb_prev p where p.dia <= v.dia_menor), 0)
                     + (select por_dia from tmb) * greatest(v.dia_menor - (select ate from tmb_cobre), 0), 2),
        'tmb_saldo', round((select valor from tmb_parado), 2),
        'tmb_previsao', round(coalesce((select sum(valor) from tmb_prev p where p.dia <= v.dia_menor), 0), 2),
        'tmb_media', round((select por_dia from tmb) * greatest(v.dia_menor - (select ate from tmb_cobre), 0), 2),
        'tmb_retrato_em', (select criado_em from tmb_snap),
        'rotina', round((select por_dia from rotina) * (v.dia_menor - (select d0 from h)), 2),
        'saidas_provisao', round(coalesce((select sum(valor) from saidas_cad s
                                  where not s.extra and s.dia <= v.dia_menor), 0), 2),
        'saidas_extras', round(coalesce((select sum(valor) from saidas_cad s
                                  where s.extra and s.dia <= v.dia_menor), 0), 2),
        'saldo', round(v.menor, 2),
        'ritmo_credito_dia', round(entrada_liquida_diaria(), 2),
        'fator_receita_nova', (select fator_receita_nova from cfg)
      )
      from vale v
    )
  );
$function$;
