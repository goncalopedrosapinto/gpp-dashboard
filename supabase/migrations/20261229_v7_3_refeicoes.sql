-- =====================================================================
-- GPP · v7.3 · Hábitos: «comi bem» passa a ser uma marca por refeição.
--   hab_dias.almoco / lanche / jantar → true = bem, false = mal, null = por registar
--   (o null conta: sem ele não se distingue uma refeição má de uma que ficou por marcar)
--   hab_dias.comeu fica como resumo: as três refeições bem.
--   hab_guardar ganha uma versão por refeição; a antiga continua, para separadores abertos com a app anterior.
--   hab_sincronizar aceita e devolve as refeições; continua a aceitar o widget anterior (sem elas).
-- Só acrescenta. Sem DROP.
-- =====================================================================

alter table public.hab_dias add column if not exists almoco boolean;
alter table public.hab_dias add column if not exists lanche boolean;
alter table public.hab_dias add column if not exists jantar boolean;
comment on column public.hab_dias.almoco is 'true = bem, false = mal, null = por registar';
comment on column public.hab_dias.lanche is 'true = bem, false = mal, null = por registar';
comment on column public.hab_dias.jantar is 'true = bem, false = mal, null = por registar';
comment on column public.hab_dias.comeu  is 'resumo: as três refeições bem (até à v7.2 era a marca única «comi bem»)';
-- Dias marcados «comi bem» antes da separação: as três contam como boas
update public.hab_dias set almoco = true, lanche = true, jantar = true where comeu and almoco is null and lanche is null and jantar is null;

-- ---------- App: guardar um dia, por refeição ----------
create or replace function public.hab_guardar(p_dia date, p_almoco boolean, p_lanche boolean, p_jantar boolean, p_treinou boolean, p_tomados text[], p_lista text[])
returns public.hab_dias language plpgsql set search_path = '' as $$
declare r public.hab_dias;
begin
  if p_dia > public.hoje_lisboa() then raise exception 'Esse dia ainda não chegou.' using errcode = '22023'; end if;
  insert into public.hab_dias (dia, almoco, lanche, jantar, comeu, treinou, tomados, lista, atualizado_em, origem)
  values (p_dia, p_almoco, p_lanche, p_jantar, coalesce(p_almoco and p_lanche and p_jantar, false), coalesce(p_treinou, false), coalesce(p_tomados, '{}'), coalesce(p_lista, '{}'), now(), 'app')
  on conflict (owner, dia) do update
    set almoco = excluded.almoco, lanche = excluded.lanche, jantar = excluded.jantar, comeu = excluded.comeu, treinou = excluded.treinou,
        tomados = excluded.tomados, lista = excluded.lista, atualizado_em = excluded.atualizado_em, origem = 'app'
  returning * into r;
  return r;
end $$;
revoke execute on function public.hab_guardar(date, boolean, boolean, boolean, boolean, text[], text[]) from public, anon;
grant  execute on function public.hab_guardar(date, boolean, boolean, boolean, boolean, text[], text[]) to authenticated;

-- ---------- Widget: enviar o que falta e receber o ano ----------
-- p = {"lista": ["Creatina", …], "dias": [{"d": "2026-12-28", "e": <ms em que foi marcado>, "al": true, "la": null, "ja": false, "t": false, "s": ["Creatina"], "l": ["Creatina", …]}]}
-- Sem "al" é o widget anterior ("c": comi bem): as refeições que já lá estão ficam como estão.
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

  insert into public.hab_dias as h (owner, dia, almoco, lanche, jantar, comeu, treinou, tomados, lista, atualizado_em, origem)
  select v_owner, (d->>'d')::date, (d->>'al')::boolean, (d->>'la')::boolean, (d->>'ja')::boolean,
         case when d ? 'al' then coalesce((d->>'al')::boolean and (d->>'la')::boolean and (d->>'ja')::boolean, false) else coalesce((d->>'c')::boolean, false) end,
         coalesce((d->>'t')::boolean, false),
         array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(d->'s', '[]')) with ordinality t(x, n) where trim(x) <> '' order by n limit 12),
         array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(d->'l', '[]')) with ordinality t(x, n) where trim(x) <> '' order by n limit 12),
         least(to_timestamp(coalesce((d->>'e')::double precision, 0) / 1000), now()), 'widget'
  from jsonb_array_elements(coalesce(p->'dias', '[]')) d
  where (d->>'d')::date between greatest(v_hoje - 400, date '2026-01-01') and v_hoje + 1 and d ? 'al'
  on conflict (owner, dia) do update
    set almoco = excluded.almoco, lanche = excluded.lanche, jantar = excluded.jantar, comeu = excluded.comeu, treinou = excluded.treinou,
        tomados = excluded.tomados, lista = excluded.lista, atualizado_em = excluded.atualizado_em, origem = 'widget'
    where h.atualizado_em <= excluded.atualizado_em;

  -- widget anterior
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

  -- dias com alguma marca: [dia, 1 comi bem + 2 treinei + 4 todos os suplementos, [tomados], almoço + 4 × lanche + 16 × jantar (0 por registar, 1 bem, 2 mal)]
  return jsonb_build_object('de', v_de, 'dias', coalesce((
    select jsonb_agg(jsonb_build_array(h.dia, h.comeu::int + h.treinou::int * 2 + h.todos::int * 4, to_jsonb(h.tomados),
             coalesce(2 - h.almoco::int, 0) + 4 * coalesce(2 - h.lanche::int, 0) + 16 * coalesce(2 - h.jantar::int, 0)) order by h.dia)
    from public.hab_dias h
    where h.owner = v_owner and h.dia >= v_de
      and (h.comeu or h.treinou or cardinality(h.tomados) > 0 or coalesce(h.almoco, h.lanche, h.jantar) is not null)), '[]'::jsonb));
end $$;
revoke execute on function public.hab_sincronizar(jsonb) from public, anon, authenticated;
