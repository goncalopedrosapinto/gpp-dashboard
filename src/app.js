(function () {
'use strict';

// ===================== Configuração =====================
const SUPABASE_URL = 'https://klmjdjhvsxvopctgmhyu.supabase.co';
const SUPABASE_KEY = 'sb_publishable_L3QfJtwa_wYBCsHN4uzgXQ_rcp52nL8';
const VERSAO = 'v7.5 · dez 2026';
const app = document.getElementById('app');
if (!window.supabase || !window.supabase.createClient) {
  app.textContent = 'Não foi possível carregar a ligação ao servidor. Verifica a internet e abre outra vez.';
  return;
}
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'gpp-dashboard-auth' }
});

const S = {
  user: null, modulo: null, tab: 'mensal', loading: false, seq: 0,
  cfg: null, base: null, contratos: [], contratoId: null, fixos: [], desp: [], meses: [], abertos: new Set(), tabelaCompleta: false,
  bloqueado: false, saiuEm: 0, avisoLogin: null
};

// ===================== Utilitários =====================
function h(tag, props) {
  const el = document.createElement(tag);
  if (props) {
    for (const k of Object.keys(props)) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'value') el.value = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (typeof v === 'boolean' && k in el) el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
  if (tag === 'input' && !el.hasAttribute('enterkeyhint')) el.setAttribute('enterkeyhint', 'done');
  return el;
}
function append(el, kid) {
  if (kid == null || kid === false) return;
  if (Array.isArray(kid)) { kid.forEach(k => append(el, k)); return; }
  el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
}
const SVGNS = 'http://www.w3.org/2000/svg';
const ICONS = {
  casa: ['M3 11l9-7 9 7', 'M5 10v10h14V10', 'M10 20v-5h4v5'],
  chave: ['M15 7a4 4 0 1 1-3.9 4.9', 'M11.1 11.9L3 20', 'M6 17l2 2', 'M8.5 14.5l2 2'],
  mensal: ['M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M3 9.5h18', 'M3 15h18', 'M9 4v16'],
  despesas: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6', 'M9 12h6', 'M9 16h3'],
  cartao: ['M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z', 'M3 10h18', 'M7 15h4'],
  nota: ['M6 3h9l4 4v14H6z', 'M14 3v5h5', 'M9 12.5h7', 'M9 16.5h5'],
  saco: ['M6 8h12l-1.2 12H7.2L6 8z', 'M9 8V6.5a3 3 0 0 1 6 0V8'],
  habitos: ['M4 4h6.5v6.5H4z', 'M13.5 4H20v6.5h-6.5z', 'M4 13.5h6.5V20H4z', 'M13.5 17l2.3 2.3L20 14.5'],
  visto: ['M5 12.5l4.5 4.5L19 7.5'],
  config: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M1 14h6', 'M9 8h6', 'M17 16h6']
};
function icon(paths) {
  const s = document.createElementNS(SVGNS, 'svg');
  const at = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
  Object.keys(at).forEach(k => s.setAttribute(k, at[k]));
  paths.forEach(d => { const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); s.append(p); });
  return s;
}

const EUR = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const fmt = v => EUR.format(Number(v) || 0);
const r2 = x => Math.round((Number(x) + Number.EPSILON) * 100) / 100;
const ok = n => typeof n === 'number' && isFinite(n);
const soma = (arr, f) => r2(arr.reduce((a, x) => a + (Number(f(x)) || 0), 0));
// Números à portuguesa: 1234,56 · 1.234,56 · 1234.56 · 12.500 (= doze mil e quinhentos)
function parseNum(s) {
  if (s == null) return null;
  let t = String(s).replace(/[^0-9,.\-]/g, '');
  if (!t) return null;
  const neg = t.charAt(0) === '-';
  t = t.replace(/-/g, '');
  if (!t) return null;
  const v = t.indexOf(',') >= 0, p = t.indexOf('.') >= 0;
  if (v && p) {                       // o último separador é o decimal; o outro é de milhares
    const dec = t.lastIndexOf(',') > t.lastIndexOf('.') ? ',' : '.';
    t = t.split(dec === ',' ? '.' : ',').join('');
    if (t.split(dec).length > 2) return NaN;
    t = t.replace(dec, '.');
  } else if (v) {
    t = t.split(',').length === 2 ? t.replace(',', '.') : t.replace(/,/g, '');
  } else if (p && /^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, '');          // ponto com grupos de 3 = milhares
  }
  const n = Number(t);
  return ok(n) ? r2(neg ? -n : n) : NaN;
}
const toInput = v => (v == null || v === '') ? '' : Number(v).toFixed(2).replace('.', ',');
const pad2 = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const hojeISO = () => iso(new Date());
const mesAtual = () => hojeISO().slice(0, 8) + '01';
function addMes(m, n) { const [y, mo] = m.split('-').map(Number); return iso(new Date(y, mo - 1 + n, 1)); }
function ultimoDia(m) { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); }
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function nomeMes(m) {
  const [y, mo] = m.split('-').map(Number);
  return cap(new Intl.DateTimeFormat('pt-PT', { month: 'long' }).format(new Date(y, mo - 1, 1))) + ' ' + y;
}
const mesMin = m => nomeMes(m).replace(/^./, c => c.toLowerCase());
let toastT;
function toast(msg, bad) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.className = ''; }, 2800);
}
function traduzErro(e) {
  const m = (e && (e.message || e.error_description || e.msg)) || String(e);
  if (/invalid login credentials/i.test(m)) return 'Email ou palavra-passe errados.';
  if (/email not confirmed/i.test(m)) return 'Ainda não confirmaste o email. Abre o email que te enviámos e volta a entrar.';
  if (/already registered|already exists/i.test(m)) return 'Já existe uma conta com este email. Entra com ela.';
  if (/password should be|weak password/i.test(m)) return 'Palavra-passe fraca: usa pelo menos 8 caracteres, com letras e números.';
  if (/signups not allowed|signup is disabled/i.test(m)) return 'Criar contas está desligado no servidor. ';
  if (/arr_fixos_owner_tipo_desde_key/.test(m)) return 'Já existe uma linha deste custo nesse mês. Muda a que já existe.';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(m)) return 'Sem ligação. Tenta outra vez.';
  if (/jwt|session|refresh token/i.test(m)) return 'A sessão expirou. Entra outra vez.';
  return 'Erro: ' + m;
}
function erro(e) { console.error(e); toast(traduzErro(e), true); }
async function q(p) { const r = await p; if (r.error) throw r.error; return r.data; }


// Blocos de interface
let uid = 0;
const group = (...rows) => h('div', { class: 'group' }, rows);
const lista = items => h('ul', { class: 'group', role: 'list' }, items.map(it => h('li', null, it)));
const grow = (label, control) => h('div', { class: 'grow' }, typeof label === 'string' ? h('span', { class: 'glab', text: label }) : label, control);
const kv = (k, v, cls) => grow(k, h('span', { class: 'gval num' + (cls ? ' ' + cls : ''), text: v }));
const glabel = (t, nivel) => h(nivel || 'h2', { class: 'glabel', text: t });
const hint = (t, cls) => h('p', { class: 'hint' + (cls ? ' ' + cls : ''), text: t });
// Estado vazio: sempre com uma ação clara
const vazio = (t, rotulo, acao) => h('div', { class: 'empty' }, h('p', { text: t }),
  acao ? h('button', { type: 'button', class: 'btn primary', text: rotulo, onclick: acao }) : null);
// Carregamento: esqueleto estático + texto para leitores de ecrã
const carregando = () => [
  h('p', { class: 'sr-only', role: 'status', text: 'A carregar…' }),
  h('div', { class: 'skel', 'aria-hidden': 'true' }, h('i', { class: 'w40' }), h('i', { class: 'big' }), h('i'), h('i', { class: 'w60' })),
  h('div', { class: 'skel', 'aria-hidden': 'true' }, h('i'), h('i', { class: 'w60' }), h('i'), h('i', { class: 'w40' }))
];

function campoValor(valor, label, extra) {
  return h('input', Object.assign({ class: 'ginput num', type: 'text', inputmode: 'decimal', placeholder: '0,00', value: toInput(valor), 'aria-label': label }, extra || {}));
}
// Confirmação para ações destrutivas (alertdialog nativo)
function confirmar(titulo, texto, acaoTxt) {
  return new Promise(resolve => {
    const id = 'al' + (++uid), antes = document.activeElement;
    const cancelar = h('button', { type: 'button', text: 'Cancelar' });
    const sim = h('button', { type: 'button', class: 'danger', text: acaoTxt });
    const dlg = h('dialog', { class: 'alert', role: 'alertdialog', 'aria-labelledby': id + '-t', 'aria-describedby': id + '-d' },
      h('h2', { id: id + '-t', text: titulo }), h('p', { id: id + '-d', text: texto }), h('div', { class: 'acts2' }, cancelar, sim));
    let res = false;
    cancelar.addEventListener('click', () => dlg.close());
    sim.addEventListener('click', () => { res = true; dlg.close(); });
    dlg.addEventListener('close', () => { dlg.remove(); if (antes && antes.isConnected && antes.focus) antes.focus(); resolve(res); });
    document.body.append(dlg);
    dlg.showModal();
    cancelar.focus();
  });
}
function botaoApagar(rotulo, pergunta, texto, acao, folha) {
  const b = h('button', { type: 'button', class: 'btn danger', text: rotulo });
  b.addEventListener('click', async () => {
    if (!(await confirmar(pergunta, texto, 'Apagar'))) return;
    b.disabled = true;
    try { await acao(); } catch (e) { console.error(e); folha().erro(traduzErro(e)); b.disabled = false; }
  });
  return b;
}
// Folha de edição: <dialog> nativo. Erros aparecem junto ao botão Guardar e no campo.
function sheet(titulo, conteudo, onSave) {
  const id = 'sh' + (++uid), antes = document.activeElement;
  const err = h('p', { class: 'ferr', id: id + '-err', role: 'alert', hidden: true });
  const guardar = h('button', { class: 'link b', type: 'button', text: 'Guardar' });
  const dlg = h('dialog', { class: 'sheet', 'aria-labelledby': id + '-t' });
  const inner = h('div', { class: 'sheet-in' },
    h('div', { class: 'grab', 'aria-hidden': 'true' }),
    h('div', { class: 'snav' },
      h('button', { class: 'link', type: 'button', text: onSave ? 'Cancelar' : 'Fechar', onclick: () => fechar() }),
      h('h2', { class: 'stitle', id: id + '-t', text: titulo }),
      h('div', { class: 'r' }, onSave ? guardar : null)),
    err, conteudo);
  dlg.append(inner);
  let campoErr = null;
  function limpar() {
    err.hidden = true; err.textContent = '';
    if (campoErr) { campoErr.removeAttribute('aria-invalid'); campoErr.removeAttribute('aria-describedby'); campoErr = null; }
  }
  function mostrarErro(msg, campo) {
    limpar();
    err.textContent = msg; err.hidden = false;
    if (campo) { campo.setAttribute('aria-invalid', 'true'); campo.setAttribute('aria-describedby', err.id); campoErr = campo; campo.focus(); }
    return false;
  }
  function fechar() { if (dlg.open) dlg.close(); }
  inner.addEventListener('input', () => { if (!err.hidden) limpar(); });
  dlg.addEventListener('click', e => { if (e.target === dlg) fechar(); }); // toque fora da folha
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (!document.querySelector('dialog.sheet')) document.body.classList.remove('noscroll');
    if (antes && antes.isConnected && antes.focus) antes.focus();
  });
  guardar.addEventListener('click', async () => {
    guardar.disabled = true; limpar();
    try { const r = await onSave(); if (r !== false) fechar(); }
    catch (e) { console.error(e); mostrarErro(traduzErro(e)); }
    finally { guardar.disabled = false; }
  });
  document.body.append(dlg);
  document.body.classList.add('noscroll');
  dlg.showModal();
  return { fechar: fechar, erro: mostrarErro };
}

// ===================== Dados (as três folhas do Excel) =====================
const DEF_INICIO = '2026-12-01';
async function carregarTudo() {
  const seq = ++S.seq;
  S.loading = true;
  try {
    const cfg = await q(sb.rpc('arr_garantir_config'));   // cria a Config na primeira vez
    const res = await Promise.all([
      q(sb.from('arr_fixos').select('*').order('desde').order('id')),
      q(sb.from('arr_despesas').select('*').order('data').order('id')),
      q(sb.from('arr_meses').select('*').order('mes')),
      q(sb.from('arr_contratos').select('*').order('inicio', { nullsFirst: true }).order('id'))
    ]);
    if (seq !== S.seq) return;
    S.base = Array.isArray(cfg) ? cfg[0] : cfg;
    S.contratos = res[3] || [];
    if (!S.contratos.some(k => k.id === S.contratoId)) S.contratoId = S.contratos.length ? S.contratos[S.contratos.length - 1].id : null;
    aplicarContrato();
    S.fixos = res[0] || []; S.desp = (res[1] || []).map(d => Object.assign(d, { conta: d.mes_ref || d.mes })); S.meses = res[2] || [];
    try { await carregarInq(); } catch (e) { if (seq === S.seq) erro(e); }
    await carregarExtras();
  } catch (e) { if (seq === S.seq) erro(e); }
  finally { if (seq === S.seq) S.loading = false; }
}
// Campos que são de cada contrato (inquilino); o resto é do imóvel
const CAMPOS_CONTRATO = ['inquilina', 'renda_base', 'dia_limite', 'inicio', 'fim', 'caucao_n', 'caucao_recebida', 'caucao_data'];
const contratoDe = id => S.contratos.find(k => k.id === id) || null;
const juntar = k => { const o = Object.assign({}, S.base); CAMPOS_CONTRATO.forEach(f => { o[f] = k ? k[f] : null; }); o.contrato_id = k ? k.id : null; return o; };
function aplicarContrato() { S.cfg = S.base ? juntar(contratoDe(S.contratoId)) : null; }
const contratoAtual = () => S.contratos[S.contratos.length - 1] || null;
const nomeContrato = k => (k.inquilina || 'Sem nome') + (k.inicio ? ' · desde ' + mesXL(mesDe(k.inicio)) : '');
async function recarregar() { await carregarTudo(); render(); }

// ===================== Fórmulas (iguais às do Excel) =====================
const mensalFixo = f => (f.valor == null ? 0 : f.periodicidade === 'Anual' ? Number(f.valor) / 12 : Number(f.valor));
// Valor em vigor de um custo fixo num mês: a linha mais recente com «desde» ≤ mês
function linhaFixoEm(tipo, m) {
  let best = null;
  for (const f of S.fixos) if (f.tipo === tipo && f.desde <= m && (!best || f.desde > best.desde)) best = f;
  return best;
}
const despCobrar = m => soma(S.desp.filter(d => d.cobrar && d.conta === m), d => d.valor);
const fixoEm = (tipo, m) => { const f = linhaFixoEm(tipo, m); return f ? mensalFixo(f) : 0; };
const primeiroMes = () => (S.cfg && S.cfg.inicio ? mesDe(S.cfg.inicio) : DEF_INICIO);
const mesDe = d => d.slice(0, 8) + '01';
function linhasMensal(cc) {
  const c = cc || S.cfg, ini = c.inicio ? mesDe(c.inicio) : DEF_INICIO, mA = mesAtual(), hoje = hojeISO();
  // Contrato seguinte (outro inquilino): os custos dos meses depois da última renda passam a ser dele
  const seguinte = S.contratos.find(k => k.id !== c.contrato_id && k.inicio && c.inicio && k.inicio > c.inicio);
  // Meses = do mês de início ao mês do fim do contrato (sem fim: 12 meses)
  const fim = c.fim ? mesDe(c.fim) : null;
  let n = 12;
  if (fim && fim >= ini) { n = 1; while (addMes(ini, n) <= fim) n++; }
  // As despesas do último mês só são pagas no mês seguinte: mostra mais esse mês
  if (despCobrar(addMes(ini, n - 1)) > 0) n++;
  // Último mês com renda: se o contrato acaba antes do dia em que começou (14 dez → 13 dez), a última renda é a do mês anterior
  const ultimoContrato = fim && fim >= ini ? (c.inicio && Number(c.fim.slice(8, 10)) < Number(c.inicio.slice(8, 10)) ? addMes(fim, -1) : fim) : addMes(ini, 11);
  const out = [];
  let acum = 0;
  for (let k = 0; k < n; k++) {
    const m = addMes(ini, k), reg = S.meses.find(x => x.mes === m && x.contrato_id === c.contrato_id) || null;
    const pct = reg ? Number(reg.pct) : (m > ultimoContrato ? 0 : 1), base = Number(c.renda_base) || 0, devida = r2(base * pct);
    const despRec = k === 0 ? 0 : despCobrar(addMes(m, -1)), aReceber = r2(devida + despRec);   // 1.º mês: as despesas anteriores não são dela
    const temCustos = m <= mA && !(seguinte && m > ultimoContrato);
    const rec = reg && reg.valor_recebido != null ? Number(reg.valor_recebido) : null;
    const limite = m.slice(0, 8) + pad2(Math.min(c.dia_limite, ultimoDia(m)));
    // =IF(F="",IF(E=0,"Isento",IF(TODAY()>DATE(..,dia),"Em atraso","Por vencer")),IF(ABS(F-E)<0.005,"Certo","Errado"))
    const estado = rec == null ? (aReceber === 0 ? 'isento' : hoje > limite ? 'atraso' : 'porvencer') : Math.abs(rec - aReceber) < 0.005 ? 'certo' : 'errado';
    const fixos = c.tipos_fixos.map(t => (temCustos ? fixoEm(t, m) : 0));       // só meses até hoje
    const vars = c.categorias.map(cat => (seguinte && m > ultimoContrato ? 0 : soma(S.desp.filter(d => d.conta === m && d.categoria === cat), d => d.valor)));
    const total = r2(fixos.reduce((a, b) => a + b, 0) + vars.reduce((a, b) => a + b, 0));
    const res = r2((rec || 0) - total);
    acum = r2(acum + res);
    out.push({ m, reg, pct, base, devida, despRec, aReceber, rec, data: reg ? reg.data_recebimento : null, estado, dif: rec == null ? null : r2(rec - aReceber),
      fixos, vars, total, res, acum, notas: reg ? reg.notas : null });
  }
  return out;
}
function totaisMensal(L) {
  const rec = soma(L, x => x.rec || 0), custos = soma(L, x => x.total), res = soma(L, x => x.res);
  return { rec, custos, res, margem: rec === 0 ? 0 : res / rec, ganhar: rec === 0 && custos === 0 ? null : res >= 0,
    prejuizo: L.filter(x => x.res < 0).length, atraso: L.filter(x => x.estado === 'atraso').length, errados: L.filter(x => x.estado === 'errado').length };
}
const ESTADOS = { certo: 'Certo', errado: 'Errado', atraso: 'Em atraso', porvencer: 'Por vencer', isento: 'Isento' };

