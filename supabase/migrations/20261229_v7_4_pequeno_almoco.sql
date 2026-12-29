-- =====================================================================
-- GPP · v7.4 · Hábitos: o pequeno-almoço passa a ser a quarta refeição.
--   hab_dias.pequeno_almoco → true = bem, false = mal, null = por registar (como as outras três)
--   hab_dias.comeu continua a ser o resumo: agora as quatro refeições bem.
--   hab_guardar ganha uma versão com o pequeno-almoço; as anteriores continuam e não o apagam.
--   hab_sincronizar aceita e devolve "pa"; um widget sem "pa" (v7.3) ou só com "c" (v7.2) não apaga nada.
-- Só acrescenta. Sem DROP.
-- =====================================================================

alter table public.hab_dias add column if not exists pequeno_almoco boolean;
comment on column public.hab_dias.pequeno_almoco is 'true = bem, false = mal, null = por registar';
comment on column public.hab_dias.comeu is 'resumo: as quatro refeições bem (na v7.3 eram três; até à v7.2, a marca única «comi bem»)';

-- ---------- App: guardar um dia, com as quatro refeições ----------
create or replace function public.hab_guardar(p_dia date, p_pequeno_almoco boolean, p_almoco boolean, p_lanche boolean, p_jantar boolean, p_treinou boolean, p_tomados text[], p_lista text[])
returns public.hab_dias language plpgsql set search_path = '' as $$
declare r public.hab_dias;
begin
  if p_dia > public.hoje_lisboa() then raise exception 'Esse dia ainda não chegou.' using errcode = '22023'; end if;
  insert into public.hab_dias (dia, pequeno_almoco, almoco, lanche, jantar, comeu, treinou, tomados, lista, atualizado_em, origem)
  values (p_dia, p_pequeno_almoco, p_almoco, p_lanche, p_jantar, coalesce(p_pequeno_almoco and p_almoco and p_lanche and p_jantar, false),
          coalesce(p_treinou, false), coalesce(p_tomados, '{}'), coalesce(p_lista, '{}'), now(), 'app')
  on conflict (owner, dia) do update
    set pequeno_almoco = excluded.pequeno_almoco, almoco = excluded.almoco, lanche = excluded.lanche, jantar = excluded.jantar, comeu = excluded.comeu,
        treinou = excluded.treinou, tomados = excluded.tomados, lista = excluded.lista, atualizado_em = excluded.atualizado_em, origem = 'app'
  returning * into r;
  return r;
end $$;
revoke execute on function public.hab_guardar(date, boolean, boolean, boolean, boolean, boolean, text[], text[]) from public, anon;
grant  execute on function public.hab_guardar(date, boolean, boolean, boolean, boolean, boolean, text[], text[]) to authenticated;

-- App v7.3 ainda aberta num separador: guarda as três refeições e deixa o pequeno-almoço como está
create or replace function public.hab_guardar(p_dia date, p_almoco boolean, p_lanche boolean, p_jantar boolean, p_treinou boolean, p_tomados text[], p_lista text[])
returns public.hab_dias language sql set search_path = '' as $$
  select public.hab_guardar(p_dia => p_dia, p_pequeno_almoco => (select h.pequeno_almoco from public.hab_dias h where h.dia = p_dia and h.owner = (select auth.uid())),
    p_almoco => p_almoco, p_lanche => p_lanche, p_jantar => p_jantar, p_treinou => p_treinou, p_tomados => p_tomados, p_lista => p_lista);
$$;
revoke execute on function public.hab_guardar(date, boolean, boolean, boolean, boolean, text[], text[]) from public, anon;
grant  execute on function public.hab_guardar(date, boolean, boolean, boolean, boolean, text[], text[]) to authenticated;

