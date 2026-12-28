-- =====================================================================
-- GPP · v7.2 · Hábitos: comi bem, treinei e suplementos, um registo por dia.
--   hab_dias    → o histórico (um dia por linha)
--   hab_config  → a lista atual de suplementos e a que conta está ligado o widget do iPhone
--   hab_guardar      → a app corrige um dia (sessão iniciada, RLS)
--   hab_sincronizar  → o widget «Ano em Quadradinhos» envia o que falta e recebe o ano.
--                      Só corre pela ligação do Supabase à conta do Claude; anon e authenticated não a podem chamar.
-- Só cria. Sem DROP. Não toca em nenhuma tabela existente.
-- =====================================================================

create table if not exists public.hab_config (
  owner     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  lista     text[] not null default '{}' check (cardinality(lista) <= 12),
  widget    boolean not null default false,
  widget_em timestamptz                       -- último envio do widget
);
-- O widget só pode estar ligado a uma conta
create unique index if not exists hab_config_um_widget on public.hab_config (widget) where widget;

create table if not exists public.hab_dias (
  owner         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dia           date not null check (dia >= date '2026-01-01'),
  comeu         boolean not null default false,
  treinou       boolean not null default false,
  tomados       text[] not null default '{}' check (cardinality(tomados) <= 12),
  lista         text[] not null default '{}' check (cardinality(lista) <= 12),   -- a lista que valia nesse dia
  todos         boolean generated always as (cardinality(lista) > 0 and lista <@ tomados) stored,
  atualizado_em timestamptz not null default now(),
  origem        text not null default 'app' check (origem in ('app', 'widget')),
  primary key (owner, dia)
);

alter table public.hab_config enable row level security;
alter table public.hab_dias   enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'hab_config' and policyname = 'dono') then
    create policy dono on public.hab_config for select to authenticated using (owner = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'hab_dias' and policyname = 'dono') then
    create policy dono on public.hab_dias for all to authenticated
      using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
  end if;
end $$;
revoke all on public.hab_config, public.hab_dias from anon, authenticated;
grant select on public.hab_config to authenticated;
grant select, insert, update, delete on public.hab_dias to authenticated;

-- ---------- App: guardar um dia ----------
create or replace function public.hab_guardar(p_dia date, p_comeu boolean, p_treinou boolean, p_tomados text[], p_lista text[])
returns public.hab_dias language plpgsql set search_path = '' as $$
declare r public.hab_dias;
begin
  if p_dia > public.hoje_lisboa() then raise exception 'Esse dia ainda não chegou.' using errcode = '22023'; end if;
  insert into public.hab_dias (dia, comeu, treinou, tomados, lista, atualizado_em, origem)
  values (p_dia, coalesce(p_comeu, false), coalesce(p_treinou, false), coalesce(p_tomados, '{}'), coalesce(p_lista, '{}'), now(), 'app')
  on conflict (owner, dia) do update
    set comeu = excluded.comeu, treinou = excluded.treinou, tomados = excluded.tomados, lista = excluded.lista,
        atualizado_em = excluded.atualizado_em, origem = 'app'
  returning * into r;
  return r;
end $$;
revoke execute on function public.hab_guardar(date, boolean, boolean, text[], text[]) from public, anon;
grant  execute on function public.hab_guardar(date, boolean, boolean, text[], text[]) to authenticated;

-- ---------- Widget: enviar o que falta e receber o ano ----------
-- p = {"lista": ["Creatina", …], "dias": [{"d": "2026-12-28", "e": <ms em que foi marcado>, "c": true, "t": false, "s": ["Creatina"], "l": ["Creatina", …]}]}
-- Num dia mudado nos dois lados fica a alteração mais recente.
create or replace function public.hab_sincronizar(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_owner uuid;
  v_hoje  date := public.hoje_lisboa();
  v_de    date := least(date_trunc('year', v_hoje::timestamp)::date, date_trunc('week', v_hoje::timestamp)::date);
  v_lista text[];
begin
  select c.owner into v_owner from public.hab_config c where c.widget;
  if v_owner is null then raise exception 'O widget não está ligado a nenhuma conta.' using errcode = '28000'; end if;

  v_lista := array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(p->'lista', '[]')) with ordinality t(x, n) where trim(x) <> '' order by n limit 12);
  update public.hab_config set widget_em = now(), lista = case when cardinality(v_lista) > 0 then v_lista else lista end where owner = v_owner;

  insert into public.hab_dias as h (owner, dia, comeu, treinou, tomados, lista, atualizado_em, origem)
  select v_owner, (d->>'d')::date, coalesce((d->>'c')::boolean, false), coalesce((d->>'t')::boolean, false),
         array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(d->'s', '[]')) with ordinality t(x, n) where trim(x) <> '' order by n limit 12),
         array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(d->'l', '[]')) with ordinality t(x, n) where trim(x) <> '' order by n limit 12),
         least(to_timestamp(coalesce((d->>'e')::double precision, 0) / 1000), now()), 'widget'
  from jsonb_array_elements(coalesce(p->'dias', '[]')) d
  where (d->>'d')::date between greatest(v_hoje - 400, date '2026-01-01') and v_hoje + 1
  on conflict (owner, dia) do update
    set comeu = excluded.comeu, treinou = excluded.treinou, tomados = excluded.tomados, lista = excluded.lista,
        atualizado_em = excluded.atualizado_em, origem = 'widget'
    where h.atualizado_em <= excluded.atualizado_em;

  -- dias com alguma marca: [dia, 1 comi bem + 2 treinei + 4 todos os suplementos, [tomados]]
  return jsonb_build_object('de', v_de, 'dias', coalesce((
    select jsonb_agg(jsonb_build_array(h.dia, h.comeu::int + h.treinou::int * 2 + h.todos::int * 4, to_jsonb(h.tomados)) order by h.dia)
    from public.hab_dias h
    where h.owner = v_owner and h.dia >= v_de and (h.comeu or h.treinou or cardinality(h.tomados) > 0)), '[]'::jsonb));
end $$;
revoke execute on function public.hab_sincronizar(jsonb) from public, anon, authenticated;