// Formatos do Excel: 1.234,56 € · zero = «-» · diferença com sinal · mmm aaaa · dd/mm/aaaa
const fmtX = v => (Math.abs(Number(v) || 0) < 0.005 ? '-' : fmt(v));
const fmtDif = v => (v == null ? '' : (v > 0.005 ? '+' : v < -0.005 ? '−' : '') + fmt(Math.abs(v)));
const fmtPct = p => String(Math.round(p * 1000) / 10).replace('.', ',') + '%';
const mesXL = m => new Intl.DateTimeFormat('pt-PT', { month: 'short' }).format(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)).replace('.', '') + ' ' + m.slice(0, 4);
const dataXL = d => (d ? d.split('-').reverse().join('/') : '');
const cor = v => (v < -0.005 ? 'neg' : v > 0.005 ? 'pos' : '');

// ===================== Tabela (folha) =====================
// colunas: [{ t: título, v: valor (texto), cls, input: célula editável (amarelo) }]
function folha(rotulo, cols, linhas, rodape, aoTocar, primeiraBotao) {
  const thead = h('thead', null, h('tr', null, cols.map(c => h('th', { scope: 'col', class: c.cls || null, text: c.t }))));
  const tbody = h('tbody', null, linhas.map((x, i) => h('tr', { class: x._cls || null, onclick: aoTocar ? () => aoTocar(x, i) : null },
    cols.map((c, j) => {
      const v = c.v(x), extra = typeof c.c === 'function' ? c.c(x) : '';
      const cls = [c.cls, c.input ? 'in' : null, extra].filter(Boolean).join(' ') || null;
      if (j === 0) return h('th', { scope: 'row', class: cls }, aoTocar && primeiraBotao ? h('button', { type: 'button', class: 'celbtn', text: v, 'aria-label': primeiraBotao(x) }) : v);
      return h('td', { class: cls, text: v });
    }))));
  const tfoot = rodape ? h('tfoot', null, h('tr', null, cols.map((c, j) => j === 0 ? h('th', { scope: 'row', text: rodape[0] }) : h('td', { class: [c.cls, rodape[j] && rodape[j].c].filter(Boolean).join(' ') || null, text: rodape[j] ? rodape[j].v : '' })))) : null;
  return h('div', { class: 'group xl-wrap largo', tabindex: '0', role: 'region', 'aria-label': rotulo },
    h('table', { class: 'xl' }, h('caption', { class: 'sr-only', text: rotulo }), thead, tbody, tfoot));
}

// ===================== Folha «Mensal» =====================
function viewMensal() {
  if (!S.cfg) return carregando();
  const c = S.cfg, L = linhasMensal(), T = totaisMensal(L), mA = mesAtual();
  L.forEach(x => { x._cls = x.m === mA ? 'atual' : null; });
  const out = [escolherInquilino(), h('h2', { class: 'xl-titulo', text: 'Rentabilidade do ' + c.imovel.replace(/\s*\(.*$/, '') + ' — mês a mês' }),
    hint(mesXL(L[0].m) + ' a ' + mesXL(L[L.length - 1].m) + (c.fim ? ', até ao fim do contrato.' : '. Sem data de fim na Config, mostro 12 meses.'))];
  const kpisEl = () => h('div', { class: 'kpis largo' },
    kpi('Total recebido', fmt(T.rec)),
    kpi('Total custos', fmt(T.custos)),
    kpi('Resultado acumulado', fmt(T.res), cor(T.res)),
    kpi('Margem', fmtPct(T.margem)),
    kpi('Estou a ganhar?', ganharTxt, T.ganhar == null ? '' : T.ganhar ? 'ok' : 'mal'),
    kpi('Meses em prejuízo', String(T.prejuizo)));
  const ganharTxt = T.ganhar == null ? 'Sem dados' : T.ganhar ? 'SIM' : 'NÃO — a perder';
  const cols = [
    { t: 'Mês', v: x => mesXL(x.m), cls: 'esq b' },
    { t: 'Inquilina', v: () => c.inquilina || '', cls: 'esq' },
    { t: 'Renda base', v: x => fmtX(x.base) },
    { t: '% renda', v: x => fmtPct(x.pct), input: true },
    { t: 'Renda devida', v: x => fmtX(x.devida) },
    { t: 'Despesas do mês anterior', v: x => fmtX(x.despRec) },
    { t: 'Total a receber', v: x => fmtX(x.aReceber), cls: 'b' },
    { t: 'Valor recebido', v: x => (x.rec == null ? '' : fmtX(x.rec)), input: true },
    { t: 'Data', v: x => dataXL(x.data), input: true },
    { t: 'Pagamento', v: x => ESTADOS[x.estado], cls: 'centro b', c: x => 'e-' + x.estado },
    { t: 'Diferença', v: x => fmtDif(x.dif), c: x => (x.dif != null && x.dif < -0.005 ? 'neg b' : '') }
  ].concat(c.tipos_fixos.map((t, k) => ({ t: t, v: x => fmtX(x.fixos[k]) })))
    .concat(c.categorias.map((t, k) => ({ t: t, v: x => fmtX(x.vars[k]) })))
    .concat([
      { t: 'Total custos', v: x => fmtX(x.total) },
      { t: 'Resultado do mês', v: x => fmtX(x.res), c: x => cor(x.res) + ' b' },
      { t: 'Resultado acumulado', v: x => fmtX(x.acum), c: x => cor(x.acum) + ' b' },
      { t: 'Notas', v: x => x.notas || '', input: true, cls: 'esq notas' }]);
  const nF = c.tipos_fixos.length, nV = c.categorias.length;
  const rod = ['TOTAL', null, null, null, { v: fmtX(soma(L, x => x.devida)) }, { v: fmtX(soma(L, x => x.despRec)) }, { v: fmtX(soma(L, x => x.aReceber)) }, { v: fmtX(T.rec) }, null, null, null]
    .concat(c.tipos_fixos.map((t, k) => ({ v: fmtX(soma(L, x => x.fixos[k])) })))
    .concat(c.categorias.map((t, k) => ({ v: fmtX(soma(L, x => x.vars[k])) })))
    .concat([{ v: fmtX(T.custos) }, { v: fmtX(T.res), c: cor(T.res) }, { v: fmtX(T.res), c: cor(T.res) }, null]);
  void nF; void nV;
  const alternar = h('button', { type: 'button', class: 'btn ghost vista', 'aria-pressed': S.tabelaCompleta ? 'true' : 'false',
    text: S.tabelaCompleta ? 'Ver resumo por mês' : 'Ver tabela completa (como no Excel)',
    onclick: () => { S.tabelaCompleta = !S.tabelaCompleta; render(); } });
  if (S.tabelaCompleta) {
    out.push(folha('Folha Mensal', cols, L, rod, x => abrirMes(x), x => mesXL(x.m) + ', editar o mês'));
    out.push(hint('Amarelo = o que escreves (toca no mês). Desliza a tabela para o lado para ver todas as colunas.'));
  } else {
    out.push(resumoMeses(L, cols));
    out.push(hint('Toca num mês para ver tudo ao pormenor. Custos fixos vêm do histórico da Config e só contam até ao mês atual; as despesas vêm da folha Despesas.'));
    out.push(regra());
  }
  out.push(alternar);
  out.push(h('h3', { class: 'xl-titulo sub', text: 'Totais do contrato' + (c.inquilina ? ' — ' + c.inquilina : '') }), kpisEl());
  out.push(h('h3', { class: 'xl-titulo sub', text: 'Resumo por inquilino' }), resumoInquilinos());
  return out;
}
// Resumo: uma linha por mês (Mês · Pagamento · Resultado · Acumulado); toca para expandir com todas as colunas
function resumoMeses(L, cols) {
  const linhas = [];
  L.forEach(x => {
    const aberto = S.abertos.has(x.m), idDet = 'det-' + x.m;
    const toggle = () => { if (S.abertos.has(x.m)) S.abertos.delete(x.m); else S.abertos.add(x.m); render(); };
    linhas.push(h('tr', { class: 'rs-linha' + (x._cls ? ' ' + x._cls : '') + (aberto ? ' aberto' : ''), onclick: toggle },
      h('th', { scope: 'row', class: 'esq b' }, h('button', { type: 'button', class: 'celbtn', 'aria-expanded': aberto ? 'true' : 'false', 'aria-controls': idDet,
        onclick: e => { e.stopPropagation(); toggle(); } }, h('span', { class: 'chev', 'aria-hidden': 'true', text: aberto ? '▾' : '▸' }), ' ' + mesXL(x.m))),
      h('td', { class: 'centro b e-' + x.estado, text: ESTADOS[x.estado] }),
      h('td', { class: cor(x.res) + ' b', text: fmtX(x.res) }),
      h('td', { class: cor(x.acum), text: fmtX(x.acum) })));
    if (aberto) {
      const itens = cols.slice(1).filter(cc => { const v = cc.v(x); return v !== '' && v !== '-' || ['Total a receber', 'Valor recebido', 'Pagamento', 'Total custos'].includes(cc.t); })
        .map(cc => { const extra = typeof cc.c === 'function' ? cc.c(x) : ''; const v = cc.v(x);
          return h('div', { class: 'det-item' + (cc.input ? ' in' : '') }, h('dt', { text: cc.t }), h('dd', { class: 'num ' + extra, text: v === '' ? '—' : v })); });
      linhas.push(h('tr', { class: 'rs-det', id: idDet }, h('td', { colspan: '4' },
        h('dl', { class: 'det' }, itens),
        h('button', { type: 'button', class: 'btn primary', text: 'Editar ' + nomeMesCurto(x.m), onclick: () => abrirMes(x) }))));
    }
  });
  const T = totaisMensal(L);
  return h('div', { class: 'group xl-wrap largo', role: 'region', 'aria-label': 'Resumo mensal' },
    h('table', { class: 'xl resumo' }, h('caption', { class: 'sr-only', text: 'Resumo mensal' }),
      h('thead', null, h('tr', null, ['Mês', 'Pagamento', 'Resultado', 'Acumulado'].map(t => h('th', { scope: 'col', text: t })))),
      h('tbody', null, linhas),
      h('tfoot', null, h('tr', null, h('th', { scope: 'row', text: 'TOTAL' }), h('td', null), h('td', { class: cor(T.res), text: fmtX(T.res) }), h('td', { class: cor(T.res), text: fmtX(T.res) })))));
}
// Escolher o inquilino (só aparece quando há mais do que um)
function escolherInquilino() {
  if (S.contratos.length < 2) return null;
  const sel = h('select', { class: 'ginput', 'aria-label': 'Inquilino' }, S.contratos.map(k =>
    h('option', { value: String(k.id), text: nomeContrato(k) + (k === contratoAtual() ? ' (atual)' : ''), selected: k.id === S.contratoId })));
  sel.addEventListener('change', () => { S.contratoId = Number(sel.value); S.abertos.clear(); aplicarContrato(); render(); });
  return group(grow('Inquilino', sel));
}
function resumoInquilinos() {
  const linhas = S.contratos.map(k => {
    const L = linhasMensal(juntar(k)), T = totaisMensal(L);
    return { k, per: (k.inicio ? mesXL(mesDe(k.inicio)) : '?') + ' – ' + (k.fim ? mesXL(mesDe(k.fim)) : '…'), T, falhas: L.filter(x => x.estado === 'atraso' || x.estado === 'errado').length };
  });
  const tot = { rec: soma(linhas, x => x.T.rec), custos: soma(linhas, x => x.T.custos), res: soma(linhas, x => x.T.res) };
  return folha('Resumo por inquilino', [
    { t: 'Inquilino', v: x => (x.k.inquilina || 'Sem nome') + (x.k === contratoAtual() ? ' (atual)' : ''), cls: 'esq b' },
    { t: 'Período', v: x => x.per, cls: 'esq' },
    { t: 'Recebido', v: x => fmtX(x.T.rec) },
    { t: 'Custos', v: x => fmtX(x.T.custos) },
    { t: 'Resultado', v: x => fmtX(x.T.res), c: x => cor(x.T.res) + ' b' },
    { t: 'Meses em atraso ou errados', v: x => String(x.falhas), cls: 'centro' }
  ], linhas, ['TOTAL', null, { v: fmtX(tot.rec) }, { v: fmtX(tot.custos) }, { v: fmtX(tot.res), c: cor(tot.res) }, null],
  x => { S.contratoId = x.k.id; S.abertos.clear(); aplicarContrato(); window.scrollTo(0, 0); render(); }, x => 'Ver a Mensal de ' + (x.k.inquilina || 'sem nome'));
}
function kpi(rotulo, valor, cls) {
  return h('div', { class: 'kpi' }, h('div', { class: 'k', text: rotulo }), h('div', { class: 'kv num' + (cls ? ' ' + cls : ''), text: valor }));
}

// Um mês: o que se escreve (% renda, valor recebido, data, notas) e o que a linha calcula
function abrirMes(x) {
  const c = S.cfg;
  const pct = h('input', { class: 'ginput num', type: 'text', inputmode: 'numeric', 'aria-label': '% renda', value: String(Math.round(x.pct * 1000) / 10).replace('.', ',') });
  const rec = campoValor(x.rec, 'Valor recebido');
  const data = h('input', { class: 'ginput', type: 'date', 'aria-label': 'Data do recebimento', value: x.data || '' });
  const notas = h('input', { class: 'ginput', type: 'text', maxlength: '120', placeholder: 'Opcional', 'aria-label': 'Notas', value: x.notas || '' });
  const atalhos = h('div', { class: 'chips', role: 'group', 'aria-label': 'Percentagem da renda' },
    [['Isento · 0%', '0'], ['Meia · 50%', '50'], ['Normal · 100%', '100']].map(([t, v]) => h('button', { type: 'button', class: 'chip', text: t, onclick: () => { pct.value = v; calc(); } })));
  const vDevida = h('span', { class: 'gval num strong' }), vEstado = h('span', { class: 'gval' }), vDif = h('span', { class: 'gval num' });
  const lerPct = () => { const n = parseNum(pct.value); return ok(n) ? n / 100 : null; };
  function calc() {
    const p = lerPct(), dev = p == null ? null : r2(r2(x.base * p) + x.despRec), r = rec.value.trim() ? parseNum(rec.value) : null;
    vDevida.textContent = dev == null ? '—' : fmtX(dev);
    if (dev == null || (r != null && !ok(r))) { vEstado.textContent = '—'; vDif.textContent = ''; return; }
    const limite = x.m.slice(0, 8) + pad2(Math.min(c.dia_limite, ultimoDia(x.m)));
    const e = r == null ? (dev === 0 ? 'isento' : hojeISO() > limite ? 'atraso' : 'porvencer') : Math.abs(r - dev) < 0.005 ? 'certo' : 'errado';
    vEstado.textContent = ESTADOS[e]; vEstado.className = 'gval b e-txt-' + e;
    vDif.textContent = r == null ? '' : fmtDif(r2(r - dev));
  }
  [pct, rec].forEach(i => i.addEventListener('input', calc));
  calc();
  const custos = [];
  c.tipos_fixos.forEach((t, k) => { if (x.fixos[k]) custos.push(kv(t, fmt(x.fixos[k]))); });
  c.categorias.forEach((t, k) => { if (x.vars[k]) custos.push(kv(t, fmt(x.vars[k]))); });
  let s;
  s = sheet(cap(mesMin(x.m)), [
    group(grow('% renda', pct), h('div', { class: 'pad' }, atalhos)),
    group(grow('Valor recebido (€)', rec), grow('Data', data), grow('Notas', notas)),
    group(kv('Renda base', fmt(x.base)), kv('Despesas de ' + nomeMesCurto(addMes(x.m, -1)), fmtX(x.despRec)), grow('Total a receber', vDevida), grow('Pagamento', vEstado), grow('Diferença', vDif)),
    regra(),
    glabel('Custos de ' + nomeMesCurto(x.m), 'h3'),
    custos.length ? group.apply(null, custos) : hint(x.m > mesAtual() ? 'Os custos fixos entram quando o mês chegar.' : 'Sem custos neste mês.'),
    h('div', { style: 'height:16px' }),
    group(kv('Total custos', fmtX(x.total)), kv('Resultado do mês', fmtX(x.res), 'strong ' + cor(x.res)), kv('Resultado acumulado', fmtX(x.acum), cor(x.acum)))
  ], async () => {
    const p = lerPct();
    if (p == null || p < 0 || p > 5) return s.erro('A % da renda tem de ser um número entre 0 e 500.', pct);
    let r = null;
    if (rec.value.trim()) { r = parseNum(rec.value); if (!ok(r) || r < 0) return s.erro('Valor recebido inválido.', rec); }
    const d = data.value || (r != null ? hojeISO() : null);
    const n = notas.value.trim() || null;
    const payload = { pct: p, valor_recebido: r, data_recebimento: d, notas: n };
    if (x.reg) {
      if (p === 1 && r == null && !d && !n) await q(sb.from('arr_meses').delete().eq('mes', x.m).eq('contrato_id', c.contrato_id));
      else await q(sb.from('arr_meses').update(payload).eq('mes', x.m).eq('contrato_id', c.contrato_id));
    } else if (!(p === 1 && r == null && !d && !n)) await q(sb.from('arr_meses').insert(Object.assign({ mes: x.m, contrato_id: c.contrato_id }, payload)));
    await recarregar();
    const y = linhasMensal().find(z => z.m === x.m);
    toast(cap(nomeMesCurto(x.m)) + ': ' + (y ? ESTADOS[y.estado] + (y.dif != null && Math.abs(y.dif) >= 0.005 ? ' (' + fmtDif(y.dif) + ')' : '') : 'guardado'));
  });
}
const nomeMesCurto = m => new Intl.DateTimeFormat('pt-PT', { month: 'long' }).format(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1));

