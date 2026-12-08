-- Fernando, 07/12 09h04 (Automações e Funis CdA): "Lota de gente do grupo vip que não comprou".
-- A regra de 26/11 (teo_imersao_depois: quem fez a Imersão há 2-8 dias não recebe call, o Téo vende por
-- mensagem) não vale pra quem tem nota de contexto "call liberada" (teo_notas tipo contexto, autor
-- 'Fernando (call liberada)'), gravada antes do convite pra call. Só nos últimos 10 dias da nota.
create or replace function public.teo_imersao_depois(p_telefone text)
returns date
language sql
stable
security definer
set search_path to 'public'
as $function$
  select max(turma_data)
  from imersao_compradores
  where status = 'pago'
    and (now() at time zone 'America/Sao_Paulo')::date between turma_data + 2 and turma_data + 8
    and length(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g')) >= 8
    and right(regexp_replace(coalesce(telefone, ''), '\D', '', 'g'), 8)
        = right(regexp_replace(p_telefone, '\D', '', 'g'), 8)
    and not exists (
      select 1 from teo_notas n
      where n.tipo = 'contexto'
        and n.autor = 'Fernando (call liberada)'
        and n.created_at >= now() - interval '10 days'
        and right(regexp_replace(coalesce(n.telefone, ''), '\D', '', 'g'), 8)
            = right(regexp_replace(p_telefone, '\D', '', 'g'), 8)
    );
$function$;

revoke all on function public.teo_imersao_depois(text) from public, anon, authenticated;
