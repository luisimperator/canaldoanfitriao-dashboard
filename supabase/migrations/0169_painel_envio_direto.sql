-- Envio direto pelo painel (Fernando, 30/11 23h4x): nas páginas WhatsApp do
-- Max e WhatsApp do Téo, quem está logado no painel escreve e manda uma
-- mensagem direto pro cliente. Fica gravado quem mandou e quando; o balão
-- aparece na conversa com o nome de quem mandou.
--
--   max → o painel chama a ponte da API oficial do Max na VPS (rota
--         /painel/enviar, assinada com HMAC). A ponte manda pelo número do Max
--         e põe a mensagem na sessão dele como "enviada pela equipe", pra ele
--         saber o contexto e não repetir.
--   teo → o painel manda pela mesma rota do Unnichat que o Téo usa.
--
-- Janela de 24 h da Meta: fora dela não sai texto livre (sem template), o
-- botão fica desligado e, se mesmo assim chegar aqui, vira fora_janela.

create table if not exists public.painel_envios (
  id uuid primary key default gen_random_uuid(),
  agente text not null check (agente in ('max', 'teo')),
  contact_id text not null,            -- max_contacts.id (uuid) ou contato do Unnichat
  telefone text not null,
  texto text not null check (length(btrim(texto)) between 1 and 4000),
  autor_email text not null,
  autor_nome text not null,
  status text not null default 'enviando' check (status in ('enviando', 'enviado', 'fora_janela', 'erro')),
  detalhe text,
  wamid text,                          -- id da mensagem na Meta (Max)
  created_at timestamptz not null default now(),
  enviado_em timestamptz
);

create index if not exists painel_envios_conversa_idx on public.painel_envios (agente, contact_id, created_at);

alter table public.painel_envios enable row level security;
revoke all on public.painel_envios from anon, authenticated;

-- Endereço e segredo da ponte do Max, no Vault. O endereço muda quando o
-- túnel da VPS reinicia: a própria ponte atualiza por max_ponte_define_url().
create or replace function public.max_ponte_config()
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'vault'
as $$
  select jsonb_build_object(
    'url',     (select decrypted_secret from vault.decrypted_secrets where name = 'max_ponte_url'),
    'segredo', (select decrypted_secret from vault.decrypted_secrets where name = 'max_ponte_segredo')
  );
$$;
revoke all on function public.max_ponte_config() from public, anon, authenticated;
grant execute on function public.max_ponte_config() to service_role;

create or replace function public.max_ponte_define_url(p_url text)
returns void
language plpgsql
security definer
set search_path to 'public', 'vault'
as $$
declare
  v_id uuid;
begin
  if p_url !~ '^https://[a-z0-9-]+\.trycloudflare\.com$' then
    raise exception 'url inválida';
  end if;
  select id into v_id from vault.secrets where name = 'max_ponte_url';
  if v_id is null then
    perform vault.create_secret(p_url, 'max_ponte_url', 'endereço da ponte do Max (túnel da VPS)');
  else
    perform vault.update_secret(v_id, p_url);
  end if;
end;
$$;
revoke all on function public.max_ponte_define_url(text) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'max_notas_ponte') then
    grant execute on function public.max_ponte_define_url(text) to max_notas_ponte;
  end if;
end $$;

-- Téo: a mensagem humana mandada pelo painel fica registrada na conversa.
alter table public.teo_conversas add column if not exists humano_envio_em timestamptz;
alter table public.teo_conversas add column if not exists humano_envio_autor text;