// ===================== Folha «Despesas» =====================
const regra = () => hint('Regra: a renda de cada mês é paga até ao dia 1 desse mês. As despesas de um mês (ex.: julho) são pagas por ela no mês seguinte (agosto), junto com a renda. Total a receber = renda do mês + despesas do mês anterior.', 'peq');
const lembrete = () => hint('Regista cada despesa no mês a que diz respeito (a fatura da luz de julho vai para julho). Se ela a paga, entra no Total a receber do mês seguinte.', 'peq');
function viewDespesas() {
  if (!S.cfg) return carregando();
  const out = [h('h2', { class: 'xl-titulo', text: 'Registo de despesas variáveis' }),
    hint('Uma linha por despesa: Mês · Categoria · Valor · se ela paga. Prestação, condomínio, seguro e IMI estão na Config: não os repitas aqui.'),
    lembrete()];
  if (!S.desp.length) {
    out.push(vazio('Ainda não registaste despesas variáveis (água, luz, reparações…).', 'Adicionar despesa', () => abrirDespesa(null)));
    return out;
  }
  const cols = [
    { t: 'Mês', v: x => mesXL(x.conta), cls: 'esq b' },
    { t: 'Categoria', v: x => x.categoria, cls: 'esq' },
    { t: 'Descrição', v: x => x.descricao || '', cls: 'esq' },
    { t: 'Valor', v: x => fmt(x.valor) },
    { t: 'Ela paga?', v: x => (x.cobrar ? 'Sim, em ' + mesXL(addMes(x.conta, 1)) : 'Não'), cls: 'esq' },
    { t: 'Notas', v: x => x.notas || '', cls: 'esq notas' }];
  const ordenadas = S.desp.slice().sort((a, b) => (a.conta < b.conta ? -1 : a.conta > b.conta ? 1 : a.id - b.id));
  out.push(folha('Folha Despesas', cols, ordenadas, ['TOTAL', null, null, { v: fmt(soma(S.desp, d => d.valor)) }, null, null], d => abrirDespesa(d), d => mesXL(d.conta) + ', editar ' + (d.descricao || d.categoria)));
  out.push(h('button', { type: 'button', class: 'btn ghost', text: 'Adicionar despesa', onclick: () => abrirDespesa(null) }));
  return out;
}
function abrirDespesa(d) {
  const novo = !d, c = S.cfg;
  const cats = c.categorias.slice();
  if (d && !cats.includes(d.categoria)) cats.push(d.categoria);
  const valor = h('input', { class: 'valorin', type: 'text', inputmode: 'decimal', placeholder: '0,00', 'aria-label': 'Valor', 'aria-required': 'true', value: d ? toInput(d.valor) : '' });
  const cat = h('select', { class: 'ginput', 'aria-label': 'Categoria', 'aria-required': 'true' }, h('option', { value: '', text: 'Escolher…' }),
    cats.map(k => h('option', { value: k, text: k, selected: d ? d.categoria === k : false })));
  const desc = h('input', { class: 'ginput', type: 'text', maxlength: '120', autocapitalize: 'sentences', placeholder: 'Ex.: Fatura da luz', 'aria-label': 'Descrição', value: d ? (d.descricao || '') : '' });
  const notas = h('input', { class: 'ginput', type: 'text', maxlength: '120', placeholder: 'Opcional', 'aria-label': 'Notas', value: d ? (d.notas || '') : '' });
  // Mês da despesa: o mês a que diz respeito. Faturas (água, luz, gás, internet) chegam no mês seguinte → por defeito, o mês passado
  const fatura = () => { const i = c.categorias.indexOf(cat.value); return i > -1 && i < 4; };
  const mA = mesAtual(), meses = linhasMensal().map(x => x.m);
  [addMes(mA, -1), mA].concat(d ? [d.conta] : []).forEach(m => { if (!meses.includes(m)) meses.push(m); });
  meses.sort();
  const mesEl = h('select', { class: 'ginput', 'aria-label': 'Mês da despesa' }, meses.map(m => h('option', { value: m, text: mesXL(m) })));
  mesEl.value = d ? d.conta : addMes(mA, -1);
  let paga = d ? !!d.cobrar : false, mexeuMes = !novo, mexeuPaga = !novo;
  const chipsPaga = h('div', { class: 'chips', role: 'group', 'aria-label': 'Ela paga esta despesa?' });
  const vPaga = h('p', { class: 'hint peq' });
  function desenharPaga() {
    chipsPaga.replaceChildren(...[['Sim, ela paga', true], ['Não, é minha', false]].map(([t, v]) =>
      h('button', { type: 'button', class: 'chip' + (paga === v ? ' on' : ''), 'aria-pressed': paga === v ? 'true' : 'false', text: t, onclick: () => { paga = v; mexeuPaga = true; desenharPaga(); } })));
    vPaga.textContent = paga ? 'Entra no Total a receber de ' + mesXL(addMes(mesEl.value, 1)) + ', junto com a renda.' : 'Fica a teu cargo: só conta como custo de ' + mesXL(mesEl.value) + '.';
  }
  cat.addEventListener('change', () => {
    if (!mexeuMes) mesEl.value = fatura() ? addMes(mA, -1) : mA;
    if (!mexeuPaga) paga = fatura();
    desenharPaga();
  });
  mesEl.addEventListener('change', () => { mexeuMes = true; desenharPaga(); });
  desenharPaga();
  let s;
  s = sheet(novo ? 'Nova despesa' : 'Editar despesa', [valor, h('div', { class: 'split', text: 'despesa do ' + c.imovel.replace(/\s*\(.*$/, '') }),
    group(grow('Categoria', cat), grow('Mês da despesa', mesEl), grow('Descrição', desc), grow('Notas', notas)),
    glabel('Ela paga esta despesa?', 'h3'), h('div', { class: 'pad' }, chipsPaga), vPaga,
    lembrete(),
    novo ? null : botaoApagar('Apagar despesa', 'Apagar esta despesa?', fmt(d.valor) + ' · ' + d.categoria + ' · ' + mesXL(d.conta) + '.', async () => {
      await q(sb.from('arr_despesas').delete().eq('id', d.id)); s.fechar(); await recarregar(); toast('Despesa apagada');
    }, () => s)], async () => {
    const v = validarValor(s, valor); if (v === null) return false;
    if (!cat.value) return s.erro('Escolhe a categoria.', cat);
    const conta = mesEl.value;
    const payload = { data: d ? d.data : hojeISO(), mes_ref: conta, cobrar: paga, categoria: cat.value, descricao: desc.value.trim() || null, valor: v, notas: notas.value.trim() || null };
    if (novo) await q(sb.from('arr_despesas').insert(payload)); else await q(sb.from('arr_despesas').update(payload).eq('id', d.id));
    await recarregar(); toast('Despesa de ' + mesXL(conta) + (paga ? ': ela paga em ' + mesXL(addMes(conta, 1)) : ' guardada'));
  });
  if (novo) valor.focus();
}
function validarValor(s, campo) {
  const v = parseNum(campo.value);
  if (!ok(v) || v <= 0) { s.erro('Indica um valor maior que zero.', campo); return null; }
  return v;
}

// ===================== Folha «Config» =====================
async function guardarCfg(campo, valor, el) {
  try {
    if (CAMPOS_CONTRATO.includes(campo)) {
      await q(sb.from('arr_contratos').update({ [campo]: valor }).eq('id', S.cfg.contrato_id));
      contratoDe(S.cfg.contrato_id)[campo] = valor;
    } else {
      await q(sb.from('arr_config').update({ [campo]: valor, atualizado_em: new Date().toISOString() }).eq('owner', S.user.id));
      S.base[campo] = valor;
    }
    S.cfg[campo] = valor;
    if (el) el.removeAttribute('aria-invalid');
    toast('Guardado');
  } catch (e) { if (el) el.setAttribute('aria-invalid', 'true'); erro(e); }
}
function campoCfg(rotulo, campo, tipo, aoMudar) {
  const v = S.cfg[campo];
  const props = { class: 'ginput', 'aria-label': rotulo, value: v == null ? '' : tipo === 'eur' ? toInput(v) : tipo === 'num' ? String(v).replace('.', ',') : String(v) };
  if (tipo === 'eur') Object.assign(props, { type: 'text', inputmode: 'decimal', placeholder: '0,00', class: 'ginput num' });
  else if (tipo === 'num') Object.assign(props, { type: 'text', inputmode: 'decimal', class: 'ginput num' });
  else if (tipo === 'date') props.type = 'date';
  else Object.assign(props, { type: 'text', maxlength: '80', autocapitalize: 'words' });
  const inp = h('input', props);
  inp.addEventListener('change', () => {
    const t = inp.value.trim();
    let val;
    if (tipo === 'eur' || tipo === 'num') {
      if (!t) { if (campo === 'caucao_recebida') val = null; else { inp.setAttribute('aria-invalid', 'true'); return toast('Este campo não pode ficar vazio.', true); } }
      else { val = parseNum(t); if (!ok(val) || val < 0) { inp.setAttribute('aria-invalid', 'true'); return toast(rotulo + ': número inválido.', true); } }
      if (campo === 'dia_limite') { val = Math.round(val); if (val < 1 || val > 31) { inp.setAttribute('aria-invalid', 'true'); return toast('O dia tem de ser entre 1 e 31.', true); } }
    } else if (tipo === 'date') val = t || null;
    else { val = t || null; if (campo === 'imovel' && !val) { inp.setAttribute('aria-invalid', 'true'); return toast('O imóvel precisa de nome.', true); } }
    guardarCfg(campo, val, inp).then(() => { if (aoMudar) aoMudar(); });
  });
  return h('div', { class: 'grow in' }, h('label', { class: 'glab', text: rotulo }), inp);
}
function viewConfig() {
  if (!S.cfg) return carregando();
  const c = S.cfg, hoje = mesAtual();
  const caucao = h('span', { class: 'gval num strong' });
  const atualizarCaucao = () => { caucao.textContent = fmtX(r2((Number(S.cfg.renda_base) || 0) * (Number(S.cfg.caucao_n) || 0))); };
  atualizarCaucao();
  const out = [h('h2', { class: 'xl-titulo', text: 'Configuração do arrendamento' }),
    hint('Amarelo = preencher ou editar. Guarda sozinho ao sair do campo. O resto é calculado.'),
    group(campoCfg('Imóvel', 'imovel', 'txt')),
    glabel(S.contratos.length > 1 ? 'Contrato' : 'Contrato atual'),
    escolherInquilino(),
    group(
      campoCfg('Nome da inquilina', 'inquilina', 'txt'),
      campoCfg('Renda mensal base', 'renda_base', 'eur', atualizarCaucao),
      campoCfg('Dia limite de pagamento', 'dia_limite', 'num'),
      campoCfg('Início do contrato', 'inicio', 'date'),
      campoCfg('Fim do contrato', 'fim', 'date'),
      campoCfg('Caução (nº de rendas)', 'caucao_n', 'num', atualizarCaucao),
      grow('Caução devida', caucao),
      campoCfg('Caução recebida', 'caucao_recebida', 'eur'),
      campoCfg('Data de receção da caução', 'caucao_data', 'date')),
    hint('A caução não conta como receita: é dinheiro dela que devolves no fim. A folha Mensal vai do mês de início ao mês do fim do contrato (sem início: dez 2026; sem fim: 12 meses).'),
    h('button', { type: 'button', class: 'btn ghost', text: 'Novo inquilino', onclick: abrirNovoInquilino }),
    hint('Quando entra outro inquilino: o contrato anterior fica guardado com tudo o que lá está, e o novo começa vazio. Os custos fixos, as despesas e as categorias são do imóvel e continuam.', 'peq')];

  // Custos fixos em vigor hoje
  const hojeV = c.tipos_fixos.map(t => fixoEm(t, hoje));
  out.push(glabel('Custos fixos — valor em vigor hoje'));
  out.push(folha('Custos fixos em vigor hoje', [{ t: 'Custo fixo', v: x => x.t, cls: 'esq b' }, { t: 'Valor mensal em vigor hoje', v: x => fmtX(x.v) }],
    c.tipos_fixos.map((t, k) => ({ t: t, v: hojeV[k] })), ['Total custos fixos / mês', { v: fmtX(hojeV.reduce((a, b) => a + b, 0)) }]));
  out.push(h('div', { class: 'linha-acoes' }, h('button', { type: 'button', class: 'link b', text: 'Mudar nomes dos custos fixos', onclick: () => abrirNomes('tipos_fixos') })));

  // Histórico
  out.push(glabel('Histórico de custos fixos'));
  out.push(hint('Sempre que um valor mudar (banco, condomínio, seguradora), acrescenta uma linha: mês a partir do qual vale, custo e valor. Fica em vigor até haver uma linha mais recente do mesmo custo. Não apagues as antigas.'));
  const hist = S.fixos.slice().sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : a.id - b.id));
  out.push(hist.length ? folha('Histórico de custos fixos', [
    { t: 'Em vigor desde', v: x => mesXL(x.desde), cls: 'esq b' },
    { t: 'Custo fixo', v: x => x.tipo, cls: 'esq', input: true },
    { t: 'Valor', v: x => (x.valor == null ? 'por preencher' : fmt(x.valor)), input: true, c: x => (x.valor == null ? 'aviso' : '') },
    { t: 'Periodicidade', v: x => x.periodicidade, input: true },
    { t: 'Valor mensal', v: x => (x.valor == null ? '' : fmtX(mensalFixo(x))) },
    { t: 'Nota', v: x => x.nota || '', cls: 'esq notas', input: true }], hist, null, f => abrirFixo(f), f => mesXL(f.desde) + ' ' + f.tipo + ', editar')
    : hint('Sem linhas. Acrescenta a prestação, o condomínio e o seguro.'));
  out.push(h('button', { type: 'button', class: 'btn ghost', text: 'Acrescentar linha ao histórico', onclick: () => abrirFixo(null) }));

  // Categorias
  out.push(glabel('Categorias de despesas variáveis'));
  out.push(lista(c.categorias.map(k => h('div', { class: 'lrow', text: k }))));
  out.push(h('div', { class: 'linha-acoes' }, h('button', { type: 'button', class: 'link b', text: 'Mudar nomes das categorias', onclick: () => abrirNomes('categorias') })));

  // Conta
  out.push(glabel('Conta'), group(
    kv('Sessão', S.user ? S.user.email : ''),
    pinPossivel() ? h('button', { type: 'button', class: 'lrow', onclick: mudarPin }, h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: 'Mudar PIN' })), h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' })) : null,
    h('button', { type: 'button', class: 'lrow', onclick: () => sb.auth.signOut() }, h('div', { class: 'rmain' }, h('div', { class: 'rtitle neg', text: 'Terminar sessão' })))),
    hint('GPP · ' + VERSAO, 'center'));
  return out;
}
function abrirNovoInquilino() {
  const ant = contratoAtual();
  const nome = h('input', { class: 'ginput', type: 'text', maxlength: '80', autocapitalize: 'words', 'aria-label': 'Nome do inquilino', 'aria-required': 'true' });
  const renda = campoValor(ant ? ant.renda_base : 700, 'Renda mensal');
  const dia = h('input', { class: 'ginput num', type: 'text', inputmode: 'numeric', 'aria-label': 'Dia limite de pagamento', value: '1' });
  const ini = h('input', { class: 'ginput', type: 'date', 'aria-label': 'Início do contrato', 'aria-required': 'true' });
  const fim = h('input', { class: 'ginput', type: 'date', 'aria-label': 'Fim do contrato' });
  const cau = h('input', { class: 'ginput num', type: 'text', inputmode: 'decimal', 'aria-label': 'Caução (nº de rendas)', value: ant ? String(ant.caucao_n).replace('.', ',') : '2' });
  const aviso = h('p', { class: 'hint peq' });
  const verAviso = () => {
    aviso.textContent = ant && ini.value && (!ant.fim || ant.fim >= ini.value)
      ? 'O contrato de ' + (ant.inquilina || 'sem nome') + ' passa a terminar a ' + dataXL(addDia(ini.value, -1)) + '. Os registos dele ficam guardados.'
      : (ant ? 'Os registos de ' + (ant.inquilina || 'sem nome') + ' ficam guardados.' : '');
  };
  ini.addEventListener('change', verAviso); verAviso();
  let s;
  s = sheet('Novo inquilino', [
    group(grow('Nome', nome), grow('Renda mensal (€)', renda), grow('Dia limite', dia), grow('Início do contrato', ini), grow('Fim do contrato', fim), grow('Caução (nº de rendas)', cau)),
    aviso], async () => {
    if (!nome.value.trim()) return s.erro('Escreve o nome do inquilino.', nome);
    const r = parseNum(renda.value); if (!ok(r) || r < 0) return s.erro('Renda inválida.', renda);
    const dd = Math.round(parseNum(dia.value)); if (!ok(dd) || dd < 1 || dd > 31) return s.erro('O dia tem de ser entre 1 e 31.', dia);
    if (!ini.value) return s.erro('Indica o início do contrato.', ini);
    if (ant && ant.inicio && ini.value <= ant.inicio) return s.erro('O novo contrato tem de começar depois de ' + dataXL(ant.inicio) + ' (início do atual).', ini);
    if (fim.value && fim.value < ini.value) return s.erro('O fim tem de ser depois do início.', fim);
    const n = parseNum(cau.value); if (!ok(n) || n < 0) return s.erro('Caução inválida.', cau);
    if (ant && (!ant.fim || ant.fim >= ini.value)) await q(sb.from('arr_contratos').update({ fim: addDia(ini.value, -1) }).eq('id', ant.id));
    const novo = await q(sb.from('arr_contratos').insert({ inquilina: nome.value.trim(), renda_base: r, dia_limite: dd, inicio: ini.value, fim: fim.value || null, caucao_n: n }).select().single());
    S.contratoId = novo.id;
    await recarregar(); toast('Novo inquilino: ' + nome.value.trim());
  });
  nome.focus();
}
const addDia = (d, n) => { const [y, m, dd] = d.split('-').map(Number); return iso(new Date(y, m - 1, dd + n)); };
function abrirFixo(f) {
  const novo = !f, c = S.cfg;
  const tipos = c.tipos_fixos.slice();
  if (f && !tipos.includes(f.tipo)) tipos.push(f.tipo);
  const desde = h('input', { class: 'ginput', type: 'month', 'aria-label': 'Em vigor desde', 'aria-required': 'true', value: (f ? f.desde : mesAtual()).slice(0, 7) });
  const tipo = h('select', { class: 'ginput', 'aria-label': 'Custo fixo', 'aria-required': 'true' }, h('option', { value: '', text: 'Escolher…' }),
    tipos.map(t => h('option', { value: t, text: t, selected: f ? f.tipo === t : false })));
  const valor = campoValor(f ? f.valor : null, 'Valor');
  const per = escolha([['Mensal', 'Mensal'], ['Anual', 'Anual']], f ? f.periodicidade : 'Mensal', 'Periodicidade');
  const nota = h('input', { class: 'ginput', type: 'text', maxlength: '80', placeholder: 'Opcional', 'aria-label': 'Nota', value: f ? (f.nota || '') : '' });
  let s;
  s = sheet(novo ? 'Nova linha do histórico' : 'Editar linha', [
    group(grow('Em vigor desde', desde), grow('Custo fixo', tipo), grow('Valor (€)', valor), grow('Nota', nota)),
    group(h('div', { class: 'pad' }, per.el)),
    hint('Se pagas anual (IMI, seguro anual), escolhe «Anual» e põe o valor do ano: divide por 12 sozinho. Para corrigir um valor, muda esta linha; para um valor novo a partir de um mês, acrescenta outra.'),
    novo ? null : botaoApagar('Apagar linha', 'Apagar esta linha do histórico?', f.tipo + ' desde ' + mesXL(f.desde) + '. Os meses voltam a usar a linha anterior deste custo.', async () => {
      await q(sb.from('arr_fixos').delete().eq('id', f.id)); s.fechar(); await recarregar(); toast('Linha apagada');
    }, () => s)], async () => {
    if (!/^\d{4}-\d{2}$/.test(desde.value)) return s.erro('Indica o mês (ex.: janeiro 2027).', desde);
    if (!tipo.value) return s.erro('Escolhe o custo fixo.', tipo);
    let v = null;
    if (valor.value.trim()) { v = parseNum(valor.value); if (!ok(v) || v < 0) return s.erro('Valor inválido.', valor); }
    const payload = { desde: desde.value + '-01', tipo: tipo.value, valor: v, periodicidade: per.valor(), nota: nota.value.trim() || null };
    if (novo) await q(sb.from('arr_fixos').insert(payload)); else await q(sb.from('arr_fixos').update(payload).eq('id', f.id));
    await recarregar(); toast(novo ? 'Linha acrescentada' : 'Linha guardada');
  });
  if (novo) valor.focus();
}
// Mudar os nomes dos custos fixos ou das categorias (as linhas antigas mudam junto)
function abrirNomes(campo) {
  const atuais = S.cfg[campo].slice(), fixos = campo === 'tipos_fixos';
  const inputs = atuais.map((n, i) => h('input', { class: 'ginput', type: 'text', maxlength: '40', 'aria-label': (fixos ? 'Custo fixo ' : 'Categoria ') + (i + 1), value: n }));
  let s;
  s = sheet(fixos ? 'Nomes dos custos fixos' : 'Nomes das categorias', [
    group.apply(null, inputs.map((inp, i) => grow(String(i + 1), inp))),
    hint('Ao mudar um nome, ' + (fixos ? 'as linhas do histórico desse custo' : 'as despesas dessa categoria') + ' passam a usar o nome novo.')], async () => {
    const novos = inputs.map(i => i.value.trim());
    const vazioI = novos.findIndex(n => !n);
    if (vazioI >= 0) return s.erro('Nenhum nome pode ficar vazio.', inputs[vazioI]);
    if (new Set(novos.map(n => n.toLowerCase())).size !== novos.length) return s.erro('Há nomes repetidos.');
    await q(sb.from('arr_config').update({ [campo]: novos }).eq('owner', S.user.id));
    for (let i = 0; i < atuais.length; i++) {
      if (atuais[i] === novos[i]) continue;
      if (fixos) await q(sb.from('arr_fixos').update({ tipo: novos[i] }).eq('tipo', atuais[i]));
      else await q(sb.from('arr_despesas').update({ categoria: novos[i] }).eq('categoria', atuais[i]));
    }
    await recarregar(); toast('Nomes guardados');
  });
}
function escolha(opcoes, atual, rotulo, comPonto, aoMudar) {
  let valor = atual;
  const box = h('div', { class: 'chips', role: 'group', 'aria-label': rotulo });
  const btns = opcoes.map(([label, v]) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(v === valor),
    onclick: () => { valor = v; btns.forEach((b, i) => b.setAttribute('aria-pressed', String(opcoes[i][1] === valor))); if (aoMudar) aoMudar(valor); }
  }, label));
  box.append(...btns);
  return { el: box, valor: () => valor };
}

