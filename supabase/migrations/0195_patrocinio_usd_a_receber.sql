-- Patrocínio em dólar (PriceLabs, Guesty) na provisão — pedido do Fernando, 18/12/2026.
--
-- O dinheiro cai na conta global (Community Federal Savings Bank) e só aparece
-- no Inter quando é convertido, como "Resgate — Global Account". Até lá a
-- provisão e a distribuição não viam nada. Daqui pra frente toda invoice que
-- JÁ FOI ENVIADA conta, com base em fato:
--
-- * data prevista = data do e-mail de envio + prazo do contrato (PriceLabs:
--   15 dias; Guesty: 30 dias da publicação/aprovação), ou a data que o cliente
--   informou; caiu em fim de semana, passa pro próximo dia útil (dia_util);
-- * câmbio = PTAX de venda do último dia útil (cambio_usd_brl, Banco Central)
--   × o deságio real da última conversão (o que caiu no Inter ÷ US$ × PTAX
--   do dia). Na 12M-001, US$ 6.600 viraram R$ 35.601,18 em 30/10 com PTAX
--   5,4212: deságio de 0,50%. O IOF (0,38%) sai à parte e não entra aqui;
-- * a invoice sai da conta sozinha quando o resgate da conta global entra no
--   Inter (bruto, na ordem da data prevista), pra não contar duas vezes.
--
-- Revisão da cópia de teste (politica_distribuicao_com_teste +
-- provisao_patrocinio_previsto), que segue no banco e não é usada:
-- * o câmbio estava fixo em 5,6308 na tabela; agora é o do dia;
-- * a baixa descontava o IOF do resgate, mas a projeção é bruta: sobrava
--   ~0,4% de cada invoice "prevista" pra sempre, empurrada pra amanhã todo
--   dia. Agora casa com o resgate bruto e, coberta 90% ou mais, a invoice
--   conta como recebida (diferença de câmbio entre a projeção e a conversão);
-- * com o "marcar como recebida", o resgate de uma invoice já baixada à mão
--   ainda abatia outra em aberto. Agora o que foi baixado à mão no período sai
--   da conta do resgate livre.

alter table public.provisao_entradas_previstas
  add column if not exists data_informada date,
  add column if not exists recebido_em date,
  add column if not exists recebido_brl numeric;

comment on column public.provisao_entradas_previstas.origem is 'Cliente (PriceLabs, Guesty…)';
comment on column public.provisao_entradas_previstas.data_informada is
  'Data de pagamento que o cliente informou; quando há, vale no lugar de envio + prazo';
comment on column public.provisao_entradas_previstas.cambio is
  'Retrato do câmbio no cadastro. A conta usa o do dia: patrocinio_a_receber()';
comment on column public.provisao_entradas_previstas.valor_brl is
  'Retrato em R$ no cadastro. A conta usa o do dia: patrocinio_a_receber()';
comment on column public.provisao_entradas_previstas.recebido_brl is
  'Quanto caiu no Inter (Resgate — Global Account). A última define o deságio do câmbio';

-- A conversão de referência: 12M-001, enviada em 14/10, convertida em 30/10.
insert into public.provisao_entradas_previstas
  (origem, invoice, valor_usd, cambio, valor_brl, data_envio, prazo_dias, data_prevista,
   status, recebido_em, recebido_brl)
values
  ('PriceLabs', '12M-001', 6600, 5.3941, 35601.18, '2026-10-14', 15, '2026-10-29',
   'recebida', '2026-10-30', 35601.18)
on conflict (invoice) do nothing;

-- Guesty: a agência informou em 14/12 que o financeiro agendou a GST-001 pra 30/12.
update public.provisao_entradas_previstas
   set data_informada = '2026-12-30'
 where invoice = 'GST-001' and data_informada is null;

