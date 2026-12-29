\set ON_ERROR_STOP on
\pset footer off
-- Corre depois de aplicar todas as migrações por ordem.

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

\echo '--- T0: garantir_config cria 1x, nome por defeito Bia ---'
select (garantir_config()).token_atalho as tk1 \gset
select (garantir_config()).token_atalho as tk2 \gset
do $$ begin
  if (select count(*) from config) <> 1 then raise exception 'T0 falhou: config duplicada'; end if;
  if (select nome_ela from config) <> 'Bia' then raise exception 'T0 falhou: nome %', (select nome_ela from config); end if;
end $$;
select :'tk1' = :'tk2' as mesmo_token;

\echo '--- T1: modelo antigo removido; calculadora pura mantem-se ---'
do $$ begin
  if to_regclass('public.rendimentos') is not null then raise exception 'T1 falhou: rendimentos existe'; end if;
  if to_regclass('public.divisao_mensal') is not null then raise exception 'T1 falhou: divisao_mensal existe'; end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and column_name='pago_por') then raise exception 'T1 falhou: pago_por existe'; end if;
  if (select parte_eu from calcular_divisao(30, 1500, 1000)) <> 18 then raise exception 'T1 falhou: calculadora'; end if;
end $$;

\echo '--- T2: ganhos ---'
insert into ganhos (data, valor, descricao, categoria) values
  ('2026-11-03', 1250, 'Salário', 'Salário'), ('2026-11-20', 340.50, 'Comissões outubro', 'Comissões');
do $$ begin
  if (select sum(valor) from ganhos where mes = '2026-11-01') <> 1590.50 then raise exception 'T2 falhou'; end if;
  begin insert into ganhos (valor) values (0); raise exception 'T2 falhou: aceitou 0';
  exception when check_violation then null; end;
end $$;

\echo '--- T3: fixas geram com parte_dela, sem duplicar, dia 31 -> 30, sem futuro, apagada nao volta ---'
insert into despesas_recorrentes (nome, valor, dia_vencimento, categoria, partilhada, parte_dela, inicio) values
  ('Renda', 600, 1,  'Casa',  true,  300, '2026-10-01'),
  ('Água',   40, 31, 'Casa',  true,  null, '2026-10-01'),
  ('Ginásio', 35, 28, 'Saúde', false, null, '2026-10-01');
select gerar_recorrentes('2026-11-15') as geradas_1;
select gerar_recorrentes('2026-11-15') as geradas_2;
select gerar_recorrentes('2027-02-10') as futuro;
do $$ declare r record; begin
  if (select count(*) from despesas where mes = '2026-11-01') <> 3 then raise exception 'T3 falhou: contagem'; end if;
  select * into r from despesas where descricao = 'Renda';
  if r.parte_dela <> 300 or r.recebido or not r.partilhada then raise exception 'T3 falhou: renda %', r; end if;
  if (select data from despesas where descricao = 'Água') <> '2026-11-30' then raise exception 'T3 falhou: dia 31'; end if;
  if (select count(*) from despesas where mes = '2027-02-01') <> 0 then raise exception 'T3 falhou: futuro'; end if;
end $$;
delete from despesas where descricao = 'Ginásio';
select gerar_recorrentes('2026-11-01') as regeneradas;
do $$ begin if exists (select 1 from despesas where descricao = 'Ginásio') then raise exception 'T3 falhou: voltou'; end if; end $$;

\echo '--- T4: parte dela nao pode passar o total ---'
do $$ begin
  insert into despesas (valor, partilhada, parte_dela) values (50, true, 60);
  raise exception 'T4 falhou';
exception when check_violation then raise notice 'parte maior que o total recusada: OK'; end $$;
insert into despesas (data, valor, descricao, partilhada, parte_dela, recebido) values ('2026-11-08', 50, 'Jantar', true, 25, true);

\echo '--- T5: contas do mes (o que a app mostra) ---'
select sum(valor) as gastos,
       sum(case when partilhada and recebido then coalesce(parte_dela,0) else 0 end) as recebido,
       sum(case when partilhada and not recebido then coalesce(parte_dela,0) else 0 end) as a_receber
from despesas where mes = '2026-11-01';
do $$ declare g numeric; rc numeric; ar numeric; begin
  select sum(valor), sum(case when partilhada and recebido then coalesce(parte_dela,0) else 0 end),
         sum(case when partilhada and not recebido then coalesce(parte_dela,0) else 0 end)
  into g, rc, ar from despesas where mes = '2026-11-01';
  -- renda 600 + agua 40 + jantar 50 = 690; recebido 25; a receber 300
  if g <> 690 or rc <> 25 or ar <> 300 then raise exception 'T5 falhou: % % %', g, rc, ar; end if;
end $$;

-- ===== Atalho (anonimo) =====
reset role; set role anon; reset request.jwt.claim.sub;
\echo '--- T6: Apple Pay ---'
select registar_apple_pay(:'tk1', '12,50 €', 'Continente', 'Visa') as id_1;
select registar_apple_pay(:'tk1', '1.234,56', 'Worten') as id_2;
do $$ begin
  perform registar_apple_pay('token-falso', '10');
  raise exception 'T6 falhou: token falso';
exception when sqlstate '28000' then raise notice 'token falso recusado: OK'; end $$;
do $$ begin
  begin perform 1 from despesas limit 1; raise exception 'T6 falhou: anon le despesas';
  exception when insufficient_privilege then raise notice 'anon sem despesas: OK'; end;
  begin perform 1 from ganhos limit 1; raise exception 'T6 falhou: anon le ganhos';
  exception when insufficient_privilege then raise notice 'anon sem ganhos: OK'; end;
  begin perform gerar_recorrentes(); raise exception 'T6 falhou: anon gera';
  exception when insufficient_privilege then raise notice 'anon sem gerar_recorrentes: OK'; end;
end $$;

-- ===== Outro utilizador =====
reset role; set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
\echo '--- T7: utilizador B nao ve nada ---'
do $$ begin
  if (select count(*) from despesas) + (select count(*) from ganhos) + (select count(*) from config)
     + (select count(*) from despesas_recorrentes) <> 0 then raise exception 'T7 falhou'; end if;
  raise notice 'utilizador B ve 0 linhas: OK';
end $$;

-- ===== Aprendizagem por comerciante =====
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
\echo '--- T8: corrigir Continente memoriza categoria e partilha ---'
update despesas set categoria = 'Supermercado', partilhada = true where comerciante = 'Continente';
reset role; set role anon; reset request.jwt.claim.sub;
select registar_apple_pay(:'tk1', '20,00', '  CONTINENTE ') as id_novo \gset
reset role; set role authenticated; set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ declare r record; begin
  select * into r from despesas where comerciante = 'CONTINENTE';
  if r.categoria <> 'Supermercado' or not r.partilhada or r.recebido then raise exception 'T8 falhou: %', r; end if;
end $$;


-- ===== v1.4: contas e saldos (utilizador limpo C) =====
reset role;
insert into auth.users values ('33333333-3333-3333-3333-333333333333') on conflict do nothing;
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
\echo '--- T9: contas, ajustes, transferencias ---'
select criar_conta('CGD', 'corrente', 1000, false) as cgd \gset
select criar_conta('Poupança', 'poupanca', 5000, false) as poup \gset
select set_config('t.cgd', :'cgd', false) \gset
select set_config('t.poup', :'poup', false) \gset
do $$
declare cgd bigint := current_setting('t.cgd')::bigint; poup bigint := current_setting('t.poup')::bigint;
  function_saldo numeric;