// ===================== Módulo «Como inquilino» (v6.0): o inverso do T1 =====================
// Eu sou o inquilino. Mesmas regras do T1: renda do mês M paga até ao dia 1 de M;
// faturas de M pagas via senhorio entram no Total a pagar de M+1. Faturas pagas diretamente só contam no custo da casa.
const I = { cfg: null, desp: [], meses: [], abertos: new Set() };
async function carregarInq() {
  const cfg = await q(sb.rpc('inq_garantir_config'));
  const res = await Promise.all([
    q(sb.from('inq_despesas').select('*').order('mes_ref').order('id')),
    q(sb.from('inq_meses').select('*').order('mes'))
  ]);
  I.cfg = Array.isArray(cfg) ? cfg[0] : cfg; I.desp = res[0] || []; I.meses = res[1] || [];
}
const iViaSenhorio = m => soma(I.desp.filter(d => d.via_senhorio && d.mes_ref === m), d => d.valor);
const iDireto = m => soma(I.desp.filter(d => !d.via_senhorio && d.mes_ref === m), d => d.valor);
const iFaturas = m => soma(I.desp.filter(d => d.mes_ref === m), d => d.valor);
const IEST = { pago: 'Pago', menos: 'Pago a menos', mais: 'Pago a mais', atraso: 'Em atraso', porpagar: 'Por pagar', isento: 'Isento' };
const ICLS = { pago: 'certo', menos: 'errado', mais: 'mais', atraso: 'atraso', porpagar: 'porvencer', isento: 'isento' };
const iEstado = (pago, aPagar, limite) => pago == null ? (aPagar === 0 ? 'isento' : hojeISO() > limite ? 'atraso' : 'porpagar')
  : Math.abs(pago - aPagar) < 0.005 ? 'pago' : pago < aPagar ? 'menos' : 'mais';
const iPorPreencher = () => !I.cfg || !(Number(I.cfg.renda_base) > 0) || !I.cfg.inicio || !I.cfg.fim;
function iLinhas() {
  const c = I.cfg, ini = c.inicio ? mesDe(c.inicio) : mesAtual(), hoje = hojeISO();
  const fim = c.fim ? mesDe(c.fim) : null;
  let n = 12;
  if (fim && fim >= ini) { n = 1; while (addMes(ini, n) <= fim) n++; }
  // Última renda: se o contrato acaba antes do dia em que começou (14 dez → 13 dez), é a do mês anterior ao fim
  const ultima = fim && fim >= ini ? (c.inicio && Number(c.fim.slice(8, 10)) < Number(c.inicio.slice(8, 10)) ? addMes(fim, -1) : fim) : addMes(ini, 11);
  // As faturas do último mês só se pagam no mês seguinte: mostra mais esse mês
  if (iViaSenhorio(addMes(ini, n - 1)) > 0) n++;
  const out = [];
  let devidoAcum = 0, pagoAcum = 0;
  for (let k = 0; k < n; k++) {
    const m = addMes(ini, k), reg = I.meses.find(x => x.mes === m) || null;
    const pct = reg ? Number(reg.pct) : (m > ultima ? 0 : 1), base = Number(c.renda_base) || 0, devida = r2(base * pct);
    const faturasAnt = iViaSenhorio(addMes(m, -1)), aPagar = r2(devida + faturasAnt);
    const pago = reg && reg.valor_pago != null ? Number(reg.valor_pago) : null;
    const limite = m.slice(0, 8) + pad2(Math.min(c.dia_limite, ultimoDia(m)));
    const estado = iEstado(pago, aPagar, limite);
    if (limite <= hoje) devidoAcum = r2(devidoAcum + aPagar);
    pagoAcum = r2(pagoAcum + (pago || 0));
    const direto = iDireto(m), custo = r2(devida + iFaturas(m));
    out.push({ m, reg, pct, base, devida, faturasAnt, aPagar, pago, data: reg ? reg.data_pagamento : null, limite, estado,
      dif: pago == null ? null : r2(pago - aPagar), direto, custo, divida: r2(devidoAcum - pagoAcum), notas: reg ? reg.notas : null });
  }
  return out;
}
function iTotais(L) {
  const hoje = hojeISO(), devido = soma(L.filter(x => x.limite <= hoje), x => x.aPagar), pago = soma(L, x => x.pago || 0);
  const rendas = soma(L, x => x.devida), faturas = soma(I.desp, d => d.valor), nRendas = L.filter(x => x.devida > 0).length;
  return { devido, pago, divida: r2(devido - pago), atraso: L.filter(x => x.estado === 'atraso').length, menos: L.filter(x => x.estado === 'menos').length,
    rendas, viaSenhorio: soma(I.desp.filter(d => d.via_senhorio), d => d.valor), direto: soma(I.desp.filter(d => !d.via_senhorio), d => d.valor),
    custo: r2(rendas + faturas), medio: nRendas ? r2((rendas + faturas) / nRendas) : 0 };
}
const iRegra = () => hint('Regra: a renda de cada mês paga-se até ao dia ' + (I.cfg ? I.cfg.dia_limite : 1) + ' desse mês. As faturas de um mês pagas através do senhorio (ex.: luz de julho) pagam-se no mês seguinte (agosto), junto com a renda. Total a pagar = renda do mês + faturas do mês anterior.', 'peq');
const fmtDivida = v => (v < -0.005 ? fmt(-v) + ' a meu favor' : fmtX(v));
const corDivida = v => (v > 0.005 ? 'neg' : v < -0.005 ? 'pos' : '');
function avisoConfig() {
  if (!iPorPreencher()) return null;
  const falta = [];
  if (!(Number(I.cfg.renda_base) > 0)) falta.push('renda');
  if (!I.cfg.inicio) falta.push('início do contrato');
  if (!I.cfg.fim) falta.push('fim do contrato');
  return h('div', { class: 'group pad aviso-cfg' }, h('p', { text: 'Por preencher na Config: ' + falta.join(', ') + '. Até lá os valores não são reais.' }),
    h('button', { type: 'button', class: 'btn primary', text: 'Abrir Config', onclick: () => irPara('config') }));
}

function viewIMensal() {
  if (!I.cfg) return carregando();
  const c = I.cfg, L = iLinhas(), T = iTotais(L), mA = mesAtual();
  const out = [h('h2', { class: 'xl-titulo', text: 'O que tenho a pagar — mês a mês' }),
    hint(c.imovel + (c.senhorio ? ' · Senhorio: ' + c.senhorio : '') + ' · ' + mesXL(L[0].m) + ' a ' + mesXL(L[L.length - 1].m) + '.'), avisoConfig()];
  const linhas = [];
  L.forEach(x => {
    const aberto = I.abertos.has(x.m), idDet = 'idet-' + x.m;
    const toggle = () => { const ja = I.abertos.has(x.m); I.abertos.clear(); if (!ja) I.abertos.add(x.m); render(); };   // um mês aberto de cada vez
    linhas.push(h('tr', { class: 'rs-linha' + (x.m === mA ? ' atual' : '') + (aberto ? ' aberto' : ''), onclick: toggle },
      h('th', { scope: 'row', class: 'esq b' }, h('button', { type: 'button', class: 'celbtn', 'aria-expanded': aberto ? 'true' : 'false', 'aria-controls': idDet,
        onclick: e => { e.stopPropagation(); toggle(); } }, h('span', { class: 'chev', 'aria-hidden': 'true', text: aberto ? '▾' : '▸' }), ' ' + mesXL(x.m))),
      h('td', { class: 'centro b e-' + ICLS[x.estado], text: IEST[x.estado] }),
      h('td', { class: 'b', text: fmtX(x.aPagar) }),
      h('td', { class: corDivida(x.divida), text: x.limite > hojeISO() ? '' : fmtX(x.divida) })));   // meses futuros: ainda nada em dívida
    if (aberto) {
      const it = (t, v, cls, inp) => h('div', { class: 'det-item' + (inp ? ' in' : '') }, h('dt', { text: t }), h('dd', { class: 'num ' + (cls || ''), text: v === '' ? '—' : v }));
      linhas.push(h('tr', { class: 'rs-det', id: idDet }, h('td', { colspan: '4' },
        h('dl', { class: 'det' },
          it('Renda devida', fmtX(x.devida)), x.pct !== 1 ? it('% renda', fmtPct(x.pct), '', true) : null,
          it('Faturas de ' + nomeMesCurto(addMes(x.m, -1)), fmtX(x.faturasAnt)), it('Total a pagar', fmtX(x.aPagar), 'b'),
          it('Data limite', dataXL(x.limite)), it('Valor pago', x.pago == null ? '' : fmtX(x.pago), '', true), it('Data do pagamento', dataXL(x.data), '', true),
          it('Estado', IEST[x.estado], 'e-' + ICLS[x.estado]), x.dif != null ? it('Diferença', fmtDif(x.dif), x.dif < -0.005 ? 'neg b' : '') : null,
          x.direto ? it('Faturas pagas diretamente', fmtX(x.direto)) : null, it('Custo da casa no mês', fmtX(x.custo)),
          it('Em dívida (até hoje)', fmtDivida(x.divida), corDivida(x.divida)), x.notas ? it('Notas', x.notas, '', true) : null),
        h('button', { type: 'button', class: 'btn primary', text: 'Registar pagamento de ' + nomeMesCurto(x.m), onclick: () => abrirIMes(x) }))));
    }
  });
  out.push(h('div', { class: 'group xl-wrap largo', role: 'region', 'aria-label': 'Resumo mensal' },
    h('table', { class: 'xl resumo inq' }, h('caption', { class: 'sr-only', text: 'Resumo mensal' }),
      h('thead', null, h('tr', null, ['Mês', 'Estado', 'Total a pagar', 'Em dívida'].map(t => h('th', { scope: 'col', text: t })))),
      h('tbody', null, linhas),
      h('tfoot', null, h('tr', null, h('th', { scope: 'row', text: 'TOTAL' }), h('td', null), h('td', { text: fmtX(soma(L, x => x.aPagar)) }), h('td', { class: corDivida(T.divida), text: fmtX(T.divida) }))))));
  out.push(hint('Toca num mês para ver o pormenor e registar o que pagaste. «Em dívida» = o que já devia ter pago até hoje menos o que paguei.'), iRegra());
  const caucaoFalta = r2((Number(c.renda_base) || 0) * (Number(c.caucao_n) || 0) - (Number(c.caucao_paga) || 0));
  out.push(h('h3', { class: 'xl-titulo sub', text: 'Totais do contrato' }), h('div', { class: 'kpis largo' },
    kpi('Devido até hoje', fmt(T.devido)),
    kpi('Total pago', fmt(T.pago)),
    kpi(T.divida < -0.005 ? 'Pago a mais' : 'Em dívida', fmt(Math.abs(T.divida)), corDivida(T.divida) === 'neg' ? 'mal' : T.devido > 0 ? 'ok' : ''),
    kpi('Meses em atraso', String(T.atraso), T.atraso ? 'mal' : ''),
    kpi('Meses pagos a menos', String(T.menos), T.menos ? 'mal' : ''),
    kpi('Total de rendas', fmt(T.rendas)),
    kpi('Faturas via senhorio', fmt(T.viaSenhorio)),
    kpi('Faturas pagas diretamente', fmt(T.direto)),
    kpi('Custo total da casa', fmt(T.custo)),
    kpi('Custo médio por mês', fmt(T.medio)),
    kpi('Caução em falta', fmtX(caucaoFalta), caucaoFalta > 0.005 ? 'mal' : '')));
  return out;
}
function abrirIMes(x) {
  const c = I.cfg;
  const pct = h('input', { class: 'ginput num', type: 'text', inputmode: 'numeric', 'aria-label': '% renda', value: String(Math.round(x.pct * 1000) / 10).replace('.', ',') });
  const pago = campoValor(x.pago, 'Valor pago');
  const data = h('input', { class: 'ginput', type: 'date', 'aria-label': 'Data do pagamento', value: x.data || '' });
  const notas = h('input', { class: 'ginput', type: 'text', maxlength: '120', placeholder: 'Opcional', 'aria-label': 'Notas', value: x.notas || '' });
  const vTotal = h('span', { class: 'gval num strong' }), vEstado = h('span', { class: 'gval' }), vDif = h('span', { class: 'gval num' });
  const lerPct = () => { const n = parseNum(pct.value); return ok(n) ? n / 100 : null; };
  function calc() {
    const p = lerPct(), tot = p == null ? null : r2(r2(x.base * p) + x.faturasAnt), r = pago.value.trim() ? parseNum(pago.value) : null;
    vTotal.textContent = tot == null ? '—' : fmtX(tot);
    if (tot == null || (r != null && !ok(r))) { vEstado.textContent = '—'; vDif.textContent = ''; return; }
    const e = iEstado(r, tot, x.limite);
    vEstado.textContent = IEST[e]; vEstado.className = 'gval b e-txt-' + ICLS[e];
    vDif.textContent = r == null ? '' : fmtDif(r2(r - tot));
  }
  const preencher = h('button', { type: 'button', class: 'chip', text: 'Paguei o total', onclick: () => { calc(); const p = lerPct(); if (p != null) pago.value = toInput(r2(r2(x.base * p) + x.faturasAnt)); calc(); } });
  [pct, pago].forEach(i => i.addEventListener('input', calc));
  calc();
  let s;
  s = sheet(cap(mesMin(x.m)), [
    group(grow('Valor pago (€)', pago), h('div', { class: 'pad chips' }, preencher), grow('Data', data), grow('Notas', notas)),
    group(kv('Renda', fmt(x.base)), grow('% renda', pct), kv('Faturas de ' + nomeMesCurto(addMes(x.m, -1)), fmtX(x.faturasAnt)), grow('Total a pagar', vTotal), kv('Data limite', dataXL(x.limite)), grow('Estado', vEstado), grow('Diferença', vDif)),
    iRegra()
  ], async () => {
    const p = lerPct();
    if (p == null || p < 0 || p > 5) return s.erro('A % da renda tem de ser um número entre 0 e 500.', pct);
    let r = null;
    if (pago.value.trim()) { r = parseNum(pago.value); if (!ok(r) || r < 0) return s.erro('Valor pago inválido.', pago); }
    const d = data.value || (r != null ? hojeISO() : null), n = notas.value.trim() || null;
    const payload = { pct: p, valor_pago: r, data_pagamento: d, notas: n }, vazioReg = p === 1 && r == null && !d && !n;
    if (x.reg) {
      if (vazioReg) await q(sb.from('inq_meses').delete().eq('mes', x.m).eq('owner', S.user.id));
      else await q(sb.from('inq_meses').update(payload).eq('mes', x.m).eq('owner', S.user.id));
    } else if (!vazioReg) await q(sb.from('inq_meses').insert(Object.assign({ mes: x.m }, payload)));
    await recarregar();
    const y = iLinhas().find(z => z.m === x.m);
    toast(cap(nomeMesCurto(x.m)) + ': ' + (y ? IEST[y.estado] + (y.dif != null && Math.abs(y.dif) >= 0.005 ? ' (' + fmtDif(y.dif) + ')' : '') : 'guardado'));
  });
  if (x.pago == null) pago.focus();
}

