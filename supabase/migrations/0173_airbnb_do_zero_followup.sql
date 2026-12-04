-- Follow-up da turma do Airbnb do Zero (ondas 15 e 16, migração 0172).
-- Fernando, 04/12: "sim, monta o follow-up dos que não responderem".
--
-- Quem recebeu o template E ("quantos imóveis você tem hoje?") há 48 h ou mais
-- e não escreveu nada desde então recebe uma segunda mensagem, uma vez só, com
-- o template F ("Quantos imóveis você administra hoje no Airbnb?"). Depois
-- disso, para. Vale pra turma (onda 15) e pra quem compra daqui pra frente
-- (onda 16). Mesmo horário do disparo: 8h às 21h, 10 por rodada.
--
-- Não manda pra quem, depois do template E:
-- - escreveu qualquer coisa no WhatsApp (conferido no Unnichat);
-- - comprou Anfitrião 5 Estrelas, Gigantes ou Black;
-- - marcou call;
-- - foi passado pro time (vendedor, suporte…);
-- - comprou a Imersão e a turma ainda não aconteceu.
-- Se o Unnichat não responder, tenta de novo na rodada seguinte.
--
-- O Téo lê followup_mensagem/followup_em pra saber a que mensagem o lead está
-- respondendo (disparoDoLead, /api/sync/teo).

alter table public.campanha_alunos
  add column if not exists followup_em timestamptz,
  add column if not exists followup_mensagem text,
  add column if not exists followup_status text;

comment on column public.campanha_alunos.followup_status is
  'Follow-up do disparo (0173): enviado, pulado: <motivo> ou falhou: <erro>. Nulo = ainda não avaliado.';

create or replace function public.campanha_followup_airbnb_do_zero(p_lote integer default 10)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  t record;
  j jsonb;
  pn text;
  ok boolean;
  v_motivo text;
  n_ok integer := 0;
  n_pulou integer := 0;
  n_falha integer := 0;
  n_tentar_depois integer := 0;
begin
  if extract(hour from now() at time zone 'America/Sao_Paulo') < 8
     or extract(hour from now() at time zone 'America/Sao_Paulo') >= 21 then
    return jsonb_build_object('fora_do_horario', true);
  end if;

  select * into t from campanha_templates where letra = 'F';
  if t.template_id is null then
    return jsonb_build_object('erro', 'template F sem cadastro');
  end if;

  for r in
    select a.id, a.onda, a.telefone, a.email, a.nome, a.contact_id, a.enviado_em
      from campanha_alunos a
     where a.onda in (15, 16) and a.template = 'E'
       and a.enviado_em is not null and a.enviado_em <= now() - interval '48 hours'
       and a.excluido is null and a.contact_id is not null
       and a.followup_status is null
     order by a.enviado_em, a.id
     limit p_lote
  loop
    v_motivo := null;

    if exists (select 1 from sales s where s.status = 'paga'
                 and s.product ~* 'anfitri[aã]o 5|gigantes|black'
                 and lower(trim(s.buyer_email)) = lower(trim(r.email))) then
      v_motivo := 'comprou A5E, Gigantes ou Black';
    elsif exists (select 1 from teo_calls k where k.contact_id = r.contact_id
                    and k.status <> 'cancelada' and k.criado_em >= r.enviado_em) then
      v_motivo := 'marcou call';
    elsif exists (select 1 from teo_conversas c where c.contact_id = r.contact_id
                    and c.estado = 'humano' and c.atualizado_em >= r.enviado_em) then
      v_motivo := 'passou pro time';
    elsif public.teo_imersao_pendente(r.telefone, r.email) is not null then
      v_motivo := 'comprou a Imersão';
    end if;

    if v_motivo is null then
      j := public.teo_unnichat('GET', '/contact/' || r.contact_id || '/messages', null);
      if coalesce((j->>'status')::int, 0) <> 200 or jsonb_typeof(j->'body'->'data') <> 'array' then
        -- Unnichat fora do ar: fica pra próxima rodada.
        n_tentar_depois := n_tentar_depois + 1;
        continue;
      end if;
      if exists (select 1 from jsonb_array_elements(j->'body'->'data') m
                  where m->>'senderBy' = 'contact'
                    and (m->>'date')::timestamptz > r.enviado_em) then
        v_motivo := 'respondeu';
      end if;
    end if;

    if v_motivo is not null then
      update campanha_alunos set followup_status = 'pulado: ' || v_motivo where id = r.id;
      n_pulou := n_pulou + 1;
      continue;
    end if;

    pn := case when r.nome ~* '(ltda|leil|associad|administra|residencial|eireli|imob)' then 'tudo bem'
               else initcap(split_part(regexp_replace(trim(coalesce(r.nome, '')), '\s+', ' ', 'g'), ' ', 1)) end;
    if coalesce(pn, '') = '' then pn := 'tudo bem'; end if;

    j := public.teo_unnichat('POST', '/meta/templates', jsonb_build_object(
      'phone', r.telefone,
      'templateId', t.template_id,
      'bodyParameters', jsonb_build_array(jsonb_build_object('type', 'text', 'text', pn))));
    ok := coalesce((j->>'status')::int, 0) between 200 and 299;

    update campanha_alunos set
      followup_em = case when ok then now() else null end,
      followup_mensagem = case when ok then replace(t.mensagem, '{nome}', pn) else null end,
      followup_status = case when ok then 'enviado'
                             else 'falhou: ' || coalesce(j->>'status', '?') || ' ' || left((j->'body')::text, 200) end
     where id = r.id;

    insert into webhook_log (source, note, body)
    values ('teo', 'follow-up onda ' || r.onda || ' (F)' || case when ok then '' else ' FALHOU' end,
            jsonb_build_object('campanha_id', r.id, 'contact_id', r.contact_id, 'nome', r.nome, 'telefone', r.telefone,
                               'status', j->>'status', 'resposta', j->'body'));

    if ok then n_ok := n_ok + 1; else n_falha := n_falha + 1; end if;
  end loop;

  return jsonb_build_object('enviados', n_ok, 'pulados', n_pulou, 'falhas', n_falha, 'tentar_depois', n_tentar_depois);
end;
$$;

revoke all on function public.campanha_followup_airbnb_do_zero(integer) from public, anon, authenticated;

-- A rotina de 10 em 10 minutos (0172) passa a chamar o follow-up também.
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
  v_fu jsonb := null;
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
    if exists (select 1 from campanha_alunos
                where onda in (15, 16) and template = 'E' and enviado_em <= now() - interval '48 hours'
                  and excluido is null and contact_id is not null and followup_status is null) then
      v_fu := public.campanha_followup_airbnb_do_zero(10);
    end if;
  end if;

  return jsonb_build_object('novos', n_novos, 'onda15', v_env15, 'onda16', v_env16, 'followup', v_fu);
end;
$$;

revoke all on function public.campanha_airbnb_do_zero() from public, anon, authenticated;
