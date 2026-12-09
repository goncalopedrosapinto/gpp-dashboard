(function () {
'use strict';

// ===================== Configuração =====================
const SUPABASE_URL = 'https://klmjdjhvsxvopctgmhyu.supabase.co';
const SUPABASE_KEY = 'sb_publishable_L3QfJtwa_wYBCsHN4uzgXQ_rcp52nL8';
const VERSAO = 'v4.1 · dez 2026';
const CATEGORIAS = ['Casa', 'Supermercado', 'Restauração', 'Transportes', 'Saúde', 'Lazer', 'Compras', 'Subscrições', 'Outros'];
const TITULOS = { hoje: 'Hoje', trabalho: 'Trabalho', compras: 'Compras', notas: 'Notas', dinheiro: 'Dinheiro', pagar: 'Por pagar', despesas: 'Despesas', comum: 'Em comum', inquilinos: 'Inquilinos', agenda: 'Agenda', fixas: 'Fixas', ajustes: 'Ajustes' };
const TABS = ['hoje', 'trabalho', 'agenda', 'dinheiro', 'compras', 'notas'];

const app = document.getElementById('app');
if (!window.supabase || !window.supabase.createClient) {
  app.textContent = 'Não foi possível carregar a ligação ao servidor. Verifica a internet e abre outra vez.';
  return;
}
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'gpp-dashboard-auth' }
});

const S = {
  user: null, config: null, tab: 'hoje', mes: null, filtro: 'todas', loading: false, seq: 0,
  despesas: [], atrasados: [], fixas: [], eventos: [], acertos: [], casal: null, categorias: [], contas: [], imoveis: null, inquilinos: [], receb: [], rendasMes: [], despImovel: [], imovelSel: null, diaSel: null,
  tarefas: null, registos: [], eventosSemana: [], capturaTxt: '', feitasHoje: [], semanaT: [], comprasAbertas: [],
  trab: null, trabDia: null, trabVista: 'dia', compras: null, notas: null, notaSel: null, dinSub: 'pagar', coresCat: {},
  google: { eventos: new Map(), feitos: {}, pend: {}, erro: null },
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
  trabalho: ['M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z', 'M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2', 'M3 13h18'],
  dinheiro: ['M4 7h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11v3', 'M16 13.5h.01'],
  compras: ['M6 8h12l-1.2 12H7.2L6 8z', 'M9 8V6.5a3 3 0 0 1 6 0V8'],
  notas: ['M6 3h9l4 4v14H6z', 'M14 3v5h5', 'M9 12.5h7', 'M9 16.5h5'],
  hoje: ['M10 6h10', 'M10 12h10', 'M10 18h10', 'M3.5 6l1.5 1.5L7.5 5', 'M3.5 12l1.5 1.5L7.5 11', 'M4.5 18h1'],
  pagar: ['M9 11l3 3 8-8', 'M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9'],
  comum: ['M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1', 'M16 3.13a4 4 0 0 1 0 7.75', 'M22 21v-1a6 6 0 0 0-4-5.65'],
  visto: ['M5 12.5l4.5 4.5L19 7.5'],
  inquilinos: ['M3 11l9-7 9 7', 'M5 10v10h14V10', 'M12 13.5a1.75 1.75 0 1 0 0 .01', 'M12 15.5V18'],
  despesas: ['M12 21V9', 'M7 14l5-5 5 5', 'M5 3h14'],
  agenda: ['M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M8 2v4', 'M16 2v4', 'M3 10h18', 'M8 14h.01', 'M12 14h.01', 'M16 14h.01', 'M8 18h.01', 'M12 18h.01'],
  fixas: ['M17 2l4 4-4 4', 'M3 11V9a3 3 0 0 1 3-3h15', 'M7 22l-4-4 4-4', 'M21 13v2a3 3 0 0 1-3 3H3'],
  ajustes: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M1 14h6', 'M9 8h6', 'M17 16h6']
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
const pctTxt = n => String(Math.round(n * 10) / 10).replace('.', ',') + '%';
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
function diasEntre(a, b) { const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number); return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000); }
function somaDias(d, n) { const [y, m, da] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, da + n)).toISOString().slice(0, 10); }
const fmtC = v => fmt(v).replace(/,00(?=\s*€)/, '');   // 1500 € em vez de 1500,00 €
function nomeMes(m) {
  const [y, mo] = m.split('-').map(Number);
  return cap(new Intl.DateTimeFormat('pt-PT', { month: 'long' }).format(new Date(y, mo - 1, 1))) + ' ' + y;
}
const mesMin = m => nomeMes(m).replace(/^./, c => c.toLowerCase());
function diaLongo(d) {
  const [y, mo, da] = d.split('-').map(Number);
  const t = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(y, mo - 1, da));
  return (d === hojeISO() ? 'Hoje · ' : '') + t;
}
function diaCurto(d) {
  if (d === hojeISO()) return 'Hoje';
  const [y, mo, da] = d.split('-').map(Number);
  return da + ' ' + new Intl.DateTimeFormat('pt-PT', { month: 'short' }).format(new Date(y, mo - 1, da)).replace('.', '');
}
const nomeEla = () => ((S.casal && S.casal.outro && S.casal.outro.nome) || (S.config && S.config.nome_ela) || '').trim();
const ELA = () => nomeEla() || 'Bia';
const DA = () => 'da ' + ELA();

// Despesas em comum: a minha parte e quem pagou
const comum = x => x.casal_id != null;
const pctEu = x => (!comum(x) || x.pct_m1 == null || !S.casal ? 100 : S.casal.eu.ordem === 1 ? Number(x.pct_m1) : 100 - Number(x.pct_m1));
const minhaParte = x => r2(Number(x.valor) * pctEu(x) / 100);
const pagouEu = x => !!(S.casal && x.pago_por_membro === S.casal.eu.membro_id);
const listaCats = atual => { const l = S.categorias.length ? S.categorias.map(c => c.nome) : CATEGORIAS.slice(); if (atual && !l.includes(atual)) l.push(atual); return l; };
const fonteTxt = x => (x.fonte === 'notificacao' ? 'Notificação do banco' : x.fonte === 'ambas' ? 'Apple Pay + banco' : 'Apple Pay');
const porRever = x => x.origem === 'apple_pay' && !x.categoria;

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
  if (/signups not allowed|signup is disabled/i.test(m)) return 'Criar contas está desligado no servidor. Pede ao Gonçalo para o ligar.';
  if (/categorias_owner_nome_uk/.test(m)) return 'Já existe uma categoria com esse nome.';
  if (/^(Já tens|Código inválido|A conta em comum|Ainda não tens|A percentagem|O nome tem|Já existe|Categoria inexistente)/.test(m)) return m;
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(m)) return 'Sem ligação. Tenta outra vez.';
  if (/jwt|session|refresh token/i.test(m)) return 'A sessão expirou. Entra outra vez.';
  if (/parte_dela_ck/.test(m)) return 'A parte ' + DA() + ' não pode ser maior que o total.';
  return 'Erro: ' + m;
}
function erro(e) { console.error(e); toast(traduzErro(e), true); }
async function q(p) { const r = await p; if (r.error) throw r.error; return r.data; }

