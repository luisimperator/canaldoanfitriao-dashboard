-- Distribuição e Provisão: parcelas que já estão no Asaas (Fernando, 18/12:
-- "as projeções do Asaas estão certas? pq tem vendas mensais já no asaas, e
-- nao to vendo elas no painel" / "Incluir parcelas Asaas").
--
-- A política só contava o saldo parado no Asaas. As parcelas vendidas e ainda
-- não pagas (boleto parcelado, ~R$ 8 mil/mês em jan–mar/2027) e o cartão já
-- confirmado que cai mês a mês ficavam de fora; a curva da Provisão mostrava
-- uma parte delas, lida ao vivo na API e só 60 dias pra frente.
--
-- • asaas_a_receber(): o que o Asaas ainda vai creditar, por dia, no formato
--   de provisao_caixa() (pago_por_dia / a_vencer_por_dia):
--     CONFIRMED (cartão pago, crédito futuro): data de crédito do Asaas, ou
--       confirmação +30 (cartão) / +1;
--     PENDING com vencimento de hoje em diante: Pix no dia ("pix no asaas cai
--       na hora"), boleto no dia seguinte, cartão +30.
--   Vencida (OVERDUE) não entra. Só conta linha que o sync viu nas últimas
--   26 h: cobrança apagada ou refeita no Asaas some da API e fica congelada
--   no banco (ex.: dois parcelamentos de 16 e 17/12 refeitos no dia seguinte).
-- • politica_distribuicao_com: soma essas entradas (marcadas 'asaas') e
--   mostra o quanto delas entra até o dia do vale.
--
-- O sync (/api/import/asaas) passa a reler também por vencimento, pra manter
-- em dia as parcelas de parcelamentos criados há mais de 120 dias.

create or replace function public.asaas_a_receber()
returns jsonb
language sql
stable
set search_path = public
as $$
  with h as (select (now() at time zone 'America/Sao_Paulo')::date as d0),
  c as (
    select c.status,
           coalesce(c.valor_liquido, c.valor) as valor,
           -- Só "Parcela 2/8 · produto": a descrição do Asaas costuma trazer
           -- nome, CPF, e-mail e telefone do cliente depois do produto.
           left(coalesce(nullif(trim(
             case when c.descricao ~* '^\s*Parcela\s+\d+\s+de\s+\d+'
                  then regexp_replace(c.descricao, '^\s*Parcela\s+(\d+)\s+de\s+(\d+).*$', 'Parcela \1/\2', 'i')
                       || ' · ' || split_part(regexp_replace(c.descricao,
                                    '^\s*Parcela\s+\d+\s+de\s+\d+\.?\s*', '', 'i'), '. ', 1)
                  else split_part(c.descricao, '. ', 1) end), ''), 'Cobrança Asaas'), 80) as nome,
           case c.billing_type
             when 'CREDIT_CARD' then 'Cartão' when 'BOLETO' then 'Boleto'
             when 'PIX' then 'Pix' else 'Pix/Boleto' end as metodo,
           case
             when c.status = 'CONFIRMED' then
               coalesce(c.credit_date,
                        coalesce(c.confirmed_date, c.payment_date, c.due_date)
                        + case when c.billing_type = 'CREDIT_CARD' then 30 else 1 end)
             else
               c.due_date + case c.billing_type when 'CREDIT_CARD' then 30 when 'PIX' then 0 else 1 end
           end as dia
    from asaas_cobrancas c, h
    where c.synced_at > now() - interval '26 hours'
      and (c.status = 'CONFIRMED'
           or (c.status = 'PENDING' and c.due_date >= h.d0))
  ),
  por_dia as (
    select case when c.status = 'CONFIRMED' then 'pago' else 'vencer' end as grupo,
           c.dia,
           round(sum(c.valor)) as valor,
           count(*)::int as cobrancas,
           jsonb_agg(jsonb_build_object('nome', c.nome, 'produto', 'Asaas',
                                        'metodo', c.metodo, 'valor', round(c.valor))
                     order by c.valor desc) as items
    from c, h
    where c.dia > h.d0
    group by 1, 2
  )
  select jsonb_build_object(
    'pago_por_dia', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'valor', valor,
                     'cobrancas', cobrancas, 'items', items) order by dia)
                     from por_dia where grupo = 'pago'), '[]'::jsonb),
    'a_vencer_por_dia', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'valor', valor,
                     'cobrancas', cobrancas, 'items', items) order by dia)
                     from por_dia where grupo = 'vencer'), '[]'::jsonb),
    'sincronizado_em', (select max(synced_at) from asaas_cobrancas)
  );
$$;
revoke all on function public.asaas_a_receber() from public, anon, authenticated;
grant execute on function public.asaas_a_receber() to service_role;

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
  -- Parcelas do Asaas que ainda vão cair (0194)
  asaas_rec as (select asaas_a_receber() as j),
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
    select (d->>'dia')::date as dia, (d->>'valor')::numeric as valor, 'eduzz' as origem
    from prov, jsonb_array_elements(j->'pago_por_dia') d
    union all
    select (d->>'dia')::date, (d->>'valor')::numeric, 'eduzz'
    from prov, jsonb_array_elements(j->'a_vencer_por_dia') d
    -- Asaas (0194): cartão já confirmado na data de crédito que o Asaas dá;
    -- parcela em aberto no vencimento (Pix no dia, boleto no dia seguinte,
    -- cartão +30). Antes só o saldo parado lá entrava na conta.
    union all
    select (d->>'dia')::date, (d->>'valor')::numeric, 'asaas'
    from asaas_rec, jsonb_array_elements(j->'pago_por_dia') d
    union all
    select (d->>'dia')::date, (d->>'valor')::numeric, 'asaas'
    from asaas_rec, jsonb_array_elements(j->'a_vencer_por_dia') d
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
  -- Venda nova (0193): o ritmo de crédito da Eduzz × o fator da política,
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
    'entradas_asaas_periodo', (select coalesce(round(sum(valor)), 0) from entradas
                               where origem = 'asaas' and dia > (select d0 from h)),
    -- Premissas da curva pra Provisão desenhar a mesma conta dia a dia (0193).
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
        'entradas_asaas', round(coalesce((select sum(valor) from entradas e
                                  where e.origem = 'asaas' and e.dia > (select d0 from h) and e.dia <= v.dia_menor), 0), 2),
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