begin
  if not (select principal from contas where id = cgd) then raise exception 'T9 falhou: primeira conta devia ser principal'; end if;
  if (select saldo_atual from saldos_contas where conta_id = cgd) <> 1000 then raise exception 'T9 falhou: saldo inicial CGD'; end if;
  if (select saldo_atual from saldos_contas where conta_id = poup) <> 5000 then raise exception 'T9 falhou: saldo inicial poupanca'; end if;

  insert into ganhos (valor, descricao) values (200, 'Salário');                       -- hoje, depois do ajuste
  insert into despesas (valor, descricao) values (50, 'Jantar');                       -- hoje
  insert into despesas (data, valor, descricao) values (hoje_lisboa() - 1, 30, 'Ontem'); -- antes do ajuste: ignorado
  insert into despesas (data, valor, descricao) values (hoje_lisboa() + 10, 40, 'Fixa a vencer');
  if (select saldo_atual from saldos_contas where conta_id = cgd) <> 1150 then raise exception 'T9 falhou: atual %', (select saldo_atual from saldos_contas where conta_id = cgd); end if;
  if (select saldo_previsto from saldos_contas where conta_id = cgd) <> 1110 then raise exception 'T9 falhou: previsto'; end if;

  insert into despesas (valor, descricao, partilhada, parte_dela) values (60, 'Compras', true, 30);
  if (select saldo_atual from saldos_contas where conta_id = cgd) <> 1090 then raise exception 'T9 falhou: partilhada por receber'; end if;
  update despesas set recebido = true where descricao = 'Compras';
  if (select recebido_em from despesas where descricao = 'Compras') is null then raise exception 'T9 falhou: recebido_em'; end if;
  if (select saldo_atual from saldos_contas where conta_id = cgd) <> 1120 then raise exception 'T9 falhou: recebido da Bia'; end if;
  update despesas set recebido = false where descricao = 'Compras';
  if (select recebido_em from despesas where descricao = 'Compras') is not null then raise exception 'T9 falhou: desmarcar recebido'; end if;
  update despesas set recebido = true where descricao = 'Compras';

  insert into transferencias (de_conta, para_conta, valor) values (cgd, poup, 100);
  if (select saldo_atual from saldos_contas where conta_id = cgd) <> 1020
     or (select saldo_atual from saldos_contas where conta_id = poup) <> 5100 then raise exception 'T9 falhou: transferencia'; end if;

  if ajustar_saldo(cgd, 1000) <> -20 then raise exception 'T9 falhou: diferenca do ajuste'; end if;
  if (select saldo_atual from saldos_contas where conta_id = cgd) <> 1000 then raise exception 'T9 falhou: depois do ajuste'; end if;
  if (select saldo_previsto from saldos_contas where conta_id = cgd) <> 960 then raise exception 'T9 falhou: previsto depois do ajuste'; end if;

  insert into despesas (valor, descricao, conta_id) values (10, 'Da poupança', poup);
  if (select saldo_atual from saldos_contas where conta_id = poup) <> 5090 then raise exception 'T9 falhou: gasto noutra conta'; end if;
  if (select saldo_atual from saldos_contas where conta_id = cgd) <> 1000 then raise exception 'T9 falhou: gasto noutra conta mexeu na principal'; end if;

  perform criar_conta('Revolut', 'outra', 50, true);
  if (select count(*) from contas where principal) <> 1 or not (select principal from contas where nome = 'Revolut') then raise exception 'T9 falhou: nova principal'; end if;
  perform definir_principal(cgd);
  if not (select principal from contas where id = cgd) or (select count(*) from contas where principal) <> 1 then raise exception 'T9 falhou: definir_principal'; end if;
  raise notice 'contas e saldos: OK';
end $$;

\echo '--- T10: isolamento das contas ---'
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  if (select count(*) from contas) + (select count(*) from saldos_contas) + (select count(*) from transferencias) <> 0 then raise exception 'T10 falhou: B ve contas'; end if;
  begin
    insert into transferencias (de_conta, para_conta, valor) values (current_setting('t.cgd')::bigint, current_setting('t.poup')::bigint, 1);
    raise exception 'T10 falhou: B transferiu de contas de C';
  exception when raise_exception then
    if sqlerrm not like 'contas inválidas%' then raise; end if;
    raise notice 'transferencia com contas alheias recusada: OK';
  end;
end $$;
reset role; set role anon; reset request.jwt.claim.sub;
do $$ begin
  begin perform 1 from saldos_contas; raise exception 'T10 falhou: anon le saldos';
  exception when insufficient_privilege then raise notice 'anon sem saldos: OK'; end;
end $$;
reset role;


-- ===== v1.5: agenda =====
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
\echo '--- T11: eventos e regras ---'
select (garantir_config()).token_calendario as tkcal \gset
insert into eventos (titulo, agenda, data, hora_inicio, hora_fim, alerta_min, local) values ('Jantar com a Bia', 'bia', hoje_lisboa(), '20:00', '22:00', 30, 'Aveiro');
insert into eventos (titulo, agenda, data, dia_inteiro, repete, alerta_min) values ('Aniversário da Bia', 'bia', '2026-03-14', true, 'anual', 1440);
insert into eventos (titulo, agenda, data, hora_inicio, repete, alerta_min) values ('Reunião de vendas', 'trabalho', hoje_lisboa() + 1, '09:30', 'semanal', 15);
insert into eventos (titulo, agenda, data, dia_inteiro) values ('Antigo', 'pessoal', hoje_lisboa() - 200, true);
insert into eventos (titulo, data, dia_inteiro, hora_inicio, hora_fim) values ('Dia inteiro com horas', hoje_lisboa(), true, '10:00', '11:00');
insert into despesas_recorrentes (nome, valor, dia_vencimento, partilhada, parte_dela, inicio) values ('Renda', 600, 1, true, 300, '2026-01-01');
do $$ begin
  begin insert into eventos (titulo, data) values ('Sem hora', hoje_lisboa()); raise exception 'T11 falhou: evento sem hora nem dia inteiro';
  exception when check_violation then null; end;
  begin insert into eventos (titulo, data, hora_inicio, hora_fim) values ('Ao contrário', hoje_lisboa(), '10:00', '09:00'); raise exception 'T11 falhou: fim antes do início';
  exception when check_violation then null; end;
  begin insert into eventos (titulo, agenda, data, dia_inteiro) values ('X', 'ginasio', hoje_lisboa(), true); raise exception 'T11 falhou: agenda inválida';
  exception when check_violation then null; end;
  if (select hora_inicio from eventos where titulo = 'Dia inteiro com horas') is not null then raise exception 'T11 falhou: dia inteiro devia limpar horas'; end if;
  begin perform calendario_dados('x'); raise exception 'T11 falhou: autenticado chama calendario_dados';
  exception when insufficient_privilege then null; end;
  raise notice 'regras dos eventos: OK';
end $$;

reset role; set role anon; reset request.jwt.claim.sub;
\echo '--- T12: dados do feed por token ---'
select set_config('t.tkcal', :'tkcal', false) \gset
do $$ declare j jsonb; tk text := current_setting('t.tkcal'); begin
  j := calendario_dados(tk);
  if jsonb_array_length(j->'eventos') <> 4 then raise exception 'T12 falhou: eventos %', jsonb_array_length(j->'eventos'); end if;  -- Antigo fica de fora
  if jsonb_array_length(j->'pagamentos') <> 12 then raise exception 'T12 falhou: pagamentos %', jsonb_array_length(j->'pagamentos'); end if;
  if (j->'eventos'->0) ? 'owner' then raise exception 'T12 falhou: expõe owner'; end if;
  j := calendario_dados(tk, 'bia');
  if jsonb_array_length(j->'eventos') <> 2 or jsonb_array_length(j->'pagamentos') <> 0 then raise exception 'T12 falhou: filtro bia'; end if;
  j := calendario_dados(tk, 'pagamentos');
  if jsonb_array_length(j->'eventos') <> 0 or jsonb_array_length(j->'pagamentos') <> 12 then raise exception 'T12 falhou: filtro pagamentos'; end if;
  begin perform calendario_dados(repeat('0', 64)); raise exception 'T12 falhou: token falso';
  exception when sqlstate '28000' then null; end;
  begin perform calendario_dados(tk, 'tudo'); raise exception 'T12 falhou: agenda invalida';
  exception when raise_exception then if sqlerrm not like 'agenda inválida%' then raise; end if; end;
  begin perform 1 from eventos; raise exception 'T12 falhou: anon le eventos';
  exception when insufficient_privilege then null; end;
  raise notice 'feed por token: OK';
end $$;
reset role; set role authenticated; set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin if (select count(*) from eventos) <> 0 then raise exception 'T12 falhou: B ve eventos'; end if; end $$;
reset role;


-- ===== v1.6: débito direto =====
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
\echo '--- T13: debito direto e conta da fixa ---'
insert into despesas_recorrentes (nome, valor, dia_vencimento, debito_direto, conta_id, inicio)
values ('Seguro', 25, 2, true, current_setting('t.poup')::bigint, date_trunc('month', hoje_lisboa())::date);
select gerar_recorrentes() as geradas;
do $$ declare j jsonb; begin
  if (select conta_id from despesas where descricao = 'Seguro') <> current_setting('t.poup')::bigint then raise exception 'T13 falhou: gasto gerado sem a conta da fixa'; end if;
  if not exists (select 1 from proximos_pagamentos where nome = 'Renda' and conta_id = current_setting('t.cgd')::bigint) then raise exception 'T13 falhou: proximos sem conta principal'; end if;
