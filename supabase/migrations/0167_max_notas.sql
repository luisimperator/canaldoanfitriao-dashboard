-- Nota pro Max (Fernando, 30/11 23h08): na página WhatsApp do Max, quem está
-- logado no painel deixa uma nota em cada conversa pra mandar o Max agir,
-- dar contexto, elogiar ou corrigir. O cliente nunca vê a nota.
--
--   agir      → o Max lê e manda a próxima mensagem pro cliente seguindo a
--               nota (só dentro da janela de 24 h da API; fora dela a nota
--               fica guardada e o status diz que não deu pra mandar)
--   contexto  → só entra na conversa do Max, pras próximas respostas
--   elogio    → entra na conversa e vira aprendizado do Max (vale pra todas)
--   correcao  → idem, e nunca gera mensagem pro cliente sozinha
--
-- Quem grava: a rota /api/max/notas do painel (service role, depois de checar
-- o login e o acesso à aba). Quem entrega: a ponte do número novo na VPS do
-- Max, com um papel de banco próprio (max_notas_ponte) que só enxerga esta
-- tabela e o telefone/nome dos contatos do Max. O papel é criado fora do
-- repositório (a senha não fica aqui); os grants abaixo só valem se ele já
-- existir.

create table if not exists public.max_notas (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid references public.max_contacts(id) on delete set null,
  telefone text not null,
  tipo text not null check (tipo in ('agir', 'contexto', 'elogio', 'correcao')),
  texto text not null check (length(btrim(texto)) between 1 and 4000),
  autor text not null,
  -- pendente → processando → entregue (contexto/elogio/correção, ou agir sem
  -- resposta) | respondido (agir: o Max mandou a mensagem) | fora_janela
  -- (agir fora das 24 h) | erro
  status text not null default 'pendente'
    check (status in ('pendente', 'processando', 'entregue', 'respondido', 'fora_janela', 'erro')),
  detalhe text,                 -- explicação curta do status, pra tela
  resposta text,                -- agir: o que foi mandado pro cliente
  tentativas int not null default 0,
  created_at timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  entregue_em timestamptz,
  respondido_em timestamptz
);

create index if not exists max_notas_contato_idx on public.max_notas (contact_id, created_at);
create index if not exists max_notas_pendentes_idx on public.max_notas (created_at) where status in ('pendente', 'processando');

-- Só o servidor do painel (service role) e a ponte leem/escrevem.
alter table public.max_notas enable row level security;
revoke all on public.max_notas from anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'max_notas_ponte') then
    grant usage on schema public to max_notas_ponte;
    grant select on public.max_notas to max_notas_ponte;
    grant update (status, detalhe, resposta, tentativas, atualizado_em, entregue_em, respondido_em)
      on public.max_notas to max_notas_ponte;
    grant select (id, phone, name) on public.max_contacts to max_notas_ponte;
    drop policy if exists max_notas_ponte_le on public.max_notas;
    create policy max_notas_ponte_le on public.max_notas for select to max_notas_ponte using (true);
    drop policy if exists max_notas_ponte_atualiza on public.max_notas;
    create policy max_notas_ponte_atualiza on public.max_notas for update to max_notas_ponte using (true) with check (true);
    -- max_contacts pode ter RLS ligado: a ponte só precisa do telefone/nome
    drop policy if exists max_contacts_ponte_notas on public.max_contacts;
    create policy max_contacts_ponte_notas on public.max_contacts for select to max_notas_ponte using (true);
  end if;
end $$;
