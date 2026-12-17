-- Conversa do vendedor (Gusta, 17/12: "o Téo está se intrometendo nas negociações").
-- retomar_vendedor_parado: o Téo pegava de volta a conversa que o vendedor já
-- tinha assumido quando o lead ficava 10 min sem resposta (Black). Desligado
-- por padrão; true religa sem deploy.
-- templates_vendedor: ids de modelos do Unnichat que só vendedor manda à mão
-- (contam como "vendedor escreveu" mesmo se forem longos).
alter table teo_config add column if not exists retomar_vendedor_parado boolean not null default false;
alter table teo_config add column if not exists templates_vendedor text[] not null default '{}';