end $$;
reset role; set role anon; reset request.jwt.claim.sub;
do $$ declare j jsonb; s jsonb; r jsonb; begin
  j := calendario_dados(current_setting('t.tkcal'), 'pagamentos');
  select x into s from jsonb_array_elements(j->'pagamentos') x where x->>'nome' = 'Seguro' limit 1;
  select x into r from jsonb_array_elements(j->'pagamentos') x where x->>'nome' = 'Renda' limit 1;
  if not (s->>'debito_direto')::boolean or s->>'conta' <> 'Poupança' then raise exception 'T13 falhou: feed seguro %', s; end if;
  if (r->>'debito_direto')::boolean or r->>'conta' <> 'CGD' then raise exception 'T13 falhou: feed renda %', r; end if;
  raise notice 'debito direto e conta: OK';
end $$;
reset role;


-- ===== v1.7: crédito e transferências fixas =====
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
\echo '--- T14: cartao de credito e transferencias fixas ---'
select criar_conta('Caetano GO', 'credito', -450, false) as card \gset
select set_config('t.card', :'card', false) \gset
do $$ declare card bigint := current_setting('t.card')::bigint; poup bigint := current_setting('t.poup')::bigint; n int; begin
  if (select saldo_atual from saldos_contas where conta_id = card) <> -450 then raise exception 'T14 falhou: divida inicial'; end if;
  begin perform criar_conta('X', 'cripto', 0, false); raise exception 'T14 falhou: tipo invalido aceite';
  exception when check_violation then null; end;
  insert into despesas_recorrentes (nome, valor, dia_vencimento, conta_id, inicio) values ('Netflix', 13, 10, card, date_trunc('month', hoje_lisboa())::date);
  insert into despesas_recorrentes (nome, valor, dia_vencimento, conta_id, para_conta_id, debito_direto, inicio)
    values ('Pagamento Caetano GO', 127, 8, poup, card, true, date_trunc('month', hoje_lisboa())::date);
  begin insert into despesas_recorrentes (nome, valor, dia_vencimento, conta_id, para_conta_id) values ('Igual', 1, 1, card, card);
    raise exception 'T14 falhou: transferencia para a mesma conta';
  exception when check_violation then null; end;
  n := gerar_recorrentes();
  if n <> 2 then raise exception 'T14 falhou: gerou % (esperava 2)', n; end if;
  if gerar_recorrentes() <> 0 then raise exception 'T14 falhou: duplicou'; end if;
  if (select conta_id from despesas where descricao = 'Netflix') <> card then raise exception 'T14 falhou: netflix fora do cartao'; end if;
  if not exists (select 1 from transferencias where nota = 'Pagamento Caetano GO' and de_conta = poup and para_conta = card and valor = 127 and recorrente_id is not null) then
    raise exception 'T14 falhou: transferencia fixa nao gerada'; end if;
  if exists (select 1 from despesas where descricao = 'Pagamento Caetano GO') then raise exception 'T14 falhou: pagamento do cartao contado como gasto'; end if;
  if not exists (select 1 from proximos_pagamentos where nome = 'Pagamento Caetano GO' and para_conta_id = card) then raise exception 'T14 falhou: proximos sem destino'; end if;
  raise notice 'credito e transferencias fixas: OK';
end $$;
reset role; set role anon; reset request.jwt.claim.sub;
do $$ declare j jsonb; t jsonb; begin
  j := calendario_dados(current_setting('t.tkcal'), 'pagamentos');
  select x into t from jsonb_array_elements(j->'pagamentos') x where x->>'nome' = 'Pagamento Caetano GO' limit 1;
  if not (t->>'transferencia')::boolean or t->>'para' <> 'Caetano GO' or t->>'conta' <> 'Poupança' then raise exception 'T14 falhou: feed %', t; end if;
  raise notice 'feed com transferencias: OK';
end $$;
reset role;

\echo '--- T15: eventos de varios dias e plafond ---'
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ declare id1 bigint; id2 bigint; card bigint := current_setting('t.card')::bigint; begin
  -- um dia: data_fim fica igual a data
  insert into eventos (titulo, data, dia_inteiro) values ('Um dia', '2026-11-20', true) returning id into id1;
  if (select data_fim from eventos where id = id1) <> '2026-11-20' then raise exception 'T15 falhou: data_fim por defeito'; end if;
  -- vários dias com hora: 20:00 sex -> 10:00 dom é válido
  insert into eventos (titulo, data, data_fim, hora_inicio, hora_fim) values ('Gerês', '2026-11-20', '2026-11-22', '20:00', '10:00') returning id into id2;
  -- no mesmo dia continua a não poder acabar antes de começar
  begin insert into eventos (titulo, data, hora_inicio, hora_fim) values ('Ao contrario', '2026-11-20', '10:00', '09:00');
    raise exception 'T15 falhou: aceitou fim antes do inicio no mesmo dia';
  exception when check_violation then null; end;
  begin insert into eventos (titulo, data, data_fim, dia_inteiro) values ('Fim antes', '2026-11-20', '2026-11-19', true);
    raise exception 'T15 falhou: aceitou data_fim < data';
  exception when check_violation then null; end;
  -- mudar só o início arrasta o fim
  update eventos set data = '2026-11-27' where id = id2;
  if (select data_fim from eventos where id = id2) <> '2026-11-29' then raise exception 'T15 falhou: fim nao acompanhou (%)', (select data_fim from eventos where id = id2); end if;
  -- mudar os dois respeita o que vem
  update eventos set data = '2026-12-04', data_fim = '2026-12-05' where id = id2;
  if (select data_fim from eventos where id = id2) <> '2026-12-05' then raise exception 'T15 falhou: data_fim explicita'; end if;
  -- plafond
  update contas set plafond = 1500 where id = card;
  if (select disponivel from saldos_contas where conta_id = card) is distinct from 1500 + (select saldo_atual from saldos_contas where conta_id = card) then raise exception 'T15 falhou: disponivel'; end if;
  if exists (select 1 from saldos_contas where tipo <> 'credito' and disponivel is not null) then raise exception 'T15 falhou: disponivel fora do credito'; end if;
  begin update contas set plafond = -1 where id = card; raise exception 'T15 falhou: plafond negativo';
  exception when check_violation then null; end;
  raise notice 'varios dias e plafond: OK';
end $$;
reset role; set role anon; reset request.jwt.claim.sub;
do $$ declare j jsonb; e jsonb; begin
  j := calendario_dados(current_setting('t.tkcal'), null);
  select x into e from jsonb_array_elements(j->'eventos') x where x->>'titulo' = 'Gerês';
  if e->>'data_fim' <> '2026-12-05' then raise exception 'T15 falhou: feed sem data_fim %', e; end if;
  raise notice 'feed com data_fim: OK';
end $$;
reset role;

\echo '--- T16: fixas de valor variavel ---'
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ declare r_id bigint; f_id bigint; m date := date_trunc('month', hoje_lisboa())::date;
  mes_ date; est numeric;
begin
  insert into despesas_recorrentes (nome, valor, dia_vencimento, categoria, variavel, inicio)
    values ('Luz', 40, 5, 'Casa', true, (m - interval '3 months')::date) returning id into r_id;
  insert into despesas_recorrentes (nome, valor, dia_vencimento, categoria, inicio)
    values ('Ginásio fixo', 27, 2, 'Saúde', (m - interval '3 months')::date) returning id into f_id;
  -- mês -3: entra com a estimativa inicial e fica por confirmar
  mes_ := (m - interval '3 months')::date;
  perform gerar_recorrentes(mes_);
  if not exists (select 1 from despesas where recorrente_id = r_id and mes = mes_ and estimado and valor = 40) then raise exception 'T16 falhou: gasto estimado'; end if;
  if exists (select 1 from despesas where recorrente_id = f_id and estimado) then raise exception 'T16 falhou: fixa normal marcada como estimada'; end if;
  update despesas set valor = 52, estimado = false where recorrente_id = r_id and mes = mes_;
  if (select valor from despesas_recorrentes where id = r_id) <> 52 then raise exception 'T16 falhou: estimativa apos 1 fatura'; end if;
  -- mês -2: entra com 52; fatura 38 -> média 45
  mes_ := (m - interval '2 months')::date;
  perform gerar_recorrentes(mes_);
  if (select valor from despesas where recorrente_id = r_id and mes = mes_) <> 52 then raise exception 'T16 falhou: mes seguinte nao usa a estimativa nova'; end if;
  update despesas set valor = 38, estimado = false where recorrente_id = r_id and mes = mes_;
  if (select valor from despesas_recorrentes where id = r_id) <> 45 then raise exception 'T16 falhou: media de 2'; end if;
  -- mês -1: confirma sem mudar o valor (45) -> média (52+38+45)/3 = 45
  mes_ := (m - interval '1 month')::date;
  perform gerar_recorrentes(mes_);
  update despesas set estimado = false where recorrente_id = r_id and mes = mes_;
  if (select valor from despesas_recorrentes where id = r_id) <> 45 then raise exception 'T16 falhou: confirmar sem mudar valor'; end if;
  -- este mês: fatura 60 -> só as últimas 3 (60, 45, 38) = 47,67
  perform gerar_recorrentes(m);
  update despesas set valor = 60, estimado = false where recorrente_id = r_id and mes = m;
  select valor into est from despesas_recorrentes where id = r_id;
  if est <> 47.67 then raise exception 'T16 falhou: media das ultimas 3 (%)', est; end if;
  -- fixa normal: mudar o gasto não mexe na fixa
  update despesas set valor = 30 where recorrente_id = f_id and mes = m;
  if (select valor from despesas_recorrentes where id = f_id) <> 27 then raise exception 'T16 falhou: fixa normal alterada'; end if;
  if not exists (select 1 from proximos_pagamentos where recorrente_id = r_id and variavel) then raise exception 'T16 falhou: proximos sem variavel'; end if;
  raise notice 'fixas variaveis: OK';
