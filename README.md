# GPP

Web app para iPhone (e Mac): **réplica do Excel «Arrendamento T1 Esmoriz»**, com as mesmas três folhas e as mesmas fórmulas. O GPP Dashboard antigo (despesas, em comum, agenda, tarefas, notas, compras) saiu do ecrã a 9 dez 2026 e vai ser reconstruído aos poucos.

- **Frontend:** HTML + JavaScript sem frameworks, instalável no ecrã principal do iPhone.
- **Backend:** Supabase (projeto *GPP Dashboard*). Os dados estão protegidos por RLS: cada linha só é visível ao dono.
- **Alojamento:** GitHub Pages (ramo `main`, pasta `/docs`) em https://goncalopedrosapinto.github.io/gpp-dashboard/

## Estrutura

| Pasta / ficheiro | O que é |
|---|---|
| `src/index.src.html` | Página e estilos |
| `src/app.js` | Lógica da app |
| `build.py` | Gera `docs/`: junta o JS, escapa caracteres, cria ícones e manifesto |
| `docs/` | O que o GitHub Pages publica (não editar à mão) |
| `supabase/migrations/` | Esquema da base de dados, aplicado por ordem (as do dashboard antigo ficam como histórico) |
| `tests/sql/` | Testes da base de dados (Postgres local) |
| `tests/e2e/` | Teste de ponta a ponta das três folhas num iPhone simulado (Playwright) |

## Alterar a app

```bash
# editar src/app.js ou src/index.src.html
python3 build.py          # precisa de Pillow
git commit -am "..." && git push   # o GitHub Pages publica sozinho (1-2 min)
```

## Início (v5.1)

A app abre no **Início**: um botão grande, quadrado de cantos redondos, por módulo, com um resumo (no T1: o resultado e «A ganhar»/«A perder»). Para acrescentar um módulo, junta-o à lista `MODULOS` em `src/app.js`. Dentro de um módulo, «‹ Início» volta atrás.

## Vários inquilinos (v5.5)

Cada inquilino tem um contrato (`arr_contratos`: nome, renda, dia limite, início, fim, caução). Os meses (`arr_meses`) são de um contrato. «Novo inquilino» na Config cria um contrato novo e põe o fim do anterior na véspera; os registos antigos ficam. A Mensal tem um seletor de inquilino e, no fim, o «Resumo por inquilino». Custos fixos, despesas e categorias são do imóvel; os custos de um mês contam no contrato que tem a renda desse mês.

## As três folhas (v5)

**Config** (`arr_config`, `arr_fixos`)
- Imóvel, inquilina, renda mensal base, dia limite de pagamento, início e fim do contrato, caução (nº de rendas, devida = renda × nº, recebida, data). Guarda sozinho ao sair do campo.
- Custos fixos — valor em vigor hoje, por tipo (5 tipos com nome editável).
- Histórico de custos fixos: cada linha vale a partir de um mês («Em vigor desde») até haver uma mais recente do mesmo custo. Anual ÷ 12. Um custo só pode ter uma linha por mês.
- Categorias de despesas variáveis (7, com nome editável; mudar o nome muda as despesas).

**Despesas** (`arr_despesas`): Mês (`mes_ref`, o mês a que a despesa diz respeito) · Categoria · Descrição · Valor · Ela paga? (`cobrar`) · Notas. Por defeito, nas 4 primeiras categorias (faturas) o mês é o mês passado e ela paga; nas outras, o mês atual e não paga.

**Regra (v5.4):** a renda de cada mês é paga até ao dia 1 desse mês. As despesas que ela paga de um mês entram no «Total a receber» do mês seguinte: Total a receber = renda devida + despesas do mês anterior; Pagamento compara o valor recebido com isso. A última renda é a do mês anterior ao fim do contrato quando o dia do fim é anterior ao dia do início (14 dez → 13 dez: última renda nov); o mês do fim só recebe as despesas que faltam.

**Mensal** (`arr_meses` guarda só o que se escreve: % renda, valor recebido, data, notas)
- Meses do mês de início ao mês do fim do contrato (sem início: dez 2026; sem fim: 12 meses).
- Vista em resumo (v5.2): Mês · Pagamento · Resultado · Acumulado; tocar num mês expande todas as colunas e tem «Editar». «Ver tabela completa» mostra as 25 colunas do Excel. Os totais ficam no fim.
- Renda devida = renda base × % renda.
- Pagamento: sem valor recebido → *Isento* (devida = 0), *Em atraso* (hoje depois do dia limite) ou *Por vencer*; com valor → *Certo* (|recebido − devida| < 0,005) ou *Errado*. Diferença = recebido − devida.
- Custos fixos de cada tipo = valor em vigor nesse mês, só em meses até ao atual. Despesas = soma por categoria nesse mês.
- Resultado do mês = recebido − total custos; acumulado.
- Topo: total recebido, total custos, resultado acumulado, margem (resultado ÷ recebido), «Estou a ganhar?» (SIM / NÃO — a perder / Sem dados) e meses em prejuízo.
- Na primeira entrada a app cria a Config do Excel: 700 €, dia 8, 2 rendas, prestação/condomínio/seguro por preencher e período inicial (dez 0%, jan e fev 50%) marcado para confirmar.

