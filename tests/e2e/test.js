// Teste de ponta a ponta da réplica do Excel (Mensal · Despesas · Config)
// App real + supabase-js real + réplica local da base de dados
// O "servidor Supabase" é simulado por cima do Postgres local com o esquema real.
const { chromium, devices } = require('playwright');
const { Pool, types } = require('pg');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

types.setTypeParser(1700, v => (v == null ? null : parseFloat(v))); // numeric -> número (como o PostgREST)
types.setTypeParser(20, v => parseInt(v, 10));                        // bigint
types.setTypeParser(1082, v => v);                                    // date -> 'YYYY-MM-DD'

const SCR = path.dirname(__filename);
const ROOT = path.resolve(SCR, '..', '..');
const DIST = path.join(ROOT, 'docs');
const MIGR = path.join(ROOT, 'supabase', 'migrations');
const SOCK = process.env.PGHOST || '/var/lib/postgresql/fintest';
const BASE = 'https://klmjdjhvsxvopctgmhyu.supabase.co';
const SHOTS = path.join(SCR, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

// ---------- base de dados limpa ----------
const P = `psql -h ${SOCK} -p 5433 -U postgres -X -q -v ON_ERROR_STOP=1`;
execSync(`${P} -c 'drop database if exists fin' -c 'create database fin'`, { stdio: 'pipe' });
execSync(`${P} -d fin -f ${path.join(ROOT, 'tests', 'sql', 'stub_supabase.sql')}`, { stdio: 'pipe' });
fs.readdirSync(MIGR).filter(f => f.endsWith('.sql')).sort().forEach(f => execSync(`${P} -d fin -f ${path.join(MIGR, f)}`, { stdio: 'pipe' }));
const pool = new Pool({ host: SOCK, port: 5433, user: 'postgres', database: 'fin' });

// ---------- servidor simulado ----------
const USERS = [
  { id: '11111111-1111-1111-1111-111111111111', email: 'goncalo@teste.pt', password: 'teste1234' },
  { id: '22222222-2222-2222-2222-222222222222', email: 'bia@teste.pt', password: 'bia12345' }
];
const [USER, BIA] = USERS;
const b64u = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function sessao(u) {
  const now = Math.floor(Date.now() / 1000);
  const tok = b64u({ alg: 'HS256', typ: 'JWT' }) + '.' + b64u({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now, session_id: 's-' + u.id }) + '.assinatura';
  return { access_token: tok, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'rt-' + u.id, user: userObj(u) };
}
const userObj = u => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: '2026-11-05T00:00:00Z',
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], created_at: '2026-11-05T00:00:00Z', updated_at: '2026-11-05T00:00:00Z' });
function subDe(hdr) {
  if (!hdr) return null;
  const parts = hdr.replace(/^Bearer\s+/i, '').split('.');
  if (parts.length !== 3) return null;
  try { const p = JSON.parse(Buffer.from(parts[1], 'base64url').toString()); return p.role === 'authenticated' ? p.sub : null; } catch (e) { return null; }
}
const ident = k => { if (!/^[a-z_][a-z0-9_]*$/.test(k)) throw new Error('identificador inválido ' + k); return '"' + k + '"'; };
const ESCALARES = ['criar_casal', 'gerar_convite', 'aceitar_convite', 'definir_divisao', 'gerar_recorrentes', 'registar_apple_pay', 'registar_notificacao', 'criar_conta', 'ajustar_saldo', 'definir_principal', 'renovar_token_calendario', 'calendario_dados', 'capturar'];
const COMPOSTAS = ['garantir_config', 'nova_tarefa', 'arr_garantir_config', 'inq_garantir_config', 'hab_guardar'];
const log = [];

async function rest(method, p, search, headers, bodyText) {
  const sub = subDe(headers['authorization']);
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query(sub ? 'set local role authenticated' : 'set local role anon');
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [sub || '']);
    const single = /vnd\.pgrst\.object/.test(headers['accept'] || '');
    if (p.startsWith('rpc/')) {
      const fn = p.slice(4), args = bodyText ? JSON.parse(bodyText) : {}, ks = Object.keys(args);
      const a = ks.map((k, i) => ident(k) + ' => $' + (i + 1)).join(', '), vals = ks.map(k => args[k]);
      let body;
      if (ESCALARES.includes(fn)) body = (await c.query(`select public.${ident(fn)}(${a}) as v`, vals)).rows[0].v;
      else {
        const r = await c.query(`select * from public.${ident(fn)}(${a})`, vals);
        body = COMPOSTAS.includes(fn) || single ? r.rows[0] : r.rows;
      }
      await c.query('commit');
      return { status: 200, body };
    }
    const params = new URLSearchParams(search), where = [], vals = [];
    let order = '', limit = '';
    for (const [k, v] of params) {
      if (k === 'select' || k === 'columns') continue;
      if (k === 'order') { order = ' order by ' + v.split(',').map(x => { const [col, dir] = x.split('.'); return ident(col) + (dir === 'desc' ? ' desc' : ' asc'); }).join(', '); continue; }
      if (k === 'limit') { limit = ' limit ' + parseInt(v, 10); continue; }
      const m = v.match(/^(eq|neq|lt|lte|gt|gte)\.(.*)$/);
      if (!m) throw new Error('filtro não suportado ' + k + '=' + v);
      vals.push(m[2]);
      where.push(ident(k) + ' ' + { eq: '=', neq: '<>', lt: '<', lte: '<=', gt: '>', gte: '>=' }[m[1]] + ' $' + vals.length);
    }
    const W = where.length ? ' where ' + where.join(' and ') : '';
    const ret = /return=representation/.test(headers['prefer'] || '');
    let rows;
    if (method === 'GET') rows = (await c.query(`select * from public.${ident(p)}${W}${order}${limit}`, vals)).rows;
    else if (method === 'POST') {
      rows = [];
      const body = JSON.parse(bodyText);
      for (const o of Array.isArray(body) ? body : [body]) {
        const ks = Object.keys(o);
        rows.push(...(await c.query(`insert into public.${ident(p)} (${ks.map(ident).join(',')}) values (${ks.map((_, i) => '$' + (i + 1)).join(',')}) returning *`, ks.map(k => o[k]))).rows);
      }
    } else if (method === 'PATCH') {
      const o = JSON.parse(bodyText), ks = Object.keys(o);
      rows = (await c.query(`update public.${ident(p)} set ${ks.map((k, i) => ident(k) + ' = $' + (vals.length + i + 1)).join(', ')}${W} returning *`, [...vals, ...ks.map(k => o[k])])).rows;
    } else if (method === 'DELETE') rows = (await c.query(`delete from public.${ident(p)}${W} returning *`, vals)).rows;
    await c.query('commit');
    if (method === 'GET') {
      if (single) return rows.length === 1 ? { status: 200, body: rows[0] } : { status: 406, body: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: 'The result contains ' + rows.length + ' rows', hint: null } };
      return { status: 200, body: rows };
    }
    if (method === 'POST') return { status: 201, body: ret ? rows : null };
    return { status: ret ? 200 : 204, body: ret ? rows : null };
  } catch (e) {
    await c.query('rollback').catch(() => {});
    log.push('ERRO BD ' + method + ' ' + p + ': ' + e.message);
    return { status: e.code === '42501' ? 403 : 400, body: { code: e.code, message: e.message, details: e.detail || null, hint: e.hint || null } };
  } finally { c.release(); }
}