end $$;
reset role; set role anon; reset request.jwt.claim.sub;
do $$ declare j jsonb; l jsonb; begin
  j := calendario_dados(current_setting('t.tkcal'), 'pagamentos');
  select x into l from jsonb_array_elements(j->'pagamentos') x where x->>'nome' = 'Luz' limit 1;
  if l is null or not (l->>'variavel')::boolean then raise exception 'T16 falhou: feed sem variavel %', l; end if;
  raise notice 'feed com variavel: OK';
end $$;
reset role;

\echo '--- T17: Wallet + notificacoes do banco sem duplicados ---'
reset role;
insert into auth.users values ('44444444-4444-4444-4444-444444444444') on conflict do nothing;
do $$ begin
  if public.ler_valor('€12.50') <> 12.5 or public.ler_valor('1,250.00') <> 1250 or public.ler_valor('1.250,00') <> 1250
     or public.ler_valor('12,5') <> 12.5 or public.ler_valor('12.500') <> 12500 or public.ler_valor('0.500') <> 0.5
     or public.ler_valor('abc') is not null then raise exception 'T17 falhou: ler_valor'; end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select (garantir_config()).token_atalho as tk4 \gset
select criar_conta('CGD', 'corrente', 1000, true) as c4 \gset
select criar_conta('MOEY', 'poupanca', 500, false) as m4 \gset
select set_config('t.c4x', :'c4', false) \gset
select set_config('t.m4x', :'m4', false) \gset
insert into despesas_recorrentes (nome, valor, dia_vencimento, categoria, variavel, debito_direto, inicio)
  values ('Água', 40, extract(day from hoje_lisboa())::int, 'Casa', true, true, date_trunc('month', hoje_lisboa())::date);
insert into despesas_recorrentes (nome, valor, dia_vencimento, conta_id, para_conta_id, inicio)
  values ('Pagamento cartão', 127, extract(day from hoje_lisboa())::int, :m4, :c4, date_trunc('month', hoje_lisboa())::date);
select gerar_recorrentes() as g4;
reset role; set role anon; reset request.jwt.claim.sub;
select set_config('t.tk4', :'tk4', false) \gset
do $$ declare tk text := current_setting('t.tk4'); r text; a bigint; b bigint; begin
  -- 1) Wallet primeiro, banco depois → uma só compra
  a := registar_apple_pay(tk, '€23.40', 'Pingo Doce', 'Moey! Visa');
  r := registar_notificacao(tk, 'compra', '23.40', 'PINGO DOCE AVEIRO', 'MOEY');
  if r <> 'duplicado' then raise exception 'T17 falhou: banco depois da Wallet devolveu %', r; end if;
  -- 2) Banco primeiro, Wallet depois → uma só, com os dados da Wallet
  r := registar_notificacao(tk, 'compra', '8.90', 'COMPRA CONT 4512', 'CGD');
  b := registar_apple_pay(tk, '€8.90', 'Continente', 'Caixa Visa');
  -- 3) a mesma notificação repetida
  r := registar_notificacao(tk, 'compra', '8.90', 'COMPRA CONT 4512', 'CGD');
  -- 4) duas compras iguais pela Wallet são duas compras
  perform registar_apple_pay(tk, '€1.20', 'Café', 'Caixa Visa');
  perform registar_apple_pay(tk, '€1.20', 'Café', 'Caixa Visa');
  -- 5) débito direto confirma a fixa variável com o valor real
  r := registar_notificacao(tk, 'debito', '43,17', 'SMAS AVEIRO', 'CGD');
  if r <> 'fixa confirmada' then raise exception 'T17 falhou: debito devolveu %', r; end if;
  -- 6) débito do pagamento do cartão (transferência fixa) não cria gasto
  r := registar_notificacao(tk, 'debito', '127.00', 'Caetano GO', 'MOEY');
  if r <> 'transferencia fixa' then raise exception 'T17 falhou: pagamento do cartao devolveu %', r; end if;
  -- 7) débito sem fixa → por rever; recebimento → ganho; promoção → ignorada
  r := registar_notificacao(tk, 'debito', '15', 'Ginásio X', 'CGD');
  if r <> 'debito por rever' then raise exception 'T17 falhou: debito solto devolveu %', r; end if;
  r := registar_notificacao(tk, 'recebimento', '1.850,00', 'Caetano Baviera', 'CGD');
  if r <> 'ganho' then raise exception 'T17 falhou: recebimento devolveu %', r; end if;
  if registar_notificacao(tk, 'recebimento', '1850.00', 'Caetano Baviera', 'CGD') <> 'repetida' then raise exception 'T17 falhou: recebimento repetido'; end if;
  if registar_notificacao(tk, 'outro', '', 'Promoção') <> 'ignorado' then raise exception 'T17 falhou: promocao'; end if;
  begin perform registar_notificacao('falso', 'compra', '1'); raise exception 'T17 falhou: token falso';
  exception when sqlstate '28000' then null; end;
end $$;
reset role; set role authenticated;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
do $$ declare m bigint := current_setting('t.m4x')::bigint; c bigint := current_setting('t.c4x')::bigint; begin
  if (select count(*) from despesas where valor = 23.40) <> 1 then raise exception 'T17 falhou: Wallet+banco duplicou'; end if;
  if (select fonte from despesas where valor = 23.40) <> 'ambas' or (select conta_id from despesas where valor = 23.40) <> m then raise exception 'T17 falhou: compra Moey (fonte/conta)'; end if;
  if (select count(*) from despesas where valor = 8.90) <> 1 then raise exception 'T17 falhou: banco+Wallet duplicou ou repetida entrou'; end if;
  if (select comerciante from despesas where valor = 8.90) <> 'Continente' or (select conta_id from despesas where valor = 8.90) <> c then raise exception 'T17 falhou: dados da Wallet nao ganharam'; end if;
  if (select count(*) from despesas where valor = 1.20) <> 2 then raise exception 'T17 falhou: duas compras iguais pela Wallet'; end if;
  if (select count(*) from despesas where descricao = 'Água') <> 1 or (select valor from despesas where descricao = 'Água') <> 43.17
     or (select estimado from despesas where descricao = 'Água') then raise exception 'T17 falhou: agua nao confirmada'; end if;
  if (select valor from despesas_recorrentes where nome = 'Água') <> 43.17 then raise exception 'T17 falhou: estimativa da agua'; end if;
  if exists (select 1 from despesas where valor = 127) then raise exception 'T17 falhou: pagamento do cartao virou gasto'; end if;
  if (select count(*) from despesas where descricao = 'Ginásio X' and categoria is null and origem = 'apple_pay') <> 1 then raise exception 'T17 falhou: debito por rever'; end if;
  if (select count(*) from ganhos where valor = 1850 and conta_id = c and fonte = 'notificacao') <> 1 then raise exception 'T17 falhou: ganho'; end if;
  raise notice 'wallet + banco sem duplicados: OK';
end $$;
reset role;