function copiar(txt) {
  const fallback = () => {
    const ta = h('textarea', { style: 'position:fixed;top:-100px;opacity:0' });
    ta.value = txt; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); toast('Copiado'); } catch (e) { toast('Não deu para copiar', true); }
    ta.remove();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => toast('Copiado'), fallback);
  else fallback();
}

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
function chips(lista, st, rotulo) {
  const box = h('div', { class: 'chips', role: 'group', 'aria-label': rotulo || 'Categoria' });
  const btns = lista.map(c => h('button', {
    type: 'button', class: 'chip', text: c, 'aria-pressed': String(st.categoria === c),
    onclick: () => {
      st.categoria = st.categoria === c ? null : c;
      btns.forEach((b, i) => b.setAttribute('aria-pressed', String(st.categoria === lista[i])));
    }
  }));
  box.append(...btns);
  return box;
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

// ===================== Dados =====================
async function carregarMes() {
  const m = S.mes, seq = ++S.seq, fim = m.slice(0, 8) + pad2(ultimoDia(m));
  S.loading = true;
  try {
    if (m <= mesAtual()) await q(sb.rpc('gerar_recorrentes', { p_mes: m }));
    const res = await Promise.all([
      q(sb.from('despesas').select('*').eq('mes', m).order('data', { ascending: false }).order('id', { ascending: false })),
      q(sb.from('despesas').select('*').eq('pago', false).lt('data', m).order('data')),
      q(sb.from('casal_saldos').select('*').order('ordem')),
      q(sb.from('acertos').select('*').order('data', { ascending: false }).order('id', { ascending: false }).limit(30)),
      q(sb.from('eventos').select('*').eq('repete', 'nunca').lte('data', fim).gte('data_fim', m)),
      q(sb.from('eventos').select('*').neq('repete', 'nunca').lte('data', fim))
    ]);
    if (seq !== S.seq) return;
    S.despesas = res[0] || [];
    S.atrasados = res[1] || [];
    const mem = res[2] || [];
    const eu = S.user ? mem.find(x => x.user_id === S.user.id) : null;
    S.casal = eu ? { id: eu.casal_id, eu: eu, outro: mem.find(x => x.membro_id !== eu.membro_id) || null } : null;
    S.acertos = res[3] || [];
    S.eventos = (res[4] || []).concat(res[5] || []);
  } catch (e) { if (seq === S.seq) erro(e); }
  finally { if (seq === S.seq) S.loading = false; }
}
async function carregarFixas() {
  try {
    S.fixas = await q(sb.from('despesas_recorrentes').select('*').order('ativa', { ascending: false }).order('dia_vencimento').order('nome'));
  } catch (e) { erro(e); }
}
async function recarregar() { await carregarMes(); if (S.tab === 'inquilinos') await carregarImoveis(); if (S.tab === 'hoje') await carregarHoje(); render(); }
async function carregarContas() {
  try { S.contas = (await q(sb.from('contas').select('id, nome').eq('ativa', true).order('ordem').order('id'))) || []; } catch (e) { erro(e); }
}
const nomeConta = id => { const c = id != null && S.contas.find(x => x.id === id); return c ? c.nome : null; };
// Escolha da conta de onde sai o débito direto
function seletorConta(atual) {
  const sel = h('select', { class: 'ginput', 'aria-label': 'Sai da conta' },
    h('option', { value: '', text: 'Escolher…' }),
    S.contas.map(c => h('option', { value: String(c.id), text: c.nome, selected: c.id === atual })));
  return { sel: sel, row: grow('Sai da conta', sel), ler: () => (sel.value ? Number(sel.value) : null) };
}
async function carregarCategorias() {
  try { S.categorias = (await q(sb.rpc('garantir_categorias'))) || []; } catch (e) { erro(e); }
}
async function guardarConfig(campos, silencioso) {
  try {
    await q(sb.from('config').update(campos).eq('owner', S.user.id));
    Object.assign(S.config, campos);
    if (!silencioso) { render(); toast('Guardado'); }
  } catch (e) { erro(e); }
}
// Visto: marcar como paga (uma fatura estimada pede primeiro o valor real)
async function alternarPago(x) {
  if (!x.pago && x.estimado) { abrirDespesa(x, { marcarPaga: true }); return; }
  try {
    await q(sb.from('despesas').update({ pago: !x.pago }).eq('id', x.id));
    await recarregar();
    toast(x.pago ? 'Voltou a «por pagar»' : 'Paga · ' + (x.descricao || fmt(x.valor)));
  } catch (e) { erro(e); }
}

// ===================== Ecrãs =====================
// Débito direto: de que conta sai (vem da fixa)
const debitoDe = x => { const f = x.recorrente_id && S.fixas.find(r => r.id === x.recorrente_id); return f && f.debito_direto ? 'Débito direto' + (nomeConta(x.conta_id != null ? x.conta_id : f.conta_id) ? ' · ' + nomeConta(x.conta_id != null ? x.conta_id : f.conta_id) : '') : null; };
function linhaPagar(x) {
  const t = x.descricao || x.comerciante || 'Sem descrição', hoje = hojeISO();
  const atraso = !x.pago && x.data < hoje;
  const quando = d => (d === hoje ? 'hoje' : diaCurto(d));
  const sub = [x.pago ? 'Paga ' + quando(x.pago_em || x.data) : (atraso ? 'Venceu ' : 'Vence ') + quando(x.data),
    comum(x) ? 'Comum · tua parte ' + fmt(minhaParte(x)) : null, x.estimado ? 'estimativa' : null, debitoDe(x)];
  return h('div', { class: 'lrow' },
    h('button', { type: 'button', class: 'visto' + (x.pago ? ' on' : ''), role: 'checkbox', 'aria-checked': String(!!x.pago),
      'aria-label': (x.pago ? 'Paga: ' : 'Marcar como paga: ') + t, onclick: () => alternarPago(x) }, x.pago ? icon(ICONS.visto) : null),
    h('button', { type: 'button', class: 'rmain linkrow', onclick: () => abrirDespesa(x) },
      h('div', { class: 'rtitle', text: t }),
      h('div', { class: 'rsub' + (atraso ? ' warn' : ''), text: sub.filter(Boolean).join(' · ') })),
    h('div', { class: 'rval' + (atraso ? ' neg' : ''), text: (x.estimado ? '≈ ' : '') + fmt(x.valor) }));
}

function viewPagar() {
  if (S.loading && !S.despesas.length) return carregando();
  const hoje = hojeISO(), semana = somaDias(hoje, 7), atual = S.mes === mesAtual();
  const porPagar = (atual ? S.atrasados : []).concat(S.despesas.filter(x => !x.pago)).sort((a, b) => (a.data < b.data ? -1 : 1));
  const atraso = porPagar.filter(x => x.data < hoje), estaSemana = porPagar.filter(x => x.data >= hoje && x.data <= semana), depois = porPagar.filter(x => x.data > semana);
  const out = [resumoDinheiro()];
  if (!porPagar.length && !S.fixas.length) out.push(vazio('Ainda não tens pagamentos fixos (renda, água, luz, ginásio…).', 'Adicionar despesa fixa', () => { irPara('fixas'); abrirFixa(); }));
  if (atraso.length) out.push(glabel('Em atraso'), lista(atraso.map(linhaPagar)));
  if (estaSemana.length) out.push(glabel('Próximos 7 dias'), lista(estaSemana.map(linhaPagar)));
  if (depois.length) out.push(glabel(atual ? 'Mais tarde este mês' : 'Por pagar'), lista(depois.map(linhaPagar)));
  const pagosFixas = S.despesas.filter(x => x.pago && x.recorrente_id);
  if (pagosFixas.length) out.push(glabel('Já pagos'), lista(pagosFixas.map(linhaPagar)));
  if (porPagar.length) out.push(hint('Toca no círculo para marcar como paga. Se te enganares, toca outra vez.'));
  const nFix = S.fixas.filter(f => f.ativa).length;
  out.push(glabel('Todos os meses'), lista([h('button', { type: 'button', class: 'lrow', onclick: () => irPara('fixas') },
    h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: 'Despesas fixas' }),
      h('div', { class: 'rsub', text: nFix ? nFix + (nFix === 1 ? ' ativa · ' : ' ativas · ') + fmt(soma(S.fixas.filter(f => f.ativa && f.para_conta_id == null), f => f.valor)) + ' por mês' : 'Crédito habitação, ginásio, água, luz…' })),
    h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' }))]));

  // Para onde foi (as mesmas cores do resumo; a Poupança não é gasto)
  const cats = {};
  S.despesas.filter(x => x.categoria !== 'Poupança').forEach(x => { const c = x.categoria || 'Sem categoria'; cats[c] = (cats[c] || 0) + minhaParte(x); });
  const porCat = Object.keys(cats).map(c => [c, r2(cats[c])]).filter(c => c[1] > 0).sort((a, b) => b[1] - a[1]);
  if (porCat.length) {
    const max = porCat[0][1] || 1;
    out.push(glabel('Para onde foi'), lista(porCat.map(([c, v]) => h('div', { class: 'catrow ' + (S.coresCat[c] || 'c-cinza') },
      h('div', { class: 'cattop' }, h('span', null, h('i', { class: 'dot', 'aria-hidden': 'true' }), c), h('span', { class: 'num gval', text: fmt(v) })),
      h('div', { class: 'bar', 'aria-hidden': 'true', style: 'width:' + Math.max(2, Math.round(v / max * 100)) + '%' })))));
  }
  if (S.casal) {
    const v = Number(S.casal.eu.saldo);
    out.push(glabel('Com ' + ELA()), lista([h('button', { type: 'button', class: 'lrow', onclick: () => irPara('comum') },
      h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: textoSaldo(v) })),
      h('div', { class: 'rval' + (v < -0.005 ? ' neg' : v > 0.005 ? ' pos' : ''), text: fmt(Math.abs(v)) }),
      h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' }))]));
  }
  return out;
}

const FILTROS = { todas: () => true, minhas: x => !comum(x), comum: comum, porpagar: x => !x.pago, rever: x => porRever(x) || !!x.estimado };
function linhaDespesa(x) {
  const tags = [];
  if (x.categoria) tags.push(x.categoria); else if (x.origem === 'apple_pay') tags.push('Por rever');
  if (comum(x)) tags.push('Comum · pagou ' + (pagouEu(x) ? 'eu' : ELA()));
  if (!x.pago) tags.push(x.data < hojeISO() ? 'Em atraso' : 'Por pagar');
  if (x.origem === 'apple_pay') tags.push(fonteTxt(x));
  if (x.origem === 'recorrente') tags.push('Fixa');
  if (x.estimado) tags.push('Por confirmar');
  return h('button', { type: 'button', class: 'lrow', onclick: () => abrirDespesa(x) },
    h('div', { class: 'rmain' },
      h('div', { class: 'rtitle', text: x.descricao || x.comerciante || 'Sem descrição' }),
      h('div', { class: 'rsub' + (porRever(x) || x.estimado || (!x.pago && x.data < hojeISO()) ? ' warn' : ''), text: tags.join(' · ') })),
    h('div', { class: 'rvals' },
      h('div', { class: 'rval', text: (x.estimado ? '≈ ' : '') + fmt(x.valor) }),
      comum(x) ? h('div', { class: 'rsub num', text: 'tua ' + fmt(minhaParte(x)) }) : null),
    h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' }));
}
function viewDespesas() {
  const nRever = S.despesas.filter(FILTROS.rever).length, nPagar = S.despesas.filter(FILTROS.porpagar).length;
  const filtros = [['todas', 'Todas'], ['minhas', 'Só minhas'], ['comum', 'Em comum'], ['porpagar', 'Por pagar' + (nPagar ? ' (' + nPagar + ')' : '')], ['rever', 'Por rever' + (nRever ? ' (' + nRever + ')' : '')]];
  const out = [h('div', { class: 'chips scroll', role: 'group', 'aria-label': 'Filtrar despesas' }, filtros.map(([k, l]) => h('button', {
    type: 'button', class: 'chip', text: l, 'aria-pressed': String(S.filtro === k),
    onclick: () => { S.filtro = k; render(); const f = document.querySelector('.chips.scroll [aria-pressed="true"]'); if (f) f.focus(); }
  })))];
  if (S.loading && !S.despesas.length) { out.push(...carregando()); return out; }
  const sel = S.despesas.filter(FILTROS[S.filtro] || FILTROS.todas);
  if (!sel.length) {
    if (S.filtro !== 'todas' && S.despesas.length) out.push(vazio('Nada neste filtro.', 'Ver todas', () => { S.filtro = 'todas'; render(); }));
    else out.push(vazio('Sem despesas em ' + mesMin(S.mes) + '.', 'Registar despesa', () => abrirDespesa()));
    return out;
  }
  out.push(hint(sel.length + (sel.length === 1 ? ' despesa · ' : ' despesas · ') + fmt(soma(sel, x => x.valor)) + ' · a tua parte ' + fmt(soma(sel, minhaParte))));
  const grupos = group2(sel, x => x.data);
  Object.keys(grupos).forEach(d => out.push(glabel(cap(diaLongo(d))), lista(grupos[d].map(linhaDespesa))));
  return out;
}
function group2(arr, f) { const g = {}; arr.forEach(x => { (g[f(x)] = g[f(x)] || []).push(x); }); return g; }

// ===================== Em comum =====================
const textoSaldo = v => (v > 0.005 ? ELA() + ' deve-te' : v < -0.005 ? 'Deves a ' + ELA() : 'Estão acertados');
function viewComum() {
  if (S.loading && !S.casal && !S.despesas.length) return carregando();
  if (!S.casal) return blocoCriarCasal();
  const c = S.casal, v = Number(c.eu.saldo), outro = c.outro;
  const out = [group(h('div', { class: 'hero' },
    h('div', { class: 'k', text: textoSaldo(v) }),
    h('div', { class: 'big' + (v < -0.005 ? ' neg' : v > 0.005 ? ' pos' : ''), text: fmt(Math.abs(v)) }),
    Math.abs(v) > 0.005 ? h('button', { type: 'button', class: 'btn primary', text: 'Acertar contas', onclick: () => abrirAcerto(null, v) }) : null))];
  out.push(hint('Conta só o que já está pago. Cada despesa em comum divide-se pela percentagem que ficou nela.'));
  out.push(glabel('Divisão'), group(
    kv(c.eu.nome + ' (tu)', pctTxt(Number(c.eu.pct))),
    kv(outro ? outro.nome : ELA(), pctTxt(Number(outro ? outro.pct : 100 - c.eu.pct))),
    grow('', h('button', { type: 'button', class: 'link b', text: 'Alterar divisão', onclick: abrirDivisao }))));
  if (outro && !outro.user_id) out.push(glabel(ELA() + ' ainda não entrou na app'), group(
    h('div', { class: 'pad' }, h('p', { class: 'k', style: 'margin:0 0 10px', text: 'Gera um código e manda-o a ' + ELA() + '. Cria conta na app e escreve o código em «Em comum».' }),
      h('button', { type: 'button', class: 'btn', text: 'Gerar código de convite', onclick: convidar }))));
  const comuns = S.despesas.filter(comum);
  out.push(glabel('Em comum em ' + mesMin(S.mes)));
  out.push(comuns.length ? lista(comuns.map(linhaDespesa)) : vazio('Sem despesas em comum este mês.', 'Registar despesa em comum', () => abrirDespesa(null, { comum: true })));
  if (S.acertos.length) {
    out.push(glabel('Acertos'), lista(S.acertos.map(a => {
      const recebi = a.para_membro === c.eu.membro_id;
      return h('button', { type: 'button', class: 'lrow', onclick: () => abrirAcerto(a) },
        h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: recebi ? ELA() + ' pagou-te' : 'Pagaste a ' + ELA() }),
          h('div', { class: 'rsub', text: [diaCurto(a.data), a.nota].filter(Boolean).join(' · ') })),
        h('div', { class: 'rval' + (recebi ? ' pos' : ''), text: fmt(a.valor) }),
        h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' }));
    })));
  }
  return out;
}
function blocoCriarCasal() {
  const meu = h('input', { class: 'ginput', type: 'text', maxlength: '40', autocapitalize: 'words', 'aria-label': 'O teu nome', placeholder: 'Gonçalo', value: '' });
  const dela = h('input', { class: 'ginput', type: 'text', maxlength: '40', autocapitalize: 'words', 'aria-label': 'Nome dela', placeholder: 'Bia', value: (S.config && S.config.nome_ela) || '' });
  const pct = h('input', { class: 'ginput num', type: 'text', inputmode: 'numeric', maxlength: '3', 'aria-label': 'A tua parte em percentagem', placeholder: '50', value: '50' });
  const cod = h('input', { class: 'ginput', type: 'text', maxlength: '8', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Código de convite', placeholder: 'Ex.: 7KQ2XA' });
  const e1 = h('p', { class: 'lerr', role: 'alert', hidden: true }), e2 = h('p', { class: 'lerr', role: 'alert', hidden: true });
  const falha = (el, campo, m) => { el.textContent = m; el.hidden = false; if (campo) { campo.setAttribute('aria-invalid', 'true'); campo.focus(); } };
  const criar = h('button', { type: 'button', class: 'btn primary', text: 'Criar conta em comum', onclick: async () => {
    e1.hidden = true;
    const p = parseNum(pct.value);
    if (!ok(p) || p < 0 || p > 100) return falha(e1, pct, 'A tua parte tem de ser entre 0 e 100%.');
    criar.disabled = true;
    try { await q(sb.rpc('criar_casal', { p_meu_nome: meu.value.trim() || 'Eu', p_nome_outro: dela.value.trim() || 'Bia', p_meu_pct: p })); await recarregar(); toast('Conta em comum criada'); }
    catch (e) { falha(e1, null, traduzErro(e)); }
    finally { criar.disabled = false; }
  } });
  const entrarC = h('button', { type: 'button', class: 'btn', text: 'Entrar com o código', onclick: async () => {
    e2.hidden = true;
    if (!cod.value.trim()) return falha(e2, cod, 'Escreve o código que recebeste.');
    entrarC.disabled = true;
    try { await q(sb.rpc('aceitar_convite', { p_codigo: cod.value.trim() })); await Promise.all([recarregar(), carregarFixas()]); render(); toast('Entraste na conta em comum'); }
    catch (e) { falha(e2, cod, traduzErro(e)); }
    finally { entrarC.disabled = false; }
  } });
  return [
    group(h('div', { class: 'hero' }, h('p', { class: 'k', style: 'margin:0', text: 'Regista as despesas da casa com a Bia: os dois veem as mesmas, cada uma dividida pela percentagem que combinarem, e a app diz quem deve a quem. As tuas despesas pessoais continuam só tuas.' }))),
    glabel('Criar'), group(grow('O teu nome', meu), grow('Nome dela', dela), grow('A tua parte (%)', pct)), e1,
    h('div', { class: 'pad0' }, criar),
    glabel('Recebeste um código?'), group(grow('Código', cod)), e2,
    h('div', { class: 'pad0' }, entrarC)
  ];
}
async function convidar() {
  try {
    const cod = await q(sb.rpc('gerar_convite'));
    let s;
    s = sheet('Convidar ' + ELA(), [
      h('div', { class: 'codigo', text: cod }),
      h('p', { class: 'split', text: 'válido durante 7 dias' }),
      group(h('ol', { class: 'steps' },
        h('li', null, 'Ela abre ', h('b', { text: 'goncalopedrosapinto.github.io/gpp-dashboard' }), ' no iPhone e toca em «Criar conta».'),
        h('li', null, 'Depois de entrar, vai a ', h('b', { text: 'Em comum' }), ' e escreve este código.'),
        h('li', null, 'A partir daí veem as mesmas despesas em comum. As pessoais continuam privadas.'))),
      h('button', { type: 'button', class: 'btn primary', text: 'Copiar mensagem', onclick: () => copiar('Entra na nossa conta de despesas: abre https://goncalopedrosapinto.github.io/gpp-dashboard/ , cria conta e em «Em comum» escreve o código ' + cod) })
    ], null);
  } catch (e) { erro(e); }
}
function abrirDivisao() {
  const c = S.casal;
  const pct = h('input', { class: 'valorin', type: 'text', inputmode: 'decimal', 'aria-label': 'A tua parte em percentagem', value: String(Number(c.eu.pct)).replace('.', ',') });
  const info = h('div', { class: 'split', 'aria-live': 'polite' });
  const upd = () => { const p = parseNum(pct.value); info.textContent = ok(p) && p >= 0 && p <= 100 ? '% tua · ' + ELA() + ' fica com ' + pctTxt(r2(100 - p)) : '% tua'; };
  pct.addEventListener('input', upd); upd();
  const nome = c.outro && !c.outro.user_id ? h('input', { class: 'ginput', type: 'text', maxlength: '40', 'aria-label': 'Nome dela', value: c.outro.nome }) : null;
  let s;
  s = sheet('Divisão', [pct, info, nome ? group(grow('Nome dela', nome)) : null,
    hint('É a divisão por defeito das novas despesas em comum. As que já existem mantêm a percentagem com que foram registadas.')], async () => {
    const p = parseNum(pct.value);
    if (!ok(p) || p < 0 || p > 100) return s.erro('Escreve uma percentagem entre 0 e 100.', pct);
    await q(sb.rpc('definir_divisao', { p_meu_pct: p, p_nome_outro: nome ? nome.value.trim() : null }));
    await recarregar(); toast('Divisão guardada');
  });
  pct.focus(); pct.select();
}
function abrirAcerto(x, saldo) {
  const c = S.casal, novo = !x;
  const recebiIni = x ? x.para_membro === c.eu.membro_id : saldo > 0;
  const valor = h('input', { class: 'valorin', type: 'text', inputmode: 'decimal', placeholder: '0,00', 'aria-label': 'Valor do acerto', 'aria-required': 'true', value: x ? toInput(x.valor) : (ok(saldo) ? toInput(Math.abs(saldo)) : '') });
  const dir = escolha([[ELA() + ' pagou-me', 'recebi'], ['Paguei a ' + ELA(), 'paguei']], recebiIni ? 'recebi' : 'paguei', 'Quem pagou a quem');
  const data = h('input', { class: 'ginput', type: 'date', value: x ? x.data : hojeISO(), 'aria-label': 'Data', 'aria-required': 'true' });
  const nota = h('input', { class: 'ginput', type: 'text', maxlength: '120', placeholder: 'Opcional (ex.: MB Way)', 'aria-label': 'Nota', value: x ? (x.nota || '') : '' });
  let s;
  s = sheet(novo ? 'Acertar contas' : 'Editar acerto', [valor, h('div', { class: 'split', text: 'transferido entre vocês' }),
    group(h('div', { class: 'pad' }, dir.el)), group(grow('Data', data), grow('Nota', nota)),
    novo ? null : botaoApagar('Apagar acerto', 'Apagar este acerto?', 'O que cada um deve volta a contar com este valor.', async () => {
      await q(sb.from('acertos').delete().eq('id', x.id)); s.fechar(); await recarregar(); toast('Acerto apagado');
    }, () => s)], async () => {
    const v = validarValor(s, valor); if (v === null) return false;
    if (!data.value) return s.erro('Indica a data.', data);
    const recebi = dir.valor() === 'recebi', eu = c.eu.membro_id, ela = c.outro.membro_id;
    const payload = { casal_id: c.id, de_membro: recebi ? ela : eu, para_membro: recebi ? eu : ela, valor: v, data: data.value, nota: nota.value.trim() || null };
    if (novo) await q(sb.from('acertos').insert(payload)); else await q(sb.from('acertos').update(payload).eq('id', x.id));
    await recarregar(); toast(novo ? 'Acerto registado' : 'Acerto atualizado');
  });
  if (novo) valor.focus();
}

// ===================== Inquilinos (imóveis arrendados) =====================
// Rentabilidade mês a mês, como no Excel: renda devida, recebido, Certo/Errado,
// custos do imóvel (despesas com a categoria dele) e resultado acumulado.
const mesesGerados = new Set();
async function carregarImoveis() {
  try {
    const res = await Promise.all([
      q(sb.from('imoveis').select('*').order('id')),
      q(sb.from('inquilinos').select('*').order('inicio')),
      q(sb.from('recebimentos').select('*').order('data', { ascending: false }).order('id', { ascending: false })),
      q(sb.from('rendas_mes').select('*').order('mes'))
    ]);
    S.imoveis = res[0] || []; S.inquilinos = res[1] || []; S.receb = res[2] || []; S.rendasMes = res[3] || [];
    if (!S.imoveis.some(i => i.id === S.imovelSel)) S.imovelSel = S.imoveis.length ? S.imoveis[0].id : null;
    const im = imovelAtual(), i = inquilinoDe(im);
    // As despesas fixas só nascem quando o mês é aberto: garante-as em todos os meses do contrato
    if (i) {
      const pedidos = [];
      for (let m = mesDe(i.inicio); m <= mesAtual(); m = addMes(m, 1)) {
        if (!mesesGerados.has(m)) { mesesGerados.add(m); pedidos.push(q(sb.rpc('gerar_recorrentes', { p_mes: m }))); }
      }
      await Promise.all(pedidos);
    }
    S.despImovel = im ? (await q(sb.from('despesas').select('*').eq('categoria', im.categoria).order('data', { ascending: false }))) || [] : [];
  } catch (e) { erro(e); }
}
const imovelAtual = () => S.imoveis.find(i => i.id === S.imovelSel) || null;
const inquilinoDe = im => (im ? S.inquilinos.find(i => i.imovel_id === im.id) : null) || null;
const desdeTxt = d => 'desde ' + (d === hojeISO() ? 'hoje' : diaCurto(d));
const nomeMesCurto = m => new Intl.DateTimeFormat('pt-PT', { month: 'long' }).format(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1));
const mesTab = m => cap(new Intl.DateTimeFormat('pt-PT', { month: 'short' }).format(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)).replace('.', '')) + ' ' + m.slice(2, 4);
const sinal = v => (v > 0.005 ? '+' + fmt(v) : v < -0.005 ? '− ' + fmt(-v) : fmt(0));
const ajusteDe = (i, m) => (S.rendasMes || []).find(r => r.inquilino_id === i.id && r.mes === m) || null;
const rendaDoMes = (i, m) => { const a = ajusteDe(i, m); return a ? Number(a.valor) : Number(i.renda); };
const mesDoReceb = r => r.mes_ref || mesDe(r.data);
const vencimentoDe = (i, m) => [m.slice(0, 8) + pad2(Math.min(i.dia_pagamento, ultimoDia(m))), i.inicio].sort()[1];
const ESTADOS = { certo: 'Certo', errado: 'Errado', atraso: 'Em atraso', porvencer: 'Por vencer', isento: 'Isento' };

function mesesDoInquilino(i) {
  const mA = mesAtual(), hoje = hojeISO(), recs = S.receb.filter(r => r.inquilino_id === i.id);
  let ate = mA;
  recs.forEach(r => { if (mesDoReceb(r) > ate) ate = mesDoReceb(r); });   // pagamentos adiantados
  if (i.fim && mesDe(i.fim) < ate) ate = mesDe(i.fim);
  const out = [];
  let acum = 0;
  for (let m = mesDe(i.inicio); m <= ate; m = addMes(m, 1)) {
    const devida = rendaDoMes(i, m), rs = recs.filter(r => mesDoReceb(r) === m), recebido = soma(rs, r => r.valor);
    const custos = m <= mA ? S.despImovel.filter(d => d.mes === m) : [];
    const custoT = soma(custos, d => minhaParte(d)), resultado = r2(recebido - custoT);
    acum = r2(acum + resultado);
    const venc = vencimentoDe(i, m), dif = r2(recebido - devida);
    const estado = !rs.length ? (devida === 0 ? 'isento' : hoje > venc ? 'atraso' : 'porvencer') : Math.abs(dif) < 0.005 ? 'certo' : 'errado';
    out.push({ m, devida, rs, recebido, dif, estado, venc, custos, custoT, resultado, acum, ajuste: ajusteDe(i, m) });
  }
  return out;
}
const faltaDe = x => (x.estado === 'atraso' ? x.devida : x.estado === 'errado' && x.dif < 0 ? -x.dif : 0);
// O mês a que um pagamento novo se refere: o primeiro com renda e sem pagamento nenhum;
// senão, o primeiro pago só em parte
const mesEmFalta = rows => rows.find(x => !x.rs.length && x.devida > 0) || rows.find(x => x.recebido < x.devida - 0.005) || null;

function pilulaEstado(x) {
  const t = x.estado === 'errado' ? (x.dif < 0 ? 'Falta ' + fmtC(-x.dif) : 'A mais ' + fmtC(x.dif)) : ESTADOS[x.estado];
  return h('span', { class: 'est est-' + x.estado, text: t });
}
function kpi(rotulo, valor, cls) {
  return h('div', { class: 'kpi' }, h('div', { class: 'k', text: rotulo }), h('div', { class: 'kv num' + (cls ? ' ' + cls : ''), text: valor }));
}

function viewInquilinos() {
  if (S.imoveis == null) return carregando();
  const novoImovel = h('button', { type: 'button', class: 'link b', text: 'Novo imóvel', onclick: () => abrirImovel(null) });
  if (!S.imoveis.length) return [vazio('Regista o imóvel arrendado e o inquilino: a app mostra mês a mês se a renda está certa, quanto te custou a casa e se estás a ganhar dinheiro.', 'Configurar imóvel', () => abrirImovel(null))];
  const im = imovelAtual(), i = inquilinoDe(im);
  const out = [h('div', { class: 'chips scroll', role: 'group', 'aria-label': 'Imóvel' }, S.imoveis.map(x => h('button', {
    type: 'button', class: 'chip', text: x.nome, 'aria-pressed': String(x.id === S.imovelSel), onclick: async () => { S.imovelSel = x.id; await carregarImoveis(); render(); }
  })))];
  if (!i) {
    out.push(vazio(im.nome + ' ainda não tem inquilino: o nome, a data de início e a renda.', 'Adicionar inquilino', () => abrirInquilino(null)),
      h('div', { class: 'linha-acoes' }, h('button', { type: 'button', class: 'link b', text: 'Editar imóvel', onclick: () => abrirImovel(im) }), novoImovel));
    return out;
  }
  const rows = mesesDoInquilino(i), mA = mesAtual();
  const passados = rows.filter(x => x.m <= mA);
  const recT = soma(rows, x => x.recebido), custoT = soma(passados, x => x.custoT), resT = r2(recT - custoT);
  const divida = soma(rows, faltaDe), prejuizo = passados.filter(x => x.resultado < -0.005).length;
  const este = rows.find(x => x.m === mA);
  const ganhar = resT >= -0.005;

  // 1. Estou a ganhar?
  out.push(group(h('div', { class: 'hero' },
    h('div', { class: 'k', text: 'Resultado desde ' + mesMin(mesDe(i.inicio)) }),
    h('div', { class: 'big ' + (ganhar ? 'pos' : 'neg'), text: sinal(resT) }),
    h('span', { class: 'pill ' + (ganhar ? 'ok' : 'mal'), text: 'Estou a ganhar? ' + (ganhar ? 'Sim' : 'Não') }),
    h('div', { class: 'k', style: 'margin-top:10px', text: i.nome + ' · renda ' + fmtC(i.renda) + ' · paga até dia ' + i.dia_pagamento }),
    h('button', { type: 'button', class: 'btn primary', text: 'Registar pagamento', onclick: () => abrirPagamento(i, null) }),
    h('div', { class: 'linha-acoes', style: 'margin:8px 0 0' },
      h('button', { type: 'button', class: 'link b', text: 'Editar inquilino', onclick: () => abrirInquilino(i) }),
      h('button', { type: 'button', class: 'link b', text: 'Editar imóvel', onclick: () => abrirImovel(im) })))));

  // 2. Números principais
  out.push(h('div', { class: 'group kpis' },
    kpi('Total recebido', fmt(recT), 'pos'),
    kpi('Total custos', fmt(custoT)),
    kpi('Margem', recT > 0 ? (resT < 0 ? '− ' + pctTxt(-resT / recT * 100) : pctTxt(resT / recT * 100)) : '—', resT < -0.005 ? 'neg' : null),
    kpi('Em dívida', divida > 0.005 ? fmt(divida) : 'Nada', divida > 0.005 ? 'neg' : null),
    kpi('Meses em prejuízo', String(prejuizo) + ' de ' + passados.length, prejuizo ? 'neg' : null),
    kpi('Este mês', este ? sinal(este.resultado) : '—', este && este.resultado < -0.005 ? 'neg' : este && este.resultado > 0.005 ? 'pos' : null)));

  // 3. Mês a mês (a tabela do Excel)
  out.push(glabel('Mês a mês'));
  const th = t => h('th', { scope: 'col', text: t });
  const tabela = h('table', { class: 'tabela' },
    h('caption', { class: 'sr-only', text: 'Rentabilidade de ' + im.nome + ' mês a mês' }),
    h('thead', null, h('tr', null, th('Mês'), th('Renda'), th('Recebido'), th('Estado'), th('Custos'), th('Resultado'), th('Acumulado'))),
    h('tbody', null, rows.map(x => h('tr', { class: x.m === mA ? 'atual' : null, onclick: () => abrirMesImovel(i, x.m) },
      h('th', { scope: 'row' }, h('button', { type: 'button', class: 'mesbtn', text: mesTab(x.m), 'aria-label': mesTab(x.m) + ', ver ' + mesMin(x.m) })),
      h('td', { class: 'num', text: x.devida === 0 ? '0 €' : fmtC(x.devida) }),
      h('td', { class: 'num', text: x.rs.length ? fmtC(x.recebido) : '—' }),
      h('td', null, pilulaEstado(x)),
      h('td', { class: 'num', text: x.m > mA ? '—' : x.custoT ? '− ' + fmtC(x.custoT) : '0 €' }),
      h('td', { class: 'num b ' + (x.resultado < -0.005 ? 'neg' : x.resultado > 0.005 ? 'pos' : ''), text: x.m > mA && !x.rs.length ? '—' : sinal(x.resultado) }),
      h('td', { class: 'num ' + (x.acum < -0.005 ? 'neg' : x.acum > 0.005 ? 'pos' : ''), text: sinal(x.acum) })))),
    h('tfoot', null, h('tr', null, h('th', { scope: 'row', text: 'Total' }),
      h('td', { class: 'num', text: fmtC(soma(rows, x => x.devida)) }), h('td', { class: 'num', text: fmtC(recT) }), h('td'),
      h('td', { class: 'num', text: '− ' + fmtC(custoT) }), h('td', { class: 'num b ' + (resT < -0.005 ? 'neg' : 'pos'), text: sinal(resT) }), h('td'))));
  out.push(h('div', { class: 'group tabela-wrap', tabindex: '0', role: 'region', 'aria-label': 'Tabela mês a mês' }, tabela));
  out.push(hint('Toca num mês para ver os pagamentos e os custos, ou mudar a renda desse mês (isento, meia renda). Desliza a tabela para o lado se não couber.'));

  // 4. Para onde vai o dinheiro (custos por despesa)
  const porNome = {};
  passados.forEach(x => x.custos.forEach(d => { const n = d.descricao || d.categoria || 'Sem descrição'; porNome[n] = r2((porNome[n] || 0) + minhaParte(d)); }));
  const nomes = Object.keys(porNome).sort((a, b) => porNome[b] - porNome[a]), maxC = nomes.length ? porNome[nomes[0]] : 0;
  out.push(glabel('Custos por tipo'));
  out.push(nomes.length ? lista(nomes.map((n, k) => h('div', { class: 'catrow' },
    h('div', { class: 'cattop' }, h('span', { text: n }), h('span', { class: 'num', text: fmt(porNome[n]) + (custoT ? ' · ' + Math.round(porNome[n] / custoT * 100) + '%' : '') })),
    h('div', { class: 'bar ' + CORES[k % CORES.length], style: 'width:' + Math.max(2, Math.round(porNome[n] / (maxC || 1) * 100)) + '%', 'aria-hidden': 'true' }))))
    : hint('Ainda não há despesas com a categoria «' + im.categoria + '». As fixas (prestação, condomínio, seguro) entram sozinhas todos os meses.'));
  out.push(hint('Custos = despesas com a categoria «' + im.categoria + '», incluindo as fixas. Quando uma fixa muda de valor, os meses anteriores ficam com o valor antigo. Antes de impostos.'));
  out.push(h('div', { class: 'linha-acoes' }, novoImovel));
  return out;
}

// Detalhe de um mês: renda desse mês, pagamentos, custos e resultado
function abrirMesImovel(i, m) {
  const x = mesesDoInquilino(i).find(r => r.m === m);
  if (!x) return;
  const base = Number(i.renda), meia = r2(base / 2), a = x.ajuste;
  const modoIni = !a ? 'normal' : Number(a.valor) === 0 ? 'isento' : Math.abs(Number(a.valor) - meia) < 0.005 ? 'meia' : 'outro';
  const outro = campoValor(modoIni === 'outro' ? a.valor : null, 'Valor da renda deste mês');
  const gOutro = group(grow('Valor (€)', outro));
  const draw = v => { gOutro.hidden = v !== 'outro'; };
  const modo = escolha([['Normal · ' + fmtC(base), 'normal'], ['Isento', 'isento'], ['Meia · ' + fmtC(meia), 'meia'], ['Outro valor', 'outro']], modoIni, 'Renda deste mês', false, draw);
  draw(modoIni);
  let s;
  const irPara2 = fn => () => { s.fechar(); fn(); };
  const pags = x.rs.map(r => h('button', { type: 'button', class: 'lrow', onclick: irPara2(() => abrirPagamento(i, r)) },
    h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: 'Pagamento recebido' }), h('div', { class: 'rsub', text: [diaCurto(r.data), r.nota].filter(Boolean).join(' · ') })),
    h('div', { class: 'rval pos', text: '+' + fmt(r.valor) }), h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' })));
  const custos = x.custos.slice().sort((p, q2) => Number(q2.valor) - Number(p.valor)).map(d => h('button', { type: 'button', class: 'lrow', onclick: irPara2(() => abrirDespesa(d)) },
    h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: d.descricao || 'Sem descrição' }),
      h('div', { class: 'rsub' + (d.estimado ? ' warn' : ''), text: [diaCurto(d.data), d.recorrente_id ? 'fixa' : null, d.estimado ? 'estimativa' : null, !d.pago ? 'por pagar' : null].filter(Boolean).join(' · ') })),
    h('div', { class: 'rval', text: '− ' + (d.estimado ? '≈ ' : '') + fmt(minhaParte(d)) }), h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' })));
  const falta = x.recebido < x.devida - 0.005 ? r2(x.devida - x.recebido) : 0;
  s = sheet(cap(mesMin(m)), [
    h('div', { class: 'split', style: 'margin-bottom:10px' }, pilulaEstado(x)),
    glabel('Renda deste mês', 'h3'),
    group(h('div', { class: 'pad' }, modo.el)), gOutro,
    glabel('Pagamentos', 'h3'),
    pags.length ? lista(pags) : hint(x.devida === 0 ? 'Mês isento: não há renda a receber.' : 'Ainda não registaste nenhum pagamento deste mês. Vence a ' + diaLongo(x.venc).replace('Hoje · ', '') + '.'),
    falta || !pags.length ? h('button', { type: 'button', class: 'btn ghost', text: 'Registar pagamento de ' + nomeMesCurto(m), onclick: irPara2(() => abrirPagamento(i, null, m)) }) : null,
    h('div', { style: 'height:18px' }),
    glabel('Custos de ' + nomeMesCurto(m), 'h3'),
    m > mesAtual() ? hint('Os custos entram quando o mês chegar.') : custos.length ? lista(custos) : hint('Sem despesas «' + imovelAtual().categoria + '» neste mês.'),
    h('div', { style: 'height:18px' }),
    group(kv('Renda devida', fmt(x.devida)), kv('Recebido', fmt(x.recebido), 'pos'), kv('Custos', '− ' + fmt(x.custoT)),
      kv('Resultado do mês', sinal(x.resultado), 'strong ' + (x.resultado < -0.005 ? 'neg' : 'pos')),
      kv('Acumulado', sinal(x.acum), x.acum < -0.005 ? 'neg' : 'pos'))
  ], async () => {
    const v = modo.valor();
    let valor = v === 'isento' ? 0 : v === 'meia' ? meia : v === 'outro' ? validarValor(s, outro, true) : null;
    if (v === 'outro' && valor === null) return false;
    if (v === 'normal') { if (a) await q(sb.from('rendas_mes').delete().eq('id', a.id)); }
    else {
      const nota = v === 'isento' ? 'Isento' : v === 'meia' ? 'Meia renda' : null;
      if (a) await q(sb.from('rendas_mes').update({ valor: valor, nota: nota }).eq('id', a.id));
      else await q(sb.from('rendas_mes').insert({ inquilino_id: i.id, mes: m, valor: valor, nota: nota }));
    }
    await carregarImoveis(); render(); toast('Renda de ' + nomeMesCurto(m) + ': ' + (v === 'normal' ? fmtC(base) : v === 'isento' ? 'isento' : fmtC(valor)));
  });
}