## Como inquilino (v6.0)

Segundo módulo do Início: o inverso do T1, para a casa onde **eu** sou o inquilino. Tabelas `inq_config`, `inq_despesas`, `inq_meses` (migração `20261209_v6_0_como_inquilino.sql`), com RLS por dono. Não toca nas tabelas `arr_*`.

- **Config:** casa, senhorio, IBAN, renda, dia limite (por defeito 1), início e fim do contrato, caução (nº de rendas, paga, data), categorias de faturas. Começa vazia; o Mensal mostra «Por preencher» até haver renda e datas.
- **Despesas (faturas):** mês a que diz respeito · categoria · valor · «Via senhorio» (ele paga, eu pago-lhe no mês seguinte com a renda) ou «Pago direto» (com data; só conta no custo da casa).
- **Mensal:** resumo Mês · Estado · Total a pagar · Em dívida; um mês aberto de cada vez, com «Registar pagamento» e «Paguei o total». Total a pagar = renda × % + faturas via senhorio do mês anterior. Estado: Pago, Pago a menos, Pago a mais, Em atraso, Por pagar, Isento. Em dívida = devido até hoje − pago. Totais no fim: devido, pago, em dívida, meses em atraso, rendas, faturas, custo total e médio da casa, caução em falta.

## Segurança no iPhone

- **PIN de 4 dígitos:** pedido depois do primeiro login, ao abrir a app e ao voltar a ela depois de 1 minuto fora (o conteúdo fica escondido no seletor de apps). Fica só no dispositivo, como hash PBKDF2-SHA256 com sal; nunca vai para o servidor.
- 5 tentativas erradas terminam a sessão. «Esqueci-me do PIN» faz o mesmo.

## Regras de interface

- Folhas como no Excel: cabeçalho azul-escuro, células que se escrevem a amarelo, estado do pagamento com as cores da formatação condicional, coluna do mês fixa ao deslizar para o lado.
- Edição em `<dialog>` nativo; apagar pede sempre confirmação; erros junto ao Guardar com o campo marcado.
- Números à portuguesa (`1234,56`, `1.234,56`, `12.500`); zero aparece como «-», como no Excel.
- Alvos de toque ≥ 44×44 px, contraste AA e axe-core sem violações (verificado no teste de ponta a ponta), modo escuro, menos movimento.

## Segurança

Este repositório é público. Nunca pôr aqui a chave `service_role` nem tokens: a chave publicável no `index.html` é pública por natureza e os dados estão protegidos por RLS no Supabase.

## Débitos diretos, Notas e Lista de compras (v6.1)

Três módulos simples no Início, cada um com um só ecrã (sem separadores). Na lista `MODULOS`, um módulo com `view` abre assim.
- **Débitos diretos** (`deb_diretos`): nome, valor, periodicidade (mensal, trimestral, semestral, anual), dia, conta bancária de onde sai, observações e ativo/pausado. Totais no fim: por mês (os não mensais contam pela parte de cada mês), por ano e por conta.
- **Notas e ideias** (`notas`, da v4.0): lista da mais recente para a mais antiga; tocar abre a nota.
- **Lista de compras** (`compras`, da v4.0): adicionar, marcar como comprado, limpar comprados.

## Hábitos (v7.5)

Módulo do Início com um registo por dia: pequeno-almoço, almoço, lanche e jantar, treinei e suplementos (migrações `20261228_v7_2_habitos.sql`, `20261229_v7_3_refeicoes.sql` e `20261229_v7_4_pequeno_almoco.sql`).
- **Refeições:** cada uma tem três estados, bem, mal ou por registar (`pequeno_almoco`, `almoco`, `lanche`, `jantar`: true, false, null). As percentagens só contam as registadas. O pequeno-almoço é opcional: só conta para o dia (verde, «x de y») quando é registado, e só entra na comparação com 5 registos. `comeu` fica como resumo (as quatro bem).
- **Tabelas:** `hab_dias` (um dia por linha; guarda também a lista de suplementos que valia nesse dia) e `hab_config` (lista atual e a que conta está ligado o widget). RLS por dono; a app só lê `hab_config`.
- **Widget do iPhone «Ano em Quadradinhos»:** marca no próprio widget e, ao tocar em «Guardar», chama `hab_sincronizar(jsonb)` pela ligação do Supabase à conta do Claude. Envia os dias por guardar e recebe o ano. `anon` e `authenticated` não podem chamar esta função.
- **App:** «Hoje» marca com um toque; no calendário, tocar num dia corrige-o (`hab_guardar`). Num dia mudado nos dois lados fica a alteração mais recente; o widget mostra as correções no «Guardar» seguinte.
- **Lista de suplementos:** muda-se no widget (Edit Widget › Habits) e chega à app no «Guardar» seguinte.
- **Quadradinhos:** verde = refeições boas (quatro intensidades, pela parte das refeições do dia que foi boa; cheio = todas), laranja = treinei, os dois = cortado na diagonal, risca azul = todos os suplementos da lista.