\echo '--- T18: conta em comum, visto de pago e acertos ---'
reset role;
insert into auth.users values ('55555555-5555-5555-5555-555555555555'), ('66666666-6666-6666-6666-666666666666'), ('77777777-7777-7777-7777-777777777777') on conflict do nothing;
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
select criar_casal('Gonçalo', 'Bia', 60) as casal5 \gset
select gerar_convite() as cod5 \gset
select id as m1 from casal_membros where ordem = 1 \gset
select id as m2 from casal_membros where ordem = 2 \gset
select set_config('t.casal', :'casal5', false) \gset
select set_config('t.cod', :'cod5', false) \gset
select set_config('t.m1', :'m1', false) \gset
select set_config('t.m2', :'m2', false) \gset
do $$ declare c bigint := current_setting('t.casal')::bigint; m1 bigint := current_setting('t.m1')::bigint; m2 bigint := current_setting('t.m2')::bigint; begin
  begin perform criar_casal('X', 'Y', 50); raise exception 'T18 falhou: segundo casal';
  exception when raise_exception then if sqlerrm not like 'Já tens%' then raise; end if; end;
  insert into despesas (valor, descricao, casal_id, pago_por_membro, pct_m1) values (100, 'Supermercado comum', c, m1, 60);
  insert into despesas (valor, descricao) values (20, 'Privada');
  insert into despesas_recorrentes (nome, valor, dia_vencimento, categoria, casal_id, pago_por_membro, pct_m1, inicio)
    values ('Renda', 600, 1, 'Casa', c, m1, 60, date_trunc('month', hoje_lisboa())::date);
  perform gerar_recorrentes();
  if (select pago from despesas where descricao = 'Renda') then raise exception 'T18 falhou: fixa devia entrar por pagar'; end if;
  if (select pago_em from despesas where descricao = 'Supermercado comum') is null then raise exception 'T18 falhou: pago_em'; end if;
  if (select saldo from casal_saldos where membro_id = m1) <> 40 or (select saldo from casal_saldos where membro_id = m2) <> -40 then
    raise exception 'T18 falhou: saldo inicial (renda por pagar não conta)'; end if;
  update despesas set pago = true where descricao = 'Renda';
  if (select pago_em from despesas where descricao = 'Renda') <> hoje_lisboa() then raise exception 'T18 falhou: visto sem data'; end if;
  if (select saldo from casal_saldos where membro_id = m1) <> 280 then raise exception 'T18 falhou: saldo depois da renda'; end if;
  update despesas set pago = false where descricao = 'Renda';
  if (select pago_em from despesas where descricao = 'Renda') is not null then raise exception 'T18 falhou: tirar o visto'; end if;
  update despesas set pago = true where descricao = 'Renda';
  perform definir_divisao(55, 'Beatriz');
  if (select pct from casal_membros where id = m2) <> 45 or (select nome from casal_membros where id = m2) <> 'Beatriz' then raise exception 'T18 falhou: divisao'; end if;
  perform definir_divisao(60, 'Bia');
  raise notice 'casal antes da Bia entrar: OK';
end $$;

set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
do $$ begin
  if (select count(*) from despesas) <> 0 or (select count(*) from casal_membros) <> 0 then raise exception 'T18 falhou: Bia ve antes de entrar'; end if;
  begin perform aceitar_convite('ZZZZZZ'); raise exception 'T18 falhou: codigo falso aceite';
  exception when raise_exception then if sqlerrm not like 'Código inválido%' then raise; end if; end;
  perform aceitar_convite(lower(current_setting('t.cod')));
end $$;
do $$ declare c bigint := current_setting('t.casal')::bigint; m1 bigint := current_setting('t.m1')::bigint; m2 bigint := current_setting('t.m2')::bigint; begin
  if (select count(*) from despesas) <> 2 then raise exception 'T18 falhou: Bia devia ver as 2 comuns (e não a privada): %', (select count(*) from despesas); end if;
  if exists (select 1 from despesas where descricao = 'Privada') then raise exception 'T18 falhou: Bia ve a privada'; end if;
  insert into despesas (valor, descricao, casal_id, pago_por_membro, pct_m1) values (50, 'Jantar pago pela Bia', c, m2, 60);
  update despesas set categoria = 'Casa' where descricao = 'Supermercado comum';      -- edita uma do Gonçalo
  if (select saldo from casal_saldos where membro_id = m1) <> 250 then raise exception 'T18 falhou: saldo com despesa da Bia (%)', (select saldo from casal_saldos where membro_id = m1); end if;
  insert into acertos (casal_id, de_membro, para_membro, valor) values (c, m2, m1, 250);
  if (select saldo from casal_saldos where membro_id = m1) <> 0 or (select saldo from casal_saldos where membro_id = m2) <> 0 then raise exception 'T18 falhou: acerto'; end if;
  begin update despesas set casal_id = null where descricao = 'Supermercado comum';
    if found then raise exception 'T18 falhou: Bia tornou privada uma despesa do Gonçalo'; end if;
  exception when insufficient_privilege then null; end;
  raise notice 'Bia dentro do casal: OK';
end $$;

set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
insert into despesas_recorrentes (nome, valor, dia_vencimento, casal_id, pago_por_membro, pct_m1, inicio)
  values ('Internet', 40, 28, :casal5, :m1, 60, date_trunc('month', hoje_lisboa())::date);
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
do $$ begin
  if gerar_recorrentes() <> 1 then raise exception 'T18 falhou: Bia nao gerou a fixa comum'; end if;
  if not exists (select 1 from proximos_pagamentos where nome = 'Internet') then raise exception 'T18 falhou: proximos da Bia'; end if;
end $$;
set request.jwt.claim.sub = '77777777-7777-7777-7777-777777777777';
do $$ begin
  begin perform aceitar_convite(current_setting('t.cod')); raise exception 'T18 falhou: codigo usado 2x';
  exception when raise_exception then if sqlerrm not like 'Código inválido%' then raise; end if; end;
  if (select count(*) from casal_saldos) <> 0 or (select count(*) from acertos) <> 0 then raise exception 'T18 falhou: estranho ve o casal'; end if;
  raise notice 'conta em comum isolada: OK';
end $$;
reset role;

\echo '--- T19: categorias proprias ---'
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$ declare n int; c bigint; begin
  select count(*) into n from garantir_categorias();
  if n <> 9 then raise exception 'T19 falhou: categorias iniciais %', n; end if;
  select count(*) into n from garantir_categorias();
  if n <> 9 then raise exception 'T19 falhou: duplicou as iniciais'; end if;
  insert into despesas (valor, descricao, categoria) values (30, 'Lâmpadas', 'Casa');
  insert into despesas_recorrentes (nome, valor, dia_vencimento, categoria) values ('Condomínio', 25, 2, 'Casa');
  select id into c from categorias where nome = 'Casa';
  perform renomear_categoria(c, 'Casa Aveiro');
  if (select categoria from despesas where descricao = 'Lâmpadas') <> 'Casa Aveiro' or (select categoria from despesas_recorrentes where nome = 'Condomínio') <> 'Casa Aveiro'
    then raise exception 'T19 falhou: renomear nao acompanhou'; end if;
  insert into categorias (nome, ordem) values ('Casa Esmoriz', 10);
  begin insert into categorias (nome) values (' casa esmoriz '); raise exception 'T19 falhou: nome repetido aceite';
  exception when unique_violation then null; end;
  begin perform renomear_categoria(c, 'casa esmoriz'); raise exception 'T19 falhou: renomear para nome existente';
  exception when raise_exception then if sqlerrm not like 'Já existe%' then raise; end if; end;
  delete from categorias where nome = 'Casa Esmoriz';
end $$;
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
do $$ begin
  if exists (select 1 from categorias where nome = 'Casa Aveiro') then raise exception 'T19 falhou: Bia ve categorias do Gonçalo'; end if;
  raise notice 'categorias: OK';
end $$;
reset role;

\echo '--- T20: imoveis, inquilinos e recebimentos ---'
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$ declare im bigint; iq bigint; d bigint; begin
  insert into imoveis (nome, categoria) values ('T1 Esmoriz', 'T1 Esmoriz') returning id into im;
  insert into inquilinos (imovel_id, nome, renda, dia_pagamento) values (im, 'Ana', 650, 8) returning id into iq;
  insert into despesas (valor, descricao, categoria) values (20, 'Água Esmoriz', 'T1 Esmoriz') returning id into d;
  insert into recebimentos (imovel_id, inquilino_id, valor, tipo, mes_ref) values (im, iq, 650, 'renda', date_trunc('month', hoje_lisboa())::date);
  insert into recebimentos (imovel_id, inquilino_id, valor, tipo, despesa_id) values (im, iq, 20, 'despesa', d);
  begin insert into recebimentos (imovel_id, valor, tipo) values (im, 10, 'renda'); raise exception 'T20 falhou: renda sem mes';
  exception when check_violation then null; end;
  if (select sum(valor) from recebimentos) - (select sum(valor) from despesas where categoria = 'T1 Esmoriz') <> 650 then raise exception 'T20 falhou: balanco'; end if;
end $$;
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
do $$ begin
  if exists (select 1 from imoveis) or exists (select 1 from inquilinos) or exists (select 1 from recebimentos) then raise exception 'T20 falhou: Bia ve o imovel'; end if;
  raise notice 'inquilinos: OK';
end $$;
reset role;