// Pagamento recebido do inquilino: valor, a que mês se refere e data
function abrirPagamento(i, r, mesPreset) {
  const novo = !r, im = imovelAtual(), rows = mesesDoInquilino(i), mA = mesAtual();
  const emFalta = mesEmFalta(rows);
  const mesIni = r ? mesDoReceb(r) : (mesPreset || (emFalta ? emFalta.m : (rows.length && rows[rows.length - 1].m >= mA ? addMes(rows[rows.length - 1].m, 1) : mA)));
  const faltaEm = m => { const x = rows.find(y => y.m === m); return x ? r2(x.devida - x.recebido) : rendaDoMes(i, m); };
  const sug = r ? null : Math.max(0, faltaEm(mesIni)) || rendaDoMes(i, mesIni);
  const valor = h('input', { class: 'valorin pos', type: 'text', inputmode: 'decimal', placeholder: '0,00', 'aria-label': 'Valor recebido', 'aria-required': 'true',
    value: r ? toInput(r.valor) : (sug ? toInput(sug) : '') });
  const opcoes = [];
  const fimOp = [addMes(mA, 2), mesIni].sort()[1];
  for (let m = mesDe(i.inicio); m <= fimOp; m = addMes(m, 1)) opcoes.push(m);
  const mesSel = h('select', { class: 'ginput', 'aria-label': 'Referente a' }, opcoes.map(m => h('option', { value: m, text: cap(mesMin(m)), selected: m === mesIni })));
  const data = h('input', { class: 'ginput', type: 'date', 'aria-label': 'Data', 'aria-required': 'true', value: r ? r.data : hojeISO() });
  const nota = h('input', { class: 'ginput', type: 'text', maxlength: '120', placeholder: 'Opcional', 'aria-label': 'Nota', value: r ? (r.nota || '') : '' });
  const info = h('div', { class: 'split' });
  const desenhar = () => {
    const m = mesSel.value, dev = rendaDoMes(i, m), x = rows.find(y => y.m === m), ja = x ? x.recebido - (r && mesDoReceb(r) === m ? Number(r.valor) : 0) : 0;
    info.textContent = 'renda de ' + nomeMesCurto(m) + ': ' + (dev === 0 ? 'isento' : fmt(dev)) + (ja > 0.005 ? ' · já recebeste ' + fmt(ja) : '');
  };
  mesSel.addEventListener('change', () => {
    desenhar();
    if (novo) { const f = faltaEm(mesSel.value); valor.value = toInput(f > 0 ? f : rendaDoMes(i, mesSel.value)); }
  });
  desenhar();
  let s;
  s = sheet(novo ? 'Pagamento de ' + i.nome : 'Editar pagamento', [valor, info,
    group(grow('Referente a', mesSel), grow('Data', data), grow('Nota', nota)),
    hint('Escreve o valor que recebeste. Se for diferente da renda desse mês, aparece «Errado» com a diferença.'),
    novo ? null : botaoApagar('Apagar pagamento', 'Apagar este pagamento?', fmt(r.valor) + ' de ' + diaCurto(r.data) + '.', async () => {
      await q(sb.from('recebimentos').delete().eq('id', r.id)); s.fechar(); await carregarImoveis(); render(); toast('Pagamento apagado');
    }, () => s)], async () => {
    const v = validarValor(s, valor); if (v === null) return false;
    if (!data.value) return s.erro('Indica a data.', data);
    const payload = { imovel_id: im.id, inquilino_id: i.id, valor: v, data: data.value, nota: nota.value.trim() || null, tipo: 'renda', mes_ref: mesSel.value };
    if (novo) await q(sb.from('recebimentos').insert(payload));
    else await q(sb.from('recebimentos').update(payload).eq('id', r.id));
    await carregarImoveis(); render();
    const x = mesesDoInquilino(i).find(y => y.m === mesSel.value);
    toast(x ? nomeMesCurto(x.m).replace(/^./, c => c.toUpperCase()) + ': ' + (x.estado === 'certo' ? 'certo' : x.estado === 'errado' ? (x.dif < 0 ? 'falta ' + fmt(-x.dif) : 'a mais ' + fmt(x.dif)) : 'registado') : 'Pagamento registado');
  });
  valor.focus(); valor.select();
}
function abrirImovel(im) {
  const novo = !im;
  const nome = h('input', { class: 'ginput', type: 'text', maxlength: '40', autocapitalize: 'words', 'aria-label': 'Nome do imóvel', 'aria-required': 'true', placeholder: 'Ex.: T1 Esmoriz', value: im ? im.nome : '' });
  const cats = listaCats(im ? im.categoria : null);
  const ini = im ? im.categoria : (cats.find(c => /esmoriz|t1|arrend/i.test(c)) || '');
  const cat = h('select', { class: 'ginput', 'aria-label': 'Categoria das despesas' }, h('option', { value: '', text: 'Escolher…' }),
    cats.map(c => h('option', { value: c, text: c, selected: c === ini })));
  let s;
  s = sheet(novo ? 'Configurar imóvel' : 'Editar imóvel', [group(grow('Nome', nome), grow('Categoria das despesas', cat)),
    hint('As despesas com esta categoria contam como despesas do imóvel. Cria a categoria em Ajustes, se ainda não existir.'),
    novo ? null : botaoApagar('Apagar imóvel', 'Apagar «' + im.nome + '»?', 'Apaga também os inquilinos e os recebimentos registados. As despesas não são apagadas.', async () => {
      await q(sb.from('imoveis').delete().eq('id', im.id)); s.fechar(); await carregarImoveis(); render(); toast('Imóvel apagado');
    }, () => s)], async () => {
    const n = nome.value.trim();
    if (!n) return s.erro('Dá um nome ao imóvel.', nome);
    if (!cat.value) return s.erro('Escolhe a categoria das despesas do imóvel.', cat);
    if (novo) { const r = await q(sb.from('imoveis').insert({ nome: n, categoria: cat.value }).select()); if (r && r[0]) S.imovelSel = r[0].id; }
    else await q(sb.from('imoveis').update({ nome: n, categoria: cat.value }).eq('id', im.id));
    await carregarImoveis(); render(); toast(novo ? 'Imóvel configurado' : 'Imóvel guardado');
  });
  if (novo) nome.focus();
}
function abrirInquilino(i) {
  const novo = !i, im = imovelAtual();
  const nome = h('input', { class: 'ginput', type: 'text', maxlength: '60', autocapitalize: 'words', 'aria-label': 'Nome do inquilino', 'aria-required': 'true', placeholder: 'Ex.: Ana Silva', value: i ? i.nome : '' });
  const inicio = h('input', { class: 'ginput', type: 'date', 'aria-label': 'Data de início', 'aria-required': 'true', value: i ? i.inicio : hojeISO() });
  const renda = h('input', { class: 'ginput num', type: 'text', inputmode: 'decimal', placeholder: '0,00', 'aria-label': 'Renda mensal', 'aria-required': 'true', value: i ? toInput(i.renda) : '' });
  const dia = h('input', { class: 'ginput num', type: 'text', inputmode: 'numeric', placeholder: '1 a 31', 'aria-label': 'Dia de pagamento', value: i ? String(i.dia_pagamento) : '8' });
  let s;
  s = sheet(novo ? 'Novo inquilino' : 'Editar inquilino', [
    group(grow('Nome', nome), grow('Data de início', inicio)),
    group(grow('Renda mensal (€)', renda), grow('Dia de pagamento', dia)),
    hint('A rentabilidade conta a partir do mês de início. Meses com renda diferente (isento, meia renda) mudam-se tocando no mês, na tabela. Se a renda mudar para sempre, atualiza-a aqui.'),
    novo ? null : botaoApagar('Apagar inquilino', 'Apagar «' + i.nome + '»?', 'Os recebimentos ficam, sem inquilino associado.', async () => {
      await q(sb.from('inquilinos').delete().eq('id', i.id)); s.fechar(); await carregarImoveis(); render(); toast('Inquilino apagado');
    }, () => s)], async () => {
    const n = nome.value.trim();
    if (!n) return s.erro('Escreve o nome do inquilino.', nome);
    if (!inicio.value) return s.erro('Indica a data de início.', inicio);
    const v = validarValor(s, renda); if (v === null) return false;
    const d = parseInt(dia.value, 10);
    if (!(d >= 1 && d <= 31)) return s.erro('O dia tem de ser entre 1 e 31.', dia);
    const payload = { imovel_id: im.id, nome: n, renda: v, dia_pagamento: d, inicio: inicio.value, fim: null };
    if (novo) await q(sb.from('inquilinos').insert(payload)); else await q(sb.from('inquilinos').update(payload).eq('id', i.id));
    await carregarImoveis(); render(); toast(novo ? 'Inquilino adicionado' : 'Inquilino guardado');
  });
  if (novo) nome.focus();
}

