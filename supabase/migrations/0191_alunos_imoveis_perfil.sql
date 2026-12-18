-- Imóveis no perfil, mês a mês (Fernando, 18/12): uma vez por mês o robô
-- foley-imoveis-mes lê a página pública do anfitrião no Airbnb de cada
-- contato do Max (achado pelos links que o aluno mandou na conversa) e grava
-- aqui quantos anúncios o perfil mostra, com a lista de ids, nota e
-- avaliações. Uma linha por contato x mês; nada é apagado (histórico).
-- Booking: só o link fica registrado (contagem é fase 2).
-- Só gestor lê (funções abaixo, como as da aba Alunos); a escrita é do robô
-- com service role / SQL de administrador.

create table if not exists public.alunos_imoveis_perfil (
  id bigint generated always as identity primary key,
  contact_id uuid not null references public.max_contacts(id),
  mes date not null,                        -- 1º dia do mês de referência
  plataforma text not null default 'airbnb',
  perfil_id text,                           -- id do anfitrião no Airbnb
  perfil_url text,
  perfil_nome text,
  origem text,                              -- 'perfil' (link do perfil) ou 'anuncio' (achado pelo anúncio)
  qtd_anuncios int,
  anuncio_ids text[] not null default '{}',
  nota numeric(3,2),                        -- média ponderada pelas avaliações dos anúncios
  avaliacoes int,                           -- comentários no perfil
  superhost boolean,
  links_booking text[] not null default '{}',
  medido_em timestamptz not null default now(),
  erro text,
  unique (contact_id, mes, plataforma)
);
create index if not exists alunos_imoveis_perfil_mes_idx on public.alunos_imoveis_perfil (mes desc);

alter table public.alunos_imoveis_perfil enable row level security;
revoke all on public.alunos_imoveis_perfil from public, anon, authenticated;

-- Resumo pra lista: último mês medido com sucesso e o mês medido antes dele.
create or replace function public.alunos_imoveis_resumo()
returns table(contact_id uuid, mes date, qtd int, mes_anterior date, qtd_anterior int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.painel_eh_gestor() and coalesce(auth.role(), '') <> 'service_role' then
    return;
  end if;
  return query
  with ok as (
    select a.contact_id, a.mes, a.qtd_anuncios,
           row_number() over (partition by a.contact_id order by a.mes desc) as rn
      from public.alunos_imoveis_perfil a
     where a.plataforma = 'airbnb' and a.erro is null and a.qtd_anuncios is not null
  )
  select u.contact_id, u.mes, u.qtd_anuncios, p.mes, p.qtd_anuncios
    from ok u left join ok p on p.contact_id = u.contact_id and p.rn = 2
   where u.rn = 1;
end $$;
revoke all on function public.alunos_imoveis_resumo() from public, anon;
grant execute on function public.alunos_imoveis_resumo() to authenticated, service_role;

-- Histórico completo de um contato (ficha).
create or replace function public.alunos_imoveis_historico(p_contact uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.painel_eh_gestor() and coalesce(auth.role(), '') <> 'service_role' then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'mes', a.mes, 'plataforma', a.plataforma, 'perfil_id', a.perfil_id, 'perfil_url', a.perfil_url,
             'perfil_nome', a.perfil_nome, 'origem', a.origem, 'qtd', a.qtd_anuncios, 'ids', to_jsonb(a.anuncio_ids),
             'nota', a.nota, 'avaliacoes', a.avaliacoes, 'superhost', a.superhost,
             'links_booking', to_jsonb(a.links_booking), 'medido_em', a.medido_em, 'erro', a.erro)
           order by a.mes)
      from public.alunos_imoveis_perfil a where a.contact_id = p_contact), '[]'::jsonb);
end $$;
revoke all on function public.alunos_imoveis_historico(uuid) from public, anon;
grant execute on function public.alunos_imoveis_historico(uuid) to authenticated, service_role;
