-- =====================================================================
-- GPP DASHBOARD · v4.0 · Novo visual + Trabalho, Notas e Compras
-- - tarefas.area (pessoal | trabalho), prioridade (alta | media | baixa) e hora
-- - capturar/nova_tarefa: «trabalho: …» no início vai para o Trabalho
-- - notas: páginas de texto (só do dono)
-- - compras: lista de supermercado, partilhada com o casal quando existe
-- - config.meta_poupanca: meta mensal do fundo de emergência (500 €)
-- Sem DROP.
-- =====================================================================

alter table public.tarefas add column if not exists area text not null default 'pessoal';
alter table public.tarefas add column if not exists prioridade text;
alter table public.tarefas add column if not exists hora time;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tarefas_area_ck') then
    alter table public.tarefas add constraint tarefas_area_ck check (area in ('pessoal', 'trabalho'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tarefas_prioridade_ck') then
    alter table public.tarefas add constraint tarefas_prioridade_ck check (prioridade is null or prioridade in ('alta', 'media', 'baixa'));
  end if;
end $$;
create index if not exists tarefas_area_idx on public.tarefas (owner, area, data);

alter table public.config add column if not exists meta_poupanca numeric(10,2) not null default 500
  check (meta_poupanca >= 0 and meta_poupanca <= 100000);

-- O registo de uma tarefa de trabalho vai para o departamento Carreira
create or replace function public.tarefas_registo()
returns trigger language plpgsql security definer set search_path = '' as $$
declare dep text := case when new.area = 'trabalho' then 'carreira' else 'operacoes' end;
begin
  if tg_op = 'INSERT' then
    insert into public.registos (owner, departamento, tipo, texto, origem)
    values (new.owner, dep, 'evento', left((case when new.origem = 'atalho' then 'Capturada pelo Atalho: ' else 'Capturada: ' end) || new.texto, 500), 'app');
  elsif new.feita and not old.feita then
    insert into public.registos (owner, departamento, tipo, texto, origem)
    values (new.owner, dep, 'evento', left('Feita: ' || new.texto, 500), 'app');
  end if;
  return null;
end $$;
revoke execute on function public.tarefas_registo() from public, anon, authenticated;

-- «trabalho: ligar ao cliente amanhã» → área trabalho, texto sem o prefixo
create or replace function public.separar_area(p_texto text, out area text, out texto text)
language sql immutable set search_path = '' as $$
  select case when lower(trim(p_texto)) ~ '^(trabalho|work)\s*[:,.-]?\s+' then 'trabalho' else 'pessoal' end,
         case when lower(trim(p_texto)) ~ '^(trabalho|work)\s*[:,.-]?\s+'
              then initcap(left(regexp_replace(trim(p_texto), '^\S+\s*[:,.-]?\s+', ''), 1)) || substr(regexp_replace(trim(p_texto), '^\S+\s*[:,.-]?\s+', ''), 2)
              else trim(p_texto) end;
$$;
revoke execute on function public.separar_area(text) from public, anon;
grant  execute on function public.separar_area(text) to authenticated;

create or replace function public.nova_tarefa(p_texto text)
returns public.tarefas language plpgsql set search_path = '' as $$
declare r public.tarefas; s record;
begin
  if char_length(trim(coalesce(p_texto, ''))) = 0 then raise exception 'Escreve a tarefa.' using errcode = '22023'; end if;
  s := public.separar_area(p_texto);
  if char_length(s.texto) = 0 then raise exception 'Escreve a tarefa.' using errcode = '22023'; end if;
  insert into public.tarefas (texto, data, origem, area)
  values (left(s.texto, 300), public.ler_data_pt(s.texto, public.hoje_lisboa()), 'app', s.area)
  returning * into r;
  return r;
end $$;
revoke execute on function public.nova_tarefa(text) from public, anon;
grant  execute on function public.nova_tarefa(text) to authenticated;

create or replace function public.capturar(token text, texto text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_data date; v_hoje date := public.hoje_lisboa(); s record;
begin
  select c.owner into v_owner from public.config c where c.token_atalho = capturar.token;
  if v_owner is null then raise exception 'token inválido' using errcode = '28000'; end if;
  if char_length(trim(coalesce(capturar.texto, ''))) = 0 then return 'Nada para guardar'; end if;
  s := public.separar_area(capturar.texto);
  if char_length(s.texto) = 0 then return 'Nada para guardar'; end if;
  v_data := public.ler_data_pt(s.texto, v_hoje);
  insert into public.tarefas (owner, texto, data, origem, area) values (v_owner, left(s.texto, 300), v_data, 'atalho', s.area);
  return (case when s.area = 'trabalho' then 'Trabalho: ' else '' end) || case
    when v_data is null then (case when s.area = 'trabalho' then 'guardado sem data' else 'Guardado na caixa de entrada' end)
    when v_data = v_hoje then (case when s.area = 'trabalho' then 'para hoje' else 'Guardado para hoje' end)
    when v_data = v_hoje + 1 then (case when s.area = 'trabalho' then 'para amanhã' else 'Guardado para amanhã' end)
    else (case when s.area = 'trabalho' then 'para ' else 'Guardado para ' end) || to_char(v_data, 'DD/MM') end;
end $$;
revoke execute on function public.capturar(text, text) from public, authenticated;
grant  execute on function public.capturar(text, text) to anon;

-- ---------- Notas ----------
create table if not exists public.notas (
  id            bigint generated always as identity primary key,
  owner         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titulo        text not null default '' check (char_length(titulo) <= 120),
  corpo         text not null default '' check (char_length(corpo) <= 20000),
  criada_em     timestamptz not null default now(),
  atualizada_em timestamptz not null default now()
);
create index if not exists notas_owner_idx on public.notas (owner, atualizada_em desc);
create or replace function public.notas_tocar()
returns trigger language plpgsql set search_path = '' as $$
begin new.atualizada_em := now(); return new; end $$;
create or replace trigger notas_tocar before update on public.notas for each row execute function public.notas_tocar();

-- ---------- Compras (partilhadas com o casal) ----------
create table if not exists public.compras (
  id          bigint generated always as identity primary key,
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  casal_id    bigint references public.casais(id) on delete set null,
  nome        text not null check (char_length(trim(nome)) between 1 and 80),
  quantidade  text check (quantidade is null or char_length(quantidade) <= 20),
  comprado    boolean not null default false,
  comprado_em timestamptz,
  criada_em   timestamptz not null default now()
);
create index if not exists compras_owner_idx on public.compras (owner, comprado);
create index if not exists compras_casal_idx on public.compras (casal_id, comprado);
create or replace function public.compras_antes()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.comprado and (tg_op = 'INSERT' or not old.comprado) then new.comprado_em := now(); end if;
  if not new.comprado then new.comprado_em := null; end if;
  return new;
end $$;
create or replace trigger compras_antes before insert or update on public.compras for each row execute function public.compras_antes();

do $$
declare t text;
begin
  foreach t in array array['notas', 'compras'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'dono') then
      execute format('create policy dono on public.%I for all to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()))', t);
    end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  if not exists (select 1 from pg_policies where tablename = 'compras' and policyname = 'casal') then
    create policy casal on public.compras for all to authenticated
      using (casal_id is not null and public.e_membro(casal_id)) with check (casal_id is not null and public.e_membro(casal_id));
  end if;
end $$;