// ===================== Fixas =====================
function linhaFixa(x) {
  return h('button', { type: 'button', class: 'lrow' + (x.ativa ? '' : ' off'), onclick: () => abrirFixa(x) },
    h('div', { class: 'rmain' },
      h('div', { class: 'rtitle', text: x.nome }),
      h('div', { class: 'rsub', text: ['Dia ' + x.dia_vencimento, comum(x) ? 'Comum · tua parte ' + fmt(minhaParte(x)) : null,
        x.variavel ? 'Variável' : null, x.debito_direto ? 'Débito direto' + (nomeConta(x.conta_id) ? ' · ' + nomeConta(x.conta_id) : '') : null, x.para_conta_id != null ? 'Transferência' : null,
        x.ativa ? null : 'Pausada'].filter(Boolean).join(' · ') })),
    h('div', { class: 'rval', text: (x.variavel ? '≈ ' : '') + fmt(x.valor) }),
    h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' }));
}
function viewFixas() {
  const ativas = S.fixas.filter(x => x.ativa && x.para_conta_id == null);
  if (!S.fixas.length) return [vazio('Ainda não tens despesas fixas: renda, água, luz, ginásio…', 'Adicionar despesa fixa', () => abrirFixa())];
  const temVar = ativas.some(x => x.variavel) ? '≈ ' : '';
  const out = [glabel('Por mês'), group(
    kv('Total', temVar + fmt(soma(ativas, x => x.valor)), 'strong'),
    ativas.some(comum) ? kv('A tua parte', temVar + fmt(soma(ativas, minhaParte))) : null)];
  const minhas = S.fixas.filter(x => !comum(x)), comuns = S.fixas.filter(comum);
  if (comuns.length) out.push(glabel('Em comum'), lista(comuns.map(linhaFixa)));
  if (minhas.length) out.push(glabel(comuns.length ? 'Só minhas' : 'Despesas fixas'), lista(minhas.map(linhaFixa)));
  out.push(hint('Cada fixa entra todos os meses como «por pagar» no dia certo, e a agenda do iPhone avisa-te na véspera. Se apagares a deste mês, não volta a aparecer.'));
  return out;
}

function linhaCopiar(label, valor, mostrar) {
  return grow(h('span', { class: 'glab', text: label }),
    h('div', { style: 'display:flex;align-items:center;gap:10px;min-width:0' },
      h('span', { class: 'mono', text: mostrar || valor }),
      h('button', { type: 'button', class: 'link b', text: 'Copiar', 'aria-label': 'Copiar ' + label, onclick: () => copiar(valor) })));
}
function viewAjustes() {
  const c = S.config || {};
  const url = SUPABASE_URL + '/rest/v1/rpc/registar_apple_pay';
  const tk = c.token_atalho || '';
  return [
    glabel('Fundo de emergência'),
    group(grow('Meta por mês', h('input', { class: 'ginput', type: 'text', inputmode: 'decimal', 'aria-label': 'Meta mensal do fundo de emergência', value: fmt(c.meta_poupanca ?? 500),
      onchange: e => { const v = parseNum(e.target.value); if (!ok(v) || v < 0 || v > 100000) { toast('Escreve um valor entre 0 e 100 000 €', true); e.target.value = fmt(c.meta_poupanca ?? 500); return; } guardarConfig({ meta_poupanca: r2(v) }); } }))),
    hint('O que registas na categoria Poupança conta para a meta e não entra nos gastos. 0 esconde o cartão.'),

    glabel('Categorias'),
    lista(S.categorias.map(c => h('button', { type: 'button', class: 'lrow', onclick: () => abrirCategoria(c) },
      h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: c.nome })),
      h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' })))),
    h('div', { class: 'linha-acoes' }, h('button', { type: 'button', class: 'link b', text: 'Nova categoria', onclick: () => abrirCategoria(null) })),
    hint('Ex.: «Casa Aveiro» e «Casa Esmoriz» em vez de só «Casa». Mudar o nome muda também as tuas despesas e fixas com essa categoria.'),

    glabel('Contas bancárias'),
    S.contas.length ? lista(S.contas.map(c => h('button', { type: 'button', class: 'lrow', onclick: () => abrirContaNome(c) },
      h('div', { class: 'rmain' }, h('div', { class: 'rtitle', text: c.nome })),
      h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' })))) : null,
    h('div', { class: 'linha-acoes' }, h('button', { type: 'button', class: 'link b', text: 'Nova conta', onclick: () => abrirContaNome(null) })),
    hint('Só o nome, para saberes de onde sai cada débito direto. A app não segue saldos.'),

    glabel('Atalho do iPhone · registo automático'),
    group(
      linhaCopiar('URL Wallet', url, 'rpc/registar_apple_pay'),
      linhaCopiar('URL banco', SUPABASE_URL + '/rest/v1/rpc/registar_notificacao', 'rpc/registar_notificacao'),
      linhaCopiar('Chave', SUPABASE_KEY, SUPABASE_KEY.slice(0, 18) + '…'),
      linhaCopiar('Token', tk, tk ? tk.slice(0, 8) + '…' + tk.slice(-4) : '—')
    ),
    hint('As compras que chegam pela Wallet ou pelo banco entram como pagas e só tuas, em «Por rever». Abre-as para pôr a categoria ou passá-las para «em comum». O token é a tua chave pessoal: não o partilhes.'),

    glabel('Google Calendar'),
    group(grow(h('span', { class: 'glab', text: c.google_ics ? 'Ligado · só leitura' : 'Desligado' }),
      h('button', { type: 'button', class: 'link b', text: c.google_ics ? 'Mudar' : 'Ligar', onclick: abrirGoogle }))),
    hint('Os teus eventos do Google aparecem em Hoje e na Agenda. A app nunca escreve no Google.'),

    glabel('Botão Action · tarefas por voz'),
    group(linhaCopiar('URL tarefa', SUPABASE_URL + '/rest/v1/rpc/capturar', 'rpc/capturar'),
      grow('Passo a passo', h('button', { type: 'button', class: 'link b', text: 'Ver passos', onclick: abrirPassosAtalho }))),

    ...blocoFeeds(),

    glabel('Segurança'),
    pinPossivel() ? group(grow('PIN de 4 dígitos', h('button', { type: 'button', class: 'link b', text: 'Mudar PIN', onclick: mudarPin }))) : null,
    hint(pinPossivel() ? 'O PIN fica só neste iPhone. A app pede-o ao abrir e quando voltas a ela depois de 1 minuto fora. 5 tentativas erradas terminam a sessão.' : 'Este navegador não deixa guardar o PIN.'),

    glabel('Conta'),
    group(kv('Sessão', S.user ? S.user.email : '—')),
    h('button', { type: 'button', class: 'btn danger', text: 'Terminar sessão', onclick: async () => { await sb.auth.signOut(); } }),
    hint('GPP Dashboard ' + VERSAO)
  ];
}

function abrirContaNome(c) {
  const novo = !c;
  const nome = h('input', { class: 'ginput', type: 'text', maxlength: '40', autocapitalize: 'words', 'aria-label': 'Nome da conta', 'aria-required': 'true', placeholder: 'Ex.: CGD', value: c ? c.nome : '' });
  let s;
  s = sheet(novo ? 'Nova conta' : 'Editar conta', [group(grow('Nome', nome)),
    novo ? null : botaoApagar('Apagar conta', 'Apagar «' + c.nome + '»?', 'Os débitos diretos desta conta ficam sem conta escolhida.', async () => {
      await q(sb.from('contas').update({ ativa: false }).eq('id', c.id));
      s.fechar(); await carregarContas(); render(); toast('Conta apagada');
    }, () => s)], async () => {
    const n = nome.value.trim();
    if (!n) return s.erro('Dá um nome à conta.', nome);
    if (S.contas.some(x => (!c || x.id !== c.id) && x.nome.trim().toLowerCase() === n.toLowerCase())) return s.erro('Já existe uma conta com esse nome.', nome);
    if (novo) await q(sb.rpc('criar_conta', { p_nome: n, p_tipo: 'corrente', p_saldo: null, p_principal: false }));
    else await q(sb.from('contas').update({ nome: n }).eq('id', c.id));
    await carregarContas(); render();
    toast(novo ? 'Conta criada' : 'Conta guardada');
  });
  nome.focus();
}

function abrirCategoria(c) {
  const novo = !c;
  const nome = h('input', { class: 'ginput', type: 'text', maxlength: '30', autocapitalize: 'sentences', 'aria-label': 'Nome da categoria', 'aria-required': 'true', placeholder: 'Ex.: Casa Esmoriz', value: c ? c.nome : '' });
  let s;
  s = sheet(novo ? 'Nova categoria' : 'Editar categoria', [group(grow('Nome', nome)),
    novo ? null : botaoApagar('Apagar categoria', 'Apagar «' + c.nome + '»?', 'Deixa de aparecer na lista. As despesas que já a têm mantêm o nome.', async () => {
      await q(sb.from('categorias').delete().eq('id', c.id));
      s.fechar(); await carregarCategorias(); render(); toast('Categoria apagada');
    }, () => s)], async () => {
    const n = nome.value.trim();
    if (!n) return s.erro('Dá um nome à categoria.', nome);
    if (S.categorias.some(x => (!c || x.id !== c.id) && x.nome.trim().toLowerCase() === n.toLowerCase())) return s.erro('Já existe uma categoria com esse nome.', nome);
    if (novo) await q(sb.from('categorias').insert({ nome: n, ordem: S.categorias.reduce((m, x) => Math.max(m, x.ordem), 0) + 1 }));
    else if (n !== c.nome) await q(sb.rpc('renomear_categoria', { p_id: c.id, p_nome: n }));
    await carregarCategorias(); await carregarFixas(); await recarregar();
    toast(novo ? 'Categoria criada' : 'Categoria guardada');
  });
  nome.focus();
}

// ===================== Folhas de edição =====================
const interruptor = (checked, label) => h('input', { type: 'checkbox', role: 'switch', class: 'switch', checked: !!checked, 'aria-label': label });
function validarValor(s, campo) {
  const v = parseNum(campo.value);
  if (!ok(v) || v <= 0) { s.erro('Indica um valor maior que zero.', campo); return null; }
  return v;
}
// Bloco "em comum": quem pagou e a tua parte (%) — devolve os campos para gravar
function blocoComum(x, valorInput, preset) {
  const c = S.casal;
  if (!c) return null;
  const ligado = x ? comum(x) : !!preset.comum;
  const sw = interruptor(ligado, 'Em comum com ' + ELA());
  const quem = escolha([['Eu', 'eu'], [ELA(), 'outro']], x && comum(x) && !pagouEu(x) ? 'outro' : 'eu', 'Quem pagou');
  const pctIni = x && comum(x) ? pctEu(x) : Number(c.eu.pct);
  const pct = h('input', { class: 'ginput num', type: 'text', inputmode: 'decimal', maxlength: '6', 'aria-label': 'A tua parte em percentagem', value: String(pctIni).replace('.', ',') });
  const info = h('div', { class: 'split', 'aria-live': 'polite' });
  const rQuem = h('div', { class: 'pad' }, h('div', { class: 'glab', style: 'margin-bottom:8px', text: 'Quem pagou' }), quem.el);
  const rPct = grow('A tua parte (%)', pct);
  const draw = () => {
    rQuem.hidden = rPct.hidden = !sw.checked;
    const v = parseNum(valorInput.value), p = parseNum(pct.value);
    info.hidden = !(sw.checked && ok(v) && v > 0 && ok(p) && p >= 0 && p <= 100);
    if (!info.hidden) info.textContent = 'Tu ' + fmt(r2(v * p / 100)) + ' · ' + ELA() + ' ' + fmt(r2(v - r2(v * p / 100)));
  };
  [sw, pct, valorInput].forEach(el => el.addEventListener(el === sw ? 'change' : 'input', draw));
  draw();
  return {
    info: info,
    group: group(grow('Em comum com ' + ELA(), sw), rQuem, rPct),
    ler: s => {
      if (!sw.checked) return { casal_id: null, pago_por_membro: null, pct_m1: null };
      const p = parseNum(pct.value);
      if (!ok(p) || p < 0 || p > 100) { s.erro('A tua parte tem de ser entre 0 e 100%.', pct); return null; }
      const euM1 = c.eu.ordem === 1;
      return { casal_id: c.id, pago_por_membro: quem.valor() === 'eu' ? c.eu.membro_id : c.outro.membro_id, pct_m1: euM1 ? p : r2(100 - p) };
    }
  };
}

function abrirDespesa(x, preset) {
  const novo = !x; preset = preset || {};
  const st = { categoria: x ? x.categoria : null };
  const dataDefault = S.mes === mesAtual() ? hojeISO() : S.mes;
  const valor = h('input', { class: 'valorin', type: 'text', inputmode: 'decimal', placeholder: '0,00', 'aria-label': 'Valor', 'aria-required': 'true',
    value: x ? toInput(x.valor) : (ok(preset.valor) ? toInput(preset.valor) : '') });
  const desc = h('input', { class: 'ginput', type: 'text', autocapitalize: 'sentences', 'aria-label': 'Descrição',
    placeholder: x && x.comerciante ? x.comerciante : 'Ex.: Jantar', value: x ? (x.descricao || '') : '' });
  const data = h('input', { class: 'ginput', type: 'date', value: x ? x.data : dataDefault, 'aria-label': 'Data', 'aria-required': 'true' });
  const swPago = interruptor(x ? (x.pago || preset.marcarPaga) : true, 'Já está paga');
  let tocouPago = !!x;
  swPago.addEventListener('change', () => { tocouPago = true; });
  data.addEventListener('change', () => { if (!tocouPago && data.value) swPago.checked = data.value <= hojeISO(); });
  const bc = blocoComum(x, valor, preset);
  // Única ou fixa (repete todos os meses: crédito, ginásio, água…)
  const fixaDe = x && x.recorrente_id ? S.fixas.find(f => f.id === x.recorrente_id) : null;
  const podeRepetir = novo || (x && !x.recorrente_id);
  const rep = { on: !!preset.repete };
  const swDebR = podeRepetir ? interruptor(false, 'Débito direto') : null;
  const rDebR = podeRepetir ? grow('Débito direto', swDebR) : null;
  const swVarR = podeRepetir ? interruptor(false, 'Valor variável') : null;
  const rVarR = podeRepetir ? grow('Valor variável', swVarR) : null;
  const contaR = podeRepetir ? seletorConta(null) : null;
  const grpRep = podeRepetir ? group(rDebR, contaR.row, rVarR) : null;
  const notaRep = podeRepetir ? hint(novo
    ? 'Entra todos os meses neste dia como «por pagar», e a agenda do iPhone avisa-te na véspera. Com valor variável (água, luz), o valor é uma estimativa e em cada mês escreves o da fatura.'
    : 'Esta fica como está; a partir do próximo mês entra sozinha no mesmo dia, como «por pagar».') : null;
  const rDesc = grow('Descrição', desc);
  if (notaRep) notaRep.style.margin = '-10px 16px 18px';
  const drawRep = () => {
    if (!podeRepetir) return;
    grpRep.hidden = notaRep.hidden = !rep.on;
    contaR.row.hidden = !(rep.on && swDebR.checked);
    const t = rep.on ? 'Nome' : 'Descrição';
    rDesc.firstChild.textContent = t; desc.setAttribute('aria-label', t);
    desc.placeholder = rep.on ? 'Ex.: Crédito habitação' : (x && x.comerciante ? x.comerciante : 'Ex.: Jantar');
  };
  const tipoEsc = podeRepetir ? escolha([['Única', 'unica'], ['Fixa · todos os meses', 'fixa']], rep.on ? 'fixa' : 'unica', 'Tipo de despesa', false, v => { rep.on = v === 'fixa'; drawRep(); }) : null;
  if (podeRepetir) { swDebR.addEventListener('change', drawRep); drawRep(); }
  const linhaFixaDe = !podeRepetir ? group(grow(h('span', { class: 'glab', text: 'Despesa fixa' + (fixaDe ? ' · dia ' + fixaDe.dia_vencimento : '') }),
    fixaDe ? h('button', { type: 'button', class: 'link b', text: 'Gerir fixa', onclick: () => { s.fechar(); abrirFixa(fixaDe); } }) : h('span', { class: 'gval', text: 'todos os meses' }))) : null;

  let origem = null;
  if (x && x.origem === 'apple_pay') origem = [fonteTxt(x), x.cartao, x.comerciante].filter(Boolean).join(' · ');
  if (x && x.origem === 'recorrente') origem = x.estimado ? 'Valor estimado pela média das últimas faturas. Escreve o valor real e guarda.' : 'Lançada a partir de uma despesa fixa';
  if (x && S.user && x.owner !== S.user.id) origem = 'Registada por ' + ELA() + (origem ? ' · ' + origem : '');
  const titulo = x ? (x.descricao || x.comerciante || 'Sem descrição') : '';

  let s;
  const conteudo = [
    valor, bc ? bc.info : null,
    origem ? hint(origem, x && x.estimado ? 'center warn' : 'center') : null,
    tipoEsc ? group(h('div', { class: 'pad' }, tipoEsc.el)) : linhaFixaDe,
    group(rDesc, grow('Data', data), grow('Já está paga', swPago)),
    grpRep, notaRep,
    bc ? bc.group : null,
    glabel('Categoria', 'h3'),
    group(h('div', { class: 'pad' }, chips(listaCats(st.categoria), st))),
    x && x.origem === 'apple_pay' && x.comerciante ? h('p', { class: 'hint', style: 'margin-top:-10px', text: 'A categoria fica memorizada para «' + x.comerciante + '».' }) : null,
    novo ? null : botaoApagar('Apagar despesa', 'Apagar esta despesa?', '«' + titulo + '» · ' + fmt(x.valor) + (comum(x) ? '. Desaparece também para ' + ELA() : '') + '. Não dá para desfazer.', async () => {
      await q(sb.from('despesas').delete().eq('id', x.id));
      s.fechar(); await recarregar(); toast('Despesa apagada');
    }, () => s)
  ];
  const tit = preset.marcarPaga ? 'Confirmar e pagar' : novo ? (preset.comum ? 'Nova despesa em comum' : 'Nova despesa') : x.estimado ? 'Confirmar fatura' : 'Editar despesa';
  s = sheet(tit, conteudo, async () => {
    const v = validarValor(s, valor); if (v === null) return false;
    if (!data.value) return s.erro('Indica a data.', data);
    const cc = bc ? bc.ler(s) : { casal_id: x ? x.casal_id : null }; if (!cc) return false;
    const payload = Object.assign({ valor: v, descricao: desc.value.trim() || null, data: data.value, categoria: st.categoria, pago: swPago.checked, estimado: false }, cc);
    if (podeRepetir && rep.on) {
      if (!payload.descricao) return s.erro('Dá um nome à despesa fixa (ex.: Crédito habitação).', desc);
      const mesD = data.value.slice(0, 8) + '01';
      const dia = Number(data.value.slice(8, 10));
      if (!novo) {   // uma despesa já registada passa a repetir-se a partir do mês seguinte
        const prox = addMes(mesD, 1);
        const fx = await q(sb.from('despesas_recorrentes').insert(Object.assign({ nome: payload.descricao, valor: v, dia_vencimento: dia,
          categoria: st.categoria, debito_direto: swDebR.checked, conta_id: swDebR.checked ? contaR.ler() : null, variavel: swVarR.checked, inicio: prox }, cc)).select());
        await q(sb.from('despesas').update(Object.assign({}, payload, { recorrente_id: fx && fx[0] ? fx[0].id : null })).eq('id', x.id));
        await carregarFixas(); await recarregar();
        toast('Passa a repetir todos os meses a partir de ' + mesMin(prox));
        return;
      }
      const fx = await q(sb.from('despesas_recorrentes').insert(Object.assign({ nome: payload.descricao, valor: v, dia_vencimento: Number(data.value.slice(8, 10)),
        categoria: st.categoria, debito_direto: swDebR.checked, conta_id: swDebR.checked ? contaR.ler() : null, variavel: swVarR.checked, inicio: mesD }, cc)).select());
      const fid = fx && fx[0] && fx[0].id;
      await q(sb.rpc('gerar_recorrentes', { p_mes: mesD }));
      if (fid && swPago.checked) await q(sb.from('despesas').update({ pago: true, estimado: false }).eq('recorrente_id', fid).eq('mes', mesD));
      await carregarFixas(); await recarregar();
      toast('Despesa fixa criada · repete todos os meses no dia ' + Number(data.value.slice(8, 10)));
      return;
    }
    if (novo) await q(sb.from('despesas').insert(payload));
    else await q(sb.from('despesas').update(payload).eq('id', x.id));
    const mesD = payload.data.slice(0, 8) + '01';
    if (x && x.estimado) await carregarFixas();
    await recarregar();
    toast(x && x.estimado ? 'Valor confirmado' + (payload.pago ? ' · paga' : '') : mesD === S.mes ? 'Guardado' : 'Guardado em ' + nomeMes(mesD));
  });
  if (novo && !ok(preset.valor)) valor.focus();
  else if (x && x.estimado) { valor.focus(); valor.select(); }
}

function abrirFixa(x) {
  const novo = !x;
  const st = { categoria: x ? x.categoria : null, ativa: x ? !!x.ativa : true };
  const valor = h('input', { class: 'valorin', type: 'text', inputmode: 'decimal', placeholder: '0,00', 'aria-label': 'Valor mensal', 'aria-required': 'true', value: x ? toInput(x.valor) : '' });
  const nome = h('input', { class: 'ginput', type: 'text', autocapitalize: 'sentences', placeholder: 'Ex.: Renda', 'aria-label': 'Nome', 'aria-required': 'true', value: x ? x.nome : '' });
  const dia = h('input', { class: 'ginput num', type: 'text', inputmode: 'numeric', placeholder: '1 a 31', 'aria-label': 'Dia do pagamento', 'aria-required': 'true', value: x ? String(x.dia_vencimento) : '' });
  const swDeb = interruptor(x ? x.debito_direto : false, 'Débito direto');
  const swVar = interruptor(x ? x.variavel : false, 'Valor variável');
  const splitMes = h('div', { class: 'split', text: 'por mês' });
  const rDia = grow('Dia do pagamento', dia);
  const drawDeb = () => { const t = swDeb.checked ? 'Dia do débito' : 'Dia do pagamento'; rDia.firstChild.textContent = t; dia.setAttribute('aria-label', t); };
  const drawVar = () => { splitMes.textContent = swVar.checked ? 'estimativa por mês' : 'por mês'; valor.setAttribute('aria-label', swVar.checked ? 'Valor estimado por mês' : 'Valor mensal'); };
  const contaF = seletorConta(x ? x.conta_id : null);
  const drawConta = () => { contaF.row.hidden = !swDeb.checked; };
  swDeb.addEventListener('change', drawDeb); swDeb.addEventListener('change', drawConta); swVar.addEventListener('change', drawVar); drawDeb(); drawVar(); drawConta();
  const bc = blocoComum(x, valor, {});
  const swAtiva = interruptor(st.ativa, 'Ativa');
  swAtiva.addEventListener('change', () => { st.ativa = swAtiva.checked; });
  let s;
  const conteudo = [
    valor, bc ? bc.info : null, splitMes,
    group(grow('Nome', nome), rDia, grow('Débito direto', swDeb), contaF.row, grow('Valor variável', swVar)),
    hint('Entra todos os meses como «por pagar» e a agenda do iPhone avisa-te na véspera. Com valor variável (água, luz) entra com uma estimativa até escreveres o valor da fatura.'),
    bc ? bc.group : null,
    glabel('Categoria', 'h3'), group(h('div', { class: 'pad' }, chips(listaCats(st.categoria), st))),
    novo ? null : group(grow('Ativa', swAtiva)),
    novo ? null : botaoApagar('Apagar despesa fixa', 'Apagar «' + x.nome + '»?', 'Deixa de entrar nos próximos meses. Os meses já lançados mantêm-se.', async () => {
      await q(sb.from('despesas_recorrentes').delete().eq('id', x.id));
      s.fechar(); await carregarFixas(); await recarregar(); toast('Fixa apagada');
    }, () => s)
  ];
  s = sheet(novo ? 'Nova fixa' : 'Editar fixa', conteudo, async () => {
    const v = validarValor(s, valor); if (v === null) return false;
    const n = nome.value.trim();
    if (!n) return s.erro('Dá um nome à despesa.', nome);
    const d = parseInt(dia.value, 10);
    if (!(d >= 1 && d <= 31)) return s.erro('O dia tem de ser entre 1 e 31.', dia);
    const cc = bc ? bc.ler(s) : { casal_id: x ? x.casal_id : null }; if (!cc) return false;
    const m = mesAtual(), dataMes = m.slice(0, 8) + pad2(Math.min(d, ultimoDia(m)));
    const payload = Object.assign({ nome: n, valor: v, dia_vencimento: d, categoria: st.categoria, ativa: st.ativa, debito_direto: swDeb.checked, conta_id: swDeb.checked ? contaF.ler() : null, variavel: swVar.checked }, cc);
    if (novo) await q(sb.from('despesas_recorrentes').insert(payload));
    else {
      await q(sb.from('despesas_recorrentes').update(payload).eq('id', x.id));
      // o lançamento deste mês, se ainda estiver por pagar, acompanha a fixa
      const atual = Object.assign({ descricao: n, categoria: st.categoria, data: dataMes, conta_id: payload.conta_id }, cc);
      if (!payload.variavel) { atual.valor = v; atual.estimado = false; }
      await q(sb.from('despesas').update(atual).eq('recorrente_id', x.id).eq('mes', m).eq('pago', false));
      if (payload.variavel) await q(sb.from('despesas').update({ valor: v }).eq('recorrente_id', x.id).eq('mes', m).eq('estimado', true).eq('pago', false));
    }
    await q(sb.rpc('gerar_recorrentes', { p_mes: m }));
    await carregarFixas();
    await recarregar();
    toast(novo ? 'Fixa criada · já está em «Por pagar»' : 'Fixa atualizada');
  });
  if (novo) valor.focus();
}

// ===================== Agenda =====================
const AGENDAS = ['pessoal', 'trabalho', 'bia', 'outro'];
const nomeAg = a => (a === 'bia' ? ELA() : a === 'pag' ? 'Pagamentos' : a === 'google' ? 'Google' : ({ pessoal: 'Pessoal', trabalho: 'Trabalho', outro: 'Outro' })[a] || a);
const REPETE = [['Não repete', 'nunca'], ['Semanal', 'semanal'], ['Mensal', 'mensal'], ['Anual', 'anual']];
const ALERTAS = [['Sem alerta', null], ['Na hora', 0], ['15 min antes', 15], ['1 h antes', 60], ['1 dia antes', 1440]];
const hhmm = t => (t ? String(t).slice(0, 5) : '');
const horario = ev => (ev.dia_inteiro || !ev.hora_inicio ? 'Todo o dia' : hhmm(ev.hora_inicio) + (ev.hora_fim ? '–' + hhmm(ev.hora_fim) : ''));
const FEED = SUPABASE_URL.replace('https://', '') + '/functions/v1/calendario';

// Repetições: as mesmas regras do RRULE do feed (dias que não existem no mês são saltados)
function comecaEm(ev, iso) {
  if (ev.data === iso) return true;
  if (iso < ev.data || ev.repete === 'nunca') return false;
  const [y1, m1, d1] = ev.data.split('-').map(Number), [y2, m2, d2] = iso.split('-').map(Number);
  if (ev.repete === 'semanal') return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000) % 7 === 0;
  if (ev.repete === 'mensal') return d1 === d2;
  if (ev.repete === 'anual') return d1 === d2 && m1 === m2;
  return false;
}
const duracao = ev => (ev.data_fim && ev.data_fim > ev.data ? diasEntre(ev.data, ev.data_fim) : 0);
// Dia k (0 = primeiro) da ocorrência do evento que cobre iso, ou -1
function posicaoEm(ev, iso) {
  const dur = duracao(ev);
  for (let k = 0; k <= dur; k++) if (comecaEm(ev, somaDias(iso, -k))) return k;
  return -1;
}
function itensDoMes(m) {
  const res = {}, ud = ultimoDia(m);
  const add = (iso, it) => { (res[iso] = res[iso] || []).push(it); };
  for (let d = 1; d <= ud; d++) {
    const iso = m.slice(0, 8) + pad2(d);
    S.eventos.forEach(ev => { const k = posicaoEm(ev, iso); if (k >= 0) add(iso, { tipo: 'evento', agenda: ev.agenda, ev: ev, k: k, dur: duracao(ev) }); });
  }
  for (let d = 1; d <= ud; d++) { const iso = m.slice(0, 8) + pad2(d); googleEm(iso).forEach(e => add(iso, { tipo: 'google', agenda: 'google', g: e, iso: iso })); }
  S.fixas.filter(f => f.ativa && f.para_conta_id == null).forEach(f => {
    const iso = m.slice(0, 8) + pad2(Math.min(f.dia_vencimento, ud));
    const lanc = S.despesas.find(d => d.recorrente_id === f.id);
    if (iso >= f.inicio && (!f.fim || iso <= f.fim)) add(iso, { tipo: 'pagamento', agenda: 'pag', f: f, paga: !!(lanc && lanc.pago) });
  });
  return res;
}
const chaveOrdem = it => (it.tipo === 'pagamento' ? '0' : it.tipo === 'google' ? (it.g.dia_inteiro || it.g.data < it.iso ? '1' : '2' + it.g.hora_inicio) : it.ev.dia_inteiro || !it.ev.hora_inicio || it.k > 0 ? '1' : '2' + it.ev.hora_inicio);
// Horário de um evento num dos seus dias (vários dias: começa / dia n de N / termina)
function horarioDia(ev, k, dur) {
  if (!dur) return horario(ev);
  const parte = 'Dia ' + (k + 1) + ' de ' + (dur + 1);
  if (ev.dia_inteiro || !ev.hora_inicio || (k > 0 && k < dur)) return 'Todo o dia · ' + parte;
  if (k === 0) return 'Começa às ' + hhmm(ev.hora_inicio) + ' · ' + parte;
  return (ev.hora_fim ? 'Termina às ' + hhmm(ev.hora_fim) : 'Último dia') + ' · ' + parte;
}

function linhaItemAgenda(it) {
  if (it.tipo === 'google') return linhaGoogle(it.g, it.iso);
  if (it.tipo === 'pagamento') {
    const f = it.f;
    return h('button', { type: 'button', class: 'lrow', onclick: () => abrirFixa(f) },
      h('span', { class: 'barra ag-pag', 'aria-hidden': 'true' }),
      h('div', { class: 'rmain' },
        h('div', { class: 'rtitle', text: (f.debito_direto ? 'Débito direto: ' : 'Pagar ') + f.nome }),
        h('div', { class: 'rsub', text: [it.paga ? 'Paga ✓' : f.debito_direto ? 'Sai sozinho' + (nomeConta(f.conta_id) ? ' da ' + nomeConta(f.conta_id) : '') : 'Por pagar', comum(f) ? 'Comum · tua parte ' + fmt(minhaParte(f)) : null].filter(Boolean).join(' · ') })),
      h('div', { class: 'rval', text: (f.variavel ? '≈ ' : '') + fmt(f.valor) }),
      h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' }));
  }
  const ev = it.ev;
  return h('button', { type: 'button', class: 'lrow', onclick: () => abrirEvento(ev) },
    h('span', { class: 'barra ag-' + ev.agenda, 'aria-hidden': 'true' }),
    h('div', { class: 'rmain' },
      h('div', { class: 'rtitle', text: ev.titulo }),
      h('div', { class: 'rsub', text: [horarioDia(ev, it.k || 0, it.dur || 0), ev.local, nomeAg(ev.agenda), ev.repete !== 'nunca' ? REPETE.find(r => r[1] === ev.repete)[0] : null].filter(Boolean).join(' · ') })),
    h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' }));
}

const tituloItem = it => (it.tipo === 'google' ? it.g.titulo : it.tipo === 'pagamento' ? (it.f.nome || 'Pagamento') : it.ev.titulo);
function viewAgenda() {
  const m = S.mes, [y, mo] = m.split('-').map(Number), ud = ultimoDia(m);
  if (!S.diaSel || S.diaSel.slice(0, 7) !== m.slice(0, 7)) S.diaSel = m === mesAtual() ? hojeISO() : m;
  const porDia = itensDoMes(m);
  const vazios = (new Date(y, mo - 1, 1).getDay() + 6) % 7; // semana começa à segunda
  const grid = h('div', { class: 'cal', role: 'group', 'aria-label': 'Dias de ' + mesMin(m) },
    ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map(d => h('div', { class: 'cal-dow', 'aria-hidden': 'true', text: d })),
    Array.from({ length: vazios }, () => h('div', { 'aria-hidden': 'true' })),
    Array.from({ length: ud }, (_, i) => {
      const iso = m.slice(0, 8) + pad2(i + 1), itens = porDia[iso] || [];
      const cores = itens.map(it => it.agenda).filter((a, k, arr) => arr.indexOf(a) === k).slice(0, 3);
      return h('button', {
        type: 'button', class: 'cal-dia' + (iso === hojeISO() ? ' hoje' : ''), 'aria-pressed': String(iso === S.diaSel),
        'aria-label': diaLongo(iso) + (itens.length ? ', ' + itens.length + (itens.length === 1 ? ' item' : ' itens') : ''),
        onclick: () => { S.diaSel = iso; render(); const b = document.querySelector('.cal-dia[aria-pressed="true"]'); if (b) b.focus(); }
      }, h('span', { class: 'cal-num', text: String(i + 1) }),
        h('span', { class: 'cal-pontos', 'aria-hidden': 'true' }, cores.map(c => h('i', { class: 'dot ag-' + c }))),
        h('span', { class: 'cal-evs', 'aria-hidden': 'true' }, itens.slice().sort((a, b) => (chaveOrdem(a) < chaveOrdem(b) ? -1 : 1)).slice(0, 3).map(it => h('span', { class: 'cal-ev ag-' + it.agenda, text: tituloItem(it) }))));
    }));
  if (S.config && S.config.google_ics) carregarGoogle(m, m.slice(0, 8) + pad2(ud));
  const legenda = h('div', { class: 'legenda', 'aria-hidden': 'true' },
    AGENDAS.concat(['pag'], S.config && S.config.google_ics ? ['google'] : []).map(a => h('span', null, h('i', { class: 'dot ag-' + a }), nomeAg(a))));
  const itens = (porDia[S.diaSel] || []).slice().sort((a, b) => (chaveOrdem(a) < chaveOrdem(b) ? -1 : 1));
  const out = [group(h('div', { class: 'cal-wrap' }, grid)), legenda, glabel(diaLongo(S.diaSel))];
  if (S.loading && !S.eventos.length) out.push(...carregando());
  else if (!itens.length) out.push(vazio('Nada marcado para este dia.', 'Novo evento', () => abrirEvento(null, S.diaSel)));
  else out.push(lista(itens.map(linhaItemAgenda)));
  if (S.google.erro) out.push(hint('Google Calendar: ' + S.google.erro, 'warn'));
  return out;
}

// Escolha única em chips (aria-pressed)
function escolha(opcoes, atual, rotulo, comPonto, aoMudar) {
  let valor = atual;
  const box = h('div', { class: 'chips', role: 'group', 'aria-label': rotulo });
  const btns = opcoes.map(([label, v]) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(v === valor),
    onclick: () => { valor = v; btns.forEach((b, i) => b.setAttribute('aria-pressed', String(opcoes[i][1] === valor))); if (aoMudar) aoMudar(valor); }
  }, comPonto ? h('i', { class: 'dot ag-' + v, 'aria-hidden': 'true' }) : null, label));
  box.append(...btns);
  return { el: box, valor: () => valor };
}

function abrirEvento(ev, dataPreset) {
  const novo = !ev;
  const titulo = h('input', { class: 'ginput', type: 'text', autocapitalize: 'sentences', maxlength: '120', placeholder: 'Ex.: Jantar com a ' + ELA(), 'aria-label': 'Título', 'aria-required': 'true', value: ev ? ev.titulo : '', style: 'text-align:left' });
  const data = h('input', { class: 'ginput', type: 'date', value: ev ? ev.data : (dataPreset || hojeISO()), 'aria-label': 'Data', 'aria-required': 'true' });
  const dataFim = h('input', { class: 'ginput', type: 'date', value: ev ? (ev.data_fim || ev.data) : data.value, 'aria-label': 'Data de fim', 'aria-required': 'true' });
  // mudar o início arrasta o fim (mantém a duração), como no Calendário do iPhone
  let dataAnt = data.value;
  const arrastar = () => {
    if (data.value && dataAnt && dataFim.value && data.value !== dataAnt) dataFim.value = somaDias(data.value, Math.max(0, diasEntre(dataAnt, dataFim.value)));
    if (data.value) dataAnt = data.value;
  };
  data.addEventListener('input', arrastar); data.addEventListener('change', arrastar);
  const swDia = interruptor(ev ? ev.dia_inteiro : false, 'Todo o dia');
  const ini = h('input', { class: 'ginput', type: 'time', value: ev ? hhmm(ev.hora_inicio) : '', 'aria-label': 'Início' });
  const fim = h('input', { class: 'ginput', type: 'time', value: ev ? hhmm(ev.hora_fim) : '', 'aria-label': 'Fim' });
  const rIni = grow('Começa', h('div', { class: 'inline datahora' }, data, ini)), rFim = grow('Termina', h('div', { class: 'inline datahora' }, dataFim, fim));
  const drawDia = () => { ini.hidden = fim.hidden = swDia.checked; };
  swDia.addEventListener('change', drawDia); drawDia();
  const agenda = escolha(AGENDAS.map(a => [nomeAg(a), a]), ev ? ev.agenda : 'pessoal', 'Agenda', true);
  const repete = escolha(REPETE, ev ? ev.repete : 'nunca', 'Repetição');
  const alerta = escolha(ALERTAS, ev ? ev.alerta_min : 15, 'Alerta');
  const local = h('input', { class: 'ginput', type: 'text', maxlength: '200', placeholder: 'Opcional', 'aria-label': 'Local', value: ev ? (ev.local || '') : '' });
  const notas = h('input', { class: 'ginput', type: 'text', maxlength: '2000', placeholder: 'Opcional', 'aria-label': 'Notas', value: ev ? (ev.notas || '') : '' });
  let s;
  s = sheet(novo ? 'Novo evento' : 'Editar evento', [
    group(h('div', { class: 'pad' }, titulo)),
    glabel('Agenda', 'h3'), group(h('div', { class: 'pad' }, agenda.el)),
    group(grow('Todo o dia', swDia), rIni, rFim),
    glabel('Repetição', 'h3'), group(h('div', { class: 'pad' }, repete.el)),
    glabel('Alerta no iPhone', 'h3'), group(h('div', { class: 'pad' }, alerta.el)),
    group(grow('Local', local), grow('Notas', notas)),
    novo ? null : botaoApagar('Apagar evento', 'Apagar «' + ev.titulo + '»?', ev.repete !== 'nunca' ? 'Apaga todas as repetições. Não dá para desfazer.' : 'Não dá para desfazer.', async () => {
      await q(sb.from('eventos').delete().eq('id', ev.id));
      s.fechar(); await recarregar(); toast('Evento apagado');
    }, () => s)
  ], async () => {
    const t = titulo.value.trim();
    if (!t) return s.erro('Dá um título ao evento.', titulo);
    if (!data.value) return s.erro('Indica a data.', data);
    const df = dataFim.value || data.value;
    if (df < data.value) return s.erro('O fim tem de ser no próprio dia ou depois do início.', dataFim);
    if (diasEntre(data.value, df) > 366) return s.erro('Um evento pode durar no máximo um ano.', dataFim);
    const varios = df > data.value;
    const dia = swDia.checked;
    if (!dia && !ini.value) return s.erro('Indica a hora de início ou marca «Todo o dia».', ini);
    if (!dia && !varios && fim.value && fim.value <= ini.value) return s.erro('O fim tem de ser depois do início.', fim);
    if (!dia && varios && !fim.value) return s.erro('Indica a hora a que termina.', fim);
    const payload = {
      titulo: t, agenda: agenda.valor(), data: data.value, data_fim: df, dia_inteiro: dia,
      hora_inicio: dia ? null : ini.value, hora_fim: dia ? null : (fim.value || null),
      repete: repete.valor(), alerta_min: alerta.valor(),
      local: local.value.trim() || null, notas: notas.value.trim() || null
    };
    if (novo) await q(sb.from('eventos').insert(payload));
    else await q(sb.from('eventos').update(payload).eq('id', ev.id));
    S.diaSel = payload.data;
    const mesE = payload.data.slice(0, 8) + '01';
    if (mesE !== S.mes) S.mes = mesE;
    await recarregar();
    toast('Evento guardado');
  });
  if (novo) titulo.focus();
}

function blocoFeeds() {
  const tk = (S.config && S.config.token_calendario) || '';
  const url = a => FEED + '?t=' + tk + (a ? '&a=' + a : '');
  const linhas = AGENDAS.concat(['pagamentos']).map(a => {
    const nome = nomeAg(a === 'pagamentos' ? 'pag' : a);
    return grow(h('span', { class: 'glab' }, h('i', { class: 'dot ag-' + (a === 'pagamentos' ? 'pag' : a), 'aria-hidden': 'true' }), ' ' + nome),
      h('div', { class: 'inline' },
        h('button', { type: 'button', class: 'link small2', text: 'Copiar', 'aria-label': 'Copiar link ' + nome, onclick: () => copiar('https://' + url(a)) }),
        h('a', { class: 'link b', href: 'webcal://' + url(a), text: 'Subscrever', 'aria-label': 'Subscrever ' + nome + ' no iPhone' })));
  });
  return [
    glabel('Agenda no iPhone'),
    group(linhas),
    hint('Toca em Subscrever em cada agenda que queres ver no Calendário do iPhone e confirma: cada uma fica com a sua cor. Depois, em Definições › Calendário › Contas › Calendários subscritos, abre cada uma e desliga «Remover alertas». O iPhone atualiza estes calendários sozinho (até 1 hora de atraso).'),
    botaoApagar('Gerar links novos', 'Gerar links novos?', 'Os links atuais deixam de funcionar. Tens de voltar a subscrever no iPhone.', async () => {
      const novo = await q(sb.rpc('renovar_token_calendario'));
      S.config.token_calendario = novo;
      render(); toast('Links renovados · volta a subscrever no iPhone');
    }, () => ({ erro: m => toast(m, true) }))
  ];
}

// ===================== Hoje (Life Management System · Operações) =====================

// Google Calendar (só leitura) — lido pela Edge Function «google» com a sessão do utilizador
async function carregarGoogle(de, ate) {
  const G = S.google, k = de + '|' + ate;
  if (!S.config || !S.config.google_ics || G.pend[k] || (G.feitos[k] && Date.now() - G.feitos[k] < 5 * 60000)) return;
  G.pend[k] = true;
  try {
    const r = await sb.functions.invoke('google?de=' + de + '&ate=' + ate, { method: 'GET' });
    if (S.google !== G) return;   // desligado ou sessão terminada entretanto
    if (r.error) {
      let msg = 'Não foi possível ler o Google Calendar.';
      try { const b = await r.error.context.json(); if (b && b.erro) msg = b.erro; } catch (e) { /* sem corpo */ }
      G.erro = msg;
    } else {
      for (const [id, e] of G.eventos) if (e.data <= ate && e.data_fim >= de) G.eventos.delete(id);
      ((r.data && r.data.eventos) || []).forEach(e => G.eventos.set(e.id, e));
      G.erro = null; G.feitos[k] = Date.now();
    }
  } catch (e) { G.erro = 'Não foi possível ler o Google Calendar.'; }
  finally { delete G.pend[k]; if (S.google === G && S.user && (S.tab === 'hoje' || S.tab === 'agenda')) render(); }
}
function limparGoogle() { S.google = { eventos: new Map(), feitos: {}, pend: {}, erro: null }; }
const ordemGoogle = e => (e.dia_inteiro ? '0' : '1' + e.hora_inicio);
const googleEm = iso => [...S.google.eventos.values()].filter(e => e.data <= iso && e.data_fim >= iso)
  .sort((a, b) => (ordemGoogle(a) < ordemGoogle(b) ? -1 : 1));
function horarioGoogle(e, iso) {
  const dur = diasEntre(e.data, e.data_fim), k = diasEntre(e.data, iso);
  if (e.dia_inteiro) return 'Todo o dia' + (dur ? ' · Dia ' + (k + 1) + ' de ' + (dur + 1) : '');
  return e.hora_inicio + (e.hora_fim && !dur ? '–' + e.hora_fim : '');
}
function linhaGoogle(e, iso, comDia) {
  return h('div', { class: 'lrow' },
    h('span', { class: 'barra ag-google', 'aria-hidden': 'true' }),
    h('div', { class: 'rmain' },
      h('div', { class: 'rtitle', text: e.titulo }),
      h('div', { class: 'rsub', text: [comDia ? diaCurto(iso) : null, horarioGoogle(e, iso), e.local, 'Google'].filter(Boolean).join(' · ') })));
}
// Eventos da agenda da app num dia (mês carregado + eventos únicos da semana)
function eventosEm(iso) {
  const vistos = new Set(), out = [];
  S.eventos.concat(S.eventosSemana || []).forEach(ev => {
    if (vistos.has(ev.id)) return;
    const k = posicaoEm(ev, iso);
    if (k >= 0) { vistos.add(ev.id); out.push({ tipo: 'evento', agenda: ev.agenda, ev: ev, k: k, dur: duracao(ev) }); }
  });
  return out.sort((a, b) => (chaveOrdem(a) < chaveOrdem(b) ? -1 : 1));
}
function linhaEventoDia(it, iso) {
  const ev = it.ev;
  return h('button', { type: 'button', class: 'lrow', onclick: () => abrirEvento(ev) },
    h('span', { class: 'barra ag-' + ev.agenda, 'aria-hidden': 'true' }),
    h('div', { class: 'rmain' },
      h('div', { class: 'rtitle', text: ev.titulo }),
      h('div', { class: 'rsub', text: [diaCurto(iso), horarioDia(ev, 0, it.dur || 0), ev.local, nomeAg(ev.agenda)].filter(Boolean).join(' · ') })),
    h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' }));
}
function quandoFoi(ts) {
  const d = new Date(ts), dia = iso(d);
  return (dia === hojeISO() ? 'Hoje' : diaCurto(dia)) + ', ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}



// Passos do Atalho do botão Action (o iPhone está em inglês)
function abrirPassosAtalho() {
  const tk = (S.config && S.config.token_atalho) || '';
  const b = t => h('b', { text: t });
  sheet('Botão Action', [
    hint('Carregas no botão Action, dizes a tarefa e ela entra aqui. Se disseres uma data («amanhã», «sexta», «dia 12»), fica marcada; senão vai para a caixa de entrada.'),
    h('ol', { class: 'steps' },
      h('li', null, 'Abre a app ', b('Shortcuts'), ', toca em ', b('+'), ' e chama-lhe ', b('GPP Tarefa'), '.'),
      h('li', null, 'Junta a ação ', b('Dictate Text'), '. Em Language escolhe ', b('Portuguese (Portugal)'), ' e em Stop Listening ', b('After Pause'), '.'),
      h('li', null, 'Junta ', b('Get Contents of URL'), ' e cola o URL tarefa. Abre as opções: Method ', b('POST'), '; em Headers junta ', b('apikey'), ' com a Chave; em Request Body escolhe ', b('JSON'), ' e junta dois campos Text: ', b('token'), ' com o Token e ', b('texto'), ' com a variável Dictated Text.'),
      h('li', null, 'Junta ', b('Show Notification'), ' com Contents of URL, para veres a resposta.'),
      h('li', null, 'Em ', b('Settings › Action Button'), ' desliza até ', b('Shortcut'), ' e escolhe ', b('GPP Tarefa'), '.')),
    group(
      linhaCopiar('URL tarefa', SUPABASE_URL + '/rest/v1/rpc/capturar', 'rpc/capturar'),
      linhaCopiar('Chave', SUPABASE_KEY, SUPABASE_KEY.slice(0, 18) + '…'),
      linhaCopiar('Token', tk, tk ? tk.slice(0, 8) + '…' + tk.slice(-4) : '—')),
    hint('O token é a tua chave pessoal: não o partilhes. Experimenta: «Ligar ao contabilista amanhã».')
  ], null);
}

// Ligação ao Google Calendar (endereço secreto iCal)
const GOOGLE_ICS = /^https:\/\/calendar\.google\.com\/calendar\/ical\/\S+\.ics$/;
function abrirGoogle() {
  const atual = (S.config && S.config.google_ics) || '';
  const url = h('input', { class: 'ginput', type: 'url', inputmode: 'url', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false',
    'aria-label': 'Endereço secreto iCal', placeholder: 'https://calendar.google.com/…', value: atual });
  const b = t => h('b', { text: t });
  let s;
  s = sheet('Google Calendar', [
    hint('A app só lê o teu Google Calendar: os eventos aparecem em Hoje e na Agenda. Para criar ou mudar um evento do Google, usa o Google Calendar.'),
    h('ol', { class: 'steps' },
      h('li', null, 'No computador, abre ', b('calendar.google.com'), '.'),
      h('li', null, 'Roda dentada › ', b('Definições'), ' (Settings).'),
      h('li', null, 'À esquerda, escolhe o teu calendário em ', b('Definições dos meus calendários'), '.'),
      h('li', null, 'Em ', b('Integrar calendário'), ' (Integrate calendar), copia o ', b('Endereço secreto no formato iCal'), ' (Secret address in iCal format) e cola aqui.')),
    group(grow('Endereço', url)),
    hint('Este endereço dá acesso ao teu calendário: fica guardado só na tua conta e não aparece em lado nenhum da app.'),
    atual ? botaoApagar('Desligar o Google Calendar', 'Desligar o Google Calendar?', 'Os eventos do Google deixam de aparecer na app. O Google Calendar não muda.', async () => {
      await q(sb.from('config').update({ google_ics: null }).eq('owner', S.user.id));
      S.config.google_ics = null;
      limparGoogle(); s.fechar(); render(); toast('Google Calendar desligado');
    }, () => s) : null
  ], async () => {
    const v = url.value.trim();
    if (!GOOGLE_ICS.test(v)) return s.erro('Cola o «Endereço secreto no formato iCal»: começa por https://calendar.google.com/calendar/ical/ e acaba em .ics.', url);
    await q(sb.from('config').update({ google_ics: v }).eq('owner', S.user.id));
    S.config.google_ics = v;
    limparGoogle(); render(); toast('Google Calendar ligado');
    carregarGoogle(hojeISO(), somaDias(hojeISO(), 7));
  });
  url.focus();
}

// ===================== v4 · peças do painel (anéis, barras, cartões) =====================
const DIN = ['pagar', 'despesas', 'comum', 'inquilinos'];
const NOMES_DIN = { pagar: 'Por pagar', despesas: 'Despesas', comum: 'Em comum', inquilinos: 'Inquilinos' };
const CORES = ['c-verde', 'c-azul', 'c-laranja', 'c-roxo', 'c-ambar', 'c-vermelho'];
const PRIO = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const ordemPrio = p => ({ alta: 0, media: 1, baixa: 2 }[p] ?? 3);
const fmtDiaSemana = new Intl.DateTimeFormat('pt-PT', { weekday: 'long' });
const fmtDiaMes = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long' });
const dataDe = isoD => new Date(isoD + 'T12:00:00');
const diaSemana = isoD => cap(fmtDiaSemana.format(dataDe(isoD)));
const diaMes = isoD => fmtDiaMes.format(dataDe(isoD));
const semCurto = isoD => ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][dataDe(isoD).getDay()];
function inicioSemana(isoD) { const dow = (dataDe(isoD).getDay() + 6) % 7; return somaDias(isoD, -dow); }
const mesDe = isoD => isoD.slice(0, 8) + '01';

function svgEl(tag, at, filhos) {
  const e = document.createElementNS(SVGNS, tag);
  Object.keys(at || {}).forEach(k => e.setAttribute(k, at[k]));
  (filhos || []).forEach(f => f && e.append(f));
  return e;
}
// Anel do dia: um arco por categoria — a parte feita a cheio, o que falta mais claro
function anelPainel(partes) {
  const r = 48, C = 2 * Math.PI * r, T = partes.reduce((a, p) => a + p.total, 0);
  const arcos = [svgEl('circle', { cx: 54, cy: 54, r: r, stroke: 'var(--card2)' })];
  if (T) {
    let off = 0;
    const gap = partes.filter(p => p.total).length > 1 ? 2.5 : 0;
    partes.forEach(p => {
      if (!p.total) return;
      const lenF = p.feitas / T * C, lenR = (p.total - p.feitas) / T * C;
      [[lenF, 1], [lenR, 0.28]].forEach(([len, op]) => {
        if (len <= 0) return;
        const l = Math.max(0, len - gap);
        arcos.push(svgEl('circle', { cx: 54, cy: 54, r: r, class: p.cls, stroke: 'var(--c)', 'stroke-opacity': op,
          'stroke-dasharray': l + ' ' + (C - l), 'stroke-dashoffset': String(-off), 'stroke-linecap': 'butt' }));
        off += len;
      });
    });
  }
  return svgEl('svg', { class: 'anel', viewBox: '0 0 108 108', 'aria-hidden': 'true' }, [svgEl('g', { transform: 'rotate(-90 54 54)' }, arcos)]);
}
function anelDia(feitas, total) {
  const r = 15, C = 2 * Math.PI * r, f = total ? feitas / total : 0;
  return svgEl('svg', { viewBox: '0 0 34 34', 'aria-hidden': 'true' }, [
    svgEl('circle', { cx: 17, cy: 17, r: r, stroke: 'currentColor', 'stroke-opacity': total ? 0.18 : 0.1 }),
    f > 0 ? svgEl('circle', { cx: 17, cy: 17, r: r, stroke: 'var(--laranja)', 'stroke-dasharray': (f * C) + ' ' + C, 'stroke-linecap': 'round', transform: 'rotate(-90 17 17)' }) : null]);
}
function progresso(partes, rotulo) {
  const T = partes.reduce((a, p) => a + p.v, 0) || 1;
  return h('div', { class: 'progresso', role: 'img', 'aria-label': rotulo },
    partes.filter(p => p.v > 0).map(p => h('i', { class: p.cls || '', style: 'width:' + Math.max(1.5, p.v / T * 100) + '%' })));
}
const barraFeito = (f, t, rotulo) => progresso([{ v: f, cls: 'c-laranja' }, { v: Math.max(0, t - f), cls: 'resto' }], rotulo);
function cartao(titulo, direita, conteudo, extra) {
  return h('section', { class: 'cartao' + (extra ? ' ' + extra : '') },
    h('div', { class: 'c-topo' }, h('h2', { class: 'c-titulo', text: titulo }), direita || null), ...conteudo.filter(Boolean));
}
const listaIn = items => h('ul', { class: 'lista-in', role: 'list' }, items.map(it => h('li', null, it)));
const cVazio = t => h('p', { class: 'c-vazio', text: t });
const cAbrir = (t, fn) => h('button', { type: 'button', class: 'c-abrir', onclick: fn }, t, h('span', { 'aria-hidden': 'true', text: '→' }));
function unicosPorId(listas) { const m = new Map(); listas.forEach(l => (l || []).forEach(x => m.set(x.id, x))); return [...m.values()]; }

// ===================== Hoje (painel) =====================
async function carregarHoje() {
  const hoje = hojeISO(), semana = somaDias(hoje, 7), seg = inicioSemana(hoje);
  const meiaNoite = new Date(); meiaNoite.setHours(0, 0, 0, 0);
  try {
    const r = await Promise.all([
      q(sb.from('tarefas').select('*').eq('feita', false).order('data').order('id')),
      q(sb.from('registos').select('*').order('em', { ascending: false }).limit(8)),
      q(sb.from('eventos').select('*').eq('repete', 'nunca').lte('data', semana).gte('data_fim', hoje)),
      q(sb.from('tarefas').select('*').eq('feita', true).gte('feita_em', meiaNoite.toISOString())),
      q(sb.from('tarefas').select('*').gte('data', seg).lte('data', somaDias(seg, 6))),
      q(sb.from('compras').select('*').eq('comprado', false).order('criada_em'))
    ]);
    const novas = r[0] || [], feitasAgora = (S.tarefas || []).filter(t => t.feita && !novas.some(x => x.id === t.id));
    S.tarefas = novas.concat(feitasAgora);
    S.registos = r[1] || [];
    S.eventosSemana = r[2] || [];
    S.feitasHoje = r[3] || [];
    S.semanaT = r[4] || [];
    S.comprasAbertas = r[5] || [];
  } catch (e) { erro(e); if (!S.tarefas) S.tarefas = []; }
  carregarGoogle(hoje, semana);
}

function viewHoje() {
  if (!S.tarefas) return carregando();
  const hoje = hojeISO(), semana = somaDias(hoje, 7), atual = S.mes === mesAtual(), out = [];
  const estado = new Map(); S.tarefas.forEach(t => estado.set(t.id, t));
  const atualiza = t => estado.get(t.id) || t;

  // Captura
  const inp = h('input', { id: 'captura', class: 'campo', type: 'text', maxlength: '300', autocapitalize: 'sentences', enterkeyhint: 'done',
    placeholder: 'Adicionar tarefa… ex.: ligar ao seguro amanhã', 'aria-label': 'Nova tarefa', value: S.capturaTxt,
    oninput: e => { S.capturaTxt = e.target.value; } });
  const btn = h('button', { type: 'submit', class: 'btn-preto', text: 'Guardar' });
  out.push(h('form', { class: 'captura captura-in', onsubmit: e => { e.preventDefault(); capturarNaApp(inp, btn); } }, inp, btn));

  // O dia: tarefas até hoje + feitas hoje, pagamentos, agenda
  const doDia = unicosPorId([S.feitasHoje, S.tarefas.filter(t => t.feita || (t.data && t.data <= hoje))]).map(atualiza);
  const pes = doDia.filter(t => t.area !== 'trabalho'), trab = doDia.filter(t => t.area === 'trabalho');
  const pend = atual ? S.atrasados.concat(S.despesas.filter(x => !x.pago && x.data <= hoje && !S.atrasados.some(a => a.id === x.id))) : [];
  const pagosHoje = atual ? S.despesas.filter(x => x.pago && x.pago_em === hoje && x.data <= somaDias(hoje, 31)) : [];
  const evHoje = eventosEm(hoje), gHoje = googleEm(hoje);
  const partes = [
    { nome: 'Tarefas', cls: 'c-verde', total: pes.length, feitas: pes.filter(t => t.feita).length },
    { nome: 'Trabalho', cls: 'c-laranja', total: trab.length, feitas: trab.filter(t => t.feita).length },
    { nome: 'Pagamentos', cls: 'c-azul', total: pend.length + pagosHoje.length, feitas: pagosHoje.length }];
  const T = partes.reduce((a, p) => a + p.total, 0), F = partes.reduce((a, p) => a + p.feitas, 0);
  const nAg = evHoje.length + gHoje.length;
  out.push(h('section', { class: 'cartao painel largo', 'aria-label': 'Resumo de hoje' },
    h('div', null, h('h2', { class: 'dia', text: diaSemana(hoje) }),
      h('div', { class: 'dia-sub', text: diaMes(hoje) + (nAg ? ' · ' + nAg + (nAg === 1 ? ' marcação' : ' marcações') : '') })),
    h('div', { class: 'painel-dir' }, anelPainel(partes),
      h('div', null,
        h('div', { class: 'pct', text: T ? Math.round(F / T * 100) + '%' : '—' }),
        h('div', { class: 'pct-sub', text: T ? F + ' de ' + T + ' feitos · ' + (T - F) + ' por fazer' : 'Nada para fazer hoje' }),
        h('ul', { class: 'cats' }, partes.map(p => h('li', null, h('i', { class: 'dot ' + p.cls, 'aria-hidden': 'true' }), h('span', { text: p.nome }), h('b', { text: p.feitas + '/' + p.total }))),
          nAg ? h('li', null, h('i', { class: 'dot c-cinza', 'aria-hidden': 'true' }), h('span', { text: 'Agenda' }), h('b', { text: String(nAg) })) : null)))));

  // Semana
  const seg = inicioSemana(hoje);
  const semanaEst = unicosPorId([S.semanaT, S.tarefas.filter(t => t.data && t.data >= seg && t.data <= somaDias(seg, 6))]).map(atualiza);
  out.push(h('div', { class: 'semana largo', role: 'group', 'aria-label': 'Esta semana' }, Array.from({ length: 7 }, (_, i) => {
    const d = somaDias(seg, i), ts = semanaEst.filter(t => t.data === d);
    const ds = d.slice(0, 7) === S.mes.slice(0, 7) ? S.despesas.filter(x => x.data === d) : [];
    const tot = ts.length + ds.length, f = ts.filter(t => t.feita).length + ds.filter(x => x.pago).length;
    return h('button', { type: 'button', class: 'dia-sem' + (d === hoje ? ' hoje' : ''), 'aria-current': d === hoje ? 'date' : null, onclick: () => abrirDiaNaAgenda(d) },
      h('span', { class: 'ds-nome', text: semCurto(d) }), ' ',
      h('span', { class: 'ds-anel' }, anelDia(f, tot), h('span', { class: 'ds-num', text: String(Number(d.slice(8))) })),
      h('span', { class: 'sr-only', text: ' de ' + fmtDiaMes.format(dataDe(d)).replace(/^\d+ de /, '') + (tot ? ': ' + f + ' de ' + tot + ' feitos' : ': nada marcado') }));
  })));

  const cards = [];
  // Hoje (pessoal, pagamentos, agenda, Google)
  const pesAbertas = pes.filter(t => !t.feita || t.data);
  const linhasHoje = [].concat(pesAbertas.map(t => linhaTarefa(t)), pend.map(linhaPagar), evHoje.map(linhaItemAgenda), gHoje.map(e => linhaGoogle(e, hoje)));
  const fHoje = pes.filter(t => t.feita).length;
  cards.push(cartao('Hoje', pes.length ? h('span', { class: 'c-conta', text: fHoje + '/' + pes.length + ' feitas' }) : null,
    [linhasHoje.length ? listaIn(linhasHoje) : cVazio('Nada marcado para hoje.')]));

  // Trabalho
  const trabAbertas = trab.filter(t => !t.feita).sort((a, b) => ordemPrio(a.prioridade) - ordemPrio(b.prioridade) || String(a.hora || '99').localeCompare(String(b.hora || '99')));
  const fT = trab.filter(t => t.feita).length;
  cards.push(cartao('Trabalho', h('span', { class: 'c-pct', text: trab.length ? Math.round(fT / trab.length * 100) + '%' : '—' }), [
    h('div', { class: 'c-sub', text: trab.length ? fT + ' de ' + trab.length + ' feitas hoje' : 'Nada de trabalho para hoje' }),
    trab.length ? barraFeito(fT, trab.length, fT + ' de ' + trab.length + ' tarefas de trabalho feitas') : null,
    trabAbertas.length ? listaIn(trabAbertas.slice(0, 4).map(t => linhaTarefa(t))) : null,
    cAbrir('Abrir Trabalho', () => irPara('trabalho'))]));

  // Próximos 7 dias
  const prox = [];
  S.tarefas.filter(t => !t.feita && t.data && t.data > hoje && t.data <= semana).forEach(t => prox.push([t.data, '1', linhaTarefa(t, true)]));
  if (atual) S.despesas.filter(x => !x.pago && x.data > hoje && x.data <= semana).forEach(x => prox.push([x.data, '0', linhaPagar(x)]));
  for (let i = 1; i <= 7; i++) {
    const d = somaDias(hoje, i);
    eventosEm(d).filter(it => it.k === 0).forEach(it => prox.push([d, '2', linhaEventoDia(it, d)]));
    googleEm(d).filter(e => e.data === d).forEach(e => prox.push([d, '3', linhaGoogle(e, d, true)]));
  }
  prox.sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
  cards.push(cartao('Próximos 7 dias', prox.length ? h('span', { class: 'c-conta', text: String(prox.length) }) : null,
    [prox.length ? listaIn(prox.map(p => p[2])) : cVazio('Nada nos próximos 7 dias.'),
      S.google.erro ? h('p', { class: 'hint warn', text: 'Google Calendar: ' + S.google.erro }) : null]));

  // Caixa de entrada
  const caixa = S.tarefas.filter(t => !t.data && t.area !== 'trabalho');
  cards.push(cartao('Caixa de entrada' + (caixa.length ? ' (' + caixa.length + ')' : ''), null, [
    caixa.length ? listaIn(caixa.map(t => linhaTarefa(t))) : cVazio('Vazia. O que ditares no botão Action sem data cai aqui.'),
    caixa.length > 15 ? h('p', { class: 'hint warn', text: 'A caixa tem ' + caixa.length + ' tarefas: esvazia-a na revisão da semana (dá data, faz ou apaga).' }) : null]));

  // Compras
  const cmp = S.comprasAbertas || [];
  cards.push(cartao('Compras', h('span', { class: 'c-conta', text: cmp.length ? cmp.length + ' por comprar' : 'Nada a comprar' }), [
    cmp.length ? listaIn(cmp.slice(0, 5).map(x => linhaCompra(x))) : cVazio('A lista está vazia.'),
    cAbrir('Abrir Compras', () => irPara('compras'))]));

  // Registo
  if (S.registos.length) {
    cards.push(cartao('Registo', null, [listaIn(S.registos.map(r => h('div', { class: 'lrow' },
      h('div', { class: 'rmain' }, h('div', { class: 'rtitle small', text: r.texto }), h('div', { class: 'rsub', text: quandoFoi(r.em) + ' · ' + nomeDep(r.departamento) })))))]));
  }
  out.push(h('div', { class: 'grade largo' }, cards));
  if (!S.registos.some(r => r.texto.startsWith('Capturada pelo Atalho'))) {
    out.push(h('div', { class: 'linha-acoes largo' }, h('button', { type: 'button', class: 'link b', text: 'Configurar o botão Action', onclick: abrirPassosAtalho })));
  }
  return out;
}
const nomeDep = d => ({ operacoes: 'Operações', financas: 'Finanças', carreira: 'Trabalho', saude: 'Saúde', casa: 'Casa', claude: 'Claude' }[d] || d);
function abrirDiaNaAgenda(d) {
  S.diaSel = d;
  if (mesDe(d) !== S.mes) { S.mes = mesDe(d); S.despesas = []; recarregar(); }
  irPara('agenda');
  S.diaSel = d;
  render();
}

// ===================== Tarefas (linha e edição) =====================
function linhaTarefa(t, comDia, extra) {
  const hoje = hojeISO(), atraso = !t.feita && t.data && t.data < hoje;
  const partes = [];
  if (t.data && (atraso || comDia)) partes.push(atraso ? 'Desde ' + diaCurto(t.data) : diaCurto(t.data));
  if (t.hora) partes.push(String(t.hora).slice(0, 5));
  if (t.prioridade) partes.push(PRIO[t.prioridade]);
  return h('div', { class: 'lrow' + (t.feita ? ' feita' : '') },
    h('button', { type: 'button', class: 'visto' + (t.feita ? ' on' : ''), role: 'checkbox', 'aria-checked': String(!!t.feita),
      'aria-label': (t.feita ? 'Feita: ' : 'Marcar como feita: ') + t.texto, onclick: () => alternarTarefa(t) }, t.feita ? icon(ICONS.visto) : null),
    h('button', { type: 'button', class: 'rmain linkrow', onclick: () => abrirTarefa(t) },
      h('div', { class: 'rtitle', text: t.texto }),
      partes.length ? h('div', { class: 'rsub' + (atraso ? ' warn' : '') }, t.prioridade ? h('i', { class: 'prio prio-' + t.prioridade, 'aria-hidden': 'true' }) : null, partes.join(' · ')) : null),
    extra || null);
}
function escolhaPrio(atual) {
  let valor = atual;
  const ops = [['Alta', 'alta'], ['Média', 'media'], ['Baixa', 'baixa'], ['Nenhuma', null]];
  const box = h('div', { class: 'chips prioridades', role: 'group', 'aria-label': 'Prioridade' });
  const btns = ops.map(([l, v]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v === valor),
    onclick: () => { valor = v; btns.forEach((b, i) => b.setAttribute('aria-pressed', String(ops[i][1] === valor))); } },
  v ? h('i', { class: 'prio prio-' + v, 'aria-hidden': 'true' }) : null, l));
  box.append(...btns);
  return { el: box, valor: () => valor };
}
function abrirTarefa(t) {
  const texto = h('input', { class: 'ginput', type: 'text', maxlength: '300', autocapitalize: 'sentences', 'aria-label': 'Tarefa', 'aria-required': 'true', value: t.texto });
  const data = h('input', { class: 'ginput', type: 'date', 'aria-label': 'Data', value: t.data || '' });
  const hora = h('input', { class: 'ginput', type: 'time', 'aria-label': 'Hora', value: t.hora ? String(t.hora).slice(0, 5) : '' });
  const area = escolha([['Pessoal', 'pessoal'], ['Trabalho', 'trabalho']], t.area || 'pessoal', 'Área');
  const prio = escolhaPrio(t.prioridade || null);
  let s;
  s = sheet('Tarefa', [
    group(grow('Tarefa', texto), grow('Data', data), grow('Hora', hora)),
    h('h2', { class: 'glabel', text: 'Área' }), area.el,
    h('h2', { class: 'glabel', text: 'Prioridade', style: 'margin-top:18px' }), prio.el,
    hint('Sem data, fica na caixa de entrada (pessoal) ou em «Sem data» (trabalho).'),
    t.data ? h('div', { class: 'linha-acoes' }, h('button', { type: 'button', class: 'link b', text: 'Tirar a data', onclick: () => { data.value = ''; } })) : null,
    botaoApagar('Apagar tarefa', 'Apagar esta tarefa?', '«' + t.texto + '» sai da lista.', async () => {
      await q(sb.from('tarefas').delete().eq('id', t.id));
      S.tarefas = (S.tarefas || []).filter(x => x.id !== t.id);
      if (S.trab) S.trab = S.trab.filter(x => x.id !== t.id);
      s.fechar(); render(); toast('Tarefa apagada');
    }, () => s)
  ], async () => {
    const tx = texto.value.trim();
    if (!tx) return s.erro('Escreve a tarefa.', texto);
    const novo = { texto: tx, data: data.value || null, hora: hora.value || null, area: area.valor(), prioridade: prio.valor() };
    await q(sb.from('tarefas').update(novo).eq('id', t.id));
    Object.assign(t, novo);
    [S.tarefas, S.trab, S.semanaT, S.feitasHoje].forEach(l => (l || []).forEach(x => { if (x !== t && x.id === t.id) Object.assign(x, novo); }));
    render(); toast('Tarefa guardada');
  });
}
async function alternarTarefa(t) {
  try {
    const v = !t.feita;
    await q(sb.from('tarefas').update({ feita: v }).eq('id', t.id));
    [S.tarefas, S.trab, S.semanaT, S.feitasHoje].forEach(l => (l || []).forEach(x => { if (x.id === t.id) x.feita = v; }));
    t.feita = v;
    if (v && S.feitasHoje && !S.feitasHoje.some(x => x.id === t.id)) S.feitasHoje.push(t);
    render();
    toast(v ? 'Feita · ' + t.texto : 'Voltou à lista');
    (S.tab === 'trabalho' ? carregarTrabalho() : carregarHoje()).then(render);
  } catch (e) { erro(e); }
}
async function capturarNaApp(inp, btn) {
  const tx = inp.value.trim();
  if (!tx) { inp.focus(); return; }
  btn.disabled = true;
  try {
    const t = await q(sb.rpc('nova_tarefa', { p_texto: tx }));
    S.capturaTxt = '';
    S.tarefas = (S.tarefas || []).concat([t]);
    render();
    toast((t.area === 'trabalho' ? 'Trabalho · ' : '') + (t.data ? 'Guardada para ' + (t.data === hojeISO() ? 'hoje' : diaCurto(t.data)) : t.area === 'trabalho' ? 'sem data' : 'Na caixa de entrada'));
    const novo = document.getElementById('captura'); if (novo) novo.focus();
    carregarHoje().then(render);
  } catch (e) { erro(e); btn.disabled = false; }
}

// ===================== Trabalho =====================
async function carregarTrabalho() {
  const dia = S.trabDia || hojeISO(), seg = inicioSemana(dia);
  try {
    const r = await Promise.all([
      q(sb.from('tarefas').select('*').eq('area', 'trabalho').eq('feita', false).order('data').order('id')),
      q(sb.from('tarefas').select('*').eq('area', 'trabalho').eq('feita', true).gte('data', somaDias(seg, -7)).lte('data', somaDias(seg, 14)))
    ]);
    S.trab = unicosPorId([r[1], r[0]]);
  } catch (e) { erro(e); if (!S.trab) S.trab = []; }
}
const ordemTrab = (a, b) => String(a.hora || '99').localeCompare(String(b.hora || '99')) || ordemPrio(a.prioridade) - ordemPrio(b.prioridade) || a.id - b.id;
function mudarDiaTrab(n) { S.trabDia = somaDias(S.trabDia || hojeISO(), n); render(); carregarTrabalho().then(render); }
function viewTrabalho() {
  if (!S.trabDia) S.trabDia = hojeISO();
  if (!S.trab) return carregando();
  const dia = S.trabDia, hoje = hojeISO(), semana = S.trabVista === 'semana';
  const passo = semana ? 7 : 1;
  const titulo = semana ? 'Semana de ' + diaCurto(inicioSemana(dia)) : (dia === hoje ? 'Hoje, ' + diaMes(dia) : diaSemana(dia) + ', ' + diaMes(dia));
  const out = [h('div', { class: 'sub-top largo', style: 'margin:0 0 4px' },
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Vista' }, [['dia', 'Dia'], ['semana', 'Semana']].map(([k, l]) => h('button', {
      type: 'button', text: l, 'aria-pressed': String((S.trabVista || 'dia') === k), onclick: () => { S.trabVista = k; render(); } }))),
    h('div', { class: 'mesnav' },
      h('button', { type: 'button', class: 'navbtn', 'aria-label': semana ? 'Semana anterior' : 'Dia anterior', text: '‹', onclick: () => mudarDiaTrab(-passo) }),
      h('span', { class: 'mesnome', text: titulo }),
      h('button', { type: 'button', class: 'navbtn', 'aria-label': semana ? 'Semana seguinte' : 'Dia seguinte', text: '›', onclick: () => mudarDiaTrab(passo) })),
    dia !== hoje ? h('button', { type: 'button', class: 'pilula', text: 'Hoje', onclick: () => { S.trabDia = hoje; render(); carregarTrabalho().then(render); } }) : null)];
  if (semana) return out.concat(viewSemanaTrab());

  const doDia = S.trab.filter(t => t.data === dia).sort(ordemTrab);
  const f = doDia.filter(t => t.feita).length;
  const inp = h('input', { id: 'nova-trab', class: 'campo', type: 'text', maxlength: '300', autocapitalize: 'sentences', enterkeyhint: 'done', placeholder: 'Adicionar tarefa', 'aria-label': 'Nova tarefa de trabalho' });
  const hora = h('input', { class: 'campo', type: 'time', 'aria-label': 'Hora (opcional)' });
  const prio = escolhaPrio('media');
  const btn = h('button', { type: 'submit', class: 'btn-preto largo', text: 'Adicionar tarefa' });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const tx = inp.value.trim();
    if (!tx) { inp.focus(); return; }
    btn.disabled = true;
    try {
      const r = await q(sb.from('tarefas').insert({ texto: tx.slice(0, 300), data: dia, area: 'trabalho', prioridade: prio.valor(), hora: hora.value || null }).select());
      S.trab.push(Array.isArray(r) ? r[0] : r);
      render(); toast('Tarefa adicionada');
      const n = document.getElementById('nova-trab'); if (n) n.focus();
    } catch (er) { erro(er); btn.disabled = false; }
  } }, h('div', { class: 'form-tarefa' }, inp, hora), prio.el, btn);
  const cDia = cartao(dia === hoje ? 'Agenda de hoje' : 'Agenda do dia', h('span', { class: 'c-conta', text: f + '/' + doDia.length + ' feitas' }), [
    form, doDia.length ? listaIn(doDia.map(t => linhaTarefa(t))) : cVazio('Nada planeado. Junta uma tarefa acima.')]);

  const trans = S.trab.filter(t => !t.feita && t.data && t.data < dia).sort((a, b) => (a.data < b.data ? -1 : 1));
  const cTrans = cartao('Transitadas', trans.length ? h('button', { type: 'button', class: 'pilula', text: 'Mover todas para ' + (dia === hoje ? 'hoje' : diaCurto(dia)), onclick: () => moverTarefas(trans, dia) }) : null, [
    trans.length ? listaIn(trans.map(t => linhaTarefa(t, false, h('button', { type: 'button', class: 'mini', text: dia === hoje ? 'Hoje' : diaCurto(dia), 'aria-label': 'Passar para ' + (dia === hoje ? 'hoje' : diaCurto(dia)) + ': ' + t.texto, onclick: () => moverTarefas([t], dia) })))) : cVazio('Nada atrasado.')]);
  const prox = S.trab.filter(t => !t.feita && t.data && t.data > dia && t.data <= somaDias(dia, 7)).sort((a, b) => (a.data + (a.hora || '') < b.data + (b.hora || '') ? -1 : 1));
  const cProx = cartao('Próximos 7 dias', h('span', { class: 'c-conta', text: String(prox.length) }), [prox.length ? listaIn(prox.map(t => linhaTarefa(t, true))) : cVazio('Nada planeado para os próximos 7 dias.')]);
  const semData = S.trab.filter(t => !t.feita && !t.data);
  const cSem = semData.length ? cartao('Sem data', h('span', { class: 'c-conta', text: String(semData.length) }), [listaIn(semData.map(t => linhaTarefa(t)))]) : null;
  out.push(h('div', { class: 'colunas largo' }, h('div', { class: 'col' }, cDia), h('div', { class: 'col' }, cTrans, cProx, cSem)));
  out.push(hint('Toca no círculo para marcar. Toca na tarefa para mudar a hora, o dia, a prioridade ou apagar. No botão Action, começa por «trabalho» (ex.: «trabalho: ligar ao cliente amanhã»).'));
  return out;
}
function viewSemanaTrab() {
  const seg = inicioSemana(S.trabDia), hoje = hojeISO();
  return [h('div', { class: 'grade largo' }, Array.from({ length: 7 }, (_, i) => {
    const d = somaDias(seg, i), ts = S.trab.filter(t => t.data === d).sort(ordemTrab), f = ts.filter(t => t.feita).length;
    return cartao(semCurto(d) + ', ' + diaCurto(d) + (d === hoje ? ' · hoje' : ''), h('span', { class: 'c-conta', text: f + '/' + ts.length }), [
      ts.length ? listaIn(ts.map(t => linhaTarefa(t))) : cVazio('Livre.'),
      cAbrir('Abrir o dia', () => { S.trabDia = d; S.trabVista = 'dia'; render(); })]);
  }))];
}
async function moverTarefas(lista, dia) {
  try {
    for (const t of lista) await q(sb.from('tarefas').update({ data: dia }).eq('id', t.id));
    lista.forEach(t => { t.data = dia; });
    render(); toast(lista.length === 1 ? 'Passou para ' + (dia === hojeISO() ? 'hoje' : diaCurto(dia)) : lista.length + ' tarefas passaram para ' + (dia === hojeISO() ? 'hoje' : diaCurto(dia)));
  } catch (e) { erro(e); }
}