function viewIDespesas() {
  if (!I.cfg) return carregando();
  const out = [h('h2', { class: 'xl-titulo', text: 'Faturas da casa' }),
    hint('Uma linha por fatura, no mês a que diz respeito (a luz de julho vai para julho). «Via senhorio» = ele paga e eu pago-lhe no mês seguinte com a renda. «Direto» = pago eu ao fornecedor.')];
  if (!I.desp.length) { out.push(vazio('Ainda não registaste faturas (luz, água, gás, internet…).', 'Adicionar fatura', () => abrirIDespesa(null))); return out; }
  const cols = [
    { t: 'Mês', v: x => mesXL(x.mes_ref), cls: 'esq b' },
    { t: 'Fatura', v: x => x.categoria + (x.descricao ? ' · ' + x.descricao : ''), cls: 'esq notas' },
    { t: 'Valor', v: x => fmt(x.valor) },
    { t: 'Como pago', v: x => (x.via_senhorio ? 'Senhorio, ' + mesXL(addMes(x.mes_ref, 1)) : 'Direto'), cls: 'esq' }];
  const ord = I.desp.slice().sort((a, b) => (a.mes_ref < b.mes_ref ? -1 : a.mes_ref > b.mes_ref ? 1 : a.id - b.id));
  out.push(folha('Folha Despesas', cols, ord, ['TOTAL', null, { v: fmt(soma(I.desp, d => d.valor)) }, null], d => abrirIDespesa(d), d => mesXL(d.mes_ref) + ', editar ' + (d.descricao || d.categoria)));
  out.push(h('button', { type: 'button', class: 'btn ghost', text: 'Adicionar fatura', onclick: () => abrirIDespesa(null) }));
  return out;
}
function abrirIDespesa(d) {
  const novo = !d, c = I.cfg, cats = c.categorias.slice();
  if (d && !cats.includes(d.categoria)) cats.push(d.categoria);
  const valor = h('input', { class: 'valorin', type: 'text', inputmode: 'decimal', placeholder: '0,00', 'aria-label': 'Valor', 'aria-required': 'true', value: d ? toInput(d.valor) : '' });
  const cat = h('select', { class: 'ginput', 'aria-label': 'Categoria', 'aria-required': 'true' }, h('option', { value: '', text: 'Escolher…' }),
    cats.map(k => h('option', { value: k, text: k, selected: d ? d.categoria === k : false })));
  const desc = h('input', { class: 'ginput', type: 'text', maxlength: '120', autocapitalize: 'sentences', placeholder: 'Ex.: Fatura EDP', 'aria-label': 'Descrição', value: d ? (d.descricao || '') : '' });
  const notas = h('input', { class: 'ginput', type: 'text', maxlength: '120', placeholder: 'Opcional', 'aria-label': 'Notas', value: d ? (d.notas || '') : '' });
  const mA = mesAtual(), meses = iLinhas().map(x => x.m);
  [addMes(mA, -1), mA].concat(d ? [d.mes_ref] : []).forEach(m => { if (!meses.includes(m)) meses.push(m); });
  meses.sort();
  const mesEl = h('select', { class: 'ginput', 'aria-label': 'Mês a que diz respeito' }, meses.map(m => h('option', { value: m, text: mesXL(m) })));
  mesEl.value = d ? d.mes_ref : addMes(mA, -1);
  const dataPg = h('input', { class: 'ginput', type: 'date', 'aria-label': 'Data em que paguei', value: d ? (d.data_pagamento || '') : '' });
  const linhaData = grow('Data em que paguei', dataPg);
  let via = d ? !!d.via_senhorio : true;
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Como pago esta fatura?' }), vVia = h('p', { class: 'hint peq' });
  function desenhar() {
    chips.replaceChildren(...[['Via senhorio', true], ['Pago direto', false]].map(([t, v]) =>
      h('button', { type: 'button', class: 'chip', 'aria-pressed': via === v ? 'true' : 'false', text: t, onclick: () => { via = v; desenhar(); } })));
    vVia.textContent = via ? 'Entra no Total a pagar de ' + mesXL(addMes(mesEl.value, 1)) + ', junto com a renda.' : 'Pagaste ao fornecedor: só conta no custo da casa de ' + mesXL(mesEl.value) + '.';
    linhaData.hidden = via;
  }
  mesEl.addEventListener('change', desenhar);
  desenhar();
  let s;
  s = sheet(novo ? 'Nova fatura' : 'Editar fatura', [valor, h('div', { class: 'split', text: 'fatura de ' + c.imovel }),
    group(grow('Categoria', cat), grow('Mês a que diz respeito', mesEl), grow('Descrição', desc), grow('Notas', notas)),
    glabel('Como pago esta fatura?', 'h3'), h('div', { class: 'pad' }, chips), vVia, group(linhaData),
    novo ? null : botaoApagar('Apagar fatura', 'Apagar esta fatura?', fmt(d.valor) + ' · ' + d.categoria + ' · ' + mesXL(d.mes_ref) + '.', async () => {
      await q(sb.from('inq_despesas').delete().eq('id', d.id)); s.fechar(); await recarregar(); toast('Fatura apagada');
    }, () => s)], async () => {
    const v = validarValor(s, valor); if (v === null) return false;
    if (!cat.value) return s.erro('Escolhe a categoria.', cat);
    const payload = { mes_ref: mesEl.value, categoria: cat.value, descricao: desc.value.trim() || null, valor: v, via_senhorio: via,
      data_pagamento: via ? null : (dataPg.value || null), notas: notas.value.trim() || null };
    if (novo) await q(sb.from('inq_despesas').insert(payload)); else await q(sb.from('inq_despesas').update(payload).eq('id', d.id));
    await recarregar(); toast('Fatura de ' + mesXL(mesEl.value) + (via ? ': pago em ' + mesXL(addMes(mesEl.value, 1)) : ' guardada'));
  });
  if (novo) valor.focus();
}

function campoICfg(rotulo, campo, tipo, aoMudar) {
  const v = I.cfg[campo], vazioPerm = ['caucao_paga'];
  const props = { class: 'ginput', 'aria-label': rotulo, value: v == null ? '' : tipo === 'eur' ? toInput(v) : tipo === 'num' ? String(v).replace('.', ',') : String(v) };
  if (tipo === 'eur') Object.assign(props, { type: 'text', inputmode: 'decimal', placeholder: '0,00', class: 'ginput num' });
  else if (tipo === 'num') Object.assign(props, { type: 'text', inputmode: 'decimal', class: 'ginput num' });
  else if (tipo === 'date') props.type = 'date';
  else Object.assign(props, { type: 'text', maxlength: campo === 'iban' ? '40' : '80', autocapitalize: campo === 'iban' ? 'characters' : 'words', placeholder: 'Por preencher' });
  const inp = h('input', props);
  const falta = (campo === 'renda_base' && !(Number(v) > 0)) || ((campo === 'inicio' || campo === 'fim' || campo === 'senhorio') && !v);
  inp.addEventListener('change', async () => {
    const t = inp.value.trim();
    let val;
    if (tipo === 'eur' || tipo === 'num') {
      if (!t) { if (vazioPerm.includes(campo)) val = null; else { inp.setAttribute('aria-invalid', 'true'); return toast('Este campo não pode ficar vazio.', true); } }
      else { val = parseNum(t); if (!ok(val) || val < 0) { inp.setAttribute('aria-invalid', 'true'); return toast(rotulo + ': número inválido.', true); } }
      if (campo === 'dia_limite') { val = Math.round(val); if (val < 1 || val > 31) { inp.setAttribute('aria-invalid', 'true'); return toast('O dia tem de ser entre 1 e 31.', true); } }
    } else if (tipo === 'date') val = t || null;
    else { val = t || null; if (campo === 'imovel' && !val) { inp.setAttribute('aria-invalid', 'true'); return toast('O imóvel precisa de nome.', true); } }
    try {
      await q(sb.from('inq_config').update({ [campo]: val, atualizado_em: new Date().toISOString() }).eq('owner', S.user.id));
      I.cfg[campo] = val; inp.removeAttribute('aria-invalid'); toast('Guardado');
      if (aoMudar) aoMudar();
    } catch (e) { inp.setAttribute('aria-invalid', 'true'); erro(e); }
  });
  return h('div', { class: 'grow in' + (falta ? ' falta' : '') }, h('label', { class: 'glab', text: rotulo + (falta ? ' · por preencher' : '') }), inp);
}
function viewIConfig() {
  if (!I.cfg) return carregando();
  const c = I.cfg, caucao = h('span', { class: 'gval num strong' });
  const atualizar = () => { caucao.textContent = fmtX(r2((Number(I.cfg.renda_base) || 0) * (Number(I.cfg.caucao_n) || 0))); };
  atualizar();
  return [h('h2', { class: 'xl-titulo', text: 'Configuração do meu arrendamento' }),
    hint('Amarelo = preencher ou editar. Guarda sozinho ao sair do campo.'),
    group(
      campoICfg('Casa', 'imovel', 'txt'),
      campoICfg('Senhorio', 'senhorio', 'txt'),
      campoICfg('IBAN do senhorio', 'iban', 'txt'),
      campoICfg('Renda mensal', 'renda_base', 'eur', atualizar),
      campoICfg('Dia limite de pagamento', 'dia_limite', 'num'),
      campoICfg('Início do contrato', 'inicio', 'date'),
      campoICfg('Fim do contrato', 'fim', 'date'),
      campoICfg('Caução (nº de rendas)', 'caucao_n', 'num', atualizar),
      grow('Caução devida', caucao),
      campoICfg('Caução paga', 'caucao_paga', 'eur'),
      campoICfg('Data em que paguei a caução', 'caucao_data', 'date')),
    hint('A caução não conta como custo: é dinheiro meu que o senhorio devolve no fim. A folha Mensal vai do mês de início ao mês do fim do contrato (sem datas: 12 meses a partir deste).'),
    glabel('Categorias de faturas'),
    lista(c.categorias.map(k => h('div', { class: 'lrow', text: k }))),
    h('div', { class: 'linha-acoes' }, h('button', { type: 'button', class: 'link b', text: 'Mudar nomes das categorias', onclick: abrirINomes })),
    hint('GPP · ' + VERSAO, 'center')];
}
function abrirINomes() {
  const atuais = I.cfg.categorias.slice();
  const inputs = atuais.map((n, i) => h('input', { class: 'ginput', type: 'text', maxlength: '40', 'aria-label': 'Categoria ' + (i + 1), value: n }));
  let s;
  s = sheet('Nomes das categorias', [group.apply(null, inputs.map((inp, i) => grow(String(i + 1), inp))),
    hint('Ao mudar um nome, as faturas dessa categoria passam a usar o nome novo.')], async () => {
    const novos = inputs.map(i => i.value.trim()), vi = novos.findIndex(n => !n);
    if (vi >= 0) return s.erro('Nenhum nome pode ficar vazio.', inputs[vi]);
    if (new Set(novos.map(n => n.toLowerCase())).size !== novos.length) return s.erro('Há nomes repetidos.');
    await q(sb.from('inq_config').update({ categorias: novos }).eq('owner', S.user.id));
    for (let i = 0; i < atuais.length; i++) if (atuais[i] !== novos[i]) await q(sb.from('inq_despesas').update({ categoria: novos[i] }).eq('categoria', atuais[i]));
    await recarregar(); toast('Nomes guardados');
  });
}
function resumoInq() {
  if (!I.cfg) return { linha: 'A carregar…', estado: null };
  if (iPorPreencher()) return { linha: 'Por configurar', estado: null };
  const T = iTotais(iLinhas());
  if (T.divida > 0.005) return { linha: 'Em dívida ' + fmt(T.divida), estado: T.atraso ? 'Em atraso' : 'Por pagar', ok: false };
  return { linha: T.divida < -0.005 ? 'A meu favor ' + fmt(-T.divida) : 'Tudo pago', estado: 'Em dia', ok: true };
}
function iProximoMes() {
  const L = iLinhas(), mA = mesAtual();
  return L.find(x => x.m <= mA && x.pago == null && x.aPagar > 0) || L.find(x => x.m >= mA && x.pago == null && x.aPagar > 0) || L.find(x => x.m === mA) || L[0];
}

// ===================== Módulos simples (v6.1): Débitos diretos · Notas · Lista de compras =====================
// Um ecrã cada (sem separadores). Débitos: deb_diretos. Notas e compras: tabelas da v4.0.
const X = { deb: null, notas: null, compras: null, hab: null };
async function carregarExtras() {
  const res = await Promise.allSettled([
    q(sb.from('deb_diretos').select('*').order('dia', { nullsFirst: false }).order('id')),
    q(sb.from('notas').select('*').order('atualizada_em', { ascending: false })),
    q(sb.from('compras').select('*').order('criada_em')),
    carregarHab()
  ]);
  ['deb', 'notas', 'compras'].forEach((k, i) => { if (res[i].status === 'fulfilled') X[k] = res[i].value || []; else { if (!X[k]) X[k] = []; erro(res[i].reason); } });
  if (res[3].status === 'fulfilled') X.hab = res[3].value; else erro(res[3].reason);
}