\echo '--- T20b: renda de cada mês (isento / meia renda) ---'
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$ declare iq bigint; begin
  select id into iq from inquilinos where nome = 'Ana';
  insert into rendas_mes (inquilino_id, mes, valor, nota) values (iq, '2026-12-01', 0, 'Isento'), (iq, '2027-01-01', 325, 'Meia renda');
  begin insert into rendas_mes (inquilino_id, mes, valor) values (iq, '2026-12-01', 10); raise exception 'T20b falhou: dois valores no mesmo mes';
  exception when unique_violation then null; end;
  begin insert into rendas_mes (inquilino_id, mes, valor) values (iq, '2027-02-15', 10); raise exception 'T20b falhou: mes sem ser dia 1';
  exception when check_violation then null; end;
  begin insert into rendas_mes (inquilino_id, mes, valor) values (iq, '2027-03-01', -1); raise exception 'T20b falhou: renda negativa';
  exception when check_violation then null; end;
  if (select sum(valor) from rendas_mes) <> 325 then raise exception 'T20b falhou: soma'; end if;
end $$;
select id as iq_ana from inquilinos where nome = 'Ana' \gset
select set_config('t.iq_ana', :'iq_ana', false);
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
do $$ begin
  if exists (select 1 from rendas_mes) then raise exception 'T20b falhou: Bia ve as rendas do Gonçalo'; end if;
end $$;
do $$ begin
  begin
    execute 'insert into rendas_mes (inquilino_id, mes, valor) values (' || current_setting('t.iq_ana') || ', ''2027-04-01'', 1)';
    raise exception 'T20b falhou: Bia escreveu renda num inquilino que nao e dela';
  exception when insufficient_privilege then null; end;
  raise notice 'rendas por mes: OK';
end $$;
reset role;

\echo '--- T21: tarefas, datas em portugues, captura pelo Atalho e registos ---'
do $$ declare h date := '2026-11-20'; begin  -- sexta-feira
  if ler_data_pt('Ligar ao seguro amanhã', h) <> '2026-11-21' then raise exception 'T21 falhou: amanhã'; end if;
  if ler_data_pt('pagar IUC depois de amanha', h) <> '2026-11-22' then raise exception 'T21 falhou: depois de amanhã'; end if;
  if ler_data_pt('Hoje: farmácia', h) <> h then raise exception 'T21 falhou: hoje'; end if;
  if ler_data_pt('Revisão da mota na terça', h) <> '2026-11-24' then raise exception 'T21 falhou: terça'; end if;
  if ler_data_pt('reunião sexta', h) <> '2026-11-27' then raise exception 'T21 falhou: sexta = próxima'; end if;
  if ler_data_pt('IRS dia 12', h) <> '2026-12-12' then raise exception 'T21 falhou: dia 12 já passou → mês seguinte (%)', ler_data_pt('IRS dia 12', h); end if;
  if ler_data_pt('jantar dia 28', h) <> '2026-11-28' then raise exception 'T21 falhou: dia 28'; end if;
  if ler_data_pt('seguro dia 3 de março', h) <> '2027-03-03' then raise exception 'T21 falhou: dia 3 de março'; end if;
  if ler_data_pt('aniversário 15/1', h) <> '2027-01-15' then raise exception 'T21 falhou: 15/1'; end if;
  if ler_data_pt('consulta em 10 dias', h) <> '2026-11-30' then raise exception 'T21 falhou: em 10 dias'; end if;
  if ler_data_pt('ver próxima semana', h) <> '2026-11-23' then raise exception 'T21 falhou: próxima semana'; end if;
  if ler_data_pt('comprar lâmpadas', h) is not null then raise exception 'T21 falhou: sem data'; end if;
  if ler_data_pt('vender 3/45', h) is not null then raise exception 'T21 falhou: 3/45 não é data'; end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$ declare t tarefas; n int; begin
  perform garantir_config();
  t := nova_tarefa('  Comprar lâmpadas  ');
  if t.texto <> 'Comprar lâmpadas' or t.data is not null or t.origem <> 'app' then raise exception 'T21 falhou: nova_tarefa %', t; end if;
  t := nova_tarefa('Ligar ao seguro amanhã');
  if t.data <> hoje_lisboa() + 1 then raise exception 'T21 falhou: nova_tarefa com data'; end if;
  begin perform nova_tarefa('   '); raise exception 'T21 falhou: tarefa vazia aceite';
  exception when invalid_parameter_value then null; end;
  update tarefas set feita = true where id = t.id;
  if (select feita_em from tarefas where id = t.id) is null then raise exception 'T21 falhou: feita_em'; end if;
  select count(*) into n from registos where departamento = 'operacoes';
  if n <> 3 then raise exception 'T21 falhou: registos = %', n; end if;
  if not exists (select 1 from registos where texto = 'Feita: Ligar ao seguro amanhã' and origem = 'app') then raise exception 'T21 falhou: registo de feita'; end if;
  update tarefas set feita = false where id = t.id;
  if (select feita_em from tarefas where id = t.id) is not null then raise exception 'T21 falhou: feita_em ficou'; end if;
  begin update config set google_ics = 'https://evil.example.com/x.ics'; raise exception 'T21 falhou: url google estranho aceite';
  exception when check_violation then null; end;
  update config set google_ics = 'https://calendar.google.com/calendar/ical/abc%40gmail.com/private-123/basic.ics';
end $$;
reset role;
select token_atalho as tk55 from config where owner = '55555555-5555-5555-5555-555555555555' \gset
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  begin perform capturar('errado', 'x'); raise exception 'T21 falhou: token errado';
  exception when invalid_authorization_specification then null; end;
end $$;
select capturar(:'tk55', 'Pagar IUC sexta') as resposta \gset
select :'resposta' like 'Guardado para %' as atalho_ok \gset
\if :atalho_ok
\else
  \echo 'T21 falhou: resposta do atalho'
  select 1/0;
\endif
select capturar(:'tk55', 'Ideia para o stand') = 'Guardado na caixa de entrada' as atalho_cx \gset
\if :atalho_cx
\else
  \echo 'T21 falhou: caixa de entrada pelo atalho'
  select 1/0;
\endif
do $$ begin
  begin perform 1 from tarefas; raise exception 'T21 falhou: anon le tarefas';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$ begin
  if (select count(*) from tarefas where origem = 'atalho') <> 2 then raise exception 'T21 falhou: tarefas do atalho'; end if;
  if not exists (select 1 from registos where texto = 'Capturada pelo Atalho: Ideia para o stand') then raise exception 'T21 falhou: registo do atalho'; end if;
end $$;
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
do $$ begin
  if exists (select 1 from tarefas) or exists (select 1 from registos) then raise exception 'T21 falhou: Bia ve tarefas do Gonçalo'; end if;
  begin insert into registos (owner, departamento, texto) values ('55555555-5555-5555-5555-555555555555', 'saude', 'x'); raise exception 'T21 falhou: escreveu no log de outro';
  exception when insufficient_privilege then null; end;
  raise notice 'tarefas e registos: OK';
end $$;
reset role;

\echo '--- T22: tarefas de trabalho, notas, compras partilhadas e meta de poupanca ---'
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$ declare t tarefas; s record; begin
  s := separar_area('trabalho: ligar ao cliente amanhã');
  if s.area <> 'trabalho' or s.texto <> 'Ligar ao cliente amanhã' then raise exception 'T22 falhou: separar_area %', s; end if;
  s := separar_area('Work rever margens');
  if s.area <> 'trabalho' or s.texto <> 'Rever margens' then raise exception 'T22 falhou: work %', s; end if;
  s := separar_area('trabalhos de casa');
  if s.area <> 'pessoal' then raise exception 'T22 falhou: «trabalhos» não é prefixo'; end if;
  t := nova_tarefa('Trabalho: enviar proposta sexta');
  if t.area <> 'trabalho' or t.texto <> 'Enviar proposta sexta' or t.data is null then raise exception 'T22 falhou: nova_tarefa trabalho %', t; end if;
  insert into tarefas (texto, data, area, prioridade, hora) values ('Reunião de stock', hoje_lisboa(), 'trabalho', 'alta', '09:30') returning * into t;
  begin insert into tarefas (texto, prioridade) values ('x', 'urgente'); raise exception 'T22 falhou: prioridade inválida';
  exception when check_violation then null; end;
  update tarefas set feita = true where id = t.id;
  if not exists (select 1 from registos where departamento = 'carreira' and texto = 'Feita: Reunião de stock') then raise exception 'T22 falhou: registo de trabalho vai para Carreira'; end if;
  insert into notas (titulo, corpo) values ('Dossier março', 'Vendas acima do orçamento');
  update notas set corpo = corpo || ' em novembro' where titulo = 'Dossier março';
  if (select atualizada_em < now() - interval '1 minute' from notas where titulo = 'Dossier março') then raise exception 'T22 falhou: atualizada_em'; end if;
  insert into compras (casal_id, nome, quantidade) values (current_setting('t.casal')::bigint, 'Leite', '2');
  insert into compras (nome) values ('Lâminas');   -- só minha
  if (select meta_poupanca from config) <> 500 then raise exception 'T22 falhou: meta por defeito'; end if;
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
do $$ begin
  if (select count(*) from compras) <> 1 then raise exception 'T22 falhou: a Bia vê % compras (devia ver só a partilhada)', (select count(*) from compras); end if;
  update compras set comprado = true where nome = 'Leite';
  if (select comprado_em from compras where nome = 'Leite') is null then raise exception 'T22 falhou: comprado_em'; end if;
  if exists (select 1 from notas) or exists (select 1 from tarefas where area = 'trabalho') then raise exception 'T22 falhou: a Bia vê notas ou trabalho do Gonçalo'; end if;