// ===================== Compras =====================
async function carregarCompras() {
  try { S.compras = (await q(sb.from('compras').select('*').order('comprado').order('criada_em'))) || []; }
  catch (e) { erro(e); if (!S.compras) S.compras = []; }
}
function linhaCompra(x) {
  return h('div', { class: 'lrow' + (x.comprado ? ' feita' : '') },
    h('button', { type: 'button', class: 'visto' + (x.comprado ? ' on' : ''), role: 'checkbox', 'aria-checked': String(!!x.comprado),
      'aria-label': (x.comprado ? 'Comprado: ' : 'Marcar como comprado: ') + x.nome, onclick: () => alternarCompra(x) }, x.comprado ? icon(ICONS.visto) : null),
    h('button', { type: 'button', class: 'rmain linkrow', onclick: () => abrirCompra(x) },
      h('div', { class: 'rtitle', text: x.nome }),
      x.quantidade ? h('div', { class: 'rsub', text: x.quantidade }) : null));
}
async function alternarCompra(x) {
  try {
    const v = !x.comprado;
    await q(sb.from('compras').update({ comprado: v }).eq('id', x.id));
    [S.compras, S.comprasAbertas].forEach(l => (l || []).forEach(y => { if (y.id === x.id) y.comprado = v; }));
    x.comprado = v;
    render(); toast(v ? 'No carrinho · ' + x.nome : 'Voltou à lista');
  } catch (e) { erro(e); }
}
function abrirCompra(x) {
  const nome = h('input', { class: 'ginput', type: 'text', maxlength: '80', autocapitalize: 'sentences', 'aria-label': 'Artigo', 'aria-required': 'true', value: x.nome });
  const qtd = h('input', { class: 'ginput', type: 'text', maxlength: '20', 'aria-label': 'Quantidade', placeholder: 'ex.: 2 ou 1 kg', value: x.quantidade || '' });
  let s;
  s = sheet('Artigo', [group(grow('Artigo', nome), grow('Quantidade', qtd)),
    botaoApagar('Apagar artigo', 'Apagar este artigo?', '«' + x.nome + '» sai da lista.', async () => {
      await q(sb.from('compras').delete().eq('id', x.id));
      S.compras = (S.compras || []).filter(y => y.id !== x.id);
      S.comprasAbertas = (S.comprasAbertas || []).filter(y => y.id !== x.id);
      s.fechar(); render(); toast('Artigo apagado');
    }, () => s)], async () => {
    const n = nome.value.trim();
    if (!n) return s.erro('Escreve o artigo.', nome);
    const novo = { nome: n, quantidade: qtd.value.trim() || null };
    await q(sb.from('compras').update(novo).eq('id', x.id));
    Object.assign(x, novo); render(); toast('Guardado');
  });
}
function viewCompras() {
  if (!S.compras) return carregando();
  const abertas = S.compras.filter(x => !x.comprado), feitas = S.compras.filter(x => x.comprado);
  const nome = h('input', { id: 'nova-compra', class: 'campo', type: 'text', maxlength: '80', autocapitalize: 'sentences', enterkeyhint: 'done', placeholder: 'Adicionar artigo', 'aria-label': 'Artigo' });
  const qtd = h('input', { class: 'campo', type: 'text', maxlength: '20', placeholder: 'Qtd.', 'aria-label': 'Quantidade' });
  const btn = h('button', { type: 'submit', class: 'btn-preto largo', text: 'Adicionar' });
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const n = nome.value.trim();
    if (!n) { nome.focus(); return; }
    btn.disabled = true;
    try {
      const r = await q(sb.from('compras').insert({ nome: n.slice(0, 80), quantidade: qtd.value.trim() || null, casal_id: S.casal ? S.casal.id : null }).select());
      S.compras.push(Array.isArray(r) ? r[0] : r);
      render(); toast('Na lista · ' + n);
      const c = document.getElementById('nova-compra'); if (c) c.focus();
    } catch (er) { erro(er); btn.disabled = false; }
  } }, h('div', { class: 'form-compra' }, nome, qtd), btn);
  const out = [h('div', { class: 'colunas largo' },
    h('div', { class: 'col' }, cartao('Lista', h('span', { class: 'c-conta', text: abertas.length ? abertas.length + ' por comprar' : 'Tudo comprado' }), [
      form, abertas.length ? listaIn(abertas.map(linhaCompra)) : cVazio('Nada por comprar.')])),
    h('div', { class: 'col' }, cartao('No carrinho', feitas.length ? h('button', { type: 'button', class: 'pilula', text: 'Limpar', onclick: limparComprados }) : null, [
      feitas.length ? listaIn(feitas.map(linhaCompra)) : cVazio('O que marcares aparece aqui até limpares.')])))];
  out.push(hint(S.casal ? 'Lista partilhada com ' + ELA() + ': o que um junta, o outro vê.' : 'Só tua. Quando criares o casal em Dinheiro › Em comum, os artigos novos passam a ser partilhados.'));
  return out;
}
async function limparComprados() {
  const feitas = (S.compras || []).filter(x => x.comprado);
  if (!feitas.length) return;
  if (!(await confirmar('Limpar o carrinho?', feitas.length + (feitas.length === 1 ? ' artigo comprado sai' : ' artigos comprados saem') + ' da lista.', 'Limpar'))) return;
  try {
    await q(sb.from('compras').delete().eq('comprado', true));
    S.compras = S.compras.filter(x => !x.comprado);
    render(); toast('Carrinho limpo');
  } catch (e) { erro(e); }
}

