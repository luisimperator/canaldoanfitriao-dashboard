-- Transferência pro Téo no Unnichat (Gusta, 11/12 16h49: "se transferiu pro
-- teo tem um motivo né"; caso Viviane). Quando um vendedor transfere a
-- conversa pro Téo no Unnichat, o sync do Téo (assumirTransferencias) põe a
-- conversa em em_conversa, cria uma nota "agir" com o que o vendedor escreveu
-- e grava aqui a hora da transferência (ou da última coisa que o vendedor
-- escreveu junto dela). Serve pra duas coisas:
--   - não processar a mesma transferência de novo;
--   - a guarda "um vendedor escreveu depois do Téo" ignorar o que o vendedor
--     escreveu antes disso (igual a black_retomou_em).
alter table public.teo_conversas
  add column if not exists transferido_teo_em timestamptz;