async function rota(route) {
  const req = route.request(), u = new URL(req.url()), hdr = req.headers();
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: body == null ? '' : JSON.stringify(body) });
  if (u.pathname.startsWith('/app/')) {
    const f = path.join(DIST, u.pathname.slice(5) || 'index.html');
    const ct = f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.png') ? 'image/png' : 'application/manifest+json';
    return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(f) }) : route.fulfill({ status: 404, body: '' });
  }
  if (u.pathname === '/auth/v1/token') {
    const g = u.searchParams.get('grant_type'), b = JSON.parse(req.postData() || '{}');
    if (g === 'password') {
      const us = USERS.find(x => x.email === b.email && x.password === b.password);
      if (us) return json(200, sessao(us));
      return json(400, { code: 'invalid_credentials', error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials', message: 'Invalid login credentials' });
    }
    if (g === 'refresh_token') { const us = USERS.find(x => 'rt-' + x.id === b.refresh_token) || USER; return json(200, sessao(us)); }
  }
  if (u.pathname === '/auth/v1/signup') {   // confirmação por email ligada: sem sessão
    const b = JSON.parse(req.postData() || '{}');
    return json(200, Object.assign(userObj({ id: '99999999-9999-9999-9999-999999999999', email: b.email }), { email_confirmed_at: null, confirmation_sent_at: '2026-11-17T10:00:00Z' }));
  }
  if (u.pathname === '/auth/v1/user') { const sub = subDe(hdr['authorization']); return json(200, userObj(USERS.find(x => x.id === sub) || USER)); }
  if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, body: '' });
  if (u.pathname === '/functions/v1/google') {   // Edge Function simulada: dois eventos do Google
    const sub = subDe(hdr['authorization']);
    if (!sub) return json(401, { erro: 'Sessão em falta' });
    const cfg = (await pool.query('select google_ics from config where owner = $1', [sub])).rows[0];
    log.push('GET functions/google ' + u.search);
    if (!cfg || !cfg.google_ics) return json(200, { ligado: false, eventos: [] });
    const de = u.searchParams.get('de'), ate = u.searchParams.get('ate');
    const evs = [
      { id: 'g1', titulo: 'Jantar de anos do Rui', local: 'Aveiro', dia_inteiro: false, data: hoje, data_fim: hoje, hora_inicio: '20:00', hora_fim: '22:00' },
      { id: 'g2', titulo: 'Aniversário da mãe', local: null, dia_inteiro: true, data: amanha, data_fim: amanha, hora_inicio: null, hora_fim: null }
    ].filter(e => e.data <= ate && e.data_fim >= de);
    return json(200, { ligado: true, eventos: evs });
  }
  if (u.pathname.startsWith('/rest/v1/')) {
    const r = await rest(req.method(), u.pathname.slice(9), u.search, hdr, req.postData());
    log.push(req.method() + ' ' + u.pathname.slice(9) + u.search.slice(0, 60) + ' -> ' + r.status);
    return route.fulfill({ status: r.status, contentType: 'application/json', body: r.body === null || r.body === undefined ? '' : JSON.stringify(r.body) });
  }
  log.push('SEM ROTA ' + req.method() + ' ' + u.href);
  return route.fulfill({ status: 404, body: '' });
}


// ---------- teste ----------
const falhas = [];
const check = (cond, msg) => { console.log((cond ? '  OK  ' : '  FALHA ') + msg); if (!cond) falhas.push(msg); };
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const a11y = [], alvosPeq = [], erros = [];
const bd = async (sql, a) => (await pool.query(sql, a || [])).rows;
const bdComo = async (uid, sql) => { const c = await pool.connect(); try { await c.query('begin'); await c.query('set local role authenticated'); await c.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]); const r = (await c.query(sql)).rows; await c.query('commit'); return r; } finally { c.release(); } };
const EURN = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const eur = v => EURN.format(v).replace(/[\s  ]/g, '');
const hoje = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
const diaHoje = new Date().getDate();
const amanha = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();

