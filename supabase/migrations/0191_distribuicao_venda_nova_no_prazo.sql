-- Distribuição: venda nova no prazo do cartão (Fernando, 18/12: "que merda de
-- projeção cagada é essa?" / "a projeção é a gente ficar no negativo?").
--
-- A política somava a venda nova (ritmo de crédito da Eduzz × 0,75) desde o
-- primeiro dia como se o dinheiro caísse no dia da venda. Só que 82% do que a
-- Eduzz credita é cartão, que cai ~30 dias depois — e o cartão vendido nos
-- últimos 30 dias já está nas liberações pagas. Resultado: o mês do cartão
-- entrava duas vezes. Em 18/12 a curva via R$ 294 mil em 10/01; no prazo real
-- são ~R$ 205 mil, e a retirada de R$ 199 mil levava o caixa a −R$ 4 mil em
-- 01/02 (Simples de 20/01 + Meta de 01/02).
--
-- • entrada_nova_perfil(): numa varredura só, o ritmo (o mesmo de
--   entrada_liquida_diaria), a fração que cai em até 3 dias (Pix/boleto, pelo
--   valor líquido) e o prazo mediano do resto (cartão), dos últimos 60 dias.
-- • politica_distribuicao_com: a parte rápida entra desde hoje; a do cartão,
--   só depois do prazo. Devolve também as premissas ('projecao') pra curva da
--   Provisão desenhar a mesma conta.

create or replace function public.entrada_nova_perfil()
returns jsonb
language sql
stable
set search_path = public
as $$
  with s as (
    select (data->'netGain'->>'value')::numeric as net,
           ((data->>'creditDate')::timestamptz at time zone 'America/Sao_Paulo')::date
           - ((data->>'paidAt')::timestamptz at time zone 'America/Sao_Paulo')::date as prazo
    from eduzz_sales_raw
    where status = 'paid'
      and ((data->>'creditDate')::timestamptz at time zone 'America/Sao_Paulo')::date
          between (now() at time zone 'America/Sao_Paulo')::date - 60
              and (now() at time zone 'America/Sao_Paulo')::date - 1
  )
  select jsonb_build_object(
    'ritmo', coalesce(sum(net), 0) / 60.0,
    -- sem paidAt não dá pra medir o prazo: fica fora da fração
    'fracao_rapida', coalesce(
      round(sum(net) filter (where prazo <= 3) / nullif(sum(net) filter (where prazo is not null), 0), 4),
      0.18),
    'lag_lento', least(greatest(coalesce(
      round(percentile_cont(0.5) within group (order by prazo) filter (where prazo > 3))::int, 30), 4), 60)
  )
  from s;
$$;
revoke all on function public.entrada_nova_perfil() from public, anon, authenticated;
grant execute on function public.entrada_nova_perfil() to service_role;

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
  -- Venda nova (0191): o ritmo de crédito da Eduzz × o fator da política,
  -- mas no prazo de cada método. Pix/boleto caem em até 3 dias; cartão cai
  -- ~30 dias depois — e o cartão vendido nos últimos 30 dias já está nas
  -- liberações pagas (entradas). Somar o ritmo cheio desde hoje contava esse
  -- mês duas vezes (~R$ 94 mil a mais em 11/01/2027).
  perfil_nova as (select entrada_nova_perfil() as j),
  nova as (
    select ((select j from perfil_nova)->>'ritmo')::numeric * (select fator_receita_nova from cfg) as por_dia,
           ((select j from perfil_nova)->>'fracao_rapida')::numeric as rapida,
           ((select j from perfil_nova)->>'lag_lento')::int as lag
  ),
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
      + (select por_dia * (rapida * (d.dia - (select d0 from h))
                           + (1 - rapida) * greatest(d.dia - (select d0 from h) - lag, 0)) from nova)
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
    -- Premissas da curva pra Provisão desenhar a mesma conta dia a dia (0191).
    'projecao', jsonb_build_object(
      'nova_por_dia', round((select por_dia from nova), 2),
      'nova_fracao_rapida', round((select rapida from nova), 4),
      'nova_lag_dias', (select lag from nova),
      'tmb_parado', round((select valor from tmb_parado), 2),
      'tmb_previsao', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'valor', valor) order by dia)
                                from tmb_prev), '[]'::jsonb),
      'tmb_por_dia', round((select por_dia from tmb), 2),
      'tmb_cobre_ate', (select ate from tmb_cobre),
      'rotina_por_dia', round((select por_dia from rotina), 2)
    ),
    -- De onde sai o saldo do dia do vale (Fernando, 28/11: "alguma receita vai
    -- existir" — a receita estava na conta, mas não aparecia na tela).
    'composicao', (
      select jsonb_build_object(
        'dia', v.dia_menor,
        'dias', v.dia_menor - (select d0 from h),
        'caixa_hoje', round((select hoje from caixa), 2),
        'entradas_contratadas', round(coalesce((select sum(valor) from entradas e
                                  where e.dia > (select d0 from h) and e.dia <= v.dia_menor), 0), 2),
        'vendas_novas', round((select por_dia * (rapida * (v.dia_menor - (select d0 from h))
                                  + (1 - rapida) * greatest(v.dia_menor - (select d0 from h) - lag, 0)) from nova), 2),
        'nova_fracao_rapida', round((select rapida from nova), 4),
        'nova_lag_dias', (select lag from nova),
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
        'ritmo_credito_dia', round(((select j from perfil_nova)->>'ritmo')::numeric, 2),
        'fator_receita_nova', (select fator_receita_nova from cfg)
      )
      from vale v
    )
  );
$function$;
