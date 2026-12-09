-- v5.3 · Despesas: mês a que a despesa se refere
-- A fatura de dezembro chega no início de janeiro: tem de contar em dezembro.
-- mes_ref = mês em que a despesa conta (dia 1). Vazio = mês da data (como antes). Sem DROP.
alter table public.arr_despesas add column if not exists mes_ref date;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'arr_despesas_mes_ref_dia1') then
    alter table public.arr_despesas add constraint arr_despesas_mes_ref_dia1 check (mes_ref is null or extract(day from mes_ref) = 1);
  end if;
end $$;
