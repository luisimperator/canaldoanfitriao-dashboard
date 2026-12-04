-- Trava a leitura direta pelo Supabase (Fernando, 04/12: "Nossos dados estão
-- visíveis pros mentores? Otavio, Dani e Moises?").
--
-- O painel já barra os mentores desde 03/12 (proxy.ts: sem aba = /sem-acesso
-- e /api 403). Mas o login deles é no MESMO projeto Supabase (app da
-- Alfaiate), e algumas tabelas ainda tinham política antiga "leitura anon"
-- liberando SELECT pra qualquer usuário autenticado. Com a chave publicável
-- (que é pública por definição) e a sessão do app da Alfaiate, dava pra ler
-- direto pela API REST do Supabase: extrato do banco, vendas, leads, gasto
-- de anúncio. E três tabelas de análise (conversas de lead) estavam sem RLS,
-- legíveis até sem login.
--
-- O painel não depende dessas políticas: tudo é lido no servidor com a
-- service role (src/lib/supabase-admin.ts), que ignora RLS. Os logs de
-- 25/11 e de 02-04/12 mostram as leituras dessas tabelas só pela chave
-- secreta do servidor; o app da Alfaiate lê só as tabelas dele.

-- 1) Políticas antigas: passam a valer só pra admin do painel (mesma regra
--    de diagnostico_fichas). Não apaga política nenhuma; só estreita.
alter policy "leitura anon" on public.fin_transactions using (public.painel_eh_gestor());
alter policy "leitura anon" on public.fin_categories using (public.painel_eh_gestor());
alter policy "leitura anon" on public.fin_source_files using (public.painel_eh_gestor());
alter policy "leitura anon" on public.sales using (public.painel_eh_gestor());
alter policy "leitura anon" on public.sellers using (public.painel_eh_gestor());
alter policy "leitura anon" on public.leads using (public.painel_eh_gestor());
alter policy "leitura anon" on public.ad_spend using (public.painel_eh_gestor());
alter policy "leitura anon" on public.analytics_snapshot using (public.painel_eh_gestor());
alter policy "leitura anon" on public.lista_espera_sync_log using (public.painel_eh_gestor());
alter policy "leitura autenticado" on public.grupo_mensagens_diarias using (public.painel_eh_gestor());

-- 2) Tabelas de análise sem RLS (conversas de lead, objeções): liga o RLS
--    sem política nenhuma = só a service role lê e escreve.
alter table public.analise_obj_conversas enable row level security;
alter table public.analise_obj_resultado enable row level security;
alter table public.analise_import_fila enable row level security;

-- 3) Compras de um lead por telefone/e-mail: security definer chamável até
--    sem login. Só o servidor (Téo) usa, com a service role.
revoke execute on function public.teo_compras_do_lead(text[], text) from public, anon, authenticated;
grant execute on function public.teo_compras_do_lead(text[], text) to service_role;
