-- Usuário do painel que é vendedor (Fernando, 01/12: "eles devem receber só
-- notificações de vendas que eles fizeram"). Com seller_id preenchido, o aviso
-- de venda nova no celular só chega se a venda for desse vendedor.
alter table public.app_access add column if not exists seller_id uuid references public.sellers(id) on delete set null;

update public.app_access a set seller_id = s.id
from public.sellers s
where s.name = 'Breno Wurtz' and a.email = 'breno@pitacus.com.br';

update public.app_access a set seller_id = s.id
from public.sellers s
where s.name = 'Flávio Reis' and a.email = 'flavio@pitacus.com.br';
