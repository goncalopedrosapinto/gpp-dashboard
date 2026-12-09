-- =====================================================================
-- GPP · v6.1 · Três módulos novos no Início: Débitos diretos, Notas e Lista de compras.
--   Débitos diretos → deb_diretos (novo): os meus débitos pessoais fora das casas (Spotify, Claude…)
--   Notas/ideias    → notas (já existe, da v4.0)
--   Lista de compras→ compras (já existe, da v4.0)
-- Só cria uma tabela. Sem DROP. Não toca nas tabelas arr_* nem inq_*.
-- =====================================================================

create table if not exists public.deb_diretos (
  id            bigint generated always as identity primary key,
  owner         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome          text not null check (char_length(trim(nome)) between 1 and 80),
  valor         numeric(10,2) not null check (valor > 0),
  periodicidade text not null default 'Mensal' check (periodicidade in ('Mensal', 'Trimestral', 'Semestral', 'Anual')),
  dia           smallint check (dia is null or dia between 1 and 31),
  mes           smallint check (mes is null or mes between 1 and 12),   -- mês do débito (só para anual/semestral/trimestral)
  conta         text check (conta is null or char_length(conta) <= 60),  -- de que conta bancária sai
  notas         text check (notas is null or char_length(notas) <= 200),
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now()
);
create index if not exists deb_diretos_owner_idx on public.deb_diretos (owner);

alter table public.deb_diretos enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'deb_diretos' and policyname = 'dono') then
    create policy dono on public.deb_diretos for all to authenticated
      using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
  end if;
end $$;
revoke all on public.deb_diretos from anon;
grant select, insert, update, delete on public.deb_diretos to authenticated;