// ===================== Notas =====================
async function carregarNotas() {
  try { S.notas = (await q(sb.from('notas').select('*').order('atualizada_em', { ascending: false }))) || []; }
  catch (e) { erro(e); if (!S.notas) S.notas = []; }
}
async function novaNota() {
  try {
    if (S.tab !== 'notas') irPara('notas');
    const r = await q(sb.from('notas').insert({ titulo: '', corpo: '' }).select());
    const n = Array.isArray(r) ? r[0] : r;
    S.notas = [n].concat(S.notas || []);
    S.notaSel = n.id;
    render();
    const t = document.querySelector('.nota-titulo'); if (t) t.focus();
  } catch (e) { erro(e); }
}
let notaTimer = null, notaPend = null;
async function gravarNota() {
  clearTimeout(notaTimer);
  const p = notaPend; notaPend = null;
  if (!p) return;
  const est = document.querySelector('.nota-estado');
  try {
    await q(sb.from('notas').update({ titulo: p.titulo, corpo: p.corpo }).eq('id', p.id));
    if (est) est.textContent = 'Guardado';
  } catch (e) { if (est) est.textContent = 'Não guardado'; erro(e); }
}
function viewNotas() {
  if (!S.notas) return carregando();
  const sel = S.notas.find(n => n.id === S.notaSel) || null;
  const resumo = n => (n.corpo || '').split('\n').find(l => l.trim()) || 'Sem texto';
  const lista = h('section', { class: 'cartao notas-lista' },
    h('div', { class: 'c-topo' }, h('h2', { class: 'c-titulo', text: 'Páginas' }),
      h('button', { type: 'button', class: 'pilula', text: '+ Nova', 'aria-label': 'Nova página', onclick: novaNota })),
    S.notas.length ? S.notas.map(n => h('button', { type: 'button', class: 'nota-item', 'data-id': String(n.id), 'aria-current': String(!!sel && sel.id === n.id),
      onclick: () => { gravarNota(); S.notaSel = n.id; render(); } },
    h('div', { class: 'rtitle', text: n.titulo || 'Sem título' }),
    h('div', { class: 'rsub', text: diaCurto(iso(new Date(n.atualizada_em))) + ' · ' + resumo(n) }))) : cVazio('Ainda não tens páginas. Cria a primeira: ideias, o dossier para março, o que quiseres.'));
  let editor;
  if (sel) {
    const est = h('span', { class: 'nota-estado', 'aria-live': 'polite', text: '' });
    const tit = h('input', { class: 'nota-titulo', type: 'text', maxlength: '120', placeholder: 'Sem título', 'aria-label': 'Título', value: sel.titulo });
    const corpo = h('textarea', { class: 'nota-corpo', maxlength: '20000', placeholder: 'Começa a escrever…', 'aria-label': 'Texto' });
    corpo.value = sel.corpo;
    const mudou = () => {
      sel.titulo = tit.value; sel.corpo = corpo.value; sel.atualizada_em = new Date().toISOString();
      notaPend = { id: sel.id, titulo: sel.titulo, corpo: sel.corpo };
      est.textContent = 'A guardar…';
      const item = document.querySelector('.nota-item[data-id="' + sel.id + '"] .rtitle'); if (item) item.textContent = sel.titulo || 'Sem título';
      clearTimeout(notaTimer); notaTimer = setTimeout(gravarNota, 700);
    };
    tit.addEventListener('input', mudou); corpo.addEventListener('input', mudou);
    tit.addEventListener('blur', gravarNota); corpo.addEventListener('blur', gravarNota);
    editor = h('section', { class: 'cartao nota-ed', 'aria-label': 'Página' },
      h('div', { class: 'nota-barra' },
        h('button', { type: 'button', class: 'voltar', onclick: () => { gravarNota(); S.notaSel = null; render(); } }, h('span', { 'aria-hidden': 'true', text: '‹' }), 'Páginas'),
        est,
        h('button', { type: 'button', class: 'mini', text: 'Apagar', onclick: async () => {
          if (!(await confirmar('Apagar esta página?', '«' + (sel.titulo || 'Sem título') + '» desaparece de vez.', 'Apagar'))) return;
          try { clearTimeout(notaTimer); notaPend = null; await q(sb.from('notas').delete().eq('id', sel.id)); S.notas = S.notas.filter(n => n.id !== sel.id); S.notaSel = null; render(); toast('Página apagada'); }
          catch (e) { erro(e); }
        } })),
      tit, corpo);
  } else editor = h('section', { class: 'cartao nota-ed vazio' }, cVazio('Escolhe uma página ou cria uma nova.'));
  return [h('div', { class: 'notas-grid largo' + (sel ? ' com-sel' : '') }, lista, editor)];
}

