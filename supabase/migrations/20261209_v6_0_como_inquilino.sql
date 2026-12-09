-- =====================================================================
-- GPP · v6.0 · Módulo «Como inquilino»: eu sou o inquilino.
-- O inverso do T1 Esmoriz: o que tenho a pagar ao senhorio e o que já paguei.
--   Config   → inq_config (1 linha por pessoa)
--   Despesas → inq_despesas (faturas: via senhorio = pago-lhas no mês seguinte com a renda; senão pago direto)
--   Mensal   → inq_meses (o que se escreve em cada mês: % renda, valor pago, data, notas)
-- Regras (iguais ao T1): renda do mês M paga até ao dia 1 de M; faturas de M via senhorio entram em M+1.
-- Sem DROP. Não toca nas tabelas arr_*.
-- =====================================================================

create table if not exists public.inq_config (
  owner         uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  imovel        text not null default 'Casa onde moro' check (char_length(trim(imovel)) between 1 and 80),
  senhorio      text check (senhorio is null or char_length(senhorio) <= 80),
  iban          text check (iban is null or char_length(iban) <= 40),
  renda_base    numeric(10,2) not null default 0 check (renda_base >= 0),
  dia_limite    smallint not null default 1 check (dia_limite between 1 and 31),
  inicio        date,
  fim           date,
  caucao_n      numeric(4,1) not null default 2 check (caucao_n >= 0),
  caucao_paga   numeric(10,2) check (caucao_paga is null or caucao_paga >= 0),
  caucao_data   date,
  categorias    text[] not null default array['Luz', 'Água', 'Gás', 'Internet', 'Condomínio', 'Outros'],
  atualizado_em timestamptz not null default now(),
  check (fim is null or inicio is null or fim >= inicio),
  check (cardinality(categorias) between 1 and 20)
);

create table if not exists public.inq_despesas (
  id             bigint generated always as identity primary key,
  owner          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mes_ref        date not null check (extract(day from mes_ref) = 1),
  categoria      text not null check (char_length(trim(categoria)) between 1 and 40),
  descricao      text check (descricao is null or char_length(descricao) <= 120),
  valor          numeric(10,2) not null check (valor > 0),
  via_senhorio   boolean not null default true,
  data_pagamento date,
  notas          text check (notas is null or char_length(notas) <= 120),
  criado_em      timestamptz not null default now()
);
create index if not exists inq_despesas_owner_mes_idx on public.inq_despesas (owner, mes_ref);

create table if not exists public.inq_meses (
  owner          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mes            date not null check (mes = date_trunc('month', mes::timestamp)::date),
  pct            numeric(6,4) not null default 1 check (pct between 0 and 5),
  valor_pago     numeric(10,2) check (valor_pago is null or valor_pago >= 0),
  data_pagamento date,
  notas          text check (notas is null or char_length(notas) <= 120),
  primary key (owner, mes)
);

do $$
declare t text;
begin
  foreach t in array array['inq_config', 'inq_despesas', 'inq_meses'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'dono') then
      execute format('create policy dono on public.%I for all to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()))', t);
    end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Cria a Config vazia na primeira vez (renda 0, sem datas: tudo por preencher)
create or replace function public.inq_garantir_config()
returns public.inq_config language plpgsql security invoker set search_path = '' as $$
declare c public.inq_config;
begin
  if auth.uid() is null then raise exception 'sem sessão' using errcode = '28000'; end if;
  insert into public.inq_config (owner) values (auth.uid()) on conflict do nothing;
  select * into c from public.inq_config where owner = auth.uid();
  return c;
end $$;
revoke all on function public.inq_garantir_config() from public, anon;
grant execute on function public.inq_garantir_config() to authenticated;