// ---------- Débitos diretos ----------
const PERIODOS = { Mensal: 1, Trimestral: 3, Semestral: 6, Anual: 12 };
const debMes = d => r2(Number(d.valor) / (PERIODOS[d.periodicidade] || 1));
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function quandoDeb(d) {
  const dia = d.dia ? 'dia ' + d.dia : '';
  if (d.periodicidade === 'Mensal') return dia ? 'Todos os meses, ' + dia : 'Todos os meses';
  return d.periodicidade + (d.mes ? ', ' + (dia ? dia + ' de ' : '') + MESES_CURTOS[d.mes - 1] : dia ? ', ' + dia : '');
}
// Vista: lista (o que tenho) ou calendário corrido (quando sai cada um). Fica lembrada neste aparelho.
let debVista = null;
const debVistaAtual = () => debVista || (debVista = lsGet('gpp.debVista') === 'lista' ? 'lista' : 'calendario');
function escolherVistaDeb() {
  const v = debVistaAtual();
  return h('div', { class: 'seg deb-vista', role: 'group', 'aria-label': 'Vista dos débitos' },
    [['calendario', 'Calendário'], ['lista', 'Lista']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': v === k ? 'true' : 'false', text: t,
      onclick: () => { debVista = k; lsSet('gpp.debVista', k); render(); } })));
}
function viewDebitos() {
  if (!X.deb) return carregando();
  const out = [h('h2', { class: 'xl-titulo', text: 'Os meus débitos diretos' })];
  if (!X.deb.length) {
    out.push(hint('Débitos pessoais fora das casas (Spotify, Claude, ginásio…).'), vazio('Ainda não registaste débitos diretos.', 'Adicionar débito', () => abrirDebito(null)));
    return out;
  }
  out.push(escolherVistaDeb());
  if (debVistaAtual() === 'calendario') return out.concat(calendarioDeb());
  out.push(hint('Débitos pessoais fora das casas (Spotify, Claude, ginásio…). Toca num para editar.'));
  const ord = X.deb.slice().sort((a, b) => (b.ativo - a.ativo) || ((a.dia || 99) - (b.dia || 99)) || a.nome.localeCompare(b.nome));
  out.push(lista(ord.map(d => h('button', { type: 'button', class: 'lrow' + (d.ativo ? '' : ' pausado'), onclick: () => abrirDebito(d) },
    h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: d.nome }),
      h('div', { class: 'rsub', text: (d.ativo ? '' : 'Pausado · ') + quandoDeb(d) + (d.conta ? ' · ' + d.conta : '') })),
    h('div', { class: 'rvals' }, h('div', { class: 'rval num', text: fmt(d.valor) }),
      d.periodicidade !== 'Mensal' ? h('div', { class: 'rsub num', text: fmt(debMes(d)) + '/mês' }) : null)))));
  out.push(h('button', { type: 'button', class: 'btn ghost', text: 'Adicionar débito', onclick: () => abrirDebito(null) }));
  // Totais no fim
  const ativos = X.deb.filter(d => d.ativo), mes = soma(ativos, debMes);
  const contas = {};
  ativos.forEach(d => { const c = (d.conta || '').trim() || 'Conta por indicar'; contas[c] = r2((contas[c] || 0) + debMes(d)); });
  out.push(h('h3', { class: 'xl-titulo sub', text: 'Totais' }), h('div', { class: 'kpis largo' },
    kpi('Por mês', fmt(mes)), kpi('Por ano', fmt(r2(mes * 12))), kpi('Débitos ativos', String(ativos.length)),
    Object.keys(contas).sort().map(c => kpi('Sai de ' + c, fmt(contas[c]) + '/mês'))));
  if (ativos.some(d => d.periodicidade !== 'Mensal')) out.push(hint('Os débitos trimestrais, semestrais e anuais contam pela parte de cada mês (ex.: 120 € por ano = 10 €/mês).', 'peq'));
  return out;
}
// ---------- Calendário corrido dos débitos (v7.1) ----------
// Do mês atual para a frente, 12 meses seguidos. Cada mês é uma linha compacta (nº de débitos e total) que abre
// com os débitos por dia. Regras: mensal = todos os meses; trimestral/semestral/anual repetem a partir do «Mês do débito».
// Dia 31 num mês de 30 dias (ou fevereiro) passa para o último dia do mês. Sem dia: fica no fim do mês, «dia por indicar».
const CAL_MESES = 12;
const calAbertos = new Set();
let calAbertosIni = false;
const DIAS_SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function debNoMes(d, m) {
  const passo = PERIODOS[d.periodicidade] || 1;
  if (passo > 1) {
    if (!d.mes) return null;
    const mo = Number(m.slice(5, 7));
    if (((mo - d.mes) % passo + passo) % passo !== 0) return null;
  }
  if (!d.dia) return { d, data: null };
  return { d, data: m.slice(0, 8) + pad2(Math.min(d.dia, ultimoDia(m))) };
}
function calendarioDebMeses(deb, ini, n) {
  const ativos = deb.filter(x => x.ativo);
  const meses = [];
  for (let i = 0; i < n; i++) {
    const m = addMes(ini, i);
    const itens = ativos.map(x => debNoMes(x, m)).filter(Boolean)
      .sort((a, b) => (a.data || '9') < (b.data || '9') ? -1 : (a.data || '9') > (b.data || '9') ? 1 : a.d.nome.localeCompare(b.d.nome));
    meses.push({ m, itens, total: soma(itens, o => Number(o.d.valor)) });
  }
  return meses;
}
function calendarioDeb() {
  const hoje = hojeISO(), mA = mesAtual();
  const meses = calendarioDebMeses(X.deb, mA, CAL_MESES);
  if (!calAbertosIni) { calAbertos.add(mA); calAbertosIni = true; }
  const out = [hint('Os próximos 12 meses, mês a mês. Toca num mês para ver os dias; toca num débito para o editar.')];
  const blocos = meses.map(M => {
    const aberto = calAbertos.has(M.m), id = 'cal-' + M.m;
    const porSair = M.m === mA ? M.itens.filter(o => !o.data || o.data >= hoje) : M.itens;
    const sub = M.itens.length ? M.itens.length + (M.itens.length === 1 ? ' débito' : ' débitos') +
      (M.m === mA && porSair.length < M.itens.length ? (porSair.length ? ' · ainda saem ' + fmt(soma(porSair, o => Number(o.d.valor))) : ' · já saíram todos') : '') : 'Nenhum débito';
    const cab = h('button', { type: 'button', class: 'lrow dc-mes' + (M.m === mA ? ' atual' : ''), 'aria-expanded': aberto ? 'true' : 'false', 'aria-controls': id,
      onclick: () => { if (calAbertos.has(M.m)) calAbertos.delete(M.m); else calAbertos.add(M.m); render(); } },
      h('span', { class: 'chev', 'aria-hidden': 'true', text: aberto ? '▾' : '▸' }),
      h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: nomeMes(M.m) + (M.m === mA ? ' · este mês' : '') }), h('div', { class: 'rsub', text: sub })),
      h('div', { class: 'rvals' }, h('div', { class: 'rval num', text: fmt(M.total) })));
    const corpo = aberto && M.itens.length ? h('ul', { class: 'dc-dias', id, role: 'list' }, M.itens.map(o => {
      const saiu = o.data && o.data < hoje, ehHoje = o.data === hoje;
      const dt = o.data ? new Date(Number(o.data.slice(0, 4)), Number(o.data.slice(5, 7)) - 1, Number(o.data.slice(8, 10))) : null;
      const ajustado = o.data && o.d.dia && Number(o.data.slice(8, 10)) !== o.d.dia;
      const sub2 = [ehHoje ? 'Hoje' : saiu ? 'Já saiu' : null, o.d.periodicidade !== 'Mensal' ? o.d.periodicidade : null, o.d.conta || null,
        ajustado ? 'dia ' + o.d.dia + ' passa para o último dia do mês' : null, o.data ? null : 'Dia por indicar'].filter(Boolean).join(' · ');
      return h('li', null, h('button', { type: 'button', class: 'lrow dc-item' + (saiu ? ' saiu' : '') + (ehHoje ? ' hoje' : ''), onclick: () => abrirDebito(o.d) },
        h('div', { class: 'dc-dia' }, h('b', { class: 'num', text: o.data ? String(Number(o.data.slice(8, 10))) : '?' }), h('span', { text: dt ? DIAS_SEM[dt.getDay()] : '' })),
        h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: o.d.nome }), sub2 ? h('div', { class: 'rsub', text: sub2 }) : null),
        h('div', { class: 'rvals' }, h('div', { class: 'rval num', text: fmt(o.d.valor) }))));
    })) : null;
    return h('li', { class: 'dc-bloco' + (aberto ? ' aberto' : '') }, cab, corpo);
  });
  out.push(h('ul', { class: 'group dcal', role: 'list', 'aria-label': 'Calendário dos débitos' }, blocos));
  const semMes = X.deb.filter(x => x.ativo && x.periodicidade !== 'Mensal' && !x.mes);
  if (semMes.length) out.push(h('p', { class: 'hint warn' }, 'Fora do calendário por não terem mês: ' + semMes.map(x => x.nome).join(', ') + '. ',
    h('button', { type: 'button', class: 'linkbtn', text: 'Indicar o mês de ' + semMes[0].nome, onclick: () => abrirDebito(semMes[0]) })));
  out.push(h('button', { type: 'button', class: 'btn ghost', text: 'Adicionar débito', onclick: () => abrirDebito(null) }));
  // Totais no fim
  const futuros = [].concat(...meses.map(M => M.itens)).filter(o => o.data && o.data >= hoje);
  const prox = futuros[0];
  const dataTxt = o => o.data === hoje ? 'hoje' : Number(o.data.slice(8, 10)) + ' ' + MESES_CURTOS[Number(o.data.slice(5, 7)) - 1];
  const lim30 = iso(new Date(Date.now() + 30 * 864e5));
  const mesA = meses[0], aindaMes = mesA.itens.filter(o => !o.data || o.data >= hoje);
  out.push(h('h3', { class: 'xl-titulo sub', text: 'Totais' }), h('div', { class: 'kpis largo' },
    kpi('Próximo débito', prox ? prox.d.nome + ' · ' + dataTxt(prox) : '—', 'quebra'),
    kpi('Ainda sai este mês', fmt(soma(aindaMes, o => Number(o.d.valor)))),
    kpi('Próximos 30 dias', fmt(soma(futuros.filter(o => o.data <= lim30), o => Number(o.d.valor)))),
    kpi('Próximos 12 meses', fmt(soma(meses, M => M.total)))));
  return out;
}
function abrirDebito(d) {
  const novo = !d;
  const valor = h('input', { class: 'valorin', type: 'text', inputmode: 'decimal', placeholder: '0,00', 'aria-label': 'Valor', 'aria-required': 'true', value: d ? toInput(d.valor) : '' });
  const nome = h('input', { class: 'ginput', type: 'text', maxlength: '80', autocapitalize: 'sentences', placeholder: 'Ex.: Spotify', 'aria-label': 'Nome', 'aria-required': 'true', value: d ? d.nome : '' });
  const dia = h('input', { class: 'ginput num', type: 'text', inputmode: 'numeric', placeholder: '1 a 31', 'aria-label': 'Dia do débito', value: d && d.dia ? String(d.dia) : '' });
  const mesEl = h('select', { class: 'ginput', 'aria-label': 'Mês do débito' }, h('option', { value: '', text: '—' }), MESES_CURTOS.map((m, i) => h('option', { value: String(i + 1), text: m })));
  mesEl.value = d && d.mes ? String(d.mes) : '';
  const usadas = [...new Set(X.deb.map(x => (x.conta || '').trim()).filter(Boolean))].sort();
  const dl = 'contas-' + (++uid);
  const conta = h('input', { class: 'ginput', type: 'text', maxlength: '60', autocapitalize: 'words', placeholder: 'Ex.: CGD, Revolut', 'aria-label': 'Conta bancária', list: dl, value: d ? (d.conta || '') : '' });
  const notas = h('input', { class: 'ginput', type: 'text', maxlength: '200', placeholder: 'Opcional', 'aria-label': 'Observações', value: d ? (d.notas || '') : '' });
  const ativo = h('input', { type: 'checkbox', class: 'switch', role: 'switch', 'aria-label': 'Ativo', checked: d ? !!d.ativo : true });
  let per = d ? d.periodicidade : 'Mensal';
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Periodicidade' }), linhaMes = grow('Mês do débito', mesEl);
  function desenhar() {
    chips.replaceChildren(...Object.keys(PERIODOS).map(p => h('button', { type: 'button', class: 'chip', 'aria-pressed': per === p ? 'true' : 'false', text: p, onclick: () => { per = p; desenhar(); } })));
    linhaMes.hidden = per === 'Mensal';
  }
  desenhar();
  let s;
  s = sheet(novo ? 'Novo débito direto' : 'Editar débito', [valor, h('div', { class: 'split', text: 'débito direto' }),
    group(grow('Nome', nome), grow('Conta bancária', conta), grow('Observações', notas)),
    h('datalist', { id: dl }, usadas.map(c => h('option', { value: c }))),
    glabel('De quanto em quanto tempo?', 'h3'), h('div', { class: 'pad' }, chips),
    group(grow('Dia do débito', dia), linhaMes, grow('Ativo', ativo)),
    novo ? null : botaoApagar('Apagar débito', 'Apagar este débito?', d.nome + ' · ' + fmt(d.valor) + '.', async () => {
      await q(sb.from('deb_diretos').delete().eq('id', d.id)); s.fechar(); X.deb = X.deb.filter(y => y.id !== d.id); render(); toast('Débito apagado');
    }, () => s)], async () => {
    const v = validarValor(s, valor); if (v === null) return false;
    const n = nome.value.trim(); if (!n) return s.erro('Escreve o nome (ex.: Spotify).', nome);
    let di = null;
    if (dia.value.trim()) { di = Number(dia.value.trim()); if (!Number.isInteger(di) || di < 1 || di > 31) return s.erro('O dia tem de ser entre 1 e 31.', dia); }
    const payload = { nome: n, valor: v, periodicidade: per, dia: di, mes: per === 'Mensal' || !mesEl.value ? null : Number(mesEl.value),
      conta: conta.value.trim() || null, notas: notas.value.trim() || null, ativo: ativo.checked };
    if (novo) await q(sb.from('deb_diretos').insert(payload)); else await q(sb.from('deb_diretos').update(payload).eq('id', d.id));
    X.deb = (await q(sb.from('deb_diretos').select('*').order('id'))) || [];
    render(); toast(n + ' guardado');
  });
  if (novo) valor.focus();
}
function resumoDeb() {
  if (!X.deb) return { linha: 'A carregar…', estado: null };
  const ativos = X.deb.filter(d => d.ativo);
  if (!ativos.length) return { linha: 'Nenhum registado', estado: null };
  return { linha: fmt(soma(ativos, debMes)) + ' por mês', estado: ativos.length + (ativos.length === 1 ? ' débito' : ' débitos'), ok: true };
}

// ---------- Notas / ideias ----------
const dataCurta = t => new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short' }).format(new Date(t)).replace('.', '');
const primeiraLinha = n => (n.corpo || '').split('\n').find(l => l.trim()) || '';
function viewNotas() {
  if (!X.notas) return carregando();
  const out = [h('h2', { class: 'xl-titulo', text: 'Notas e ideias' })];
  if (!X.notas.length) { out.push(vazio('Ainda não tens notas. Escreve a primeira ideia.', 'Nova nota', () => abrirNota(null))); return out; }
  out.push(lista(X.notas.map(n => h('button', { type: 'button', class: 'lrow', onclick: () => abrirNota(n) },
    h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: n.titulo || primeiraLinha(n) || 'Sem título' }),
      h('div', { class: 'rsub', text: dataCurta(n.atualizada_em) + (n.titulo && primeiraLinha(n) ? ' · ' + primeiraLinha(n) : '') }))))));
  out.push(h('button', { type: 'button', class: 'btn ghost', text: 'Nova nota', onclick: () => abrirNota(null) }));
  out.push(hint(X.notas.length + (X.notas.length === 1 ? ' nota' : ' notas') + ', a mais recente primeiro.', 'center'));
  return out;
}
function abrirNota(n) {
  const novo = !n;
  const tit = h('input', { class: 'nota-titulo', type: 'text', maxlength: '120', autocapitalize: 'sentences', placeholder: 'Título (opcional)', 'aria-label': 'Título', value: n ? n.titulo : '' });
  const corpo = h('textarea', { class: 'nota-txt', maxlength: '20000', autocapitalize: 'sentences', rows: '10', placeholder: 'Escreve a nota ou ideia…', 'aria-label': 'Texto' });
  corpo.value = n ? n.corpo : '';
  let s;
  s = sheet(novo ? 'Nova nota' : 'Nota', [tit, corpo,
    novo ? null : botaoApagar('Apagar nota', 'Apagar esta nota?', '«' + (n.titulo || primeiraLinha(n) || 'Sem título') + '» desaparece de vez.', async () => {
      await q(sb.from('notas').delete().eq('id', n.id)); s.fechar(); X.notas = X.notas.filter(y => y.id !== n.id); render(); toast('Nota apagada');
    }, () => s)], async () => {
    const t = tit.value.trim(), c = corpo.value.replace(/\s+$/, '');
    if (!t && !c.trim()) return s.erro('A nota está vazia.', corpo);
    if (novo) await q(sb.from('notas').insert({ titulo: t, corpo: c }));
    else await q(sb.from('notas').update({ titulo: t, corpo: c }).eq('id', n.id));
    X.notas = (await q(sb.from('notas').select('*').order('atualizada_em', { ascending: false }))) || [];
    render(); toast('Nota guardada');
  });
  if (novo) corpo.focus();
}
function resumoNotas() {
  if (!X.notas) return { linha: 'A carregar…', estado: null };
  if (!X.notas.length) return { linha: 'Sem notas', estado: null };
  return { linha: X.notas.length + (X.notas.length === 1 ? ' nota' : ' notas'), estado: null };
}