// ===================== Dinheiro: resumo como no painel =====================
function segDinheiro() {
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'Dinheiro' }, DIN.map(k => h('button', {
    type: 'button', text: NOMES_DIN[k], 'aria-pressed': String(S.tab === k), onclick: () => irPara(k) })));
}
function resumoDinheiro() {
  const atual = S.mes === mesAtual(), hoje = hojeISO();
  const gastos = S.despesas.filter(x => x.categoria !== 'Poupança');
  const pessoais = gastos.filter(x => !comum(x)), comuns = gastos.filter(comum);
  const cats = {};
  gastos.forEach(x => { const c = x.categoria || 'Sem categoria'; cats[c] = (cats[c] || 0) + minhaParte(x); });
  const porCat = Object.keys(cats).map(c => [c, r2(cats[c])]).filter(c => c[1] > 0).sort((a, b) => b[1] - a[1]);
  const top = porCat.slice(0, 5), resto = r2(soma(porCat.slice(5), c => c[1]));
  const partes = top.map((c, i) => ({ nome: c[0], v: c[1], cls: CORES[i] })).concat(resto > 0 ? [{ nome: 'Outras', v: resto, cls: 'c-cinza' }] : []);
  const total = soma(gastos, minhaParte);
  S.coresCat = {}; partes.forEach(p => { S.coresCat[p.nome] = p.cls; });
  const cGasto = cartao('Gasto em ' + mesMin(S.mes), null, [
    h('div', { class: 'k', text: 'A tua parte' }),
    h('div', { class: 'big', text: fmt(total) }),
    h('div', { class: 'c-sub', text: 'Só teus ' + fmt(soma(pessoais, x => x.valor)) + (S.casal || comuns.length ? ' · em comum ' + fmt(soma(comuns, minhaParte)) : '') }),
    partes.length ? progresso(partes, 'Gasto por categoria') : null,
    partes.length ? h('div', { class: 'legenda2' }, partes.map(p => h('span', null, h('i', { class: 'dot ' + p.cls, 'aria-hidden': 'true' }), p.nome + ' ', h('b', { text: fmtC(p.v) })))) : null], 'span2');

  const porPagar = (atual ? S.atrasados : []).concat(S.despesas.filter(x => !x.pago));
  const atraso = porPagar.filter(x => x.data < hoje);
  const contas = S.despesas.filter(x => x.recorrente_id), pagas = contas.filter(x => x.pago).length;
  const cContas = cartao('Contas do mês', contas.length ? h('span', { class: 'c-conta', text: pagas + '/' + contas.length + ' pagas' }) : null, [
    h('div', { class: 'k', text: 'Por pagar' + (atual ? '' : ' em ' + mesMin(S.mes)) }),
    h('div', { class: 'big' + (atraso.length ? ' neg' : ''), text: fmt(soma(porPagar, x => x.valor)) }),
    h('div', { class: 'c-sub', text: porPagar.length ? porPagar.length + (porPagar.length === 1 ? ' pagamento' : ' pagamentos') + (atraso.length ? ' · ' + atraso.length + ' em atraso' : '') : 'Está tudo pago.' }),
    contas.length ? barraFeito(pagas, contas.length, pagas + ' de ' + contas.length + ' contas fixas pagas') : null]);

  const meta = Number(S.config && S.config.meta_poupanca) || 0;
  const poup = soma(S.despesas.filter(x => x.categoria === 'Poupança'), minhaParte);
  const temCat = listaCats().includes('Poupança');
  const cPoup = meta ? cartao('Fundo de emergência', h('span', { class: 'c-conta', text: fmtC(poup) + ' de ' + fmtC(meta) }), [
    h('div', { class: 'big', text: (poup >= meta ? '100' : String(Math.floor(poup / meta * 100))) + '%' }),
    h('div', { class: 'c-sub', text: poup >= meta ? 'Meta de ' + mesMin(S.mes) + ' cumprida.' : 'Faltam ' + fmt(meta - poup) + ' este mês.' }),
    barraFeito(Math.min(poup, meta), meta, fmtC(poup) + ' de ' + fmtC(meta) + ' este mês'),
    temCat ? h('p', { class: 'c-vazio', text: 'Regista a transferência para o fundo como despesa da categoria Poupança. Não conta como gasto.' })
      : h('button', { type: 'button', class: 'mini', style: 'margin-top:10px', text: 'Criar a categoria Poupança', onclick: criarPoupanca })]) : null;
  return h('div', { class: 'grade largo', style: 'margin-top:4px' }, cGasto, cContas, cPoup);
}
async function criarPoupanca() {
  try { await q(sb.from('categorias').insert({ nome: 'Poupança' })); await carregarCategorias(); render(); toast('Categoria Poupança criada'); }
  catch (e) { erro(e); }
}

