-- Vácuo do vendedor (Gusta, 08/12 10h00): conversa com o vendedor em que o
-- lead ficou 30 min úteis sem resposta, o Téo responde sem tirar a conversa
-- dele. Chave sem deploy: modo desligado | teste (só "contatos") | ligado;
-- espera_min opcional (padrão 30).
alter table public.teo_config
  add column if not exists vacuo_vendedor jsonb not null default '{"modo":"desligado"}'::jsonb;