// ---------- Hábitos (v7.5) ----------
// Um registo por dia: cada refeição (bem, mal ou por registar), treinei e suplementos. As marcas vêm do widget «Ano em Quadradinhos» do iPhone
// (hab_sincronizar) e qualquer dia se corrige aqui (hab_guardar). Num dia mudado nos dois lados fica a alteração mais recente.
let habMes = null;   // mês à vista ('AAAA-MM-01')
const REFEICOES = [['pequeno_almoco', 'Pequeno-almoço'], ['almoco', 'Almoço'], ['lanche', 'Lanche'], ['jantar', 'Jantar']];   // true = bem, false = mal, null = por registar
const habVazio = dia => ({ dia, pequeno_almoco: null, almoco: null, lanche: null, jantar: null, comeu: false, treinou: false, tomados: [], lista: [], todos: false });
const habDia = dia => X.hab.dias[dia] || habVazio(dia);
const habIgual = (a, b) => { const f = t => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''); return f(a) === f(b); };
const habTomou = (d, nome) => d.tomados.some(t => habIgual(t, nome));
const habLista = d => (d.lista.length ? d.lista : X.hab.lista);          // a lista desse dia; sem ela, a atual
const habRegistou = v => v === true || v === false;
const habContam = d => REFEICOES.filter(([k]) => k !== 'pequeno_almoco' || habRegistou(d[k]));   // o pequeno-almoço é opcional: só conta nos dias em que é registado
const habGrau = d => { const r = habContam(d); return Math.floor(4 * r.filter(([k]) => d[k] === true).length / r.length); };   // que parte foi boa: 0 a 4, 4 = todas
const habMarca = d => ({ grau: habGrau(d), treinou: d.treinou, todos: d.todos });
async function carregarHab() {
  const [cfg, dias] = await Promise.all([
    q(sb.from('hab_config').select('*')),
    q(sb.from('hab_dias').select('*').gte('dia', (new Date().getFullYear() - 1) + '-01-01').order('dia'))   // este ano e o anterior
  ]);
  const o = {};
  (dias || []).forEach(d => { if (d.comeu && !REFEICOES.some(([k]) => habRegistou(d[k]))) d.almoco = d.lanche = d.jantar = true; o[d.dia] = d; });   // «comi bem» da v7.2: era sobre estas três
  return { dias: o, lista: cfg && cfg[0] ? cfg[0].lista : [], widgetEm: cfg && cfg[0] ? cfg[0].widget_em : null };
}
async function gravarHab(d, lista) {
  const r = await q(sb.rpc('hab_guardar', { p_dia: d.dia, p_pequeno_almoco: d.pequeno_almoco, p_almoco: d.almoco, p_lanche: d.lanche, p_jantar: d.jantar, p_treinou: d.treinou, p_tomados: d.tomados, p_lista: lista }));
  return Array.isArray(r) ? r[0] : r;
}
async function guardarHab(d) { X.hab.dias[d.dia] = await gravarHab(d, habLista(d)); }
// Um dia como no widget: verde = refeições boas (cheio quando foram todas), laranja = treinei, os dois = cortado na diagonal, risca azul = todos os suplementos
function svgEl(tag, at) { const e = document.createElementNS(SVGNS, tag); Object.keys(at).forEach(k => e.setAttribute(k, at[k])); return e; }
function pecasHab(marca, x, y, c, futuro) {
  const n = v => Math.round(v * 100) / 100, g = c * 0.08, out = [], verde = { class: 'hb-comi', 'fill-opacity': [0, 0.3, 0.5, 0.75, 1][marca.grau] };
  if (marca.grau && marca.treinou) {
    out.push(svgEl('polygon', Object.assign({ points: [[x, y + g], [x, y + c], [x + c - g, y + c]].map(p => p.map(n).join()).join(' ') }, verde)),
      svgEl('polygon', { class: 'hb-treino', points: [[x + g, y], [x + c, y], [x + c, y + c - g]].map(p => p.map(n).join()).join(' ') }));
  } else out.push(svgEl('rect', Object.assign({ x: n(x), y: n(y), width: n(c), height: n(c) }, marca.grau ? verde : { class: marca.treinou ? 'hb-treino' : futuro ? 'hb-fut' : 'hb-vazio' })));
  if (marca.todos) { const i = c * 0.11; out.push(svgEl('line', { class: 'hb-supl', x1: n(x + i), y1: n(y + i), x2: n(x + c - i), y2: n(y + c - i), 'stroke-width': n(c * 0.3) })); }
  return out;
}
function diasDoAno(ano) { const out = []; for (let d = new Date(ano, 0, 1); d.getFullYear() === ano; d.setDate(d.getDate() + 1)) out.push(iso(d)); return out; }
function contasHab(dias) {
  const c = { bem: 0, mal: 0, treinos: 0, todos: 0, ref: {} };
  REFEICOES.forEach(([k]) => { c.ref[k] = { bem: 0, mal: 0 }; });
  dias.forEach(x => { const d = X.hab.dias[x]; if (!d) return; REFEICOES.forEach(([k]) => { if (!habRegistou(d[k])) return; const q1 = d[k] ? 'bem' : 'mal'; c[q1]++; c.ref[k][q1]++; }); if (d.treinou) c.treinos++; if (d.todos) c.todos++; });
  return c;
}
const nDias = n => n + (n === 1 ? ' dia' : ' dias');
const pctBem = r => (r.bem + r.mal ? Math.round(r.bem / (r.bem + r.mal) * 100) : null);
// Os últimos 30 dias, refeição a refeição, e qual é a mais fraca (só com 5 registos ou mais em cada uma; o pequeno-almoço entra se os tiver)
function refeicoesHab() {
  const dias = [], x = new Date(); for (let i = 0; i < 30; i++) { dias.push(iso(x)); x.setDate(x.getDate() - 1); }
  const c = contasHab(dias).ref, com = REFEICOES.map(([k, nome]) => ({ k, nome, r: c[k], p: pctBem(c[k]) })), prontas = com.filter(m => m.r.bem + m.r.mal >= 5);
  let diz = 'Com 5 registos de almoço, lanche e jantar, digo-te qual é o mais fraco.';
  if (com.every(m => m.k === 'pequeno_almoco' || prontas.includes(m))) {
    const ord = prontas.slice().sort((a, b) => a.p - b.p), pior = ord[0], melhor = ord[ord.length - 1];
    diz = melhor.p - pior.p < 10 ? 'As refeições andam ao mesmo nível.' : 'Ponto fraco: ' + pior.nome.toLowerCase() + ', ' + pior.p + '% bem. O melhor é o ' + melhor.nome.toLowerCase() + ', ' + melhor.p + '%.';
  }
  return h('div', { class: 'cartao hb-cartao' }, h('p', { class: 'hb-diz', text: diz }), com.map(m => h('div', { class: 'hb-ref' },
    h('div', { class: 'hb-ref-t' }, h('span', { class: 'rtitle', text: m.nome }), h('span', { class: 'num', text: m.p === null ? 'Sem registos' : m.p + '% bem' })),
    h('div', { class: 'hb-barra', 'aria-hidden': 'true' }, m.p === null ? null : [h('i', { class: 'bem', style: 'flex-grow:' + m.r.bem }), h('i', { class: 'mal', style: 'flex-grow:' + m.r.mal })]),
    m.p === null ? null : h('div', { class: 'hb-ref-n', text: m.r.bem + ' bem, ' + m.r.mal + ' mal' }))));
}
function anoHab(ano) {
  const COLS = 25, c = 10, p = 12.5, dias = diasDoAno(ano), hoje = hojeISO(), linhas = Math.ceil(dias.length / COLS), k = contasHab(dias);
  const s = svgEl('svg', { class: 'hb-ano', viewBox: '-1 -1 ' + (COLS * p - 0.5) + ' ' + (linhas * p - 0.5), role: 'img',
    'aria-label': ano + ': ' + k.bem + (k.bem === 1 ? ' refeição boa, ' : ' refeições boas, ') + k.treinos + (k.treinos === 1 ? ' treino' : ' treinos') + ', ' + nDias(k.todos) + ' com todos os suplementos' });
  dias.forEach((d, i) => {
    const x = (i % COLS) * p, y = Math.floor(i / COLS) * p;
    pecasHab(habMarca(habDia(d)), x, y, c, d > hoje).forEach(e => s.append(e));
    if (d === hoje) s.append(svgEl('rect', { class: 'hb-hoje', x: x - 0.4, y: y - 0.4, width: c + 0.8, height: c + 0.8 }));
  });
  return s;
}
function mesHab(m) {
  const hoje = hojeISO(), n = ultimoDia(m), vazias = (new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).getDay() + 6) % 7, cels = [];
  for (let i = 0; i < vazias; i++) cels.push(h('span', { 'aria-hidden': 'true' }));
  for (let i = 1; i <= n; i++) {
    const dia = m.slice(0, 8) + pad2(i), d = habDia(dia), futuro = dia > hoje, L = habLista(d), t = L.filter(x => habTomou(d, x)).length;
    const diz = REFEICOES.map(([k, nome]) => habRegistou(d[k]) && nome.toLowerCase() + (d[k] ? ' bem' : ' mal')).concat([d.treinou && 'treinei', t && t + ' de ' + L.length + ' suplementos']).filter(Boolean).join(', ') || 'nada marcado';
    const s = svgEl('svg', { viewBox: '0 0 10 10', 'aria-hidden': 'true' });
    pecasHab(habMarca(d), 0, 0, 10, futuro).forEach(e => s.append(e));
    cels.push(h('button', { type: 'button', class: 'hb-dia' + (dia === hoje ? ' hoje' : ''), disabled: futuro, 'aria-current': dia === hoje ? 'date' : null,
      'aria-label': i + ' de ' + mesMin(m).replace(/ \d+$/, '') + ': ' + (futuro ? 'ainda não chegou' : diz), onclick: () => abrirDiaHab(dia) }, h('span', { class: 'num', text: String(i) }), s));
  }
  return h('div', { class: 'hb-mes' }, h('div', { class: 'hb-sem', 'aria-hidden': 'true' }, ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map(x => h('span', { text: x }))), h('div', { class: 'hb-grelha' }, cels));
}
// Uma linha com visto, como na lista de compras: um toque marca, outro tira
function linhaHab(rotulo, feito, mudar) {
  return h('button', { type: 'button', class: 'lrow hb-linha', role: 'checkbox', 'aria-checked': String(feito), onclick: mudar },
    h('span', { class: 'visto' + (feito ? ' on' : ''), 'aria-hidden': 'true' }, feito ? icon(ICONS.visto) : null), h('span', { class: 'rmain rtitle', text: rotulo }));
}
// Uma refeição: bem ou mal; tocar outra vez no mesmo volta a «por registar»
function linhaRefeicao(d, k, nome, mudou) {
  const b = (valor, texto) => h('button', { type: 'button', class: valor ? 'bem' : 'mal', 'aria-pressed': String(d[k] === valor), 'aria-label': nome + ': ' + texto.toLowerCase(), onclick: () => mudou(Object.assign({}, d, { [k]: d[k] === valor ? null : valor })) }, texto);
  return h('div', { class: 'lrow hb-linha hb-refeicao' }, h('span', { class: 'rmain rtitle', text: nome }), h('span', { class: 'hb-bm' }, b(true, 'Bem'), b(false, 'Mal')));
}
function linhasHab(d, mudou) {
  const troca = nome => { const tinha = habTomou(d, nome); return Object.assign({}, d, { tomados: tinha ? d.tomados.filter(t => !habIgual(t, nome)) : d.tomados.concat(nome) }); };
  return REFEICOES.map(([k, nome]) => linhaRefeicao(d, k, nome, mudou)).concat([linhaHab('Treinei', d.treinou, () => mudou(Object.assign({}, d, { treinou: !d.treinou })))],
    habLista(d).map(nome => linhaHab(nome, habTomou(d, nome), () => mudou(troca(nome)))));
}
let habAGuardar = Promise.resolve();
function marcarHoje(d) {   // mostra logo; se não gravar, volta atrás
  const antes = X.hab.dias[d.dia], L = habLista(d);
  const novo = X.hab.dias[d.dia] = Object.assign({}, d, { lista: L, todos: L.length > 0 && L.every(x => habTomou(d, x)) });
  render();
  habAGuardar = habAGuardar.then(async () => {
    try { const r = await gravarHab(novo, L); if (X.hab.dias[d.dia] === novo) X.hab.dias[d.dia] = r; }
    catch (e) { if (X.hab.dias[d.dia] === novo) { if (antes) X.hab.dias[d.dia] = antes; else delete X.hab.dias[d.dia]; render(); } erro(e); }
  });
}
function mudarMesHab(n) { habMes = addMes(habMes, n); render(); const b = document.querySelector('.hb-nav button:' + (n < 0 ? 'first-of-type' : 'last-of-type')); if (b && !b.disabled) b.focus(); }
function viewHabitos() {
  if (!X.hab) return carregando();
  if (!habMes) habMes = mesAtual();
  const hoje = hojeISO(), d = habDia(hoje), ano = Number(habMes.slice(0, 4)), k = contasHab(diasDoAno(ano)), minimo = (new Date().getFullYear() - 1) + '-01-01';
  const seg = new Date(); seg.setDate(seg.getDate() - (seg.getDay() + 6) % 7);
  const semana = []; for (let i = 0; i < 7; i++) { semana.push(iso(seg)); seg.setDate(seg.getDate() + 1); }
  const amostra = m => { const s = svgEl('svg', { viewBox: '0 0 10 10', 'aria-hidden': 'true' }); pecasHab(m, 0, 0, 10, false).forEach(e => s.append(e)); return s; };
  const legenda = [[[1, 2, 3, 4].map(grau => ({ grau })), 'De algumas a todas as refeições boas'], [[{ grau: 0, treinou: true }], 'Treinei'], [[{ grau: 4, treinou: true }], 'Comi bem e treinei'], [[{ grau: 0, todos: true }], 'Todos os suplementos']].map(([ms, t]) => h('li', null, ms.map(amostra), t));
  return [
    h('h2', { class: 'xl-titulo', text: 'Hoje, ' + Number(hoje.slice(8)) + ' de ' + mesMin(mesAtual()).replace(/ \d+$/, '') }),
    h('div', { class: 'hb-lista' }, group(linhasHab(d, marcarHoje))),
    X.hab.lista.length ? null : hint('A lista de suplementos aparece depois do primeiro «Guardar» no widget.'),
    h('h2', { class: 'xl-titulo sub', text: 'As refeições, últimos 30 dias' }), refeicoesHab(),
    h('h2', { class: 'xl-titulo sub', text: 'O ano de ' + ano }),
    h('div', { class: 'cartao hb-cartao' }, anoHab(ano), h('ul', { class: 'hb-legenda', role: 'list' }, legenda)),
    h('div', { class: 'hb-nav' },
      h('button', { type: 'button', 'aria-label': 'Mês anterior', disabled: habMes <= minimo, onclick: () => mudarMesHab(-1) }, '‹'),
      h('h2', { class: 'xl-titulo sub', 'aria-live': 'polite', text: nomeMes(habMes) }),
      h('button', { type: 'button', 'aria-label': 'Mês seguinte', disabled: habMes >= mesAtual(), onclick: () => mudarMesHab(1) }, '›')),
    h('div', { class: 'cartao hb-cartao' }, mesHab(habMes)),
    hint('Toca num dia para o corrigir.'),
    h('h3', { class: 'xl-titulo sub', text: 'Totais de ' + ano }), h('div', { class: 'kpis largo' },
      kpi('Refeições boas', pctBem(k) === null ? '–' : pctBem(k) + '%'), kpi('Treinos', String(k.treinos)), kpi('Todos os suplementos', nDias(k.todos)), kpi('Treinos esta semana', String(contasHab(semana).treinos))),
    hint('As marcas do widget chegam aqui quando carregas em «Guardar» no widget. ' + (X.hab.widgetEm ? 'Último envio: ' + new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(X.hab.widgetEm)) + '.' : 'Ainda não houve nenhum envio.'), 'peq')
  ].filter(Boolean);
}
function abrirDiaHab(dia) {
  let d = Object.assign({}, habDia(dia));
  const caixa = h('div', { class: 'group' });
  const botoes = () => Array.from(caixa.querySelectorAll('button'));
  const desenhar = foco => { caixa.replaceChildren(...linhasHab(d, novo => { const i = botoes().indexOf(document.activeElement); d = novo; desenhar(i); })); const b = botoes()[foco]; if (b) b.focus(); };
  desenhar(-1);
  const dt = new Date(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8)));
  sheet(cap(new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' }).format(dt).replace('-feira', '')), [caixa], async () => { await guardarHab(d); render(); toast('Dia guardado'); });
}
function resumoHab() {
  if (!X.hab) return { linha: 'A carregar…', estado: null };
  const d = habDia(hojeISO()), L = habLista(d), feitos = REFEICOES.filter(([k]) => habRegistou(d[k])).length + (d.treinou ? 1 : 0) + L.filter(x => habTomou(d, x)).length, total = habContam(d).length + 1 + L.length;
  return { linha: 'Hoje: ' + feitos + ' de ' + total, estado: feitos === total ? 'Dia registado' : null, ok: true };
}

// ---------- Lista de compras ----------
function linhaCompra(x) {
  return h('div', { class: 'lrow' + (x.comprado ? ' feita' : '') },
    h('button', { type: 'button', class: 'visto' + (x.comprado ? ' on' : ''), role: 'checkbox', 'aria-checked': String(!!x.comprado),
      'aria-label': (x.comprado ? 'Comprado: ' : 'Marcar como comprado: ') + x.nome, onclick: () => alternarCompra(x) }, x.comprado ? icon(ICONS.visto) : null),
    h('button', { type: 'button', class: 'rmain linkrow', onclick: () => abrirCompra(x) },
      h('div', { class: 'rtitle', text: x.nome }), x.quantidade ? h('div', { class: 'rsub', text: x.quantidade }) : null));
}
async function alternarCompra(x) {
  try {
    const v = !x.comprado;
    await q(sb.from('compras').update({ comprado: v }).eq('id', x.id));
    x.comprado = v; render(); toast(v ? 'Comprado · ' + x.nome : 'Voltou à lista');
  } catch (e) { erro(e); }
}
function abrirCompra(x) {
  const nome = h('input', { class: 'ginput', type: 'text', maxlength: '80', autocapitalize: 'sentences', 'aria-label': 'Artigo', 'aria-required': 'true', value: x.nome });
  const qtd = h('input', { class: 'ginput', type: 'text', maxlength: '20', 'aria-label': 'Quantidade', placeholder: 'Ex.: 2 ou 1 kg', value: x.quantidade || '' });
  let s;
  s = sheet('Artigo', [group(grow('Artigo', nome), grow('Quantidade', qtd)),
    botaoApagar('Apagar artigo', 'Apagar este artigo?', '«' + x.nome + '» sai da lista.', async () => {
      await q(sb.from('compras').delete().eq('id', x.id)); s.fechar(); X.compras = X.compras.filter(y => y.id !== x.id); render(); toast('Artigo apagado');
    }, () => s)], async () => {
    const n = nome.value.trim(); if (!n) return s.erro('Escreve o artigo.', nome);
    const novo = { nome: n, quantidade: qtd.value.trim() || null };
    await q(sb.from('compras').update(novo).eq('id', x.id)); Object.assign(x, novo); render(); toast('Guardado');
  });
}
function viewCompras() {
  if (!X.compras) return carregando();
  const abertas = X.compras.filter(x => !x.comprado), feitas = X.compras.filter(x => x.comprado);
  const nome = h('input', { id: 'nova-compra', class: 'campo', type: 'text', maxlength: '80', autocapitalize: 'sentences', enterkeyhint: 'done', placeholder: 'Adicionar artigo', 'aria-label': 'Artigo' });
  const qtd = h('input', { class: 'campo', type: 'text', maxlength: '20', placeholder: 'Qtd.', 'aria-label': 'Quantidade' });
  const btn = h('button', { type: 'submit', class: 'btn-preto largo', text: 'Adicionar' });
  const form = h('form', { class: 'form-lista', onsubmit: async e => {
    e.preventDefault();
    const n = nome.value.trim();
    if (!n) { nome.focus(); return; }
    btn.disabled = true;
    try {
      const r = await q(sb.from('compras').insert({ nome: n.slice(0, 80), quantidade: qtd.value.trim() || null }).select());
      X.compras.push(Array.isArray(r) ? r[0] : r);
      render(); toast('Na lista · ' + n);
      const c = document.getElementById('nova-compra'); if (c) c.focus();
    } catch (er) { erro(er); btn.disabled = false; }
  } }, h('div', { class: 'form-compra' }, nome, qtd), btn);
  const out = [form, glabel('Por comprar' + (abertas.length ? ' (' + abertas.length + ')' : ''))];
  out.push(abertas.length ? lista(abertas.map(linhaCompra)) : hint(feitas.length ? 'Já tens tudo.' : 'A lista está vazia. Escreve um artigo acima.'));
  if (feitas.length) {
    out.push(glabel('Comprado (' + feitas.length + ')'), lista(feitas.map(linhaCompra)),
      h('button', { type: 'button', class: 'btn ghost', text: 'Limpar comprados', onclick: limparComprados }));
  }
  return out;
}
async function limparComprados() {
  const feitas = X.compras.filter(x => x.comprado);
  if (!feitas.length) return;
  if (!(await confirmar('Limpar os comprados?', feitas.length + (feitas.length === 1 ? ' artigo comprado sai' : ' artigos comprados saem') + ' da lista.', 'Limpar'))) return;
  try {
    await q(sb.from('compras').delete().eq('comprado', true));
    X.compras = X.compras.filter(x => !x.comprado); render(); toast('Lista limpa');
  } catch (e) { erro(e); }
}
function resumoCompras() {
  if (!X.compras) return { linha: 'A carregar…', estado: null };
  const n = X.compras.filter(x => !x.comprado).length;
  return { linha: n ? n + (n === 1 ? ' artigo por comprar' : ' artigos por comprar') : 'Lista vazia', estado: null };
}

// ===================== Início: escolher o que abrir =====================
// Cada módulo é um botão quadrado (cantos redondos, como os ícones do iPhone). Para acrescentar outro, junta-o a MODULOS.
const MODULOS = [
  { id: 't1', nome: () => (S.cfg ? S.cfg.imovel.replace(/\s*\(.*$/, '') : 'T1 Esmoriz'), icone: 'casa', cor: 'm-laranja', resumo: resumoT1 },
  { id: 'inq', nome: () => 'Como inquilino', icone: 'chave', cor: 'm-azul', resumo: resumoInq },
  { id: 'deb', nome: () => 'Débitos diretos', icone: 'cartao', cor: 'm-roxo', resumo: resumoDeb, view: viewDebitos, novo: () => X.deb && abrirDebito(null), rotulo: 'Novo débito direto' },
  { id: 'notas', nome: () => 'Notas e ideias', icone: 'nota', cor: 'm-amarelo', resumo: resumoNotas, view: viewNotas, novo: () => X.notas && abrirNota(null), rotulo: 'Nova nota' },
  { id: 'hab', nome: () => 'Hábitos', icone: 'habitos', cor: 'm-verde', resumo: resumoHab, view: viewHabitos, novo: () => X.hab && abrirDiaHab(hojeISO()), rotulo: 'Editar o dia de hoje' },
  { id: 'compras', nome: () => 'Lista de compras', icone: 'saco', cor: 'm-verde', resumo: resumoCompras, view: viewCompras, novo: () => { const c = document.getElementById('nova-compra'); if (c) c.focus(); }, rotulo: 'Novo artigo' }
];
function resumoT1() {
  if (!S.cfg) return { linha: 'A carregar…', estado: null };
  const T = totaisMensal(linhasMensal());
  return { linha: 'Resultado ' + fmt(T.res), estado: T.ganhar == null ? null : T.ganhar ? 'A ganhar' : 'A perder', ok: T.ganhar };
}
function viewInicio() {
  return [h('div', { class: 'modulos', role: 'list' }, MODULOS.map(md => {
    const r = md.resumo();
    return h('div', { role: 'listitem' }, h('button', { type: 'button', class: 'modulo ' + md.cor, onclick: () => abrirModulo(md.id) },
      h('span', { class: 'mod-ico' }, icon(ICONS[md.icone])),
      h('span', { class: 'mod-nome', text: md.nome() }),
      h('span', { class: 'mod-sub num', text: r.linha }),
      r.estado ? h('span', { class: 'mod-estado ' + (r.ok ? 'ok' : 'mal'), text: r.estado }) : null));
  }))];
}
function abrirModulo(id) { S.modulo = id; S.tab = 'mensal'; window.scrollTo(0, 0); render(); }
function voltarInicio() { S.modulo = null; window.scrollTo(0, 0); render(); }

// ===================== Estrutura: 3 separadores, como as folhas do Excel =====================
const TABS = ['mensal', 'despesas', 'config'];
const TITULOS = { mensal: 'Mensal', despesas: 'Despesas', config: 'Config' };
function irPara(t) { S.tab = t; window.scrollTo(0, 0); render(); }
function proximoMesEmFalta() {
  const L = linhasMensal(), mA = mesAtual();
  return L.find(x => x.m <= mA && x.rec == null && x.devida > 0) || L.find(x => x.m >= mA && x.rec == null && x.devida > 0) || L.find(x => x.m === mA) || L[0];
}
function render() {
  if (!S.user || S.bloqueado) return;
  if (!S.modulo) {
    const header = h('header', { class: 'top' }, h('div', { class: 'toprow' }, h('h1', { text: 'Início' })));
    app.replaceChildren(header, h('main', { 'aria-busy': S.loading ? 'true' : 'false' }, viewInicio()));
    return;
  }
  const md = MODULOS.find(m => m.id === S.modulo);
  if (md && md.view) {   // módulo simples: um só ecrã, sem separadores
    const header = h('header', { class: 'top' },
      h('button', { type: 'button', class: 'voltar-inicio', onclick: voltarInicio }, h('span', { 'aria-hidden': 'true', text: '‹' }), ' Início'),
      h('div', { class: 'toprow' }, h('h1', { text: md.nome() }),
        h('div', { class: 'acts' }, h('button', { class: 'addbtn', type: 'button', text: '+', 'aria-label': md.rotulo, onclick: md.novo }))));
    app.replaceChildren(header, h('main', { class: 'simples', 'aria-busy': S.loading ? 'true' : 'false' }, md.view()));
    return;
  }
  const inq = S.modulo === 'inq';
  const views = inq ? { mensal: viewIMensal, despesas: viewIDespesas, config: viewIConfig } : { mensal: viewMensal, despesas: viewDespesas, config: viewConfig };
  const acoes = inq ? { mensal: () => I.cfg && abrirIMes(iProximoMes()), despesas: () => I.cfg && abrirIDespesa(null), config: null }
    : { mensal: () => S.cfg && abrirMes(proximoMesEmFalta()), despesas: () => S.cfg && abrirDespesa(null), config: () => S.cfg && abrirFixo(null) };
  const rotulos = inq ? { mensal: 'Registar pagamento', despesas: 'Nova fatura' } : { mensal: 'Registar pagamento', despesas: 'Nova despesa', config: 'Nova linha de custo fixo' };
  const titulo = inq ? 'Como inquilino' : S.cfg ? S.cfg.imovel.replace(/\s*\(.*$/, '') : 'GPP';
  const header = h('header', { class: 'top' },
    h('button', { type: 'button', class: 'voltar-inicio', onclick: voltarInicio }, h('span', { 'aria-hidden': 'true', text: '‹' }), ' Início'),
    h('div', { class: 'toprow' }, h('h1', { text: titulo }),
      acoes[S.tab] ? h('div', { class: 'acts' }, h('button', { class: 'addbtn', type: 'button', text: '+', 'aria-label': rotulos[S.tab], onclick: acoes[S.tab] })) : null));
  const main = h('main', { 'aria-busy': S.loading ? 'true' : 'false' }, views[S.tab]());
  const tabbar = h('nav', { class: 'tabbar tres', 'aria-label': 'Folhas' }, TABS.map(t => {
    const on = S.tab === t;
    return h('button', { type: 'button', class: 'tab' + (on ? ' on' : ''), 'aria-current': on ? 'page' : null, onclick: () => irPara(t) },
      icon(ICONS[t]), h('span', { text: TITULOS[t] }));
  }));
  app.replaceChildren(header, main, tabbar);
}

// ===================== PIN (bloqueio do ecrã) =====================
// O PIN fica só neste dispositivo (PBKDF2 com sal, nunca sai do iPhone). Não substitui o login:
// 5 tentativas erradas terminam a sessão e obrigam a entrar com email e palavra-passe.
const PIN = { chave: 'gpp.pin.v1', falhas: 'gpp.pin.falhas', max: 5, foraMs: 60000 };
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
const lsDel = k => { try { localStorage.removeItem(k); } catch (e) { /* sem armazenamento */ } };
const b64 = buf => btoa(String.fromCharCode.apply(null, new Uint8Array(buf)));
async function hashPin(pin, sal) {
  const salt = Uint8Array.from(atob(sal), c => c.charCodeAt(0));
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt, iterations: 150000, hash: 'SHA-256' }, k, 256));
}
const pinPossivel = () => !!(window.crypto && crypto.subtle && lsSet('gpp.teste', '1'));
function pinDe(uid) { try { const p = JSON.parse(lsGet(PIN.chave) || 'null'); return p && p.user === uid ? p : null; } catch (e) { return null; } }
async function gravarPin(uid, pin) {
  const sal = b64(crypto.getRandomValues(new Uint8Array(16)));
  lsSet(PIN.chave, JSON.stringify({ user: uid, sal: sal, hash: await hashPin(pin, sal) }));
  lsDel(PIN.falhas);
}
const pinObvio = p => /^(\d)\1{3}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);
let teclasPin = null;

