-- Nota pro Téo (Fernando, 30/11 23h41): a mesma "Nota pro Max" (0167), agora
-- na página WhatsApp do Téo. Quem está logado no painel deixa uma nota numa
-- conversa do Téo. O lead nunca vê a nota.
--
--   agir      → na próxima rodada do Téo (cron de 1 min, /api/sync/teo) ele
--               lê a conversa e manda a próxima mensagem seguindo a nota, pela
--               mesma rota de envio do Unnichat. Só com a janela de 24 h aberta
--               e com a conversa com o Téo; se não der, o status diz por quê.
--   contexto  → entra nas próximas respostas do Téo nesta conversa.
--   elogio    → vira aprendizado permanente: uma linha com data e exemplo no
--   correcao     fim de teo_config.instrucoes_extras (onde ficam as regras do
--               Téo), valendo pra todas as conversas. Nunca manda nada sozinho.
--
-- Quem grava: a rota /api/teo/notas (service role, depois de checar o login e
-- o acesso à aba). Quem entrega: o próprio sync do Téo (service role).

create table if not exists public.teo_notas (
  id uuid primary key default gen_random_uuid(),
  contact_id text not null,            -- id do contato no Unnichat (teo_conversas.contact_id)
  telefone text,
  tipo text not null check (tipo in ('agir', 'contexto', 'elogio', 'correcao')),
  texto text not null check (length(btrim(texto)) between 1 and 4000),
  autor text not null,
  -- pendente → processando → respondido (agir: o Téo mandou) | entregue
  -- (contexto/elogio/correção; ou agir e o Téo achou melhor não mandar) |
  -- fora_janela (agir com a janela de 24 h fechada) | bloqueado (a conversa
  -- não está com o Téo: com o time, atribuída a vendedor no Unnichat, fora do
  -- Téo) | erro
  status text not null default 'pendente'
    check (status in ('pendente', 'processando', 'entregue', 'respondido', 'fora_janela', 'bloqueado', 'erro')),
  detalhe text,                        -- explicação curta do status, pra tela
  resposta text,                       -- agir: o que foi mandado pro lead
  tentativas int not null default 0,
  created_at timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  entregue_em timestamptz,
  respondido_em timestamptz
);

create index if not exists teo_notas_contato_idx on public.teo_notas (contact_id, created_at);
create index if not exists teo_notas_pendentes_idx on public.teo_notas (created_at) where status in ('pendente', 'processando');

-- Só o servidor do painel (service role) lê e escreve.
alter table public.teo_notas enable row level security;
revoke all on public.teo_notas from anon, authenticated;

-- Elogio/correção viram regra: acrescenta a linha no fim das instruções extras
-- do Téo, debaixo de um título próprio (criado na primeira vez). Atômico, pra
-- não perder edição feita ao mesmo tempo.
create or replace function public.teo_aprende(p_linha text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.teo_config
     set instrucoes_extras =
           case
             when position('# Aprendizados das notas da equipe' in coalesce(instrucoes_extras, '')) > 0
               then coalesce(instrucoes_extras, '') || E'\n' || p_linha
             else coalesce(instrucoes_extras, '') ||
                  E'\n\n# Aprendizados das notas da equipe (painel, WhatsApp do Téo; valem em todas as conversas)\n' || p_linha
           end
   where id = 1;
$$;

revoke all on function public.teo_aprende(text) from public, anon, authenticated;