end $$;
set request.jwt.claim.sub = '77777777-7777-7777-7777-777777777777';
do $$ begin
  if exists (select 1 from compras) then raise exception 'T22 falhou: estranho vê compras do casal'; end if;
end $$;
reset role;
set role anon;
select capturar(:'tk55', 'trabalho: ligar ao stand de Viseu amanhã') as r22 \gset
select :'r22' = 'Trabalho: para amanhã' as r22ok \gset
\if :r22ok
\else
  \echo 'T22 falhou: atalho de trabalho'
  select 1/0;
\endif
reset role;
do $$ begin
  if not exists (select 1 from tarefas where texto = 'Ligar ao stand de Viseu amanhã' and area = 'trabalho' and origem = 'atalho') then raise exception 'T22 falhou: tarefa de trabalho pelo atalho'; end if;
  raise notice 'trabalho, notas e compras: OK';
end $$;

\echo '--- T23: réplica do Excel (arr_*) ---'
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$ declare c arr_config; begin
  c := arr_garantir_config();
  if c.renda_base <> 700 or c.dia_limite <> 1 or c.caucao_n <> 2 or cardinality(c.tipos_fixos) <> 5 or cardinality(c.categorias) <> 7 then raise exception 'T23 falhou: config inicial'; end if;
  c := arr_garantir_config();   -- segunda vez não duplica
  if (select count(*) from arr_config) <> 1 or (select count(*) from arr_fixos) <> 3 or (select count(*) from arr_meses) <> 3 or (select count(*) from arr_contratos) <> 1 or exists (select 1 from arr_meses m join arr_contratos k on k.id = m.contrato_id where k.owner <> m.owner) then raise exception 'T23 falhou: duplicou'; end if;
  if (select pct from arr_meses where mes = '2027-01-01') <> 0.5 or (select pct from arr_meses where mes = '2026-12-01') <> 0 then raise exception 'T23 falhou: periodo inicial'; end if;
  update arr_fixos set valor = 300 where tipo = 'Prestação crédito';
  insert into arr_fixos (desde, tipo, valor) values ('2027-01-01', 'Prestação crédito', 320);
  begin insert into arr_fixos (desde, tipo, valor) values ('2027-01-01', 'Prestação crédito', 1); raise exception 'T23 falhou: dois valores no mesmo mes';
  exception when unique_violation then null; end;
  begin insert into arr_fixos (desde, tipo, valor) values ('2027-01-15', 'IMI', 1); raise exception 'T23 falhou: desde sem ser dia 1';
  exception when check_violation then null; end;
  insert into arr_despesas (data, categoria, descricao, valor) values ('2027-01-10', 'Luz', 'Fatura dezembro', 42.30);
  if (select mes from arr_despesas) <> '2027-01-01' then raise exception 'T23 falhou: mes da despesa'; end if;
  begin insert into arr_despesas (data, categoria, valor) values ('2027-01-10', 'Luz', 0); raise exception 'T23 falhou: valor 0';
  exception when check_violation then null; end;
  insert into arr_meses (mes, valor_recebido, data_recebimento) values ('2027-03-01', 700, '2027-03-05');
  begin insert into arr_meses (mes) values ('2027-03-01'); raise exception 'T23 falhou: mes duplicado';
  exception when unique_violation then null; end;
end $$;
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
do $$ begin
  if exists (select 1 from arr_config) or exists (select 1 from arr_fixos) or exists (select 1 from arr_despesas) or exists (select 1 from arr_meses) then raise exception 'T23 falhou: Bia ve o Excel do Gonçalo'; end if;
  perform arr_garantir_config();
  if (select count(*) from arr_config) <> 1 then raise exception 'T23 falhou: config da Bia'; end if;
  raise notice 'replica do Excel: OK';
end $$;
reset role;
set role anon;
do $$ begin
  begin perform arr_garantir_config(); raise exception 'T23 falhou: anon chamou'; exception when insufficient_privilege then null; end;
  begin perform 1 from arr_config; raise exception 'T23 falhou: anon leu'; exception when insufficient_privilege then null; end;
end $$;
reset role;

\echo '--- T24: hábitos (hab_*) ---'
insert into hab_config (owner, lista, widget) values ('11111111-1111-1111-1111-111111111111', '{Creatina,Magnésio}', true);
do $$ begin
  begin insert into hab_config (owner, widget) values ('22222222-2222-2222-2222-222222222222', true); raise exception 'T24 falhou: dois widgets';
  exception when unique_violation then null; end;
end $$;
-- o widget envia dois dias e um que ainda não chegou; aspas no nome não estragam nada
select hab_sincronizar(jsonb_build_object('lista', jsonb_build_array('Creatina', 'Magnésio', 'Óleo d''alho'), 'dias', jsonb_build_array(
  jsonb_build_object('d', hoje_lisboa(), 'e', extract(epoch from now()) * 1000 - 60000, 'c', true, 't', true, 's', jsonb_build_array('Creatina', 'Magnésio', 'Óleo d''alho'), 'l', jsonb_build_array('Creatina', 'Magnésio', 'Óleo d''alho')),
  jsonb_build_object('d', hoje_lisboa() + 5, 'e', 0, 'c', true)))) as r24 \gset
do $$ declare d hab_dias; begin
  select * into d from hab_dias;   -- só um: o dia futuro não entra
  if d.dia <> hoje_lisboa() or not d.comeu or not d.treinou or not d.todos or d.origem <> 'widget' or d.owner <> '11111111-1111-1111-1111-111111111111' then raise exception 'T24 falhou: envio do widget'; end if;
  if (select lista from hab_config where widget) <> '{Creatina,Magnésio,"Óleo d''alho"}' then raise exception 'T24 falhou: lista atual'; end if;
end $$;
select (:'r24'::jsonb->'dias'->0->>1) = '7' and jsonb_array_length(:'r24'::jsonb->'dias') = 1 as r24ok \gset
\if :r24ok
\else
  \echo 'T24 falhou: resposta ao widget'
  select 1/0;
\endif
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ declare d hab_dias; begin
  d := hab_guardar(hoje_lisboa(), true, false, '{Creatina}', '{Creatina,Magnésio}');   -- a app corrige
  if d.treinou or d.todos or d.origem <> 'app' then raise exception 'T24 falhou: correção na app'; end if;
  begin perform hab_guardar(hoje_lisboa() + 1, true, false, '{}', '{}'); raise exception 'T24 falhou: dia futuro';
  exception when invalid_parameter_value then null; end;
  begin perform hab_sincronizar('{}'); raise exception 'T24 falhou: authenticated chamou a função do widget';
  exception when insufficient_privilege then null; end;
  begin update hab_config set widget = false; raise exception 'T24 falhou: a app mudou a ligação do widget';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  if exists (select 1 from hab_dias) or exists (select 1 from hab_config) then raise exception 'T24 falhou: outra conta vê os hábitos'; end if;
end $$;
reset role;
do $$ declare r jsonb; begin
  -- marca antiga do widget não apaga a correção mais recente da app; uma mais nova ganha
  update hab_dias set atualizado_em = now() - interval '1 minute';
  r := hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa(), 'e', extract(epoch from now()) * 1000 - 3600000, 'c', false, 't', true))));
  if (select treinou from hab_dias) or (r->'dias'->0->>1)::int <> 1 then raise exception 'T24 falhou: marca antiga ganhou'; end if;
  r := hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa(), 'e', extract(epoch from now()) * 1000, 'c', false, 't', true))));
  if not (select treinou from hab_dias) or (select comeu from hab_dias) then raise exception 'T24 falhou: marca nova não ganhou'; end if;
  r := hab_sincronizar('{}');   -- só receber
  if jsonb_array_length(r->'dias') <> 1 or (select cardinality(lista) from hab_config where widget) <> 3 then raise exception 'T24 falhou: receber'; end if;
  raise notice 'habitos: OK';
