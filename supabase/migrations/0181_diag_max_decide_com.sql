-- Gusta 04/12 14h26: o Max também pergunta quem decide junto antes de marcar. Sem resposta (nem na ficha), não marca.
create or replace function public.diag_max_marcar(p_tel text, p_hora text, p_nome text, p_email text, p_resumo text, p_decide text)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare f diagnostico_fichas; d text; r jsonb; begin
  f := public._diag_max_ficha(p_tel);
  d := coalesce(nullif(trim(p_decide), ''), nullif(trim(f.decide_com), ''));
  if d is null then
    return jsonb_build_object('ok', false, 'motivo', 'falta perguntar quem decide junto: pergunte "Alguém decide junto com você sobre a operação, sócio ou cônjuge? Se sim, vale ele(a) entrar na conversa também, no mesmo link." e rode marcar de novo com a resposta (ou "decide sozinha")');
  end if;
  r := public.diag_max_marcar(p_tel, p_hora, p_nome, p_email, p_resumo);
  if coalesce((r->>'ok')::boolean, false) then
    update diagnostico_agenda set decide_com = d where contact_id = 'max:' || public._diag_max_tel(p_tel) and status = 'marcado';
    r := r || jsonb_build_object('decide_com', d, 'aviso', 'o link da sala do Teams chega pela conversa em até 2 min, mandado pelo sistema; não escreva link');
  end if;
  return r;
end $function$;
revoke all on function public.diag_max_marcar(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.diag_max_marcar(text, text, text, text, text, text) to max_diag_ponte;