// modo: 'criar' (pede 2x) · 'abrir' · 'atual' (antes de mudar o PIN)
function ecraPin(modo, uid, aoAcabar, aoCancelar) {
  document.querySelectorAll('dialog').forEach(d => d.remove());
  document.body.classList.remove('noscroll');
  if (teclasPin) document.removeEventListener('keydown', teclasPin);
  let digitos = '', primeiro = null, ocupado = false;
  const titulo = h('h1', { id: 'pin-t' });
  const sub = h('p', { class: 'pin-sub' });
  const pontos = h('div', { class: 'pin-pontos', 'aria-hidden': 'true' }, [0, 1, 2, 3].map(() => h('i')));
  const estado = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  const msg = h('p', { class: 'pin-erro', role: 'alert' });
  const sair = fn => () => { document.removeEventListener('keydown', teclasPin); teclasPin = null; fn(); };
  const textos = () => {
    if (modo === 'criar') {
      titulo.textContent = primeiro ? 'Confirma o PIN' : 'Cria um PIN';
      sub.textContent = primeiro ? 'Escreve o mesmo PIN outra vez.' : '4 dígitos para abrir a app neste iPhone. Não uses o PIN do cartão.';
    } else {
      titulo.textContent = modo === 'atual' ? 'PIN atual' : 'GPP Dashboard';
      sub.textContent = modo === 'atual' ? 'Escreve o PIN atual para o mudares.' : 'Escreve o teu PIN.';
    }
  };
  const desenhar = () => {
    [...pontos.children].forEach((p, i) => p.classList.toggle('on', i < digitos.length));
    estado.textContent = digitos.length + ' de 4 dígitos';
  };
  const falhou = t => { msg.textContent = t; pontos.classList.add('erro'); digitos = ''; desenhar(); };
  async function completo() {
    ocupado = true;
    try {
      if (modo === 'criar') {
        if (!primeiro) {
          if (pinObvio(digitos)) return falhou('PIN demasiado óbvio. Escolhe outro.');
          primeiro = digitos; digitos = ''; msg.textContent = ''; pontos.classList.remove('erro'); textos(); desenhar(); return;
        }
        if (digitos !== primeiro) { primeiro = null; textos(); return falhou('Os PINs não coincidem. Começa de novo.'); }
        await gravarPin(uid, digitos);
        return sair(aoAcabar)();
      }
      const p = pinDe(uid);
      if (p && await hashPin(digitos, p.sal) === p.hash) { lsDel(PIN.falhas); return sair(aoAcabar)(); }
      const n = (parseInt(lsGet(PIN.falhas) || '0', 10) || 0) + 1;
      if (!p || n >= PIN.max) {
        lsDel(PIN.falhas); lsDel(PIN.chave);
        S.avisoLogin = 'Demasiadas tentativas erradas. Entra com o email e a palavra-passe e cria um PIN novo.';
        document.removeEventListener('keydown', teclasPin); teclasPin = null;
        await sb.auth.signOut();
        return;
      }
      lsSet(PIN.falhas, String(n));
      const resta = PIN.max - n;
      falhou('PIN errado. ' + (resta === 1 ? 'Última tentativa antes de terminar a sessão.' : 'Faltam ' + resta + ' tentativas.'));
    } finally { ocupado = false; }
  }
  const premir = n => {
    if (ocupado || digitos.length >= 4) return;
    if (!digitos) pontos.classList.remove('erro');
    digitos += n; desenhar();
    if (digitos.length === 4) completo();
  };
  const apagar = () => { if (!ocupado) { digitos = digitos.slice(0, -1); desenhar(); } };
  const tecla = (t, fn, cls, aria) => h('button', { type: 'button', class: 'pin-tecla' + (cls ? ' ' + cls : ''), text: t, 'aria-label': aria || null, onclick: fn });
  const teclado = h('div', { class: 'pin-teclado' },
    ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(n => tecla(n, () => premir(n))),
    aoCancelar ? tecla('Cancelar', sair(aoCancelar), 'txt') : h('span', { 'aria-hidden': 'true' }),
    tecla('0', () => premir('0')),
    tecla('⌫', apagar, 'txt', 'Apagar dígito'));
  teclasPin = e => {
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); premir(e.key); }
    else if (e.key === 'Backspace') { e.preventDefault(); apagar(); }
  };
  document.addEventListener('keydown', teclasPin);
  const esqueci = () => {
    lsDel(PIN.chave); lsDel(PIN.falhas);
    S.avisoLogin = 'Entra com o email e a palavra-passe para criares um PIN novo.';
    document.removeEventListener('keydown', teclasPin); teclasPin = null;
    sb.auth.signOut();
  };
  textos(); desenhar();
  app.replaceChildren(h('main', { class: 'pin', 'aria-labelledby': 'pin-t' },
    titulo, sub, pontos, estado, msg, teclado,
    modo !== 'criar' ? h('button', { type: 'button', class: 'link b', text: 'Esqueci-me do PIN', onclick: esqueci }) : null));
}
// Tranca a app (ao abrir ou ao voltar depois de PIN.foraMs fora)
function bloquear() {
  if (!S.user || !pinDe(S.user.id)) return false;
  S.bloqueado = true;
  ecraPin('abrir', S.user.id, () => { S.bloqueado = false; render(); recarregar(); });
  return true;
}
function mudarPin() {
  const uid = S.user.id, voltar = () => { S.bloqueado = false; render(); };
  S.bloqueado = true;   // um carregamento por trás não tapa o ecrã do PIN
  const criar = () => ecraPin('criar', uid, () => { voltar(); toast('PIN alterado'); }, voltar);
  if (pinDe(uid)) ecraPin('atual', uid, criar, voltar); else criar();
}

function renderLogin(criar) {
  document.querySelectorAll('dialog').forEach(d => d.remove());
  document.body.classList.remove('noscroll');
  const email = h('input', { class: 'lfield', type: 'email', autocomplete: 'username', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'next', placeholder: 'Email', 'aria-label': 'Email', required: true });
  const pass = h('input', { class: 'lfield', type: 'password', autocomplete: criar ? 'new-password' : 'current-password', enterkeyhint: 'go', placeholder: criar ? 'Palavra-passe (mín. 8)' : 'Palavra-passe', 'aria-label': 'Palavra-passe', required: true });
  const lerr = h('p', { class: 'lerr', id: 'login-erro', role: 'alert', hidden: !S.avisoLogin, text: S.avisoLogin || '' });
  S.avisoLogin = null;
  const btn = h('button', { class: 'btn primary', type: 'submit', text: criar ? 'Criar conta' : 'Entrar' });
  const trocar = h('button', { class: 'link b', type: 'button', text: criar ? 'Já tenho conta · Entrar' : 'Ainda não tens conta? Criar conta', onclick: () => renderLogin(!criar) });
  const form = h('form', { class: 'login', 'aria-labelledby': 'login-t' },
    h('div', { class: 'logo', 'aria-hidden': 'true', text: 'GPP' }), h('h1', { id: 'login-t', text: criar ? 'Criar conta' : 'GPP Dashboard' }),
    h('p', { text: 'Arrendamento do T1: rendas, despesas e rentabilidade.' }),
    email, pass, lerr, btn, trocar);
  const limpar = () => { lerr.hidden = true; [email, pass].forEach(i => { i.removeAttribute('aria-invalid'); i.removeAttribute('aria-describedby'); }); };
  const falha = (msg, campos) => {
    lerr.textContent = msg; lerr.hidden = false;
    campos.forEach(i => { i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', 'login-erro'); });
    campos[campos.length - 1].focus();
  };
  form.addEventListener('input', limpar);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    limpar();
    if (criar && pass.value.length < 8) return falha('A palavra-passe tem de ter pelo menos 8 caracteres.', [pass]);
    btn.disabled = true; btn.textContent = criar ? 'A criar…' : 'A entrar…';
    const r = criar ? await sb.auth.signUp({ email: email.value.trim(), password: pass.value })
                    : await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
    btn.disabled = false; btn.textContent = criar ? 'Criar conta' : 'Entrar';
    if (r.error) { console.error(r.error); return falha(traduzErro(r.error), [email, pass]); }
    if (criar && !(r.data && r.data.session)) {
      S.avisoLogin = 'Conta criada. Abre o email de confirmação que te enviámos e depois entra aqui.';
      return renderLogin(false);
    }
    const u = r.data.user;
    if (pinPossivel() && !pinDe(u.id)) ecraPin('criar', u.id, () => entrar(u));
    else await entrar(u);
  });
  app.replaceChildren(h('main', null, form));
}

async function entrar(user) {
  S.user = user;
  S.modulo = null;
  S.tab = 'mensal';
  S.cfg = null;
  render();
  await carregarTudo();
  render();
}

sb.auth.onAuthStateChange(ev => {
  if (ev === 'SIGNED_OUT') {
    S.user = null; S.cfg = null; S.base = null; S.contratos = []; S.contratoId = null; S.fixos = []; S.desp = []; S.meses = []; I.cfg = null; I.desp = []; I.meses = []; X.deb = null; X.notas = null; X.compras = null; X.hab = null; habMes = null; S.tab = 'mensal'; S.modulo = null;
    S.bloqueado = false;
    setTimeout(() => renderLogin(false), 0);
  }
});

// Valores: ao sair do campo mostra o número como a app o leu (12.500 → 12500,00); inválido fica marcado
document.addEventListener('focusout', e => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || el.inputMode !== 'decimal' || !el.value.trim()) return;
  const n = parseNum(el.value);
  if (ok(n)) { if (el.value !== toInput(n)) el.value = toInput(n); if (el.getAttribute('aria-invalid') === 'true' && !el.hasAttribute('aria-describedby')) el.removeAttribute('aria-invalid'); }
  else el.setAttribute('aria-invalid', 'true');
});

// Ao voltar à app, atualiza
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { S.saiuEm = Date.now(); document.body.classList.add('privado'); return; }
  document.body.classList.remove('privado');
  if (!S.user || S.bloqueado) return;
  if (S.saiuEm && Date.now() - S.saiuEm >= PIN.foraMs && bloquear()) return;
  recarregar();
});

(async function init() {
  try {
    const r = await sb.auth.getSession();
    const session = r.data && r.data.session;
    if (!session) return renderLogin();
    const u = session.user;
    if (!pinPossivel()) return entrar(u);
    if (pinDe(u.id)) { S.bloqueado = true; ecraPin('abrir', u.id, () => { S.bloqueado = false; entrar(u); }); }
    else ecraPin('criar', u.id, () => entrar(u));
  } catch (e) { erro(e); renderLogin(); }
})();
})();