-- ---------- Widget: enviar o que falta e receber o ano ----------
-- p = {"lista": ["Creatina", …], "dias": [{"d": "2026-12-28", "e": <ms em que foi marcado>, "pa": true, "al": true, "la": null, "ja": false, "t": false, "s": ["Creatina"], "l": ["Creatina", …]}]}
-- Sem "pa" é o widget da v7.3, sem "al" o da v7.2 ("c": comi bem): o que eles não conhecem fica como está.
-- Num dia mudado nos dois lados fica a alteração mais recente.
create or replace function public.hab_sincronizar(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_owner uuid;
  v_hoje  date := public.hoje_lisboa();
  v_de    date := least(date_trunc('year', v_hoje::timestamp)::date, date_trunc('week', v_hoje::timestamp)::date, v_hoje - 30);
  v_lista text[];
begin
  select c.owner into v_owner from public.hab_config c where c.widget;
  if v_owner is null then raise exception 'O widget não está ligado a nenhuma conta.' using errcode = '28000'; end if;

  v_lista := array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(p->'lista', '[]')) with ordinality t(x, n) where trim(x) <> '' order by n limit 12);
  update public.hab_config set widget_em = now(), lista = case when cardinality(v_lista) > 0 then v_lista else lista end where owner = v_owner;

  insert into public.hab_dias as h (owner, dia, pequeno_almoco, almoco, lanche, jantar, comeu, treinou, tomados, lista, atualizado_em, origem)
  select v_owner, x.dia, x.pa, x.al, x.la, x.ja, coalesce(x.pa and x.al and x.la and x.ja, false), x.treinou, x.tomados, x.lista, x.em, 'widget'
  from (
    select (d->>'d')::date as dia,
           case when d ? 'pa' then (d->>'pa')::boolean else (select a.pequeno_almoco from public.hab_dias a where a.owner = v_owner and a.dia = (d->>'d')::date) end as pa,
           (d->>'al')::boolean as al, (d->>'la')::boolean as la, (d->>'ja')::boolean as ja,
           coalesce((d->>'t')::boolean, false) as treinou,
           array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(d->'s', '[]')) with ordinality t(x, n) where trim(x) <> '' order by n limit 12) as tomados,
           array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(d->'l', '[]')) with ordinality t(x, n) where trim(x) <> '' order by n limit 12) as lista,
           least(to_timestamp(coalesce((d->>'e')::double precision, 0) / 1000), now()) as em
    from jsonb_array_elements(coalesce(p->'dias', '[]')) d
    where (d->>'d')::date between greatest(v_hoje - 400, date '2026-01-01') and v_hoje + 1 and d ? 'al'
  ) x
  on conflict (owner, dia) do update
    set pequeno_almoco = excluded.pequeno_almoco, almoco = excluded.almoco, lanche = excluded.lanche, jantar = excluded.jantar, comeu = excluded.comeu,
        treinou = excluded.treinou, tomados = excluded.tomados, lista = excluded.lista, atualizado_em = excluded.atualizado_em, origem = 'widget'
    where h.atualizado_em <= excluded.atualizado_em;

  -- widget da v7.2
  insert into public.hab_dias as h (owner, dia, comeu, treinou, tomados, lista, atualizado_em, origem)
  select v_owner, (d->>'d')::date, coalesce((d->>'c')::boolean, false), coalesce((d->>'t')::boolean, false),
         array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(d->'s', '[]')) with ordinality t(x, n) where trim(x) <> '' order by n limit 12),
         array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(d->'l', '[]')) with ordinality t(x, n) where trim(x) <> '' order by n limit 12),
         least(to_timestamp(coalesce((d->>'e')::double precision, 0) / 1000), now()), 'widget'
  from jsonb_array_elements(coalesce(p->'dias', '[]')) d
  where (d->>'d')::date between greatest(v_hoje - 400, date '2026-01-01') and v_hoje + 1 and not d ? 'al'
  on conflict (owner, dia) do update
    set comeu = excluded.comeu, treinou = excluded.treinou, tomados = excluded.tomados, lista = excluded.lista,
        atualizado_em = excluded.atualizado_em, origem = 'widget'
    where h.atualizado_em <= excluded.atualizado_em;

  -- dias com alguma marca: [dia, 1 comeu + 2 treinei + 4 todos os suplementos, [tomados], almoço + 4 × lanche + 16 × jantar + 64 × pequeno-almoço (0 por registar, 1 bem, 2 mal)]
  return jsonb_build_object('de', v_de, 'dias', coalesce((
    select jsonb_agg(jsonb_build_array(h.dia, h.comeu::int + h.treinou::int * 2 + h.todos::int * 4, to_jsonb(h.tomados),
             coalesce(2 - h.almoco::int, 0) + 4 * coalesce(2 - h.lanche::int, 0) + 16 * coalesce(2 - h.jantar::int, 0) + 64 * coalesce(2 - h.pequeno_almoco::int, 0)) order by h.dia)
    from public.hab_dias h
    where h.owner = v_owner and h.dia >= v_de
      and (h.comeu or h.treinou or cardinality(h.tomados) > 0 or coalesce(h.pequeno_almoco, h.almoco, h.lanche, h.jantar) is not null)), '[]'::jsonb));
end $$;
revoke execute on function public.hab_sincronizar(jsonb) from public, anon, authenticated;
