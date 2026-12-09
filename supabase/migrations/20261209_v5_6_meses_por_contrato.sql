-- v5.6 · POR APLICAR no Supabase (pede confirmação, por tirar uma restrição)
-- Tira a chave antiga (owner, mes) de arr_meses: fica só a (owner, contrato_id, mes) da v5.5.
-- Só é precisa quando dois inquilinos tiverem registos no mesmo mês (ex.: o antigo paga as últimas despesas
-- no mês em que o novo paga a primeira renda). Não apaga dados.
alter table public.arr_meses drop constraint if exists arr_meses_pkey;