end $$;
set role anon;
do $$ begin
  begin perform 1 from hab_dias; raise exception 'T24 falhou: anon leu'; exception when insufficient_privilege then null; end;
  begin perform hab_sincronizar('{}'); raise exception 'T24 falhou: anon chamou'; exception when insufficient_privilege then null; end;
  begin perform hab_guardar(hoje_lisboa(), true, true, '{}', '{}'); raise exception 'T24 falhou: anon guardou'; exception when insufficient_privilege then null; end;
end $$;
reset role;

\echo '--- T25: refeições separadas ---'
delete from hab_dias;
do $$ declare r jsonb; d hab_dias; t0 double precision := extract(epoch from now()) * 1000; begin
  -- bem, por registar, mal
  r := hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa(), 'e', t0 - 60000, 'al', true, 'la', null, 'ja', false, 't', true, 's', '[]'::jsonb, 'l', jsonb_build_array('Creatina')))));
  select * into d from hab_dias;
  if d.almoco is distinct from true or d.lanche is not null or d.jantar is distinct from false or d.comeu or not d.treinou then raise exception 'T25 falhou: três estados'; end if;
  if r->'dias'->0->>1 <> '2' or r->'dias'->0->>3 <> '33' then raise exception 'T25 falhou: resposta %', r; end if;
  -- só uma refeição má também conta como dia registado
  r := hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa() - 1, 'e', t0, 'al', null, 'la', null, 'ja', false))));
  if jsonb_array_length(r->'dias') <> 2 then raise exception 'T25 falhou: dia só com uma refeição má'; end if;
  -- o widget anterior não apaga as refeições
  r := hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa(), 'e', t0, 'c', false, 't', false, 's', jsonb_build_array('Creatina'), 'l', jsonb_build_array('Creatina')))));
  select * into d from hab_dias where dia = hoje_lisboa();
  if d.almoco is distinct from true or d.jantar is distinct from false or d.treinou or not d.todos then raise exception 'T25 falhou: widget anterior'; end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ declare d hab_dias; begin
  delete from hab_dias;
  d := hab_guardar(p_dia => hoje_lisboa(), p_almoco => true, p_lanche => true, p_jantar => true, p_treinou => false, p_tomados => '{}', p_lista => '{}');
  if d.comeu or d.jantar is distinct from true or d.pequeno_almoco is not null then raise exception 'T25 falhou: três boas, pequeno-almoço por registar'; end if;
  d := hab_guardar(p_dia => hoje_lisboa(), p_almoco => true, p_lanche => null, p_jantar => true, p_treinou => false, p_tomados => '{}', p_lista => '{}');
  if d.comeu or d.lanche is not null then raise exception 'T25 falhou: voltar a por registar'; end if;
  d := hab_guardar(p_dia => hoje_lisboa(), p_comeu => false, p_treinou => true, p_tomados => '{}', p_lista => '{}');   -- app anterior
  if d.almoco is distinct from true or not d.treinou then raise exception 'T25 falhou: app anterior apagou refeições'; end if;
  begin perform hab_guardar(hoje_lisboa() + 1, true, true, true, false, '{}', '{}'); raise exception 'T25 falhou: dia futuro';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;
set role anon;
do $$ begin
  begin perform hab_guardar(hoje_lisboa(), true, true, true, true, '{}'::text[], '{}'::text[]); raise exception 'T25 falhou: anon guardou'; exception when insufficient_privilege then null; end;
end $$;
reset role;
-- dias antigos com a marca única: as três refeições boas (repetir a migração não estraga nada)
delete from hab_dias;
insert into hab_dias (owner, dia, comeu) values ('11111111-1111-1111-1111-111111111111', hoje_lisboa(), true);
\i supabase/migrations/20261229_v7_3_refeicoes.sql
do $$ begin
  if not exists (select 1 from hab_dias where almoco and lanche and jantar) then raise exception 'T25 falhou: marca única'; end if;
  raise notice 'refeicoes: OK';
end $$;

\echo '--- T26: pequeno-almoço ---'
\i supabase/migrations/20261229_v7_4_pequeno_almoco.sql
delete from hab_dias;
do $$ declare r jsonb; d hab_dias; t0 double precision := extract(epoch from now()) * 1000; begin
  r := hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa(), 'e', t0 - 60000, 'pa', false, 'al', true, 'la', null, 'ja', false, 't', true))));
  select * into d from hab_dias;
  if d.pequeno_almoco is distinct from false or d.almoco is distinct from true or d.lanche is not null or d.comeu then raise exception 'T26 falhou: guardar'; end if;
  if r->'dias'->0->>1 <> '2' or r->'dias'->0->>3 <> '161' then raise exception 'T26 falhou: resposta %', r; end if;   -- 1 + 32 + 128
  -- o widget da v7.3 (sem "pa") não apaga o pequeno-almoço; o da v7.2 (só "c") também não
  perform hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa(), 'e', t0 - 30000, 'al', true, 'la', true, 'ja', true))));
  select * into d from hab_dias;
  if d.pequeno_almoco is distinct from false or d.jantar is distinct from true or d.comeu then raise exception 'T26 falhou: widget da v7.3'; end if;
  perform hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa(), 'e', t0 - 20000, 'c', false, 't', true))));
  select * into d from hab_dias;
  if d.pequeno_almoco is distinct from false or not d.treinou then raise exception 'T26 falhou: widget da v7.2'; end if;
  -- limpar é diferente de não enviar
  r := hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa(), 'e', t0 - 10000, 'pa', null, 'al', null, 'la', null, 'ja', null))));
  select * into d from hab_dias;
  if d.pequeno_almoco is not null or d.almoco is not null or jsonb_array_length(r->'dias') <> 0 then raise exception 'T26 falhou: limpar'; end if;
  -- um envio antigo não passa por cima de um mais recente
  perform hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa(), 'e', t0 - 90000, 'pa', true, 'al', true, 'la', true, 'ja', true))));
  if exists (select 1 from hab_dias where pequeno_almoco) then raise exception 'T26 falhou: envio antigo'; end if;
  -- só o pequeno-almoço também conta como dia registado
  r := hab_sincronizar(jsonb_build_object('dias', jsonb_build_array(jsonb_build_object('d', hoje_lisboa() - 1, 'e', t0, 'pa', true, 'al', null, 'la', null, 'ja', null))));
  if r->'dias'->0->>3 <> '64' then raise exception 'T26 falhou: só o pequeno-almoço: %', r; end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ declare d hab_dias; begin
  delete from hab_dias;
  d := hab_guardar(p_dia => hoje_lisboa(), p_pequeno_almoco => true, p_almoco => true, p_lanche => true, p_jantar => true, p_treinou => false, p_tomados => '{}', p_lista => '{}');
  if not d.comeu then raise exception 'T26 falhou: resumo com as quatro boas'; end if;
  d := hab_guardar(p_dia => hoje_lisboa(), p_almoco => true, p_lanche => false, p_jantar => true, p_treinou => true, p_tomados => '{}', p_lista => '{}');   -- app da v7.3
  if d.pequeno_almoco is distinct from true or d.lanche is distinct from false or d.comeu or not d.treinou then raise exception 'T26 falhou: app da v7.3'; end if;
  d := hab_guardar(p_dia => hoje_lisboa(), p_pequeno_almoco => null, p_almoco => true, p_lanche => true, p_jantar => true, p_treinou => false, p_tomados => '{}', p_lista => '{}');
  if d.pequeno_almoco is not null or d.comeu then raise exception 'T26 falhou: voltar a por registar'; end if;
  begin perform hab_guardar(hoje_lisboa() + 1, true, true, true, true, false, '{}', '{}'); raise exception 'T26 falhou: dia futuro'; exception when invalid_parameter_value then null; end;
end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ declare d hab_dias; begin
  d := hab_guardar(p_dia => hoje_lisboa(), p_almoco => true, p_lanche => true, p_jantar => true, p_treinou => false, p_tomados => '{}', p_lista => '{}');
  if d.owner <> '22222222-2222-2222-2222-222222222222' or (select count(*) from hab_dias) <> 1 then raise exception 'T26 falhou: cada um só vê os seus dias'; end if;
end $$;
reset role;
set role anon;
do $$ begin
  begin perform hab_guardar(hoje_lisboa(), true, true, true, true, true, '{}'::text[], '{}'::text[]); raise exception 'T26 falhou: anon guardou'; exception when insufficient_privilege then null; end;
  begin perform hab_sincronizar('{}'); raise exception 'T26 falhou: anon sincronizou'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin raise notice 'pequeno-almoco: OK'; end $$;

\echo 'TODOS OS TESTES PASSARAM'