// ===================== Estrutura =====================
function mesNav() {
  const max = addMes(mesAtual(), 1);
  return h('div', { class: 'mesnav' },
    h('button', { class: 'navbtn', type: 'button', 'aria-label': 'Mês anterior', text: '‹', onclick: () => mudarMes(-1) }),
    h('span', { class: 'mesnome', text: nomeMes(S.mes) }),
    h('button', { class: 'navbtn', type: 'button', 'aria-label': 'Mês seguinte', text: '›', disabled: S.mes >= max, onclick: () => mudarMes(1) }),
    S.mes !== mesAtual() ? h('button', { class: 'link small', type: 'button', text: 'Este mês', onclick: () => { S.mes = mesAtual(); S.despesas = []; render(); recarregar(); } }) : null);
}
async function mudarMes(n) {
  S.mes = addMes(S.mes, n);
  S.despesas = [];
  render();
  await recarregar();
}
function irPara(t) {
  if (t === 'dinheiro') t = S.dinSub || 'pagar';
  if (DIN.includes(t)) S.dinSub = t;
  if ((t === 'fixas' || t === 'ajustes') && (TABS.includes(S.tab) || DIN.includes(S.tab))) S.voltar = S.tab;
  if (S.tab === 'notas' && t !== 'notas') gravarNota();
  S.tab = t;
  window.scrollTo(0, 0);
  render();
  if (t === 'fixas') carregarFixas().then(render);
  if (t === 'inquilinos') carregarImoveis().then(render);
  if (t === 'trabalho') carregarTrabalho().then(render);
  if (t === 'compras') carregarCompras().then(render);
  if (t === 'notas') carregarNotas().then(render);
  if (t === 'hoje') {
    if (S.tarefas) S.tarefas = S.tarefas.filter(x => !x.feita);   // as feitas saem quando voltas ao ecrã
    if (S.mes !== mesAtual()) { S.mes = mesAtual(); S.despesas = []; recarregar(); }
    carregarHoje().then(render);
  }
}
function render() {
  if (!S.user || S.bloqueado) return;
  const views = { hoje: viewHoje, trabalho: viewTrabalho, compras: viewCompras, notas: viewNotas, pagar: viewPagar, despesas: viewDespesas, comum: viewComum, inquilinos: viewInquilinos, agenda: viewAgenda, fixas: viewFixas, ajustes: viewAjustes };
  const foca = id => () => { const c = document.getElementById(id); if (c) c.focus(); };
  const acoes = { hoje: foca('captura'), trabalho: () => { if (S.trabVista === 'semana') { S.trabVista = 'dia'; render(); } foca('nova-trab')(); }, compras: foca('nova-compra'), notas: novaNota, pagar: () => abrirDespesa(), despesas: () => abrirDespesa(), comum: S.casal ? () => abrirDespesa(null, { comum: true }) : null, inquilinos: S.imoveis && inquilinoDe(imovelAtual()) ? () => abrirPagamento(inquilinoDe(imovelAtual()), null) : null, agenda: () => abrirEvento(null, S.diaSel), fixas: () => abrirFixa() };
  const rotulos = { hoje: 'Nova tarefa', trabalho: 'Nova tarefa de trabalho', compras: 'Novo artigo', notas: 'Nova página', pagar: 'Nova despesa', despesas: 'Nova despesa', comum: 'Nova despesa em comum', inquilinos: 'Registar pagamento', agenda: 'Novo evento', fixas: 'Nova despesa fixa' };
  const botoes = h('div', { class: 'acts' },
    S.tab === 'hoje' || DIN.includes(S.tab) ? h('button', { class: 'gearbtn', type: 'button', 'aria-label': 'Ajustes', onclick: () => irPara('ajustes') }, icon(ICONS.ajustes)) : null,
    S.tab === 'despesas' || S.tab === 'pagar' ? h('button', { class: 'gearbtn', type: 'button', 'aria-label': 'Despesas fixas', onclick: () => irPara('fixas') }, icon(ICONS.fixas)) : null,
    S.tab === 'ajustes' ? h('button', { class: 'link b', type: 'button', text: 'Fechar', onclick: () => irPara(S.voltar || 'hoje') }) : null,
    S.tab === 'fixas' ? h('button', { class: 'link b', type: 'button', text: 'Fechar', onclick: () => irPara(S.voltar || 'hoje') }) : null,
    acoes[S.tab] ? h('button', { class: 'addbtn', type: 'button', text: '+', 'aria-label': rotulos[S.tab], onclick: acoes[S.tab] }) : null);
  const din = DIN.includes(S.tab);
  const header = h('header', { class: 'top' },
    h('div', { class: 'toprow' }, h('h1', { text: din ? 'Dinheiro' : TITULOS[S.tab] }), botoes),
    din ? h('div', { class: 'sub-top' }, segDinheiro(), S.tab === 'inquilinos' ? null : mesNav()) : S.tab === 'agenda' ? h('div', { class: 'sub-top' }, mesNav()) : null);
  const main = h('main', { 'aria-busy': S.loading ? 'true' : 'false' }, views[S.tab]());
  const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Separadores' }, TABS.map(t => {
    const on = S.tab === t || (t === 'dinheiro' && din);
    return h('button', { type: 'button', class: 'tab' + (on ? ' on' : ''), 'aria-current': on ? 'page' : null, onclick: () => irPara(t) },
      icon(ICONS[t]), h('span', { text: TITULOS[t] }));
  }));
  const focoCaptura = document.activeElement && document.activeElement.id === 'captura';
  app.replaceChildren(header, main, tabbar);
  if (focoCaptura) { const c = document.getElementById('captura'); if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }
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
    h('p', { text: criar ? 'Para registares despesas e partilhares as da casa.' : 'As tuas despesas e as da casa, e o que falta pagar.' }),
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
  S.mes = mesAtual();
  S.tab = 'hoje';
  S.despesas = []; S.casal = null; S.tarefas = null;
  app.replaceChildren(h('main', { 'aria-busy': 'true' }, carregando()));
  try { S.config = await q(sb.rpc('garantir_config')); }
  catch (e) { erro(e); S.config = {}; }
  render();
  await Promise.all([carregarMes(), carregarFixas(), carregarCategorias(), carregarContas(), carregarHoje()]);
  render();
}

sb.auth.onAuthStateChange(ev => {
  if (ev === 'SIGNED_OUT') {
    S.user = null; S.config = null; S.despesas = []; S.atrasados = []; S.fixas = []; S.eventos = []; S.acertos = []; S.casal = null; S.imoveis = null; S.inquilinos = []; S.receb = []; S.despImovel = []; S.imovelSel = null; S.diaSel = null;
    S.tarefas = null; S.registos = []; S.eventosSemana = []; S.capturaTxt = ''; limparGoogle();
    S.feitasHoje = []; S.semanaT = []; S.comprasAbertas = []; S.trab = null; S.trabDia = null; S.compras = null; S.notas = null; S.notaSel = null; S.dinSub = 'pagar';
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

// Ao voltar à app (ex.: depois de pagar com Apple Pay), atualiza
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { S.saiuEm = Date.now(); document.body.classList.add('privado'); return; }
  document.body.classList.remove('privado');
  if (!S.user || S.bloqueado) return;
  if (S.saiuEm && Date.now() - S.saiuEm >= PIN.foraMs && bloquear()) return;
  if (S.mes) recarregar();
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
