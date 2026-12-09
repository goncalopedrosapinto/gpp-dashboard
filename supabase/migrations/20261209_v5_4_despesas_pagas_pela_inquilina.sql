-- v5.4 · A inquilina paga as despesas (água, luz…) no mês seguinte, junto com a renda.
--   cobrar = esta despesa é paga pela inquilina no mês seguinte ao mês a que se refere (mes_ref).
--   A renda de cada mês é paga até ao dia 1 desse mês → dia limite por defeito passa a 1.
-- Sem DROP.
alter table public.arr_despesas add column if not exists cobrar boolean not null default false;
alter table public.arr_config alter column dia_limite set default 1;
