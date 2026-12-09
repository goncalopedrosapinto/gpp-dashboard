-- v5.5 · Vários inquilinos no mesmo imóvel
-- Cada inquilino tem o seu contrato (arr_contratos). Os meses (arr_meses) passam a pertencer a um contrato,
-- por isso o histórico de um inquilino fica guardado quando entra outro.
-- Os campos do contrato em arr_config (inquilina, renda_base, …) ficam como estavam mas deixam de ser usados. Sem DROP de dados.

create table if not exists public.arr_contratos (
  id              bigint generated always as identity primary key,
  owner           uuid not null default auth.uid() references auth.users(id) on delete cascade,
  inquilina       text check (inquilina is null or char_length(inquilina) <= 80),
  renda_base      numeric(10,2) not null default 700 check (renda_base >= 0),
  dia_limite      smallint not null default 1 check (dia_limite between 1 and 31),
  inicio          date,
  fim             date,
  caucao_n        numeric(4,1) not null default 2 check (caucao_n >= 0),
  caucao_recebida numeric(10,2) check (caucao_recebida is null or caucao_recebida >= 0),
  caucao_data     date,
  criado_em       timestamptz not null default now(),
  check (fim is null or inicio is null or fim >= inicio)
);
create index if not exists arr_contratos_owner_idx on public.arr_contratos (owner, inicio);
alter table public.arr_contratos enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'arr_contratos' and policyname = 'dono') then
    create policy dono on public.arr_contratos for all to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
  end if;
end $$;
revoke all on public.arr_contratos from anon;
grant select, insert, update, delete on public.arr_contratos to authenticated;

-- O contrato que já existe passa para a tabela nova
insert into public.arr_contratos (owner, inquilina, renda_base, dia_limite, inicio, fim, caucao_n, caucao_recebida, caucao_data)
select c.owner, c.inquilina, c.renda_base, c.dia_limite, c.inicio, c.fim, c.caucao_n, c.caucao_recebida, c.caucao_data
from public.arr_config c
where not exists (select 1 from public.arr_contratos k where k.owner = c.owner);

-- Meses: passam a ser de um contrato
alter table public.arr_meses add column if not exists contrato_id bigint references public.arr_contratos(id) on delete cascade;
update public.arr_meses m set contrato_id = (select k.id from public.arr_contratos k where k.owner = m.owner order by k.id limit 1)
where m.contrato_id is null;

-- Sem contrato indicado → o contrato mais recente do dono
create or replace function public.arr_meses_contrato() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.contrato_id is null then
    select k.id into new.contrato_id from public.arr_contratos k where k.owner = new.owner
      order by k.inicio desc nulls last, k.id desc limit 1;
  end if;
  if new.contrato_id is null then raise exception 'sem contrato' using errcode = '23502'; end if;
  return new;
end $$;
drop trigger if exists arr_meses_contrato on public.arr_meses;
create trigger arr_meses_contrato before insert on public.arr_meses for each row execute function public.arr_meses_contrato();

alter table public.arr_meses alter column contrato_id set not null;
alter table public.arr_meses drop constraint if exists arr_meses_pkey;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'arr_meses_contrato_mes_key') then
    alter table public.arr_meses add constraint arr_meses_contrato_mes_key unique (owner, contrato_id, mes);
  end if;
end $$;

-- Primeira entrada: cria a Config e o primeiro contrato
create or replace function public.arr_garantir_config()
returns public.arr_config language plpgsql security invoker set search_path = '' as $$
declare c public.arr_config; k bigint;
begin
  if auth.uid() is null then raise exception 'sem sessão' using errcode = '28000'; end if;
  insert into public.arr_config (owner) values (auth.uid()) on conflict do nothing returning * into c;
  if found then
    insert into public.arr_contratos (inquilina, renda_base, dia_limite, inicio, fim, caucao_n)
      values (c.inquilina, c.renda_base, 1, c.inicio, c.fim, c.caucao_n) returning id into k;
    insert into public.arr_fixos (desde, tipo, periodicidade, nota) values
      ('2026-12-01', 'Prestação crédito', 'Mensal', 'Valor atual'),
      ('2026-12-01', 'Condomínio', 'Mensal', 'Valor atual'),
      ('2026-12-01', 'Seguro da casa', 'Mensal', 'Valor atual')
    on conflict do nothing;
    insert into public.arr_meses (contrato_id, mes, pct, notas) values
      (k, '2026-12-01', 0, 'Período inicial: confirmar'),
      (k, '2027-01-01', 0.5, 'Período inicial: confirmar'),
      (k, '2027-02-01', 0.5, 'Período inicial: confirmar')
    on conflict do nothing;
  else
    select * into c from public.arr_config where owner = auth.uid();
    if not exists (select 1 from public.arr_contratos where owner = auth.uid()) then
      insert into public.arr_contratos (inquilina, renda_base, dia_limite, inicio, fim, caucao_n, caucao_recebida, caucao_data)
        values (c.inquilina, c.renda_base, c.dia_limite, c.inicio, c.fim, c.caucao_n, c.caucao_recebida, c.caucao_data);
    end if;
  end if;
  return c;
end $$;
revoke all on function public.arr_garantir_config() from public, anon;
grant execute on function public.arr_garantir_config() to authenticated;
