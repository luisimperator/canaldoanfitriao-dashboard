-- Venda direta no Asaas: boleto, Pix ou cartão cobrado no Asaas do CdA, fora
-- da Eduzz e da TMB. Ela é criada com externalReference
-- "<PRODUTO>-<vendedor>-<documento>" (ex.: A5E-flavio-..., rota
-- /api/foley/asaas-cobranca).
--
-- Quando a 1ª parcela é paga, vira venda em sales (fonte 'asaas'):
--   - valor: o total do parcelamento;
--   - vendedor: o da referência;
--   - comprador: o cliente do Asaas.
-- O lead do mesmo e-mail é marcado como cliente.
--
-- Roda ANTES do casar_asaas_com_vendas, que trata o saldo de uma venda da
-- Eduzz. Sem isso, a venda direta podia ser pendurada numa compra antiga do
-- mesmo cliente na Eduzz.
--
-- Fernando, 08/12: "Asaas tb tem que reconhecer e mandar notificação
-- (quando paga)". O aviso no celular sai da rota /api/import/asaas.
--
-- O sync do Asaas passa de 1 em 1 hora para 5 em 5 minutos, pra que o aviso
-- chegue logo depois do pagamento.

create or replace function public.registrar_vendas_asaas_diretas()
returns table(cobranca text, cliente text, valor numeric, vendedor text, produto text)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  return query
  with
  ref as (
    select c.id,
           c.cliente_id,
           coalesce(c.raw->>'installment', c.id) as plano,
           c.raw->>'externalReference' as ext,
           c.descricao,
           c.valor,
           coalesce((c.raw->>'installmentNumber')::int, 1) as n,
           c.due_date,
           case when c.status in ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH')
                then asaas_data_venda(c.confirmed_date, c.payment_date) end as pago_em
    from asaas_cobrancas c
    where c.raw->>'externalReference' ~ '^[A-Za-z0-9]+-[A-Za-z]+-'
  ),
  planos as (
    select r.plano,
           min(r.cliente_id) as cliente_id,
           (array_agg(r.id order by r.n, r.due_date))[1] as ancora,
           (array_agg(r.descricao order by r.n, r.due_date))[1] as descricao,
           (array_agg(r.ext order by r.n, r.due_date))[1] as ext,
           sum(r.valor) as total,
           min(r.pago_em) as data_venda
    from ref r
    group by r.plano
  ),
  -- Vendedor: a 2ª parte da referência começa com o primeiro nome dele
  -- ("flavio", "flaviov"), como o utm_source da Eduzz. Ativo tem preferência.
  -- Sem vendedor reconhecido, não é venda direta: fica como estava.
  pendentes as (
    select p.*,
           (select s.id from sellers s
             where lower(split_part(p.ext, '-', 2)) like nome_chave(split_part(s.name, ' ', 1)) || '%'
             order by s.is_active desc
             limit 1) as seller_id,
           case upper(split_part(p.ext, '-', 1))
             when 'A5E' then 'Curso: Anfitrião 5 Estrelas'
             when 'GIG' then 'Gigantes da Temporada'
             when 'GIGANTES' then 'Gigantes da Temporada'
             else coalesce(
               nullif(trim(split_part(regexp_replace(coalesce(p.descricao, ''),
                 '^\s*Parcela\s+\d+\s+de\s+\d+\.?\s*', '', 'i'), ' - ', 1)), ''),
               split_part(p.ext, '-', 1))
           end as produto
    from planos p
    where p.data_venda is not null
      and not exists (select 1 from sales s where s.asaas_payment_id = p.ancora)
  ),
  inserido as (
    insert into sales (sale_date, amount, preco, product, status, seller_id, lead_id,
                       buyer_name, buyer_email, buyer_document, fonte, asaas_payment_id)
    select p.data_venda, p.total, p.total, p.produto, 'paga', p.seller_id,
           (select l.id from leads l
             where cl.email is not null and lower(l.email) = lower(cl.email)
             order by (l.seller_id is null), l.updated_at desc
             limit 1),
           cl.nome, cl.email, cl.documento, 'asaas', p.ancora
    from pendentes p
    join asaas_clientes cl on cl.id = p.cliente_id
    where p.seller_id is not null
    on conflict (asaas_payment_id) where asaas_payment_id is not null do nothing
    returning asaas_payment_id, seller_id, amount, buyer_name, product, lead_id
  ),
  -- Lead do comprador vira cliente, com as mesmas tags da compra pela Eduzz.
  lead_atualizado as (
    update leads l
       set status = 'convertido',
           extra = jsonb_set(
             coalesce(l.extra, '{}'::jsonb), '{tags}',
             (select coalesce(jsonb_agg(distinct t), '[]'::jsonb)
                from (select jsonb_array_elements_text(
                               case when jsonb_typeof(l.extra->'tags') = 'array'
                                    then l.extra->'tags' else '[]'::jsonb end) as t
                      union
                      select unnest(array['cliente', 'comprou:' || i.product])) tt))
      from inserido i
     where l.id = i.lead_id
    returning l.id
  )
  select i.asaas_payment_id, i.buyer_name, i.amount, sel.name, i.product
  from inserido i
  left join sellers sel on sel.id = i.seller_id;
end;
$function$;

revoke all on function public.registrar_vendas_asaas_diretas() from public, anon, authenticated;

select cron.alter_job(
  (select jobid from cron.job where jobname = 'sync-asaas'),
  schedule => '*/5 * * * *'
);
