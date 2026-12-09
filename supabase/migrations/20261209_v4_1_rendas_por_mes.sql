-- =====================================================================
-- FINANÇAS GPP · v4.1 · Renda de cada mês e rentabilidade do imóvel
-- - rendas_mes: a renda de um mês quando não é a normal do inquilino
--   (ex.: dezembro isento = 0 €, janeiro e fevereiro meia renda = 350 €).
--   Sem linha para o mês → vale a renda do inquilino.
-- - Os recebimentos passam a dizer a que mês se referem (tipo 'renda' + mes_ref);
--   os antigos sem mes_ref contam no mês da data.
-- Rentabilidade (na app) = recebido − despesas da categoria do imóvel, mês a mês.
-- Sem DROP.
-- =====================================================================

create table if not exists public.rendas_mes (
  id           bigint generated always as identity primary key,
  owner        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  inquilino_id bigint not null references public.inquilinos(id) on delete cascade,
  mes          date not null check (mes = date_trunc('month', mes::timestamp)::date),
  valor        numeric(10,2) not null check (valor >= 0),
  nota         text check (nota is null or char_length(nota) <= 80),
  criado_em    timestamptz not null default now(),
  unique (inquilino_id, mes)
);
create index if not exists rendas_mes_inquilino_idx on public.rendas_mes (inquilino_id, mes);

alter table public.rendas_mes enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'rendas_mes' and policyname = 'dono') then
    create policy dono on public.rendas_mes for all to authenticated
      using (owner = (select auth.uid()))
      with check (owner = (select auth.uid())
                  and exists (select 1 from public.inquilinos i where i.id = inquilino_id and i.owner = (select auth.uid())));
  end if;
end $$;
revoke all on public.rendas_mes from anon;
grant select, insert, update, delete on public.rendas_mes to authenticated;

create index if not exists recebimentos_mes_ref_idx on public.recebimentos (inquilino_id, mes_ref) where mes_ref is not null;
