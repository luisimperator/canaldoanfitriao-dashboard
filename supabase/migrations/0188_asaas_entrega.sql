-- Entrega Asaas → Eduzz/Nutror.
--
-- Boleto parcelado no Asaas do CdA (A5E, Black, Gigantes...) não entrega nada
-- sozinho. O robô do Foley (fora do painel) lê asaas_cobrancas, agrupa por
-- compra (parcelamento ou cobrança avulsa), confere a Nutror e, quando a 1ª
-- parcela está paga e o aluno ainda não tem o curso, faz a Entrega Manual do
-- produto da Eduzz. Esta aba só mostra o resultado e guarda o modo teste.
--
-- asaas_entrega_config  uma linha: modo teste (começa LIGADO) e última varredura.
--                       O robô só entrega de verdade com modo_teste = false.
-- asaas_entregas        uma linha por compra no Asaas, com o estado da entrega.

create table if not exists public.asaas_entrega_config (
  id int primary key default 1 check (id = 1),
  modo_teste boolean not null default true,
  -- Botão "Rodar varredura" do painel: o robô vê o pedido na próxima rodada.
  varredura_pedida_em timestamptz,
  varredura_pedida_por text,
  ultima_varredura timestamptz,
  ultima_varredura_resumo text,
  atualizado_em timestamptz not null default now()
);
insert into public.asaas_entrega_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.asaas_entregas (
  id bigserial primary key,
  -- id do parcelamento no Asaas (installment) ou da cobrança avulsa (pay_...)
  compra_id text not null unique,
  cliente_id text,
  email text,
  nome text,
  descricao text,
  valor_total numeric,
  valor_parcela numeric,
  parcelas int,
  parcelas_pagas int,
  primeira_paga_em date,
  produto text,
  eduzz_produto_id text,
  nutror_conteudo_id text,
  -- aguardando: 1ª parcela ainda não paga
  -- simulado:   modo teste, mostra que entregaria
  -- pendente:   entrega pedida na Eduzz, esperando aparecer na Nutror
  -- entregue:   conferido na Nutror depois da entrega
  -- ja_tinha:   já tinha o curso ativo na Nutror
  -- sem_conta:  Eduzz recusou (o e-mail não tem conta na Eduzz)
  -- conferir:   produto não mapeado com certeza / caso especial
  -- estornado:  reembolso ou chargeback: nunca libera
  -- fora:       não é curso (patrocínio, publi)
  -- erro
  status text not null check (status in ('aguardando', 'simulado', 'pendente', 'entregue', 'ja_tinha', 'sem_conta', 'conferir', 'estornado', 'fora', 'erro')),
  detalhe text,
  cobranca_status text,
  nutror_aluno_id text,
  entregue_em timestamptz,
  confirmado_em timestamptz,
  marcado_por text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists asaas_entregas_email on public.asaas_entregas (lower(email));
create index if not exists asaas_entregas_status on public.asaas_entregas (status);

-- Só o servidor (service role) lê e escreve.
alter table public.asaas_entrega_config enable row level security;
alter table public.asaas_entregas enable row level security;
