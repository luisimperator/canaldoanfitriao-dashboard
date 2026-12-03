-- Turma do Airbnb do Zero pra call de venda do Anfitrião 5 Estrelas
-- (Fernando, 03/12: "manda o Téo tentar marcar call de venda com a turma do
-- Airbnb do Zero: tenta com todos amanhã"; "quem comprar de agora em diante
-- tem que ser pescado pra call imediatamente").
--
-- Onda 15: os 28 compradores até 01/12 (montada à mão em 03/12), sai a partir
-- de 04/12 às 10h. Onda 16: quem comprar o Airbnb do Zero a partir de 03/12
-- 16h, entra sozinho e recebe o template na hora (dentro de 8h–21h; fora
-- disso, às 8h). Template E: "quantos imóveis você tem hoje?". O Téo leva a
-- resposta pra call (avisoDisparoAirbnbDoZero).

create or replace function public.campanha_airbnb_do_zero()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_tel text;
  v_cid text;
  n_novos integer := 0;
  v_env15 jsonb := null;
  v_env16 jsonb := null;
  v_hora integer := extract(hour from now() at time zone 'America/Sao_Paulo');
begin
  for r in
    select distinct on (lower(trim(s.buyer_email))) lower(trim(s.buyer_email)) em, s.buyer_name nome,
           regexp_replace(coalesce(x.data->'buyer'->>'phone', x.data->'buyer'->>'cellphone', ''), '\D', '', 'g') tel
      from sales s join eduzz_sales_raw x on x.id = s.eduzz_invoice_id
     where s.status = 'paga' and s.product ~* 'airbnb do zero'
       and coalesce((x.data->>'paidAt')::timestamptz, s.created_at) >= '2026-12-03 19:00:00+00'
     order by lower(trim(s.buyer_email)), s.created_at desc
  loop
    v_tel := public.foley_tel_whatsapp(r.tel);
    continue when v_tel is null or length(v_tel) < 12;
    continue when exists (select 1 from campanha_alunos where right(telefone, 8) = right(v_tel, 8) and onda in (15, 16));
    continue when exists (select 1 from sales s2 where s2.status = 'paga'
                            and s2.product ~* 'anfitri[aã]o 5|gigantes|black' and lower(trim(s2.buyer_email)) = r.em);
    v_cid := public.foley_unnichat_contato(v_tel, r.nome);
    insert into campanha_alunos (onda, telefone, email, nome, perfil, produto, sorteado_em, template, contact_id, excluido)
    values (16, v_tel, r.em, r.nome, 'airbnb_do_zero', 'Airbnb do Zero', now(), 'E', v_cid,
            case when v_cid is null then 'contato não criado no Unnichat' end);
    n_novos := n_novos + 1;
  end loop;

  if v_hora >= 8 and v_hora < 21 then
    if exists (select 1 from campanha_alunos where onda = 16 and enviado_em is null and excluido is null and contact_id is not null) then
      v_env16 := public.campanha_enviar_onda(16, 10);
    end if;
    if now() >= '2026-12-04 13:00:00+00'
       and exists (select 1 from campanha_alunos where onda = 15 and enviado_em is null and excluido is null and contact_id is not null) then
      v_env15 := public.campanha_enviar_onda(15, 10);
    end if;
  end if;

  return jsonb_build_object('novos', n_novos, 'onda15', v_env15, 'onda16', v_env16);
end;
$$;

revoke all on function public.campanha_airbnb_do_zero() from public, anon, authenticated;

select cron.schedule('campanha-airbnb-do-zero', '*/10 * * * *', $$select public.campanha_airbnb_do_zero()$$);
