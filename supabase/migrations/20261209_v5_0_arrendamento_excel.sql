-- =====================================================================
-- GPP · v5.0 · Réplica do Excel «Arrendamento T1 Esmoriz» em app
-- Três folhas, como no Excel:
--   Config   → arr_config (1 linha por pessoa) + arr_fixos (histórico de custos fixos)
--   Despesas → arr_despesas (registo de despesas variáveis)
--   Mensal   → arr_meses (o que se escreve em cada mês: % renda, valor recebido, data, notas)
-- Os cálculos (renda devida, pagamento, custos, resultado) são feitos na app, com as fórmulas do Excel.
-- Sem DROP.
-- =====================================================================

create table if not exists public.arr_config (
  owner           uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  imovel          text not null default 'T1 Esmoriz' check (char_length(trim(imovel)) between 1 and 80),
  inquilina       text check (inquilina is null or char_length(inquilina) <= 80),
  renda_base      numeric(10,2) not null default 700 check (renda_base >= 0),
  dia_limite      smallint not null default 8 check (dia_limite between 1 and 31),
  inicio          date,
  fim             date,
  caucao_n        numeric(4,1) not null default 2 check (caucao_n >= 0),
  caucao_recebida numeric(10,2) check (caucao_recebida is null or caucao_recebida >= 0),
  caucao_data     date,
  tipos_fixos     text[] not null default array['Prestação crédito', 'Condomínio', 'Seguro da casa', 'IMI', 'Outro custo fixo'],
  categorias      text[] not null default array['Água', 'Luz', 'Gás', 'Internet/TV', 'Manutenção/Reparações', 'Mobiliário/Equipamento', 'Outros'],
  atualizado_em   timestamptz not null default now(),
  check (fim is null or inicio is null or fim >= inicio),
  check (cardinality(tipos_fixos) between 1 and 12),
  check (cardinality(categorias) between 1 and 20)
);

-- Histórico de custos fixos: cada linha vale a partir do mês «desde» até haver outra mais recente do mesmo custo
create table if not exists public.arr_fixos (
  id            bigint generated always as identity primary key,
  owner         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  desde         date not null check (desde = date_trunc('month', desde::timestamp)::date),
  tipo          text not null check (char_length(trim(tipo)) between 1 and 40),
  valor         numeric(10,2) check (valor is null or valor >= 0),
  periodicidade text not null default 'Mensal' check (periodicidade in ('Mensal', 'Anual')),
  nota          text check (nota is null or char_length(nota) <= 80),
  criado_em     timestamptz not null default now(),
  unique (owner, tipo, desde)
);

create table if not exists public.arr_despesas (
  id        bigint generated always as identity primary key,
  owner     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data      date not null,
  mes       date generated always as (date_trunc('month', data::timestamp)::date) stored,
  categoria text not null check (char_length(trim(categoria)) between 1 and 40),
  descricao text check (descricao is null or char_length(descricao) <= 120),
  valor     numeric(10,2) not null check (valor > 0),
  notas     text check (notas is null or char_length(notas) <= 120),
  criado_em timestamptz not null default now()
);
create index if not exists arr_despesas_owner_mes_idx on public.arr_despesas (owner, mes);

create table if not exists public.arr_meses (
  owner            uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mes              date not null check (mes = date_trunc('month', mes::timestamp)::date),
  pct              numeric(6,4) not null default 1 check (pct between 0 and 5),
  valor_recebido   numeric(10,2) check (valor_recebido is null or valor_recebido >= 0),
  data_recebimento date,
  notas            text check (notas is null or char_length(notas) <= 120),
  primary key (owner, mes)
);

do $$
declare t text;
begin
  foreach t in array array['arr_config', 'arr_fixos', 'arr_despesas', 'arr_meses'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'dono') then
      execute format('create policy dono on public.%I for all to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()))', t);
    end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Cria a configuração na primeira vez, com o que estava no Excel:
-- renda 700 €, dia 8, caução de 2 rendas, linhas da prestação, condomínio e seguro a preencher,
-- e o período inicial (dez 0%, jan e fev 50%) marcado para confirmar.
create or replace function public.arr_garantir_config()
returns public.arr_config language plpgsql security invoker set search_path = '' as $$
declare c public.arr_config;
begin
  if auth.uid() is null then raise exception 'sem sessão' using errcode = '28000'; end if;
  insert into public.arr_config (owner) values (auth.uid()) on conflict do nothing returning * into c;
  if found then
    insert into public.arr_fixos (desde, tipo, periodicidade, nota) values
      ('2026-12-01', 'Prestação crédito', 'Mensal', 'Valor atual'),
      ('2026-12-01', 'Condomínio', 'Mensal', 'Valor atual'),
      ('2026-12-01', 'Seguro da casa', 'Mensal', 'Valor atual')
    on conflict do nothing;
    insert into public.arr_meses (mes, pct, notas) values
      ('2026-12-01', 0, 'Período inicial: confirmar'),
      ('2027-01-01', 0.5, 'Período inicial: confirmar'),
      ('2027-02-01', 0.5, 'Período inicial: confirmar')
    on conflict do nothing;
  else
    select * into c from public.arr_config where owner = auth.uid();
  end if;
  return c;
end $$;
revoke all on function public.arr_garantir_config() from public, anon;
grant execute on function public.arr_garantir_config() to authenticated;