// Ferramentas por iPhone (cada pessoa tem o seu)
function ferramentas(page, quem) {
  page.on('pageerror', e => erros.push(quem + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') erros.push(quem + ' console: ' + m.text()); });
  const T = {
    page,
    shot: n => page.screenshot({ path: path.join(SHOTS, n + '.png') }),
    texto: () => page.evaluate(() => document.body.innerText),
    semEsp: async () => (await page.evaluate(() => document.body.innerText)).replace(/[\s  ]/g, ''),
    tem: async t => { await page.waitForFunction(x => document.body.innerText.toLowerCase().includes(x.toLowerCase()), t, { timeout: 5000 }).catch(() => {}); return (await T.texto()).toLowerCase().includes(t.toLowerCase()); },
    toastTem: async t => { await page.waitForFunction(x => document.getElementById('toast').textContent.includes(x), t, { timeout: 5000 }); },
    fechado: () => page.waitForSelector('dialog.sheet', { state: 'detached', timeout: 5000 }),
    guardar: async () => { await page.click('.sheet .snav .link.b'); await T.fechado(); },
    tab: async n => {
      if (['Por pagar', 'Despesas', 'Em comum', 'Inquilinos'].includes(n)) {
        if (!(await page.$('.seg[aria-label="Dinheiro"]'))) { await page.click('.tab:has-text("Dinheiro")'); await page.waitForTimeout(200); }
        await page.click(`.seg[aria-label="Dinheiro"] button:has-text("${n}")`);
      } else await page.click(`.tab:has-text("${n}")`);
      await page.waitForTimeout(300);
    },
    pin: async d => { for (const c of d) await page.click('.pin-tecla:text-is("' + c + '")'); await page.waitForTimeout(250); },
    apagarNaFolha: async () => { await page.click('.sheet .btn.danger'); await page.waitForSelector('dialog.alert[open]'); await page.click('dialog.alert .danger'); await T.fechado(); },
    auditar: async nome => {
      const v = await page.evaluate(async src => {
        if (!window.axe) { const sc = document.createElement('script'); sc.textContent = src; document.head.append(sc); }
        const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] } });
        return r.violations.map(x => ({ id: x.id, impact: x.impact, n: x.nodes.length, alvo: x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ') }));
      }, AXE);
      v.forEach(x => a11y.push(quem + ' ' + nome + ': ' + x.id + ' [' + x.impact + '] x' + x.n + ' -> ' + x.alvo));
      const peq = await page.evaluate(() => {
        const px = v => parseFloat(v) || 0, out = [];
        const aberto = document.querySelector('dialog[open]');
        for (const el of document.querySelectorAll('button, a[href], select, input:not(.sr-only)')) {
          if (el.closest('[hidden]') || (aberto && !aberto.contains(el)) || (el.closest('dialog') && !el.closest('dialog').open)) continue;
          const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
          if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none') continue;
          let w = r.width, h = r.height;
          if (el.classList.contains('visto')) { w = r.width; h = r.height; }   // a borda transparente já conta (44×44)
          for (const ps of ['::before', '::after']) {
            const q = getComputedStyle(el, ps);
            if (q.content === 'none' || q.position !== 'absolute') continue;
            const t = Math.min(0, px(q.top)), b = Math.min(0, px(q.bottom)), l = Math.min(0, px(q.left)), rr = Math.min(0, px(q.right));
            w = Math.max(w, r.width - l - rr); h = Math.max(h, r.height - t - b);
          }
          if (el.matches('input, select') && el.closest('.grow')) h = Math.max(h, el.closest('.grow').getBoundingClientRect().height);
          if (w < 43.5 || h < 43.5) out.push((el.getAttribute('aria-label') || el.textContent.trim().slice(0, 18) || el.className) + ' ' + Math.round(w) + '×' + Math.round(h));
        }
        return [...new Set(out)];
      });
      peq.forEach(x => alvosPeq.push(quem + ' ' + nome + ': ' + x));
    }
  };
  return T;
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const dev = devices['iPhone 15 Pro'] || devices['iPhone 14 Pro'];
  const umd = fs.readFileSync(path.join(SCR, 'node_modules/@supabase/supabase-js/dist/umd/supabase.js'));
  const novoIphone = async (extra) => {
    const ctx = await browser.newContext(Object.assign({ ...dev, colorScheme: 'light', locale: 'pt-PT', timezoneId: 'Europe/Lisbon' }, extra || {}));
    await ctx.route('https://cdn.jsdelivr.net/**', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: umd }));
    await ctx.route(BASE + '/**', rota);
    // Letra Roboto: servida de tests/e2e/fonts-cache se existir (descarregada à parte); sem ela, usa a letra de recurso
    const FC = path.join(SCR, 'fonts-cache');
    await ctx.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/, r => {
      const u = r.request().url();
      const f = u.includes('googleapis') ? path.join(FC, 'roboto.css') : path.join(FC, path.basename(new URL(u).pathname));
      if (!fs.existsSync(f)) return r.fulfill({ status: 200, contentType: u.includes('googleapis') ? 'text/css' : 'font/woff2', body: '' });
      const body = fs.readFileSync(f);
      return r.fulfill({ status: 200, contentType: u.includes('googleapis') ? 'text/css' : 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: u.includes('googleapis') ? body.toString().replace(/https:\/\/fonts\.gstatic\.com\/[^)]*\//g, 'https://fonts.gstatic.com/') : body });
    });
    return ctx.newPage();
  };
  const G = ferramentas(await novoIphone(), 'Gonçalo');
  const page = G.page;
  const folha = async n => { await page.click(`.tab:has-text("${n}")`); await page.waitForTimeout(250); };
  const celula = async (linha, col) => page.evaluate(([l, c]) => {
    const t = document.querySelector('table.xl');
    const heads = [...t.querySelectorAll('thead th')].map(x => x.textContent.replace(/\s/g, ''));
    const k = heads.indexOf(c.replace(/\s/g, ''));
    const tr = [...t.querySelectorAll('tbody tr')].find(r => r.firstElementChild.textContent.trim() === l);
    return tr && k >= 0 ? tr.children[k].textContent.replace(/[\s  ]/g, '') : null;
  }, [linha, col]);
  const mesXL = iso => new Intl.DateTimeFormat('pt-PT', { month: 'short' }).format(new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, 1)).replace('.', '') + ' ' + iso.slice(0, 4);
  const mesMais = n => { const d = new Date(); const x = new Date(d.getFullYear(), d.getMonth() + n, 1); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-01'; };
  const M0 = mesMais(-2), M1 = mesMais(-1), M2 = mesMais(0);

  // ===== Entrada =====
  console.log('Entrada');
  await page.goto(BASE + '/app/index.html');
  await page.waitForSelector('form.login');
  await G.shot('01-login');
  await page.fill('input[type=email]', USER.email);
  await page.fill('input[type=password]', 'errada');
  await page.click('button[type=submit]');
  await page.waitForSelector('#login-erro:not([hidden])');
  check((await page.textContent('#login-erro')).includes('Email ou palavra-passe errados'), 'palavra-passe errada: erro junto ao formulário');
  await G.auditar('login com erro');
  erros.length = 0;   // o 400 da palavra-passe errada é de propósito
  await page.fill('input[type=password]', USER.password);
  await page.click('button[type=submit]');
  await page.waitForSelector('h1:has-text("Cria um PIN")');
  await G.pin('1111');
  check(await G.tem('PIN demasiado óbvio'), 'PIN óbvio recusado');
  await G.pin('1379'); await page.waitForSelector('h1:has-text("Confirma o PIN")'); await G.pin('1379');
  await page.waitForSelector('h1:has-text("Início")');
  await page.waitForSelector('.modulo:has-text("T1 Esmoriz")');
  check(await page.$('.tabbar') === null && (await page.$$('.modulo')).length === 6 && await page.$('.modulo:has-text("Hábitos")') !== null && await page.$('.modulo:has-text("Como inquilino")') !== null && await page.$('.modulo:has-text("Débitos diretos")') !== null && await page.$('.modulo:has-text("Notas e ideias")') !== null && await page.$('.modulo:has-text("Lista de compras")') !== null, 'abre no Início: um botão por módulo (T1, Como inquilino, Débitos, Notas, Hábitos, Compras), sem separadores');
  check(await page.waitForFunction(() => /Resultado/.test(document.querySelector('.modulo').textContent) && /Por configurar/.test(document.querySelectorAll('.modulo')[1].textContent), null, { timeout: 5000 }).then(() => true, () => false), 'o botão do T1 mostra o resultado');
  const caixa = await page.$eval('.modulo', b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), getComputedStyle(b).borderTopLeftRadius]; });
  check(caixa[0] >= 150 && Math.abs(caixa[0] - caixa[1]) <= 1 && caixa[2] === '12px', 'botão grande e quadrado de cantos redondos (' + caixa[0] + '×' + caixa[1] + ')');
  await G.auditar('início');
  await G.shot('00-inicio');
  await page.click('.modulo:has-text("T1 Esmoriz")');
  await page.waitForSelector('h1:has-text("T1 Esmoriz")');
  await page.waitForSelector('table.xl');
  const tabs = await page.$$eval('.tab', x => x.map(t => t.textContent.trim()));
  check(JSON.stringify(tabs) === '["Mensal","Despesas","Config"]', 'só três separadores, como no Excel: Mensal, Despesas, Config');
  check(!(await G.texto()).includes('Agenda') && !(await G.texto()).includes('Hoje'), 'nada do dashboard antigo');
  const cfg = (await bd('select * from arr_config where owner = $1', [USER.id]))[0];
  check(cfg && cfg.renda_base === 700 && cfg.dia_limite === 1 && cfg.caucao_n === 2, 'Config criada: 700 €, renda paga até ao dia 1, 2 rendas');
  const seed = await bd("select to_char(mes,'YYYY-MM') m, pct from arr_meses order by mes");
  check(seed.length === 3 && seed[0].pct === 0 && seed[1].pct === 0.5 && seed[2].pct === 0.5, 'período inicial do Excel: dez 0%, jan e fev 50%');
  const rh = await page.$$eval('table.xl >> nth=0 >> thead th', x => x.map(t => t.textContent));
  check(JSON.stringify(rh) === '["Mês","Pagamento","Resultado","Acumulado"]', 'Mensal abre em resumo: Mês · Pagamento · Resultado · Acumulado');
  check((await page.$$('table.xl tbody tr.rs-linha')).length === 12, 'sem data de fim: 12 meses');
  const ordem = await page.evaluate(() => [...document.querySelectorAll('main > *')].map(e => e.className));
  check(ordem.findIndex(c => /kpis/.test(c)) > ordem.findIndex(c => /xl-wrap/.test(c)), 'os totais (recebido, custos, «Estou a ganhar?») ficam no fim');
  await page.click('table.xl tbody tr.rs-linha .celbtn');
  await page.waitForSelector('tr.rs-det');
  check(await page.$eval('tr.rs-linha .celbtn', b => b.getAttribute('aria-expanded')) === 'true' && /Total a receber/.test(await page.textContent('tr.rs-det')) && /Total custos/.test(await page.textContent('tr.rs-det')), 'tocar num mês expande o pormenor');
  await G.auditar('mensal resumo expandido');
  await G.shot('00b-mensal-resumo');
  await page.click('tr.rs-det button:has-text("Editar")'); await page.waitForSelector('dialog.sheet[open]');
  await page.keyboard.press('Escape'); await G.fechado();
  await page.click('table.xl tbody tr.rs-linha .celbtn');
  check(await page.$('tr.rs-det') === null, 'tocar outra vez fecha o pormenor');
  await page.click('button:has-text("Ver tabela completa")');
  const heads = await page.$$eval('table.xl >> nth=0 >> thead th', x => x.map(t => t.textContent));
  check(heads.length === 27 && heads[0] === 'Mês' && heads[5] === 'Despesas do mês anterior' && heads[6] === 'Total a receber' && heads[9] === 'Pagamento' && heads[11] === 'Prestação crédito' && heads[21] === 'Mobiliário/Equipamento' && heads[23] === 'Total custos' && heads[26] === 'Notas', 'Mensal: 27 colunas do Excel, pela mesma ordem');
  await G.auditar('mensal vazio');

  // Para o teste não depender da data: contrato começa há 2 meses e sem o período inicial
  await bd('delete from arr_meses');

  // ===== Config =====
  console.log('Config');
  await folha('Config');
  await page.fill('[aria-label="Nome da inquilina"]', 'Marta');
  await page.press('[aria-label="Nome da inquilina"]', 'Tab');
  await G.toastTem('Guardado');
  await page.fill('[aria-label="Início do contrato"]', M0.slice(0, 8) + '15');
  await page.press('[aria-label="Início do contrato"]', 'Tab');
  await page.waitForTimeout(300);
  const c2 = (await bd('select inquilina, inicio::text i from arr_contratos'))[0];
  await page.fill('[aria-label="Fim do contrato"]', mesMais(3).slice(0, 8) + '13');
  await page.press('[aria-label="Fim do contrato"]', 'Tab');
  await page.waitForTimeout(300);
  check(c2.inquilina === 'Marta' && c2.i === M0.slice(0, 8) + '15', 'Config: inquilina e início do contrato guardam sozinhos ao sair do campo');
  check((await G.semEsp()).includes('Cauçãodevida1400,00€'), 'caução devida = 700 × 2 = 1400 €');
  await page.fill('[aria-label="Dia limite de pagamento"]', '40');
  await page.press('[aria-label="Dia limite de pagamento"]', 'Tab');
  check(await G.tem('O dia tem de ser entre 1 e 31') && (await bd('select dia_limite from arr_config'))[0].dia_limite === 1, 'dia 40 recusado; fica o 1');
  await page.fill('[aria-label="Dia limite de pagamento"]', '8'); await page.press('[aria-label="Dia limite de pagamento"]', 'Tab');
  check((await page.$$('table.xl >> nth=1 >> tbody tr')).length === 3 && await G.tem('por preencher'), 'histórico: prestação, condomínio e seguro por preencher');
  await G.auditar('config');
  const editar = async (tipo, desde, valor, anual) => {
    await page.click(`table.xl >> nth=1 >> tbody tr:has-text("${tipo}") .celbtn`); await page.waitForSelector('dialog.sheet[open]');
    await page.fill('.sheet [aria-label="Em vigor desde"]', desde.slice(0, 7));
    await page.fill('.sheet [aria-label="Valor"]', valor);
    if (anual) await page.click('.sheet .chip:text-is("Anual")');
    await G.guardar();
  };
  await editar('Prestação crédito', M0, '300');
  await editar('Condomínio', M0, '30');
  await editar('Seguro da casa', M0, '180', true);
  await page.click('button:has-text("Acrescentar linha ao histórico")'); await page.waitForSelector('dialog.sheet[open]');
  await page.fill('.sheet [aria-label="Em vigor desde"]', M2.slice(0, 7));
  await page.selectOption('.sheet [aria-label="Custo fixo"]', 'Prestação crédito');
  await page.fill('.sheet [aria-label="Valor"]', '320');
  await G.auditar('linha do histórico');
  await G.guardar();
  check((await G.semEsp()).includes('Prestaçãocrédito320,00€') && (await G.semEsp()).includes('Segurodacasa15,00€') && (await G.semEsp()).includes('Totalcustosfixos/mês365,00€'), 'em vigor hoje: prestação 320 (nova linha), seguro 180/12 = 15, total 365 €');
  await page.click('button:has-text("Acrescentar linha ao histórico")'); await page.waitForSelector('dialog.sheet[open]');
  await page.fill('.sheet [aria-label="Em vigor desde"]', M2.slice(0, 7));
  await page.selectOption('.sheet [aria-label="Custo fixo"]', 'Prestação crédito');
  await page.fill('.sheet [aria-label="Valor"]', '1');
  await page.click('.sheet .snav .link.b');
  check(await G.tem('Já existe uma linha deste custo nesse mês'), 'duas linhas do mesmo custo no mesmo mês: recusado com mensagem clara');
  erros.length = 0;   // o erro do duplicado é de propósito
  await page.keyboard.press('Escape'); await G.fechado();
  await G.shot('03-config');

  // ===== Despesas =====
  console.log('Despesas');
  await folha('Despesas');
  check(await G.tem('Ainda não registaste despesas'), 'Despesas vazia: estado vazio com ação');
  await page.click('button:has-text("Adicionar despesa")'); await page.waitForSelector('dialog.sheet[open]');
  await page.fill('.sheet [aria-label="Valor"]', '42,30');
  await page.click('.sheet .snav .link.b');
  check(await G.tem('Escolhe a categoria'), 'sem categoria: erro junto ao Guardar');
  await page.selectOption('.sheet [aria-label="Categoria"]', 'Luz');
  check(await page.$eval('.sheet [aria-label="Mês da despesa"]', e => e.value) === M1 && await page.$eval('.sheet .chip[aria-pressed="true"]', e => e.textContent) === 'Sim, ela paga' && await G.tem('Entra no Total a receber de ' + mesXL(M2)), 'fatura da luz: por defeito do mês passado e paga por ela no mês seguinte');
  await G.shot('02b-nova-despesa');
  await page.fill('.sheet [aria-label="Descrição"]', 'Fatura');
  await G.auditar('nova despesa');
  await G.guardar();
  const bdd = (await bd("select to_char(mes_ref,'YYYY-MM-DD') r, cobrar from arr_despesas"))[0];
  check(await celula(mesXL(M1), 'Elapaga?') === ('Sim, em ' + mesXL(M2)).replace(/\s/g, '') && bdd.r === M1 && bdd.cobrar === true, 'Despesas: luz de ' + M1 + ', ela paga em ' + M2);
  check((await G.semEsp()).includes('TOTAL42,30€'), 'Despesas: total 42,30 €');
  await G.auditar('despesas');
  await G.shot('02-despesas');

  // ===== Mensal =====
  console.log('Mensal');
  await folha('Mensal');
  check(await celula(mesXL(M0), 'Pagamento') === 'Ematraso', M0 + ': sem pagamento e depois do dia 8 → «Em atraso»');
  const abrirMes = async m => { await page.click(`table.xl tbody .celbtn:text-is("${mesXL(m)}")`); await page.waitForSelector('dialog.sheet[open]'); };
  await abrirMes(M0);
  await page.fill('.sheet [aria-label="Valor recebido"]', '700');
  check((await page.textContent('.sheet .e-txt-certo')) === 'Certo', 'no mês, o estado atualiza enquanto escreves (Certo)');
  await G.auditar('mês');
  await G.guardar();
  await G.toastTem('Certo');
  await abrirMes(M1);
  await page.fill('.sheet [aria-label="Valor recebido"]', '650');
  await G.guardar();
  await G.toastTem('Errado');
  await abrirMes(M2);
  await page.click('.sheet .chip:has-text("Meia · 50%")');
  await page.fill('.sheet [aria-label="Valor recebido"]', '350');
  await page.fill('.sheet [aria-label="Notas"]', 'Combinado');
  await G.guardar();
  const L = async (m, c) => celula(mesXL(m), c);
  check(await L(M0, 'Pagamento') === 'Certo' && await L(M0, 'Totalcustos') === '345,00€' && await L(M0, 'Resultadodomês') === '355,00€', M0 + ': 700 recebido, custos 300+30+15 = 345, resultado 355');
  check(await L(M1, 'Pagamento') === 'Errado' && await L(M1, 'Diferença') === '−50,00€' && await L(M1, 'Luz') === '42,30€' && await L(M1, 'Resultadodomês') === '262,70€', M1 + ': 650 de 700 → Errado −50; luz 42,30; resultado 262,70');
  check(await L(M2, '%renda') === '50%' && await L(M2, 'Rendadevida') === '350,00€' && await L(M2, 'Prestaçãocrédito') === '320,00€' && await L(M2, 'Resultadodomês') === '-15,00€', M2 + ': meia renda 350, prestação nova 320, resultado −15');
  check(await L(M2, 'Despesasdomêsanterior') === '42,30€' && await L(M2, 'Totalareceber') === '392,30€' && await L(M2, 'Pagamento') === 'Errado' && await L(M2, 'Diferença') === '−42,30€', M2 + ': total a receber = 350 de renda + 42,30 da luz do mês anterior; 350 recebido → Errado −42,30');
  check(await L(M2, 'Resultadoacumulado') === '602,70€' && await L(mesMais(1), 'Totalcustos') === '-', 'acumulado 602,70 €; meses futuros sem custos fixos');
  const sem = await G.semEsp();
  check((await page.$$('table.xl >> nth=0 >> tbody tr')).length === 6 && await L(mesMais(3), 'Pagamento') !== null && await L(mesMais(4), 'Pagamento') === null, 'meses só até ao fim do contrato: ' + mesXL(M0) + ' a ' + mesXL(mesMais(3)));
  check(sem.includes('Totalrecebido1700,00€') && sem.includes('Totalcustos1097,30€') && sem.includes('Resultadoacumulado602,70€') && sem.includes('Margem35,5%') && sem.includes('Estouaganhar?SIM') && sem.includes('Mesesemprejuízo1'), 'topo: recebido 1700, custos 1097,30, resultado 602,70, margem 35,5%, SIM, 1 mês em prejuízo');
  const bm = await bd("select to_char(mes,'YYYY-MM-DD') m, pct, valor_recebido v, data_recebimento::text d, notas from arr_meses order by mes");
  check(bm.length === 3 && bm[2].pct === 0.5 && bm[2].v === 350 && bm[2].notas === 'Combinado' && bm[0].d === hoje, 'base de dados: 3 meses escritos; data de hoje quando não indicada');
  await G.shot('01-mensal');
  await G.auditar('mensal');
  await page.evaluate(() => { document.querySelector('.xl-wrap').scrollLeft = 900; });
  await G.shot('01b-mensal-direita');
  // voltar ao normal apaga a linha
  await abrirMes(M2);
  await page.click('.sheet .chip:has-text("Normal · 100%")');
  await page.fill('.sheet [aria-label="Valor recebido"]', '');
  await page.fill('.sheet [aria-label="Data do recebimento"]', '');
  await page.fill('.sheet [aria-label="Notas"]', '');
  await G.guardar();
  check((await bd('select count(*)::int n from arr_meses'))[0].n === 2 && ['Ematraso', 'Porvencer'].includes(await L(M2, 'Pagamento')), 'mês limpo volta a 100% e sai da base de dados');
  // + regista o pagamento do mês em falta
  await page.click('.addbtn'); await page.waitForSelector('dialog.sheet[open]');
  check((await page.textContent('.sheet .stitle')).toLowerCase().includes(new Intl.DateTimeFormat('pt-PT', { month: 'long' }).format(new Date(Number(M2.slice(0, 4)), Number(M2.slice(5, 7)) - 1, 1))), '«+» na Mensal abre o mês sem pagamento');
  await page.keyboard.press('Escape'); await G.fechado();

  // ===== Nomes =====
  console.log('Nomes');
  await folha('Config');
  await page.click('button:has-text("Mudar nomes das categorias")'); await page.waitForSelector('dialog.sheet[open]');
  await page.fill('.sheet [aria-label="Categoria 2"]', 'Eletricidade');
  await G.auditar('nomes');
  await G.guardar();
  check((await bd("select categoria from arr_despesas"))[0].categoria === 'Eletricidade' && (await bd('select categorias from arr_config'))[0].categorias[1] === 'Eletricidade', 'mudar o nome da categoria muda também as despesas');
  await folha('Mensal');
  check(await L(M1, 'Eletricidade') === '42,30€', 'Mensal: coluna com o nome novo e o mesmo valor');
  await folha('Despesas');
  await page.click('table.xl tbody .celbtn'); await page.waitForSelector('dialog.sheet[open]');
  await G.apagarNaFolha();
  check((await bd('select count(*)::int n from arr_despesas'))[0].n === 0 && await G.tem('Ainda não registaste'), 'apagar despesa pede confirmação e apaga');

  // ===== Escuro e Mac =====
  console.log('Escuro e Mac');
  await page.emulateMedia({ colorScheme: 'dark' });
  await folha('Mensal');
  await G.shot('04-mensal-escuro');
  await G.auditar('mensal escuro');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  await G.shot('05-mac');
  await page.setViewportSize(dev.viewport);

  // ===== Novo inquilino =====
  console.log('Novo inquilino');
  const antes = (await bd('select count(*)::int n from arr_meses'))[0].n;
  await folha('Config');
  await page.click('button:text-is("Novo inquilino")'); await page.waitForSelector('dialog.sheet[open]');
  await page.fill('.sheet [aria-label="Nome do inquilino"]', 'Rui');
  await page.fill('.sheet [aria-label="Renda mensal"]', '750');
  await page.fill('.sheet [aria-label="Início do contrato"]', mesMais(1));
  await page.press('.sheet [aria-label="Início do contrato"]', 'Tab');
  check(await G.tem('O contrato de Marta passa a terminar a'), 'novo inquilino: avisa que o contrato anterior termina na véspera');
  await G.auditar('novo inquilino');
  await G.guardar();
  const ks = await bd('select inquilina, renda_base, inicio::text i, fim::text f from arr_contratos order by id');
  const vespera = (() => { const d = new Date(Number(mesMais(1).slice(0, 4)), Number(mesMais(1).slice(5, 7)) - 1, 0); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
  check(ks.length === 2 && ks[0].f === vespera && ks[1].inquilina === 'Rui' && ks[1].renda_base === 750 && (await bd('select count(*)::int n from arr_meses'))[0].n === antes, 'contrato da Marta termina na véspera e os registos dela ficam; o do Rui começa vazio');
  await folha('Mensal');
  check(await page.$eval('[aria-label="Inquilino"]', e => e.selectedOptions[0].textContent).then(t => t.startsWith('Rui')) && await L(mesMais(1), 'Rendadevida') === '750,00€' && await L(mesMais(1), 'Inquilina') === 'Rui', 'Mensal mostra o Rui: 750 € a partir de ' + mesXL(mesMais(1)));
  const res = await page.$$eval('table.xl', t => t[t.length - 1].innerText.replace(/\s/g, ''));
  check(res.includes('Marta') && res.includes('Rui(atual)') && res.includes('1350,00€'), 'resumo por inquilino: Marta (1350 € recebidos) e Rui (atual)');
  await page.selectOption('[aria-label="Inquilino"]', { index: 0 });
  check(await L(M0, 'Pagamento') === 'Certo' && await L(M0, 'Inquilina') === 'Marta', 'escolher a Marta mostra os meses dela como estavam');
  await G.auditar('dois inquilinos');
  await G.shot('06-dois-inquilinos');

  // ===== Voltar ao Início =====
  await page.click('.voltar-inicio');
  await page.waitForSelector('h1:has-text("Início")');
  check(await page.$('.tabbar') === null && await page.$('.modulo') !== null, '«‹ Início» volta ao ecrã dos módulos');
  await page.click('.modulo:has-text("T1 Esmoriz")'); await page.waitForSelector('table.xl');

  // ===== Como inquilino =====
  console.log('Como inquilino');
  const t1Antes = JSON.stringify(await bd('select * from arr_meses order by mes'));
  await page.click('.voltar-inicio'); await page.waitForSelector('h1:has-text("Início")');
  await page.click('.modulo:has-text("Como inquilino")');
  await page.waitForSelector('h1:has-text("Como inquilino")');
  await page.waitForSelector('table.xl');
  check(await G.tem('Por preencher na Config: renda, início do contrato, fim do contrato'), 'inquilino: aviso do que falta na Config');
  check(JSON.stringify(await page.$$eval('table.xl thead th', x => x.map(t => t.textContent))) === '["Mês","Estado","Total a pagar","Em dívida"]', 'inquilino: resumo Mês · Estado · Total a pagar · Em dívida');
  await G.auditar('inquilino vazio');
  await folha('Config');
  const cfgI = async (rot, v) => { await page.fill(`[aria-label="${rot}"]`, v); await page.press(`[aria-label="${rot}"]`, 'Tab'); await G.toastTem('Guardado'); await page.waitForTimeout(150); };
  await cfgI('Senhorio', 'Sr. Silva');
  await cfgI('Renda mensal', '600');
  await cfgI('Início do contrato', M0);
  await cfgI('Fim do contrato', mesMais(2).slice(0, 8) + '28');
  const ci = (await bd('select senhorio, renda_base, dia_limite, inicio::text i from inq_config where owner = $1', [USER.id]))[0];
  check(ci.senhorio === 'Sr. Silva' && ci.renda_base === 600 && ci.dia_limite === 1 && ci.i === M0, 'inquilino Config: senhorio, renda 600, dia 1, início guardados');
  check((await G.semEsp()).includes('Cauçãodevida1200,00€'), 'inquilino: caução devida 600 × 2 = 1200 €');
  await G.auditar('inquilino config');
  await G.shot('06-inq-config');
  await folha('Despesas');
  const fatura = async (cat, valor, direto) => {
    await page.click('.addbtn'); await page.waitForSelector('dialog.sheet[open]');
    await page.fill('.sheet [aria-label="Valor"]', valor);
    await page.selectOption('.sheet [aria-label="Categoria"]', cat);
    if (direto) await page.click('.sheet .chip:text-is("Pago direto")');
    await G.guardar();
  };
  await fatura('Luz', '40');
  await page.click('.addbtn'); await page.waitForSelector('dialog.sheet[open]');
  check(await page.$eval('.sheet [aria-label="Mês a que diz respeito"]', e => e.value) === M1 && await G.tem('Entra no Total a pagar de ' + mesXL(M2)), 'fatura: por defeito do mês passado, via senhorio, entra no mês seguinte');
  await G.auditar('inquilino nova fatura');
  await page.keyboard.press('Escape'); await G.fechado();
  await fatura('Internet', '30', true);
  const fi = await bd("select categoria, to_char(mes_ref,'YYYY-MM-DD') r, via_senhorio v from inq_despesas order by id");
  check(fi.length === 2 && fi[0].r === M1 && fi[0].v === true && fi[1].v === false, 'inquilino: luz via senhorio e internet direta, de ' + M1);
  check((await G.semEsp()).includes('TOTAL70,00€'), 'inquilino Despesas: total 70 €');
  await G.shot('07-inq-despesas');
  await folha('Mensal');
  check(!(await G.tem('Por preencher na Config')), 'Config preenchida: aviso desaparece');
  const linhaI = async m => page.evaluate(t => { const tr = [...document.querySelectorAll('table.xl tbody tr.rs-linha')].find(r => r.firstElementChild.textContent.includes(t)); return tr ? [...tr.children].slice(1).map(c => c.textContent.replace(/\s/g, '')) : null; }, mesXL(m));
  check((await linhaI(M0))[0] === 'Ematraso' && (await page.$$('table.xl tbody tr.rs-linha')).length === 5, M0 + ': sem pagamento depois do dia 1 → Em atraso; 5 meses');
  const abrirI = async m => { await page.click(`table.xl tbody tr.rs-linha .celbtn:has-text("${mesXL(m)}")`); await page.waitForSelector('tr.rs-det'); await page.click(`#idet-${m} button:has-text("Registar pagamento")`); await page.waitForSelector('dialog.sheet[open]'); };
  await abrirI(M0);
  await page.fill('.sheet [aria-label="Valor pago"]', '600');
  await G.auditar('inquilino mês');
  await G.guardar(); await G.toastTem('Pago');
  await abrirI(M1);
  await page.fill('.sheet [aria-label="Valor pago"]', '500');
  await G.guardar(); await G.toastTem('Pago a menos');
  await abrirI(M2);
  await page.click('.sheet .chip:has-text("Paguei o total")');
  check(await page.$eval('.sheet [aria-label="Valor pago"]', e => e.value) === '640,00', M2 + ': «Paguei o total» = 600 de renda + 40 da luz do mês anterior');
  await G.guardar(); await G.toastTem('Pago');
  const r0 = await linhaI(M0), r1 = await linhaI(M1), r2 = await linhaI(M2);
  check(r0[0] === 'Pago' && r1[0] === 'Pagoamenos' && r1[2] === '100,00€' && r2[0] === 'Pago' && r2[1] === '640,00€' && r2[2] === '100,00€', 'Mensal: Pago · Pago a menos (100 em dívida) · Pago 640 ' + JSON.stringify([r0, r1, r2]));
  const semI = await G.semEsp();
  check(semI.includes('Devidoatéhoje1840,00€') && semI.includes('Totalpago1740,00€') && semI.includes('Emdívida100,00€') && semI.includes('Mesespagosamenos1'), 'totais: devido 1840, pago 1740, em dívida 100');
  check(semI.includes('Totalderendas3000,00€') && semI.includes('Faturaspagasdiretamente30,00€') && semI.includes('Custototaldacasa3070,00€') && semI.includes('Customédiopormês614,00€'), 'custo da casa: 5 rendas 3000 + faturas 70 = 3070; média 614');
  const ordI = await page.evaluate(() => [...document.querySelectorAll('main > *')].map(e => e.className));
  check(ordI.findIndex(c => /kpis/.test(c)) > ordI.findIndex(c => /xl-wrap/.test(c)), 'inquilino: totais no fim');
  await page.click(`table.xl tbody tr.rs-linha .celbtn:has-text("${mesXL(M2)}")`);
  const larg = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth].concat([...document.querySelectorAll('.xl-wrap')].map(w => w.scrollWidth + '/' + w.clientWidth)));
  check(larg[0] <= larg[1] + 1 && larg.slice(2).every(x => { const [a, b] = x.split('/').map(Number); return a <= b + 1; }), 'inquilino: sem deslizar para o lado (com um mês aberto) ' + JSON.stringify(larg));
  await G.auditar('inquilino mensal');
  await G.shot('08-inq-mensal');
  await page.emulateMedia({ colorScheme: 'dark' }); await G.auditar('inquilino escuro'); await G.shot('09-inq-escuro'); await page.emulateMedia({ colorScheme: 'light' });
  check(JSON.stringify(await bd('select * from arr_meses order by mes')) === t1Antes, 'o T1 fica igual');
  await page.click('.voltar-inicio'); await page.waitForSelector('h1:has-text("Início")');
  check(await page.waitForFunction(() => /Em dívida 100,00/.test(document.querySelectorAll('.modulo')[1].textContent.replace(/ /g, ' ')), null, { timeout: 5000 }).then(() => true, () => false), 'Início: o botão «Como inquilino» mostra o que está em dívida');
  await G.shot('10-inicio-dois');
  await page.click('.modulo:has-text("T1 Esmoriz")'); await page.waitForSelector('table.xl');

  // ===== Débitos diretos · Notas · Compras (v6.1) =====
  console.log('Débitos, notas e compras');
  const inicio = async () => { await page.click('.voltar-inicio'); await page.waitForSelector('h1:has-text("Início")'); };
  const semLado = async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  await inicio();
  check(/Nenhum registado/.test(await page.textContent('.modulo:has-text("Débitos diretos")')), 'Início: Débitos diretos sem nada');
  await page.click('.modulo:has-text("Débitos diretos")'); await page.waitForSelector('h1:has-text("Débitos diretos")');
  check(await page.$('.tabbar') === null && await G.tem('Ainda não registaste débitos'), 'Débitos: ecrã único, vazio com ação');
  const debito = async (nome, valor, conta, per, dia, mes) => {
    await page.click('.addbtn'); await page.waitForSelector('dialog.sheet[open]');
    await page.fill('.sheet [aria-label="Valor"]', valor); await page.fill('.sheet [aria-label="Nome"]', nome);
    await page.fill('.sheet [aria-label="Conta bancária"]', conta); await page.fill('.sheet [aria-label="Dia do débito"]', dia);
    if (per) { await page.click(`.sheet .chip:has-text("${per}")`); if (mes) await page.selectOption('.sheet [aria-label="Mês do débito"]', mes); }
    await G.guardar(); await G.toastTem(nome);
  };
  await page.click('.addbtn'); await page.waitForSelector('dialog.sheet[open]');
  check(await page.$eval('.sheet [aria-label="Mês do débito"]', e => e.closest('.grow').hidden), 'débito mensal: sem campo de mês');
  await G.auditar('novo débito');
  await page.click('.sheet .snav .link:has-text("Cancelar")'); await G.fechado();
  await debito('Spotify', '10,99', 'CGD', null, '5');
  await debito('Claude', '18', 'Revolut', null, '12');
  await debito('Domínio', '120', 'CGD', 'Anual', '3', '3');
  const dd = await bd('select nome, valor, periodicidade, dia, mes, conta from deb_diretos order by id');
  check(dd.length === 3 && dd[0].conta === 'CGD' && dd[2].periodicidade === 'Anual' && dd[2].mes === 3 && dd[1].dia === 12, 'débitos guardados com conta, dia e periodicidade');
  // Calendário corrido (v7.1): é a vista por omissão
  check(await page.$('.deb-vista button[aria-pressed="true"]:has-text("Calendário")') !== null && (await page.$$('.dc-mes')).length === 12, 'débitos: calendário corrido de 12 meses por omissão');
  check(await page.$('.dc-bloco.aberto .dc-mes.atual') !== null && await page.$('.dc-bloco.aberto .dc-item:has-text("Spotify")') !== null, 'calendário: este mês aberto com o Spotify');
  const mar = await page.evaluate(() => { const y = new Date().getMonth() + 1 > 3 ? new Date().getFullYear() + 1 : new Date().getFullYear(); return 'Março ' + y; });
  await page.click(`.dc-mes:has-text("${mar}")`);
  const blocoMar = (await page.textContent(`.dc-bloco:has(.dc-mes:has-text("${mar}"))`)).replace(/[\s\u00a0\u202f]/g, '');
  check(blocoMar.includes('Domínio') && blocoMar.includes('148,99€') && blocoMar.includes('3débitos'), 'calendário: o anual (março) entra só nesse mês, com total 10,99 + 18 + 120');
  // Regras do calendário testadas à parte (o código da app corre aqui no Node)
  const APPJS = fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8');
  const pedaco = re => { const m = APPJS.match(re); if (!m) throw new Error('não encontrei ' + re); return m[0]; };
  const debNoMes = new Function([pedaco(/const PERIODOS = .*\n/), pedaco(/const pad2 = .*\n/), pedaco(/function ultimoDia\(m\) .*\n/),
    pedaco(/function debNoMes\(d, m\) \{[\s\S]*?\n\}\n/), 'return debNoMes;'].join(''))();
  const fev = await (async () => [debNoMes({ periodicidade: 'Mensal', dia: 31 }, '2027-02-01').data, debNoMes({ periodicidade: 'Trimestral', dia: 10, mes: 11 }, '2027-02-01').data,
    debNoMes({ periodicidade: 'Trimestral', dia: 10, mes: 11 }, '2027-03-01'), debNoMes({ periodicidade: 'Anual', dia: 1, mes: null }, '2027-01-01'), debNoMes({ periodicidade: 'Mensal', dia: null }, '2027-01-01').data])();
  check(fev[0] === '2027-02-28' && fev[1] === '2027-02-10' && fev[2] === null && fev[3] === null && fev[4] === null, 'calendário: dia 31 passa para 28 de fevereiro; trimestral de novembro cai em fevereiro e não em março');
  const ordC = await page.evaluate(() => [...document.querySelectorAll('main > *')].map(e => e.className));
  check(ordC.findIndex(c => /kpis/.test(c)) > ordC.findIndex(c => /dcal/.test(c)) && await G.tem('Próximos 12 meses'), 'calendário: totais no fim');
  check(await semLado(), 'calendário: sem deslizar para o lado');
  await page.waitForTimeout(3500); await G.auditar('calendário débitos'); await G.shot('11a-debitos-calendario'); { const vp = page.viewportSize(); await page.setViewportSize({ width: vp.width, height: 1900 }); await G.shot('11c-debitos-calendario-alto'); await page.setViewportSize(vp); }
  await page.emulateMedia({ colorScheme: 'dark' }); await G.auditar('calendário escuro'); await G.shot('11b-debitos-calendario-escuro'); await page.emulateMedia({ colorScheme: 'light' });
  await page.click('.deb-vista button:has-text("Lista")');
  const sd = await G.semEsp();
  check(sd.includes('Pormês38,99€') && sd.includes('Porano467,88€') && sd.includes('SaideCGD20,99€/mês') && sd.includes('SaideRevolut18,00€/mês'), 'totais: 10,99 + 18 + 120/12 = 38,99 €/mês; por conta');
  const ordD = await page.evaluate(() => [...document.querySelectorAll('main > *')].map(e => e.className));
  check(ordD.findIndex(c => /kpis/.test(c)) > ordD.findIndex(c => /group/.test(c)), 'débitos: totais no fim');
  check(await semLado(), 'débitos: sem deslizar para o lado');
  await page.click('.lrow:has-text("Claude")'); await page.waitForSelector('dialog.sheet[open]');
  await page.click('.sheet [aria-label="Ativo"]'); await G.guardar(); await G.toastTem('Claude');
  check((await G.semEsp()).includes('Pormês20,99€') && await page.$('.lrow.pausado:has-text("Claude")') !== null, 'débito pausado sai dos totais');
  await page.waitForTimeout(400); await G.auditar('débitos'); await G.shot('11-debitos');
  await page.emulateMedia({ colorScheme: 'dark' }); await G.auditar('débitos escuro'); await page.emulateMedia({ colorScheme: 'light' });
  await inicio();
  check(/20,99 € por mês/.test((await page.textContent('.modulo:has-text("Débitos diretos")')).replace(/[  ]/g, ' ')), 'Início: botão dos débitos mostra o total mensal');

  await page.click('.modulo:has-text("Notas e ideias")'); await page.waitForSelector('h1:has-text("Notas e ideias")');
  check(await G.tem('Ainda não tens notas'), 'Notas: vazio com ação');
  await page.click('.addbtn'); await page.waitForSelector('dialog.sheet[open]');
  await page.click('.sheet .snav .link.b'); await page.waitForTimeout(300);
  check(await page.$('dialog.sheet[open] .ferr:not([hidden])') !== null, 'nota vazia não se guarda');
  await page.fill('.sheet [aria-label="Título"]', 'App GPP');
  await page.fill('.sheet [aria-label="Texto"]', 'Ideia: alertas dos débitos\nsegunda linha');
  await G.auditar('nota');
  await G.guardar(); await G.toastTem('Nota guardada');
  check(await G.tem('Ideia: alertas dos débitos'), 'nota na lista com a primeira linha');
  await page.click('.lrow:has-text("App GPP")'); await page.waitForSelector('dialog.sheet[open]');
  await page.fill('.sheet [aria-label="Título"]', 'App GPP v2'); await G.guardar(); await G.toastTem('Nota guardada');
  check((await bd('select titulo from notas'))[0].titulo === 'App GPP v2', 'nota editada');
  await G.shot('12-notas'); check(await semLado(), 'notas: sem deslizar para o lado');
  await inicio();

  await page.click('.modulo:has-text("Lista de compras")'); await page.waitForSelector('h1:has-text("Lista de compras")');
  for (const [n, qd] of [['Leite', '2'], ['Pão', ''], ['Café', '1 kg']]) {
    await page.fill('#nova-compra', n); if (qd) await page.fill('form.form-lista [aria-label="Quantidade"]', qd);
    await page.click('form.form-lista button[type=submit]'); await G.toastTem('Na lista · ' + n);
  }
  check((await bd('select count(*)::int n from compras where not comprado'))[0].n === 3 && await G.tem('Por comprar (3)'), 'compras: 3 artigos adicionados');
  await page.click('[aria-label="Marcar como comprado: Pão"]'); await G.toastTem('Comprado');
  check(await G.tem('Comprado (1)') && (await bd("select comprado from compras where nome = 'Pão'"))[0].comprado === true, 'compras: marcar como comprado');
  await G.auditar('compras'); await G.shot('13-compras'); check(await semLado(), 'compras: sem deslizar para o lado');
  await page.click('button:has-text("Limpar comprados")'); await page.waitForSelector('dialog.alert[open]');
  await page.click('dialog.alert button.danger'); await G.toastTem('Lista limpa');
  check((await bd('select count(*)::int n from compras'))[0].n === 2, 'compras: limpar comprados apaga só esses');
  await page.click('.linkrow:has-text("Leite")'); await page.waitForSelector('dialog.sheet[open]');
  await page.click('.sheet button.danger'); await page.waitForSelector('dialog.alert[open]'); await page.click('dialog.alert button.danger'); await G.toastTem('Artigo apagado');
  check((await bd('select nome from compras')).map(r => r.nome).join() === 'Café', 'compras: apagar um artigo');
  await inicio();
  check(/1 artigo por comprar/.test(await page.textContent('.modulo:has-text("Lista de compras")')), 'Início: botão das compras mostra o que falta');
  await G.shot('14-inicio-cinco');

  // ===== Hábitos (v7.4: uma marca por refeição, com o pequeno-almoço) =====
  console.log('Hábitos');
  await page.click('.modulo:has-text("Hábitos")'); await page.waitForSelector('h1:has-text("Hábitos")');
  check(await page.$('.tabbar') === null && await G.tem('A lista de suplementos aparece depois') && await G.tem('Ainda não houve nenhum envio'), 'Hábitos: ecrã único; sem envios do widget explica porquê');
  const anoA = Number(hoje.slice(0, 4)), nAno = (Date.UTC(anoA + 1, 0, 1) - Date.UTC(anoA, 0, 1)) / 864e5;
  check((await page.$$('.hb-ano > rect:not(.hb-hoje)')).length === nAno, 'ano: um quadradinho por dia (' + nAno + ')');
  // o widget envia: hoje completo e ontem só treino
  const ontem = (() => { const x = new Date(); x.setDate(x.getDate() - 1); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); })();
  const LS = ['Creatina', 'Magnésio', 'Ómega 3'];
  await bd('insert into hab_config (owner, widget) values ($1, true)', [USER.id]);
  await bd('select hab_sincronizar($1::jsonb)', [JSON.stringify({ lista: LS, dias: [{ d: hoje, e: Date.now() - 5000, pa: true, al: true, la: true, ja: false, t: true, s: LS, l: LS }, { d: ontem, e: Date.now() - 9000, pa: null, al: true, la: null, ja: false, t: true, s: ['Creatina'], l: LS }] })]);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForSelector('.hb-linha:has-text("Ómega 3")');
  check((await page.$$('.hb-linha[aria-checked="true"]')).length === 4 && (await page.$$('.hb-bm [aria-pressed="true"]')).length === 4 && (await page.$$eval('.hb-refeicao .rtitle', x => x.map(e => e.textContent).join())) === 'Pequeno-almoço,Almoço,Lanche,Jantar' && await page.$('[aria-label="Jantar: mal"][aria-pressed="true"]') !== null, 'envio do widget: hoje aparece com pequeno-almoço, almoço e lanche bem, jantar mal');
  check((await page.$$eval('.hb-ano polygon', x => x[2].getAttribute('fill-opacity'))) === '0.75', 'ano: o verde diz quantas refeições boas');
  check(await G.tem('Com 5 registos de almoço, lanche e jantar') && await G.tem('2 bem, 0 mal') && await G.tem('0 bem, 2 mal'), 'refeições: contagens, e sem veredicto com poucos registos');
  check((await page.$$('.hb-ano polygon')).length === 4 && (await page.$$('.hb-ano line')).length === 1, 'ano: os dois dias partidos em verde e laranja, hoje com a risca azul');
  check(/2$/.test((await page.textContent('.kpi:has-text("Treinos")')).trim()) && await G.tem('Último envio'), 'totais do ano: 2 treinos');
  await page.click('.hb-linha:has-text("Magnésio")');
  await page.waitForFunction(() => document.querySelectorAll('.hb-ano line').length === 0);
  await page.waitForTimeout(300);
  const dh = (await bd('select tomados, todos, origem from hab_dias where dia = $1', [hoje]))[0];
  check(dh.tomados.length === 2 && !dh.todos && dh.origem === 'app', 'tirar um suplemento grava e apaga a risca');
  await page.click('[aria-label="Jantar: bem"]'); await page.click('[aria-label="Lanche: bem"]'); await page.click('[aria-label="Pequeno-almoço: mal"]');   // mudar de mal para bem; tirar; de bem para mal
  for (const n of ['Treinei', 'Magnésio']) await page.click('.hb-linha:has-text("' + n + '")');   // toques seguidos
  await page.waitForTimeout(500);
  const dh2 = (await bd('select pequeno_almoco, almoco, lanche, jantar, treinou, todos from hab_dias where dia = $1', [hoje]))[0];
  check(dh2.pequeno_almoco === false && dh2.almoco === true && dh2.lanche === null && dh2.jantar === true && !dh2.treinou && dh2.todos, 'cinco toques seguidos gravam por ordem; tocar no mesmo volta a por registar');
  await G.auditar('hábitos'); await G.shot('15-habitos'); check(await semLado(), 'hábitos: sem deslizar para o lado');
  // corrigir ontem no calendário
  if (ontem.slice(0, 7) !== hoje.slice(0, 7)) await page.click('[aria-label="Mês anterior"]');
  await page.click('.hb-dia[aria-label^="' + Number(ontem.slice(8)) + ' de "]'); await page.waitForSelector('dialog.sheet[open]');
  check((await page.$$('.sheet .hb-linha[aria-checked="true"]')).length === 2 && (await page.$$('.sheet .hb-bm [aria-pressed="true"]')).length === 2, 'dia: abre com o que o widget marcou');
  await page.click('.sheet [aria-label="Pequeno-almoço: bem"]'); await page.click('.sheet [aria-label="Lanche: bem"]'); await page.click('.sheet [aria-label="Jantar: bem"]'); await page.click('.sheet .hb-linha:has-text("Magnésio")'); await page.click('.sheet .hb-linha:has-text("Ómega 3")');
  await G.auditar('hábitos: dia'); await G.shot('16-habitos-dia');
  await G.guardar(); await G.toastTem('Dia guardado');
  const dOntem = (await bd('select comeu, treinou, todos from hab_dias where dia = $1', [ontem]))[0];
  check(dOntem.comeu && dOntem.treinou && dOntem.todos, 'dia corrigido fica completo');
  const rw = (await bd('select hab_sincronizar($1::jsonb) r', [JSON.stringify({ dias: [] })]))[0].r;
  check(rw.dias.find(x => x[0] === ontem)[1] === 7, 'o widget recebe a correção');
  check(await page.$eval('[aria-label="Mês seguinte"]', b => b.disabled) || ontem.slice(0, 7) !== hoje.slice(0, 7), 'não há meses futuros');
  await page.click('[aria-label="Mês anterior"]'); await page.waitForTimeout(100);
  check((await page.$$('.hb-dia')).length >= 28 && await page.$('.hb-dia.hoje') === null, 'mês anterior no calendário');
  // 12 dias de histórico: o jantar é o ponto fraco
  await bd(`insert into hab_dias (owner, dia, almoco, lanche, jantar, treinou) select $1, d::date, extract(day from d)::int % 5 <> 0, extract(day from d)::int % 2 = 0, extract(day from d)::int % 4 = 0, extract(day from d)::int % 3 = 0
    from generate_series($2::date - 13, $2::date - 2, interval '1 day') d where d >= date '2026-01-01' on conflict do nothing`, [USER.id, hoje]);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => /Ponto fraco: jantar/.test(document.body.textContent));
  check(await G.tem('O melhor é o almoço'), 'refeições: diz qual é a mais fraca e a melhor');
  // o pequeno-almoço é opcional: 1 a 5 de janeiro, sem treino
  for (const [n, pa, al, la, ja] of [[1, null, true, true, true], [2, false, true, true, true], [3, true, true, true, true], [4, null, true, true, false], [5, true, null, null, null]])
    await bd('insert into hab_dias (owner, dia, pequeno_almoco, almoco, lanche, jantar) values ($1, $2, $3, $4, $5, $6) on conflict (owner, dia) do update set pequeno_almoco = excluded.pequeno_almoco, almoco = excluded.almoco, lanche = excluded.lanche, jantar = excluded.jantar, treinou = false', [USER.id, anoA + '-01-0' + n, pa, al, la, ja]);
  while (!(await page.$eval('[aria-label="Mês seguinte"]', b => b.disabled))) await page.click('[aria-label="Mês seguinte"]');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => document.querySelector('.hb-ano rect[x="0"][y="0"][fill-opacity]'));
  check((await page.$$eval('.hb-ano rect[y="0"][fill-opacity]', x => x.slice(0, 5).map(e => e.getAttribute('fill-opacity')).join())) === '1,0.75,1,0.5,0.3', 'pequeno-almoço opcional: três boas sem ele = verde cheio; registado como mau, já não');
  await G.shot('19-habitos-refeicoes');
  await page.emulateMedia({ colorScheme: 'dark' }); await G.auditar('hábitos escuro'); await G.shot('17-habitos-escuro'); await page.emulateMedia({ colorScheme: 'light' });
  await inicio();
  check(/Hoje: 6 de 8/.test(await page.textContent('.modulo:has-text("Hábitos")')), 'Início: botão dos hábitos mostra o dia de hoje');
  await G.shot('18-inicio-seis');
  await page.click('.modulo:has-text("T1 Esmoriz")'); await page.waitForSelector('table.xl');

  // ===== Sair =====
  await folha('Config');
  await page.click('button:has-text("Terminar sessão")');
  await page.waitForSelector('form.login');
  check(true, 'terminar sessão volta ao ecrã de entrada');

  console.log('Gerais');
  check(alvosPeq.length === 0, 'alvos de toque ≥ 44×44 px');
  if (alvosPeq.length) alvosPeq.slice(0, 15).forEach(x => console.log('      ' + x));
  check(a11y.length === 0, 'axe-core: sem violações de acessibilidade');
  if (a11y.length) a11y.slice(0, 15).forEach(x => console.log('      ' + x));
  check(erros.length === 0, 'sem erros de JavaScript');
  if (erros.length) erros.slice(0, 10).forEach(x => console.log('      ' + x));
  const rej = log.filter(l => /ERRO BD|SEM ROTA/.test(l) && !/arr_fixos_owner_tipo_desde_key|duplicate key/.test(l));
  check(rej.length === 0, 'sem pedidos rejeitados (fora o duplicado de propósito)');
  if (rej.length) rej.slice(0, 10).forEach(x => console.log('      ' + x));
  await browser.close(); await pool.end();
  console.log(falhas.length ? '\n' + falhas.length + ' FALHAS' : '\nTUDO OK');
  process.exit(falhas.length ? 1 : 0);
})().catch(async e => { console.error(e); process.exit(2); });