create or replace function public.patrocinio_a_receber()
returns jsonb
language sql
stable security definer
set search_path = public
as $$
  with h as (select (now() at time zone 'America/Sao_Paulo')::date as d0),
  -- PTAX de venda do último dia útil (fim de semana e feriado não têm linha)
  ptax as (
    select c.dia, c.venda
    from cambio_usd_brl c
    where c.dia <= (select d0 from h) and c.venda > 0
    order by c.dia desc
    limit 1
  ),
  -- deságio real da última conversão: R$ que caiu ÷ (US$ × PTAX do dia)
  ref as (
    select p.invoice, p.recebido_em, p.recebido_brl, p.valor_usd, x.venda as ptax,
           p.recebido_brl / (p.valor_usd * x.venda) as fator
    from provisao_entradas_previstas p
    cross join lateral (
      select c.venda from cambio_usd_brl c
      where c.dia <= p.recebido_em and c.venda > 0
      order by c.dia desc
      limit 1
    ) x
    where p.status = 'recebida' and p.recebido_em is not null
      and p.recebido_brl > 0 and p.valor_usd > 0
    order by p.recebido_em desc, p.id desc
    limit 1
  ),
  cambio as (
    select round((select venda from ptax) * coalesce((select fator from ref), 1), 4) as v
  ),
  abertas as (
    select p.id, p.origem, p.invoice, p.valor_usd, p.data_envio, p.prazo_dias, p.data_informada,
           dia_util(coalesce(p.data_informada, p.data_envio + coalesce(p.prazo_dias, 0)), 1) as data_prevista,
           coalesce((select v from cambio), p.cambio) as cambio
    from provisao_entradas_previstas p
    where p.status = 'prevista'
  ),
  abertas_brl as (select a.*, round(a.valor_usd * a.cambio, 2) as valor_brl from abertas a),
  ini as (select min(data_envio) as d from abertas),
  -- resgate bruto da conta global desde a invoice aberta mais antiga
  resgate as (
    select coalesce(sum(t.amount), 0) as v
    from fin_transactions t
    where t.direction = 'in'
      and t.description ~* 'global account' and t.description ~* 'resgate'
      and t.transaction_date >= (select d from ini)
  ),
  -- o que já foi baixado à mão nesse período não abate outra invoice
  baixado as (
    select coalesce(sum(p.recebido_brl), 0) as v
    from provisao_entradas_previstas p
    where p.status = 'recebida' and p.recebido_em >= (select d from ini)
  ),
  livre as (select greatest((select v from resgate) - (select v from baixado), 0) as v),
  calc as (
    select a.*,
      least(a.valor_brl, greatest((select v from livre) - coalesce(sum(a.valor_brl) over (
        order by a.data_prevista, a.id rows between unbounded preceding and 1 preceding), 0), 0)) as abatido
    from abertas_brl a
  ),
  fim as (
    select c.*,
      case when c.abatido >= 0.9 * c.valor_brl then 0
           else round(c.valor_brl - c.abatido, 2) end as a_receber,
      -- vencida e ainda não convertida: segue esperada pra amanhã
      greatest(c.data_prevista, (select d0 from h) + 1) as dia
    from calc c
  )
  select jsonb_build_object(
    'hoje', (select d0 from h),
    'ptax', (select venda from ptax),
    'ptax_dia', (select dia from ptax),
    'fator', round((select fator from ref), 6),
    'desagio_pct', round((1 - (select fator from ref)) * 100, 2),
    'ref_invoice', (select invoice from ref),
    'ref_recebido_em', (select recebido_em from ref),
    'ref_recebido_brl', (select recebido_brl from ref),
    'ref_valor_usd', (select valor_usd from ref),
    'ref_ptax', (select ptax from ref),
    'cambio', (select v from cambio),
    'total', coalesce((select sum(a_receber) from fim), 0),
    'resgate_livre', round((select v from livre), 2),
    'invoices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'cliente', f.origem, 'invoice', f.invoice, 'valor_usd', f.valor_usd,
        'data_envio', f.data_envio, 'prazo_dias', f.prazo_dias, 'data_informada', f.data_informada,
        'data_prevista', f.data_prevista, 'dia', f.dia, 'cambio', f.cambio,
        'valor_brl', f.valor_brl, 'abatido', round(f.abatido, 2), 'a_receber', f.a_receber
      ) order by f.data_prevista, f.id)
      from fim f), '[]'::jsonb),
    'por_dia', coalesce((
      select jsonb_agg(jsonb_build_object('dia', x.dia, 'valor', x.valor) order by x.dia)
      from (select dia, sum(a_receber) as valor from fim where a_receber > 0 group by dia) x), '[]'::jsonb),
    -- últimas conversões da conta global, pra conferir na hora de dar baixa
    'resgates', coalesce((
      select jsonb_agg(jsonb_build_object('dia', r.transaction_date, 'valor', r.amount)
                       order by r.transaction_date desc)
      from (select t.transaction_date, t.amount from fin_transactions t
            where t.direction = 'in'
              and t.description ~* 'global account' and t.description ~* 'resgate'
            order by t.transaction_date desc limit 6) r), '[]'::jsonb),
    'recebidas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'cliente', r.origem, 'invoice', r.invoice, 'valor_usd', r.valor_usd,
        'data_envio', r.data_envio, 'recebido_em', r.recebido_em, 'recebido_brl', r.recebido_brl
      ) order by r.recebido_em desc nulls last, r.id desc)
      from (select * from provisao_entradas_previstas where status = 'recebida'
            order by recebido_em desc nulls last, id desc limit 12) r), '[]'::jsonb)
  );
$$;
revoke all on function public.patrocinio_a_receber() from public, anon, authenticated;
grant execute on function public.patrocinio_a_receber() to service_role;

-- Cadastro pela tela /financeiro/patrocinios: grava o retrato do câmbio e a
-- data prevista (a conta de verdade é sempre a de patrocinio_a_receber()).
create or replace function public.patrocinio_cadastrar(
  p_cliente text,
  p_invoice text,
  p_valor_usd numeric,
  p_data_envio date,
  p_prazo_dias int default null,
  p_data_informada date default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cambio numeric;
  v_id bigint;
begin
  if coalesce(trim(p_cliente), '') = '' or coalesce(trim(p_invoice), '') = '' then
    raise exception 'Informe o cliente e o número da invoice.';
  end if;
  if p_valor_usd is null or p_valor_usd <= 0 then
    raise exception 'Informe o valor em US$.';
  end if;
  if p_data_envio is null then
    raise exception 'Informe a data do e-mail de envio.';
  end if;
  if p_prazo_dias is null and p_data_informada is null then
    raise exception 'Informe o prazo em dias ou a data que o cliente informou.';
  end if;
  v_cambio := coalesce((patrocinio_a_receber()->>'cambio')::numeric, 0);
  insert into provisao_entradas_previstas
    (origem, invoice, valor_usd, cambio, valor_brl, data_envio, prazo_dias, data_informada,
     data_prevista, status)
  values
    (trim(p_cliente), trim(p_invoice), p_valor_usd, v_cambio, round(p_valor_usd * v_cambio, 2),
     p_data_envio, p_prazo_dias, p_data_informada,
     dia_util(coalesce(p_data_informada, p_data_envio + p_prazo_dias), 1), 'prevista')
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.patrocinio_cadastrar(text, text, numeric, date, int, date) from public, anon, authenticated;
grant execute on function public.patrocinio_cadastrar(text, text, numeric, date, int, date) to service_role;
