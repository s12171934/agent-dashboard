const $ = s => document.querySelector(s);
const fmt = n => n == null ? '–' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n));
const usd = n => n == null ? '—' : n >= 100 ? '$' + n.toFixed(0) : '$' + n.toFixed(2);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cut = (t, n) => { t = String(t ?? ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
// The fold layout (ds --fold): an unfolded foldable in two panes. narrow() is the narrow layout (max-width 700px) without it.
const isFold = () => getComputedStyle(document.documentElement).getPropertyValue('--fold').trim() === '1';
const narrow = () => innerWidth <= 700 && !isFold();
// Reuse Intl formatters: constructing one for every card dominated large mobile refreshes.
const timeFmt = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const dateTimeFmt = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
// '' for a missing or unparsable time: a bad value in one row must not throw the whole screen's render
const hhmm = ts => { const d = ts ? new Date(ts) : null; return d && !isNaN(d) ? timeFmt.format(d) : ''; };
const ago = ts => { if (!ts) return ''; const s = (Date.now() - new Date(ts)) / 1000; return s < 60 ? Math.max(0, Math.round(s)) + '초 전' : s < 3600 ? Math.round(s / 60) + '분 전' : s < 86400 ? Math.round(s / 3600) + '시간 전' : Math.round(s / 86400) + '일 전'; };
const toDate = a => new Date(a.includes('T') ? a : a.replace(' ', 'T') + 'Z');
const human = sec => sec < 60 ? Math.round(sec) + '초' : sec < 3600 ? Math.round(sec / 60) + '분' : sec < 86400 ? `${Math.floor(sec / 3600)}시간 ${Math.round(sec % 3600 / 60)}분` : `${Math.floor(sec / 86400)}일 ${Math.round(sec % 86400 / 3600)}시간`;
const OPEN = st => st === 'run' || st === 'bg' || st === 'wait' || st === 'stalled';
const ctxPct = s => s.ctx_window ? s.ctx_now / s.ctx_window * 100 : 0;
const ctxLvl = s => { const p = ctxPct(s); return p >= 90 ? 'ctx-bad' : p >= 70 ? 'ctx-warn' : ''; };
const ctxTitle = s => s.ctx_window ? `${fmt(s.ctx_now)} / ${fmt(s.ctx_window)} (${Math.round(ctxPct(s))}%)` : '';
const ctxBar = s => s.ctx_window ? `<div class="ctxbar"><div class="${ctxLvl(s)}" style="width:${Math.min(100, ctxPct(s))}%"></div></div>` : '';
const durHM = sec => { const m = Math.floor(sec / 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const lifetime = s => { if (!s.started) return ''; const end = OPEN(status(s)) ? Date.now() : new Date(s.last_ts || s.started); return durHM(Math.max(0, (end - toDate(s.started)) / 1000)); };
// Lifetime as a headline metric, HH:MM.
const lifeMetric = s => {
  if (!s.started) return '';
  const big = lifetime(s), small = '', open = OPEN(status(s));
  return `<div class="m life${open ? ' on' : ''}" title="시작 ${esc(dateTimeFmt.format(toDate(s.started)))}${open ? '' : ' · 마지막 기록까지'}"><span>${open ? '가동 중' : '가동(종료)'}</span><b>${big}</b>${small ? `<small> ${small}</small>` : ''}</div>`;
};
const lifeTag = s => s.started ? `<span title="시작 ${esc(dateTimeFmt.format(toDate(s.started)))}">${OPEN(status(s)) ? '가동' : '가동 · 종료'} ${lifetime(s)}</span>` : '';
const dur = (a, b) => { if (!a) return ''; const s = ((b ? new Date(b) : new Date()) - toDate(a)) / 1000; return s < 60 ? Math.round(s) + 's' : s < 3600 ? Math.round(s / 60) + 'm' : (s / 3600).toFixed(1) + 'h'; };
const total = s => s.tokens.input + s.tokens.cache_read + s.tokens.cache_write + s.tokens.output;
const modelKey = m => !m ? 'other' : /opus/.test(m) ? 'opus' : /fable|mythos/.test(m) ? 'fable' : /sonnet/.test(m) ? 'sonnet' : /haiku/.test(m) ? 'haiku' : /gpt|codex|o\d/.test(m) ? 'gpt' : 'other';
const modelName = m => (m || '모델 미상').replace(/^claude-/, '').replace(/^gpt-/, 'gpt-');
const modelChip = m => `<span class="model"><i style="background:var(--m-${modelKey(m)})"></i>${esc(modelName(m))}</span>`;
const STATUS_COLOR = s => ({ completed: 'var(--done)', failed: 'var(--bad)', blocked: 'var(--warn)', cancelled: 'var(--idle)' }[s]
  || (['dispatched', 'running', 'in_progress', 'ready'].includes(s) ? 'var(--run)' : 'var(--idle)'));
// The server decides from turn boundaries (Claude stop_reason/turn_duration, Codex task_started/complete)
// and Orca's agent hooks: run = turn open · bg = turn ended, background tasks (Bash, Monitor, async agents) still run
// · wait = turn ended < 30 min · stalled = turn open, silent 15 min+
// · idle = ended long ago · done = the worker's task settled (wins over everything).
function status(s) {
  if (s.role === 'worker' && ['completed', 'failed', 'cancelled'].includes(IX.tasks[s.task_id]?.status)) return 'done';
  return s.state || 'idle';
}
const famStatus = members => { const st = members.map(m => m.st); return ['run', 'stalled', 'bg', 'wait'].find(x => st.includes(x)) || 'idle'; };
const ST_LABEL = { run: '실행 중', bg: '백그라운드', wait: '입력 대기', stalled: '응답 없음', idle: '유휴', done: '완료', blocked: '선행 대기', planned: '생성 대기', starting: '기동 대기', unborn: '드라이버 미기동' };
function pill(st, s) {
  return `<ds-pill state="${st}" title="${esc(s.state_reason || '')}">${ST_LABEL[st]}${st === 'bg' && s.bg_tasks ? ' ' + s.bg_tasks : ''}${s.manual_idle && st === 'idle' ? '(수동)' : ''}${st === 'run' ? '' : ' · ' + ago(s.last_ts)}</ds-pill>`;
}
// A subagent still running while its parent's own turn has ended is a background agent: the parent shows 백그라운드.
const subBg = (s, a, own) => own !== 'done' && own !== 'run' && a.live && !s.live ? 'bg' : own;
const NOW_ROLE = { tool: '도구', assistant: '응답', user: '입력', system: '시스템' };
const ROLE = { coordinator: '코디네이터', worker: '워커', solo: '단독', sub: '서브에이전트' };

// Metric servers (api.js keeps the list): which are on, their names, and how the agents view shows them.
const srvOn = () => api.servers().filter(x => x.on);
const multiSrv = () => srvOn().length > 1;
const srvName = id => api.server(id)?.name || '';
// The server a row came from, as a badge, once more than one server is on.
const srvBadge = x => multiSrv() && x?.server ? `<span class="badge srv" title="메트릭 서버 ${esc(api.server(x.server)?.url || '')}">${esc(srvName(x.server))}</span>` : '';
let srvView = 'merged';  // merged | split: the agents view as one list, or one section per server
try { srvView = localStorage.getItem('adash.srvview') === 'split' ? 'split' : 'merged'; } catch {}
let agView = 'tree';  // tree | wt | map | tl: coordinator trees, one section per worktree (「워크트리별」), 「관계 지도」, 「타임라인」
try { agView = ['wt', 'map', 'tl'].find(v => v === localStorage.getItem('adash.agview')) || 'tree'; } catch {}
let state = null, view = 'agents', detail = null, runFull = null, hlTurn = null, openState = {};
let onlyLive = false;
try { onlyLive = localStorage.getItem('adash.live') === '1'; } catch {}
$('#only-live').checked = onlyLive;
$('#only-live').onchange = e => { onlyLive = e.target.checked; try { localStorage.setItem('adash.live', onlyLive ? '1' : '0'); } catch {} gKey = ''; render(); };
// Theme and material: the 테마 button (<ds-theme-toggle>) and the 「색 편집」 panel (<ds-theme-editor>) are design
// system components; SVG charts read the CSS variables, so switching needs no re-render.
$('#theme-edit').onclick = () => { $('#theme-panel').hidden = !$('#theme-panel').hidden; };
// 「앱 아이콘」 panel: the PWA icon, 5 concepts × 4 colours, or a character's SD face (face-<who>, every person on the
// page, CH_ART less the ones taken down; icon-boot.js lists the concepts and swaps the links). This device only, like
// the theme.
function iconPanel() {
  const el = $('#icon-panel'), cur = appIcon(), ios = /iP(hone|ad|od)/.test(navigator.userAgent), app = window.adashApp;
  // the iPhone app switches only to icons built into it: there, only the faces it has (adashFaces)
  const faces = Object.keys(CH_ART).filter(w => !chHidden.has(w) && (app !== 'ios' || window.adashFaces?.includes(w)))
    .map(w => ({ id: `face-${w}`, name: CH_INFO[w]?.[0] || w }));
  const label = id => (x => x ? `${x.concept} · ${x.colour}` : `캐릭터 · ${faces.find(f => f.id === id)?.name || id.slice(5)}`)(APP_ICONS.find(x => x.id === id));
  const btn = id => `<button class="ip-icon${id === cur ? ' on' : ''}" data-id="${id}" title="${esc(label(id))}" aria-label="${esc(label(id))}" aria-pressed="${id === cur}"><img src="${appIconSrc(id)}" alt="" loading="lazy"></button>`;
  el.innerHTML = `<div class="pop-h"><b>앱 아이콘</b><span class="st">이 기기에만 저장</span><button class="act" data-ip="close">닫기</button></div>
    <div class="ip-grid">${APP_ICONS.map(x => btn(x.id)).join('')}</div>
    ${faces.length ? `<div class="ip-sub">캐릭터 얼굴</div>
    <div class="ip-grid ip-faces">${faces.map(f => btn(f.id)).join('')}</div>` : ''}
    <div class="ip-name">${esc(label(cur))}</div>
    <p class="ip-help">${app === 'macos' ? '맥 앱의 Dock 아이콘이 바로 바뀝니다. 앱을 닫아 둔 동안 Finder·Dock 에는 기본 아이콘이 보입니다.'
      : app === 'ios' ? '홈 화면 아이콘이 바로 바뀝니다(바뀌었다는 안내가 한 번 뜹니다). 캐릭터 얼굴은 앱에 들어 있는 사람만 고를 수 있습니다.'
      : ios ? '홈 화면 아이콘은 추가할 때 정해집니다. 바꾸려면 홈 화면에서 지우고 Safari 공유 → 홈 화면에 추가로 다시 넣으세요.'
      : '탭 아이콘은 바로 바뀝니다. 설치한 앱 아이콘은 브라우저가 다음에 앱을 확인할 때 바뀌며, 바꿀지 물어볼 수 있습니다.'}</p>`;
  el.querySelectorAll('.ip-icon').forEach(b => b.onclick = () => { setAppIcon(b.dataset.id); el.hidden = true; });
  el.querySelectorAll('.ip-faces img').forEach(i => i.onerror = () => { i.parentElement.hidden = true; });  // no icon made yet
  el.querySelector('[data-ip=close]').onclick = () => { el.hidden = true; };
  el.hidden = false;
}
// A popover closes once its action is done (a pick, a switch, an add) or on a click outside (ds-dock.js); it stays open
// for what is shown in it (a test result, an error) and for steps of a form.
$('#icon-btn').onclick = () => { if ($('#icon-panel').hidden) iconPanel(); else $('#icon-panel').hidden = true; };
// 「에디터」 panel: the desktop editor every 「… 로 열기」 opens on the server's Mac (sent as body.editor; the server's
// EDITORS, VS Code when absent). This device only, like the app icon. The web panel stays VS Code (serve-web).
const EDITORS = { vscode: 'VS Code', zed: 'Zed' };
let editor = 'vscode';
try { if (localStorage.getItem('adash.editor') in EDITORS) editor = localStorage.getItem('adash.editor'); } catch {}
const editorName = () => EDITORS[editor];
function editorPanel() {
  const el = $('#editor-panel');
  el.innerHTML = `<div class="pop-h"><b>에디터</b><span class="st">이 기기에만 저장</span><button class="act" data-ep="close">닫기</button></div>
    <span class="seg">${Object.entries(EDITORS).map(([k, n]) => `<button data-ed="${k}" class="${k === editor ? 'on' : ''}" aria-pressed="${k === editor}">${n}</button>`).join('')}</span>
    <p class="ip-help">QA·워크트리 탭의 「… 로 열기」가 이 맥에서 여는 데스크톱 에디터입니다. 펼쳐 보는 웹 편집기는 그대로 VS Code 입니다.</p>`;
  el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => {
    editor = b.dataset.ed; try { localStorage.setItem('adash.editor', editor); } catch {}
    el.hidden = true; toast(`${editorName()} 로 엽니다`);
    trBodyHtml = ''; wtBodyHtml = '';  // the lists redraw with the new name; open web panels get it here
    document.querySelectorAll('[data-wt-open]').forEach(x => { x.textContent = `데스크톱 ${editorName()} 로 열기`; });
    document.querySelectorAll('[data-tr-open]').forEach(x => { x.textContent = `${editorName()} 로 열기`; });
  });
  el.querySelector('[data-ep=close]').onclick = () => { el.hidden = true; };
  el.hidden = false;
}
$('#editor-btn').onclick = () => { if ($('#editor-panel').hidden) editorPanel(); else $('#editor-panel').hidden = true; };
// 「Orca 에 열린 것만」: only agents whose connected Orca terminal the server found (session.orca_focus), the same set
// that gets the 「Orca 에서 열기」 button. Combines with 「실행 중만」 (both must hold).
let onlyOrca = false;
try { onlyOrca = localStorage.getItem('adash.orca') === '1'; } catch {}
$('#only-orca').checked = onlyOrca;
$('#only-orca').onchange = e => { onlyOrca = e.target.checked; try { localStorage.setItem('adash.orca', onlyOrca ? '1' : '0'); } catch {} gKey = ''; render(); };
// 「Brzo 에 열린 것만」: the same for agents Brzo runs (the server marks their session rows with session.brzo; a server
// without Brzo marks none, so nothing passes). With 「Orca 에 열린 것만」 too, a session open in either one passes.
let onlyBrzo = false;
try { onlyBrzo = localStorage.getItem('adash.brzo') === '1'; } catch {}
$('#only-brzo').checked = onlyBrzo;
$('#only-brzo').onchange = e => { onlyBrzo = e.target.checked; try { localStorage.setItem('adash.brzo', onlyBrzo ? '1' : '0'); } catch {} gKey = ''; render(); };
// 「캐릭터 모드」: the agents tab and 홈 drawn as an office of characters (renderOffice) instead of cards and the widget
// board. This device only.
let charMode = false;
try { charMode = localStorage.getItem('adash.charmode') === '1'; } catch {}
$('#char-mode').checked = charMode;
$('#char-mode').onchange = e => { charMode = e.target.checked; try { localStorage.setItem('adash.charmode', charMode ? '1' : '0'); } catch {} render(); };
// 「캐릭터 설정」 panel (the bar's 설정 menu, as is the 캐릭터 모드 toggle): how the characters are framed
// (charFrame), and the way to the 「캐릭터」 tab. This device only.
function charPanel() {
  const el = $('#char-panel');
  const seg = (k, cur, opts) => `<span class="seg" data-cp="${k}">${opts.map(([v, l]) => `<button data-k="${v}"${v === cur ? ' class="on"' : ''} aria-pressed="${v === cur}">${l}</button>`).join('')}</span>`;
  el.innerHTML = `<div class="pop-h"><b>캐릭터 설정</b><span class="st">이 기기에만 저장</span><button class="act" data-cp="close">닫기</button></div>
    <div class="cp-row"><span>보기</span>${seg('frame', charFrame, [['bust', '상반신'], ['full', '전신']])}</div>
    <a class="act cp-link" href="#chars">캐릭터 그림 관리 →</a>`;
  el.querySelectorAll('[data-cp=frame] button').forEach(b => b.onclick = () => {
    charFrame = b.dataset.k; try { localStorage.setItem('adash.charframe', charFrame); } catch {}
    el.hidden = true; render();
  });
  el.querySelector('[data-cp=close]').onclick = () => { el.hidden = true; };
  el.querySelector('.cp-link').onclick = () => { el.hidden = true; };
  el.hidden = false;
}
$('#char-btn').onclick = () => { if ($('#char-panel').hidden) charPanel(); else $('#char-panel').hidden = true; };

// ---------- model of the world ----------
function index() {
  const o = state.orca, tasks = {}, runOf = {}, runsByCoord = {};
  for (const r of o.runs) {
    (runsByCoord[r.coordinator_handle] ||= []).push(r);
    for (const t of o.tasks[r.id] || []) { tasks[t.id] = t; runOf[t.id] = r; }
  }
  const byId = Object.fromEntries(state.sessions.map(s => [s.id, s]));
  const subsOf = {};
  state.sessions.filter(s => s.parent).forEach(s => (subsOf[s.parent] ||= []).push(s));
  // Boxes a driver added after start (fix_source): task id -> plan row, so the worker's card can say why it was made.
  // Matched like extPlanRow: task_id, else the newest task of that title in the ticket's own run.
  const addedBy = {};
  for (const p of state.ext_plans || []) for (const k of p.tickets || []) for (const x of k.sessions || []) {
    if (!x.fix_source) continue;
    const t = (x.task_id && tasks[x.task_id]) || (k.run_id ? (o.tasks[k.run_id] || []).filter(c => !c.plan_row && c.task_title === x.key)
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0] : null);
    if (t) addedBy[t.id] = x;
  }
  return { tasks, runOf, runsByCoord, byId, subsOf, addedBy };
}
let IX = null;
// Values derived from the whole snapshot (test items, which session started which E2E run) that every card asks for:
// computed once per refresh instead of once per card, which was quadratic in the session count. Keyed by IX, which
// refresh() rebuilds with every new snapshot.
let snapMemo = null;
const memo = () => (snapMemo?.ix === IX ? snapMemo : (snapMemo = { ix: IX, sessOf: new WeakMap() }));
const nameOf = s => (s.role === 'worker' && IX.tasks[s.task_id]?.display_name) || s.title;
// additive totals including subagents
const bothUse = x => ({ ...(x.skill_use || {}), ...Object.fromEntries(Object.entries(x.mcp_use || {}).map(([k, c]) => ['mcp:' + k, c])) });
const useOf = (x, key) => key === 'both_use' ? bothUse(x) : key in TOK_USE ? tokUse(x, key) : x[key];
const mergeUse = maps => maps.reduce((o, m) => { for (const [k, c] of Object.entries(m || {})) o[k] = (o[k] || 0) + c; return o; }, {});
// use_tok (server): skill / "mcp:<server>" -> [injected tokens, carried tokens, carried cost $]; one map per column.
const TOK_USE = { inj_use: 0, carry_use: 1, cost_use: 2 };
const tokUse = (x, key) => Object.fromEntries(Object.entries(x.use_tok || {}).map(([k, v]) => [k, v[TOK_USE[key]]]));
const sumUse = m => Object.values(m || {}).reduce((p, q) => p + q, 0);
// Stable colour per skill / MCP server name, so the same skill has the same colour in every row.
// Colours are handed out by overall usage rank from a palette of clearly different hues; names past it fall back to a hash.
const USE_PALETTE = ['#3b82f6', '#f97316', '#10b981', '#a855f7', '#ef4444', '#eab308', '#06b6d4', '#ec4899', '#84cc16', '#6366f1', '#14b8a6', '#f43f5e'];
let useRank = {};
const useColor = n => { if (useRank[n] !== undefined && useRank[n] < USE_PALETTE.length) return USE_PALETTE[useRank[n]]; let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `hsl(${h % 360} 45% 55%)`; };
function agg(s) {
  const cache = memo().aggs ||= new WeakMap();
  if (cache.has(s)) return cache.get(s);
  const subs = IX.subsOf[s.id] || [];
  const all = [s, ...subs];
  const sum = f => all.reduce((a, x) => a + (f(x) || 0), 0);
  const a = {
    cost: all.some(x => x.cost != null) ? sum(x => x.cost) : null,
    costKnown: all.every(x => x.cost != null),
    parts: ['input', 'cache_write', 'cache_read', 'output'].reduce((p, k) => (p[k] = sum(x => x.cost_parts?.[k]), p), {}),
    tok: ['input', 'cache_write', 'cache_read', 'output'].reduce((p, k) => (p[k] = sum(x => x.tokens[k]), p), {}),
    turns: sum(x => x.turns), tools: sum(x => x.tool_calls), skills: sum(x => x.skills),
    uses: Object.fromEntries(['skill_use', 'mcp_use', 'both_use', ...Object.keys(TOK_USE)].map(k => [k, mergeUse(all.map(x => useOf(x, k)))])), mcp: sum(x => Object.values(x.mcp_use || {}).reduce((p, q) => p + q, 0)),
    get both() { return this.skills + this.mcp; }, output: sum(x => x.tokens.output),
    slots: mergeSlots(all.map(x => x.slots)),
    ctx: s.ctx_now, live: all.some(x => x.live), subs,
  };
  cache.set(s, a);
  return a;
}
// Server buckets: 5-minute slot (epoch / 300 s) -> [input, cache_write, cache_read, output, cost].
function mergeSlots(hs) {
  const o = {};
  for (const h of hs) for (const [k, v] of Object.entries(h || {})) { const t = o[k] ||= [0, 0, 0, 0, 0]; v.forEach((x, i) => t[i] += x); }
  return o;
}
const isSubCoord = s => s.role === 'worker' && s.coordinates && s.own_handle;
const byStart = (a, b) => (a.started || '').localeCompare(b.started || '');
function buildFam(coord, handle, top, used, depth) {
  const kids = handle ? top.filter(w => w.role === 'worker' && w.coord_handle === handle && !used.has(w.path)).sort(byStart) : [];
  kids.forEach(k => used.add(k.path));
  const f = { handle, key: handle || coord?.path, coord, depth, workers: kids, subs: [] };
  if (depth < 5) {
    f.workers = kids.filter(k => !isSubCoord(k));
    f.subs = kids.filter(isSubCoord).map(k => buildFam(k, k.own_handle, top, used, depth + 1));
  }
  f.members = [coord, ...f.workers].filter(Boolean).concat(...f.subs.map(x => x.members));
  famTotals(f);
  f.runs = (handle && IX.runsByCoord[handle]) || [];
  return f;
}
function famTotals(f) {
  const aggs = f.members.map(agg);
  f.live = aggs.some(a => a.live);
  f.st = famStatus(f.members.map(m => ({ st: status(m) })));
  f.started = f.members.map(m => m.started || '').sort()[0] || '';
  f.cost = aggs.reduce((a, x) => a + (x.cost || 0), 0);
  f.costKnown = aggs.every(x => x.costKnown);
  f.turns = aggs.reduce((a, x) => a + x.turns, 0);
  f.tok = aggs.reduce((a, x) => a + Object.values(x.tok).reduce((p, q) => p + q, 0), 0);
}
// The tree depends only on the snapshot (not on folds or filters), and driver blocks look up their owner in it, so it is
// built once per refresh.
const families = () => memo().fams ||= buildFamilies();
function buildFamilies() {
  const top = state.sessions.filter(s => !s.parent);
  const fams = [], used = new Set();
  // Top-level coordinators first; sub-coordinators are pulled in by their parent's subtree.
  for (const c of top.filter(s => s.role === 'coordinator').sort(byStart).reverse()) {
    if (used.has(c.path) || (c.own_handle && fams.some(f => f.handle === c.own_handle))) continue;
    used.add(c.path);
    fams.push(buildFam(c, c.own_handle, top, used, 0));
  }
  // Workers whose top coordinator session is outside the window: group under their parent handle.
  for (const w of top.filter(w => w.role === 'worker' && !used.has(w.path)).sort(byStart)) {
    if (used.has(w.path)) continue;
    fams.push(buildFam(null, w.coord_handle, top, used, 0));
  }
  const solos = top.filter(s => !used.has(s.path)).sort(byStart).reverse();
  // A run driven by a script in an Orca terminal (no agent session behind the handle) belongs under the
  // session that opened that terminal: the script is that coordinator's delegate.
  const chainTo = (list, s, path = []) => { for (const x of list) { if (x.coord === s) return [...path, x]; const r = chainTo(x.subs, s, [...path, x]); if (r) return r; } };
  const reDepth = (f, d) => { f.depth = d; f.subs.forEach(x => reDepth(x, d + 1)); };
  for (const f of [...fams]) {
    if (f.coord || !f.handle) continue;
    const by = termOwner(f.handle).by;
    if (!by || by.parent || !top.includes(by)) continue;  // opener hidden or out of the window: stay top-level
    let chain = chainTo(fams, by);
    if (!chain) {  // the opener is not a coordinator yet: give it a family of its own
      const i = solos.indexOf(by);
      if (i < 0) continue;
      solos.splice(i, 1); used.add(by.path);
      const host = buildFam(by, by.own_handle, top, used, 0);
      fams.push(host); chain = [host];
    }
    if (chain.some(x => x === f)) continue;
    fams.splice(fams.indexOf(f), 1);
    // A script is not a coordinator: its workers become the opener's own workers.
    const host = chain[chain.length - 1];
    f.workers.forEach(w => { w.viaScript = termOwner(f.handle).title || 'script'; w.viaHandle = f.handle; });
    host.workers.push(...f.workers);
    (host.drivers ||= []).push({ handle: f.handle, title: termOwner(f.handle).title || 'script', workers: f.workers, runs: f.runs });
    f.subs.forEach(x => { reDepth(x, host.depth + 1); host.subs.push(x); });
    host.runs = [...host.runs, ...f.runs];
    host.extra = [...(host.extra || []), f.handle];
    for (const x of chain) { x.members = x.members.concat(f.members); famTotals(x); }
  }
  // Order by start time only: it never changes, so cards do not jump on live updates.
  fams.sort((a, b) => b.started.localeCompare(a.started));
  return { fams, solos };
}

// ---------- 실기기 (#devices) ----------
// The real test devices each Mac has (the mobile-record skill's locks and processes, read by /api/devices): which
// session — and which Orca terminal, worktree, branch — operates each, and the device's screen live. A card's screen
// is an <img> on the server's multipart feed (one upstream per device, shared by every viewer); it is kept across the
// 3-second refreshes (only the text beside it is redrawn), dropped when the tab is left or the page hidden, and
// retried a few seconds after it breaks (a runner restarting, the cable pulled).
const DV_ROLE = { runner: 'DeviceKit 러너', record: '녹화 중', hold: '점유', process: '기기 프로세스', boot: '띄운 세션', view: '화면 보기' };
// Real devices first, then the booted iOS simulators and Android emulators — both on one screen, each under its own head.
const DV_KINDS = [['real', '실기기', '연결된 실기기가 없습니다. iOS 는 <code>xcrun devicectl list devices</code>, Android 는 <code>adb devices</code> 에 보이는 실기기가 여기에 나옵니다.'],
  ['virtual', '에뮬레이터 · 시뮬레이터', '부팅된 iOS 시뮬레이터(<code>xcrun simctl list devices booted</code>)나 실행 중인 Android 에뮬레이터(<code>adb devices</code> 의 <code>emulator-*</code>)가 없습니다.']];
const DV_TRANSPORT = { wired: '유선', network: '네트워크', localNetwork: '네트워크', emulator: '에뮬레이터', simulator: '시뮬레이터' };
let dvTimer = null, dvData = null, dvMounted = false;
let dvLive = (() => { try { return localStorage.getItem('adash.devices.live') !== '0'; } catch { return true; } })();
const dvKey = d => d.server + '\n' + d.id;
function dvStop() {
  clearInterval(dvTimer); dvTimer = null; dvMounted = false;
  document.querySelectorAll('.dv-img').forEach(img => { img.removeAttribute('src'); });  // closes the stream
}
const dvBranch = b => String(b || '').replace(/^refs\/heads\//, '');
const dvBase = p => String(p || '').split('/').filter(Boolean).pop() || '';
function dvWho(u) {
  const s = u.session, t = u.terminal;
  const known = s?.path && state?.all?.find(x => x.path === s.path);
  const name = s?.title ? esc(s.title) : s?.id ? `세션 ${esc(s.id.slice(0, 8))}` : u.label ? esc(u.label) : '세션 미상';
  const head = known ? `<a href="#s=${encodeURIComponent(s.path)}">${name}</a>` : `<b>${name}</b>`;
  const st = s?.state ? pill(s.state, s) : '';
  const roles = u.roles.map(r => `<span class="badge dv-role dv-${r}">${DV_ROLE[r] || esc(r)}</span>`).join('');
  const orca = t ? `<div class="dv-orca"><ds-icon name="terminal"></ds-icon> <span title="${esc(t.handle)}">${esc(t.title || 'Orca 터미널')}</span>${t.connected == null && !t.title ? ' <i>(목록에 없음 — 닫힌 터미널)</i>' : ''}${t.worktree ? ` · ▣ ${esc(dvBase(t.worktree))}` : ''}${t.branch ? ` · ${esc(dvBranch(t.branch))}` : ''}${t.connected === false ? ' · <i>연결 끊김</i>' : ''}${t.connected ? ' ' + focusBtn(t.handle) : ''}</div>`
    : s?.place ? `<div class="dv-orca">▣ ${esc(placeLabel(s.place))} <i>· Orca 터미널 아님</i></div>` : '';
  const procs = u.procs.length ? `<details class="dv-procs"><summary>프로세스 ${u.procs.length}개</summary>${u.procs.map(p => `<code>${p.pid} ${esc(p.command)}</code>`).join('')}</details>` : '';
  return `<div class="dv-user"><div class="dv-uh">${head}${u.label && s?.title ? ` <span class="badge">${esc(u.label)}</span>` : ''} ${st}</div><div class="dv-roles">${roles}</div>${orca}${procs}</div>`;
}
// Whether a simulator / emulator has a window on its Mac's screen (window: null for real devices, or not known).
const dvWin = d => d.window == null ? '' : d.window
  ? `<span class="badge" title="${d.platform === 'ios' ? 'Simulator 앱 창으로 보입니다' : '에뮬레이터 창이 화면에 떠 있습니다'}">창 있음</span>`
  : `<span class="badge" title="${d.platform === 'ios' ? 'simctl 로만 부팅돼 Simulator 앱 없이 백그라운드(CoreSimulator)에서 돕니다' : '-no-window 로 띄워 창 없이 돕니다'}">백그라운드</span>`;
// 「시뮬 화면 열기」·「에뮬 화면 열기」: opens the device in an app window on its server's Mac — an iOS simulator in
// Simulator.app or, from Xcode 27, DeviceHub; an Android emulator in scrcpy (one started with -no-window cannot grow a
// window later, so scrcpy mirrors and drives it). app null: that Mac has none of them (the button says what to install).
const DV_APP_MISSING = { ios: 'Xcode 의 Simulator 앱이나 DeviceHub 가 없습니다', android: 'scrcpy 가 없습니다 — brew install scrcpy' };
const dvShow = d => {
  if (d.kind !== 'virtual') return '';
  const label = `${d.platform === 'ios' ? '시뮬' : '에뮬'} 화면 열기`;
  return `<div class="dv-acts">${d.app
    ? `<button type="button" class="act accent" data-dv-show="${esc(d.id)}" data-srv="${esc(d.server || '')}" title="이 맥에서 ${esc(d.app)} 창으로 띄웁니다">${label}</button><span class="st"> ${esc(d.app)}</span>`
    : `<button type="button" class="act" disabled title="${esc(DV_APP_MISSING[d.platform] || '')}">${label}</button><span class="st"> ${esc(DV_APP_MISSING[d.platform] || '')}</span>`}</div>`;
};
function dvInfo(d) {
  const plat = d.platform === 'ios' ? 'iOS' : 'Android';
  const busy = !d.free;
  return `<div class="dv-h"><b>${esc(d.name)}</b>${d.model && d.model !== d.name ? `<span class="st">${esc(d.model)}</span>` : ''}
      <span class="badge">${plat}${d.os ? ' ' + esc(d.os) : ''}</span><span class="badge">${esc(DV_TRANSPORT[d.transport] || d.transport || '')}</span>${srvBadge(d)}
      <ds-pill state="${busy ? 'run' : 'idle'}">${busy ? '사용 중' : '비어 있음'}</ds-pill>${d.recording ? '<span class="badge dv-rec">● 녹화 중</span>' : ''}${dvWin(d)}</div>
    <div class="dv-id" title="기기 ID">${d.ids.map(esc).join(' · ')}</div>${dvShow(d)}
    ${d.users.length ? d.users.map(dvWho).join('') : '<div class="empty dv-none">이 기기를 쓰는 세션이 없습니다.</div>'}`;
}
function dvScreen(card, d) {
  const box = card.querySelector('.dv-screen');
  const want = dvLive && d.stream?.ok ? api.deviceStream(d.server, d.id) : '';
  if (box.dataset.src === want) return;
  box.dataset.src = want;
  if (!want) {
    box.innerHTML = `<div class="dv-off">${!dvLive ? '화면 라이브 꺼짐' : esc(d.stream?.reason || '화면을 받을 수 없습니다')}</div>`;
    return;
  }
  box.innerHTML = `<img class="dv-img" alt="${esc(d.name)} 화면" src="${esc(want)}"><div class="dv-off dv-wait">화면 받는 중…</div>`;
  const img = box.querySelector('img'), wait = box.querySelector('.dv-wait');
  img.onload = () => { wait.hidden = true; };
  img.onerror = () => {
    wait.hidden = false; wait.textContent = '화면이 끊겼습니다 — 다시 연결하는 중…';
    setTimeout(() => { if (img.isConnected && box.dataset.src === want && dvMounted) img.src = want + '&r=' + Date.now(); }, 4000);
  };
  img.onclick = () => card.classList.toggle('dv-big');
}
function dvDraw() {
  const body = $('#dv-body');
  if (!body || !dvData) return;
  const ds = dvData.devices;
  const real = ds.filter(d => (d.kind || 'real') === 'real').length;
  $('#dv-sum').textContent = `실기기 ${real}대 · 에뮬레이터 ${ds.length - real}대 · 사용 중 ${ds.filter(d => !d.free).length}대${dvData.queue.length ? ` · 대기 ${dvData.queue.length}` : ''}${dvData.old ? ' · 이 기능이 없는 서버 있음' : ''}`;
  if (!body.querySelector('.dv-sec')) body.innerHTML = DV_KINDS.map(([k, title]) =>
    `<section class="dv-sec" data-kind="${k}"><div class="dv-sec-h"><h3>${title}</h3><span class="st"></span></div><div class="dv-grid"></div></section>`).join('');
  const keep = new Set(ds.map(dvKey));
  body.querySelectorAll('.dv-card').forEach(c => { if (!keep.has(c.dataset.k)) c.remove(); });
  for (const [kind, , none] of DV_KINDS) {
    const sec = body.querySelector(`.dv-sec[data-kind="${kind}"]`), grid = sec.querySelector('.dv-grid');
    // a server from before kinds sends none: everything it has is a real device
    const list = ds.filter(d => (d.kind || 'real') === kind).sort((a, b) => a.free - b.free || a.name.localeCompare(b.name, 'ko'));
    sec.querySelector('.dv-sec-h .st').textContent = list.length ? `${list.length}대 · 사용 중 ${list.filter(d => !d.free).length}대` : '';
    grid.querySelector(':scope > .empty')?.remove();
    if (!list.length) { grid.innerHTML = `<div class="empty">${none}</div>`; continue; }
    for (const d of list) {
      let card = [...body.querySelectorAll('.dv-card')].find(c => c.dataset.k === dvKey(d));
      if (!card) {
        card = document.createElement('section');
        card.className = 'dv-card';
        card.dataset.k = dvKey(d);
        card.innerHTML = '<div class="dv-screen"></div><div class="dv-info"></div>';
      }
      grid.appendChild(card);  // keeps the sorted order; moving an <img> does not restart its stream
      card.classList.toggle('dv-busy', !d.free);
      const info = card.querySelector('.dv-info'), html = dvInfo(d);
      if (info.dataset.html !== html) { info.dataset.html = html; info.innerHTML = html; }
      dvScreen(card, d);
    }
  }
  const q = dvData.queue;
  $('#dv-queue').innerHTML = (q.length ? `<h3>기기를 기다리는 세션</h3>` + q.map((w, i) => `<div class="dv-user dv-wait-row"><span class="badge">${i + 1}</span> ${dvWho({ ...w, roles: [], procs: [], label: w.label })}<span class="st">${w.platform === 'any' ? '아무 기기' : w.platform === 'ios' ? 'iOS' : 'Android'}${w.since ? ' · ' + ago(w.since * 1000) + '부터' : ''}</span></div>`).join('') : '')
    + (dvData.errors || []).map(e => `<div class="rv-err">${esc(srvName(e.server))}: ${esc(e.error)}</div>`).join('');
}
async function dvPoll() {
  try { dvData = await api.devices(); } catch { return; }
  if (route().v !== 'devices' || !dvMounted) return;
  dvDraw();
}
async function renderDevices() {
  if (dvMounted) return;
  $('#view').innerHTML = `<div class="sec-h"><h2>실기기 · 에뮬레이터</h2><span>실측 기기와 에뮬레이터·시뮬레이터를 어느 세션·Orca 터미널이 쓰고 있는지, 화면이 지금 어떤지 봅니다.</span></div>
    <div class="controls"><label class="st"><input type="checkbox" id="dv-live"${dvLive ? ' checked' : ''}> 화면 라이브</label><span class="st" id="dv-sum"></span></div>
    <div id="dv-body"><div class="empty">불러오는 중…</div></div><div id="dv-queue" class="dv-queue"></div>`;
  dvMounted = true;
  $('#dv-body').addEventListener('click', e => {
    const b = e.target.closest('[data-dv-show]');
    if (!b) return;
    b.disabled = true;
    api.showDevice(b.dataset.srv, b.dataset.dvShow).then(r => toast(r.status === 200 ? r.body?.note || `${r.body?.app || '앱'} 에서 열었습니다` : r.body?.error || `열기 실패 (${r.status})`))
      .finally(() => { b.disabled = false; });
  });
  $('#dv-live').onchange = e => { dvLive = e.target.checked; try { localStorage.setItem('adash.devices.live', dvLive ? '1' : '0'); } catch {} dvDraw(); };
  if (dvData) dvDraw();
  await dvPoll();
  clearInterval(dvTimer);
  dvTimer = setInterval(() => { if (!document.hidden) dvPoll(); }, 3000);
}
// A hidden page lets go of the device streams; coming back picks them up again.
document.addEventListener('visibilitychange', () => {
  if (route().v !== 'devices' || !dvMounted) return;
  if (document.hidden) document.querySelectorAll('.dv-screen').forEach(b => { b.querySelector('img')?.removeAttribute('src'); b.dataset.src = ''; });
  else dvPoll();
});

// ---------- routing ----------
function route() {
  const h = decodeURIComponent(location.hash.slice(1) || 'home');
  if (h === 'projects') return { v: 'projects' };
  if (h === 'designs') return { v: 'designs' };
  if (h.startsWith('dz=')) { const p = h.slice(3).split('|'), sec = p.length > 2 ? p.pop() : ''; return { v: 'designs', server: p[0], key: p.slice(1).join('|'), sec }; }
  if (h.startsWith('s=')) return { v: 'session', id: h.slice(2) };
  if (h.startsWith('r=')) return { v: 'run', id: h.slice(2) };
  if (h.startsWith('dr=')) return { v: 'driver', id: h.slice(3) };
  return { v: ['home', 'agents', 'compare', 'talk', 'tests', 'worktrees', 'trees', 'decide', 'chars', 'usage', 'media', 'devices', 'canvas'].includes(h) ? h : 'home' };
}
// 결정 대기 (#decide) with nothing waiting (no pending question, no unread 메일함 item) is not opened: a toast says so
// and the screen stays as it was. Opened, it remembers the screen it came from (decFrom), and goes back there once
// the last pending question is answered and nothing is left.
let decFrom = 'home';
const decLeft = () => { const d = state?.decisions; return d ? d.pending.length + (d.inbox || []).filter(r => !r.read).length : 0; };
addEventListener('hashchange', e => {
  const from = new URL(e.oldURL).hash.slice(1) || 'home';
  if (route().v === 'decide' && from !== 'decide') {
    if (state?.decisions?.available && !decLeft()) { history.replaceState(null, '', e.oldURL); return toast('결정 대기 중인 질문이 없습니다'); }
    decFrom = from;
  }
  // 홈 and 에이전트 open fitted, however they are reached (the tab bar, a staff member, a link, back): a zoom or pan
  // made on one screen is not carried to the other
  if (['home', 'agents'].includes(route().v)) chFit();
  hlTurn = null; detail = null; openState = {}; render(true); window.scrollTo(0, 0);
});
// 홈 or 에이전트 pressed again on the bar while it is open (the hash stays, so no hashchange): the office fits the
// screen again, as 「맞춤」 does; a list goes back to its top
document.addEventListener('click', e => {
  const a = e.target.closest?.('#dock a[data-v], .dock-more a[data-v]');
  if (!a || !['home', 'agents'].includes(a.dataset.v) || decodeURIComponent(location.hash.slice(1)) !== a.dataset.v) return;
  chFit();
  if ($('#ch-canvas')) { chApply(); chViewSave(); } else window.scrollTo({ top: 0, behavior: 'smooth' });
});
const openSession = path => location.hash = 's=' + encodeURIComponent(path);
const openRun = id => location.hash = 'r=' + id;
const drvHref = h => '#dr=' + encodeURIComponent(h);

// A driver creates Orca tasks lazily (or, on older driver code, never ahead of time), so its run holds only part of
// the plan. Every plan row of a started ticket without an Orca task in that run becomes a synthetic task there, so
// worker plans, ticket chips, bars and the graph show the union. Matching: task_id, else task_title within the run.
const PLAN_ROW_ST = { done: 'completed', spawned: 'dispatched' };
const planRowLabel = r => r.status === 'created' ? '생성 예정(태스크 등록됨)' : r.status === 'done' ? '완료' : r.status === 'spawned' ? '워커 실행' : '생성 예정';
function injectPlanTasks() {
  for (const p of state.ext_plans || []) for (const k of p.tickets || []) {
    const ts = k.run_id && state.orca.tasks[k.run_id];
    if (!ts) continue;
    const idOf = {};
    ts.forEach(t => { idOf[t.task_title] = t.id; });
    const missing = (k.sessions || []).filter(r => !(r.task_id && ts.some(t => t.id === r.task_id)) && !idOf[r.key]);
    missing.forEach(r => { idOf[r.key] = 'plan:' + (p.project || '') + ':' + r.key; });
    ts.push(...missing.map(r => ({ id: idOf[r.key], run_id: k.run_id, task_title: r.key, display_name: r.key, status: PLAN_ROW_ST[r.status] || 'planned',
      deps: JSON.stringify((r.deps || []).map(d => idOf[d]).filter(Boolean)), created_at: null, ticket_key: k.jira || null, place_hint: null, plan_row: r })));
  }
}

async function refresh() {
  // Merged over the metrics servers that are on; one that fails or speaks another API version is left out and named
  // in state.server_errors (shown with the collector health).
  const hadDec = state?.decisions?.pending?.length || 0;
  const next = await api.state();
  // A request may finish after a finger starts moving. Hold the expensive merge/render here too.
  await whenQuiet();
  // Nothing new on any server (only the collectors' health moved): keep the view as drawn.
  if (state && next.unchanged) { state.health = next.health; renderHealth(); return; }
  state = next;
  if (hadDec && !decLeft() && route().v === 'decide') location.hash = decFrom;  // the render below draws that screen
  state.all = state.sessions;
  chPin(state.all);
  injectPlanTasks();
  IX = index();
  renderHeader();
  notifyDecisions();
  await render();
  chatSync();
}

// Live updates rebuild the view's HTML, which drops every scroll position (the page and inner scrollers
// such as the relationship tree, worker-plan stages and timelines). Remember them and put them back.
function scrollKey(el) {
  if (el.id) return '#' + el.id;
  const cls = el.classList[0] || el.tagName;
  const peers = [...$('#view').querySelectorAll(el.classList[0] ? '.' + CSS.escape(cls) : el.tagName)];
  return cls + ':' + peers.indexOf(el);
}
// Elements that have scrolled (by the user or by a view that scrolls itself): saveScroll reads only these instead of
// every node in the view (tens of thousands on the agents tab).
const scrolled = new Set();
document.addEventListener('scroll', e => { if (e.target instanceof Element) scrolled.add(e.target); }, { capture: true, passive: true });
function saveScroll() {
  const inner = [], view = $('#view');
  for (const el of scrolled) {
    if (!el.isConnected || !view.contains(el)) { scrolled.delete(el); continue; }
    if ((el.scrollTop || el.scrollLeft) && !el.classList.contains('log') && !el.classList.contains('chat-log')) inner.push([scrollKey(el), el.scrollLeft, el.scrollTop]);
  }
  return { y: window.scrollY, x: window.scrollX, h: document.documentElement.scrollHeight, inner };
}
function restoreScroll(sv) {
  for (const [k, l, t] of sv.inner) {
    const el = k.startsWith('#') ? document.getElementById(k.slice(1)) : (() => { const [cls, i] = [k.slice(0, k.lastIndexOf(':')), +k.slice(k.lastIndexOf(':') + 1)]; return $('#view').querySelectorAll(/^[A-Z]+$/.test(cls) ? cls : '.' + CSS.escape(cls))[i]; })();
    if (el) { el.scrollLeft = l; el.scrollTop = t; }
  }
  if (window.scrollY !== sv.y || window.scrollX !== sv.x) window.scrollTo(sv.x, sv.y);
}

// Puts html into el changing only what differs from what is there: subtrees that are the same stay as they are (no
// new layout for them, their animations and scroll go on), changed text and attributes are set in place, the rest is
// replaced. Live updates mostly change words (「n분 전」, a count, a state), so this is far less work for the browser than
// innerHTML over the agents tab's tens of thousands of nodes. Event handlers are bound after it as after innerHTML.
const morphTrees = new WeakMap();
function morph(el, html, reset = false) {
  const prev = reset ? null : morphTrees.get(el);
  if (prev?.html === html) return;
  const t = document.createElement('template');
  t.innerHTML = html;
  // Compare detached markup to detached markup. Reading every live node's attributes makes unchanged cards
  // expensive too; the saved tree also excludes the children added by custom elements themselves.
  if (reset) el.replaceChildren(t.content.cloneNode(true));
  else morphKids(el, t.content, prev?.tree);
  morphTrees.set(el, { html, tree: t.content });
}
// Puts html into el like innerHTML, except that the nodes holding one of keep (open web VS Code panels) never leave the
// document: without moveBefore (WebKit) an iframe whose node is detached, even for a moment, loads again from scratch.
// Such a node stays where it is and is patched from its counterpart in html, matched by key (HELD_KEYS); the nodes around
// it are built fresh and put before or after it as html orders them. A held node with no counterpart (its row filtered
// out or gone) stays where it was, marked .rv-held, until its panel closes.
const HELD_KEYS = ['wtTk', 'tr', 'heldList'];  // ticket row, worktree row, the list around them
const heldKey = n => n.nodeType === 1 ? HELD_KEYS.map(k => n.dataset[k] && k + ':' + n.dataset[k]).find(Boolean) : undefined;
function morphHeld(el, html, keep) {
  const t = document.createElement('template');
  t.innerHTML = html;
  heldKids(el, t.content, keep);
}
function heldKids(l, b, keep) {
  const old = [...l.childNodes], pins = old.filter(n => keep.some(p => n.contains(p))), target = [...b.childNodes];
  for (const p of pins) {
    if (keep.includes(p)) { target.push(p); continue; }  // a panel itself: last in its row, as it was put there
    const k = heldKey(p), i = k ? target.findIndex(n => heldKey(n) === k) : -1;
    if (i < 0) {  // the mark goes on the row, also when what dropped out is the list around it
      for (const r of [p, ...p.querySelectorAll('[data-wt-tk], [data-tr]')]) if (keep.some(x => r.contains(x))) r.classList.add('rv-held');
      target.splice(Math.min(old.indexOf(p), target.length), 0, p);
      continue;
    }
    const q = target[i];
    for (const n of new Set([...p.getAttributeNames(), ...q.getAttributeNames()])) {
      const v = q.getAttribute(n);
      if (p.getAttribute(n) !== v) v === null ? p.removeAttribute(n) : p.setAttribute(n, v);
    }
    heldKids(p, q, keep);
    target[i] = p;
  }
  for (const n of old) if (!pins.includes(n)) n.remove();
  // Only the new nodes move, in front of each held node in turn; held nodes keep their order among themselves.
  let i = 0;
  for (const p of pins) {
    for (; i < target.length && target[i] !== p; i++) if (!pins.includes(target[i])) l.insertBefore(target[i], p);
    i++;
  }
  for (; i < target.length; i++) if (!pins.includes(target[i])) l.appendChild(target[i]);
}
function morphKids(l, b, previous) {
  const ln = l.childNodes, bn = [...b.childNodes];
  for (let i = 0; i < bn.length; i++) {
    const x = ln[i], y = bn[i];
    if (x && previous?.childNodes[i]?.isEqualNode(y)) continue;
    if (!x) { l.appendChild(y.cloneNode(true)); continue; }
    if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) { l.replaceChild(y.cloneNode(true), x); continue; }
    if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; continue; }
    const names = new Set([...x.getAttributeNames(), ...y.getAttributeNames()]);
    const same = [...names].every(n => x.getAttribute(n) === y.getAttribute(n));
    // A custom element (<ds-icon>) draws its own children from its attributes: kept when they match, else redrawn.
    // A card for another session or another id is another thing in this place: replaced, not patched.
    if (x.localName.includes('-') || (x.id || x.dataset.path) !== (y.id || y.dataset.path)) {
      if (!same || x.textContent !== y.textContent) l.replaceChild(y.cloneNode(true), x);
      continue;
    }
    if (!same) for (const n of names) { const v = y.getAttribute(n); if (x.getAttribute(n) !== v) v === null ? x.removeAttribute(n) : x.setAttribute(n, v); }
    morphKids(x, y, previous?.childNodes[i]);
  }
  while (ln.length > bn.length) l.lastChild.remove();
}

async function render(navigated) {
  if (!state) return;
  const sv = navigated ? null : saveScroll();
  const hash = location.hash, activity = quietAt;
  try { showDecisions(); await renderView(navigated); } finally { if (sv && hash === location.hash && quietAt === activity) {
    restoreScroll(sv);
    requestAnimationFrame(() => { if (hash === location.hash && quietAt === activity && holdFor() <= 0) restoreScroll(sv); });
  } chWatchSprites(); }
}
async function renderView(navigated) {
  const r = route(), hash = location.hash;
  if (r.v !== 'agents' || charMode || ['map', 'tl'].includes(agView)) morphTrees.delete($('#view'));
  const tab = ['session', 'run', 'driver'].includes(r.v) ? 'agents' : r.v;
  document.querySelectorAll('#dock a, .dock-more a').forEach(a =>  // a data-more tab sits in the 설정 menu
    a.classList.toggle('on', a.dataset.v === tab));
  if (r.v !== 'talk') talkMounted = false;
  if (r.v !== 'compare') cmpMounted = false;
  if (r.v !== 'tests') testsMounted = false;
  if (r.v !== 'worktrees') wtMounted = false;
  if (r.v !== 'trees') { trMounted = false; trEdit = null; }
  if (r.v !== 'chars') chxMounted = false;
  if (r.v !== 'designs') dzMounted = null;
  if (r.v !== 'media') { mdMounted = false; mdFull(false); mdCleanup(); }
  if (r.v !== 'canvas') cvMounted = false;
  if (r.v !== 'devices') dvStop();
  $('#dz-pane-btn').hidden = r.v !== 'designs';
  $('#dz-pane-chk').checked = dz.pane;
  const office = (r.v === 'agents' || r.v === 'home') && charMode;
  document.querySelectorAll('.ch-dock').forEach(b => { b.hidden = !office; });  // the office canvas's zoom figure (맞춤), on the bar
  $('#chsort-btn').hidden = !office || r.v !== 'agents';  // 홈 has no worktree rooms to sort
  if (!office) document.documentElement.classList.remove('ch-full');
  if (r.v === 'home') { if (charMode) renderOffice(); else renderHome(); }
  else if (r.v === 'agents') renderAgents();
  else if (r.v === 'compare') renderCompare();
  else if (r.v === 'talk') await renderTalk();
  else if (r.v === 'tests') await renderTests();
  else if (r.v === 'worktrees') await renderWorktrees();
  else if (r.v === 'trees') await renderTrees();
  else if (r.v === 'decide') renderDecide();
  else if (r.v === 'usage') renderUsage();
  else if (r.v === 'chars') renderChars();
  else if (r.v === 'projects') await renderProjects();
  else if (r.v === 'designs') await renderDesigns();
  else if (r.v === 'media') await renderMedia();
  else if (r.v === 'canvas') renderCanvas();
  else if (r.v === 'devices') await renderDevices();
  else if (r.v === 'run') { const data = await api.run(r.id); if (hash !== location.hash) return; runFull = data; renderRun(r.id); }
  else if (r.v === 'driver') renderDriver(r.id);
  else if (r.v === 'session') {
    const data = await api.session(r.id);
    if (hash !== location.hash) return;
    detail = data;
    if (!detail) { $('#view').innerHTML = '<a class="back" href="#agents">← 에이전트</a><div class="empty">세션을 찾을 수 없습니다.</div>'; return; }
    renderSession(navigated);
  }
}

function renderHeader() {
  const ss = state.sessions;
  $('#k-live').textContent = ss.filter(s => s.live).length;
  const bg = ss.filter(s => status(s) === 'bg').length;
  $('#k-bg').textContent = bg;
  $('#k-bg-wrap').hidden = !bg;
  $('#k-agents').textContent = ss.length;
  const priced = ss.filter(s => s.cost != null);
  $('#k-cost').textContent = usd(priced.reduce((a, s) => a + s.cost, 0)) + (priced.length < ss.length ? '+' : '');
  $('#k-tokens').textContent = fmt(ss.reduce((a, s) => a + total(s), 0));
  $('#k-turns').textContent = fmt(ss.reduce((a, s) => a + s.turns, 0));
  // a badge's tab names where its count came from in its tooltip
  { const xs = testItems().filter(testLive), n = xs.length; $('#k-tests').textContent = n; $('#k-tests').hidden = !n;
    $('#k-tests').parentElement.dataset.tip = n ? '테스트 · ' + hubFrom(['실행 중', xs.map(t => cut(t.label || t.key, 30))]) : '테스트'; }
  // 홈's badge counts only the 결정 questions (an agent stopped until answered); 보고·막힘·반출 승인 stay on 홈's list
  { const mine = hmMine().filter(x => x.kind === 'dec'), n = mine.length; $('#k-home').textContent = n; $('#k-home').hidden = !n;
    $('#k-home').parentElement.dataset.tip = n ? '홈 · ' + hmFrom(mine) : '홈'; }
  $('#k-runs').textContent = state.orca.error ? '오류' : state.orca.runs.filter(r => (state.orca.tasks[r.id] || []).some(t => !['completed', 'failed', 'cancelled'].includes(t.status))).length;
  renderHealth();
  usageBadge();
  const dec = state.decisions || { available: false, pending: [] }, unread = (dec.inbox || []).filter(r => !r.read).length;
  $('#k-dec-wrap').hidden = !dec.available;
  $('#k-dec').textContent = dec.pending.length;
  $('#k-mail').textContent = ` · ${unread}`;  // unread 메일함 items, a value of its own beside the pending count
  $('#k-mail').hidden = !unread;
  $('#k-dec-l').textContent = '결정 대기' + (unread ? ' · 메일' : '');
  $('#k-dec-wrap').classList.toggle('on', dec.pending.length > 0 || unread > 0);
  $('#k-dec-n').textContent = dec.pending.length + unread;  // the bar's 「결정 대기」 tab: what is waiting on the user
  $('#k-dec-n').hidden = !(dec.pending.length + unread);
  document.title = (dec.pending.length ? `(${dec.pending.length}) 결정 대기 · ` : '') + 'Agent Dashboard';
  $('#k-dec-wrap').classList.toggle('away', inboxMode().on);
  $('#k-dec-wrap').title = inboxMode().on ? '메일함 모드 켜짐: 질문은 메일함에 쌓이고 에이전트는 권장안으로 진행합니다' : '';
  $('#inbox-mode-btn').hidden = !inboxMode().ids.length;
  $('#inbox-mode').checked = inboxMode().on;
}
// 「현황」 (the bar's figures popover, there is no page header); its 「결정 대기」 opens the screen with every pending
// question and the 메일함.
$('#stat-btn').onclick = () => { $('#stat-panel').hidden = !$('#stat-panel').hidden; };
$('#k-dec-wrap').onclick = () => { $('#stat-panel').hidden = true; location.hash = 'decide'; };

// 메일함 mode, one switch over every server that is on and has it: on only when each of them is on.
function inboxMode() {
  const m = state?.decisions?.inbox_mode || {}, ids = Object.keys(m);
  return { ids, on: ids.length > 0 && ids.every(id => m[id]), some: ids.some(id => m[id]) };
}
async function setInboxMode(on) {
  const r = await api.inboxMode(on, inboxMode().ids);
  if (r.status !== 200) toast(r.body?.error || `메일함 모드를 바꾸지 못했습니다 (${r.status})`);
  refresh();
}
$('#inbox-mode').onchange = e => setInboxMode(e.target.checked);

// Browser notification for each new 결정 대기 question; clicking it opens the question's session (or the agents list).
// What is already pending when the page opens counts as seen, so a reload does not replay it, and an answered
// question's notification is closed. Permission can only be asked from a gesture: the page's first click.
// Notification exists only in a secure context, so the Tailscale http address goes without.
const decNotes = new Map();  // request id -> its Notification, or null when it was seen without one
let decPrimed = false;
function notifyDecisions() {
  const dec = state.decisions;
  if (!dec?.available) return;  // 8799 down: keep what was seen, so its questions do not ring again on reconnect
  const ids = new Set(dec.pending.map(q => q.id));
  for (const [id, n] of decNotes) if (!ids.has(id)) { n?.close(); decNotes.delete(id); }
  const on = decPrimed && window.Notification?.permission === 'granted';
  for (const q of dec.pending) {
    if (decNotes.has(q.id)) continue;
    const s = state.all.find(x => x.decision?.id === q.id), q0 = q.questions?.[0] || {};
    let n = null;
    if (on) {
      n = new Notification('결정 대기 · ' + cut(s ? nameOf(s) : q.agent || '에이전트', 40),
        { body: [q0.header, q0.question].filter(Boolean).join(' · ') + (q.questions?.length > 1 ? ` 외 ${q.questions.length - 1}건` : ''), tag: 'dec-' + q.id });
      n.onclick = () => { window.focus(); location.hash = s ? 's=' + encodeURIComponent(s.path) : 'agents'; n.close(); };
    }
    decNotes.set(q.id, n);
  }
  decPrimed = true;
}
if (window.Notification?.permission === 'default') document.addEventListener('click', () => Notification.requestPermission(), { once: true });

// 결정 버튼 cards for the current screen: a session's own questions on its page; on the agents list, questions
// whose session is not listed (one with no session at all is closed by the server soon), so none is out of sight;
// on the 결정 대기 screen (#decide) every one, then the 메일함.
function showDecisions() {
  const pending = state.decisions?.pending || [], r = route();
  const sessOf = q => state.all.find(s => s.decision?.id === q.id) || (q.session_id && state.all.find(s => s.kind === 'claude' && s.id === q.session_id));
  let items = [];
  if (r.v === 'session') {
    const s = state.all.find(x => x.path === r.id);
    items = s ? pending.filter(q => q.session_id && q.session_id === s.id) : [];
  } else if (r.v === 'agents') items = pending.filter(q => !state.sessions.some(s => s.decision?.id === q.id));
  else if (r.v === 'decide') items = pending;
  const owner = q => {
    const s = sessOf(q);
    if (q.kind === 'canvas') return { name: '워크플로 · ' + (q.agent || '캔버스'), href: '#canvas', badge: srvBadge(q) };
    return { ...s ? { name: nameOf(s), href: r.v === 'session' ? null : '#s=' + encodeURIComponent(s.path) } : { name: (q.agent || '에이전트') + ' · 세션 목록에 없음' }, badge: srvBadge(q) };
  };
  decisions.show(items, pending, owner);
  decAlert(r.v === 'decide' || r.v === 'session' && items.length ? [] : pending, sessOf);
  if (r.v === 'decide') { decideHead(); inbox.show(state.decisions?.inbox || [], owner); }
  else { $('#decide-head').hidden = true; inbox.hide(); }
}

// A strip over every other screen while questions wait: the oldest one (whose session, what it asks, how long) and
// how many more, all of it a link to #decide, so a question never waits unseen behind a tab or a closed popover.
function decAlert(pending, sessOf) {
  const el = $('#dec-alert');
  el.hidden = !pending.length;
  if (!pending.length) return void (el.innerHTML = '');
  const q = pending[0], s = sessOf(q), q0 = q.questions?.[0] || {}, sec = Math.max(0, Date.now() / 1000 - q.created_at);
  const wait = sec < 60 ? '방금' : sec < 3600 ? `${Math.round(sec / 60)}분째` : `${Math.round(sec / 3600)}시간째`;
  el.innerHTML = `<a class="dec-alert" href="#decide"><ds-icon name="help"></ds-icon><b>결정 대기 ${pending.length}</b>
    <span class="da-who">${esc(cut(s ? nameOf(s) : q.agent || '에이전트', 40))}</span>
    <span class="da-q" title="${esc(q0.question || '')}">${esc(q0.question || '')}</span>
    <span class="da-meta">${wait}${pending.length > 1 ? ` · 외 ${pending.length - 1}건` : ''}</span><span class="da-go">답하기 →</span></a>`;
}

// #decide: a heading (the 메일함 switch is in 「현황」) above the cards (#decide-head, outside #view like the cards, and
// rebuilt on every refresh: it holds nothing being typed), and the 메일함 (#inbox) below them.
function decideHead() {
  const dec = state.decisions, m = inboxMode(), el = $('#decide-head');
  el.hidden = false;
  el.innerHTML = `<a class="back" href="#agents">← 에이전트</a>
    <div class="sec-h"><h2>결정 대기 ${dec.pending.length}</h2>
      <span>${m.on ? '메일함 모드: 새 질문은 메일함에 쌓이고, 에이전트는 권장안으로 진행합니다.' : '터미널 선택기와 같은 질문입니다. 여기서 답하면 터미널에 대신 입력합니다.'}</span></div>`;
}
function renderDecide() {
  const dec = state.decisions;
  $('#view').innerHTML = dec.pending.length || dec.inbox?.length ? ''
    : `<div class="empty">${dec.available ? '결정을 기다리는 질문도, 메일함에 남은 질문도 없습니다.' : '결정 버튼을 쓰는 메트릭 서버가 없습니다.'}</div>`;
}

// Server collector loops (state.health.loops: name -> {ok, error, at}). SSE pings keep 「실시간」 on even when a
// collector has stopped, so a loop whose last clean pass is older than its limit is called out here, as is a
// failure in the last 10 minutes. A refresh that failed in the page itself is shown the same way.
const LOOPS = { plan_usage: ['플랜 사용량', 1800], scan: ['세션 로그', 60], orca: ['Orca', 300], ext_plan: ['외부 계획', 60], history: ['지난 기록', 1800], decision: ['결정 버튼', 30],
  design: ['설계문서', 60], design_backfill: ['설계문서 지난 로그', 3600] };
let refreshError = null;
function renderHealth() {
  const h = state?.health, el = $('#health');
  const stalled = [], failed = [];
  for (const [k, [name, limit]] of Object.entries(LOOPS)) {
    const l = h?.loops?.[k];
    if (!l) continue;
    if (!l.ok || h.now - l.ok > limit) stalled.push(name);
    if (l.error && h.now - l.at < 600) failed.push(`${name}: ${l.error}`);
  }
  if (refreshError) failed.unshift('화면 갱신: ' + refreshError);
  failed.unshift(...(state?.server_errors || []).map(e => '메트릭 서버 ' + e));
  el.hidden = !stalled.length && !failed.length;
  el.textContent = stalled.length ? `⚠ 수집 중단: ${stalled.join(', ')}` : `⚠ 오류 ${failed.length}`;
  el.title = failed.join('\n') || '마지막 정상 수집이 오래됐습니다. 서버 로그를 확인하세요.';
  $('#stat-btn').classList.toggle('bad', !el.hidden);
  $('#stat-btn').dataset.tip = el.hidden ? '현황' : '현황 · ' + el.textContent;
}

// ---------- plan usage (#usage) ----------
// One card per subscription account (state.plan_usage, read by each server every 5 minutes from the provider's usage
// API with the token its CLI or Orca keeps): every limit window as a bar with its reset, the one holding the account
// back marked, and the extra credits. An account whose token is not valid keeps its last figures, greyed, with why.
// The bar's tab carries the fullest window of an account in use, coloured once it nears its limit.
const PROVIDERS = { claude: 'Claude', codex: 'Codex' };
const usageTone = p => p >= 90 ? 'var(--bad)' : p >= 70 ? 'var(--warn)' : 'var(--accent)';
// Opening 플랜 사용량 acknowledges what it shows: the badge then stays off until a window reaches a higher band
// (70 → 90 → 100) or a new period of it starts (its reset moved by more than an hour), per browser.
const usageTier = p => p >= 100 ? 100 : p >= 90 ? 90 : p >= 70 ? 70 : 0;
let usageAck = {};
try { usageAck = JSON.parse(localStorage.getItem('adash.usageack') || '{}'); } catch {}
const usageWins = () => (state.plan_usage || []).filter(a => !a.stale && !a.note)
  .flatMap(a => (a.limits || []).map(b => ({ id: `${a.server}|${a.key}|${b.name}`, p: b.percent ?? -1, r: b.resets_at || 0 })));
const usageUnseen = w => { const k = usageAck[w.id]; return usageTier(w.p) > (k && Math.abs(k.r - w.r) < 3600 ? k.t : 0); };
function usageSeen() {
  for (const w of usageWins()) usageAck[w.id] = { t: usageTier(w.p), r: w.r };
  try { localStorage.setItem('adash.usageack', JSON.stringify(usageAck)); } catch {}
  usageBadge();
}
function usageBadge() {
  const top = Math.max(-1, ...usageWins().filter(usageUnseen).map(w => w.p));
  const el = $('#k-usage');
  el.hidden = top < 70;
  el.textContent = top + '%';
  el.style.background = top >= 70 ? usageTone(top) : '';
}
function untilText(t) {
  if (!t) return '';
  const m = Math.max(0, Math.round((t - Date.now() / 1000) / 60)), d = new Date(t * 1000);
  const at = m < 1440 ? d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short' });
  return `${at} 리셋 · ${m < 60 ? m + '분' : m < 1440 ? Math.floor(m / 60) + '시간 ' + m % 60 + '분' : Math.floor(m / 1440) + '일 ' + Math.floor(m % 1440 / 60) + '시간'} 남음`;
}
function renderUsage() {
  const list = state.plan_usage || [], multi = new Set(list.map(a => a.server)).size > 1;
  const when = t => t ? `${new Date(t * 1000).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 기준 (${ago(new Date(t * 1000).toISOString())})` : '아직 읽지 못함';
  const extra = a => a.extra ? `<div class="pu-x">초과 사용 크레딧 ${a.extra.limit_usd ? `<b>${usd(a.extra.used_usd)}</b> / ${usd(a.extra.limit_usd)}${a.extra.reached ? ' · <em>한도 도달</em>' : ''}` : '<b>꺼짐</b> (월 한도 $0)'}</div>`
    : a.credits ? `<div class="pu-x">크레딧 ${a.credits.unlimited ? '<b>무제한</b>' : a.credits.balance != null ? `<b>${esc(a.credits.balance)}</b>` : a.credits.has ? '<b>있음</b>' : '<b>없음</b>'}${a.credits.reached ? ' · <em>한도 도달</em>' : ''}</div>` : '';
  const card = a => `<section class="box pu-card${a.stale || a.note ? ' stale' : ''}">
    <div class="pu-h"><span class="badge">${PROVIDERS[a.provider] || esc(a.provider)}</span><b>${esc(a.email || '?')}</b>${a.plan ? `<span class="st">${esc(a.plan)}</span>` : ''}
      ${multi ? `<span class="st">${esc(a.server_name)}</span>` : ''}</div>
    <div class="pu-when" title="${esc(a.source ? '토큰: ' + a.source : '')}">${when(a.at)}</div>
    ${a.note ? `<div class="pu-note">${esc(a.note)}</div>` : ''}${a.error ? `<div class="pu-err">⚠ 갱신 실패: ${esc(a.error)}</div>` : ''}
    ${(a.limits || []).map(b => `<div class="pu-row${b.active ? ' on' : ''}">
      <span class="pu-n">${esc(b.name)}${b.active ? ` <em>${a.provider === 'claude' ? '현재 한도' : '한도 도달'}</em>` : ''}</span><b>${b.percent ?? '–'}%</b>
      <div class="ctxbar"><div style="width:${Math.min(100, b.percent || 0)}%;background:${usageTone(b.percent || 0)}"></div></div>
      <span class="pu-r">${untilText(b.resets_at)}</span></div>`).join('')}
    ${extra(a)}</section>`;
  $('#view').innerHTML = `<div class="sec-h"><h2>플랜 사용량</h2><span>구독 계정마다 사용량 API 를 5분에 한 번 읽습니다. 토큰이 없거나 만료된 계정은 마지막 값을 흐리게 보여 줍니다.</span></div>
    ${list.length ? `<div class="pu-grid">${list.map(card).join('')}</div>` : '<div class="empty">사용량을 읽는 메트릭 서버가 없습니다.</div>'}`;
  usageSeen();
}

// ---------- agents (cards) ----------
// ---------- task plan (written by the agent with aplan) ----------
// One sort order for every tab: attention first, idle last; ties keep the given order (Array.sort is stable).
const byRank = (list, rank) => list.map((x, i) => ({ x, i, r: rank(x) })).sort((a, b) => a.r - b.r || a.i - b.i).map(o => o.x);
const sessRank = s => s.decision ? -1 : RANK[status(s)] ?? 5;  // a pending 결정 버튼 question leads
const ENDED = st => st === 'done' || st === 'idle';
const missed = (p, ended) => ended ? { ...p, steps: p.steps.map(x => x === 'run' || x === 'todo' ? 'miss' : x) } : p;
const pbar = p => `<div class="pbar">${p.steps.map(x => `<i class="${x}"></i>`).join('')}</div>`;
const planLine = (p, ended) => `<div class="pline"><b>계획 ${p.done}/${p.total}</b>${p.done === p.total ? ' · 모두 완료' : ended ? ` · <span class="miss-t">⚠ ${p.total - p.done}단계 표시 안 됨 (세션 종료)</span>` : p.cur_text ? ' · ' + (p.steps[p.cur] === 'fail' ? '✕ ' : '▶ ') + esc(p.cur_text) : ''}</div>`;
const STEP_IC = { done: '✓', skip: '–', fail: '✕', run: '●', todo: '' };

function planBox(d) {
  const plans = d.plans || [];
  if (!plans.length) return `<div class="box"><h3>작업 계획</h3><div class="st">이 세션은 아직 계획을 남기지 않았습니다. 에이전트가 <code>aplan set "단계…"</code> 로 단계를 적으면 여기에 진행이 그려집니다.</div></div>`;
  const p = plans[plans.length - 1], done = p.steps.filter(x => x.st === 'done' || x.st === 'skip').length;
  const prev = plans.slice(0, -1).reverse();
  const miss = ENDED(status(d)) ? p.steps.length - done : 0;
  return `<div class="box"><h3>작업 계획 <span class="st">${done}/${p.steps.length} 완료${miss ? ` · <span class="miss-t">⚠ ${miss}단계 표시 안 됨</span>` : ''}${plans.length > 1 ? ` · 지시 ${plans.length}건 중 최근` : ''}</span></h3>
    ${p.prompt ? `<div class="st" style="margin:-4px 0 10px">지시: ${esc(cut(p.prompt, 160))}</div>` : ''}
    <div class="plan-grid"><div>${stepList(p, ENDED(status(d)))}</div><div id="plan-chart"></div></div>
    ${prev.length ? `<details id="d-prevplans" style="margin-top:8px" ${openState.prevplans ? 'open' : ''}><summary class="st">이전 지시의 계획 ${prev.length}건</summary>${prev.map(q => `<div style="margin-top:10px"><div class="st" style="margin-bottom:6px">${hhmm(q.ts)} · ${esc(cut(q.prompt || '', 100))}</div>${stepList(q, true)}</div>`).join('')}</details>` : ''}</div>`;
}

// The vault notes this session created (their `agent/<tool>-<session id>` tag), newest first. Each opens in Obsidian;
// a note a project step links to (or that is a step) names that step, and the step opens in the 프로젝트 tab.
function vaultBox(d) {
  const ns = d.vault_notes;
  if (!d.vault_on || !ns) return '';
  if (!ns.length) return `<div class="box"><h3>볼트 문서</h3><div class="st">이 세션이 만든 볼트 노트가 없습니다. 노트 프론트매터의 <code>agent/${esc(d.kind)}-${esc(d.id)}</code> 태그로 찾습니다.</div></div>`;
  const linked = ns.filter(n => n.steps.length).length;
  return `<details class="box" id="d-vault" ${(openState.vault ?? ns.length <= 8) ? 'open' : ''}><summary><b>볼트 문서 ${ns.length}</b> <span class="st">이 세션이 만든 노트${linked ? ` · 프로젝트 스텝에 연결 ${linked}` : ''}</span></summary>
    <ul class="vn-list">${ns.map(n => `<li><a class="vn-title" href="${pjObsidian(n.abs)}" title="Obsidian 에서 열기">${esc(n.title)}</a>
      <span class="st vn-path">${esc(n.path)} · 수정 ${esc(new Date(n.mtime * 1000).toLocaleString('ko-KR', { hour12: false }))}${n.created ? ` · 생성 ${esc(n.created)}` : ''}</span>
      ${n.steps.length ? `<span class="vn-steps">${n.steps.map(x => `<button type="button" class="vn-step" data-vstep="${esc(JSON.stringify([d.server, x.project, x.path, x.no]))}" title="프로젝트 탭에서 이 스텝 열기"><i class="pj-sdot ${x.status}"></i>${esc(x.project)} · ${esc(x.no + '. ' + x.stage)} · ${esc(x.title)}</button>`).join('')}</span>` : ''}</li>`).join('')}</ul></details>`;
}

// The 프로젝트 tab, 프로젝트별, with the project folded open and the step's note in the split.
function openStep(server, name, path, no) {
  const k = `${server}:${name}`;
  pj.view = 'flow'; pjSave(); pjOpen = k; pjNote = { key: k, path }; pjScrollTo = no;
  location.hash = 'projects';
}

function stepList(p, ended) {
  return `<ol class="steps">${p.steps.map((x, i) => { const st = ended && (x.st === 'run' || x.st === 'todo') ? 'miss' : x.st; return `<li class="${st}"><span class="ic">${st === 'miss' ? '?' : STEP_IC[x.st] || i + 1}</span>
    <span class="tx">${esc(x.t)}${x.note ? `<span class="nt">${esc(x.note)}</span>` : ''}</span>
    <span class="du">${st === 'miss' ? '표시 안 됨' : x.ts0 ? (x.st === 'run' ? dur(x.ts0) + '째' : x.ts1 ? dur(x.ts0, x.ts1) : '') : ''}</span></li>`; }).join('')}</ol>`;
}

// Burn-up: planned total (dashed step line) against completed steps over time.
function planChart(d) {
  const el = $('#plan-chart'), plans = d.plans || [];
  if (!el || !plans.length) return;
  const p = plans[plans.length - 1], H = p.hist;
  const w = el.clientWidth || 400, h = 170, pl = 28, pr = 10, pt = 10, pb = 20, iw = w - pl - pr, ih = h - pt - pb;
  const live = !ENDED(status(d)) && p.steps.some(x => x.st === 'run');  // an ended session's chart stops at its last record
  const t0 = new Date(p.ts).getTime(), t1 = Math.max(live ? Date.now() : new Date(H[H.length - 1][0]).getTime(), t0 + 60e3);
  const max = Math.max(...H.map(r => r[2]), 1);
  const X = ts => pl + (new Date(ts).getTime() - t0) / (t1 - t0) * iw, Y = v => pt + ih - v / max * ih;
  const path = k => { let dd = `M${pl},${Y(H[0][k])}`; for (const r of H) dd += ` H${X(r[0])} V${Y(r[k])}`; return dd + ` H${pl + iw}`; };
  let g = `<svg width="${w}" height="${h}">`;
  for (let v = 0; v <= max; v += Math.ceil(max / 5)) g += `<line x1="${pl}" x2="${w - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pl - 5}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`;
  g += `<path d="${path(1)} V${Y(0)} H${pl} Z" fill="color-mix(in srgb, var(--done) 18%, transparent)"/>`;
  g += `<path d="${path(2)}" fill="none" stroke="var(--muted)" stroke-dasharray="4 3"/><path d="${path(1)}" fill="none" stroke="var(--done)" stroke-width="2"/>`;
  p.steps.forEach((x, i) => { if (x.ts1 && x.st !== 'fail') g += `<circle cx="${X(x.ts1)}" cy="${Y(H.find(r => r[0] >= x.ts1)?.[1] ?? 0)}" r="3.5" fill="var(--done)"><title>${i + 1}. ${esc(x.t)} · ${hhmm(x.ts1)}</title></circle>`; });
  g += `<text x="${pl}" y="${h - 4}">${hhmm(p.ts)}</text><text x="${w - pr}" y="${h - 4}" text-anchor="end">${live ? '지금' : hhmm(H[H.length - 1][0])}</text>`;
  el.innerHTML = g + `</svg><div class="legend" style="margin-top:2px"><span><i style="background:var(--done)"></i>완료 단계</span><span><i style="background:var(--muted)"></i>계획 단계 수</span></div>`;
}

// ---------- placement: project (repo) · worktree · branch · sub-path, resolved by the server from cwd ----------
const placeKey = p => p ? p.path || p.project : '?';  // a worktree is one group; sub-folders inside it are not split
const wtShort = p => !p ? '위치 미상' : p.worktree && p.worktree !== p.project ? p.worktree : p.project;
// Compact form for tree labels: the sub-folder stays visible even when the worktree name is long.
const placeTag = p => !p ? '위치 미상' : `${cutW(p.project, 18)}${p.worktree && p.worktree !== p.project ? ' · ' + cutW(p.worktree, p.sub ? 16 : 30) : ''}${p.sub ? ' / ' + cutW(p.sub.split('/').pop(), 20) : ''}`;
const wtTag = p => !p ? '위치 미상' : `${p.worktree && p.worktree !== p.project ? cutW(p.worktree, p.sub ? 14 : 30) : '저장소 루트'}${p.branch && p.branch !== p.worktree ? ` (${cutW(p.branch, 12)})` : ''}${p.sub ? ' / ' + cutW(p.sub.split('/').pop(), 13) : ''}`;
const placeLabel = p => !p ? '위치 미상' : `${p.project}${p.worktree && p.worktree !== p.project ? ' · ' + p.worktree : p.main && p.branch ? ' · 메인' : ''}${p.branch && p.branch !== p.worktree ? ` (${p.branch})` : ''}${p.sub ? ' / ' + p.sub : ''}`;
// A planned task has no worker yet: take its placement from the "배치: …" line the server extracts from the spec
// (place_hint), else assume the coordinator's worktree.
function plannedPlace(t, coordPlace) {
  if (t.place_hint) {
    const want = t.place_hint, known = state.sessions.map(x => x.place).filter(Boolean);
    const hit = known.find(p => want === p.path || want.startsWith(p.path + '/') || want === p.worktree || want.endsWith('/' + p.worktree));
    if (hit) return { ...hit, guess: false };
    if (!/^current$/i.test(want)) return { project: want.split('/').filter(Boolean).slice(-2, -1)[0] || want, worktree: want.split('/').filter(Boolean).pop(), path: want, guess: false };
  }
  return coordPlace ? { ...coordPlace, guess: true } : null;
}

// ---------- coordinator worker plan: its Runs' Tasks, planned (Task row) → spawned (worker session) → settled ----------
const WP_LABEL = { planned: '계획됨', blocked: '선행 대기', spawned: '워커 실행', done: '완료', fail: '실패', skip: '취소' };
const WP_IC = { planned: '', blocked: '…', spawned: '●', done: '✓', fail: '✕', skip: '–', manual: '◇' };
// ---------- task → worker session index ----------
// Ticket keys come as ABC123, FC-NAV, TEST-FC, D-1: capitals with a digit or a hyphen somewhere, so a plain word is not one.
const TASK_NAME = /^((?=[A-Z0-9-]*[\d-])[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*)(?:#(\d+))?(?:\s+(.*))?$/;
const taskName = t => t.display_name || t.task_title || '';
const roleOf = t => { const m = TASK_NAME.exec(taskName(t)); return m ? (m[3] || '').trim() : taskName(t); };
let EST = null;
const msOf = x => x ? toDate(x).getTime() : null;
const mins = ms => Math.max(1, Math.round(ms / 60e3)) + '분';
const SETTLED_T = ['completed', 'failed', 'cancelled'];
function estIndex() {
  if (EST && EST.v === state) return EST;
  const sess = {};
  // A re-engaged worker session serves several tasks in turn (e.g. 구현 then 판정); map every one of them.
  (state.all || state.sessions).forEach(x => { if (!x.parent) (x.task_ids || (x.task_id ? [x.task_id] : [])).forEach(id => (sess[id] = x)); });  // hidden siblings still count
  return EST = { v: state, sess };
}

// A run's coordinator handle with no agent session behind it: usually an Orca terminal running a script
// (a deterministic driver), opened by some agent session. Name it from Orca's terminal list.
function termOwner(handle) {
  const t = (state.orca.terminals || []).find(x => x.handle === handle);
  const by = (state.all || state.sessions).find(x => (x.made_terms || []).includes(handle));
  return { t, by, title: t?.title || null };
}
const ownerName = h => { const o = termOwner(h); return o.by ? `${nameOf(o.by)} (스크립트 ${o.title || ''} 경유)` : o.title ? `${o.title} 스크립트` : '코디네이터 세션이 추적 범위 밖'; };
const ownerLink = h => h && (IX.runsByCoord[h] || termOwner(h).t) ? `<a href="${drvHref(h)}" title="스크립트 드라이버 상세">${esc(ownerName(h))}</a>` : `<span>${esc(ownerName(h))}</span>`;
const ownerNote = h => {
  const o = termOwner(h);
  const what = o.title ? `에이전트 세션이 없는 Orca 터미널 (스크립트·수동 실행)${o.t.connected ? '' : ' · 연결 끊김'}` : 'Orca 터미널 목록에도 없음 (종료됨 또는 다른 기기)';
  return `${what}${o.by ? ` · 연 세션 <a href="#s=${encodeURIComponent(o.by.path)}">${esc(nameOf(o.by))}</a>` : ''}`;
};

const delegatedOf = s => (s?.made_terms || []).filter(h => IX.runsByCoord[h] && !(state.all || state.sessions).some(x => x.own_handle === h));
function workerPlan(handle, extra = []) {
  const m = memo(), cache = m.workerPlans ||= new Map(), key = JSON.stringify([handle, ...extra]);
  if (cache.has(key)) return cache.get(key);
  const runs = [handle, ...extra].flatMap(h => (h && IX.runsByCoord[h]) || []);
  const rows = runs.flatMap(r => (state.orca.tasks[r.id] || []).filter(t => t.plan_row?.kind !== 'driver').map(t => ({ t, r })));
  if (!rows.length) { cache.set(key, null); return null; }
  const sess = m.wpSessions ||= Object.fromEntries(state.sessions.filter(x => x.role === 'worker' && !x.parent)
    .flatMap(x => (x.task_ids || (x.task_id ? [x.task_id] : [])).map(id => [id, x])));
  const coordPlace = state.sessions.find(x => x.own_handle === handle && !x.parent)?.place;
  const byId = Object.fromEntries(rows.map(x => [x.t.id, x.t]));
  const deps = t => { try { return JSON.parse(t.deps || '[]').filter(d => byId[d]); } catch { return []; } };
  const stage = {};
  const depth = id => { if (stage[id] !== undefined) return stage[id]; stage[id] = 0; return stage[id] = deps(byId[id]).reduce((m, d) => Math.max(m, depth(d) + 1), 0); };
  const items = rows.map(({ t, r }) => {
    const w = sess[t.id], open = deps(t).filter(d => byId[d].status !== 'completed').length;
    const st = t.status === 'completed' ? 'done' : t.status === 'failed' ? 'fail' : t.status === 'cancelled' ? 'skip'
      : w || t.status === 'dispatched' ? 'spawned' : open || t.status === 'blocked' ? 'blocked' : 'planned';
    return { id: t.id, name: t.display_name || t.task_title, st, label: t.plan_row && st === 'planned' ? planRowLabel(t.plan_row) : null, open, stage: depth(t.id), deps: deps(t).map(d => byId[d].display_name || byId[d].task_title), run: r, sess: w,
             place: w ? w.place : plannedPlace(t, coordPlace), live: w ? status(w) : null,
             created: t.created_at, spawned: w?.started, done: t.completed_at };
  }).sort((a, b) => a.stage - b.stage || (a.created || '').localeCompare(b.created || ''));
  // No deps at all: group by creation wave instead (tasks created within 3 minutes of each other form one batch).
  const byDeps = items.some(x => x.stage > 0);
  if (!byDeps) {
    let k = 0, prev = null;
    for (const x of items) { const t = x.created ? toDate(x.created).getTime() : 0; if (prev !== null && t - prev > 180e3) k++; x.stage = k; prev = t; }
  }
  const c = k => items.filter(x => x.st === k).length;
  // Cancelled tasks (취소) leave the plan total and the bar: a plan with only done and cancelled tasks is complete.
  const plan = { items, byDeps, total: items.length - c('skip'), done: c('done'), fail: c('fail'), skip: c('skip'), live: c('spawned'), waiting: c('planned') + c('blocked'),
           spawnedEver: items.filter(x => x.st === 'spawned' || x.st === 'done' || x.st === 'fail').length };
  cache.set(key, plan);
  return plan;
}
const wpSeg = x => x.st === 'spawned' && x.live && x.live !== 'run' && x.live !== 'bg' ? (x.live === 'stalled' ? 'fail' : 'wait') : x.st;
// Sessions a driver plan file lists that Orca has no task for yet. Under a driver that waits only for a launch
// slot they are 기동 대기; everything else not done (hold, predecessors, or inside a running driver) is 생성 예정.
// Only tickets without a run yet: once a driver starts, injectPlanTasks merges its rows into Orca's task list.
// onlyDriver limits it to the tickets one running driver terminal owns.
function planExtra(coord, onlyDriver) {
  let starting = 0, later = 0;
  for (const p of coord ? plansOf(coord) : []) for (const x of driverPlan(p).list) {
    if (onlyDriver && x.k.driver_terminal_handle !== onlyDriver) continue;
    if (x.k.run_id && state.orca.tasks[x.k.run_id]) continue;  // started tickets: injectPlanTasks already put these rows into the run's task list
    const n = (x.k.sessions || []).filter(y => y.kind !== 'driver' && y.status === 'planned' && !y.task_id).length;
    if (x.st === 'wait' && x.why?.k === 'start') starting += n; else if (x.st !== 'done') later += n;
  }
  return { starting, later };
}
// Work with no worker session yet, split by what it waits for. Same names/colours in bars, donuts and legends:
//   선행 대기  task in a running driver/run whose predecessor task is not done (yellow)
//   생성 대기  task in a running run with nothing blocking it; the next worker to launch (dashed grey)
//   기동 대기  ticket whose driver only waits for a launch slot (dashed blue)
//   드라이버 미기동  ticket whose driver has not started (hold or predecessor tickets) (faint dashed)
const PEND = [['blocked', '선행 대기'], ['planned', '생성 대기'], ['starting', '기동 대기'], ['unborn', '드라이버 미기동']];
const PEND_TIP = { blocked: '실행 중 Run 안에서 앞 단계 태스크가 끝나길 기다림', planned: '막힌 것 없이 워커 생성만 남음', starting: '선행 티켓은 끝났고 드라이버가 동시 실행 자리를 기다림', unborn: '드라이버가 아직 없음 (보류 또는 선행 티켓 대기)' };
function pendCounts(wp, ex = { starting: 0, later: 0 }) {
  const items = (wp?.items || []).filter(x => !x.sess && !['done', 'fail', 'skip'].includes(x.st));
  return { blocked: items.filter(x => x.st === 'blocked').length, planned: items.filter(x => x.st !== 'blocked').length, starting: ex.starting, unborn: ex.later };
}
const swatch = k => `<i class="sw ${k}"></i>`;
const pendLine = (c, withZero) => PEND.filter(([k]) => withZero || c[k]).map(([k, l]) => `<span class="pend" title="${PEND_TIP[k]}">${swatch(k)}${l} <b${k === 'starting' && c[k] ? ' style="color:var(--accent)"' : ''}>${c[k]}</b></span>`).join('');
// Worker plan strip. Past ~100 entries one-cell-per-task stops being readable, so it becomes a proportional bar.
const WP_ORDER = ['done', 'spawned', 'wait', 'fail', 'blocked', 'planned', 'starting', 'unborn'];
const WP_NAME = { done: '완료', spawned: '실행', wait: '대기', fail: '실패', blocked: '선행 대기', planned: '생성 대기', starting: '기동 대기', unborn: '드라이버 미기동' };
const wpSteps = (wp, ex) => [...wp.items.filter(x => x.st !== 'skip').map(wpSeg), ...Array(ex.starting).fill('starting'), ...Array(ex.later).fill('unborn')];
const wpCount = steps => steps.reduce((a, k) => (a[k] = (a[k] || 0) + 1, a), {});
const wpBar = (wp, ex = { starting: 0, later: 0 }) => {
  const steps = wpSteps(wp, ex);
  const total = wp.total + ex.starting + ex.later;
  let bar;
  if (steps.length <= 100) bar = pbar({ steps });
  else {
    const c = wpCount(steps);
    bar = `<div class="pbar prop">${WP_ORDER.filter(k => c[k]).map(k => `<i class="${k}" style="flex:${c[k]}" title="${WP_NAME[k]} ${c[k]}"></i>`).join('')}</div>`;
  }
  const pc = pendCounts(wp, ex), pend = pc.blocked + pc.planned + pc.starting + pc.unborn;
  return `<div class="wp-row">${bar}<div class="pline wp-leg"><b>워커 계획 ${wp.spawnedEver}/${total} 생성</b><span class="pend">${swatch('done')}완료 <b>${wp.done}</b></span>${wp.live ? `<span class="pend">${swatch('spawned')}실행 <b>${wp.live}</b></span>` : ''}${wp.fail ? `<span class="pend">${swatch('fail')}실패 <b>${wp.fail}</b></span>` : ''}${wp.skip ? `<span class="pend st" title="Orca 에 취소 상태가 없어 result 가 「취소」로 시작하는 failed 로 닫은 태스크 — 바에는 그리지 않음">취소 ${wp.skip}</span>` : ''}${pend ? `<span class="pend-sep">생성 예정 ${pend} =</span>${pendLine(pc)}` : ''}</div></div>`;
};
// The office's wpBar, under a coordinator's name tag: one proportional bar and 「계획 완료/전체」, the counts in its tooltip.
const wpMini = (wp, ex = { starting: 0, later: 0 }) => {
  const c = wpCount(wpSteps(wp, ex)), total = wp.total + ex.starting + ex.later;
  const tip = `워커 계획 ${wp.spawnedEver}/${total} 생성\n${WP_ORDER.filter(k => c[k]).map(k => `${WP_NAME[k]} ${c[k]}`).join(' · ')}`;
  return `<span class="ch-wp" title="${esc(tip)}"><span class="pbar prop">${WP_ORDER.filter(k => c[k]).map(k => `<i class="${k}" style="flex:${c[k]}"></i>`).join('')}</span><span class="ch-wp-n">계획 ${wp.done}/${total}${wp.live ? ` · 실행 ${wp.live}` : ''}</span></span>`;
};

// ---------- coordinator detail: checkbox flow graph, its side panel and the worker table ----------
// Tasks named 「<ticket>#<checkbox> <role>」 (TASK_NAME) make one node per checkbox, and ticket-level tasks (착수 시트,
// 통합 리뷰 …) one node per role and predecessors, in one lane per ticket. Any other naming: one node per task in a single
// lane. Edges are task deps between different nodes. In a lane the nodes flow in dependency order and wrap with the
// width; arrows are drawn over the laid-out boxes. A lane's leading run of finished nodes folds into one 「완료 N」 node.
const FLOW_ROLE = ['구현', '리뷰 codex', '리뷰 claude', '판정'];
const FLOW_ST = { skip: '취소', fail: '실패', stalled: '응답 없음', wait: '입력 대기', run: '실행 중', blocked: '선행 대기', planned: '생성 대기', done: '완료' };
// A cancelled task (a reviewer the driver dropped) is 취소, not 실패: it does not hold the node back.
const flowItemSt = x => IX.tasks[x.id]?.status === 'cancelled' ? 'skip' : x.st === 'spawned' ? (x.live === 'stalled' ? 'stalled' : x.live === 'wait' ? 'wait' : 'run') : x.st;
const flowSel = {};  // coordinator path -> selected node key; survives live re-renders
// workflow-canvas runs name their tasks 「<단계 이름> · <실행 라벨>[ · <N>회차 | · <모델>]」 and the sub-runs they start
// 「<그래프 이름> <항목>」. Read as is, every box repeats the run label (or the graph name) and the 22-unit cut hides the part
// that tells boxes apart. So: drop the run label, put each loop round in its own lane (round-less tasks such as per-model
// reviewers join the round they were created in), give sub-runs one lane per graph labelled by item, and leave the
// parenthesised explanation out of the box (the full name stays in the tooltip). Null when the run is not canvas-named.
function canvasNames(items) {
  const segs = items.map(x => (x.name || '').split(' · '));
  const tally = {};
  segs.forEach(s => { if (s.length >= 2) tally[s[1]] = (tally[s[1]] || 0) + 1; });
  const run = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0];
  if (!run || tally[run] < 2) return null;
  const order = items.map((x, i) => i).sort((a, b) => (items[a].created || '￿').localeCompare(items[b].created || '￿'));
  const out = new Array(items.length), seen = {};
  let round = 1;
  for (const i of order) {
    const s = segs[i], name = items[i].name || '';
    if (s.length >= 2 && s[1] === run) {
      const rest = s.slice(2), r = /^(\d+)회차$/.exec(rest[rest.length - 1] || '');
      if (r) { round = Math.max(round, +r[1]); rest.pop(); }
      const stage = s[0].replace(/\s*\([^)]*\)/g, '').trim() || s[0];
      // A per-model child (「<단계> · <라벨> · <모델>」) sits next to its stage: the model alone tells it apart.
      out[i] = { lane: `${r ? +r[1] : round}회차`, label: rest.length ? '↳ ' + rest.join(' · ') : stage };
    } else {
      const sp = name.lastIndexOf(' ');
      const graph = sp > 0 ? name.slice(0, sp) : '하위 실행', item = sp > 0 ? name.slice(sp + 1) : name;
      const k = graph + '\u0000' + item, nth = seen[k] = (seen[k] || 0) + 1;
      out[i] = { lane: graph, label: nth > 1 ? `${item} · ${nth}` : item };
    }
  }
  return out;
}
function flowOf(wp) {
  // One stray task (a driver fix, a manual check) must not undo the grouping: it goes to its own 기타 lane.
  const named = wp.items.some(x => TASK_NAME.test(x.name || ''));
  const canvas = named ? null : canvasNames(wp.items);
  const nodes = new Map(), nodeOf = {}, byId = Object.fromEntries(wp.items.map(x => [x.id, x]));
  const depIds = x => { try { return JSON.parse(IX.tasks[x.id]?.deps || '[]').filter(d => byId[d]); } catch { return []; } };
  for (const [ix, x] of wp.items.entries()) {
    const m = TASK_NAME.exec(x.name || ''), role = m ? (m[3] || '').trim() || '구현' : x.name;
    const base = role.replace(/\s+(codex|claude)$/, '');
    const key = !m ? x.id : m[2] ? `${m[1]}#${m[2]}` : `${m[1]} ${base} ${depIds(x).sort().join(',')}`;
    const cv = canvas?.[ix];
    let n = nodes.get(key);
    if (!n) nodes.set(key, n = { key, lane: m ? m[1] : cv ? cv.lane : named ? '기타' : '태스크', label: !m ? (cv ? cv.label : x.name) : m[2] ? '#' + m[2] : base, items: [], deps: new Set() });
    n.items.push({ ...x, role, ist: flowItemSt(x) });
    nodeOf[x.id] = n;
  }
  for (const x of wp.items) for (const d of depIds(x)) if (nodeOf[d] !== nodeOf[x.id]) nodeOf[x.id].deps.add(nodeOf[d].key);
  const lv = new Map(), level = k => { if (lv.has(k)) return lv.get(k); lv.set(k, 0); const v = Math.max(-1, ...[...nodes.get(k).deps].map(level)) + 1; lv.set(k, v); return v; };
  const ord = r => { const i = FLOW_ROLE.indexOf(r); return i < 0 ? FLOW_ROLE.length : i; };
  for (const n of nodes.values()) {
    // Dots in creation order (one round = 구현 · 리뷰 · 리뷰 · 판정); the state reads only each role's latest task, so a
    // failed round that a retry already passed does not keep the node red.
    n.items.sort((a, b) => (a.created || '\uffff').localeCompare(b.created || '\uffff') || ord(a.role) - ord(b.role));  // planned rows (no task yet) come last
    const latest = n.latest = Object.values(Object.fromEntries(n.items.map(i => [i.role, i])));
    const has = k => latest.some(i => i.ist === k);
    n.st = ['fail', 'stalled', 'wait', 'run'].find(has) || (latest.every(i => i.ist === 'done' || i.ist === 'skip') ? 'done' : has('blocked') ? 'blocked' : 'planned');
    n.level = level(n.key);
    n.created = n.items.map(i => i.created || '').filter(Boolean).sort()[0] || '';
  }
  // A retry made under a longer name (「스냅숏 batch-3」 → 「스냅숏 batch-3 재개」) lands in a node of its own: once it
  // passes, the failed node it replaced stops counting as a failure.
  for (const n of nodes.values()) if (n.st === 'fail' && [...nodes.values()].some(o => o !== n && o.lane === n.lane && o.st === 'done' && o.created >= n.created && o.label.startsWith(n.label + ' '))) {
    n.st = 'done'; n.retried = true;
  }
  const lanes = [];
  for (const n of [...nodes.values()].sort((a, b) => a.level - b.level || a.created.localeCompare(b.created))) {
    let l = lanes.find(y => y.key === n.lane);
    if (!l) lanes.push(l = { key: n.lane, nodes: [] });
    l.nodes.push(n);
  }
  lanes.sort((a, b) => a.nodes[0].created.localeCompare(b.nodes[0].created));
  return { nodes, lanes, named, unit: canvas ? '레인' : '티켓' };
}
const ATTN = ['fail', 'stalled', 'wait'];
const flowDots = n => n.items.map(i => `<i class="${i.ist}" title="${esc(i.role)} · ${FLOW_ST[i.ist]}"></i>`).join('');
// What a node is doing now, in a few words: the first step that is not done, else how long the whole node took.
const flowNow = n => { if (n.retried) return '실패 · 재시도로 통과';
  const i = n.latest.find(x => x.ist !== 'done' && x.ist !== 'skip');
  if (!i) { const t0 = n.items.map(x => x.spawned).filter(Boolean).sort()[0], t1 = n.items.map(x => x.done).filter(Boolean).sort().pop(); return t0 && t1 ? '완료 · ' + dur(t0, t1) : '완료'; }
  return `${n.items.length > 1 ? i.role + ' ' : ''}${FLOW_ST[i.ist]}${i.spawned && !i.done ? ' · ' + dur(i.spawned) : ''}`; };
function flowBox(d, wp) {
  const f = flowOf(wp), id = 'flow:' + d.path, sel = f.nodes.get(flowSel[d.path]) ? flowSel[d.path] : null;
  const edges = [], vis = {};  // node key -> the key drawn for it (a folded node points at its fold box)
  const laneHtml = l => {
    const lid = id + ':' + l.key, attn = l.nodes.some(n => ATTN.includes(n.st)) || l.nodes.some(n => n.key === sel);
    // famMin[lid] = the lane is open (default: while not all done); attention or the picked node keeps it open.
    const allDone = l.nodes.every(n => n.st === 'done'), open = attn || (famMin[lid] ?? !allDone);
    let lead = 0;
    while (lead < l.nodes.length && l.nodes[lead].st === 'done' && l.nodes[lead].key !== sel) lead++;
    const fold = lead >= 2 && !famMin[lid + ':done'] ? lead : 0;  // famMin[...:done] = the user unfolded them
    const c = k => l.nodes.filter(n => n.st === k).length;
    const sum = `${l.nodes.length > 1 ? `완료 ${c('done')}/${l.nodes.length}` : FLOW_ST[l.nodes[0].st]}${c('run') ? ` · 실행 <b style="color:var(--run)">${c('run')}</b>` : ''}${l.nodes.filter(n => ATTN.includes(n.st)).length ? ` · 주의 <b style="color:var(--bad)">${l.nodes.filter(n => ATTN.includes(n.st)).length}</b>` : ''}`;
    const box = n => { vis[n.key] = n.key;
      return `<button class="fl-n ${n.st}${n.key === sel ? ' sel' : ''}" data-k="${esc(n.key)}" title="${esc(n.items.map(i => `${i.role} · ${FLOW_ST[i.ist]}`).join('\n'))}">
        <span class="fl-k">${esc(cutW(n.label, 22))}</span><span class="fl-dots">${flowDots(n)}</span><span class="fl-s">${esc(flowNow(n))}</span></button>`; };
    let body = '';
    if (open) {
      if (fold) { const fk = 'fold:' + l.key; l.nodes.slice(0, fold).forEach(n => (vis[n.key] = fk));
        body += `<button class="fl-n fl-fold done" data-k="${esc(fk)}" data-fold="${esc(lid + ':done')}" title="눌러서 펼치기">✓ 완료 ${fold}<span class="fl-s">${esc(l.nodes[0].label)} … ${esc(l.nodes[fold - 1].label)}</span></button>`; }
      body += l.nodes.slice(fold).map(box).join('');
      if (lead >= 2 && !fold) body += `<button class="act" data-fold="${esc(lid + ':done')}" data-unfold="1">완료 ${lead}개 접기</button>`;
    } else l.nodes.forEach(n => (vis[n.key] = 'lane:' + l.key));
    return `<div class="fl-lane${open ? ' open' : ''}"${open ? '' : ` data-k="${esc('lane:' + l.key)}"`}>
      ${f.named || f.lanes.length > 1 ? `<button class="fl-lh" data-flane="${esc(lid)}" data-open="${open ? 1 : 0}" aria-expanded="${open}"><span class="tk-arrow">${open ? '▾' : '▸'}</span><b>${esc(l.key)}</b><span>${sum}</span></button>` : ''}
      ${open ? `<div class="fl-ns">${body}</div>` : ''}</div>`;
  };
  // Finished tickets fold into one 「✓ 완료 티켓 N」 line on top, so the open lanes are what needs looking at.
  // famMin[gk] = the user spread them out; a lane the user opened or the picked node keeps its own line.
  const gk = id + ':alldone';
  const doneLanes = f.lanes.length > 1 ? f.lanes.filter(l => l.nodes.every(n => n.st === 'done') && !l.nodes.some(n => n.key === sel) && famMin[id + ':' + l.key] !== true) : [];
  const grouped = doneLanes.length >= 2 && !famMin[gk];
  let lanes = f.lanes.filter(l => !grouped || !doneLanes.includes(l)).map(laneHtml).join('');
  if (grouped) {
    doneLanes.forEach(l => l.nodes.forEach(n => (vis[n.key] = 'lanes:done')));
    const names = doneLanes.map(l => l.key).join(' · ');
    lanes = `<div class="fl-lane"><button class="fl-lh" data-k="lanes:done" data-fold="${esc(gk)}" title="눌러서 ${f.unit}별로 펼치기"><span class="tk-arrow">▸</span><b>✓ 완료 ${f.unit} ${doneLanes.length}</b><span>${esc(cutW(names, 80))}</span></button></div>` + lanes;
  } else if (doneLanes.length >= 2) lanes += `<button class="act" data-fold="${esc(gk)}" data-unfold="1">완료 ${f.unit} ${doneLanes.length}개 한 줄로 접기</button>`;
  for (const n of f.nodes.values()) for (const k of n.deps) { const a = vis[k], b = vis[n.key];
    if (a && b && a !== b && !edges.some(e => e.a === a && e.b === b)) edges.push({ a, b }); }
  const pick = sel && f.nodes.get(sel);
  const attn = [...f.nodes.values()].filter(n => ATTN.includes(n.st));
  const row = i => { const w = i.sess, name = `<span class="ic ${i.ist}">${WP_IC[i.st] || ''}</span>${esc(i.role)}`;
    return `<div class="fl-row">${w ? `<a href="#s=${encodeURIComponent(w.path)}">${name}</a>` : `<span>${name}</span>`}<span class="fl-rs">${FLOW_ST[i.ist]}${w ? ' · ' + esc(modelName(w.model)) : ''}${i.spawned ? ' · ' + (i.done ? dur(i.spawned, i.done) : dur(i.spawned) + '째') : ''}${w ? ' · ' + usd(agg(w).cost) : ''}</span></div>`; };
  const panel = pick ? `<div class="fl-ph"><b>${esc(pick.lane === '태스크' ? '' : pick.lane + ' ')}${esc(pick.label)}</b><span class="st">${FLOW_ST[pick.st]}</span><button class="act" data-fsel="">닫기</button></div>
      ${pick.items.map(row).join('')}${pick.deps.size ? `<div class="st fl-dep">선행: ${[...pick.deps].map(k => esc(f.nodes.get(k)?.lane === pick.lane ? f.nodes.get(k).label : k)).join(', ')}</div>` : ''}
      <div class="st fl-dep">아래 워커 표가 이 노드의 워커로 걸러집니다.</div>`
    : `<div class="fl-ph"><b>노드를 누르면 여기에 단계별 워커</b></div>${attn.length ? `<div class="st" style="margin:6px 0 4px">주의가 필요한 노드</div>${attn.map(n => `<button class="fl-n ${n.st} fl-mini" data-k="${esc(n.key)}"><span class="fl-k">${esc(n.lane === '태스크' ? '' : n.lane + ' ')}${esc(n.label)}</span><span class="fl-s">${esc(flowNow(n))}</span></button>`).join('')}` : '<div class="st" style="margin-top:6px">주의가 필요한 노드 없음</div>'}`;
  return `<div class="fl"><div class="fl-wrap"><div class="fl-lanes">${lanes}</div><svg class="fl-edges" data-edges="${esc(JSON.stringify(edges))}"></svg></div>
    <div class="fl-panel">${panel}</div></div>
    <div class="legend fl-leg">${['done', 'run', 'wait', 'stalled', 'fail', 'blocked', 'planned', 'skip'].map(k => `<span><i class="fl-sw ${k}"></i>${FLOW_ST[k]}</span>`).join('')}<span class="st">점 하나 = 태스크 하나, 만든 순서 (${f.named ? '구현 · 리뷰 codex · 리뷰 claude · 판정' : '태스크'}), 화살표 = deps</span></div>`;
}
// The flow graph and worker table sit on a session page and on a script driver's page: redraw whichever is open.
const reDetail = () => { const sv = saveScroll(); const r = route(); if (r.v === 'driver') renderDriver(r.id); else renderSession(); restoreScroll(sv); };
let flRO = null;
function flowBind(d) {
  flRO?.disconnect();
  const wrap = $('#view .fl-wrap');
  if (!wrap) return;
  const svg = wrap.querySelector('.fl-edges'), edges = JSON.parse(svg.dataset.edges || '[]');
  const draw = () => {
    const o = wrap.getBoundingClientRect(), at = k => wrap.querySelector(`[data-k="${CSS.escape(k)}"]`);
    svg.setAttribute('width', wrap.scrollWidth); svg.setAttribute('height', wrap.scrollHeight);
    svg.innerHTML = `<defs><marker id="fl-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z"/></marker></defs>`
      + edges.map(e => { const A = at(e.a), B = at(e.b); if (!A || !B) return '';
        const a = A.getBoundingClientRect(), b = B.getBoundingClientRect(), x = r => r.left - o.left, y = r => r.top - o.top;
        let p;
        if (Math.abs(a.top - b.top) < a.height / 2 && b.left >= a.right) {  // same row, left to right
          const x1 = x(a) + a.width, y1 = y(a) + a.height / 2, x2 = x(b) - 2, y2 = y(b) + b.height / 2, c = Math.max(8, (x2 - x1) / 2);
          p = `M${x1},${y1} C${x1 + c},${y1} ${x2 - c},${y2} ${x2},${y2}`;
        } else {  // wrapped to a later row (or another lane): bottom to top
          const x1 = x(a) + a.width / 2, y1 = y(a) + a.height, x2 = x(b) + b.width / 2, y2 = y(b) - 2, c = Math.max(10, (y2 - y1) / 2);
          p = `M${x1},${y1} C${x1},${y1 + c} ${x2},${y2 - c} ${x2},${y2}`;
        }
        return `<path class="fl-e${e.a === flowSel[d.path] || e.b === flowSel[d.path] ? ' on' : ''}" d="${p}" marker-end="url(#fl-arr)"/>`; }).join('');
  };
  draw();
  flRO = new ResizeObserver(draw); flRO.observe(wrap);
  const rerender = reDetail;
  $('#view').querySelectorAll('.fl [data-k]:not([data-fold])').forEach(b => b.onclick = () => {
    const k = b.dataset.k; if (k.startsWith('lane:')) return;
    flowSel[d.path] = flowSel[d.path] === k ? null : k; rerender(); });
  $('#view').querySelectorAll('.fl [data-fold]').forEach(b => b.onclick = () => {
    famMin[b.dataset.fold] = !b.dataset.unfold;
    try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
    rerender(); });
  $('#view').querySelectorAll('.fl [data-flane]').forEach(b => b.onclick = () => {
    famMin[b.dataset.flane] = b.dataset.open !== '1';
    try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
    rerender(); });
  $('#view').querySelectorAll('.fl [data-fsel]').forEach(b => b.onclick = () => { flowSel[d.path] = null; rerender(); });
}

// The coordinator's workers as one row each. State filter (진행 중 · 주의 · 완료 · 전체) and a name search; a node picked
// in the flow graph narrows the table to that node's workers instead.
const wtab = { f: null, q: '' };
const WT_F = { open: ['진행 중', s => OPEN(status(s)) || s.decision], attn: ['주의', s => ['stalled', 'wait'].includes(status(s)) || s.decision], done: ['완료', s => ['done', 'idle'].includes(status(s))], all: ['전체', () => true] };
function workerTable(d, kids, wp) {
  const node = flowSel[d.path] && wp && flowOf(wp).nodes.get(flowSel[d.path]);
  // A picked node lists its own sessions: a driver script may have launched them, so they need not be direct workers.
  const only = node && [...new Map(node.items.filter(i => i.sess).map(i => [i.sess.path, i.sess])).values()];
  const fk = wtab.f || 'open';  // finished workers stay folded until asked for
  const q = wtab.q.trim().toLowerCase();
  const rows = (only || kids.filter(WT_F[fk][1])).filter(s => !q || nameOf(s).toLowerCase().includes(q));
  const tr = s => { const a = agg(s), st = status(s);
    return `<tr class="wt-r${ATTN.includes(st) || s.decision ? ' attn' : ''}"><td><a href="#s=${encodeURIComponent(s.path)}">${esc(nameOf(s))}</a>${s.decision ? ' <span class="badge dec">결정 대기</span>' : ''}</td><td>${pill(st, s)}</td><td>${modelChip(s.model)}</td>
      <td class="n">${s.started ? dur(s.started, OPEN(st) ? null : s.last_ts) : '–'}</td><td class="n">${fmt(a.turns)}</td><td class="n">${usd(a.cost)}</td></tr>`; };
  const ctl = only ? `<span class="chip" style="--c:var(--accent)">${esc(node.lane === '태스크' ? '' : node.lane + ' ')}${esc(node.label)} 의 워커 <i>${rows.length}</i></span><button class="act" data-fsel="">전체 보기</button>`
    : `<span class="seg" id="wt-f">${Object.entries(WT_F).map(([k, [l, fn]]) => `<button data-k="${k}" class="${k === fk ? 'on' : ''}">${l} ${kids.filter(fn).length}</button>`).join('')}</span>`;
  return `<div class="wt-h">${ctl}<input class="field" id="wt-q" type="search" placeholder="이름 검색" value="${esc(wtab.q)}" aria-label="워커 이름 검색"></div>
    ${rows.length ? `<div class="tscroll"><table class="wt-t"><tr><th>워커</th><th>상태</th><th>모델</th><th class="n">소요</th><th class="n">턴</th><th class="n">비용</th></tr>${byRank(rows, sessRank).map(tr).join('')}</table></div>` : `<div class="st" style="margin:8px 0">${fk === 'open' && !only && !q ? '진행 중인 워커가 없습니다. 끝난 워커는 「완료」에서 봅니다.' : '해당하는 워커가 없습니다.'}</div>`}`;
}
function workerTableBind(d) {
  const rerender = reDetail;
  $('#view').querySelectorAll('#wt-f button').forEach(b => b.onclick = () => { wtab.f = b.dataset.k; rerender(); });
  $('#view').querySelectorAll('.wt-h [data-fsel]').forEach(b => b.onclick = () => { flowSel[d.path] = null; rerender(); });
  const q = $('#wt-q');
  if (q) q.oninput = () => { wtab.q = q.value; const pos = q.selectionStart; rerender(); const n = $('#wt-q'); n.focus(); n.setSelectionRange(pos, pos); };
}

// Per-session detail state in adash.dsec (the picked tab, under 'tab').
let dsec = {};
try { dsec = JSON.parse(localStorage.getItem('adash.dsec') || '{}'); } catch {}
const secOpen = (d, k, dflt) => dsec[d.path]?.[k] ?? dflt;
function secSave(d, k, v) {
  (dsec[d.path] ||= {})[k] = v;
  try { localStorage.setItem('adash.dsec', JSON.stringify(dsec)); } catch {}
}

// Three step lines over time: tasks planned, workers spawned, tasks settled.
function wpChart(d) {
  const el = $('#wp-chart'), wp = el && workerPlan(d.own_handle, delegatedOf(d));
  if (!wp) return;
  const ev = k => wp.items.map(x => x[k]).filter(Boolean).map(t => toDate(t).getTime()).sort((a, b) => a - b);
  const S = [['created', 'var(--muted)', '계획', '4 3'], ['spawned', 'var(--ok)', '생성', ''], ['done', 'var(--done)', '완료', '']].map(([k, c, n, da]) => ({ c, n, da, t: ev(k) }));
  const all = S.flatMap(x => x.t);
  if (!all.length) return;
  const t0 = Math.min(...all), t1 = Math.max(wp.live || wp.waiting ? Date.now() : Math.max(...all), t0 + 60e3);
  const w = el.clientWidth || 600, h = 160, pl = 28, pr = 10, pt = 8, pb = 20, iw = w - pl - pr, ih = h - pt - pb, max = wp.total;
  const X = t => pl + (t - t0) / (t1 - t0) * iw, Y = v => pt + ih - v / max * ih;
  let g = `<svg width="${w}" height="${h}">`;
  for (let v = 0; v <= max; v += Math.max(1, Math.ceil(max / 5))) g += `<line x1="${pl}" x2="${w - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pl - 5}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`;
  for (const x of S) {
    if (!x.t.length) continue;
    let p = `M${pl},${Y(0)}`;
    x.t.forEach((t, i) => p += ` H${X(t)} V${Y(i + 1)}`);
    g += `<path d="${p} H${pl + iw}" fill="none" stroke="${x.c}" stroke-width="2" ${x.da ? `stroke-dasharray="${x.da}"` : ''}/>`;
  }
  g += `<text x="${pl}" y="${h - 4}">${hhmm(new Date(t0).toISOString())}</text><text x="${w - pr}" y="${h - 4}" text-anchor="end">${wp.live || wp.waiting ? '지금' : hhmm(new Date(t1).toISOString())}</text>`;
  el.innerHTML = g + `</svg><div class="legend">${S.map(x => `<span><i style="background:${x.c}"></i>${x.n} ${x.t.length}</span>`).join('')}</div>`;
}

// ---------- manual idle (stored by the server, shared across devices) ----------
async function pref(action, paths, undo) {
  await api.pref(action, paths);
  await refresh();
  if (undo) toast(undo.msg, () => pref(undo.action, paths));
}
// 「응답 없음 모두 유휴로」: every 응답 없음 session at once, workers included, in one undoable step.
const stalledPaths = () => (state.all || state.sessions).filter(s => status(s) === 'stalled').map(s => s.path);
const stalledAllBtn = () => { const n = stalledPaths().length; return n ? `<button class="act idle-w" data-act="idle-stalled" title="응답 없음 세션을 모두 유휴로 표시 (새 기록이 생기면 자동으로 풀림)">응답 없음 ${n} 모두 유휴로</button>` : ''; };
const toast = (msg, onUndo) => $('#toast').show(msg, onUndo ? { action: '되돌리기', onAction: onUndo } : {});
function actBtns(s, big) {
  const st = status(s), cls = big ? 'act big' : 'act';
  const idle = s.manual_idle ? `<button class="${cls} idle-w" data-act="unidle" data-path="${esc(s.path)}" title="수동 유휴를 풀고 자동 판정으로">자동 상태</button>`
    : st !== 'idle' && st !== 'done' ? `<button class="${cls} idle-w" data-act="idle" data-path="${esc(s.path)}" title="유휴로 표시 (새 기록이 생기면 자동으로 풀림)">유휴로</button>`
    : `<button class="${cls} idle-w slot" tabindex="-1" aria-hidden="true">유휴로</button>`;  // placeholder keeps the layout fixed
  // On a card the Orca buttons go to the bottom row (orcaBtns), so the state pill keeps its 「· n시간 전」.
  return `<span class="acts">${big ? orcaBtns(s, true) : ''}${pinBtn(s, cls)}${idle}</span>`;
}
// ☆/★: pin a session to the top of the agents list (kept by its server, so every device shows it pinned). The session
// page's detail comes from /api/session, which carries pinned as the snapshot row does.
const pinBtn = (s, cls) => `<button class="${cls} pin${s.pinned ? ' on' : ''}" data-act="${s.pinned ? 'unpin' : 'pin'}" data-path="${esc(s.path)}" aria-pressed="${!!s.pinned}" title="${s.pinned ? '고정 풀기' : '에이전트 목록 맨 위에 고정 (필터에 걸려도 보임)'}">${s.pinned ? '★' : '☆'}</button>`;
// 「Orca 에서 열기」 only where the server found the connected Orca terminal the agent runs in.
const focusBtn = (handle, big) => handle ? `<button class="${big ? 'act big' : 'act'} accent" data-act="focus" data-handle="${esc(handle)}" title="Orca 에서 이 터미널 탭으로 전환">Orca 에서 열기</button>` : '';
// 「Orca 에서 열기」 + 「닫기」 for a session (prompts go through the chat: the session page's box, a card's sheet). The
// session page's detail object comes from /api/session, which has no orca_focus; the snapshot row does. Closing a running agent is allowed; the confirm dialog warns about it.
// A terminal being closed (closing) shows no buttons from the click on, as once it is gone; a failed close puts them back.
function orcaBtns(s, big) {
  const focus = s.orca_focus ?? state.all?.find(x => x.path === s.path)?.orca_focus;
  if (!focus || closing.has(focus)) return '';
  const cls = big ? 'act big' : 'act';
  return `${focusBtn(focus, big)}<button class="${cls} danger" data-act="close" data-handle="${esc(focus)}" data-path="${esc(s.path)}" title="Orca 에서 이 터미널을 닫음 (세션 기록은 남음)">닫기</button>`;
}
// Fold a repository group of a driver plan (agents list and session page alike).
document.addEventListener('click', e => {
  const b = e.target.closest('[data-rtoggle]');
  if (!b) return;
  e.stopPropagation();
  famMin[b.dataset.rtoggle] = b.dataset.open !== '1';  // true = open, as for the ticket rows inside
  try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
  render();
}, true);
// Capture phase: the button acts and the card under it does not open.
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  e.stopPropagation(); e.preventDefault();
  const a = b.dataset.act, p = b.dataset.path, all = state.all || state.sessions;
  const s = all.find(x => x.path === p), name = s ? nameOf(s) : '';
  if (a === 'idle') pref('idle', [p], { msg: `"${cut(name, 30)}" 유휴로 표시`, action: 'unidle' });
  else if (a === 'unidle') pref('unidle', [p]);
  else if (a === 'pin' || a === 'unpin') pref(a, [p]).then(() => { if (route().v === 'session') reDetail(); });
  else if (a === 'idle-stalled') { const ps = stalledPaths(); if (ps.length) pref('idle', ps, { msg: `응답 없음 ${ps.length}개 유휴로 표시`, action: 'unidle' }); }
  else if (a === 'close') closeOrca(s, name, b.dataset.handle);
  else if (a === 'focus') api.focus(b.dataset.handle).then(r => toast(r.status === 200 ? 'Orca 에서 열었습니다' : r.body?.error || `Orca 전환 실패 (${r.status})`))
    .catch(() => toast('대시보드 서버에 보내지 못했습니다'));
}, true);

// 「닫기」: confirm, then close the session's Orca terminal. A coordinator also offers its tree (orca_close_tree, as the
// server mapped it: workers' terminals and the scripts it opened), checked by default; the server closes those first.
// On a phone the dialog drops the Orca/CLI detail (the terminal is not in reach there) and says only what happens.
const isLive = x => status(x) === 'run' || agg(x).live;
const PHONE = matchMedia('(max-width: 500px)');
const closing = new Set();

// In-page replacements for alert / confirm / prompt: Aside's browser (and some embedded webviews) block the native
// dialogs, so a confirm came back false and the action silently did nothing. One <dialog>, one question at a time.
let uiQueue = Promise.resolve();
function uiDialog(msg, { ok = '확인', cancel = '취소', input = null, danger = false } = {}) {
  const run = () => new Promise(res => {
    let d = $('#ui-dlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'ui-dlg'; d.className = 'dialog'; document.body.appendChild(d); }
    d.innerHTML = `<form method="dialog"><p class="ui-msg">${esc(msg)}</p>
      ${input != null ? `<input class="field" name="v" value="${esc(input)}" style="width:100%">` : ''}
      <div class="dialog-btns">${cancel ? `<button class="act big" value="">${esc(cancel)}</button>` : ''}<button class="act big ${danger ? 'danger' : 'accent'}" value="ok">${esc(ok)}</button></div></form>`;
    const v = d.querySelector('[name=v]');
    d.onclose = () => res(d.returnValue === 'ok' ? (v ? v.value : true) : (v ? null : false));
    d.returnValue = '';
    d.showModal();
    (v || d.querySelector('button[value=ok]')).focus();
  });
  return (uiQueue = uiQueue.then(run, run));
}
const uiAlert = msg => uiDialog(msg, { cancel: '' });
const uiConfirm = (msg, opt) => uiDialog(msg, opt);
const uiPrompt = (msg, def = '') => uiDialog(msg, { input: def });
function closeOrca(s, name, handle) {
  const below = s?.orca_close_tree || [], all = state.all || state.sessions;
  const kids = all.filter(x => x.orca_focus && below.includes(x.orca_focus));
  const busy = kids.filter(isLive).length, scripts = below.length - kids.length;
  const warn = t => `<p class="dialog-warn">⚠ ${t}</p>`, phone = PHONE.matches;
  let d = $('#close-dlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'close-dlg'; d.className = 'dialog'; document.body.appendChild(d); }
  d.innerHTML = phone ? `<form method="dialog">
    <h3>"${esc(cut(name, 24))}" 닫을까요?</h3>
    ${s && isLive(s) ? warn('실행 중인 작업이 바로 끊깁니다.') : ''}
    <p>에이전트가 종료됩니다. 기록은 남아 나중에 이어 갈 수 있어요.</p>
    ${below.length ? `<label class="cd-tree"><input type="checkbox" name="cascade" checked> 하위 ${below.length}개도 함께 닫기</label>
      ${busy ? warn(`하위 ${busy}개가 실행 중입니다.`) : ''}` : ''}
    <div class="dialog-btns"><button class="act big" value="">취소</button><button class="act big danger" value="ok">닫기</button></div></form>`
  : `<form method="dialog">
    <h3>"${esc(cut(name, 40))}" 의 Orca 터미널을 닫을까요?</h3>
    ${s && isLive(s) ? warn('지금 실행 중입니다. 진행 중인 응답·도구 실행이 그 자리에서 끊깁니다.') : ''}
    <p>에이전트 프로세스가 끝납니다. 세션 기록은 남아 claude --resume 으로 이어 갈 수 있습니다.</p>
    ${below.length ? `<label class="cd-tree"><input type="checkbox" name="cascade" checked> 하위 터미널 ${below.length}개도 함께 닫기
      <span class="st">(${[kids.length && `워커 ${kids.length}`, scripts && `스크립트 ${scripts}`].filter(Boolean).join(' · ')}, 하위부터 닫음)</span></label>
      ${busy ? warn(`하위 워커 ${busy}개가 실행 중입니다.`) : ''}` : ''}
    <div class="dialog-btns"><button class="act big" value="">취소</button><button class="act big danger" value="ok">닫기</button></div></form>`;
  d.onclose = () => {
    if (d.returnValue !== 'ok') return;
    const sheet = $('#chat-dlg');
    if (sheet?.open && sheet.dataset.path === s?.path) sheet.close();
    const cascade = !!d.querySelector('[name=cascade]')?.checked, hs = [handle, ...(cascade ? below : [])];
    hs.forEach(h => closing.add(h));
    render();
    const fail = msg => { hs.forEach(h => closing.delete(h)); render(); toast(msg); };
    api.close(handle, cascade).then(r => {
      if (r.status !== 202) return fail(r.body?.error || `닫기 실패 (${r.status})`);
      followClose(r.body.job, name, hs, fail);
    }).catch(() => fail('대시보드 서버에 보내지 못했습니다'));
  };
  d.returnValue = '';
  d.showModal();
}

// The server closes terminals in the background (each takes seconds; a busy Orca can take half a minute). The buttons
// are already gone, so a clean close says nothing; a failure puts back the terminals still open and says why.
async function followClose(job, name, hs, fail) {
  const who = `"${cut(name, 30)}"`, t0 = Date.now();
  let j = null;
  while (Date.now() - t0 < 10 * 60e3) {
    await new Promise(r => setTimeout(r, 1500));
    try { j = await api.closeJob(job); } catch { continue; }
    if (!j) return fail(`${who} 닫기 결과를 찾을 수 없습니다 (대시보드 서버가 재시작됨)`);
    if (j.state === 'done') break;
  }
  if (j?.state !== 'done') return fail(`${who} 닫기가 10분 넘게 끝나지 않았습니다`);
  const self = j.failed.find(f => f.handle === j.handle), below = j.failed.filter(f => f.handle !== j.handle);
  // Refresh first so the closed terminals' buttons do not flash back from a snapshot that still lists them.
  await refresh().catch(() => {});
  hs.filter(h => !j.failed.some(f => f.handle === h)).forEach(h => closing.delete(h));
  if (!j.failed.length) return render();
  fail(self ? `${who} 닫기 실패: ${self.error}${below.length ? ` · 하위 ${below.length}개도 실패` : ''}`
    : `${who} 하위 ${below.length}개 닫기 실패: ${below[0].error}`);
}

const mcpName = n => n.replace(/^claude_ai_/, '').replace(/^plugin_([^_]+)_.*/, '$1').replace(/_/g, ' ');
const chipRow = (label, counts, color, nm = x => x) => {
  const e = Object.entries(counts || {}).sort((a, b) => b[1] - a[1]);
  return `<div class="chips"><b>${label}</b>${e.length ? e.map(([n, c]) => `<span class="chip" style="--c:var(${color})">${esc(nm(n))} <i>${c}</i></span>`).join('') : '<span class="st">없음</span>'}</div>`;
};

// A worker made for a box the driver added after start: what added it and why (same as its 외부 워커 계획 row).
const addedHtml = s => { const x = s.role === 'worker' && (s.task_ids || [s.task_id]).map(id => IX.addedBy[id]).find(Boolean);
  if (!x) return '';
  const why = xpReason(x) || '기록 없음';
  return `<div class="c-top c-added" title="추가 사유: ${esc(why)}"><span class="badge">추가: ${esc(XP_FIX[x.fix_source] || x.fix_source)}${xpRound(x) ? ` ${xpRound(x)}차` : ''}</span><span class="xp-why">사유: ${esc(why)}</span></div>`; };
function card(s, cls) {
  const a = agg(s), win = s.ctx_window, pct = win ? Math.min(100, s.ctx_now / win * 100) : 0;
  const own = status(s), st = subBg(s, a, own), la = s.last_action;
  const t = s.role === 'worker' ? IX.tasks[s.task_id] : null;
  const role = s.role === 'coordinator' ? '<span class="badge coord">코디네이터</span>' : isSubCoord(s) ? '<span class="badge subcoord">하위 코디네이터</span>' : s.role === 'worker' ? `<span class="badge worker"${s.viaScript ? ` title="${esc(s.viaScript)} 스크립트가 띄운 워커"` : ''}>워커${s.viaScript ? ' · 스크립트' : ''}</span>` : s.automation ? `<span class="badge" title="Orca 자동화 「${esc(s.automation.name || '')}」가 띄운 실행 — 턴이 끝나면 완료로 접는다">자동화</span>` : '';
  const dq = s.decision?.questions?.[0]?.question;
  return `<div class="card ${cls || ''} st-${st}${s.decision ? ' dec' : ''}" data-path="${esc(s.path)}">
    <div class="c-top"><span class="c-title" title="${esc(nameOf(s))}">${esc(nameOf(s))}</span>${s.decision ? '<span class="badge dec" title="카드를 열면 답할 수 있습니다">결정 대기</span>' : ''}${role}</div>
    <div class="c-top">${pill(st, s)}${actBtns(s)}</div>
    ${dq ? `<div class="now dq" title="${esc(dq)}"><b>질문</b> ${esc(dq)}</div>` : `<div class="now" title="${esc(la?.text || '')}">${la ? `<b>${st === 'run' ? '지금' : '마지막'}</b>${esc(NOW_ROLE[la.role] || '')} · ${esc(la.text)}` : ''}</div>`}
    <div class="c-top">${modelChip(s.model)}<span class="badge">${s.kind}</span>${srvBadge(s)}${t ? `<span class="badge" style="color:${STATUS_COLOR(t.status)};border-color:currentColor">태스크 ${esc(t.status)}</span>` : ''}</div>
    ${addedHtml(s)}
    <div class="c-metrics">
      <div class="m"><span>턴</span><b>${fmt(a.turns)}</b></div>
      <div class="m" title="${ctxTitle(s)}"><span>컨텍스트</span><b class="${ctxLvl(s)}">${fmt(s.ctx_now)}</b></div>
      <div class="m"><span>비용</span><b>${usd(a.cost)}</b>${a.cost != null && !a.costKnown ? '<small>+</small>' : ''}</div>
      <div class="m" title="${esc(Object.entries(a.uses.both_use).sort((x, y) => y[1] - x[1]).map(([n, c]) => `${METRICS.both.nm(n)} ${c}회`).join(', ') || '스킬·MCP 호출 없음')}"><span>스킬·MCP</span><b>${fmt(a.skills + a.mcp)}</b></div>
      ${lifeMetric(s)}
    </div>
    <div class="ctxbar"><div class="${ctxLvl(s)}" style="width:${pct}%"></div></div>
    ${s.plan ? `<div>${pbar(missed(s.plan, ENDED(st)))}${planLine(s.plan, ENDED(st))}</div>` : ''}
    ${e2eCardHtml(s)}${testCardHtml(s)}
    <div class="c-foot"><span title="${esc(placeLabel(s.place))}">${a.subs.length ? `서브에이전트 ${a.subs.length} 포함 · ` : ''}▣ ${esc(wtShort(s.place))}</span>${s.orca_focus ? `<span class="acts">${orcaBtns(s)}</span>` : ''}</div>
  </div>`;
}

// Coordinators can collapse their worker list into a card-sized summary with a status donut.
// Default: collapsed when every agent below the coordinator is done or idle.
const BG_COLOR = 'color-mix(in srgb, var(--ok) 50%, var(--muted))';
let famMin = {};
try { famMin = JSON.parse(localStorage.getItem('adash.min') || '{}'); } catch {}
const DONUT = [['run', 'var(--ok)'], ['bg', BG_COLOR], ['stalled', 'var(--bad)'], ['wait', 'var(--warn)'], ['done', 'var(--done)'], ['idle', 'var(--idle)'], ['blocked', 'color-mix(in srgb, var(--warn) 45%, transparent)'], ['planned', 'color-mix(in srgb, var(--muted) 45%, transparent)'], ['starting', 'color-mix(in srgb, var(--accent) 45%, transparent)'], ['unborn', 'color-mix(in srgb, var(--muted) 18%, transparent)']];
// 「실행 중만」: inside a running tree keep only live sessions and the coordinators above them; finished leaves,
// pending placeholders and finished drivers drop out. Folding still works: a live tree starts open by default
// (isMin only auto-folds when everything below is done), and a manual fold is kept.
// A session that just stopped stays in the filtered view for LIVE_GRACE after its last record (subagents included):
// a driver often pauses between one worker ending and the next starting, and the tree should not flicker meanwhile.
const LIVE_GRACE = 60e3;
const liveNow = s => agg(s).live || status(s) === 'bg' || Date.now() - Math.max(...[s, ...(IX.subsOf[s.id] || [])].map(x => msOf(x.last_ts) || 0)) < LIVE_GRACE;
// A subagent runs in its parent's terminal.
const inOrca = s => !!(s.orca_focus || (s.parent && IX.byId[s.parent]?.orca_focus));
const inBrzo = s => !!(s.brzo || (s.parent && IX.byId[s.parent]?.brzo));
// 「Orca 에 열린 것만」·「Brzo 에 열린 것만」: off = every session; on = open in a chosen one (either, when both are on).
const onlyOpen = () => onlyOrca || onlyBrzo;
const inOpen = s => (onlyOrca && inOrca(s)) || (onlyBrzo && inBrzo(s));
const filtering = () => onlyLive || onlyOpen();
// A pin keeps a session visible in the live view, but still requires an open terminal in the Orca view.
const liveSess = w => (!onlyOpen() || inOpen(w)) && (w.pinned || !onlyLive || liveNow(w));
// Pinned first: a family holding a pinned session (any depth), and a pinned session among its siblings.
const famPinned = f => f.members.some(m => m.pinned);
const PIN_LEAD = 100, pinnedR = r => r < -PIN_LEAD / 2;  // an order rank lowered by PIN_LEAD (ranks run from -1)
const liveFam = f => !filtering() || f.members.some(liveSess) || (onlyLive && !onlyOpen() && f.live);
// A script driver stays only while one of its sessions passes the filters (its own terminal does not count).
const liveDrv = d => !filtering() || d.workers.some(liveSess);
const shut = f => isMin(f);
const isMin = f => f.coord && !f.members.some(m => m.decision) && (famMin[f.key] ?? (!workerPlan(f.handle, f.extra)?.waiting && f.members.filter(m => m !== f.coord).every(m => ['done', 'idle'].includes(status(m)))));
const donut = (counts, total) => `<ds-donut segments="${DONUT.filter(([k]) => counts[k]).map(([k, c]) => `${counts[k]} ${c}`).join('; ')}" value="${counts.done || 0}/${total}" caption="완료"></ds-donut>`;
function miniFam(f) {
  const s = f.coord, below = f.members.filter(m => m !== s);
  const counts = below.reduce((a, m) => (a[status(m)] = (a[status(m)] || 0) + 1, a), {});
  // Tasks the coordinator (or its driver scripts) planned but no worker session has picked up yet.
  const pc = pendCounts(workerPlan(f.handle, f.extra), planExtra(s));
  for (const [k] of PEND) if (pc[k]) counts[k] = pc[k];
  const pend = pc.blocked + pc.planned + pc.starting + pc.unborn;
  // Sessions a driver plan lists but Orca has no task for yet: under a driver waiting only for a launch slot
  // they are 기동 대기, otherwise (hold, predecessors, or inside a running driver) 생성 예정.
  const total = below.length + pend;
  const own = status(s), sub = isSubCoord(s);
  return `<div class="card mini-fam ${sub ? '' : 'coord'} st-${f.st === 'run' ? 'run' : own}" data-path="${esc(s.path)}">
    <div class="c-top"><span class="c-title" title="${esc(nameOf(s))}">${esc(nameOf(s))}</span>${sub ? '<span class="badge subcoord">하위 코디네이터</span>' : '<span class="badge coord">코디네이터</span>'}</div>
    <div class="c-top">${pill(own, s)}${actBtns(s)}</div>
    <div class="c-top">${modelChip(s.model)}<span class="badge">${s.kind}</span>${srvBadge(s)}</div>
    <div class="mini-body">${donut(counts, total || 1)}
      <div class="mini-leg">${DONUT.filter(([k]) => counts[k]).map(([k, c]) => `<span${PEND_TIP[k] ? ` title="${PEND_TIP[k]}"` : ''}><i style="background:${c}${PEND_TIP[k] ? ';outline:1px dashed var(--muted);outline-offset:-1px' : ''}"></i>${ST_LABEL[k]} <b>${counts[k]}</b></span>`).join('') || '<span class="st">하위 에이전트 없음</span>'}</div></div>
    ${(() => { const wp = workerPlan(f.handle, f.extra); return wp ? wpBar(wp, planExtra(f.coord)) : ''; })()}
    ${ipListHtml(f)}
    <div class="c-metrics">
      <div class="m"${pend ? ` title="세션 ${below.length} + ${PEND.filter(([k]) => pc[k]).map(([k, l]) => l + ' ' + pc[k]).join(' + ')}"` : ""}><span>하위</span><b>${total}</b></div>
      <div class="m" title="${ctxTitle(s)}"><span>컨텍스트</span><b class="${ctxLvl(s)}">${fmt(s.ctx_now)}</b></div><div class="m"><span>합계 비용</span><b>${usd(f.cost)}${f.costKnown ? '' : '+'}</b></div><div class="m"><span>합계 턴</span><b>${fmt(f.turns)}</b></div>${lifeMetric(s)}</div>
    ${ctxBar(s)}
    <div class="c-foot"><span>${f.runs[0] ? 'Run · ' + esc(f.runs[0].objective) : esc((s.cwd || '').split('/').pop())}</span><button class="tgl" data-toggle="${esc(f.key)}">▸ 펼치기</button></div>
  </div>`;
}

// wk: in 「워크트리별」, the worktree being drawn. Workers and sub-trees running elsewhere then show as small stand-ins
// at the end of the tree (their cards are in their own worktree).
function famHtml(f, wk) {
  const run = f.runs[0], here = x => !wk || wtKey(x) === wk;
  const head = f.coord ? card(f.coord, 'coord') : `<div class="card coord" style="cursor:default"><div class="c-top"><span class="c-title">${f.handle ? ownerLink(f.handle) : esc(ownerName(f.handle))}</span><span class="badge coord">코디네이터</span></div><div class="st">${ownerNote(f.handle)} · ${esc(f.handle || '')}</div></div>`;
  const direct = [...f.workers, ...f.subs.map(x => x.coord).filter(Boolean)];
  const done = direct.filter(w => IX.tasks[w.task_id]?.status === 'completed').length;
  const all = f.members.filter(m => m !== f.coord);
  return `<div class="family ${f.depth ? 'nested' : ''} st-${f.st} ${f.live ? 'live' : ''}">${f.depth ? `<div class="nest-label">${f.viaTerm ? `스크립트 위임 · ${esc(f.viaTerm)} 터미널이 Run 을 맡음` : '하위 오케스트레이션'} · 깊이 ${f.depth + 1}</div>` : ''}${head}
    <div class="fam-sum"><span>직속 워커 <b>${f.workers.length}</b></span>${f.subs.length ? `<span>하위 코디네이터 <b>${f.subs.length}</b></span>` : ''}<span>완료 <b>${done}/${direct.length}</b></span>
      <span>실행 중 <b style="color:var(--ok)">${all.filter(w => status(w) === 'run').length}</b></span>${all.some(w => status(w) === 'bg') ? `<span>백그라운드 <b>${all.filter(w => status(w) === 'bg').length}</b></span>` : ''}<span>입력 대기 <b>${all.filter(w => status(w) === 'wait').length}</b></span>${all.some(w => status(w) === 'stalled') ? `<span>응답 없음 <b style="color:var(--bad)">${all.filter(w => status(w) === 'stalled').length}</b></span>` : ''}
      <span>${f.subs.length ? '하위 포함 ' : ''}합계 비용 <b>${usd(f.cost)}${f.costKnown ? '' : '+'}</b></span><span>합계 턴 <b>${fmt(f.turns)}</b></span><span>합계 토큰 <b>${fmt(f.tok)}</b></span>
      ${run ? `<span>Run <a href="#r=${run.id}" style="color:var(--accent)">${esc(cut(run.objective, 60))}</a>${f.runs.length > 1 ? ` 외 ${f.runs.length - 1}` : ''}</span>` : ''}
      ${wk && direct.some(x => !here(x)) ? `<span title="이 코디네이터가 다른 워크트리에서 돌리는 직속 워커·하위 코디네이터">다른 워크트리 <b>${direct.filter(x => !here(x)).length}</b></span>` : ''}
      ${f.coord ? `<button class="tgl" data-toggle="${esc(f.key)}" style="margin-left:auto">▾ 최소화</button>` : ''}</div>
    ${(() => { const wp = workerPlan(f.handle, f.extra); return wp ? wpBar(wp, planExtra(f.coord)) : ''; })()}
    ${ipListHtml(f)}
    ${f.coord ? plansOf(f.coord).map(p => `<div class="pline" style="padding:2px 2px 0">${drvPlanLine(driverPlan(p))}</div>${ticketStrip(driverPlan(p))}`).join('') : ''}
    ${f.workers.length || f.subs.length ? `<div class="tree">${(() => {
      // Workers that belong to a group come first: sub-coordinator trees, then script drivers, then the coordinator's own
      // workers. Each group by state (attention → idle), folded sub-trees after expanded ones; an expanded sub-tree is a
      // full-width block, folded ones share a grid.
      const drv = new Set((f.drivers || []).map(d => d.handle));
      const subs = byRank(f.subs.filter(liveFam), x => famRank(x) + (shut(x) ? 20 : 0) - (famPinned(x) ? PIN_LEAD : 0)), own = byRank(f.workers.filter(w => !drv.has(w.viaHandle) && liveSess(w)), w => sessRank(w) - (w.pinned ? PIN_LEAD : 0));
      let out = '', cells = [];
      const flush = () => { if (cells.length) out += `<div class="grid">${cells.join('')}</div>`; cells = []; };
      const away = [];
      for (const x of subs) {
        if (!here(x.coord)) away.push(x.coord);
        else if (!shut(x)) { flush(); out += famHtml(x, wk); }
        else cells.push(miniFam(x));
      }
      flush();
      out += driversHtml(f, wk);
      for (const w of own) if (!here(w)) away.push(w); else cells.push(card(w));
      flush();
      if (away.length) out += `<div class="grid wt-away-grid">${away.map(wtProxy).join('')}</div>`;
      return out;
    })()}</div>` : ''}</div>`;
}
// Tickets inside a driver run, read from its task names ("S1#3 리뷰 codex" = ticket S1, checkbox 3, role).
// The Jira key comes from the worktree the ticket's workers ran in, else from the task specs.
// Returns '' when the run does not follow that naming, so the caller falls back to a plain worker list.
const TK_ST = { completed: 'done', failed: 'fail', cancelled: 'skip' };
const TK_IC = { done: '✓', fail: '✗', skip: '–', run: '●', bg: '◍', wait: '◐', stalled: '!', idle: '·', pending: '○', blocked: '◌', manual: '◇' };
function taskState(t) {
  if (TK_ST[t.status]) return TK_ST[t.status];
  const w = estIndex().sess[t.id];
  if (w) return status(w) === 'done' ? 'done' : status(w);
  return t.status === 'blocked' ? 'blocked' : 'pending';
}
function ticketsOf(d) {
  const tasks = d.runs.flatMap(r => state.orca.tasks[r.id] || []);
  if (!tasks.length || tasks.some(t => !TASK_NAME.test(taskName(t)))) return null;
  const tks = new Map();
  for (const t of tasks) {
    const [, pkg, cb] = TASK_NAME.exec(taskName(t));
    let k = tks.get(pkg);
    if (!k) tks.set(pkg, k = { pkg, cbs: new Map(), tasks: [], keys: {} });
    k.tasks.push(t);
    const key = cb ? +cb : 0;
    if (!k.cbs.has(key)) k.cbs.set(key, []);
    k.cbs.get(key).push(t);
    const w = estIndex().sess[t.id], wk = /([A-Z]+-\d+)/.exec(w?.place?.worktree || '');
    if (wk) k.keys[wk[1]] = (k.keys[wk[1]] || 0) + 10;  // the worktree is the strongest hint
    else if (t.ticket_key) k.keys[t.ticket_key] = (k.keys[t.ticket_key] || 0) + 1;
  }
  const OPEN_ST = ['run', 'bg', 'wait', 'stalled'];
  const list = [...tks.values()].map(k => {
    k.key = Object.entries(k.keys).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    k.sts = k.tasks.map(taskState);
    k.active = k.sts.some(x => OPEN_ST.includes(x)) || k.sts.some(x => x === 'pending' || x === 'blocked');
    // A checkbox whose tasks were all cancelled is not counted; cancelled tasks do not hold a checkbox back.
    const nums = [...k.cbs.keys()].filter(n => n > 0 && !k.cbs.get(n).every(t => taskState(t) === 'skip'));
    k.cbTotal = nums.length;
    k.cbDone = nums.filter(n => k.cbs.get(n).every(t => ['done', 'skip'].includes(taskState(t)))).length;
    k.sessions = k.tasks.map(t => estIndex().sess[t.id]).filter(Boolean);
    k.cost = k.sessions.reduce((a, w) => a + (agg(w).cost || 0), 0);
    k.rank = Math.min(9, ...k.sts.map(x => RANK[x] ?? (x === 'pending' || x === 'blocked' ? 3 : x === 'fail' ? 4 : 5)));
    return k;
  });
  return list;
}
// activeOnly (「실행 중만」): just the tickets still in progress, without the finished sheet-only group.
function ticketsHtml(d, activeOnly) {
  const list = ticketsOf(d), OPEN_ST = ['run', 'bg', 'wait', 'stalled'];
  if (!list) return '';
  const natural = (a, b) => a.pkg.localeCompare(b.pkg, 'en', { numeric: true });
  const main = list.filter(k => activeOnly ? k.active : k.cbTotal || k.active).sort((a, b) => a.rank - b.rank || natural(a, b));
  const onlySheet = activeOnly ? [] : list.filter(k => !k.cbTotal && !k.active).sort(natural);
  const chip = t => {
    const st = taskState(t), w = estIndex().sess[t.id], role = roleOf(t) || '태스크';
    // A box added after start gets an 「추가」 mark; its source, round and reason go in the tooltip.
    const x = IX.addedBy[t.id], add = x && `추가: ${XP_FIX[x.fix_source] || x.fix_source}${xpRound(x) ? ` ${xpRound(x)}차` : ''}\n사유: ${xpReason(x) || '기록 없음'}`;
    const lbl = `<i>${TK_IC[st] || '·'}</i>${x ? '<small class="tk-add">추가</small>' : ''}${esc(role)}`, tip = `${esc(taskName(t))} · ${esc(t.plan_row ? '계획: ' + planRowLabel(t.plan_row) : t.status)}${w ? ' · ' + esc(modelName(w.model)) : ''}${add ? '\n' + esc(add) : ''}`;
    return w ? `<a class="tkc ${st}" href="#s=${encodeURIComponent(w.path)}" title="${tip}">${lbl}</a>` : `<span class="tkc ${st}" title="${tip}">${lbl}</span>`;
  };
  const row = k => {
    const id = 'tk:' + d.handle + ':' + k.pkg, open = famMin[id] ?? k.sts.some(x => OPEN_ST.includes(x));
    const n = x => k.sts.filter(y => y === x).length;
    const cbRows = [...k.cbs.entries()].sort((a, b) => a[0] - b[0]).map(([num, ts]) =>
      `<div class="cbr"><span class="cbn">${num ? '#' + num : '착수'}</span>${ts.sort((a, b) => (a.created_at || '~').localeCompare(b.created_at || '~')).map(chip).join('')}</div>`).join('');
    return `<div class="tk ${open ? 'open' : ''}">
      <div class="tk-h" data-ttoggle="${esc(id)}"><span class="tk-arrow">${open ? '▾' : '▸'}</span><b>${esc(k.pkg)}</b>${k.key ? `<span class="tk-key">${esc(k.key)}</span>` : ''}
        ${k.cbTotal ? `<span>체크박스 <b>${k.cbDone}/${k.cbTotal}</b></span>` : '<span>착수 단계</span>'}
        ${n('run') ? `<span>실행 중 <b style="color:var(--run)">${n('run')}</b></span>` : ''}${n('bg') ? `<span>백그라운드 <b>${n('bg')}</b></span>` : ''}${n('wait') ? `<span>입력 대기 <b style="color:var(--warn)">${n('wait')}</b></span>` : ''}${n('stalled') ? `<span>응답 없음 <b style="color:var(--bad)">${n('stalled')}</b></span>` : ''}${n('fail') ? `<span>실패 <b style="color:var(--bad)">${n('fail')}</b></span>` : ''}${n('skip') ? `<span class="st">취소 ${n('skip')}</span>` : ''}
        <span>워커 ${k.sessions.length}</span><span>${usd(k.cost)}</span>
        <span class="tk-bar">${pbar({ steps: k.sts.map(x => x === 'done' || x === 'skip' ? x : x === 'fail' || x === 'stalled' ? 'fail' : OPEN_ST.includes(x) ? (x === 'run' || x === 'bg' ? 'run' : 'wait') : '') })}</span></div>
      ${planTicketE2e(k.pkg)}
      ${open ? `<div class="tk-body">${cbRows}</div>` : ''}</div>`;
  };
  const sheetId = 'tksheet:' + d.handle, sheetOpen = !!famMin[sheetId];
  return `<div class="tks"><div class="tks-h">티켓 ${list.length} · 진행 ${main.filter(k => k.active).length}</div>${main.map(row).join('')}
    ${onlySheet.length ? `<div class="tk"><div class="tk-h" data-ttoggle="${esc(sheetId)}"><span class="tk-arrow">${sheetOpen ? '▾' : '▸'}</span><b>착수 시트만 끝난 티켓 ${onlySheet.length}</b><span>${onlySheet.map(k => esc(k.pkg)).join(' · ')}</span></div>
      ${sheetOpen ? `<div class="tk-body">${onlySheet.map(k => `<div class="cbr"><span class="cbn">${esc(k.pkg)}</span>${k.key ? `<span class="tk-key">${esc(k.key)}</span>` : ''}${k.tasks.map(chip).join('')}</div>`).join('')}</div>` : ''}</div>` : ''}</div>`;
}
// ---------- external driver plans: a roster written ahead of time by a driver script (server: ext_plans) ----------
const XP_KIND = { manual: '수동', sheet: '착수 시트', impl: '구현', 'review-codex': '리뷰 codex', 'review-claude': '리뷰 claude', judge: '판정', driver: '드라이버', extra: '추가 태스크',
  'contract-check': '실서버 대조', 'integration-review': '통합 리뷰', 'pr-review': 'PR 리뷰', 'completion-review': '구현 완료 리뷰', audit: '감사' };
// Per-session tags: how an impl's verify box is checked, why a box was added after start (and which round of the check
// added it), a review's round, whose server a contract check reads. The server fills reason_auto / round_auto from the
// ticket state and launch sheet when the driver does not write fix_reason / round itself.
const XP_SCENE = { storybook: '스토리북', 'real-screen': '실화면' }, XP_FIX = { 'integration-review': '통합 리뷰 지적', scene: '화면 불일치' };
const xpRound = x => x.round ?? x.round_auto, xpReason = x => x.fix_reason || x.reason_auto;
const xpTags = x => [x.verify_scene && `<span class="badge" title="verify 확인 방식">verify ${esc(XP_SCENE[x.verify_scene] || x.verify_scene)}</span>`,
  x.fix_source && `<span class="badge" title="착수 뒤 검증이 더한 체크박스">수정: ${esc(XP_FIX[x.fix_source] || x.fix_source)}${xpRound(x) ? ` ${xpRound(x)}차` : ''}</span>`,
  !x.fix_source && xpRound(x) && `<span class="badge" title="리뷰 차수">${xpRound(x)}차</span>`,
  x.producer && `<span class="badge" title="대조할 생산자 티켓">생산자 ${esc(x.producer)}</span>`,
  x.fix_source && `<span class="xp-why" title="추가 사유">사유: ${esc(xpReason(x) || '기록 없음')}</span>`].filter(Boolean).join('');
// Worktrees the driver will make (ticket.worktree, filled before start) and its auxiliary ones (plan.extra_worktrees).
const XP_WT = { planned: ['pending', '생성 예정'], created: ['done', '생성됨'], removed: ['blocked', '제거됨'], undecided: ['blocked', '미정'] };
const wtChip = st => { const [cls, lbl] = XP_WT[st] || ['pending', st || '상태 미상']; return `<span class="tkc ${cls}"><i>${TK_IC[cls] || '·'}</i>${esc(lbl)}</span>`; };
function tkWtHtml(k) {
  const w = k.worktree;
  if (!w) return '';
  const tr = w.trigger || {}, pre = tr.predecessors || [];
  const trig = [tr.chain_previous ? `체인 앞 ${tr.chain_previous}` : '체인 첫 워크트리', pre.length ? `선행 ${pre.join('·')} 검증` : ''].filter(Boolean).join(' · ');
  return `<div class="cbr xp xp-wt" title="${esc([tr.rule, w.path, w.orca_worktree_id].filter(Boolean).join('\n'))}"><span class="xp-kind">워크트리</span>${wtChip(w.status)}<b>${esc(w.branch || '')}</b>
    <span class="xp-deps">← ${esc(w.base_ref || '')} · 트리거: ${esc(trig)}${w.path ? ' · ' + esc(w.path) : ''}</span></div>`;
}
const XP_XWT = { 'e2e-sibling-link': 'E2E 형제 링크', 'ta-verify-branch': 'TA 검증 브랜치', 'contract-check-stack': '대조 스택', 'scene-stack': '화면 스택' };
function xwtHtml(p) {
  const xs = p.extra_worktrees || [];
  if (!xs.length) return '';
  const id = 'xwt:' + p.path, open = famMin[id] ?? false;
  const detail = x => [x.target && '대상 ' + x.target, x.links && Object.entries(x.links).map(([r, pk]) => `${r}→${pk}`).join(', '),
    x.compose_project, x.ports && Object.entries(x.ports).map(([n, v]) => `${n} ${v}`).join(' '),
    x.repo && x.repo + (x.base_ref ? ' ← ' + x.base_ref : ' (베이스 미정)'), x.path].filter(Boolean).join(' · ');
  const rows = xs.map(x => `<div class="cbr xp xp-wt" title="${esc([x.purpose, x.note].filter(Boolean).join('\n'))}"><span class="xp-kind">${esc(XP_XWT[x.kind] || x.kind)}</span><span class="xp-key">${esc(x.owner || '')}</span>${wtChip(x.status)}
    <span class="xp-deps">${esc(x.purpose || '')}${detail(x) ? ' · ' + esc(detail(x)) : ''}</span></div>`).join('');
  const c = st => xs.filter(x => x.status === st).length;
  return `<div class="xp-repo ${open ? 'open' : ''}"><div class="xp-repo-h" data-rtoggle="${esc(id)}" data-open="${open ? 1 : 0}"><span class="tk-arrow">${open ? '▾' : '▸'}</span><b>보조 워크트리</b><span>${xs.length}개 · 생성 예정 ${c('planned')} · 생성됨 ${c('created')}${c('undecided') ? ` · <span class="xp-why hold">미정 ${c('undecided')}</span>` : ''}</span></div>
    ${open ? `<div class="tks">${rows}</div>` : ''}</div>`;
}
// One repository's worktree chain in creation order (chain_position), created ones in bold.
const wtChain = items => { const ks = items.map(t => t.k).filter(k => k.worktree).sort((a, b) => (a.chain_position ?? 0) - (b.chain_position ?? 0));
  return ks.length ? ` · 워크트리 체인 ${ks.map(k => k.worktree.status === 'created' ? `<b>${esc(k.package)}</b>` : esc(k.package)).join(' → ')}` : ''; };
const XP_TICKET = { verified: '검증 완료', closed: '1차 종결', running: '실행 중', ready: '준비됨', started: '착수', blocked: '선행 대기', planned: '계획됨',
  rebase_pending: '리베이스 대기', box_waiting: '체크박스 차례 대기', box_deferred: '체크박스 이월', manual: '수동' };
// verified, or closed (first round wrapped up; deferred checkboxes move to a later batch)
const tkDone = k => k.status === 'verified' || k.status === 'closed';
// manual: a session of a 수동 ticket (one the driver does not run; a person does)
const XP_PLAN = { planned: ['planned', '생성 예정'], created: ['planned', '생성 예정(태스크 등록됨)'], spawned: ['spawned', '워커 실행'], done: ['done', '완료'], manual: ['manual', '사람 진행'] };
const XP_CHIP = { done: 'done', fail: 'fail', skip: 'skip', spawned: 'run', planned: 'pending', blocked: 'blocked', manual: 'manual' };
function extPlanRow(x, ticket, byTitle, sess) {
  // The driver names its Orca task after the plan key; title matches count only inside the ticket's own run
  // (other runs reuse the same titles, e.g. test runs), so a ticket without a run matches by task_id alone.
  const t = (x.task_id && IX.tasks[x.task_id])
    || (ticket.run_id ? (byTitle[x.key] || []).filter(c => c.run_id === ticket.run_id).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0] : null);
  const w = t ? sess[t.id] : null;
  let st, label;
  if (t) {
    st = t.status === 'completed' ? 'done' : t.status === 'failed' ? 'fail' : t.status === 'cancelled' ? 'skip'
      : w || t.status === 'dispatched' ? 'spawned' : ['pending', 'blocked'].includes(t.status) ? 'blocked' : 'planned';
    label = st === 'spawned' && w ? '워커 ' + ST_LABEL[status(w)] : WP_LABEL[st];
  } else [st, label] = XP_PLAN[x.status] || ['planned', x.status || '상태 미상'];
  return { x, t, w, st, label, drv: x.kind === 'driver' };
}
// The full driver roster: one driver per ticket, ordered by repo chain then chain position.
// done = ticket verified · run = its driver terminal exists · wait = not created yet (hold / predecessors / launch slot).
// manual = a ticket outside the driver (status 'manual': a person runs it, no repo, no driver): listed, but counted apart
// from the driver's totals. The plan does not say whether it is done.
function driverPlan(p) {
  const repos = [], seen = {}, verified = new Set(p.tickets.filter(tkDone).map(k => k.package));
  p.tickets.forEach(k => { if (!repos.includes(k.repo)) repos.push(k.repo); });
  const list = p.tickets.map(k => {
    const inRepo = p.tickets.filter(o => o.repo === k.repo);
    const pos = k.chain_position ?? inRepo.indexOf(k) + 1, len = k.chain_length ?? inRepo.length;
    // Only a ticket the driver reports as running is 실행. A driver also exits mid-ticket (rebase_pending: done, waiting for
    // the previous ticket in its chain; box_waiting: waiting for its next checkbox's turn), so a driver handle alone is not enough.
    const st = tkDone(k) ? 'done' : k.status === 'manual' ? 'manual' : k.status === 'running' ? 'run' : 'wait';
    const open = (k.predecessors || []).filter(x => !verified.has(x));
    const why = st === 'manual' ? { k: 'manual', t: k.hold || '드라이버 밖 — 사람이 진행' } : st !== 'wait' ? null : k.hold ? { k: 'hold', t: '보류: ' + k.hold }
      : k.status === 'rebase_pending' ? { k: 'pred', t: '리베이스 대기: 구현 완료, 체인 앞 티켓 검증 뒤 재검증' }
      : k.status === 'box_waiting' ? { k: 'pred', t: '체크박스 차례 대기' }
      : k.status === 'box_deferred' ? { k: 'hold', t: '체크박스 이월' }
      : open.length ? { k: 'pred', t: '선행 대기: ' + open.join(', ') }
      : { k: 'start', t: `기동 대기(동시 상한 ${k.max_parallel ?? 4})` };
    return { k, pos, len, st, why, planned: (k.sessions || []).filter(x => x.kind !== 'driver').length };
  }).sort((a, b) => repos.indexOf(a.k.repo) - repos.indexOf(b.k.repo) || a.pos - b.pos);
  const c = x => list.filter(y => y.st === x).length, w = x => list.filter(y => y.why?.k === x).length;
  return { list, total: list.length - c('manual'), done: c('done'), run: c('run'), wait: c('wait'), hold: w('hold'), pred: w('pred'), start: w('start'), manual: c('manual') };
}
// Every ticket of a driver plan as one chip (state, checkbox progress), always under the coordinator's plan line.
const TKP = { done: ['done', '완료'], run: ['run', '드라이버 실행'], hold: ['blocked', '보류'], pred: ['blocked', '선행 대기'], start: ['pending', '기동 대기'], manual: ['manual', '수동'] };
// A driver plan's tickets grouped by repository, in the plan's repo order (driverPlan sorts by repo, then chain position).
function byRepo(items, repoOf = x => x.k.repo) {
  const groups = [];
  for (const x of items) {
    const r = repoOf(x) || (x.k.status === 'manual' ? '수동 티켓' : '저장소 없음');
    let g = groups.find(y => y.repo === r);
    if (!g) groups.push(g = { repo: r, items: [] });
    g.items.push(x);
  }
  return groups;
}
// One repository's chain at a glance: tickets verified, running, waiting, and checkboxes done across them.
const repoLine = xs => {
  const c = st => xs.filter(x => x.st === st).length, sum = f => xs.reduce((a, x) => a + (x.k[f] ?? 0), 0);
  return `티켓 ${xs.length} · 완료 ${c('done')}${c('run') ? ` · 실행 <b style="color:var(--run)">${c('run')}</b>` : ''}${c('wait') ? ` · 대기 ${c('wait')}` : ''}${c('manual') ? ` · 수동 ${c('manual')}` : ''} · 체크박스 ${sum('boxes_done')}/${sum('boxes_total')}`;
};
// One padded tag group per repository (its name on top, its ticket chips below), so a long repo name never pushes
// the chips around; the groups flow side by side and wrap.
const ticketStrip = dp => `<div class="xp-strip">${byRepo(dp.list).map(g => `<div class="xp-grp" title="${esc(repoLine(g.items).replace(/<[^>]+>/g, ''))}"><span class="xp-repo-n">${esc(g.repo)}</span><div class="cbr">${g.items.map(x => {
  const [cls, lbl] = TKP[x.st === 'wait' ? x.why.k : x.st], k = x.k;
  const tip = `${k.package}${k.jira ? ' · ' + k.jira : ''} · ${x.why && x.st === 'wait' ? x.why.t : XP_TICKET[k.status] || lbl} · 체크박스 ${k.boxes_done ?? 0}/${k.boxes_total ?? 0}`;
  return `<span class="tkc ${cls}" title="${esc(tip)}"><i>${TK_IC[cls] || '·'}</i>${esc(k.package)} ${k.boxes_done ?? 0}/${k.boxes_total ?? 0}</span>`;
}).join('')}</div></div>`).join('')}</div>`;
const drvPlanLine = dp => `<b>드라이버 계획</b> 전체 ${dp.total} · 완료 ${dp.done} · 실행 <b style="color:var(--run)">${dp.run}</b> · 생성 예정 ${dp.wait}${dp.wait ? ` (보류 ${dp.hold} · 선행 대기 ${dp.pred} · <b style="color:var(--accent)">기동 대기 ${dp.start}</b>)` : ''}${dp.manual ? ` · <span title="드라이버 밖 — 사람이 진행하는 티켓, 위 전체에 들지 않음">수동 티켓 ${dp.manual}</span>` : ''}`;
const pdrvName = k => `${k.driver_terminal || k.package} 드라이버(생성 예정)`;
// Coordinator family: scheduler first, then every ticket's driver in chain order — a real terminal at its first ticket's slot
// (listing the tickets it drove), a dashed placeholder for a ticket whose driver does not exist yet.
// Finished drivers (all their tickets verified) sink to the bottom, below the 생성 예정 placeholders.
function driversHtml(f, wk) {
  // In 「워크트리별」 (wk), a driver whose ticket runs in another worktree is drawn there; here it leaves a stand-in.
  const moved = wk ? famDrivers(f).filter(d => { const k = drvWtKey(d, f); return k && k !== wk; }) : [];
  const gone = new Set(moved.map(d => d.handle)), shown = moved.filter(liveDrv);
  const away = shown.length ? `<div class="grid wt-away-grid">${shown.map(d => drvProxy(d, f)).join('')}</div>` : '';
  const real = (f.drivers || []).filter(d => !gone.has(d.handle)).sort((a, b) => drvRank(a) - drvRank(b));
  const plans = f.coord ? plansOf(f.coord) : [], dh = d => driverHtml(d, wk);
  if (filtering()) return cellsJoin(real.filter(liveDrv).map(dh)) + away;  // no scheduler, placeholders or finished drivers
  if (!plans.length) return cellsJoin(real.map(dh)) + away;
  const parts = [], later = [], finished = [];  // drivers not created yet come after live ones; finished drivers go last
  const placed = new Set(gone);
  for (const p of plans) {
    if (p.scheduler_terminal) {
      const t = termOwner(p.scheduler_terminal).t;
      parts.push(`<div class="drv xp-sched"><div class="drv-h" title="${esc(p.scheduler_terminal)}"><b>⚙ ${esc(t?.title || 'scheduler')}</b><span class="badge">스케줄러(스크립트)</span>${t && !t.connected ? '<span class="badge" style="color:var(--bad)">연결 끊김</span>' : ''}<span>${drvPlanLine(driverPlan(p))}</span></div></div>`);
      placed.add(p.scheduler_terminal);
    }
    for (const x of driverPlan(p).list) {
      const h = x.k.driver_terminal_handle;
      if (h) {
        if (placed.has(h)) continue;
        placed.add(h);
        const d = real.find(r => r.handle === h);
        const drove = p.tickets.filter(o => o.driver_terminal_handle === h).map(o => o.package);
        // A driver whose every ticket is verified has finished: it sinks below the not-yet-created placeholders.
        const fin = p.tickets.filter(o => o.driver_terminal_handle === h).every(tkDone);
        if (d) { (fin ? finished : parts).push(dh({ ...d, drove })); continue; }
      }
      if (h) {  // terminal exists but no worker session has started under it yet
        (p.tickets.filter(o => o.driver_terminal_handle === h).every(tkDone) ? finished : parts).push(dh({ handle: h, title: termOwner(h).title || x.k.driver_terminal || h, workers: [], runs: IX.runsByCoord[h] || [], drove: [x.k.package] }));
        continue;
      }
      if (x.st === 'done' || x.st === 'manual') continue;  // a 수동 ticket gets no driver
      later.push(`<div class="drv xp-pdrv"><div class="drv-h"><b>⚙ ${esc(pdrvName(x.k))}</b>${x.k.jira ? `<span class="tk-key">${esc(x.k.jira)}</span>` : ''}<span>${esc(x.k.repo)} ${x.pos}/${x.len}</span>${x.why ? `<span class="xp-why ${x.why.k}">${esc(x.why.t)}</span>` : ''}<span>세션 예정 ${x.planned}</span></div></div>`);
    }
  }
  const rest = real.filter(d => !placed.has(d.handle)), over = d => !drvBusy(d) && d.workers.length && d.workers.every(w => status(w) === 'done');
  return cellsJoin([...parts, ...rest.filter(d => !over(d)).map(dh), ...later, ...finished, ...rest.filter(over).map(dh)]) + away;
}
// Every script driver of a family with the plan tickets it drove, including a ticket's driver terminal no worker session
// has started under yet (driversHtml draws that one from the plan alone).
function famDrivers(f) {
  const plans = f.coord ? plansOf(f.coord) : [], drove = h => plans.flatMap(p => p.tickets.filter(k => k.driver_terminal_handle === h).map(k => k.package));
  const out = (f.drivers || []).map(d => ({ ...d, drove: drove(d.handle) }));
  for (const p of plans) for (const k of p.tickets) {
    const h = k.driver_terminal_handle;
    if (h && !out.some(d => d.handle === h)) out.push({ handle: h, title: termOwner(h).title || k.driver_terminal || h, workers: [], runs: IX.runsByCoord[h] || [], drove: drove(h) });
  }
  return out.map(d => d.drove.length ? d : { ...d, drove: undefined });
}
// A script driver's worktree: that of the plan ticket it is driving (its first unverified one, else its last), else the one
// its Orca terminal runs in. Ticket drivers used to open as panes of one tab in the plan's own worktree, so the plan wins.
function drvPlace(h) {
  const at = path => state.sessions.find(s => s.place?.path === path)?.place;
  for (const p of state.ext_plans || []) {
    const ks = (p.tickets || []).filter(k => k.driver_terminal_handle === h && k.worktree?.path);
    if (!ks.length) continue;
    const k = ks.find(o => !tkDone(o)) || ks[ks.length - 1], w = k.worktree;
    return at(w.path) || { project: w.repo || k.repo, worktree: w.path.split('/').pop(), branch: w.branch, path: w.path };
  }
  const wp = termOwner(h).t?.worktreePath;
  return wp ? at(wp) || { project: wp.split('/').slice(-2)[0], worktree: wp.split('/').pop(), branch: null, path: wp } : null;
}
// Its worktree key (wtKey for a session); with no known place it stays with the family's coordinator.
const drvWtKey = (d, f) => { const p = drvPlace(d.handle), c = f.coord || f.members[0]; return p ? (multiSrv() ? (c?.server || '') + '|' : '') + placeKey(p) : c && wtKey(c); };
const drvSt = d => ['stalled', 'wait', 'run', 'bg'].find(k => d.workers.some(w => status(w) === k)) || (drvBusy(d) ? 'run' : d.workers.length && d.workers.every(w => status(w) === 'done') ? 'done' : 'idle');
// Stand-in for a driver drawn in its ticket's worktree; it scrolls to that section.
function drvProxy(d, f) {
  const p = drvPlace(d.handle);
  return `<a class="wt-proxy wt-px-drv" href="#" data-wtgo="${esc(drvWtKey(d, f))}" title="${esc(placeLabel(p))} 구획으로 이동"><span class="badge subcoord">스크립트 드라이버</span><b class="wt-px-nm">⚙ ${esc(d.title)}</b>${d.drove ? `<span>맡은 티켓 <b>${d.drove.map(esc).join('·')}</b></span>` : ''}<ds-pill state="${drvSt(d)}">${ST_LABEL[drvSt(d)]}</ds-pill><span class="wt-px-wt">▣ ${esc(wtShort(p))}</span><span class="wt-px-go">구획으로 이동 ↗</span></a>`;
}

// ---------- E2E TC progress of a ticket (plan: tc_plan + e2e_progress; server attaches the progress file as k.e2e) ----------
const E2E_PHASE = { lock_wait: '잠금 대기', rebase_wait: '리베이스 대기', image_build: '이미지 빌드', stack_up: '스택 기동', testing: '테스트 실행' };
const E2E_TEST = { queued: '대기', running: '실행 중', passed: '통과', failed: '실패', timedOut: '시간 초과', interrupted: '중단', skipped: '건너뜀' };
const E2E_BAD = ['failed', 'timedOut', 'interrupted'];
const hm = ts => { if (!ts) return ''; const d = new Date(ts); return isNaN(d) ? String(ts) : d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }); };
function e2eRunLine(id, r, inCard) {
  const ph = E2E_PHASE[r.phase] || r.phase || '상태 미상', tests = r.tests || [];
  const c = s => tests.filter(t => s.includes(t.status)).length, pass = c(['passed']), fail = c(E2E_BAD), skip = c(['skipped']);
  const cur = tests.filter(t => t.status === 'running');
  const head = inCard ? '' : `<b>${esc(r.caller || '미지정')}</b>`, tag = inCard ? '<b class="e2e-tag">E2E</b>' : '', since = `${dur(r.phase_started_at || r.started_at)}${r.started_at && r.phase_started_at && r.phase_started_at !== r.started_at ? ` (전체 ${dur(r.started_at)})` : ''}`;
  const tip = `${r.run || id} · ${(r.ids || []).join(', ')} · pid ${r.pid ?? '?'}${r.log ? ' · ' + r.log : ''}`;
  if (r.phase === 'lock_wait')
    return `<div class="cbr e2e-run" title="${esc(tip)}">${tag}<span class="tkc pending"><i>${TK_IC.pending}</i>잠금 대기</span>${head}<span class="xp-why">보유: ${esc(r.detail || '?')}</span><span class="st">${since}</span></div>`;
  const prog = tests.length ? `<span>진행 <b>${pass + fail + skip}/${tests.length}</b> (통과 ${pass}${fail ? ` · <b style="color:var(--bad)">실패 ${fail}</b>` : ' · 실패 0'}${skip ? ` · 건너뜀 ${skip}` : ''})</span>` : '';
  const now = cur.length ? `<span class="e2e-now">▶ ${cur.map(t => esc(`${t.tc ? t.tc + ' ' : ''}${t.title || ''}`) + (t.retry ? ` (재시도 ${t.retry})` : '')).join(' · ')}</span>` : '';
  return `<div class="cbr e2e-run" title="${esc(tip)}">${tag}<span class="tkc run"><i>${TK_IC.run}</i>${esc(ph)}</span>${head}<span class="st">${since}</span>${prog}${r.phase !== 'testing' && r.detail ? `<span class="st">${esc(r.detail)}</span>` : ''}${now}</div>`;
}
// An active run belongs to the session whose name or task title is its caller ("X1#6 리뷰 claude"); a run without such a
// session (a driver's own verify, or 미지정) stays on the ticket.
const e2eNorm = x => String(x || '').replace(/\s+/g, ' ').trim();
const e2eRunsAll = () => { const m = memo(); if (m.e2eRuns) return m.e2eRuns; const seen = new Set(), out = m.e2eRuns = [];
  for (const p of state.ext_plans || []) for (const k of p.tickets || []) {
    if (!k.e2e || seen.has(k.e2e_progress)) continue; seen.add(k.e2e_progress);
    for (const [id, r] of Object.entries(k.e2e.active || {})) out.push({ id, r, k });
  }
  return out; };
// Match order: terminal (ORCA_TERMINAL_HANDLE = the session's own_handle, or the Orca pane it runs in) → session_id (CLAUDE_CODE_SESSION_ID; codex
// workers may lack it) → caller name → 「미지정 (cwd …)」 with exactly one running worker in that worktree.
const e2eSessOf = r => { const m = memo().sessOf; if (!m.has(r)) m.set(r, e2eSessFind(r)); return m.get(r); };
const e2eSessFind = r => {
  const top = memo().top ||= state.sessions.filter(s => !s.parent), newest = a => a.sort((x, y) => (y.last_ts || '').localeCompare(x.last_ts || ''))[0] || null;
  if (r.terminal) { const m = newest(top.filter(s => s.own_handle === r.terminal || s.orca_focus === r.terminal)); if (m) return m; }
  if (r.session_id) { const m = top.find(s => s.id === r.session_id); if (m) return m; }
  const c = e2eNorm(r.caller); if (!c) return null;
  const ws = top.filter(s => s.role === 'worker');
  const named = ws.find(s => [nameOf(s), taskName(IX.tasks[s.task_id] || {})].some(n => n && e2eNorm(n) === c));
  if (named) return named;
  // run-tc started without a caller names only its cwd ("미지정 (cwd ABC-123-e2e)"): take the one running worker in that worktree
  const wt = /^미지정 \(cwd (.+)\)$/.exec(c)?.[1];
  const live = wt ? ws.filter(s => status(s) === 'run' && wtShort(s.place) === wt) : [];
  return live.length === 1 ? live[0] : null; };
// Per-TC chips of one run (sub-tests grouped by tc)
function e2eRunChips(r) {
  const by = {}; (r.tests || []).forEach(t => (by[t.tc || '?'] ||= []).push(t));
  return Object.entries(by).map(([tc, ts]) => {
    const c = st => ts.filter(t => st.includes(t.status)).length, done = c(['passed', 'skipped', ...E2E_BAD]);
    const cls = c(['running']) ? 'run' : c(E2E_BAD) ? 'fail' : done === ts.length ? 'done' : c(['queued']) === ts.length ? 'pending' : 'wait';
    const tip = ts.map(t => `${E2E_TEST[t.status] || t.status} · ${t.title || ''}${t.retry ? ` (재시도 ${t.retry})` : ''}${t.duration_ms ? ` · ${Math.round(t.duration_ms / 1000)}s` : ''}${t.error ? '\n  ' + t.error : ''}`).join('\n');
    return `<span class="tkc ${cls}" title="${esc(tc + '\n' + tip)}"><i>${TK_IC[cls] || '·'}</i>${esc(tc)}${ts.length > 1 ? ` ${done}/${ts.length}` : ''}</span>`;
  }).join('');
}
// The E2E block inside a session card: each active run that session started
// A driver's own runs (no worker session, e.g. "X1#3 드라이버 verify") sit in that driver's card.
function e2eDriverHtml(d) {
  const runs = e2eRunsAll().filter(x => !e2eSessOf(x.r) && (x.k.driver_terminal_handle === d.handle || (d.drove || []).includes(x.k.package)));
  if (!runs.length) return '';
  return `<div class="e2e e2e-card">${runs.map(({ id, r }) => `${e2eRunLine(id, r)}${(r.tests || []).length ? `<div class="cbr e2e-tcs">${e2eRunChips(r)}</div>` : ''}`).join('')}</div>`;
}
// Per snapshot: session -> its active runs, and session -> its last finished run.
function e2eBySess() {
  const m = memo();
  if (m.e2eBy) return m.e2eBy;
  const runs = new Map(), last = new Map(), at = h => h.finished_at || h.started_at || '';
  for (const x of e2eRunsAll()) { const s = e2eSessOf(x.r); if (s) (runs.get(s) || runs.set(s, []).get(s)).push(x); }
  for (const p of state.ext_plans || []) for (const k of p.tickets || []) for (const h of k.e2e?.history || []) {
    const s = e2eSessOf(h);
    if (s && (!last.has(s) || at(h).localeCompare(at(last.get(s))) > 0)) last.set(s, h);
  }
  return (m.e2eBy = { runs, last });
}
function e2eCardHtml(s) {
  const by = e2eBySess(), runs = by.runs.get(s) || [];
  if (!runs.length) {  // not running now: the session's last finished run, if any
    const last = by.last.get(s);
    if (!last) return '';
    const ok = last.outcome === 'passed', cls = ok ? 'done' : last.failed || E2E_BAD.includes(last.outcome) ? 'fail' : 'pending';
    return `<div class="e2e e2e-card"><div class="cbr e2e-run" title="${esc((last.ids || []).join(', ') + (last.log ? ' · ' + last.log : ''))}"><b class="e2e-tag">E2E</b><span class="tkc ${cls}"><i>${TK_IC[cls]}</i>마지막 ${esc(E2E_TEST[last.outcome] || last.outcome || '?')}</span><span>통과 ${last.passed ?? 0} · 실패 ${last.failed ?? 0}</span><span class="st">${ago(last.finished_at || last.started_at)}${last.started_at && last.finished_at ? ` · ${dur(last.started_at, last.finished_at)}` : ''}</span></div></div>`;
  }
  return `<div class="e2e e2e-card">${runs.map(({ id, r }) => `${e2eRunLine(id, r, true)}${(r.tests || []).length ? `<div class="cbr e2e-tcs">${e2eRunChips(r)}</div>` : ''}`).join('')}</div>`;
}
function e2eHtml(k) {
  const plan = k.tc_plan || [];
  if (!plan.length && !k.e2e_progress) return '';
  const e = k.e2e || {}, active = Object.entries(e.active || {}), latest = e.latest || {};
  // Per-TC state: running (a sub-test running in an active run) > queued in an active run > last finished result > 미실행
  const tcState = tc => {
    const live = active.flatMap(([, r]) => (r.tests || []).filter(t => t.tc === tc).map(t => ({ ...t, caller: r.caller })));
    const run = live.filter(t => t.status === 'running'), l = latest[tc];
    const sub = (a, n) => (n > 1 ? ` ${a}/${n}` : '');
    if (run.length) { const done = live.filter(t => ['passed', ...E2E_BAD, 'skipped'].includes(t.status)).length;
      return ['run', '실행 중', sub(done, live.length), `${tc} 실행 중 · ${run[0].caller || ''} · ${run.map(t => t.title).join(' / ')}`]; }
    if (live.length && live.every(t => t.status === 'queued') && !l) return ['wait', '대기', '', `${tc} 실행 대기 · ${live[0].caller || ''}`];
    if (l) { const n = (l.passed || 0) + (l.failed || 0), bad = l.status !== 'passed';
      return [bad ? 'fail' : 'done', bad ? '실패' : '통과', sub(l.passed || 0, n),
        `${tc} ${bad ? '실패' : '통과'} · ${hm(l.at)} (${ago(l.at)}) · ${l.caller || ''}${l.run ? ' · ' + l.run : ''}${bad && l.error ? '\n' + l.error : ''}`]; }
    return ['pending', '미실행', '', `${tc} 아직 실행 기록 없음`];
  };
  const chips = plan.map(p => { const [cls, lbl, sub, tip] = tcState(p.tc);
    return `<span class="tkc ${cls}" title="${esc(tip)}"><i>${TK_IC[cls] || '·'}</i>${p.box != null ? `<small class="e2e-box">#${esc(p.box)}</small>` : ''}${esc(p.tc)}${esc(sub)}</span>`; }).join('');
  const sum = plan.reduce((a, p) => (a[tcState(p.tc)[0]]++, a), { done: 0, fail: 0, run: 0, wait: 0, pending: 0 });
  // The ticket shows only each TC's state; runs belong to the session (or driver) card that started them.
  return plan.length ? `<div class="cbr e2e-tcs e2e-tk"><span class="cbn">TC</span><span class="st">통과 ${sum.done}/${plan.length}${sum.fail ? ` · <b style="color:var(--bad)">실패 ${sum.fail}</b>` : ''}</span>${chips}</div>` : '';
}
// A driver's ticket row (agents page) shows the same block when an external plan ticket of that package carries TC data.
const planTicketE2e = pkg => { const k = (state.ext_plans || []).flatMap(p => p.tickets || []).find(t => t.package === pkg && (t.tc_plan?.length || t.e2e_progress)); return k ? e2eHtml(k) : ''; };

// A plan is shown only inside its coordinator session's view; a plan not tied to a tracked coordinator is not shown.
const planOwner = p => p.coordinator_session && state.sessions.find(x => x.id === p.coordinator_session || x.path.endsWith('/' + p.coordinator_session + '.jsonl'));
const plansOf = d => (state.ext_plans || []).filter(p => planOwner(p) === d || (planOwner(p)?.path === d.path));
const termNote = h => { const t = h && termOwner(h).t; return !h ? '터미널 미생성' : `터미널 ${t ? esc(t.title || '') + (t.connected ? '' : ' · 연결 끊김') : 'Orca 목록에 없음'} · ${esc(h.slice(0, 13))}`; };
function extPlansHtml(plans) {
  if (!plans.length) return '';
  const byTitle = {};
  Object.values(state.orca.tasks || {}).flat().forEach(t => { if (!t.plan_row) (byTitle[t.task_title] ||= []).push(t); });
  const sess = {};
  state.sessions.forEach(x => { if (x.role === 'worker' && !x.parent) (x.task_ids || (x.task_id ? [x.task_id] : [])).forEach(id => (sess[id] = x)); });
  const tally = rows => { const r = rows.filter(y => !y.drv), c = k => r.filter(y => y.st === k).length;
    return { total: r.length - c('skip'), made: c('spawned') + c('done') + c('fail'), done: c('done'), live: c('spawned'), wait: c('planned') + c('blocked'), fail: c('fail'), skip: c('skip') }; };
  const cnt = n => `생성됨 <b>${n.made}</b> / 전체 ${n.total} · 완료 ${n.done}${n.live ? ` · 실행 <b style="color:var(--run)">${n.live}</b>` : ''}${n.wait ? ` · 생성 예정 ${n.wait}` : ''}${n.fail ? ` · 실패 <b style="color:var(--bad)">${n.fail}</b>` : ''}${n.skip ? ` · 취소 ${n.skip}` : ''}`;
  const line = r => {
    const tip = esc(r.t ? 'Orca 태스크 ' + r.t.status : '계획 파일 상태 ' + r.x.status), inner = `<i>${WP_IC[r.st] || '·'}</i>${esc(r.label)}`;
    const chip = r.w ? `<a class="tkc ${XP_CHIP[r.st]}" href="#s=${encodeURIComponent(r.w.path)}" title="${tip}">${inner}</a>` : `<span class="tkc ${XP_CHIP[r.st]}" title="${tip}">${inner}</span>`;
    return `<div class="cbr xp ${r.drv ? 'xp-drv' : ''}" title="${esc(r.x.title || '')}"><span class="xp-kind">${esc(XP_KIND[r.x.kind] || r.x.kind)}</span><span class="xp-key">${esc(r.x.key)}</span>${xpTags(r.x)}
      ${r.drv ? '<span class="st">세션 없음(드라이버)</span>' : modelChip(r.w?.model || r.x.model)}${chip}
      ${(r.x.deps || []).length ? `<span class="xp-deps">선행: ${r.x.deps.map(esc).join(', ')}</span>` : ''}</div>`;
  };
  return plans.map(p => {
    if (p.error) return `<div class="sec-h"><h2>외부 워커 계획</h2><span>${esc(p.path)}</span></div><div class="xp-err">읽기 실패: ${esc(p.error)}</div>`;
    const dp = driverPlan(p);
    const extra = k => { const keys = new Set((k.sessions || []).map(r => r.key)), ids = new Set((k.sessions || []).map(r => r.task_id).filter(Boolean));
      return ((k.run_id && state.orca.tasks[k.run_id]) || []).filter(t => !t.plan_row && !keys.has(t.task_title) && !ids.has(t.id) && TASK_NAME.exec(taskName(t))?.[1] === k.package)
        .map(t => ({ key: t.task_title, kind: 'extra', task_id: t.id, deps: [], status: '' })); };
    // Grouped by repository (each repo is one chain); inside a repo, started tickets lead the ones still waiting.
    const tickets = byRepo(dp.list).flatMap(g => [...g.items.filter(d => d.st !== 'wait' && d.st !== 'manual'), ...g.items.filter(d => d.st === 'wait'), ...g.items.filter(d => d.st === 'manual')])
      .map(d => ({ k: d.k, x: d, rows: [...(d.k.sessions || []), ...extra(d.k)].map(x => extPlanRow(x, d.k, byTitle, sess)) }));
    const all = tally(tickets.flatMap(t => t.rows));
    const ticketHtml = ({ k, x, rows }) => {
      const id = 'ext:' + p.path + ':' + k.package, open = famMin[id] ?? !tkDone(k), n = tally(rows);
      const shared = p.tickets.filter(o => o !== k && o.driver_terminal_handle && o.driver_terminal_handle === k.driver_terminal_handle).map(o => o.package);
      return `<div class="tk ${open ? 'open' : ''}">
        <div class="tk-h" data-ttoggle="${esc(id)}"><span class="tk-arrow">${open ? '▾' : '▸'}</span><b>${x.st === 'manual' ? `◇ ${esc(k.package)} (수동)` : `⚙ ${x.st === 'wait' ? esc(pdrvName(k)) : `${esc(k.driver_terminal || k.package)} 드라이버(스크립트)`}`}</b>${k.jira ? `<span class="tk-key">${esc(k.jira)}</span>` : ''}
          ${x.st === 'manual' ? '' : `<span>${esc(k.repo || '')} ${x.pos}/${x.len}</span>`}${x.why ? `<span class="xp-why ${x.why.k}">${esc(x.why.t)}</span>` : ''}<span title="${esc(k.driver_terminal_handle || '')}">${termNote(k.driver_terminal_handle)}${shared.length ? ` · 공유: ${shared.map(esc).join('·')}` : ''}</span>${k.run_id ? `<a href="#r=${esc(k.run_id)}" style="color:var(--accent)">Run</a>` : ''}<span>${esc(XP_TICKET[k.status] || k.status)}</span><span>체크박스 <b>${k.boxes_done ?? 0}/${k.boxes_total ?? 0}</b></span><span>${cnt(n)}</span>
          <span class="tk-bar">${pbar({ steps: rows.filter(r => !r.drv).map(r => r.st === 'spawned' && r.w && status(r.w) !== 'run' ? (status(r.w) === 'stalled' ? 'fail' : 'wait') : r.st) })}</span></div>
        ${tkWtHtml(k)}${e2eHtml(k)}
        ${open ? `<div class="tk-body">${rows.map(line).join('')}</div>` : ''}</div>`;
    };
    // A repository folds as a whole; it starts open while any of its tickets is not verified yet.
    const body = byRepo(tickets, t => t.k.repo).map(g => {
      const id = 'repo:' + p.path + ':' + g.repo, open = famMin[id] ?? g.items.some(t => !tkDone(t.k));
      return `<div class="xp-repo ${open ? 'open' : ''}"><div class="xp-repo-h" data-rtoggle="${esc(id)}" data-open="${open ? 1 : 0}"><span class="tk-arrow">${open ? '▾' : '▸'}</span><b>${esc(g.repo)}</b><span>${repoLine(g.items.map(t => t.x))}${wtChain(g.items)}</span></div>
        ${open ? `<div class="tks">${g.items.map(ticketHtml).join('')}</div>` : ''}</div>`;
    }).join('');
    const sub = `티켓 ${tickets.length} · ${cnt(all)}${p.generated_at ? ` · 계획 갱신 ${esc(ago(p.generated_at))}` : ''}${p.design_commit ? ` · <span title="${esc(p.design_root || '')}">설계 ${esc(p.design_commit.slice(0, 7))}</span>` : ''}`;
    const sched = p.scheduler_terminal ? `<div class="drv-h" title="${esc(p.scheduler_terminal)}"><b>⚙ ${esc(termOwner(p.scheduler_terminal).title || 'scheduler')}</b><span class="badge">스케줄러(스크립트)</span><span>${termNote(p.scheduler_terminal)}</span><span>아래 티켓 드라이버를 순서대로 띄움</span></div>` : '';
    const title = `${esc(p.project || '')} 워커 계획 (${p.driver ? esc(p.driver) + ' ' : ''}드라이버 사전 계획)`;
    return `<div class="box"><h3>${title} <span class="st">${sub}</span></h3><div class="pline" style="margin:-4px 0 8px">${drvPlanLine(dp)}</div>${ticketGraph(p)}${sched}<div class="tks">${body}${xwtHtml(p)}</div></div>`;
  }).join('');
}

// Ticket dependency graph of a driver plan (coordinator detail). An HTML grid, so it follows the width: columns are
// dependency stages (longest chain of predecessors), rows are repositories; arrows are drawn over it from the laid-out
// boxes (and redrawn when it resizes). Edges: a ticket's predecessors and its repo chain's previous ticket, minus any
// implied by a longer path. Each box carries its checkbox progress and each stage how many of its tickets are done.
// Narrow: stages stack as rows and each box names its predecessors instead of arrows.
// Hover lights a ticket's whole upstream and downstream; a click opens its row in the plan below.
function ticketGraph(p) {
  const dp = driverPlan(p), by = new Map(dp.list.map(x => [x.k.package, x]));
  if (by.size < 2) return '';
  const chainOf = x => x.k.worktree?.trigger?.chain_previous;
  const preds = n => { const x = by.get(n); return [...new Set([...(x.k.predecessors || []), chainOf(x)])].filter(m => m && m !== n && by.has(m)); };
  const lv = new Map(), level = n => { if (lv.has(n)) return lv.get(n); lv.set(n, 0); const v = Math.max(-1, ...preds(n).map(level)) + 1; lv.set(n, v); return v; };
  by.forEach((x, n) => level(n));
  // Is there a path a ⇝ b other than the direct edge a → b?
  const longer = (a, b) => { const st = [b], seen = new Set();
    while (st.length) { const n = st.pop(); for (const m of preds(n)) { if (n === b && m === a) continue; if (m === a) return true; if (!seen.has(m)) { seen.add(m); st.push(m); } } }
    return false; };
  const edges = [];
  by.forEach((x, n) => preds(n).forEach(m => { const chain = chainOf(x) === m; if (chain || !longer(m, n)) edges.push({ a: m, b: n, chain }); }));
  const cols = Math.max(...lv.values()) + 1, stages = [...Array(cols)].map((_, c) => [...by.values()].filter(x => lv.get(x.k.package) === c));
  // Grid rows: 1 = stage headers, then one band per repository (taller when two of its tickets share a stage).
  let row = 2;
  const lanes = byRepo(dp.list).map(g => { const used = {}, cells = g.items.map(x => { const c = lv.get(x.k.package); return { x, c, r: used[c] = (used[c] ?? -1) + 1 }; });
    const l = { repo: g.repo, row, rows: Math.max(...cells.map(o => o.r)) + 1, cells }; row += l.rows; return l; });
  const sum = (xs, f) => xs.reduce((a, x) => a + (x.k[f] ?? 0), 0), all = [...by.values()];
  const head = stages.map((xs, c) => { const d = xs.filter(x => x.st === 'done').length, run = xs.some(x => x.st === 'run');
    return `<div class="tg-st ${d === xs.length ? 'done' : run ? 'run' : ''}" style="grid-column:${c + 2};--o:${c * 2}">${c + 1}단계 <b>${d}/${xs.length}</b></div>`; }).join('');
  const box = ({ x, c, r }, l) => { const n = x.k.package, k = x.k, [cls, lbl] = TKP[x.st === 'wait' ? x.why.k : x.st], bt = k.boxes_total ?? 0, bd = k.boxes_done ?? 0;
    const tip = `${n}${k.jira ? ' · ' + k.jira : ''} · ${x.st === 'wait' ? x.why.t : XP_TICKET[k.status] || lbl} · 체크박스 ${bd}/${bt}\n선행: ${preds(n).join(', ') || '없음'}`;
    return `<div class="tg-n ${cls}" style="grid-column:${c + 2};grid-row:${l.row + r};--o:${c * 2 + 1}" data-n="${esc(n)}" data-id="${esc('ext:' + p.path + ':' + n)}" data-repo="${esc('repo:' + p.path + ':' + l.repo)}" title="${esc(tip)}">
      <div class="tg-k"><i>${TK_IC[cls] || '·'}</i>${esc(n)}<span>${bd}/${bt}</span></div><div class="tg-bar"><i style="width:${bt ? Math.round(bd / bt * 100) : x.st === 'done' ? 100 : 0}%"></i></div>
      <div class="tg-s">${esc(k.jira || '')} · ${esc(x.st === 'wait' ? TKP[x.why.k][1] : lbl)}</div>${ticketDesignBadge(p, n)}${preds(n).length ? `<div class="tg-p">← ${preds(n).map(esc).join(', ')}</div>` : ''}</div>`; };
  const c = k => all.filter(x => x.st === k).length;
  return `<div class="tg-box"><div class="tg-leg"><b>티켓 의존 그래프</b><span>완료 <b>${c('done')}/${all.length}</b> · 실행 <b style="color:var(--run)">${c('run')}</b> · 대기 ${c('wait')} · 체크박스 ${sum(all, 'boxes_done')}/${sum(all, 'boxes_total')}</span>
      <span><i class="tg-l chain"></i>같은 저장소 체인</span><span><i class="tg-l pred"></i>다른 티켓 선행</span><span class="st">간접 선행은 생략 · 올리면 앞뒤 의존 강조, 누르면 아래 행으로</span></div>
    <div class="tg-wrap"><div class="tg-grid" style="--cols:${cols}">${head}
      ${lanes.map((l, i) => `<div class="tg-lane ${i % 2 ? 'odd' : ''}" style="grid-row:${l.row} / span ${l.rows}"></div><div class="tg-repo" style="grid-row:${l.row} / span ${l.rows}">${esc(l.repo)}</div>${l.cells.map(o => box(o, l)).join('')}`).join('')}</div>
      <svg class="tg-edges" data-edges="${esc(JSON.stringify(edges))}"></svg></div></div>`;
}
let tgRO = null, tgHover = null;  // the hovered ticket survives a live re-render
function ticketGraphBind() {
  tgRO?.disconnect();
  $('#view').querySelectorAll('.tg-wrap').forEach(wrap => {
    const svg = wrap.querySelector('.tg-edges'), grid = wrap.querySelector('.tg-grid'), edges = JSON.parse(svg.dataset.edges || '[]');
    const ns = [...grid.querySelectorAll('.tg-n')], at = new Map(ns.map(g => [g.dataset.n, g]));
    const walk = (n, from, to, s = new Set()) => { edges.forEach(e => { if (e[from] === n && !s.has(e[to])) { s.add(e[to]); walk(e[to], from, to, s); } }); return s; };
    const light = n => { const on = new Set([n, ...walk(n, 'b', 'a'), ...walk(n, 'a', 'b')]);
        wrap.classList.add('hl'); ns.forEach(x => x.classList.toggle('on', on.has(x.dataset.n)));
        svg.querySelectorAll('.tg-e').forEach(e => e.classList.toggle('on', on.has(e.dataset.a) && on.has(e.dataset.b))); };
    const draw = () => {
      const o = grid.getBoundingClientRect(), W = grid.scrollWidth, H = grid.scrollHeight;
      svg.setAttribute('width', W); svg.setAttribute('height', H);
      // Stacked (narrow) layout: boxes list their predecessors, no arrows.
      if (getComputedStyle(grid).display !== 'grid') return (svg.innerHTML = '');
      const pt = (g, side) => { const r = g.getBoundingClientRect(); return [(side ? r.left : r.right) - o.left, r.top - o.top + r.height / 2]; };
      svg.innerHTML = `<defs><marker id="tg-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z"/></marker></defs>`
        + edges.filter(e => at.has(e.a) && at.has(e.b)).map(e => { const [x1, y1] = pt(at.get(e.a), 0), [x2, y2] = pt(at.get(e.b), 1), c = Math.max(16, (x2 - x1) / 2);
          return `<path class="tg-e ${e.chain ? 'chain' : 'pred'}" data-a="${esc(e.a)}" data-b="${esc(e.b)}" d="M${x1},${y1} C${x1 + c},${y1} ${x2 - 3 - c},${y2} ${x2 - 3},${y2}" marker-end="url(#tg-arr)"/>`; }).join('');
      if (tgHover && at.has(tgHover)) light(tgHover);
    };
    draw();
    tgRO ||= new ResizeObserver(es => es.forEach(e => e.target._tgDraw?.()));
    grid._tgDraw = draw; tgRO.observe(grid);
    ns.forEach(g => {
      g.onmouseenter = () => light(tgHover = g.dataset.n);
      g.onmouseleave = () => { tgHover = null; wrap.classList.remove('hl'); };
      g.onclick = () => {
        tgHover = null;
        famMin[g.dataset.id] = true; famMin[g.dataset.repo] = true;
        try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
        renderSession();
        $('#view').querySelector(`[data-ttoggle="${CSS.escape(g.dataset.id)}"]`)?.scrollIntoView({ block: 'center' });
      };
    });
  });
}

// One section per driver script: its run, progress, estimate and the workers it launched.
const drvRank = d => Math.min(9, ...d.workers.map(sessRank));
// Open by default while any worker is active or any of its tasks is unsettled (a task can run before its session shows up).
// A manual fold stays folded while the driver just moves on to its next worker in the same run (impl → review → next box).
// It reopens only for news: a run (ticket) that did not exist at fold time starting work, or a worker newly needing
// attention (failed task, 입력 대기, 응답 없음) that was not already so when folded. The fold stores what it saw then.
const foldedAt = k => { const v = famMin[k]; return v && typeof v === 'object' ? v.at : v === true ? 0 : null; };
const drvAlerts = d => [
  ...d.runs.flatMap(r => (state.orca.tasks[r.id] || []).filter(t => t.status === 'failed').map(t => 't:' + t.id)),
  ...d.workers.filter(w => ['wait', 'stalled'].includes(status(w))).map(w => 'w:' + w.id)];
const drvFoldSnap = d => ({ at: Date.now(), runs: d.runs.map(r => r.id), alerts: drvAlerts(d) });
const newWorkSince = (d, k) => {
  const v = famMin[k], at = foldedAt(k);
  const unsettled = r => (state.orca.tasks[r.id] || []).some(t => !SETTLED_T.includes(t.status));
  if (v && typeof v === 'object' && v.runs) {  // snapshot fold
    const runs = new Set(v.runs), seen = new Set(v.alerts || []);
    return d.runs.some(r => !runs.has(r.id) && unsettled(r)) || drvAlerts(d).some(a => !seen.has(a));
  }
  // older folds kept only a time: judge by timestamps instead
  return d.runs.some(r => msOf(r.created_at) > at && unsettled(r))
    || d.runs.some(r => (state.orca.tasks[r.id] || []).some(t => t.status === 'failed' && msOf(t.completed_at) > at))
    || d.workers.some(w => ['wait', 'stalled'].includes(status(w)) && msOf(w.last_ts) > at);
};
const drvBusy = d => !d.workers.every(w => ['done', 'idle'].includes(status(w))) || d.runs.some(r => (state.orca.tasks[r.id] || []).some(t => !SETTLED_T.includes(t.status)));
const drvOpen = d => {
  const k = 'drv:' + d.handle, v = famMin[k];
  if (v === undefined) return drvBusy(d);
  if (v === false) return true;
  const at = foldedAt(k);
  return at !== null && newWorkSince(d, k);  // a fold from before timestamps (true) counts as long ago
};
// A folded driver looks like a minimised coordinator: donut, legend, plan bar, metrics and an expand button.
// The CELL marker lets driversHtml gather consecutive folded drivers into one card grid.
const CELL = '<!--cell-->';
// An open driver is a tile: TILE + column span + '-->' + html. Consecutive tiles share one wrapping row (.drv-tiles), so
// a driver takes as many columns as it has worker cards to show (1–3) and short drivers sit side by side.
const TILE = '<!--tile:';
function driverMini(d, owner) {
  const ws = d.workers, wp = workerPlan(null, [d.handle]), t = termOwner(d.handle).t;
  const counts = ws.reduce((a, w) => (a[status(w)] = (a[status(w)] || 0) + 1, a), {});
  const pc = pendCounts(wp, planExtra(owner, d.handle));
  for (const [k] of PEND) if (pc[k]) counts[k] = pc[k];
  const pend = pc.blocked + pc.planned + pc.starting + pc.unborn, total = ws.length + pend;
  const st = ['run', 'stalled', 'bg', 'wait'].find(k => counts[k]) || (drvBusy(d) ? 'run' : wp && wp.done === wp.total ? 'done' : 'idle');
  const last = ws.map(w => w.last_ts).filter(Boolean).sort().pop(), first = ws.map(w => w.started).filter(Boolean).sort()[0];
  const sum = ws.reduce((a, w) => { const g = agg(w); a.cost += g.cost || 0; a.turns += g.turns || 0; return a; }, { cost: 0, turns: 0 });
  const live = OPEN(st), life = first ? durHM(((live ? Date.now() : msOf(last)) - msOf(first)) / 1000) : '–';
  return CELL + `<div class="card mini-fam drv-mini st-${st}" style="cursor:default">
    <div class="c-top"><a class="c-title" href="${drvHref(d.handle)}" title="${esc(d.handle)} · 드라이버 상세">⚙ ${esc(d.title)}</a><span class="badge subcoord">스크립트 드라이버</span></div>
    <div class="c-top">${pill(st, { last_ts: last, state_reason: '' })}${t && !t.connected ? '<span class="badge" style="color:var(--bad)">연결 끊김</span>' : ''}</div>
    ${d.drove ? `<div class="c-top"><span class="st">맡은 티켓 <b>${d.drove.map(esc).join('·')}</b></span></div>` : ''}
    <div class="mini-body">${donut(counts, total || 1)}
      <div class="mini-leg">${DONUT.filter(([k]) => counts[k]).map(([k, col]) => `<span${PEND_TIP[k] ? ` title="${PEND_TIP[k]}"` : ''}><i style="background:${col}${PEND_TIP[k] ? ';outline:1px dashed var(--muted);outline-offset:-1px' : ''}"></i>${ST_LABEL[k]} <b>${counts[k]}</b></span>`).join('') || '<span class="st">워커 없음</span>'}</div></div>
    ${wp ? wpBar(wp, planExtra(owner, d.handle)) : ''}
    <div class="c-metrics">
      <div class="m"${pend ? ` title="세션 ${ws.length} + ${PEND.filter(([k]) => pc[k]).map(([k, l]) => l + ' ' + pc[k]).join(' + ')}"` : ''}><span>워커</span><b>${total}</b></div>
      <div class="m"><span>합계 비용</span><b>${usd(sum.cost)}</b></div><div class="m"><span>합계 턴</span><b>${fmt(sum.turns)}</b></div>
      <div class="m life${live ? ' on' : ''}"${first ? ` title="첫 워커 시작 ${esc(new Date(toDate(first)).toLocaleString('ko-KR', { hour12: false }))}"` : ''}><span>${live ? '가동 중' : '가동(종료)'}</span><b>${life}</b></div></div>
    <div class="c-foot"><span>${d.runs[0] ? `Run · <a href="#r=${d.runs[0].id}" style="color:var(--accent)">${esc(d.runs[0].objective)}</a>` : esc(d.handle.slice(0, 13))}</span><span><a class="tgl" href="${drvHref(d.handle)}">상세 ↗</a> <button class="tgl" data-dtoggle="${esc(d.handle)}">▸ 펼치기</button></span></div>
  </div>`;
}
const cellsJoin = parts => {
  // Open drivers (TILE) and folded ones (CELL) share one wrapping tile row: open tiles first in their order, then the folded cards
  // (one column each), so a short folded card is not stretched to the height of a tall open driver beside it.
  let out = '', tiles = [], folded = [];
  const flush = () => { if (tiles.length || folded.length) out += `<div class="drv-wrap"><div class="drv-tiles">${tiles.join('')}${folded.join('')}</div></div>`; tiles = []; folded = []; };
  for (const p of parts) {
    if (p.startsWith(CELL)) folded.push(`<div class="drv-tile s1 folded">${p.slice(CELL.length)}</div>`);
    else if (p.startsWith(TILE)) { const i = p.indexOf('-->'); tiles.push(`<div class="drv-tile s${p.slice(TILE.length, i)}">${p.slice(i + 3)}</div>`); }
    else { flush(); out += p; }
  }
  flush();
  return out;
};
// wk (「워크트리별」): its checkbox plan (ticketsHtml) sits right under the worktree header instead of inside the block.
function driverHtml(d, wk) {
  const owner = families().fams.find(f => (f.drivers || []).some(x => x.handle === d.handle))?.coord;
  if (!drvOpen(d)) return driverMini(d, owner);
  const ws = byRank(d.workers, sessRank), wp = workerPlan(null, [d.handle]);
  const n = k => ws.filter(w => status(w) === k).length, open = drvOpen(d), t = termOwner(d.handle).t;
  // Columns = worker cards in view (the ones passing a filter, else active ones or the opened finished list), 1 to 3.
  const shown = filtering() ? ws.filter(liveSess).length
    : Math.max(ws.filter(w => !['done', 'idle'].includes(status(w))).length, famMin['drvfin:' + d.handle] && !ticketsOf(d) ? ws.filter(w => ['done', 'idle'].includes(status(w))).length : 0);
  return `${TILE}${Math.min(3, Math.max(1, shown))}--><div class="drv ${open ? '' : 'closed'}">
    <div class="drv-h"><b><a href="${drvHref(d.handle)}" title="드라이버 상세">⚙ ${esc(d.title)}</a></b><span class="badge">스크립트 드라이버</span>${t && !t.connected ? '<span class="badge" style="color:var(--bad)">연결 끊김</span>' : ''}${t?.connected ? focusBtn(d.handle) : ''}
      ${d.runs[0] ? `<span>Run <a href="#r=${d.runs[0].id}" style="color:var(--accent)">${esc(cut(d.runs[0].objective, 40))}</a></span>` : ''}
      ${d.drove ? `<span>맡은 티켓 <b>${d.drove.map(esc).join('·')}</b></span>` : ''}<span>워커 <b>${ws.length}</b></span><span>실행 중 <b style="color:var(--run)">${n('run')}</b></span>${n('bg') ? `<span>백그라운드 <b>${n('bg')}</b></span>` : ''}${n('wait') ? `<span>입력 대기 <b>${n('wait')}</b></span>` : ''}${n('stalled') ? `<span>응답 없음 <b style="color:var(--bad)">${n('stalled')}</b></span>` : ''}
      ${wp ? `<span>태스크 완료 <b>${wp.done}/${wp.total}</b></span>` : ''}
      <a class="tgl" href="${drvHref(d.handle)}" style="margin-left:auto">상세 ↗</a><button class="tgl" data-dtoggle="${esc(d.handle)}">▾ 최소화</button></div>
    ${wp ? wpBar(wp, planExtra(owner, d.handle)) : ''}
    ${e2eDriverHtml(d)}
    ${open ? (() => {
      // Running and attention-needing workers stay in view; finished ones fold behind a toggle.
      if (filtering()) return (wk ? '' : ticketsHtml(d, true)) + `<div class="grid">${ws.filter(liveSess).map(w => card(w)).join('')}</div>`;
      const act = ws.filter(w => !['done', 'idle'].includes(status(w)));
      const tk = wk ? '' : ticketsHtml(d), hasTk = wk ? !!ticketsOf(d) : !!tk;
      const showFin = !!famMin['drvfin:' + d.handle], fin = ws.filter(w => ['done', 'idle'].includes(status(w)));
      // Ticket progress always sits above the worker cards, with or without 「실행 중만」.
      return tk + (act.length ? `<div class="grid">${act.map(w => card(w)).join('')}</div>` : '<div class="st" style="margin-top:6px">이 드라이버에서 진행 중인 워커 없음</div>')
        + (hasTk ? '' : (fin.length ? `<button class="tgl fin-tgl" data-ftoggle="${esc(d.handle)}">${showFin ? '▾' : '▸'} 완료·유휴 워커 ${fin.length}</button>${showFin ? `<div class="grid">${fin.map(w => card(w)).join('')}</div>` : ''}` : ''));
    })() : ''}</div>`;
}

// 「모두 펼치기」/「모두 최소화」 on the agents list: every fold toggle on screen at once — coordinator families
// (data-toggle, true = minimized), script drivers (data-dtoggle; a fold stores its snapshot so only new work reopens
// it), their finished-worker lists (data-ftoggle), ticket rows (data-ttoggle) and plan repositories (data-rtoggle),
// all three of the latter with true = open. Opening reveals toggles that were hidden inside, so it repeats until a
// pass changes nothing.
function foldAll(open) {
  const drivers = () => (function all(fs) { return fs.flatMap(f => [...(f.drivers || []), ...all(f.subs)]); })(families().fams);
  const sv = saveScroll();
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    const set = (k, v) => { if (famMin[k] !== v) { famMin[k] = v; changed = true; } };
    const v = $('#view');
    v.querySelectorAll('[data-toggle]').forEach(b => set(b.dataset.toggle, !open));
    v.querySelectorAll('[data-ttoggle]').forEach(b => set(b.dataset.ttoggle, open));
    v.querySelectorAll('[data-rtoggle]').forEach(b => set(b.dataset.rtoggle, open));
    v.querySelectorAll('[data-wtoggle]').forEach(b => set('wt:' + b.dataset.wtoggle, !open));  // 「워크트리별」 sections
    v.querySelectorAll('[data-ftoggle]').forEach(b => set('drvfin:' + b.dataset.ftoggle, open));
    v.querySelectorAll('[data-dtoggle]').forEach(b => {
      const d = drivers().find(x => x.handle === b.dataset.dtoggle);
      if (open) set('drv:' + b.dataset.dtoggle, false);
      else if (!d || drvOpen(d)) { famMin['drv:' + b.dataset.dtoggle] = d ? drvFoldSnap(d) : { at: Date.now() }; changed = true; }
    });
    if (!changed) break;
    renderAgents();
  }
  try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
  restoreScroll(sv);
}

// ---------- 「테스트」: long test runs (state.tests — files in /private/tmp/agent-test-progress, plus run-tc progress) ----------
// One shape for both sources: {src, key, kind, label, owner sess, phase, total, done, passed, failed, pending, started_at,
// updated_at, finished_at, failures, log, detail}. run-tc's active rows and its last 24 h of history join in.
const TEST_STALE_S = 300, TEST_RECENT_S = 86400;
const TEST_PHASE = { building: '빌드', running: '실행 중', done: '통과', failed: '실패' };
// How a finished run ended. The server's verdict (judge.py) sets apart what is no failing test: warn — every test passed,
// the runner complained about something else (IDs with no test, suites that did not load); red — failing cases meant to
// fail; error — no test ran (a usage error, a missing setting, a run stopped before testing). Only 'fail' counts as 실패.
const TEST_END = { pass: ['done', '통과'], warn: ['wait', '통과 · 확인'], red: ['done', '의도한 빨강'], error: ['skip', '실행 오류'], fail: ['fail', '실패'] };
const testEnd = t => TEST_END[t.verdict] && t.verdict !== 'pass' && t.verdict !== 'fail' ? t.verdict : t.phase === 'failed' || t.failed ? 'fail' : 'pass';
const TEST_CHIPS_MAX = 40;  // more cases than this (a whole rspec suite) stay in the cases toggle only
const testLive = t => t.phase !== 'done' && t.phase !== 'failed';
const ageS = ts => ts ? (Date.now() - toDate(ts)) / 1000 : Infinity;
// A run's cases ({id, title, status, msg, ms}): the case code apart from what it checks. A live run-tc run has them in its
// tests; a finished one gets them from the server's archive (e2e-runs/<run>.tests.json).
const TC_LEAD = /^\s*(TC-[\w.-]+)\s*[:·—-]?\s*/;
const runCases = ts => ts.map(t => { const m = TC_LEAD.exec(t.title || ''), own = m && (!t.tc || m[1] === t.tc);
  return { id: own ? m[1] : t.tc || '', title: own ? t.title.slice(m[0].length) : t.title || '', status: t.status, msg: t.error || null, ms: t.duration_ms }; });
function testItems() {
  const m = memo();
  if (m.tests) return m.tests;
  const T = state.tests || {}, out = m.tests = [];
  for (const f of T.files || []) {
    const updated = f.updated_at || (f.mtime && new Date(f.mtime * 1000).toISOString());
    out.push({ ...f, src: 'file', updated_at: updated, finished_at: testLive(f) ? null : updated,
      sess: e2eSessOf({ terminal: f.terminal, session_id: f.session_id, caller: f.owner }) });
  }
  for (const [path, d] of Object.entries(T.run_tc || {})) {
    for (const [id, r] of Object.entries(d.active || {})) {
      const ts = r.tests || [], c = st => ts.filter(t => st.includes(t.status)).length;
      out.push({ src: 'run-tc', key: id, kind: 'e2e', label: `E2E ${(r.ids || []).join(', ')}`, owner: r.caller, phase: r.phase === 'testing' ? 'running' : 'building',
        detail: E2E_PHASE[r.phase] || r.phase, total: ts.length || null, done: c(['passed', 'skipped', ...E2E_BAD]), passed: c(['passed']), failed: c(E2E_BAD),
        started_at: r.started_at, updated_at: d.updated_at, log: r.log, sess: e2eSessOf(r), cases: runCases(ts),
        failures: ts.filter(t => E2E_BAD.includes(t.status)).map(t => ({ id: `${t.tc || ''} ${t.title || ''}`.trim(), msg: t.error || '' })) });
    }
    for (const h of d.history || []) {
      if (ageS(h.finished_at || h.started_at) > TEST_RECENT_S) continue;
      const bad = h.failed > 0 || /실패|중단/.test(h.outcome || ''), halted = !h.failed && /중단/.test(h.outcome || '');
      out.push({ src: 'run-tc', key: h.run, kind: 'e2e', label: `E2E ${(h.ids || []).join(', ')}`, owner: h.caller, phase: bad ? 'failed' : 'done', verdict: halted ? 'error' : null,
        detail: h.outcome, passed: h.passed, failed: h.failed, started_at: h.started_at, finished_at: h.finished_at, updated_at: h.finished_at, log: h.log,
        sess: e2eSessOf(h), failures: Object.entries(d.latest || {}).filter(([, l]) => l.run === h.run && l.status === 'failed').map(([tc, l]) => ({ id: tc, msg: l.error || '' })) });
    }
  }
  return out;
}
function testRow(t, inCard, allFails) {
  const live = testLive(t), stale = live && ageS(t.updated_at) > TEST_STALE_S, end = live ? null : testEnd(t);
  const cls = live ? (stale ? 'pending' : 'run') : TEST_END[end][0];
  const pct = t.total ? Math.min(100, (t.done || 0) / t.total * 100) : null;
  const bar = live && pct !== null ? `<span class="tbar" title="${t.done ?? 0}/${t.total}"><i style="width:${pct.toFixed(1)}%"></i>${t.failed ? `<i class="f" style="width:${Math.min(100, t.failed / t.total * 100).toFixed(2)}%"></i>` : ''}</span><span><b>${t.done ?? 0}/${t.total}</b> ${Math.floor(pct)}%</span>` : '';
  const pf = t.passed != null || t.failed != null ? `<span>통과 ${t.passed ?? 0}${t.failed ? end === 'red' ? ` · 빨강 ${t.failed}` : ` · <b style="color:var(--bad)">실패 ${t.failed}</b>` : ' · 실패 0'}${t.pending ? ` · 보류 ${t.pending}` : ''}</span>` : '';
  const when = live ? `<span class="st">경과 ${dur(t.started_at)}${t.eta_s ? ` · 남은 약 ${dur(new Date(Date.now() - t.eta_s * 1000).toISOString())}` : ''}</span>`
    : `<span class="st">${ago(t.finished_at)}${t.started_at && t.finished_at ? ` · 소요 ${dur(t.started_at, t.finished_at)}` : ''}</span>`;
  const who = inCard ? '' : t.sess ? `<a href="#s=${encodeURIComponent(t.sess.path)}">${esc(cut(nameOf(t.sess), 34))}</a>` : t.owner ? `<span class="st">${esc(cut(t.owner, 34))}</span>` : '';
  const nf = allFails ? 20 : 3;
  const fails = t.cases?.length || t.case_counts ? casesHtml(t) : (t.failures || []).length ? `<details class="tfails"><summary>실패 ${t.failures.length}건${t.failures.length > nf ? ` (상위 ${nf})` : ''}</summary>${t.failures.slice(0, nf).map(f => `<div><code>${esc(cut(f.id, 90))}</code> <span class="st">${esc(cut(f.msg, 160))}</span></div>`).join('')}</details>` : '';
  const tip = `${t.src === 'file' ? 'agent-test-progress/' + t.key + '.json' : 'run-tc ' + t.key}${t.log ? '\n로그 ' + t.log : ''}${t.detail ? '\n' + t.detail : ''}`;
  // A live run shows what it is on now (▶) and, when it has few cases (a Figma check, one spec file), a chip per case
  const cur = live ? (t.cases || []).filter(c => c.status === 'running') : [];
  const now = cur.length ? `<span class="e2e-now">▶ ${cur.slice(0, 3).map(c => esc(`${c.id && !c.id.startsWith('#') ? c.id + ' ' : ''}${c.title || ''}`)).join(' · ')}${cur.length > 3 ? ` 외 ${cur.length - 3}` : ''}</span>` : '';
  // chip names: the case code, unless codes repeat (rspec's file:line for generated examples) — then what it checks
  const byId = t.cases && new Set(t.cases.map(c => c.id)).size === t.cases.length;
  const chips = live && t.cases?.length > 1 && t.cases.length <= TEST_CHIPS_MAX ? `<div class="cbr e2e-tcs">${t.cases.map(c => { const k = caseCls(c.status);
    return `<span class="tkc ${k}" title="${esc(`${c.id || ''} ${c.title || ''}\n${E2E_TEST[c.status] || c.status || '?'}${c.ms ? ` · ${Math.round(c.ms / 1000)}s` : ''}${c.msg ? '\n' + c.msg : ''}`)}"><i>${TK_IC[k] || '·'}</i>${esc(cut(byId && c.id && !c.id.startsWith('#') ? c.id : c.title || c.id || '?', 28))}</span>`; }).join('')}</div>` : '';
  return `<div class="trow"><div class="cbr" title="${esc(tip)}"><b class="e2e-tag">${esc((t.kind || 'test').toUpperCase())}</b><span class="tkc ${cls}"><i>${TK_IC[cls] || '·'}</i>${esc(live ? (t.src === 'run-tc' ? t.detail : TEST_PHASE[t.phase] || t.phase || '진행') : TEST_END[end][1])}</span>${inCard ? '' : `<b>${esc(cut(t.label || t.key, 60))}</b>`}${who}${bar}${pf}${when}${stale ? `<span class="tstale">⚠ ${dur(t.updated_at)}째 갱신 없음</span>` : ''}${live && t.detail && t.src === 'file' ? `<span class="st">${esc(cut(t.detail, 60))}</span>` : ''}${t.verdict && end !== 'pass' && end !== 'fail' && t.detail ? `<span class="st" title="${esc(t.detail)}">${esc(cut(t.detail, 90))}</span>` : ''}${now}</div>${chips}${fails}</div>`;
}
// The cases toggle under a run: each case's code, what it checks and how it ended (failed first). Open ones stay open
// across re-renders (caseOpen, by run id).
const CASE_ORDER = s => E2E_BAD.includes(s) ? 0 : s === 'running' ? 1 : s === 'passed' ? 3 : 2;
const caseCls = s => E2E_BAD.includes(s) ? 'fail' : s === 'passed' ? 'done' : s === 'running' ? 'run' : s === 'queued' ? 'pending' : 'wait';
const caseOpen = new Set();
// A finished run comes without its cases (case_counts stands in): opening the toggle reads them from the server
// that kept the run (hist_id -> cases, or null when it could not).
const caseLists = new Map();
function casesHtml(t) {
  const list = t.cases?.length ? t.cases : caseLists.get(t.hist_id);
  if (!list?.length) {
    const c = t.case_counts, id = testId(t), rest = c.n - c.bad - c.ok;
    const body = !caseLists.has(t.hist_id) ? '케이스를 불러오는 중…' : '보관된 케이스 목록을 읽지 못했습니다';
    return `<details class="tcases" data-case="${esc(id)}" data-hist="${esc(t.hist_id)}" data-srv="${esc(t.server || '')}"${caseOpen.has(id) ? ' open' : ''}><summary>케이스 ${c.n} · 통과 ${c.ok}${c.bad ? ` · <b style="color:var(--bad)">실패 ${c.bad}</b>` : ''}${rest ? ` · 기타 ${rest}` : ''}</summary>
      <div class="tcase-list"><div class="st">${body}</div></div></details>`;
  }
  const n = s => list.filter(c => s.includes(c.status)).length, bad = n(E2E_BAD), ok = n(['passed']), rest = list.length - bad - ok, id = testId(t), open = caseOpen.has(id);
  // A collapsed run can have thousands of cases. Build and sort its rows only when opened.
  const cs = open ? list.map((c, i) => [c, i]).sort((a, b) => CASE_ORDER(a[0].status) - CASE_ORDER(b[0].status) || a[1] - b[1]).map(x => x[0]) : [];
  return `<details class="tcases" data-case="${esc(id)}"${open ? ' open' : ''}><summary>케이스 ${list.length} · 통과 ${ok}${bad ? ` · <b style="color:var(--bad)">실패 ${bad}</b>` : ''}${rest ? ` · 기타 ${rest}` : ''}</summary>
    <div class="tcase-list">${cs.map(c => { const k = caseCls(c.status);
      return `<div class="tcase ${k}"><span class="tkc ${k}"><i>${TK_IC[k] || '·'}</i>${esc(E2E_TEST[c.status] || c.status || '?')}</span><code>${esc(c.id || '—')}</code><span class="tcase-t">${esc(c.title || '')}</span>${c.ms ? `<span class="st">${Math.round(c.ms / 1000)}s</span>` : ''}${c.msg ? `<span class="tcase-msg">${esc(cut(c.msg, 200))}</span>` : ''}</div>`; }).join('')}</div></details>`;
}
document.addEventListener('toggle', e => {
  const { case: id, hist, srv } = e.target.dataset || {};
  if (id == null || !e.target.isConnected) return;
  if (!e.target.open) {
    caseOpen.delete(id); e.target.querySelector('.tcase-list')?.replaceChildren();
    morphTrees.delete($('#view'));  // rows removed outside morph must be recreated on the next opening
    return;
  }
  if (caseOpen.has(id)) return;  // a render restoring an already open toggle
  caseOpen.add(id);
  if (hist && !caseLists.has(hist)) api.testRun(hist, srv).catch(() => null).then(r => { caseLists.set(hist, r?.cases?.length ? r.cases : null); render(); });
  else render();
}, true);
let testsOpen = true;
// The agents view keeps only running tests; finished ones are in the 「테스트」 tab.
function testsHtml() {
  const live = testItems().filter(testLive).sort((a, b) => (a.started_at || '').localeCompare(b.started_at || ''));
  if (!live.length) return '';
  return `<details class="tests-sec" ${testsOpen ? 'open' : ''}><summary class="sec-h"><h2>테스트</h2><span>실행 중 ${live.length}</span><a class="tests-all" href="#tests">전체 기록 →</a></summary>
    <div class="tests">${live.map(t => testRow(t)).join('')}</div></details>`;
}
// A session card's own runs from the progress directory (run-tc runs have e2eCardHtml): running ones, else the last one.
function testCardHtml(s) {
  const mine = testItems().filter(t => t.src === 'file' && t.sess === s);
  const live = mine.filter(testLive), last = mine.filter(t => !testLive(t)).sort((a, b) => (b.finished_at || '').localeCompare(a.finished_at || ''))[0];
  const rows = live.length ? live : last ? [last] : [];
  return rows.length ? `<div class="e2e e2e-card">${rows.map(t => testRow({ ...t, label: null }, true).replace('<b class="e2e-tag">', `<b class="e2e-tag" title="${esc(t.label || '')}">`)).join('')}</div>` : '';
}

// A detail's test record: the runs its own sessions started — the session, and under a coordinator (or a script driver)
// every worker below it, through sub-coordinators and the script drivers it made. Matched by path, since the session
// detail is its own copy of the session. Running first, then newest finished.
function testRunsUnder(paths, handles) {
  paths = new Set(paths); handles = new Set(handles.filter(Boolean));
  for (let grew = true; grew;) {
    grew = false;
    for (const s of state.sessions) if (s.role === 'worker' && !s.parent && handles.has(s.coord_handle) && !paths.has(s.path)) {
      paths.add(s.path); if (s.own_handle) handles.add(s.own_handle); grew = true; }
  }
  const live = [], done = [];
  for (const t of allTestRuns()) if (t.sess && paths.has(t.sess.path)) (testLive(t) ? live : done).push(t);
  return [...live.sort((a, b) => tms(a.started_at) - tms(b.started_at)), ...done.sort((a, b) => tms(b.finished_at) - tms(a.finished_at))];
}
const DTEST_MAX = 60;
// many: runs from more than one session, so each row names who ran it
function testsTabHtml(runs, many) {
  if (!runs.length) return `<div class="box st">${many ? '이 세션과 그 아래 워커가' : '이 세션이'} 실행한 테스트 기록이 없습니다. <code>atest run</code> 으로 감싼 테스트와 run-tc 실행이 여기에 남습니다 (서버 보관 30일).</div>`;
  const live = runs.filter(testLive), done = runs.filter(t => !testLive(t)), nf = done.filter(testFailed).length;
  const by = new Set(runs.map(t => t.sess.path)).size;
  return `<div class="box"><h3>테스트 기록 <span class="st">${live.length ? `실행 중 ${live.length} · ` : ''}완료 ${done.length}회 · 통과 ${done.length - nf} · ${nf ? `<b style="color:var(--bad)">실패 ${nf}</b>` : '실패 0'}${many ? ` · 실행한 세션 ${by}` : ''}</span> <a class="tests-all" href="#tests">전체 기록 →</a></h3>
    <div class="tests tests-done">${runs.slice(0, DTEST_MAX).map(t => testRow(many ? t : { ...t, sess: null, owner: null }, false, true)).join('')}</div>
    ${runs.length > DTEST_MAX ? `<div class="st" style="margin-top:6px">최근 ${DTEST_MAX}건만 보입니다. 나머지는 「테스트」 탭에서 찾을 수 있습니다.</div>` : ''}</div>`;
}

// ---------- 「테스트」 tab: running tests plus every finished run the server kept (/api/tests, 30 days) ----------
const TEST_SPANS = { 1: '24시간', 7: '7일', 30: '30일' }, TEST_RESULTS = { all: '전체', failed: '실패', done: '통과', other: '확인·빨강·실행 오류' };
let tst = { span: 7, result: 'all', kind: 'all', q: '' }, testsMounted = false, testHist = { at: undefined, runs: [] };
try { Object.assign(tst, JSON.parse(localStorage.getItem('adash.tests') || '{}')); } catch {}
const testFailed = t => testEnd(t) === 'fail';
const testOther = t => !['pass', 'fail'].includes(testEnd(t));
const tms = ts => ts ? +toDate(ts) || 0 : 0;  // sources mix "Z" and "+09:00": compare instants, not strings
// The archive is fetched again only when a server reports a newer history_at; one request at a time.
let testHistReq = null;
function testHistLoad() {
  const at = state.tests?.history_at ?? null;
  if (testHist.at === at) return null;
  return testHistReq ||= api.tests().then(r => { testHist = { at, runs: r?.runs || [] }; return true; }, () => false).finally(() => { testHistReq = null; });
}
const testId = t => t.id || (t.src === 'file' ? `file:${t.key}:${t.started_at || t.finished_at}` : testLive(t) ? 'run-tc-live:' + t.key : 'run-tc:' + t.key);
// Current items win over their archived copy (same id); archived ones get their session back when it is still tracked.
function allTestRuns() {
  const cur = testItems(), seen = new Set(cur.map(testId));
  const kept = new Map(testHist.runs.map(r => [r.id, r]));
  const old = testHist.runs.filter(r => !seen.has(r.id)).map(r => ({ ...r, sess: e2eSessOf({ terminal: r.terminal, session_id: r.session_id, caller: r.owner }) }));
  return [...cur.map(t => t.cases?.length || !kept.get(testId(t))?.cases?.length ? t : { ...t, cases: kept.get(testId(t)).cases }), ...old];
}
const DOW = '일월화수목금토';
const dayKey = ts => { const d = ts ? toDate(ts) : null; return d && !isNaN(d) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''; };
const dayLabel = k => { if (!k) return '날짜 미상'; const d = new Date(k + 'T00:00'); const today = dayKey(new Date().toISOString()); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})${k === today ? ' · 오늘' : ''}`; };
async function renderTests() {
  await testHistLoad();
  const all = allTestRuns(), kinds = [...new Set(all.map(t => t.kind || 'test'))].sort();
  if (tst.kind !== 'all' && !kinds.includes(tst.kind)) tst.kind = 'all';
  const save = () => { try { localStorage.setItem('adash.tests', JSON.stringify(tst)); } catch {} };
  if (!testsMounted) {
    $('#view').innerHTML = `<div class="controls">
        <div class="seg" id="tests-span">${Object.entries(TEST_SPANS).map(([k, l]) => `<button data-k="${k}">최근 ${l}</button>`).join('')}</div>
        <div class="seg" id="tests-result">${Object.entries(TEST_RESULTS).map(([k, l]) => `<button data-k="${k}">${l}</button>`).join('')}</div>
        <select id="tests-kind" class="field" title="테스트 종류"></select>
        <input type="search" id="tests-q" class="field" placeholder="이름·실행자·케이스·실패 검색" value="${esc(tst.q)}">
      </div><div id="tests-body"></div>`;
    for (const [id, key] of [['#tests-span', 'span'], ['#tests-result', 'result']])
      $(id).querySelectorAll('button').forEach(b => b.onclick = () => { tst[key] = key === 'span' ? +b.dataset.k : b.dataset.k; save(); renderTests(); });
    $('#tests-kind').onchange = e => { tst.kind = e.target.value; save(); renderTests(); };
    $('#tests-q').oninput = e => { tst.q = e.target.value; save(); renderTests(); };
    testsMounted = true;
  }
  for (const [id, key] of [['#tests-span', 'span'], ['#tests-result', 'result']])
    $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === String(tst[key])));
  // Kinds are open-ended (any atest --kind), so they go in a menu: the ones run within the span, most runs first.
  const kc = {}, inSpan = all.filter(t => testLive(t) || ageS(t.finished_at) <= tst.span * 86400);
  inSpan.forEach(t => { const k = t.kind || 'test'; kc[k] = (kc[k] || 0) + 1; });
  if (tst.kind !== 'all') kc[tst.kind] ||= 0;
  const kOpts = [['all', `모든 종류 ${inSpan.length}`], ...Object.entries(kc).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => [k, `${k.toUpperCase()} ${n}`])]
    .map(([k, l]) => `<option value="${esc(k)}"${k === tst.kind ? ' selected' : ''}>${esc(l)}</option>`).join('');
  if ($('#tests-kind').dataset.h !== kOpts) { $('#tests-kind').innerHTML = kOpts; $('#tests-kind').dataset.h = kOpts; }
  const q = tst.q.trim().toLowerCase();
  const hit = t => (tst.kind === 'all' || (t.kind || 'test') === tst.kind)
    && (!q || [t.label, t.key, t.owner, t.detail, t.sess && nameOf(t.sess), ...(t.failures || []).map(f => f.id + ' ' + f.msg), ...(t.cases || []).map(c => c.id + ' ' + c.title)].some(x => x && String(x).toLowerCase().includes(q)));
  const live = all.filter(t => testLive(t) && hit(t) && tst.result === 'all').sort((a, b) => (a.started_at || '').localeCompare(b.started_at || ''));
  const done = all.filter(t => !testLive(t) && ageS(t.finished_at) <= tst.span * 86400 && hit(t)).sort((a, b) => tms(b.finished_at) - tms(a.finished_at));
  const nf = done.filter(testFailed).length, no = done.filter(testOther).length, nerr = done.filter(t => testEnd(t) === 'error').length;
  const shown = done.filter(t => tst.result === 'all' || (tst.result === 'failed' ? testFailed(t) : tst.result === 'other' ? testOther(t) : testEnd(t) === 'pass'));
  const days = {}; shown.forEach(t => (days[dayKey(t.finished_at)] ||= []).push(t));
  const other = no ? ` · 확인·빨강·실행 오류 ${no}` : '', ran = done.length - nerr;
  const sum = done.length ? `완료 ${done.length}회 · 통과 ${done.length - nf - no} · ${nf ? `<b style="color:var(--bad)">실패 ${nf}</b>` : '실패 0'}${other}${ran ? ` · 통과율 ${Math.round((ran - nf) / ran * 100)}%` : ''}` : '완료 기록 없음';
  $('#tests-body').innerHTML = `<div class="sec-h"><h2>테스트 기록</h2><span>최근 ${TEST_SPANS[tst.span]} · ${sum}${live.length ? ` · 실행 중 ${live.length}` : ''}</span></div>
    ${live.length ? `<div class="sec-h"><h2>실행 중 ${live.length}</h2></div><div class="tests">${live.map(t => testRow(t, false, true)).join('')}</div>` : ''}
    ${Object.entries(days).map(([k, ts]) => `<div class="sec-h"><h2>${dayLabel(k)}</h2><span>${ts.length}회${ts.some(testFailed) ? ` · 실패 ${ts.filter(testFailed).length}` : ''}</span></div>
      <div class="tests tests-done">${ts.map(t => testRow(t, false, true)).join('')}</div>`).join('')}
    ${!live.length && !shown.length ? '<div class="empty">조건에 맞는 테스트 기록이 없습니다.</div>' : ''}
    <div class="st" style="margin-top:10px">완료된 실행은 서버가 30일(최대 2,000건) 보관합니다. 원본은 /private/tmp/agent-test-progress 와 run-tc 진행 파일입니다.</div>`;
}

// One block of the agents view: a header with the counts, then the families and solo sessions ordered by state.
// srv is the metric server the block belongs to in 「서버별 보기」 (null for the merged list).
function agentsHtml(fv, sv, srv) {
  const count = (f, k) => (k === 'c' ? (f.coord || !termOwner(f.handle).title ? 1 : 0) : f.workers.filter(liveSess).length) + f.subs.filter(liveFam).reduce((a, x) => a + count(x, k), 0);
  // One list ordered by state (attention first, idle last); within a state orchestrations lead solo sessions, then newest first.
  // Minimised coordinators sink below every expanded one.
  // Pinned ones lead the list, ahead of the minimised order too.
  const items = [...fv.map(f => ({ started: f.started, f, r: famRank(f), o: 0, m: +shut(f), p: +!famPinned(f) })), ...sv.map(s => ({ started: s.started || '', s, r: sessRank(s), o: 1, m: 0, p: +!s.pinned }))]
    .sort((a, b) => a.p - b.p || a.m - b.m || a.r - b.r || a.o - b.o || b.started.localeCompare(a.started));
  const nc = fv.reduce((a, f) => a + count(f, 'c'), 0), nw = fv.reduce((a, f) => a + count(f, 'w'), 0);
  const title = srv ? `${srvTitle(srv)}<span>에이전트 ${nc + nw + sv.length}</span>` : `<h2>에이전트 ${nc + nw + sv.length}</h2>`;
  if (!items.length) return srv ? `<div class="sec-h srv-h">${title}</div><div class="empty srv-empty">표시할 에이전트가 없습니다.</div>` : '';
  let h = `<div class="sec-h${srv ? ' srv-h' : ''}">${title}<span>코디네이터 ${nc} · 워커 ${nw} · 단독 ${sv.length}</span>
    <span class="fold-all"><button class="act" data-fold="open" title="코디네이터 묶음·드라이버·티켓·저장소를 모두 펼침">모두 펼치기</button><button class="act" data-fold="min" title="모두 최소화">모두 최소화</button></span></div>`;
  // Expanded families share a wrapping row with the other cards; opening one no longer takes the entire row.
  return h + `<div class="ag-tiles">${items.map(it => it.s ? card(it.s, 'solo') : shut(it.f) ? miniFam(it.f) : famHtml(it.f)).join('')}</div>`;
}
const srvTitle = srv => { const [cls, st] = srvState(srv); return `<h2>${esc(srv.name)}</h2><span class="sp-msg ${cls}" title="${esc(srv.url)}">${esc(st)}</span>`; };
// ---------- 워크트리: a QA set's tickets with their worktrees, reviewed ticket by ticket in VS Code ----------
// Each server joins its QA sets' Jira children, Orca worktrees, vault step notes and test runs (/api/reviews). A review
// is recorded in the step note's frontmatter; the server moves its shas along with the worktrees' HEADs (rebases), and it
// reads 「재오픈」 once the driver starts a later round than the one the review saw. Opening VS Code
// goes to the set's server and works only when that server is this device's loopback (set.local); elsewhere (a phone,
// another machine) the button is not drawn.
let wtData = { at: undefined, sets: [], jira: '' }, wtMounted = false, wtBodyHtml = '';
const WT_FILTERS = { all: ['전체보기', () => true], early: ['진행중 이전건만 보기', t => ['todo', 'prog', 'hold'].includes(jiraStage(t))] };
// f: 'all' or 'early' (Jira 시작 전·진행 중·보류 only — the tickets not yet handed on as 개발 완료), q: search. A saved
// filter from the old review chips / Jira and QA menus falls back to 'all'.
const wtf = (() => { const d = { f: 'all', q: '' }; try { const o = JSON.parse(localStorage.getItem('adash.wt') || '{}'); if (typeof o.q === 'string') d.q = o.q; if (o.f in WT_FILTERS) d.f = o.f; } catch {}
  return d; })();
const wtHit = t => { const q = wtf.q.trim().toLowerCase();
  return WT_FILTERS[wtf.f][1](t) && (!q || [t.key, t.summary, ...t.repos.map(r => r.branch)].some(x => x && x.toLowerCase().includes(q))); };
const WT_REVIEW = { changed: ['fail', '리뷰 후 변경'], reopened: ['fail', '재오픈 후 리뷰 대기'], pending: ['wait', '리뷰 대기'], done: ['done', '리뷰 완료'], none: ['pending', '워크트리 없음'] };
const WT_ORDER = ['changed', 'reopened', 'pending', 'done', 'none'];
// Ended QA sets (qa-driver retire) leave the top for a folded 「종료된 QA」 card at the bottom, read-only; the ones opened
// are remembered. The set just ended from this page is scrolled to and marked once it comes back retired.
const wtArch = (() => { try { return new Set(JSON.parse(localStorage.getItem('adash.wtarch') || '[]')); } catch { return new Set(); } })();
let wtJustRetired = null;
// Jira status → stage. 보류(Holding), 개발 완료 and QA 준비 완료 share Jira's 'indeterminate' category with 진행 중, so they
// go by name; an unknown name falls back to its category.
const WT_JIRA = { todo: '시작 전', prog: '진행 중', hold: '보류', dev: '개발 완료', ready: 'QA 준비 완료', qa: 'QA 완료' };
const jiraStage = t => {
  const n = (t.status || '').replace(/\s/g, '');
  return /hold|홀딩|보류/i.test(n) ? 'hold' : /QA준비/.test(n) ? 'ready' : /개발완료/.test(n) ? 'dev' : /QA완료/.test(n) || t.cat === 'done' ? 'qa' : t.cat === 'new' ? 'todo' : 'prog';
};
// A note in Obsidian. Inside a server's vault it goes by vault name and vault-relative path, which also opens on a phone
// (the Mac's absolute path does not exist there and Obsidian only starts); outside one, by absolute path.
const obsLink = p => {
  const root = (state?.vaults || []).find(v => p.startsWith(v + '/'));
  return root ? `obsidian://open?vault=${encodeURIComponent(root.split('/').pop())}&file=${encodeURIComponent(p.slice(root.length + 1).replace(/\.md$/, ''))}`
    : 'obsidian://open?path=' + encodeURIComponent(p);
};
const BASE_SRC = { PR: 'PR 의 base', QA: '에픽 QA 브랜치 (epic.json)', 설정: 'prefs.json review_bases', 기본: '설정 없음 → main' };
function wtTest(x) {
  if (!x) return '';
  const live = x.phase !== 'done' && x.phase !== 'failed', end = live ? null : testEnd(x) === 'pass' && /[1-9]\d* failures?/.test(x.detail || '') ? 'fail' : testEnd(x);
  const cls = live ? 'run' : TEST_END[end][0];
  return `<span class="tkc ${cls}" title="${esc([x.label, x.detail].filter(Boolean).join(' · '))}"><i>${TK_IC[cls]}</i>${esc((x.kind || '테스트').toUpperCase())} ${live ? '실행 중' : TEST_END[end][1]} · ${ago(x.finished_at || x.updated_at || x.started_at)}</span>`;
}
// 「PR 후 머지」: the server hands a 진행 중 ticket to a supervised Orca worker (Task title "<key> 반출").
const WT_SHIP = { launching: ['run', '반출 시작 중'], pending: ['run', '반출 대기'], dispatched: ['run', '반출 중'], blocked: ['wait', '반출 막힘'],
  completed: ['done', '반출 완료'], failed: ['fail', '반출 실패'], cancelled: ['pending', '반출 취소'], launch_failed: ['fail', '반출 시작 실패'] };
const shipOpen = t => t.ship && !['completed', 'failed', 'cancelled', 'launch_failed'].includes(t.ship.status);
function wtShip(t) {
  if (!t.ship) return '';
  const [cls, lbl] = WT_SHIP[t.ship.status] || ['pending', '반출 ' + t.ship.status];
  const tip = [t.ship.error, t.ship.task_id && `태스크 ${t.ship.task_id}`, t.ship.at && hhmm(t.ship.at)].filter(Boolean).join(' · ');
  return `<span class="tkc ${cls}" title="${esc(tip)}"><i>${TK_IC[cls] || '·'}</i>${lbl}</span>`;
}
// QA driver progress: the stage track of a ticket (exports/state-contract.md of qa-ticket-driver), the set's automations.
const QA_ST = { selected: '선별', worktree: '워크트리', analysis: '분석', implementing: '구현', reviewing: '검토', committed: '커밋 완료',
  approved: '반출 승인', delivered: '반출', cleaned: '정리' };
// What each stage means, and who moves the ticket on to the next one (user: the driver waits for a person).
const QA_DESC = {
  selected: ['드라이버가 QA 에픽에서 이 티켓을 처리 대상으로 골랐다 (신규·재오픈)', '드라이버가 워크트리를 만든다'],
  worktree: ['이 티켓 전용 Orca 워크트리를 만들었다', '드라이버가 코디네이터를 띄운다'],
  analysis: ['코디네이터가 원인을 코드로 짚어 기록하는 중', '코디네이터가 저장소별 워커에게 구현을 넘긴다'],
  implementing: ['저장소별 워커가 구현하는 중', '워커가 모두 끝내면 검토로 넘어간다'],
  reviewing: ['워커가 모두 끝냈고 코디네이터가 결과를 검토하는 중', '검토를 통과하면 커밋한다'],
  committed: ['검토를 통과해 커밋까지 끝났다 — 반출 승인을 기다린다', '사용자가 반출을 승인한다', true],
  approved: ['사용자가 반출을 승인했다', '코디네이터가 PR 을 올려 넘긴다'],
  delivered: ['PR 을 올려 넘겼다', '사용자가 머지를 지시하면 코디네이터가 머지하고, 머지되면 드라이버가 정리한다', true],
  cleaned: ['워크트리와 브랜치를 정리했다 — 끝', ''],
};
// The worktree review tab's track stops at 반출: 정리 removes the worktree, so the tab never has a ticket to show in it.
const WT_QA = Object.keys(QA_ST).filter(k => k !== 'cleaned');
const qaTip = (k, i, at) => `${i + 1}. ${QA_ST[k]} — ${QA_DESC[k][0]}${at ? '\n들어간 시각 ' + clockAt(at) : ''}`;
function qaLegend() {
  const open = (() => { try { return localStorage.getItem('adash.qalegend') === '1'; } catch { return false; } })();
  return `<details class="qa-legend"${open ? ' open' : ''}><summary>QA 드라이버 ${WT_QA.length}단계란?</summary><ol>${WT_QA.map(k =>
    `<li><b>${QA_ST[k]}</b> — ${esc(QA_DESC[k][0])}${QA_DESC[k][1] ? `<span class="st"> → 다음: ${esc(QA_DESC[k][1])}</span>` : ''}</li>`).join('')}</ol>
    <div class="st">막힘: 그 단계에서 멈춰 사람의 판단을 기다린다 (빨간 번호, 사유는 마우스). N회차: 재오픈으로 다시 기동한 횟수. 제외: 드라이버가 처리하지 않는 티켓.</div></details>`;
}
function qaTrack(q) {
  if (!q) return '';
  // A cleaned ticket went through every stage the track shows.
  const keys = WT_QA, cur = q.stage === 'cleaned' ? keys.length : keys.indexOf(q.stage);
  let [, next, user] = QA_DESC[q.stage] || [];
  if (q.stage === 'delivered' && q.merge_at) [next, user] = ['코디네이터가 머지하고, 머지되면 드라이버가 정리한다', false];
  const nodes = keys.map((k, i) => `<span class="qa-step${i < cur ? ' done' : i === cur ? (q.blocked ? ' bad' : ' cur') : ''}" title="${esc(qaTip(k, i, q.at?.[k]))}"><i class="qa-n">${i + 1}</i><small>${QA_ST[k]}</small></span>`).join('<b></b>');
  const nextTxt = q.blocked ? '막힘 — 사람이 판단해야 다음으로 간다' : next ? '다음: ' + next : '';
  return `<div class="qa-track"><span class="qa-steps">${nodes}</span><span class="qa-lbl">${Math.min(cur + 1, keys.length)}/${keys.length} ${QA_ST[q.stage]}${q.driver && q.handoffs ? ` · 워커 ${q.done}/${q.handoffs}` : ''}${nextTxt ? `<span class="qa-next${user && !q.blocked ? ' user' : ''}">${esc(nextTxt)}</span>` : ''}</span>
    ${q.round > 1 ? `<span class="rv-flag warn" title="재오픈으로 다시 기동">${q.round}회차</span>` : ''}
    ${q.blocked ? `<span class="rv-flag bad" title="${esc(q.blocked_reason || '')}">막힘${q.blocked_reason ? ' · ' + esc(cut(q.blocked_reason, 40)) : ''}</span>` : ''}
    ${q.ignored ? '<span class="rv-flag">제외</span>' : ''}
    ${q.prs.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">PR ${i + 1}</a>`).join(' ')}</div>`;
}
const clockAt = ts => { if (!ts) return ''; const d = new Date(ts); return isNaN(d) ? String(ts) : d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }); };
// Coordinator and workers: the session whose Orca terminal is that handle, else the bare handle (terminal closed).
function qaAgents(q) {
  if (!q) return '';
  const chip = (h, lbl) => { const s = h && state.all?.find(x => x.orca_focus === h);
    return s ? `<a class="tkc ${OPEN(status(s)) ? 'run' : 'pending'}" href="#s=${encodeURIComponent(s.path)}" title="${esc(nameOf(s))}"><i>${OPEN(status(s)) ? '●' : '○'}</i>${lbl}</a>`
      : h ? `<span class="tkc pending" title="터미널이 닫혔거나 세션을 찾지 못함 (${esc(h)})"><i>○</i>${lbl}</span>` : ''; };
  return chip(q.coordinator, '코디네이터') + (q.workers || []).map(w => chip(w.handle, '워커 ' + w.name)).join('');
}
function qaAutoHtml(s) {
  const autos = s.automations || [];
  const RUN = { completed: ['done', '실행'], skipped_precheck: ['pending', '건너뜀'], failed: ['fail', '실패'], running: ['run', '실행 중'] };
  const box = autos.map(a => `<div class="qa-auto">
      <span class="tkc ${a.enabled ? 'run' : 'pending'}"><i>${a.enabled ? '●' : '○'}</i>${a.enabled ? '켜짐' : '꺼짐'}</span>
      <b>${esc(a.name || a.id)}</b><span class="st">${esc(a.rrule || '')}${a.next && a.enabled ? ' · 다음 ' + esc(clockAt(a.next)) : ''}${a.last ? ' · 마지막 ' + esc(clockAt(a.last)) : ''}</span>
      <span class="qa-runs">${(a.runs || []).slice(0, 8).map(r => { const [c, l] = RUN[r.status] || ['pending', r.status]; return `<i class="qa-run ${c}" title="${esc(l)} · ${esc(clockAt(r.at))}${r.error ? ' · ' + esc(r.error) : ''}"></i>`; }).join('')}</span>
      <span class="rv-acts"><button class="act big" data-qa-auto="${a.enabled ? 'disable' : 'enable'}" data-id="${esc(a.id)}" data-epic="${esc(s.epic)}" data-srv="${esc(s.server)}">${a.enabled ? '끄기' : '켜기'}</button>
        <button class="act big" data-qa-auto="run" data-id="${esc(a.id)}" data-epic="${esc(s.epic)}" data-srv="${esc(s.server)}" title="스케줄을 기다리지 않고 한 회차 실행 (precheck 가 할 일이 없으면 건너뜀)">지금 실행</button></span>
    </div>`).join('');
  const qs = s.tickets.map(t => t.qa).filter(Boolean);
  const counts = WT_QA.map(k => [k, qs.filter(q => q.stage === k).length]).filter(([, n]) => n);
  const sum = qs.length ? `<div class="rv-jsum">진행 ${WT_QA.length}단계 ${counts.map(([k, n]) => `<span class="rv-js">${QA_ST[k]} ${n}</span>`).join('')}${qs.some(q => q.blocked) ? `<span class="rv-js j-todo">막힘 ${qs.filter(q => q.blocked).length}</span>` : ''}</div>` : '';
  return (qs.length ? qaLegend() : '') + (autos.length ? `<div class="qa-autos">${box}</div>` : s.watch ? '<div class="st" style="margin-bottom:6px">이 묶음의 에픽을 부르는 Orca 자동화가 없습니다.</div>' : '') + sum;
}
// The set's QA preview (server `preview.rs`): the slot on the preview control server (`config.env` QA_PREVIEW_URL) built
// from the epic PRs — its deploy state as the control page shows it, the app addresses, and the build log's tail while
// it is deploying or failed. `error`: the control server could not be read, so only `epic.json`'s slot and addresses.
function qaPreviewHtml(s) {
  const p = s.preview;
  if (!p) return '';
  // The slot this epic recorded now serves another registered epic's PRs: that epic's preview, not this one's.
  if (p.taken_by) return `<div class="qa-sheet qa-preview"><div class="qsh-h"><b>미리보기${p.slot != null ? ` #${esc(p.slot)}` : ''}</b>
      <span class="rv-flag warn" title="이 에픽이 기록한 슬롯을 ${esc(p.taken_by)} 의 에픽 PR 이 다시 쓰고 있습니다">${esc(p.taken_by)} 이 사용 중</span></div></div>`;
  const tone = { on: 'done', busy: 'warn', off: 'muted' }[p.state] || 'bad';
  const state = p.state ? `<span class="qpv-st" style="color:var(--${tone})">● ${esc(p.label || p.state)}${p.detail ? ` <span class="st">${esc(p.detail)}</span>` : ''}</span>` : '';
  const refs = (p.refs || []).map(r => `${r.app || r.repo}: ${r.title || ''}`).join('\n');
  const ctl = p.base ? `<a href="${esc(p.base)}" target="_blank" rel="noopener">제어 페이지</a>` : '';
  const urls = (p.urls || []).map(u => `<a href="${esc(u.url)}" target="_blank" rel="noopener">${esc(u.label || u.url)}</a>`).join('');
  const log = p.log?.length ? `<details class="qpv-log"><summary>빌드 로그 끝 ${p.log.length}줄</summary><pre>${esc(p.log.join('\n'))}</pre></details>` : '';
  return `<div class="qa-sheet qa-preview"><div class="qsh-h"><b title="${esc(refs)}">미리보기${p.slot != null ? ` #${esc(p.slot)}` : ''}</b>${state}${ctl}
      ${p.stale ? '<span class="rv-flag warn" title="이 슬롯의 PR 이 에픽 PR 과 다릅니다 — 다른 미리보기로 바뀌었을 수 있습니다">에픽 PR 아님</span>' : ''}
      ${p.error ? `<span class="rv-flag bad" title="${esc(p.error)}">상태 못 읽음</span>` : ''}</div>
    ${urls ? `<div class="qpv-urls">${urls}</div>` : ''}${log}</div>`;
}
// The set's TC sheet (prefs `qa_sets[].sheet`): its Summary tab as `aqa sheet` last recorded it — the QA driver's run
// reads the sheet through the Drive connector, so the numbers are only as fresh as the driver's last run.
function qaSheetHtml(s) {
  const g = s.sheet;
  if (!g) return '';
  const link = g.url ? `<a href="${esc(g.url)}" target="_blank" rel="noopener">시트 열기</a>` : '';
  if (g.total == null) return `<div class="qa-sheet"><div class="qsh-h"><b>TC 진행</b>${link}<span class="st">아직 받은 값이 없습니다 — QA 드라이버가 다음에 돌 때 읽습니다</span></div></div>`;
  const n = g.total || 1, done = g.total - g.ntest, pct = v => Math.round(v / n * 1000) / 10;
  const old = Date.now() - new Date(g.at) > 3 * 3600e3;
  const parts = [['pass', 'Pass', 'var(--done)'], ['fail', 'Fail', 'var(--bad)'], ['blocked', 'Blocked', 'var(--warn)'], ['dropped', 'Dropped', 'var(--muted)']];
  const barOf = (x, m) => parts.map(([k, l, c]) => x[k] ? `<i style="width:${x[k] / m * 100}%;background:${c}" title="${l} ${x[k]}"></i>` : '').join('');
  const bar = barOf(g, n);
  // One gauge per device column of the sheet's per-device table (`devices`), named 데스크톱 · iOS · AOS when the column says so.
  const kind = name => /\b(aos|android)\b|안드로이드/i.test(name) ? 'AOS' : /\b(ios|iphone|ipad)\b|아이폰/i.test(name) ? 'iOS' : /desktop|\bpc\b|데스크톱|데스크탑/i.test(name) ? '데스크톱' : '';
  const devs = (g.devices || []).map(d => {
    const k = kind(d.name), m = d.total || 0, run = m - (d.ntest || 0), r = v => m ? `${Math.round(v / m * 1000) / 10}%` : '-';
    const counts = parts.filter(([key]) => d[key]).map(([key, l, c]) => `<span><i class="sw" style="background:${c}"></i> ${l} ${d[key]}</span>`).join('');
    return `<div class="qsd${m ? '' : ' off'}"><b title="${esc(d.name)}">${esc(k || d.name)}${k ? `<small>${esc(d.name)}</small>` : ''}</b>
      <div class="qsh-bar" title="수행 ${run}/${m}">${barOf(d, m || 1)}</div>
      <span class="qsd-n">${m ? `수행 <b>${r(run)}</b> ${run}/${m} · Pass ${r(d.pass)}` : '대상 없음'}</span>
      <span class="qsd-c">${counts}${m && d.ntest ? `<span>남음 ${d.ntest}</span>` : ''}</span></div>`;
  }).join('');
  const tile = (v, l, tip) => `<div class="qs-tile"${tip ? ` title="${esc(tip)}"` : ''}><b>${v}</b><span>${l}</span></div>`;
  const meta = [g.version, g.device, g.tester, g.period].filter(Boolean).map(esc).join(' · ');
  return `<div class="qa-sheet"><div class="qsh-h"><b>TC 진행</b>${link}<span class="st">${meta}</span>
      <span class="${old ? 'rv-flag warn' : 'st'}" title="${esc(clockAt(g.at))}">갱신 ${esc(ago(g.at))}</span></div>
    <div class="qsh-bar" title="수행 ${done}/${g.total}">${bar}</div>
    ${devs ? `<div class="qsh-devs">${devs}</div>` : ''}
    <div class="qs-tiles">${[
      tile(`${pct(done)}%`, `수행률 ${done}/${g.total}`, '(총 TC − N-Test) / 총 TC'),
      tile(`${pct(g.pass)}%`, 'Pass율', 'Pass / 총 TC'),
      ...parts.map(([k, l, c]) => tile(g[k], `<i class="sw" style="background:${c}"></i> ${l}`)),
      tile(g.ntest, '남음 (N-Test)')].join('')}</div></div>`;
}
// 「QA 통계」 of a set, all from /api/reviews: a summary, rounds started and finished per day, and the change size.
function qaStatsHtml(s) {
  const T = s.tickets, n = T.length;
  if (!n) return '';
  const open = (() => { try { return localStorage.getItem('adash.qastats') === '1'; } catch { return false; } })();
  const qs = T.map(t => t.qa).filter(Boolean), fin = T.filter(t => jiraStage(t) === 'qa').length, pct = Math.round(fin / n * 100);
  const re = qs.filter(q => q.round > 1).length, rounds = qs.reduce((a, q) => a + (q.round || 0), 0);
  const tile = (v, l, tip, extra = '') => `<div class="qs-tile"${tip ? ` title="${esc(tip)}"` : ''}><b>${v}</b><span>${l}</span>${extra}</div>`;
  const tiles = [
    tile(`${fin}/${n}`, `QA 완료 ${pct}%`, 'Jira 가 QA 완료인 티켓 / 에픽의 하위 티켓', `<i class="qs-bar"><i style="width:${pct}%"></i></i>`),
    qs.length ? tile(re, `재오픈 티켓 ${Math.round(re / qs.length * 100)}%`, '2회차 이상 기동한 티켓 / 드라이버가 잡은 티켓') : '',
    qs.length ? tile((rounds / qs.length).toFixed(1), '평균 회차', `드라이버가 잡은 티켓의 회차 합 ${rounds}`) : '',
    tile(`${qs.length}/${n}`, '드라이버 기동', '드라이버가 한 번이라도 잡은 티켓'),
    qs.length ? tile(qs.filter(q => q.blocked).length, '막힘') : ''].join('');
  // Rounds started (1회차 = 신규, later = 재오픈) and tickets committed, per local day over the last 14 days.
  const now = new Date(), days = [];
  for (let i = 13; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i); days.push({ d, k: dayKey(d.toISOString()), neu: [], re: [], fin: [] }); }
  const byDay = Object.fromEntries(days.map(x => [x.k, x]));
  for (const t of T) {
    const q = t.qa; if (!q) continue;
    (q.rounds || []).forEach((r, i) => byDay[dayKey(r)]?.[i ? 're' : 'neu'].push(t.key));
    const f = q.at?.committed;
    if (f) byDay[dayKey(f)]?.fin.push(t.key);
  }
  while (days.length > 7 && !days[0].neu.length && !days[0].re.length && !days[0].fin.length) days.shift();
  const tot = k => days.reduce((a, x) => a + x[k].length, 0);
  const max = Math.max(1, ...days.map(x => Math.max(x.neu.length + x.re.length, x.fin.length)));
  const seg = (v, c) => v ? `<i style="height:${v / max * 100}%;background:${c}"></i>` : '';
  const lbl = v => v ? `<em>${v}</em>` : '';
  const WD = '일월화수목금토';
  const cols = days.map((x, i) => `<div class="qs-day" data-qs="${i}"><div class="qs-bars"><span class="qs-b">${lbl(x.neu.length + x.re.length)}${seg(x.re.length, 'var(--c2)')}${seg(x.neu.length, 'var(--c1)')}</span><span class="qs-b">${lbl(x.fin.length)}${seg(x.fin.length, 'var(--c3)')}</span></div><small>${x.d.getMonth() + 1}/${x.d.getDate()}</small></div>`).join('');
  qaStatsDays[s.epic + '|' + s.server] = days.map(x => `<b>${x.d.getMonth() + 1}/${x.d.getDate()} (${WD[x.d.getDay()]})</b>`
    + [['neu', '신규 기동', 'var(--c1)'], ['re', '재오픈 기동', 'var(--c2)'], ['fin', '커밋 완료', 'var(--c3)']].map(([k, l, c]) =>
      `<br><i class="sw" style="background:${c}"></i>${l} <b>${x[k].length}</b>${x[k].length ? ' · ' + esc(x[k].join(', ')) : ''}`).join(''));
  const leg = [['var(--c1)', '신규 기동', tot('neu')], ['var(--c2)', '재오픈 기동', tot('re')], ['var(--c3)', '커밋 완료', tot('fin')]]
    .map(([c, l, v]) => `<span><i style="background:${c}"></i>${l} <b>${v}</b></span>`).join('');
  // Change size, summed per repo: a worktree on disk by its diff against the base, a removed one (t.gone) by its PR's
  // size, so cleaned tickets stay counted. A repo counts a ticket once however many rows it has there.
  const rp = {}, prs = new Set();
  let wt = 0, gone = 0;
  for (const t of T) {
    const rows = [...t.repos, ...(t.gone || [])];
    if (t.repos.length) wt++; else if (rows.length) gone++;
    const seen = new Set();
    for (const r of rows) {
      const a = rp[r.repo] ||= { t: 0, files: 0, ins: 0, dels: 0 };
      if (!seen.has(r.repo)) { seen.add(r.repo); a.t++; }
      a.files += r.files || 0; a.ins += r.ins || 0; a.dels += r.dels || 0;
      if (r.pr?.url) prs.add(r.pr.url);
    }
    (t.qa?.prs || []).forEach(u => prs.add(u));
  }
  const rows = Object.entries(rp).sort((a, b) => b[1].ins + b[1].dels - a[1].ins - a[1].dels);
  const sum = rows.reduce((a, [, x]) => ({ t: a.t + x.t, files: a.files + x.files, ins: a.ins + x.ins, dels: a.dels + x.dels }), { t: 0, files: 0, ins: 0, dels: 0 });
  const tr = (name, x, cls = '') => `<tr${cls}><td>${name}</td><td>${x.t}</td><td>${x.files}</td><td class="ins">+${x.ins}</td><td class="dels">−${x.dels}</td></tr>`;
  const code = rows.length ? `<table class="qs-tbl"><thead><tr><th>저장소</th><th>티켓</th><th>파일</th><th>추가</th><th>삭제</th></tr></thead><tbody>${rows.map(([k, x]) => tr(esc(k), x)).join('')}${rows.length > 1 ? tr('합계', sum, ' class="tot"') : ''}</tbody></table>`
    : '<div class="st">워크트리나 PR 이 남은 티켓이 없습니다.</div>';
  return `<details class="qa-legend qa-stats" data-set="${esc(s.epic + '|' + s.server)}"${open ? ' open' : ''}><summary>QA 통계</summary>
    <div class="qs-tiles">${tiles}</div>
    ${qs.length ? `<div class="qs-h">일별 추이 <span class="st">최근 ${days.length}일 · 왼쪽 막대 = 기동한 회차, 오른쪽 = 커밋 완료</span></div>
    <div class="qs-chart">${cols}</div><div class="qs-leg">${leg}</div>` : ''}
    <div class="qs-h">코드 변경 규모 <span class="st">워크트리가 남은 티켓 ${wt}개 (베이스 대비) · 정리된 티켓 ${gone}개 (PR 기준) · PR ${prs.size}개</span></div>${code}
    <div class="st">완료는 티켓의 마지막 회차 시각만 남아 앞 회차의 완료는 세지 않습니다. 정리된 티켓은 PR 의 추가·삭제 줄로 셉니다.</div></details>`;
}
const qaStatsDays = {};
// The closing report of an ended set: the figures (report.json, written once when the server saw the set retired) and
// the analysis a headless claude writes from them, the tickets' notes and PRs (report.md) — issue types, how much was
// fixed, why tickets reopened, proposals for less QA next time. The ticket list is folded under it.
const QA_ANA = { launching: ['wait', '워커 기동 중'], launch_failed: ['fail', '워커 기동 실패'], running: ['run', '작성 중'], completed: ['done', '작성 완료'], failed: ['fail', '작성 실패'] };
const QA_ANA_BUSY = ['launching', 'running'];
function qaReportHtml(s) {
  const r = s.report, a = s.analysis || {};
  if (!r) return '<div class="st">보고서를 아직 쓰지 않았습니다 (다음 갱신에 작성).</div>';
  const pct = (x, y) => y ? Math.round(x / y * 100) + '%' : '—', fin = r.jira?.qa || 0;
  const span = r.begin ? (new Date(r.end) - new Date(r.begin)) / 864e5 : null;
  const tile = (v, l, tip) => `<div class="qs-tile"${tip ? ` title="${esc(tip)}"` : ''}><b>${v}</b><span>${l}</span></div>`;
  const max = Math.max(1, ...(r.days || []).map(d => d.rounds));
  const days = (r.days || []).map(d => `<div class="qs-day" title="${esc(d.day)} · 기동 ${d.rounds}회차"><div class="qs-bars"><span class="qs-b"><em>${d.rounds}</em><i style="height:${d.rounds / max * 100}%;background:var(--c1)"></i></span></div><small>${+d.day.slice(5, 7)}/${+d.day.slice(8)}</small></div>`).join('');
  const busy = QA_ANA_BUSY.includes(a.status), [cls, lbl] = QA_ANA[a.status] || (a.md ? ['done', '작성 완료'] : ['pending', '작성 전']);
  const k = s.epic + '|' + s.server;
  const head = `<div class="qa-ana-h"><span class="tkc ${cls}"><i>${TK_IC[cls]}</i>분석 ${lbl}${a.md_at ? ' · ' + esc(clockAt(a.md_at)) : a.at ? ' · ' + esc(clockAt(a.at)) : ''}</span>
    ${a.error ? `<span class="rv-flag bad" title="${esc(a.error)}">${esc(cut(a.error, 60))}</span>` : ''}
    <span class="rv-acts"><button class="act big" data-qa-set="report" data-epic="${esc(s.epic)}" data-srv="${esc(s.server)}"${busy ? ' disabled title="워커가 쓰는 중입니다"' : ` title="헤드리스 claude 가 티켓 노트·PR 을 다시 읽고 분석 보고서를 새로 씁니다"`}>${a.md ? '보고서 다시 작성' : '보고서 작성'}</button></span></div>`;
  const body = a.md ? `<article class="qa-ana dz-doc" data-ana="${esc(k)}"><pre class="dz-raw">${esc(a.md)}</pre></article>`
    : `<div class="st qa-ana-wait">${busy ? '워커(헤드리스 claude)가 티켓 노트와 PR 을 읽고 이슈 유형·수정 규모·재오픈 원인·다음 QA 를 줄일 제안을 쓰고 있습니다. 끝나면 여기에 나타납니다.' : '분석 보고서가 없습니다. 「보고서 작성」으로 워커를 띄웁니다.'}</div>`;
  qaAnaMd[k] = a.md || '';
  return `<div class="qa-report">${head}${body}
    <details class="qa-arch-list"><summary>지표</summary>
      <div class="st" style="margin-bottom:6px">${r.begin ? `${esc(clockAt(r.begin))} ~ ` : ''}${esc(clockAt(r.end))}${span != null ? ` · ${span < 1 ? Math.round(span * 24) + '시간' : span.toFixed(1) + '일'}` : ''}</div>
      <div class="qs-tiles">
        ${tile(`${fin}/${r.tickets}`, `QA 완료 ${pct(fin, r.tickets)}`, 'Jira 가 QA 완료인 티켓 / 에픽의 하위 티켓')}
        ${tile(r.shipped, 'PR 반출 티켓', '드라이버가 PR 을 올렸거나 반출·정리까지 간 티켓')}
        ${tile(r.prs, 'PR')}
        ${tile(r.rounds, '기동 회차', `드라이버가 잡은 티켓 ${r.driven} · 평균 ${r.driven ? (r.rounds / r.driven).toFixed(1) : '—'}회차`)}
        ${tile(r.reopened, `재오픈 ${pct(r.reopened, r.driven)}`, '2회차 이상 기동한 티켓')}
        ${tile(r.lead?.median != null ? r.lead.median + 'h' : '—', '처리 시간 중앙값', `첫 회차 기동 → 커밋 완료 이후 마지막 단계, 티켓 ${r.lead?.n || 0}개`)}
      </div>
      ${days ? `<div class="qs-h">일별 기동 회차</div><div class="qs-chart">${days}</div>` : ''}
    </details>
  </div>`;
}
// report.md of each ended set by its card, rendered with marked once the card's markup is in place.
const qaAnaMd = {};
async function qaAnaRender(root) {
  const arts = [...root.querySelectorAll('.qa-ana[data-ana]')].filter(x => qaAnaMd[x.dataset.ana]);
  if (!arts.length) return;
  let marked;
  try { marked = await dzLib('marked'); } catch { return; }  // the raw text stays
  const renderer = {
    html: ({ text }) => esc(text),
    code: ({ text }) => `<pre><code>${esc(text)}</code></pre>`,
    link({ href, title, tokens }) { const label = this.parser.parseInline(tokens);
      return /^(https?:|mailto:)/i.test(href) ? `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''} target="_blank" rel="noreferrer">${label}</a>` : `<span>${label}</span>`; },
    image: ({ text }) => `<span class="st">[그림: ${esc(text || '')}]</span>`,
  };
  // ticket keys in the text (not already in a link) become Jira links
  const keyRe = /\b[A-Z][A-Z0-9]+-\d+\b/g;
  const linkKeys = el => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('a, code, pre') || !/\b[A-Z][A-Z0-9]+-\d+\b/.test(n.data) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const ns = []; while (w.nextNode()) ns.push(w.currentNode);
    for (const n of ns) { const f = document.createElement('span');
      f.innerHTML = esc(n.data).replace(keyRe, k => `<a href="${esc(wtData.jira)}/browse/${k}" target="_blank" rel="noopener">${k}</a>`);
      n.replaceWith(...f.childNodes); }
  };
  for (const art of arts) if (art.isConnected) { art.innerHTML = new marked.Marked({ gfm: true, renderer }).parse(qaAnaMd[art.dataset.ana]); linkKeys(art); }
}
// The set's watcher itself: an older watcher (not qa-driver) can hand its automation to qa-driver; coordinators of
// tickets that are past 진행 중 can be closed together; once every ticket is QA 완료 the QA can be ended (retire).
const qaFinished = (t, set) => { const q = t.qa; if (!q?.live?.length || !['dev', 'ready', 'qa'].includes(jiraStage(t)) && !['delivered', 'cleaned'].includes(q.stage)) return false;
  return !q.live.some(h => { const s = state.all?.find(x => x.orca_focus === h); return s && OPEN(status(s)); }); };
function qaLegacyHtml(s) {
  if (!s.watch) return '';
  const d = `data-epic="${esc(s.epic)}" data-srv="${esc(s.server)}"`;
  if (s.retired) return `<div class="qa-legacy end"><span class="tkc done"><i>✓</i>QA 종료됨</span><span class="st">자동화를 끄고 공용 코디네이션 워크트리를 지웠습니다. 상태 디렉터리는 남아 있습니다.</span></div>`;
  const fin = s.tickets.filter(t => qaFinished(t, s)), live = s.tickets.reduce((n, t) => n + (t.qa?.live?.length || 0), 0);
  const old = !s.adopted && (s.automations || []).length;
  const parts = [
    old ? `<span class="rv-flag warn" title="이 묶음의 자동화가 qa-driver 가 아닌 옛 워처를 부릅니다">옛 워처</span>` : '',
    s.coord_worktree ? `<span class="st" title="${esc(s.coord_worktree)}">공용 코디네이션 워크트리 ${esc(s.coord_worktree.split('/').pop())}</span>` : '',
    `<span class="st">열린 에이전트 터미널 ${live}</span>`,
    `<span class="rv-acts">${fin.length ? `<button class="act big" data-qa-set="close_finished" data-keys="${esc(fin.map(t => t.key).join(','))}" ${d} title="${esc(fin.map(t => t.key).join(', '))}\nJira 가 개발 완료 이후이거나 반출이 끝났고, 터미널의 세션이 쉬고 있는 티켓">끝난 코디네이터 닫기 (${fin.length})</button>` : ''}
      ${old ? `<button class="act big" data-qa-set="adopt_check" ${d} title="자동화의 precheck·prompt 를 qa-driver 로 바꿉니다. 남은 티켓부터 새 흐름(티켓마다 워크트리·코디네이터)으로 처리합니다">드라이버로 이관</button>` : ''}
      ${s.backend === 'brzo' && s.outbox ? `<button class="act big accent" data-qa-set="deliver" ${d} title="outbox 에서 드라이버 회차를 기다리는 코디네이터 메시지(반출 승인·머지 지시 등)를 Brzo 앱 웹 접속으로 지금 입력합니다. 질문을 기다리거나 사라진 코디네이터의 것은 드라이버 회차에 남깁니다">Brzo 로 바로 전달 (${s.outbox})</button>` : ''}
      ${s.finished ? `<button class="act big accent" data-qa-set="retire_check" ${d} title="자동화를 끄고, 공용 코디네이션 워크트리의 터미널을 닫고 워크트리를 지웁니다">QA 종료 처리</button>` : ''}</span>`];
  return `<div class="qa-legacy${s.finished ? ' end' : ''}">${s.finished ? '<b>모든 티켓이 QA 완료입니다.</b>' : ''}${parts.join('')}</div>`;
}
function qaMore(t, set) {
  const q = t.qa; if (!q) return '';
  const d = `data-key="${esc(t.key)}" data-epic="${esc(set.epic)}" data-srv="${esc(set.server)}"`, live = q.live?.length;
  const items = [
    set.backend !== 'brzo' && !live && !q.ignored && !['delivered', 'cleaned'].includes(q.stage) ? `<button class="act big" data-qa-tk="restart" ${d} title="기록된 브리프로 코디네이터를 새 터미널에 다시 띄웁니다">코디네이터 재기동</button>` : ''].join('');
  return items ? `<details class="qa-more"><summary class="act big" title="코디네이터 제어">⋯</summary><div>${items}</div></details>` : '';
}
function wtRepo(t, r) {
  const rs = (t.review_sha || {})[r.repo], moved = t.review !== 'pending' && rs && r.head && !r.head.startsWith(rs);
  const pr = r.pr ? ` <a href="${esc(r.pr.url)}" target="_blank" rel="noopener" title="PR ${esc(r.pr.state || '')}">#${r.pr.number}</a>` : '';
  const diff = r.ahead != null ? `<span><b>+${r.ahead}</b> 커밋 · <b>${r.files}</b> 파일 <span class="rv-ins">+${r.ins}</span> <span class="rv-del">−${r.dels}</span></span>` : '<span class="st">비교 불가 (베이스 없음)</span>';
  return `<div class="rv-repo">
    <span class="rv-rn" title="${esc(r.path)}">${esc(r.repo)}</span>
    <span class="st" title="${esc(r.name || '')}${r.comment ? ' · ' + esc(r.comment) : ''}">${esc(cut(r.branch, 44))}</span>
    <span class="st" title="베이스: ${esc(BASE_SRC[r.base_src] || r.base_src)}${r.base_ref ? '' : ' · 로컬에 브랜치 없음'}">vs ${esc(r.base_ref || r.base)}${pr}</span>
    ${diff}${r.behind ? `<span class="st" title="베이스에 있고 이 브랜치에 없는 커밋">뒤처짐 ${r.behind}</span>` : ''}
    ${r.dirty ? `<span class="rv-flag warn" title="커밋하지 않은 변경 (git status)">미커밋 ${r.dirty}</span>` : ''}
    ${r.detached ? `<span class="rv-flag warn" title="체크아웃이 지금 이 브랜치를 떠나 ${esc(r.detached)} 에 있습니다 (베이스 실측 등). 비교는 브랜치 끝 기준">브랜치 밖 ${esc(r.detached)}</span>` : ''}
    ${moved ? `<span class="rv-flag bad" title="리뷰 때 ${esc(rs)} → 지금 ${esc(r.head.slice(0, 9))}">리뷰 후 변경</span>` : ''}
  </div>`;
}
// A worktree that was removed: its own diff is gone, so the row reads its PR's size (a merged PR's is final).
const PR_ST = { MERGED: '머지됨', CLOSED: '닫힘', OPEN: '열림' };
function wtGone(r) {
  const pr = `<a href="${esc(r.pr.url)}" target="_blank" rel="noopener">#${r.pr.number ?? '?'}</a>`;
  const size = r.files != null ? `<span><b>${r.files}</b> 파일 <span class="rv-ins">+${r.ins}</span> <span class="rv-del">−${r.dels}</span></span>` : '<span class="st">PR 수치를 못 읽음</span>';
  return `<div class="rv-repo gone">
    <span class="rv-rn" title="워크트리가 삭제되어 PR 기준으로 보여줍니다">${esc(r.repo)}</span>
    <span class="st">${esc(cut(r.branch || '', 44))}</span>
    <span class="st" title="${r.merged_at ? '머지 ' + esc(clockAt(r.merged_at)) : ''}">PR ${pr}${r.base ? ' → ' + esc(r.base) : ''} · ${esc(PR_ST[r.pr.state] || r.pr.state || '?')}</span>
    ${size}${r.left ? '<span class="rv-flag warn" title="워크트리 폴더가 아직 있습니다 — 서브모듈을 비운 뒤 정리(에이전트·워크트리 삭제)가 실패했거나 진행 중입니다. 드라이버 로그의 CLEANUP 줄을 봅니다">정리 실패 · 워크트리 남음</span>' : '<span class="rv-flag">워크트리 삭제됨</span>'}
  </div>`;
}
// A ticket's action buttons, by its stage — the 워크트리 tab's rows and the home 「QA 파이프라인」 both use them; clicks go
// through wtClick.
function wtActs(t, set) {
  // On a driver ticket the coordinator has finished reviewing (ready/ written), a review is also the push·PR approval.
  // Before that (stage under committed) the coordinator is still changing the worktree, so a review cannot be recorded yet.
  const ship = set.driver && t.qa?.stage === 'committed';
  const early = set.driver && t.qa && t.qa.stage_no < set.stages.indexOf('committed') + 1 && t.review !== 'done';
  const markLbl = ship ? '리뷰 완료 · 반출 승인' : t.review === 'done' ? '리뷰 취소' : t.review === 'changed' || t.review === 'reopened' ? '다시 리뷰 완료' : '리뷰 완료';
  // A driver ticket past the approval (approved · delivered · cleaned): the review was the approval — nothing left to mark.
  const past = set.driver && ['approved', 'delivered', 'cleaned'].includes(t.qa?.stage);
  return t.repos.length ? `<span class="rv-acts">
        ${set.driver && t.qa?.stage === 'delivered' && !t.qa.merge_at ? `<button class="act big accent" data-qa-tk="merge" data-key="${esc(t.key)}" data-epic="${esc(set.epic)}" data-srv="${esc(set.server)}" title="코디네이터에게 올린 PR 을 의존 저장소부터 머지하라고 지시합니다 (merge 파일을 남김)${set.backend === 'brzo' ? '. Brzo 코디네이터에게는 앱 웹 접속으로 바로 입력합니다' : ''}">PR 머지</button>` : ''}
        ${set.driver && t.qa?.stage === 'delivered' && t.qa.merge_at ? `<button class="act big" disabled title="${esc(clockAt(t.qa.merge_at))} 에 지시. PR 이 모두 머지되면 드라이버 회차가 정리합니다">머지 지시됨</button>` : ''}
        ${set.backend !== 'brzo' && t.qa && ['delivered', 'committed', 'approved'].includes(t.qa.stage) ? `<button class="act big" data-qa-tk="cleanup_check" data-key="${esc(t.key)}" data-epic="${esc(set.epic)}" data-srv="${esc(set.server)}" title="서브모듈 deinit 뒤 워크트리를 지웁니다. 미커밋·미푸시가 있으면 멈춥니다">워크트리 정리</button>` : ''}
        ${qaMore(t, set)}
        ${!set.driver && jiraStage(t) === 'prog' ? `<button class="act big" data-wt-ship="${esc(t.key)}" data-srv="${esc(set.server)}"${shipOpen(t) ? ' disabled title="반출 워커가 이미 돌고 있습니다"' : ' title="Orca 워커가 저장소마다 PR → 머지 → Jira 개발 완료 → 스텝 노트 기록 → 워크트리 정리까지 합니다"'}>PR 후 머지</button>` : ''}
        ${set.local ? `<button class="act big" data-wt-web="${esc(t.key)}" data-srv="${esc(set.server)}" aria-expanded="${wtWeb.has(t.key)}" title="이 티켓 아래에 웹 VS Code(읽기 전용)를 펼칩니다. 데스크톱 창은 펼친 곳에서 엽니다">${wtWeb.has(t.key) ? 'VS Code 접기' : 'VS Code 로 보기'}</button>` : ''}
${past ? '' : `        <button class="act big accent" data-wt-mark="${esc(t.key)}" data-srv="${esc(set.server)}" data-done="${t.review === 'done' && !ship ? 0 : 1}"${ship ? ' data-ship="1"' : ''}${!t.step && !(ship && set.backend === 'brzo') ? ' disabled title="볼트에 스텝 노트가 없어 기록할 곳이 없습니다"' : early ? ' disabled title="코디네이터가 검토를 끝내고 커밋(ready/)하기 전이라 아직 리뷰할 수 없습니다"' : ship ? ` title="리뷰를 기록하고 코디네이터에게 push·PR 을 승인한다고 알립니다 (approved 파일을 남김)${set.backend === 'brzo' ? '. Brzo 코디네이터에게는 앱 웹 접속으로 바로 입력합니다' : ''}"` : ''}>${markLbl}</button>`}</span>` : t.qa ? `<span class="rv-acts">${qaMore(t, set)}</span>` : '';
}
function wtTicket(t, set, ro) {
  const [cls, lbl] = WT_REVIEW[t.review];
  const live = state.sessions.filter(s => OPEN(status(s)) && t.repos.some(r => s.place?.path === r.path));
  const notes = (t.notes || []).map(p => `<a href="${obsLink(p)}" title="${esc(p.split('/').pop())}">${esc(cut(p.split('/').pop().replace(/\.md$/, '').replace(/^.*\b[A-Z]+-\d+\s*/, ''), 30) || '노트')}</a>`).join(' · ');
  return `<div class="rv-tk ${t.review}" data-wt-tk="${esc(t.key)}">
    <div class="rv-head">
      <span class="tkc ${cls}"><i>${TK_IC[cls]}</i>${lbl}${t.review_at && t.review !== 'pending' ? ' · ' + esc(t.review_at) : ''}${t.review === 'reopened' ? `<span title="리뷰 뒤 드라이버가 재오픈으로 ${t.qa?.round}회차를 기동했습니다"> (${t.review_round ? esc(t.review_round) + '회차' : '이전 회차'} 리뷰)</span>` : ''}</span>
      <a href="${esc(wtData.jira)}/browse/${esc(t.key)}" target="_blank" rel="noopener"><b>${esc(t.key)}</b></a>
      <span class="rv-js j-${jiraStage(t)}" title="Jira 상태">${esc(t.status || '?')}</span>
      <span class="rv-sum" title="${esc(t.summary || '')}">${esc(t.summary || '')}</span>${t.assignee ? `<span class="st">${esc(t.assignee)}</span>` : ''}
    </div>
    <div class="rv-meta">
      ${t.step ? `<a href="${obsLink(t.step)}" title="${esc(t.step.split('/').pop())}">스텝 ${esc(t.step_status || '')}</a>` : '<span class="st">스텝 노트 없음</span>'}${notes ? ' · ' + notes : ''}
      ${wtTest(t.test)}${wtShip(t)}${qaAgents(t.qa)}
      ${live.length ? `<span class="tkc run" title="${esc(live.map(nameOf).join('\n'))}"><i>●</i>에이전트 ${live.length}</span>` : ''}
      ${ro ? '' : wtActs(t, set)}
    </div>
    ${qaTrack(t.qa)}
    ${t.repos.map(r => wtRepo(t, r)).join('')}${(t.gone || []).map(wtGone).join('')}
  </div>`;
}
// Why a server's QA sets are missing or stale, so an empty page is never mistaken for "no QA".
function wtStatusHtml() {
  const st = wtData.status || [], many = st.length > 1, who = x => many ? esc(x.name) + ': ' : '';
  return st.map(x => x.off ? `<div class="st">${who(x)}이 서버는 QA 묶음을 모으지 않습니다 (${esc(x.off)})</div>`
    : x.error ? `<div class="rv-err">${who(x)}QA 묶음 수집 실패 — ${esc(x.error)}${x.loading ? '' : ' · 직전 결과를 표시합니다'}</div>`
    : x.warning ? `<div class="rv-err">${who(x)}${esc(x.warning)}</div>`
    : x.configured === false ? `<div class="st">${who(x)}서버 prefs.json 의 qa_sets 가 비어 있어 QA 묶음을 모으지 않습니다.</div>`
    : x.loading ? `<div class="st">${who(x)}서버 시작 뒤 첫 수집 중입니다.</div>` : '').join('');
}
async function renderWorktrees() {
  if (wtData.at !== state.reviews_at) { try { const r = await api.reviews(); wtData = { at: state.reviews_at, sets: r?.sets || [], jira: r?.jira || '', updated: r?.updated || null, status: r?.status || [] }; } catch { wtData.at = undefined; } }
  const save = () => { try { localStorage.setItem('adash.wt', JSON.stringify(wtf)); } catch {} };
  if (!wtMounted) {
    $('#view').innerHTML = `<div class="controls">
        <div class="seg" id="wt-f"></div>
        <input type="search" id="wt-q" class="field" placeholder="키·제목·브랜치 검색" value="${esc(wtf.q)}">
      </div><div id="wt-body"></div>`;
    $('#wt-f').onclick = e => { const b = e.target.closest('button'); if (b) { wtf.f = b.dataset.k; save(); renderWorktrees(); } };
    $('#wt-q').oninput = e => { wtf.q = e.target.value; save(); renderWorktrees(); };
    $('#wt-body').onclick = wtClick;
    wtMounted = true;
    wtBodyHtml = '';
  }
  if (!(wtf.f in WT_FILTERS)) wtf.f = 'all';
  // Counts over the running sets' tickets.
  const tks = wtData.sets.filter(s => !s.retired).flatMap(s => s.tickets);
  $('#wt-f').innerHTML = Object.entries(WT_FILTERS).map(([k, [l, fn]]) => `<button data-k="${k}" class="${k === wtf.f ? 'on' : ''}">${l} ${tks.filter(fn).length}</button>`).join('');
  const num = k => +k.split('-').pop();
  const setHtml = (s, ro) => {
    if (s.loading) return `<div class="sec-h"><h2>${esc(s.epic)}</h2><span>티켓·워크트리를 모으는 중… (서버 시작 뒤 첫 수집은 몇 분 걸릴 수 있습니다)</span></div>`;
    const n = k => s.tickets.filter(t => t.review === k).length, nj = k => s.tickets.filter(t => jiraStage(t) === k).length;
    const ts = s.tickets.filter(wtHit).sort((a, b) => WT_ORDER.indexOf(a.review) - WT_ORDER.indexOf(b.review) || num(b.key) - num(a.key));
    return `<div class="sec-h"><h2>${esc(s.epic)} ${esc(s.summary || '')}</h2><span>티켓 ${s.tickets.length} · 재오픈 ${n('reopened')} · 리뷰 대기 ${n('pending')} · 리뷰 완료 ${n('done')} · 워크트리 없음 ${n('none')}</span></div>
      <div class="rv-jsum">Jira ${Object.entries(WT_JIRA).filter(([k]) => nj(k)).map(([k, l]) => `<span class="rv-js j-${k}">${l} ${nj(k)}</span>`).join('')}</div>
      ${s.error ? `<div class="rv-err">${esc(s.error)}</div>` : ''}
      ${qaPreviewHtml(s)}${qaSheetHtml(s)}${qaStatsHtml(s)}${ro ? '' : qaAutoHtml(s) + qaLegacyHtml(s)}
      ${s.stray.length ? `<div class="st" style="margin-bottom:8px">에픽 하위에 없는 워크트리 키: ${s.stray.map(esc).join(', ')}</div>` : ''}
      <div class="rv-list" data-held-list="${esc(s.epic + '|' + s.server + (ro ? '|ro' : ''))}">${ts.map(t => wtTicket(t, s, ro)).join('') || '<div class="empty">조건에 맞는 티켓이 없습니다.</div>'}</div>`;
  };
  const live = wtData.sets.filter(s => !s.retired), ended = wtData.sets.filter(s => s.retired)
    .sort((a, b) => (b.retired_at || '').localeCompare(a.retired_at || ''));
  const body = live.map(s => setHtml(s, false)).join('')
    + (ended.length && !live.length ? '<div class="empty">진행 중인 QA 가 없습니다. 끝난 QA 는 아래 「종료된 QA」에 있습니다.</div>' : '')
    + (ended.length ? `<div class="sec-h wt-arch-h"><h2>종료된 QA</h2><span>${ended.length}개 · 자동화 꺼짐 · 읽기 전용</span></div>
      ${ended.map(s => { const k = s.epic + '|' + s.server, fin = s.tickets.filter(t => jiraStage(t) === 'qa').length;
        const prs = new Set(s.tickets.flatMap(t => t.qa?.prs || [])).size;
        return `<details class="qa-arch${wtJustRetired === k ? ' just' : ''}" data-arch="${esc(k)}"${wtArch.has(k) ? ' open' : ''}><summary>
          <span class="tkc done"><i>✓</i>QA 종료${s.retired_at ? ' · ' + esc(clockAt(s.retired_at)) : ''}</span><b>${esc(s.epic)}</b><span class="rv-sum">${esc(s.summary || '')}</span>
          <span class="st">티켓 ${s.tickets.length} · QA 완료 ${fin}${prs ? ` · PR ${prs}` : ''}</span></summary>
          <div class="qa-arch-body">${qaReportHtml(s)}
            <details class="qa-arch-list"><summary>티켓 목록 (${s.tickets.length})</summary>${setHtml(s, true)}</details></div></details>`; }).join('')}` : '');
  // Unchanged markup is left alone: a web VS Code open under a ticket survives a redraw only where moveBefore exists.
  const html = wtStatusHtml() + (body || `<div class="empty">${wtData.at ? 'QA 묶음이 없습니다.' : '불러오는 중…'}</div>`);
  if (html === wtBodyHtml && $('#wt-body').childElementCount) return;
  wtBodyHtml = html;
  const held = WEB_HOLD ? [...wtWeb.values()].filter(el => $('#wt-body').contains(el)) : [];
  if (held.length) morphHeld($('#wt-body'), html, held);
  else { wtWebStash(); $('#wt-body').innerHTML = html; }
  wtWebPlace($('#wt-body'));
  qaAnaRender($('#wt-body'));
  $('#wt-body').querySelectorAll('.qa-arch').forEach(d => d.ontoggle = () => { d.open ? wtArch.add(d.dataset.arch) : wtArch.delete(d.dataset.arch);
    try { localStorage.setItem('adash.wtarch', JSON.stringify([...wtArch])); } catch {} });
  const just = wtJustRetired && $('#wt-body').querySelector(`.qa-arch[data-arch="${CSS.escape(wtJustRetired)}"]`);
  if (just) { wtJustRetired = null; just.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  $('#wt-body').querySelectorAll('.qa-legend').forEach(d => d.ontoggle = () => { try { localStorage.setItem(d.classList.contains('qa-stats') ? 'adash.qastats' : 'adash.qalegend', d.open ? '1' : '0'); } catch {} });
  const tip = $('#tip');
  $('#wt-body').querySelectorAll('.qa-stats').forEach(d => { const days = qaStatsDays[d.dataset.set] || [];
    d.querySelectorAll('[data-qs]').forEach(c => { c.onmousemove = e => tip.show(days[+c.dataset.qs], e); c.onmouseleave = () => tip.hide(); }); });
  if (wtData.updated) $('#wt-body').insertAdjacentHTML('beforeend', `<div class="st" style="margin-top:10px">갱신 ${hhmm(wtData.updated)} · 워크트리·git 30초, Jira 5분, PR 10분마다. 베이스는 로컬에 받아 둔 origin 브랜치 기준입니다 (fetch 하지 않음).</div>`);
}
async function qaClick(b) {
  const { qaAuto, qaTk, qaSet, epic, srv, id, key } = b.dataset, txt = b.textContent;
  if (qaSet) return qaSetClick(b);
  if (qaTk === 'merge' && !await uiConfirm(`${key} 의 PR 머지를 코디네이터에게 지시합니다.\n의존 저장소부터 머지하고, 머지할 수 없으면 막힘으로 남깁니다. 진행할까요?`)) return;
  if (qaTk === 'restart' && !await uiConfirm(`${key} 코디네이터를 기록된 브리프로 새 터미널에 다시 띄웁니다. 진행할까요?`)) return;
  b.disabled = true; b.textContent = '처리 중…';
  let r = qaAuto ? await api.qaAutomation(srv, epic, id, qaAuto) : await api.qaTicket(srv, epic, key, qaTk);
  if (qaTk === 'cleanup_check' && r.status === 200) {
    const out = r.body.output || '';
    if (r.body.code === 3) uiAlert(`정리를 멈춥니다:\n\n${out}`);
    else if (await uiConfirm(`${key} 워크트리를 정리합니다:\n\n${out}\n\n진행할까요?`)) { b.textContent = '정리 중…'; r = await api.qaTicket(srv, epic, key, 'cleanup'); }
  }
  if (r.status !== 200) uiAlert(r.body.error || r.body.output || `실패 (${r.status})`);
  else if (qaTk && qaTk !== 'cleanup_check') toast(cut(r.body.output || '처리했습니다', 200));
  b.disabled = false; b.textContent = txt;
}
async function qaSetClick(b) {
  const { qaSet, epic, srv, keys } = b.dataset, txt = b.textContent, call = (a, extra) => api.qaTicket(srv, epic, undefined, a, extra);
  const done = r => { if (r.status !== 200 || r.body.ok === false) uiAlert(r.body.error || r.body.output || `실패 (${r.status})`); else toast(cut(r.body.output || '처리했습니다', 200)); };
  const busy = l => { b.disabled = true; b.textContent = l; }, idle = () => { b.disabled = false; b.textContent = txt; };
  if (qaSet === 'report') {
    if (!await uiConfirm(`${epic} 종료 보고서를 워커(헤드리스 claude)가 새로 씁니다 (티켓 노트·PR 을 다시 읽어 몇십 분 걸릴 수 있습니다). 진행할까요?`)) return;
    busy('기동 중…'); done(await call('report')); return idle();
  }
  if (qaSet === 'deliver') { busy('전달 중…'); done(await call('deliver')); return idle(); }
  if (qaSet === 'close_finished') {
    const ks = keys.split(',');
    if (!await uiConfirm(`끝난 티켓 ${ks.length}개의 코디네이터·워커 터미널을 닫습니다:\n\n${ks.join(', ')}\n\n진행할까요?`)) return;
    busy('닫는 중…'); done(await call('close_finished', { keys: ks })); return idle();
  }
  if (qaSet === 'retire_check') {
    busy('확인 중…'); const r = await call('retire_check');
    if (r.status !== 200) { done(r); return idle(); }
    const out = r.body.output || '';
    if (r.body.code === 3) { uiAlert(`QA 종료를 멈춥니다:\n\n${out}`); return idle(); }
    if (await uiConfirm(`${epic} QA 를 종료합니다:\n\n${out}\n\n끝나면 이 묶음은 아래 「종료된 QA」로 접혀 옮겨집니다. 진행할까요?`)) {
      busy('종료 중…'); const rr = await call('retire');
      if (rr.status === 200 && rr.body.ok !== false) { wtJustRetired = epic + '|' + srv; wtArch.add(wtJustRetired); toast(`${epic} QA 를 종료했습니다 · 「종료된 QA」로 옮깁니다`); }
      else done(rr);
    }
    return idle();
  }
  if (qaSet === 'adopt_check') {
    busy('확인 중…'); const r = await call('adopt_check');
    let info; try { info = JSON.parse(r.body.output || ''); } catch { info = null; }
    if (r.status !== 200 || !info) { done(r); return idle(); }
    const set = {}, hint = { JIRA_SITE: wtData.jira, ...info.hints };
    for (const k of info.missing || []) {
      const v = await uiPrompt(`${epic} 상태 디렉터리 config.env 에 없는 값: ${k}${hint[k] ? `\n(추정값: ${hint[k]})` : ''}`, hint[k] || '');
      if (v == null) return idle();
      if (v.trim()) set[k] = v.trim();
    }
    const auto = (info.automations || []).filter(a => !a.adopted);
    if (!auto.length) { uiAlert('이관할 자동화가 없습니다'); return idle(); }
    if (!await uiConfirm(`자동화 ${auto.map(a => `「${a.name}」`).join(', ')} 의 precheck·prompt 를 qa-driver 로 바꿉니다.\n${Object.keys(set).length ? `config.env 에 추가: ${Object.entries(set).map(([k, v]) => `${k}=${v}`).join(', ')}\n` : ''}이미 처리 중인 티켓은 그대로 두고, 이후 회차부터 티켓마다 워크트리·코디네이터를 띄웁니다. 진행할까요?`)) return idle();
    busy('이관 중…');
    for (const [i, a] of auto.entries()) done(await call('adopt', { set: i ? {} : set, automation: a.id }));
    return idle();
  }
}
// 웹 VS Code: 「VS Code 로 보기」 opens the ticket's worktrees, read-only, in the server's web VS Code (serve-web, relayed
// by the server) in a panel at the bottom of the ticket row — a tab per repo, the desktop window one button away. The
// panels live outside the rendered markup (wtWeb) and go back under their row after each redraw: moveBefore keeps the
// iframe loaded where the browser has it, plain append reloads it. Without moveBefore (Safari, the macOS app's WebKit)
// a list with a panel open is patched around it instead (morphHeld): the panel's row never leaves the page, the rows
// around it are rebuilt and moved, and a row that drops out of the list stays (.rv-held) until its panel closes.
const wtWeb = new Map();  // ticket key → panel
const WEB_HOLD = !('moveBefore' in Element.prototype);
let wtWebPark;
const wtWebMove = (parent, el) => parent.moveBefore && el.isConnected ? parent.moveBefore(el, null) : parent.append(el);
function wtWebStash() {
  if (!wtWeb.size) return;
  if (!wtWebPark) { wtWebPark = document.body.appendChild(document.createElement('div')); wtWebPark.hidden = true; }
  for (const el of wtWeb.values()) if (el.isConnected && el.parentNode !== wtWebPark) wtWebMove(wtWebPark, el);
}
function wtWebPlace(root) {
  for (const [key, el] of wtWeb) {
    const row = root.querySelector(`[data-wt-tk="${CSS.escape(key)}"]`);
    if (row && el.parentNode !== row) wtWebMove(row, el);
  }
}
// The page follows the dashboard's light / dark: the server sets it as the page's default colour theme (?theme=), so a
// theme change reopens the shown pages with the new one (VS Code restores their open editors) and retargets the rest.
// In the macOS app the loopback server's VS Code opens on the page's own origin (the app passes /vscode/ through,
// window.adashVscodePort): WebKit keeps a cross-origin iframe under 30 frames a second until it is clicked.
const wtWebUrl = u => {
  let x = new URL(u, location.href);
  if (window.adashVscodePort && ['127.0.0.1', 'localhost'].includes(x.hostname) && +x.port === window.adashVscodePort
      && x.origin !== location.origin) x = new URL(x.pathname + x.search, location.origin);
  x.searchParams.set('theme', document.documentElement.dataset.theme || 'light');
  return x.href;
};
document.addEventListener('ds:theme', () => {
  for (const el of [...wtWeb.values(), ...trWeb.values()]) el.querySelectorAll('.rv-web-f').forEach(f => {
    if (f.dataset.src) f.dataset.src = wtWebUrl(f.dataset.src);
    else if (new URL(f.src).searchParams.get('theme') !== document.documentElement.dataset.theme) f.src = wtWebUrl(f.src);
  });
});
const wtWebLabel = (key, on) => document.querySelectorAll(`button[data-wt-web="${CSS.escape(key)}"]`)
  .forEach(x => { x.textContent = on ? 'VS Code 접기' : 'VS Code 로 보기'; x.setAttribute('aria-expanded', on); });
const wtWebClose = key => {
  if (!wtWeb.has(key)) return;
  wtWeb.get(key).remove(); wtWeb.delete(key); wtWebLabel(key, false);
  if (WEB_HOLD && route().v === 'worktrees') { wtBodyHtml = ''; renderWorktrees(); }  // drop its row if it was held (.rv-held)
};
async function wtWebToggle(b) {
  const key = b.dataset.wtWeb, srv = b.dataset.srv, label = on => wtWebLabel(key, on);
  if (wtWeb.has(key)) return wtWebClose(key);
  b.disabled = true; b.textContent = '띄우는 중…';
  const { status: st, body } = await api.reviewWeb(srv, key);
  b.disabled = false;
  if (st !== 200) { label(false); return uiAlert(body.error || `실패 (${st})`); }
  const rs = body.repos, el = document.createElement('div');
  el.className = 'rv-web';
  el.innerHTML = `<div class="rv-web-h">
      ${rs.length > 1 ? `<div class="seg">${rs.map((r, i) => `<button type="button" data-wt-web-tab="${i}" class="${i ? '' : 'on'}" title="${esc(r.path)}">${esc(r.repo)}</button>`).join('')}</div>` : `<b title="${esc(rs[0].path)}">${esc(rs[0].repo)}</b>`}
      <span class="st">웹 VS Code · 읽기 전용</span>
      <span class="rv-acts"><button class="act big" data-wt-open="${esc(key)}" data-srv="${esc(srv)}" title="저장소마다 데스크톱 ${editorName()} 창을 엽니다 (에디터는 설정의 「에디터」)">데스크톱 ${editorName()} 로 열기</button></span>
    </div>
    ${rs.map((r, i) => `<iframe class="rv-web-f" ${i ? 'data-src' : 'src'}="${esc(wtWebUrl(r.url))}" title="${esc(r.repo)} — 웹 VS Code"${i ? ' hidden' : ''}></iframe>`).join('')}`;
  wtWeb.set(key, el);
  document.querySelector(`#view [data-wt-tk="${CSS.escape(key)}"]`)?.append(el);
  label(true);
}
// A repo tab: its iframe loads on first show, so a ticket with several repos starts one VS Code window, not all of them.
function wtWebTab(b) {
  const el = b.closest('.rv-web'), i = +b.dataset.wtWebTab;
  el.querySelectorAll('[data-wt-web-tab]').forEach(x => x.classList.toggle('on', x === b));
  el.querySelectorAll('.rv-web-f').forEach((f, j) => {
    f.hidden = j !== i;
    if (j === i && f.dataset.src) { f.src = f.dataset.src; delete f.dataset.src; }
  });
}
async function wtClick(e) {
  const q = e.target.closest('button[data-qa-auto], button[data-qa-tk], button[data-qa-set]');
  if (q && !q.disabled) return qaClick(q);
  const w = e.target.closest('button[data-wt-web], button[data-wt-web-tab]');
  if (w && !w.disabled) return w.dataset.wtWeb ? wtWebToggle(w) : wtWebTab(w);
  const b = e.target.closest('button[data-wt-open], button[data-wt-mark], button[data-wt-ship]');
  if (!b || b.disabled) return;
  if (b.dataset.ship && !await uiConfirm(`${b.dataset.wtMark} 리뷰를 기록하고 반출(push·PR)을 승인합니다.\n코디네이터가 리베이스·검증 뒤 PR 을 엽니다 (머지는 하지 않음). 진행할까요?`)) return;
  if (b.dataset.wtShip && !await uiConfirm(`${b.dataset.wtShip} 을(를) PR 로 올리고 머지합니다.\nOrca 워커가 머지 뒤 Jira 「개발 완료」 전이, 스텝 노트 기록, 워크트리·브랜치 정리까지 합니다. 진행할까요?`)) return;
  const txt = b.textContent;
  b.disabled = true; b.textContent = b.dataset.wtOpen ? '여는 중…' : b.dataset.wtShip ? '시작 중…' : '기록 중…';
  const { status: st, body } = b.dataset.wtOpen ? await api.reviewOpen(b.dataset.srv, b.dataset.wtOpen, editor)
    : b.dataset.wtShip ? await api.reviewShip(b.dataset.srv, b.dataset.wtShip) : await api.reviewMark(b.dataset.srv, b.dataset.wtMark, b.dataset.done === '1');
  if (st !== 200 && st !== 202) uiAlert(body.error || `실패 (${st})`);
  else {
    if (b.dataset.ship) wtWebClose(b.dataset.wtMark);  // reviewed and approved for 반출: its web VS Code has done its job
    if (body.approved) toast(body.output || '승인을 전달했습니다');
  }
  b.disabled = false; b.textContent = txt;  // a mark re-renders the list once the server's next pass lands
}

// ---------- 워크트리 (#trees): every git worktree on each server's Mac ----------
// The repos Orca knows and all of their worktrees as git lists them, Orca-made or not (/api/worktrees). Each row opens
// its worktree in the desktop VS Code, or unfolds the web one (read-only) under it, the 워크트리 리뷰 tab's panel. The
// list is read again after TR_EVERY on a live update, or at once with 「새로 고침」; the body is rebuilt only when its
// markup changes, and open web panels go back under their rows (trWeb, moved like wtWeb's). A row's note (the server's
// worktree-notes.json) is edited in place; while its editor is open the body is not rebuilt (trEdit).
const TR_EVERY = 30000;
let trData = null, trAt = 0, trBusy = false, trMounted = false, trBodyHtml = '', trEdit = null;  // trEdit: server|path of the note being edited
let trf = (() => { try { return { q: '', dirty: false, ...JSON.parse(localStorage.getItem('adash.tr') || '{}') }; } catch { return { q: '', dirty: false }; } })();
const trWeb = new Map();  // server|path → panel
const trKey = (srv, path) => srv + '|' + path;
async function trLoad(fresh) {
  if (trBusy) return;
  trBusy = true;
  try { trData = await api.worktrees(fresh); trAt = Date.now(); } finally { trBusy = false; }
}
// A submodule as a two-part chip: its folder name on the left, then its branch (branch icon, accent) or, when detached,
// the commit it sits on (muted, monospace).
const TR_BR_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm0 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm9-6a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM3.5 5v6M12.5 8c0 2.5-3 2.5-6 3.5-1.5.5-3 1-3 1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
const trSub = m => `<span class="tr-sub${m.branch ? '' : ' det'}" title="${esc(`서브모듈 ${m.path}\n${m.branch ? '브랜치 ' + m.branch : '분리 HEAD (브랜치 아님)'} · ${m.head || ''}`)}"><span class="tr-sub-n">${esc(m.path.split('/').pop())}</span><span class="tr-sub-b">${m.branch ? TR_BR_ICON + esc(cut(m.branch, 50)) : '분리 ' + esc(m.head || '?')}</span></span>`;
// A Brzo agent's worktree: the agent's name as a badge, and the agents above it (driver › coordinator), each a link to
// its own row when that worktree is listed too. A child sits under its parent's row, indented (trTree).
const trBrzo = (w, sv) => {
  const b = w.brzo;
  if (!b) return '';
  const hop = a => a.path && trPaths.has(trKey(sv.server, a.path))
    ? `<a href="#" data-tr-go="${esc(trKey(sv.server, a.path))}" title="${esc(a.path)}">${esc(a.name || a.id)}</a>`
    : `<span title="${esc(a.path || '')}">${esc(a.name || a.id)}</span>`;
  return `<span class="st tr-line" title="Brzo 에이전트 계보 (위 에이전트가 띄운 순서)">${b.ancestors.length ? b.ancestors.map(hop).join(' › ') + ' › ' : ''}<b>${esc(b.name || b.id)}</b>${b.base_source === 'parent' && b.base_ref ? ` · 부모 브랜치 ${esc(cut(b.base_ref, 50))} 에서 분기` : ''}${b.children ? ` · 자식 ${b.children}` : ''}</span>`;
};
let trPaths = new Set();  // server|path of the rows on show, for trBrzo's links
// Rows in lineage order: each Brzo worktree right after its nearest listed ancestor, one level deeper.
function trTree(ws, sv) {
  const key = w => trKey(sv.server, w.path), byKey = new Map(ws.map(w => [key(w), w]));
  const up = w => [...(w.brzo?.ancestors || [])].reverse().map(a => a.path && byKey.get(trKey(sv.server, a.path))).find(Boolean);
  const kids = new Map(), roots = [];
  for (const w of ws) { const p = up(w); if (p) (kids.get(p) || kids.set(p, []).get(p)).push(w); else roots.push(w); }
  const out = [], walk = (w, d) => { out.push([w, d]); for (const c of kids.get(w) || []) walk(c, d + 1); };
  roots.forEach(w => walk(w, 0));
  return out;
}
function trRow(w, sv, depth = 0) {
  const k = trKey(sv.server, w.path), live = state.sessions.filter(s => OPEN(status(s)) && s.place?.path === w.path).length;
  const flags = [w.main && '<span class="badge">메인</span>', w.orca && '<span class="badge">Orca</span>',
    w.brzo && `<span class="badge brzo" title="Brzo 에이전트 ${esc(w.brzo.name || w.brzo.id)}의 워크트리${w.brzo.state ? ' · ' + esc(w.brzo.state) : ''}">Brzo</span>`,
    w.detached && '<span class="rv-flag warn" title="브랜치가 아닌 커밋에 있음">분리 HEAD</span>',
    w.locked && '<span class="rv-flag warn">잠김</span>', w.prunable && '<span class="rv-flag bad" title="git worktree prune 대상">정리 대상</span>',
    w.missing && '<span class="rv-flag bad">디스크에 없음</span>',
    w.dirty ? `<span class="rv-flag warn" title="커밋하지 않은 변경 (git status)">미커밋 ${w.dirty}</span>` : '',
    live ? `<span class="badge srv" title="이 워크트리에서 도는 에이전트 세션">에이전트 ${live}</span>` : ''].filter(Boolean).join('');
  const off = !sv.local ? ' disabled title="이 맥에서 연 화면(127.0.0.1)에서만 열 수 있습니다"' : w.missing || w.bare ? ' disabled title="디스크에 없습니다"' : '';
  return `<div class="rv-tk tr-row${w.missing || w.prunable ? ' none' : ''}${depth ? ' tr-child' : ''}" data-tr="${esc(k)}"${depth ? ` style="--tr-depth:${Math.min(depth, 6)}"` : ''}>
    <div class="rv-head"><b title="${esc(w.comment || '')}">${esc(w.name)}</b>
      <span class="st">${w.branch ? esc(cut(w.branch, 60)) : esc(w.head || '')}</span>${flags}
      <span class="rv-acts">
        <button class="act big" data-tr-note="${esc(w.path)}" data-srv="${esc(sv.server)}" title="이 워크트리에 메모를 남깁니다 (메트릭 서버에 저장)">${w.note ? '메모 수정' : '메모'}</button>
        <button class="act big" data-tr-web="${esc(w.path)}" data-srv="${esc(sv.server)}" aria-expanded="${trWeb.has(k)}"${off || ' title="이 행 아래에 웹 VS Code(읽기 전용)를 펼칩니다"'}>${trWeb.has(k) ? '웹 접기' : '웹으로 보기'}</button>
        ${w.main || w.bare ? '' : `<button class="act big danger" data-tr-rm="${esc(w.path)}" data-srv="${esc(sv.server)}"${!sv.local ? ' disabled title="이 맥에서 연 화면(127.0.0.1)에서만 지울 수 있습니다"' : ` title="${w.missing || w.prunable ? 'git 의 워크트리 기록을 정리합니다 (git worktree prune)' : w.orca ? 'Orca 로 워크트리를 지웁니다. 머지된 것이 확인되는 브랜치는 Orca 가 함께 지웁니다' : '워크트리 폴더를 지웁니다 (git worktree remove). 브랜치는 남습니다'}"`}>삭제</button>`}
        <button class="act big accent" data-tr-open="${esc(w.path)}" data-srv="${esc(sv.server)}"${off || ' title="데스크톱 ${editorName()} 창으로 엽니다. 이미 열린 창이면 앞으로 가져옵니다 (에디터는 설정의 「에디터」)"'}>${editorName()} 로 열기</button></span></div>
    <div class="rv-meta">${trBrzo(w, sv)}<span class="st tr-path">${esc(w.path)}</span>
      ${w.committed ? `<span class="st" title="${esc(w.subject || '')}">${ago(new Date(w.committed * 1000).toISOString())} · ${esc(cut(w.subject || '', 60))}</span>` : ''}
      ${w.comment ? `<span class="st" title="Orca 코멘트">Orca: ${esc(cut(w.comment, 80))}</span>` : ''}</div>
    ${w.submodules?.length ? `<div class="tr-subs"><span class="st">서브모듈 ${w.submodules.length}</span>${w.submodules.map(trSub).join('')}</div>` : ''}
    ${trEdit === k ? `<div class="tr-edit"><textarea class="field" rows="3" maxlength="4000" placeholder="메모 (비우고 저장하면 지웁니다) · ⌘/Ctrl+Enter 저장, Esc 취소">${esc(w.note?.text || '')}</textarea>
      <span class="rv-acts"><button class="act big" data-tr-note-cancel>취소</button><button class="act big accent" data-tr-note-save="${esc(w.path)}" data-srv="${esc(sv.server)}">저장</button></span></div>`
      : w.note ? `<div class="tr-note" title="${esc(new Date(w.note.at * 1000).toLocaleString('ko-KR'))}">${esc(w.note.text)}<span class="st"> · ${ago(new Date(w.note.at * 1000).toISOString())}</span></div>` : ''}
  </div>`;
}
async function renderTrees() {
  const save = () => { try { localStorage.setItem('adash.tr', JSON.stringify(trf)); } catch {} };
  if (!trMounted) {
    $('#view').innerHTML = `<div class="sec-h"><h2>워크트리</h2><span>Orca 에 등록된 저장소마다 git 이 아는 모든 워크트리입니다 (Orca 가 만들지 않은 것도). VS Code 는 이 맥에서 연 화면에서만 열립니다.</span></div>
      <div class="controls">
        <input type="search" id="tr-q" class="field" placeholder="이름·브랜치(서브모듈 포함)·경로·Brzo 에이전트 검색" value="${esc(trf.q)}">
        <label class="st"><input type="checkbox" id="tr-dirty"${trf.dirty ? ' checked' : ''}> 미커밋 있는 것만</label>
        <button class="act big" id="tr-reload">새로 고침</button><span class="st" id="tr-sum"></span>
      </div><div id="tr-body"><div class="empty">불러오는 중…</div></div>`;
    $('#tr-q').oninput = e => { trf.q = e.target.value; save(); renderTrees(); };
    $('#tr-dirty').onchange = e => { trf.dirty = e.target.checked; save(); renderTrees(); };
    $('#tr-reload').onclick = async e => { e.target.disabled = true; await trLoad(true).catch(() => {}); e.target.disabled = false; renderTrees(); };
    $('#tr-body').onclick = trClick;
    trMounted = true;
    trBodyHtml = '';
  }
  if (!trData || Date.now() - trAt > TR_EVERY) {
    if (!trData) await trLoad(false).catch(() => {});
    else trLoad(false).then(() => route().v === 'trees' && renderTrees(), () => {});  // the old list stays up meanwhile
  }
  if (!trData) return;
  const q = trf.q.trim().toLowerCase(), multi = trData.servers.length > 1;
  const hit = w => (!trf.dirty || w.dirty) && (!q || [w.name, w.branch, w.path, w.comment, w.note?.text, w.brzo?.name, ...(w.brzo?.ancestors || []).map(a => a.name), ...(w.submodules || []).flatMap(m => [m.path, m.branch])].some(x => (x || '').toLowerCase().includes(q)));
  let shown = 0, all = 0;
  trPaths = new Set(trData.servers.flatMap(sv => sv.repos.flatMap(rp => rp.worktrees.filter(hit).map(w => trKey(sv.server, w.path)))));
  const body = trData.servers.map(sv => {
    const repos = sv.repos.map(rp => { const ws = rp.worktrees.filter(hit); all += rp.worktrees.length; shown += ws.length;
      return ws.length || rp.error ? `<div class="sec-h"><h2>${esc(rp.name)}</h2><span title="${esc(rp.path)}">${ws.length}${ws.length !== rp.worktrees.length ? ' / ' + rp.worktrees.length : ''}개 · ${esc(rp.path)}</span></div>
        ${rp.error ? `<div class="rv-err">${esc(rp.error)}</div>` : ''}<div class="rv-list" data-held-list="${esc(sv.server + '|' + rp.path)}">${trTree(ws, sv).map(([w, d]) => trRow(w, sv, d)).join('')}</div>` : ''; }).join('');
    return (multi ? `<div class="sec-h"><h2>${esc(sv.name)}</h2><span class="badge srv">서버</span></div>` : '')
      + (sv.error ? `<div class="rv-err">${esc(sv.name)}: ${esc(sv.error)}</div>` : '') + repos;
  }).join('') || '';
  $('#tr-sum').textContent = `${shown}${shown !== all ? ' / ' + all : ''}개 · ${ago(new Date(trAt).toISOString())} 읽음`;
  const html = body + (shown ? '' : '<div class="empty">조건에 맞는 워크트리가 없습니다.</div>');
  if (html === trBodyHtml || (trEdit && $('#tr-body .tr-edit textarea'))) return;  // an open note editor keeps its text
  trBodyHtml = html;
  const held = WEB_HOLD ? [...trWeb.values()].filter(el => $('#tr-body').contains(el)) : [];  // see morphHeld
  if (held.length) morphHeld($('#tr-body'), html, held);
  else {
    for (const el of trWeb.values()) if (el.isConnected) wtWebMove(wtWebPark || (wtWebPark = Object.assign(document.body.appendChild(document.createElement('div')), { hidden: true })), el);
    $('#tr-body').innerHTML = html;
  }
  for (const [k, el] of trWeb) {
    const row = $('#tr-body').querySelector(`[data-tr="${CSS.escape(k)}"]`);
    if (row && el.parentNode !== row) wtWebMove(row, el);
  }
}
function trNoteEdit(k) {
  trEdit = k; trBodyHtml = ''; renderTrees();
  const ta = $('#tr-body .tr-edit textarea');
  if (!ta) return;
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  ta.onkeydown = e => {
    if (e.key === 'Escape') { trEdit = null; trBodyHtml = ''; renderTrees(); }
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) ta.closest('.tr-edit').querySelector('[data-tr-note-save]').click();
  };
}
async function trNoteSave(b) {
  const srv = b.dataset.srv, path = b.dataset.trNoteSave, ta = b.closest('.tr-edit').querySelector('textarea');
  b.disabled = true;
  const { status: st, body } = await api.worktreeNote(srv, path, ta.value);
  b.disabled = false;
  if (st !== 200) return uiAlert(body.error || `실패 (${st})`);
  for (const w of trData.servers.find(x => x.server === srv)?.repos.flatMap(rp => rp.worktrees) || []) if (w.path === path) w.note = body.note;
  trEdit = null; trBodyHtml = ''; renderTrees();
}
// 삭제: confirmed once; the server removes a worktree that loses nothing (a clean one with submodules too) in one go,
// and one that would lose something (uncommitted changes, a lock, a submodule's worktrees or unpushed commits) comes
// back 409 with the reasons, is asked about again and then forced.
async function trRemove(b) {
  const srv = b.dataset.srv, path = b.dataset.trRm;
  const w = trData.servers.find(x => x.server === srv)?.repos.flatMap(rp => rp.worktrees).find(x => x.path === path);
  if (!w) return;
  const live = state.sessions.filter(s => OPEN(status(s)) && s.place?.path === path).length;
  const gone = w.missing || w.prunable;
  const msg = gone ? `${w.name}\n${path}\n\n디스크에 없는 워크트리입니다. git 의 기록만 정리합니다 (git worktree prune).`
    : [`${w.name} 워크트리를 지웁니다.`, path, '',
       w.branch ? (w.orca ? `브랜치 ${w.branch}: 머지된 것이 확인되면 Orca 가 함께 지우고, 아니면 남깁니다.` : `브랜치 ${w.branch} 는 남습니다.`) : '분리 HEAD 입니다. 브랜치에 없는 커밋은 잃을 수 있습니다.',
       w.dirty ? `⚠ 커밋하지 않은 변경 ${w.dirty}개가 있습니다.` : '',
       live ? `⚠ 이 워크트리에서 에이전트 세션 ${live}개가 돌고 있습니다.` : '',
       w.note ? '이 워크트리의 메모도 지웁니다.' : ''].filter((x, i) => x || i === 2).join('\n');
  if (!await uiConfirm(msg, { ok: '삭제', danger: true })) return;
  const txt = b.textContent;
  b.disabled = true; b.textContent = '지우는 중…';
  let r = await api.worktreeRemove(srv, path, false);
  if (r.status === 409 && !gone && await uiConfirm(`${r.body.error || '지우면 잃는 것이 있습니다'}\n\n강제로 지울까요? 위의 것은 되살릴 수 없습니다.`, { ok: '강제 삭제', danger: true }))
    r = await api.worktreeRemove(srv, path, true);
  else if (r.status === 409 && !gone) { b.disabled = false; b.textContent = txt; return; }
  b.disabled = false; b.textContent = txt;
  if (r.status !== 200) return uiAlert(r.body.error || `실패 (${r.status})`);
  const k = trKey(srv, path);
  if (trWeb.has(k)) { trWeb.get(k).remove(); trWeb.delete(k); }
  if (trEdit === k) trEdit = null;
  toast(`${w.name} 워크트리를 지웠습니다`);
  await trLoad(true).catch(() => {});
  trBodyHtml = ''; renderTrees();
}
async function trClick(e) {
  const go = e.target.closest('a[data-tr-go]');
  if (go) {
    e.preventDefault();
    const row = $('#tr-body').querySelector(`[data-tr="${CSS.escape(go.dataset.trGo)}"]`);
    if (!row) return;
    row.scrollIntoView({ block: 'center' });
    row.classList.add('wt-flash');
    return setTimeout(() => row.classList.remove('wt-flash'), 1800);
  }
  const n = e.target.closest('button[data-tr-note], button[data-tr-note-save], button[data-tr-note-cancel]');
  if (n && !n.disabled) {
    if (n.dataset.trNote) return trNoteEdit(trKey(n.dataset.srv, n.dataset.trNote));
    if (n.dataset.trNoteSave) return trNoteSave(n);
    trEdit = null; trBodyHtml = ''; return renderTrees();
  }
  const rm = e.target.closest('button[data-tr-rm]');
  if (rm && !rm.disabled) return trRemove(rm);
  const b = e.target.closest('button[data-tr-open], button[data-tr-web]');
  if (!b || b.disabled) return;
  const srv = b.dataset.srv;
  if (b.dataset.trOpen) {
    const txt = b.textContent;
    b.disabled = true; b.textContent = '여는 중…';
    const { status: st, body } = await api.worktreeOpen(srv, b.dataset.trOpen, editor);
    b.disabled = false; b.textContent = txt;
    return st === 200 ? toast(`${editorName()} 로 열었습니다`) : uiAlert(body.error || `실패 (${st})`);
  }
  const path = b.dataset.trWeb, k = trKey(srv, path);
  const label = on => { b.textContent = on ? '웹 접기' : '웹으로 보기'; b.setAttribute('aria-expanded', on); };
  if (trWeb.has(k)) { trWeb.get(k).remove(); trWeb.delete(k); trBodyHtml = ''; label(false); return WEB_HOLD && renderTrees(); }
  b.disabled = true; b.textContent = '띄우는 중…';
  const { status: st, body } = await api.worktreeWeb(srv, path);
  b.disabled = false;
  if (st !== 200) { label(false); return uiAlert(body.error || `실패 (${st})`); }
  const el = document.createElement('div');
  el.className = 'rv-web';
  el.innerHTML = `<div class="rv-web-h"><b>${esc(path.split('/').pop())}</b><span class="st">웹 VS Code · 읽기 전용</span></div>
    <iframe class="rv-web-f" src="${esc(wtWebUrl(body.url))}" title="${esc(path)} — 웹 VS Code"></iframe>`;
  trWeb.set(k, el);
  b.closest('.tr-row').append(el);
  trBodyHtml = '';  // the button's label is part of the markup now (and the list held from here on, WEB_HOLD)
  label(true);
}

// ---------- 관계 지도 · 진행 타임라인: the agents tab's flow views ----------
// Both draw the same model: per coordinator family a band of nodes (coordinator → its workers → its reviews and verdicts)
// built from the tree (families) and the worker plan (workerPlan), QA driver sets on the left when the coordinator works a
// QA ticket. Whether each node follows its contract is the server's flow check (state.flow): deviations per session,
// task, checkbox or ticket, and the contracts they were judged against (QA stages from the driver's state contract,
// checkbox roles). The page never judges; it places the server's verdicts on nodes and rows.
const NODE_ST = { ...ST_LABEL, ...FLOW_ST };
const SEV_RANK = { bad: 2, warn: 1 };
const flowContract = () => state.flow?.contracts || {};
const cbFlow = () => flowContract().checkbox || { roles: FLOW_ROLE, work: FLOW_ROLE.slice(0, 1), review: FLOW_ROLE.slice(1, 3), verdict: FLOW_ROLE.slice(3) };
const qaStages = () => flowContract().qa?.stages || Object.keys(QA_ST).map(key => ({ key, label: QA_ST[key] }));
const qaName = k => QA_ST[k] || qaStages().find(s => s.key === k)?.label || k;
// Reviews and verdicts of the checkbox contract (and any other role named as a review) go in the last column.
const isReview = role => [...(cbFlow().review || []), ...(cbFlow().verdict || [])].includes(role) || /리뷰|review/i.test(role || '');
const sevOf = xs => xs.reduce((m, x) => Math.max(m, SEV_RANK[x.severity] || 0), 0);
const ATTN_ST = ['stalled', 'wait', 'fail'];
let mapSel = null, mapMore = 40;
const MAP_BANDS = 12, MAP_COL = 8;
try { mapSel = localStorage.getItem('adash.mapsel') || null; } catch {}

// QA driver sets (from /api/reviews, as the 워크트리 tab reads them), loaded once per server pass.
let rvLoad = null, rvFailed = null;
function needReviews() {
  if (wtData.at === state.reviews_at || rvLoad || rvFailed === state.reviews_at) return;
  const want = state.reviews_at;
  rvLoad = api.reviews().then(r => { wtData = { at: want, sets: r?.sets || [], jira: r?.jira || '', updated: r?.updated || null, status: r?.status || [] }; })
    .catch(() => { rvFailed = want; })
    .finally(() => { rvLoad = null; if (route().v === 'home' || route().v === 'agents' && (charMode || ['map', 'tl'].includes(agView))) render(); });
}
// The QA ticket (and its set) a session works on: a terminal handle the driver recorded for the ticket (coordinator,
// workers), else the ticket key in the session's title or worktree name — a closed terminal leaves only those.
function qaHandles() {
  const m = new Map(), keys = new Map();
  for (const s of wtData.sets || []) if (s.driver && !s.retired) for (const t of s.tickets) {
    if (t.qa) keys.set(t.key, { set: s, t });
    for (const h of t.qa?.handles || []) if (!m.has(h)) m.set(h, { set: s, t });
  }
  m.keys_ = keys;
  return m;
}
const qaOf = (s, qh) => {
  for (const h of [s.orca_focus, s.own_handle]) if (h && qh.has(h)) return qh.get(h);
  for (const k of `${s.title || ''} ${s.place?.worktree || ''}`.match(/[A-Z][A-Z0-9]+-\d+/g) || []) if (qh.keys_.has(k)) return qh.keys_.get(k);
  return null;
};
const famQa = (f, qh) => f.coord ? qaOf(f.coord, qh) : qh.get(f.handle) || null;

// A task's node state: the task's own outcome first (a failed task is 실패, never 완료), then its worker session.
function taskNodeSt(x) {
  const t = IX.tasks[x.id];
  if (t?.status === 'completed') return 'done';
  if (t?.status === 'failed') return 'fail';
  if (t?.status === 'cancelled') return 'skip';
  if (x.sess) return status(x.sess);
  return x.st === 'blocked' ? 'blocked' : 'planned';
}
const ENDED_ST = st => ['done', 'idle', 'skip', 'fail'].includes(st);
// One band per coordinator family (sub-families get their own band, joined to their parent's coordinator).
function famBands(f, qh, depth = 0, parent = null) {
  const c = f.coord;
  const coord = { id: c ? 's:' + c.path : 'h:' + f.handle, kind: 'coord', sess: c, name: c ? nameOf(c) : ownerName(f.handle), st: c ? status(c) : f.st, qa: famQa(f, qh), sub: depth > 0, parent };
  const band = { key: f.key, coord, work: [], review: [], depth, fam: f };
  const wp = workerPlan(f.handle, f.extra), seen = new Set();
  for (const x of wp?.items || []) {
    if (x.sess && isSubCoord(x.sess) && f.subs.some(y => y.coord === x.sess)) { seen.add(x.sess.path); continue; }
    const t = IX.tasks[x.id], role = t ? roleOf(t) : '';
    if (filtering() && !(x.sess && liveSess(x.sess))) continue;
    if (x.sess) seen.add(x.sess.path);
    (isReview(role) ? band.review : band.work).push({ id: 't:' + x.id, kind: 'task', taskId: x.id, sess: x.sess, name: x.name, role, st: taskNodeSt(x), item: x });
  }
  for (const w of f.workers) if (!seen.has(w.path) && liveSess(w)) band.work.push({ id: 's:' + w.path, kind: 'sess', sess: w, name: nameOf(w), st: status(w) });
  return [band, ...f.subs.filter(liveFam).flatMap(x => famBands(x, qh, depth + 1, coord.id))];
}
const bandNodes = b => [b.coord, ...b.work, ...b.review];
// The server's deviations onto nodes: by task first, then by session (a session serving several tasks gives its own
// deviations to the node of its current task), then a ticket's to the node standing for that ticket's coordinator.
function placeDevs(nodes) {
  const by = new Map(nodes.map(n => [n.id, n]));
  nodes.forEach(n => { n.devs = []; n.involved = 0; });
  const byTask = new Map(), bySess = new Map();
  for (const n of nodes) {
    if (n.taskId) byTask.set(n.taskId, n);
    if (n.sess && (!bySess.has(n.sess.path) || n.taskId === n.sess.task_id || n.kind !== 'task')) bySess.set(n.sess.path, n);
  }
  const byTicket = new Map(nodes.filter(n => n.qa && (n.kind === 'coord' || n.kind === 'ticket')).map(n => [n.qa.t.key, n]));
  for (const x of state.flow?.items || []) {
    const n = (x.task_id && byTask.get(x.task_id)) || (x.session && bySess.get(x.session)) || (x.ticket && byTicket.get(x.ticket));
    if (n) n.devs.push(x);
    for (const id of x.task_ids || []) { const m = byTask.get(id); if (m && m !== n) m.involved = Math.max(m.involved, SEV_RANK[x.severity] || 0); }
  }
  return by;
}
const nodeSev = n => Math.max(sevOf(n.devs || []), n.involved || 0);

// Groups of the map: a QA driver with the bands of its tickets, else one coordinator family; solo sessions only when
// they deviate or need attention. Ordered by worst deviation, then attention, then live, then newest.
function mapModel() {
  const { fams, solos } = families(), qh = qaHandles();
  const groups = [], byEpic = new Map();
  for (const f of fams.filter(liveFam)) {
    const bands = famBands(f, qh), q = bands[0].coord.qa;
    if (q) {
      const k = q.set.epic + '|' + q.set.server;
      let g = byEpic.get(k);
      if (!g) {
        const autos = q.set.automations || [], on = autos.some(a => a.enabled);
        const qs = q.set.tickets.filter(t => t.qa), act = qs.filter(t => !['delivered', 'cleaned'].includes(t.qa.stage) && !t.qa.ignored).length;
        g = { key: 'qa:' + k, kind: 'qa', title: `QA 드라이버 · ${q.set.epic}`, bands: [], set: q.set,
          driver: { id: 'd:' + k, kind: 'driver', name: `⚙ QA 드라이버 · ${q.set.epic}`, st: on ? 'run' : 'idle', meta: `티켓 ${qs.length} · 진행 ${act} · 자동화 ${on ? '켜짐' : autos.length ? '꺼짐' : '없음'}` } };
        byEpic.set(k, g); groups.push(g);
      }
      g.bands.push(...bands);
    } else groups.push({ key: 'f:' + f.key, kind: 'fam', title: bands[0].coord.name, bands });
  }
  // Solo sessions of a QA ticket (its coordinator and workers run as plain terminals) join that ticket's band: the
  // first one started in the ticket's latest round is its coordinator, the rest its workers.
  const qaSolo = new Map(), rest = [];
  for (const s of solos.filter(liveSess)) { const q = qaOf(s, qh); if (q) (qaSolo.get(q.t.key) || qaSolo.set(q.t.key, { q, ss: [] }).get(q.t.key)).ss.push(s); else rest.push(s); }
  for (const { q, ss } of qaSolo.values()) {
    const k = q.set.epic + '|' + q.set.server, round = (q.t.qa.rounds || []).slice(-1)[0] || '';
    let g = byEpic.get(k);
    if (!g) { g = { key: 'qa:' + k, kind: 'qa', title: `QA 드라이버 · ${q.set.epic}`, bands: [], set: q.set, driver: { id: 'd:' + k, kind: 'driver', name: `⚙ QA 드라이버 · ${q.set.epic}`, st: (q.set.automations || []).some(a => a.enabled) ? 'run' : 'idle', meta: `티켓 ${q.set.tickets.filter(t => t.qa).length} · 자동화 ${(q.set.automations || []).some(a => a.enabled) ? '켜짐' : '꺼짐'}` } }; byEpic.set(k, g); groups.push(g); }
    const node = s => ({ id: 's:' + s.path, kind: 'sess', sess: s, name: nameOf(s), st: status(s) });
    const band = g.bands.find(b => !b.depth && b.coord.qa?.t.key === q.t.key);
    if (band) { band.work.push(...ss.map(node)); continue; }
    ss.sort(byStart);
    const head = ss.find(s => !round || (s.started || '') >= new Date(new Date(round).getTime() - 60e3).toISOString()) || ss[0];
    g.bands.push({ key: 'tk:' + q.t.key, depth: 0, review: [], work: ss.filter(s => s !== head).map(node), coord: { ...node(head), kind: 'coord', qa: q } });
  }
  // A QA ticket whose coordinator session is gone from the window but still deviates keeps a stand-in band.
  const shown = new Set(groups.flatMap(g => g.bands.flatMap(b => b.coord.qa ? [b.coord.qa.t.key] : [])));
  for (const x of state.flow?.items || []) {
    if (!x.ticket || shown.has(x.ticket) || (x.session && state.sessions.some(s => s.path === x.session))) continue;
    const hit = (wtData.sets || []).filter(s => !s.retired).flatMap(s => s.tickets.map(t => ({ set: s, t }))).find(y => y.t.key === x.ticket);
    if (!hit) continue;
    shown.add(x.ticket);
    const k = hit.set.epic + '|' + hit.set.server;
    let g = byEpic.get(k);
    if (!g) { g = { key: 'qa:' + k, kind: 'qa', title: `QA 드라이버 · ${hit.set.epic}`, bands: [], set: hit.set, driver: { id: 'd:' + k, kind: 'driver', name: `⚙ QA 드라이버 · ${hit.set.epic}`, st: 'idle', meta: '' } }; byEpic.set(k, g); groups.push(g); }
    g.bands.push({ key: 'tk:' + x.ticket, depth: 0, work: [], review: [], coord: { id: 'k:' + x.ticket, kind: 'ticket', name: `${x.ticket} 코디네이터`, st: hit.t.qa.stage === 'cleaned' ? 'done' : 'idle', qa: hit, note: '세션이 추적 범위 밖' } });
  }
  const odd = rest.filter(s => ATTN_ST.includes(status(s)) || s.decision || (state.flow?.items || []).some(x => x.session === s.path));
  if (odd.length) groups.push({ key: 'solo', kind: 'solo', title: '단독 세션 — 이탈·주의만', bands: odd.map(s => ({ key: 'solo:' + s.path, depth: 0, work: [], review: [], coord: { id: 's:' + s.path, kind: 'solo', sess: s, name: nameOf(s), st: status(s) } })), hidden: solos.length - odd.length });
  const nodes = groups.flatMap(g => [...(g.driver ? [g.driver] : []), ...g.bands.flatMap(bandNodes)]);
  const by = placeDevs(nodes);
  for (const g of groups) {
    const ns = [...(g.driver ? [g.driver] : []), ...g.bands.flatMap(bandNodes)];
    g.devs = ns.reduce((a, n) => a + n.devs.length, 0);
    g.sev = Math.max(0, ...ns.map(nodeSev));
    g.attn = ns.some(n => ATTN_ST.includes(n.st) || n.sess?.decision);
    g.live = ns.some(n => n.sess && OPEN(status(n.sess)));
    g.open = ns.some(n => !ENDED_ST(n.st));
    g.started = g.bands.map(b => b.coord.sess?.started || '').sort().pop() || '';
    for (const b of g.bands) {
      const bn = bandNodes(b);
      b.sev = Math.max(0, ...bn.map(nodeSev)); b.devs = bn.reduce((a, n) => a + n.devs.length, 0);
      b.attn = bn.some(n => ATTN_ST.includes(n.st) || n.sess?.decision); b.open = bn.some(n => !ENDED_ST(n.st));
    }
    g.bands = byRank(g.bands, b => b.depth ? 0 : -(b.sev * 4 + (b.attn ? 2 : 0) + (b.open ? 1 : 0)));  // sub-bands stay after their parent
    if (g.kind === 'qa') g.bands = (() => { const out = [], put = b => { out.push(b); g.bands.filter(y => y.coord.parent === b.coord.id).forEach(put); }; g.bands.filter(b => !b.depth).forEach(put); g.bands.filter(b => !out.includes(b)).forEach(b => out.push(b)); return out; })();
  }
  // Relations first: the solo group (no relations to draw) always goes last.
  groups.sort((a, b) => (a.kind === 'solo') - (b.kind === 'solo') || b.sev - a.sev || b.attn - a.attn || b.live - a.live || b.open - a.open || b.started.localeCompare(a.started));
  return { groups, by };
}

// What a node is measured by, with the unit named: QA contract stage, else the session's aplan plan, else the task.
function nodeProgress(n) {
  const q = n.qa?.t?.qa;
  if (q) {
    const ks = qaStages().map(s => s.key), cur = ks.indexOf(q.stage);
    return `<span class="mp-r"><span class="mp-steps" aria-hidden="true">${ks.map((k, i) => `<i class="${i < cur ? 'done' : i === cur ? (n.devs.some(x => x.rule === 'order') ? 'fail' : q.stage === 'cleaned' ? 'done' : 'run') : ''}"></i>`).join('')}</span>QA 단계 ${cur + 1}/${ks.length} ${esc(qaName(q.stage))}</span>`;
  }
  const s = n.sess, out = [];
  if (s?.plan) {
    const p = s.plan, ended = ENDED(status(s));
    out.push(`<span class="mp-r"><span class="mp-steps" aria-hidden="true">${missed(p, ended).steps.map(x => `<i class="${x === 'miss' ? 'fail' : x}"></i>`).join('')}</span>계획 ${p.done}/${p.total}${p.cur_text && !ended ? ' · ▶ ' + esc(cutW(p.cur_text, 18)) : ''}</span>`);
  }
  if (n.kind === 'task' && n.st !== 'done' && n.st !== 'skip' && n.st !== 'fail') {
    if (!n.sess) out.push(`<span class="mp-r">${n.item?.open ? `선행 대기: ${esc(cut(n.item.deps.join(', '), 30))}` : esc(NODE_ST[n.st])}</span>`);
  }
  return out.join('');
}
// 「✓ 흐름 정상」 only where a server judged: a node from a server without the flow check says nothing.
const judged = n => (state.flow?.from || []).includes(n.sess ? n.sess.server : n.qa?.set?.server);
const devBadge = n => n.devs.length ? `<span class="mp-dev ${sevOf(n.devs) === 2 ? 'bad' : 'warn'}">⚠ 이탈 ${n.devs.length} · ${esc(cutW(n.devs[0].reason, 22))}</span>`
  : (n.sess || n.kind === 'ticket') && judged(n) ? '<span class="mp-ok">✓ 흐름 정상</span>' : '';
function nodeHtml(n) {
  const st = n.st, role = n.kind === 'coord' && n.sub ? '하위 코디네이터' : n.kind === 'task' && n.sess?.viaScript ? '스크립트 경유' : '';
  // One state line: a task's own state (with how long it took once settled), a session's state and last record.
  const meta = n.kind === 'driver' ? n.meta : n.note || (n.kind === 'task' ? (n.sess ? `${NODE_ST[st]}${n.item?.spawned && n.item?.done ? ' · ' + dur(n.item.spawned, n.item.done) : ''}${n.sess.decision ? ' · 결정 대기' : ''}` : '')
    : n.sess ? `${NODE_ST[status(n.sess)] || ''}${n.sess.decision ? ' · 결정 대기' : ''} · ${ago(n.sess.last_ts)}` : NODE_ST[st] || '');
  return `<button type="button" class="mp-n st-${st}${nodeSev(n) === 2 ? ' dev-bad' : nodeSev(n) === 1 ? ' dev-warn' : ''}${mapSel === n.id ? ' sel' : ''}" data-n="${esc(n.id)}" aria-pressed="${mapSel === n.id}">
    <b class="mp-t" title="${esc(n.name)}">${esc(cutW(n.name, 30))}</b>${role ? `<span class="mp-r mp-role">${role}</span>` : ''}
    ${nodeProgress(n)}${meta ? `<span class="mp-r">${esc(meta)}</span>` : ''}${devBadge(n)}</button>`;
}

// Edges of one group: spawn (solid, parent → child), deps (arrow, predecessor → task), messages (dotted, sender → receiver),
// and red when the target deviates. A folded run of finished nodes stands in for each node it hides.
function groupEdges(g, vis, msgs) {
  const out = [], add = (a, b, k) => { const A = vis[a], B = vis[b]; if (A && B && A !== B && !out.some(e => e.a === A && e.b === B && e.k === k)) out.push({ a: A, b: B, k }); };
  const nodes = new Map([...(g.driver ? [g.driver] : []), ...g.bands.flatMap(bandNodes)].map(n => [n.id, n]));
  const bad = id => nodeSev(nodes.get(id) || {}) === 2;
  const byTask = new Map([...nodes.values()].filter(n => n.taskId).map(n => [n.taskId, n]));
  for (const b of g.bands) {
    if (g.driver && !b.depth) add(g.driver.id, b.coord.id, bad(b.coord.id) ? 'bad' : 'spawn');
    if (b.coord.parent) add(b.coord.parent, b.coord.id, bad(b.coord.id) ? 'bad' : 'spawn');
    for (const n of [...b.work, ...b.review]) {
      const deps = n.taskId ? (() => { try { return JSON.parse(IX.tasks[n.taskId]?.deps || '[]'); } catch { return []; } })().map(d => byTask.get(d)).filter(Boolean) : [];
      deps.forEach(d => add(d.id, n.id, bad(n.id) ? 'bad' : 'dep'));
      if (!deps.length || !b.review.includes(n)) add(b.coord.id, n.id, bad(n.id) ? 'bad' : 'spawn');
    }
  }
  const at = new Map();
  for (const n of nodes.values()) for (const h of n.sess ? [n.sess.own_handle, n.sess.orca_focus] : []) if (h && !at.has(h)) at.set(h, n.id);
  // Workers report to their run (run:<id>), which Orca resolves to the run's coordinator terminal: a script driver the
  // coordinator opened stands for that coordinator.
  for (const b of g.bands) for (const h of [b.fam?.handle, ...(b.fam?.extra || [])]) if (h && !at.has(h)) at.set(h, b.coord.id);
  for (const m of msgs) { const a = at.get(m.from_term), b = at.get(m.to_term); if (a && b) add(a, b, 'msg'); }
  return out;
}
// One shared load of the 상호작용 tab's messages for both views; every caller waits for the same request.
let talkLoad = null;
const talkOnce = () => talkLoad ||= loadTalk().finally(() => { talkLoad = null; });
// Messages of the last 6 hours (the 상호작용 tab's cache), heartbeats left out.
const MSG_WINDOW = 6 * 3600e3;
const recentMsgs = () => { const since = Date.now() - MSG_WINDOW; return (talk.data?.messages || []).filter(m => m.type !== 'heartbeat' && m.created_at && toDate(m.created_at).getTime() >= since); };

function mapHtml() {
  needReviews();
  if (!talk.data) talkOnce().then(() => { if (talk.data && route().v === 'agents' && agView === 'map') mapEdges(); });
  const model = mapLast = mapModel(), { groups, by } = model, msgs = recentMsgs();
  mapNodes = by;
  if (!groups.length) return '<div class="empty">표시할 코디네이터·에이전트가 없습니다.</div>';
  const fl = state.flow, nDev = (fl?.items || []).length;
  const head = `<div class="mp-head"><span><b>흐름 이탈 ${nDev}</b>${nDev ? ` (${Object.entries((fl.items || []).reduce((a, x) => (a[x.rule_name] = (a[x.rule_name] || 0) + 1, a), {})).map(([k, v]) => `${esc(k)} ${v}`).join(' · ')})` : ''}${fl?.ok ? ` · 정상으로 표시 ${fl.ok}` : ''}</span>
    ${fl?.errors?.length ? `<span class="mp-err">판정 오류: ${esc(fl.errors.join(' · '))}</span>` : ''}${fl?.missing?.length ? `<span class="mp-err">흐름 판정을 보내지 않는 메트릭 서버: ${esc(fl.missing.join(', '))} — 서버를 갱신해야 이탈이 보입니다</span>` : ''}</div>`;
  const legend = `<div class="legend mp-leg"><span><i class="mp-lk spawn"></i>실선 = 띄움(부모 → 자식)</span><span><i class="mp-lk dep"></i>화살표 = 선행(deps)</span><span><i class="mp-lk msg"></i>점선 = 메시지(최근 6시간)</span><span><i class="mp-lk bad"></i>빨강 = 이탈 경로</span><span class="st">왼쪽 띠 = 상태 색 · 진행 칸은 「QA 단계」(계약 ${qaStages().length}단계) 또는 「계획」(aplan 단계)</span></div>`;
  const gHtml = g => {
    const gk = 'mapg:' + g.key, hasSel = mapSel && [...(g.driver ? [g.driver] : []), ...g.bands.flatMap(bandNodes)].some(n => n.id === mapSel);
    const open = hasSel || (famMin[gk] ?? (g.kind !== 'solo' && (g.sev > 0 || g.attn || g.open)));
    const ns = g.bands.flatMap(bandNodes), c = k => ns.filter(n => n.st === k).length;
    const sum = [`에이전트 ${ns.filter(n => n.sess).length}`, c('run') && `실행 중 <b style="color:var(--run)">${c('run')}</b>`, c('wait') && `입력 대기 ${c('wait')}`, c('stalled') && `응답 없음 <b style="color:var(--bad)">${c('stalled')}</b>`,
      `완료 ${c('done')}`, c('fail') && `실패 <b style="color:var(--bad)">${c('fail')}</b>`, (c('planned') + c('blocked')) && `생성 예정 ${c('planned') + c('blocked')}`].filter(Boolean).join(' · ');
    const hdr = `<button type="button" class="mp-gh" data-mpg="${esc(gk)}" data-open="${open ? 1 : 0}" aria-expanded="${open}"><span class="tk-arrow">${open ? '▾' : '▸'}</span><b>${esc(g.title)}</b><span class="st">${sum}</span>${g.devs ? `<span class="mp-dev ${g.sev === 2 ? 'bad' : 'warn'}">⚠ 이탈 ${g.devs}</span>` : ns.some(judged) ? '<span class="mp-ok">✓ 이탈 없음</span>' : ''}${g.hidden ? `<span class="st">그 밖의 단독 세션 ${g.hidden}개는 관계가 없어 뺐습니다</span>` : ''}</button>`;
    if (!open) return `<section class="box mp-g">${hdr}</section>`;
    if (g.kind === 'solo') return `<section class="box mp-g">${hdr}<div class="mp-solo">${g.bands.map(b => nodeHtml(b.coord)).join('')}</div></section>`;
    const vis = {};
    // A column keeps what needs a look (deviations, open work, the picked node); finished nodes fold into 「✓ 완료 N」,
    // and past MAP_COL nodes the rest wait behind 「외 N」, worst first.
    const col = (b, list, which) => {
      const fk = `mapd:${b.key}:${which}`, xk = `mapx:${b.key}:${which}`, keep = n => n.devs.length || n.involved || !ENDED_ST(n.st) || n.id === mapSel;
      const done = list.filter(n => !keep(n)), fold = done.length > 2 && !famMin[fk];
      let shown = fold ? list.filter(keep) : list, extra = [];
      const fid = 'fold:' + fk, xid = 'more:' + xk;
      if (shown.length > MAP_COL && !famMin[xk]) {
        const rank = n => -(nodeSev(n) * 8 + (ATTN_ST.includes(n.st) ? 4 : 0) + (n.st === 'run' || n.st === 'bg' ? 2 : 0) + (n.id === mapSel ? 99 : 0));
        const top = new Set(byRank(shown, rank).slice(0, MAP_COL));
        extra = shown.filter(n => !top.has(n)); shown = shown.filter(n => top.has(n));
      }
      shown.forEach(n => (vis[n.id] = n.id));
      if (fold) done.forEach(n => (vis[n.id] = fid));
      extra.forEach(n => (vis[n.id] = xid));
      const xd = extra.reduce((a, n) => a + n.devs.length, 0);
      return shown.map(nodeHtml).join('')
        + (extra.length ? `<button type="button" class="mp-n mp-fold mp-more-n" data-n="${esc(xid)}" data-mpd="${esc(xk)}">외 ${extra.length}개${xd ? ` · 이탈 ${xd}` : ''}<span class="mp-r">눌러서 모두 보기</span></button>`
          : famMin[xk] ? `<button type="button" class="act" data-mpd="${esc(xk)}" data-unfold="1">${MAP_COL}개만 보기</button>` : '')
        + (fold ? `<button type="button" class="mp-n mp-fold st-done" data-n="${esc(fid)}" data-mpd="${esc(fk)}">✓ 완료 ${done.length}<span class="mp-r">눌러서 펼치기</span></button>`
          : done.length > 2 ? `<button type="button" class="act" data-mpd="${esc(fk)}" data-unfold="1">완료 ${done.length}개 접기</button>` : '');
    };
    // Long groups (a QA driver with dozens of tickets) show their first bands; the rest come on request.
    const bk0 = 'mapbm:' + g.key, nb = Math.max(MAP_BANDS, famMin[bk0] || 0), selAt = g.bands.findIndex(b => bandNodes(b).some(n => n.id === mapSel));
    const bands = g.bands.slice(0, Math.max(nb, selAt + 1));
    let rows = '';
    bands.forEach((b, i) => {
      const bk = 'mapb:' + b.key, bopen = famMin[bk] ?? (b.sev > 0 || b.attn || b.open || bandNodes(b).some(n => n.id === mapSel));
      vis[b.coord.id] = b.coord.id;
      const kids = b.work.length + b.review.length;
      if (!bopen) [...b.work, ...b.review].forEach(n => (vis[n.id] = b.coord.id));
      rows += `<div class="mp-c2" style="grid-row:${i + 2}">${b.depth ? `<span class="mp-sub">↳ 하위 ${b.depth}</span>` : ''}${nodeHtml(b.coord)}${kids ? `<button type="button" class="tgl mp-bt" data-mpb="${esc(bk)}" data-open="${bopen ? 1 : 0}" aria-expanded="${bopen}">${bopen ? '▾ 하위 접기' : `▸ 하위 ${kids} 펼치기`}</button>` : ''}</div>
        <div class="mp-c3" style="grid-row:${i + 2}">${bopen ? col(b, b.work, 'w') : ''}</div><div class="mp-c4" style="grid-row:${i + 2}">${bopen ? col(b, b.review, 'r') : ''}</div>`;
    });
    if (g.driver) vis[g.driver.id] = g.driver.id;
    const edges = groupEdges(g, vis, msgs);
    return `<section class="box mp-g">${hdr}<div class="mp-scroll"><div class="mp-grid" data-edges="${esc(JSON.stringify(edges))}" data-g="${esc(g.key)}" data-msgs="${msgs.length ? 1 : ''}">
      <span class="mp-ch" style="grid-column:1">드라이버 (스크립트)</span><span class="mp-ch" style="grid-column:2">코디네이터 (티켓)</span><span class="mp-ch" style="grid-column:3">워커 (구현)</span><span class="mp-ch" style="grid-column:4">리뷰·판정</span>
      <div class="mp-c1" style="grid-row:2 / span ${bands.length}">${g.driver ? nodeHtml(g.driver) : '<span class="st mp-none">—</span>'}</div>${rows}
      <svg class="mp-edges" aria-hidden="true"></svg></div></div>
      ${g.bands.length > bands.length ? `<button type="button" class="act big mp-bm" data-mpbm="${esc(bk0)}" data-n0="${bands.length}">${g.kind === 'qa' ? '티켓' : '묶음'} ${g.bands.length - bands.length}개 더 보기 (이탈·주의 먼저 정렬됨)</button>` : ''}</section>`;
  };
  const shown = groups.slice(0, mapMore);
  return `${head}${legend}<div class="mp-wrap"><div class="mp-main">${shown.map(gHtml).join('')}
    ${groups.length > shown.length ? `<button type="button" class="act big" id="mp-more">묶음 ${groups.length - shown.length}개 더 보기</button>` : ''}</div>
    <aside class="box mp-side" aria-live="polite">${mapPanel(by.get(mapSel))}</aside></div>`;
}
let mapNodes = new Map(), mapLast = null;

// The selected node beside the map: its contract against what happened, its deviations, and what to do about them.
function mapPanel(n) {
  if (!n) {
    const top = [...mapNodes.values()].filter(x => x.devs?.length).sort((a, b) => nodeSev(b) - nodeSev(a)).slice(0, 8);
    return `<h3>노드를 고르면 여기에 계약 대비 실제</h3>${top.length ? `<div class="st">이탈한 노드</div>${top.map(x => `<button type="button" class="mp-pick" data-n="${esc(x.id)}"><span class="mp-dev ${nodeSev(x) === 2 ? 'bad' : 'warn'}">⚠ ${x.devs.length}</span>${esc(cutW(x.name, 34))}<span class="st">${esc(x.devs[0].reason)}</span></button>`).join('')}` : '<div class="st">이탈한 노드가 없습니다.</div>'}`;
  }
  const s = n.sess, t = n.taskId && IX.tasks[n.taskId];
  let contract = '';
  const q = n.qa?.t?.qa;
  if (q) {
    const ks = qaStages(), cur = ks.findIndex(x => x.key === q.stage), gate = new Set(n.devs.filter(x => x.rule === 'order').map(x => x.id.split('|')[2]));
    contract = `<div class="mp-sec">계약: QA 단계 ${ks.length}칸 <span class="st">(${esc(flowContract().qa?.source ? '드라이버 상태 계약' : '대시보드 기본값')})</span></div><ol class="mp-ct">${ks.map((x, i) => {
      const missing = gate.has(x.key), cls = missing ? 'bad' : i < cur || (i === cur && q.stage === 'cleaned') ? 'done' : i === cur ? 'run' : '';
      return `<li class="${cls}"><span class="ic">${missing ? '✕' : cls === 'done' ? '✓' : cls === 'run' ? '▶' : '·'}</span>${esc(qaName(x.key))}${x.user ? ' <span class="st">(사용자 차례)</span>' : ''}<span class="st">${missing ? ' 신호 없음' : q.at?.[x.key] && i <= cur ? ' ' + clockAt(q.at[x.key]) : ''}</span></li>`; }).join('')}</ol>`;
  }
  const m = t && TASK_NAME.exec(taskName(t));
  if (m && m[2]) {
    const box = `${m[1]}#${m[2]}`, same = (state.orca.tasks[t.run_id] || []).filter(x => { const y = TASK_NAME.exec(taskName(x)); return y && `${y[1]}#${y[2]}` === box; });
    const cf = cbFlow(), lacking = new Set(n.devs.filter(x => x.rule === 'missing').flatMap(x => x.task_ids.slice(1)));
    const rounds = same.filter(x => (cf.work || []).includes(roleOf(x))).length;
    // The round this node belongs to: for a verdict, each role's latest task made before it (what it judged); else the latest.
    const upto = (cf.verdict || []).includes(roleOf(t)) && t.created_at ? t.created_at : '~';
    contract = `<div class="mp-sec">계약: ${esc(cf.roles.join(' → '))} <span class="st">· ${esc(box)}${rounds > 1 ? ` · ${rounds}라운드` : ''}${upto !== '~' ? ' · 이 판정의 회차' : ''}</span></div><ol class="mp-ct">${cf.roles.map(role => {
      const ts = same.filter(x => roleOf(x) === role && (x === t || (x.created_at || '~') <= upto)).sort((a, b) => (a.created_at || '~').localeCompare(b.created_at || '~'));
      const x = ts.find(y => lacking.has(y.id)) || ts[ts.length - 1];
      const w = x && estIndex().sess[x.id];
      const [cls, ic, txt] = !x ? ['', '·', '아직 없음'] : lacking.has(x.id) ? ['bad', '✕', '취소되지 않았는데 결과 없음'] : x.status === 'completed' ? ['done', '✓', w?.started ? dur(w.started, x.completed_at ? toDate(x.completed_at).toISOString() : w.last_ts) : '완료']
        : x.status === 'cancelled' ? ['', '–', '취소'] : x.status === 'failed' ? ['bad', '✕', '실패'] : ['run', '▶', w ? NODE_ST[status(w)] : NODE_ST[x.status === 'blocked' ? 'blocked' : 'planned']];
      return `<li class="${cls}"><span class="ic">${ic}</span>${w ? `<a href="#s=${encodeURIComponent(w.path)}">${esc(role)}</a>` : esc(role)}<span class="st"> · ${esc(txt)}</span></li>`; }).join('')}</ol>`;
  }
  const devs = n.devs.map(x => `<div class="mp-dv ${x.severity}"><b>⚠ ${esc(x.rule_name)}</b> · ${esc(x.reason)}<ul>${x.evidence.map(e => `<li>${esc(e)}</li>`).join('')}</ul>
    <button type="button" class="act" data-flow-ok="${esc(x.id)}" data-srv="${esc(x.server || '')}">정상으로 표시</button></div>`).join('');
  const links = [s && `<a class="act big" href="#s=${encodeURIComponent(s.path)}">세션 열기</a>`, s?.orca_focus && focusBtn(s.orca_focus, true),
    ...n.devs.filter(x => x.rule === 'missing').flatMap(x => x.task_ids.slice(1)).map(id => { const w = estIndex().sess[id]; return w && `<a class="act big" href="#s=${encodeURIComponent(w.path)}">${esc(roleOf(IX.tasks[id] || {}) || '리뷰')} 열기</a>`; }),
    n.qa && `<a class="act big" href="#worktrees">워크트리 탭에서 ${esc(n.qa.t.key)}</a>`].filter(Boolean).join('');
  return `<div class="fl-ph"><b>${esc(n.name)}</b>${s ? pill(status(s), s) : `<span class="st">${esc(NODE_ST[n.st] || '')}</span>`}<button type="button" class="act" data-n="">닫기</button></div>
    ${n.devs.length ? `<div class="mp-sec bad">흐름 이탈 ${n.devs.length}</div>${devs}` : n.sess && judged(n) ? '<div class="mp-sec ok">✓ 흐름 정상 — 판정 규칙에 걸린 것 없음</div>' : n.sess ? '<div class="mp-sec">이 세션의 서버는 흐름 판정을 보내지 않습니다</div>' : ''}
    ${contract}
    ${s?.plan ? `<div class="mp-sec">계획 (aplan) ${s.plan.done}/${s.plan.total}</div><div id="mp-plan" class="st">불러오는 중…</div>` : s ? '<div class="st mp-sec">이 세션은 aplan 계획을 남기지 않았습니다.</div>' : ''}
    ${links ? `<div class="mp-acts">${links}</div>` : ''}`;
}
// aplan steps for the panel and the timeline, fetched per path and kept while the session's plan summary is unchanged.
const planCache = new Map();
const planSig = s => `${s.last_ts}|${s.plan?.done}|${s.plan?.total}|${s.plan?.cur}|${s.plan?.count}`;
async function plansFor(list) {
  const need = list.filter(s => planCache.get(s.path)?.sig !== planSig(s));
  if (need.length) {
    const got = await api.plans(need.map(s => s.path));
    for (const s of need) planCache.set(s.path, { sig: planSig(s), plans: got[s.path] || [] });
  }
  return Object.fromEntries(list.map(s => [s.path, planCache.get(s.path)?.plans || []]));
}
async function mapPlan() {
  const n = mapNodes.get(mapSel), s = n?.sess;
  if (!s?.plan || !$('#mp-plan')) return;
  const ps = (await plansFor([s]))[s.path], p = ps[ps.length - 1], el = $('#mp-plan');
  if (el) { el.className = p ? '' : 'st'; el.innerHTML = p ? stepList(p, ENDED(status(s))) : '단계 시각을 가져오지 못했습니다 (서버에 /api/plans 가 없으면 갱신 필요)'; }
}

// Edges over the laid-out nodes of every open group, redrawn when the layout changes.
let mpRO = null;
function mapEdges() {
  const grids = [...$('#view').querySelectorAll('.mp-grid')];
  if (!grids.length) return;
  const msgs = recentMsgs();
  for (const grid of grids) {
    const svg = grid.querySelector('.mp-edges');
    let edges = JSON.parse(grid.dataset.edges || '[]');
    if (msgs.length && !grid.dataset.msgs) {  // messages arrive after the first draw: merge them in once
      const g = mapGroupOf(grid.dataset.g);
      if (g) { const vis = {}; grid.querySelectorAll('[data-n]').forEach(b => (vis[b.dataset.n] = b.dataset.n)); edges = edges.concat(groupEdges(g, vis, msgs).filter(e => e.k === 'msg' && !edges.some(f => f.a === e.a && f.b === e.b && f.k === 'msg'))); }
      grid.dataset.msgs = '1'; grid.dataset.edges = JSON.stringify(edges);
    }
    const o = grid.getBoundingClientRect(), at = k => grid.querySelector(`[data-n="${CSS.escape(k)}"]`);
    svg.setAttribute('width', grid.scrollWidth); svg.setAttribute('height', grid.scrollHeight);
    svg.innerHTML = `<defs>${['spawn', 'dep', 'msg', 'bad'].map(k => `<marker id="mp-a-${k}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path class="mp-m ${k}" d="M0,0 L8,4 L0,8 z"/></marker>`).join('')}</defs>`
      + edges.map(e => {
        const A = at(e.a), B = at(e.b); if (!A || !B) return '';
        const a = A.getBoundingClientRect(), b = B.getBoundingClientRect(), L = r => r.left - o.left, T = r => r.top - o.top;
        let d;
        if ((e.k === 'spawn' || e.k === 'bad') && b.left >= a.right - 4) {  // parent → children: one trunk down the gap, a branch into each
          const x1 = L(a) + a.width, y1 = T(a) + Math.min(a.height / 2, 18), xt = x1 + 18, x2 = L(b) - 2, y2 = T(b) + b.height / 2;
          return `<path class="mp-e spawn" d="M${x1},${y1} H${xt} V${y2}"/><path class="mp-e ${e.k}" d="M${xt},${y2} H${x2}" marker-end="url(#mp-a-${e.k})"/>`;
        }
        if (b.left >= a.right - 4) { const x1 = L(a) + a.width, y1 = T(a) + a.height / 2, x2 = L(b) - 2, y2 = T(b) + b.height / 2, c = Math.max(12, (x2 - x1) / 2); d = `M${x1},${y1} C${x1 + c},${y1} ${x2 - c},${y2} ${x2},${y2}`; }
        else if (a.left >= b.right - 4) { const x1 = L(a), y1 = T(a) + a.height / 2, x2 = L(b) + b.width + 2, y2 = T(b) + b.height / 2, c = Math.max(12, (x1 - x2) / 2); d = `M${x1},${y1} C${x1 - c},${y1} ${x2 + c},${y2} ${x2},${y2}`; }
        else { const x1 = L(a) + 14, y1 = b.top > a.top ? T(a) + a.height : T(a), x2 = L(b) + 14, y2 = b.top > a.top ? T(b) - 2 : T(b) + b.height + 2, c = (y2 - y1) / 2; d = `M${x1},${y1} C${x1 - 16},${y1 + c} ${x2 - 16},${y2 - c} ${x2},${y2}`; }
        return `<path class="mp-e ${e.k}" d="${d}" marker-end="url(#mp-a-${e.k})"/>`;
      }).join('');
  }
}
const mapGroupOf = key => mapLast?.groups.find(g => g.key === key);
function mapBind() {
  mpRO?.disconnect();
  const wrap = $('#view .mp-main');
  if (!wrap) return;
  mapEdges();
  mpRO = new ResizeObserver(() => mapEdges()); mpRO.observe(wrap);
  const rerender = () => { const sv = saveScroll(); renderAgents(); restoreScroll(sv); };
  const save = () => { try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {} };
  $('#view').querySelectorAll('[data-n]').forEach(b => b.onclick = () => {
    if (b.dataset.mpd) { famMin[b.dataset.mpd] = true; save(); return rerender(); }
    const k = b.dataset.n; mapSel = k && mapSel !== k ? k : null;
    try { mapSel ? localStorage.setItem('adash.mapsel', mapSel) : localStorage.removeItem('adash.mapsel'); } catch {}
    rerender();
    if (mapSel && PHONE.matches) $('#view .mp-side')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  $('#view').querySelectorAll('[data-mpd][data-unfold]').forEach(b => b.onclick = () => { famMin[b.dataset.mpd] = false; save(); rerender(); });
  $('#view').querySelectorAll('[data-mpg], [data-mpb]').forEach(b => b.onclick = () => { famMin[b.dataset.mpg || b.dataset.mpb] = b.dataset.open !== '1'; save(); rerender(); });
  const more = $('#mp-more'); if (more) more.onclick = () => { mapMore += 40; rerender(); };
  $('#view').querySelectorAll('[data-mpbm]').forEach(b => b.onclick = () => { famMin[b.dataset.mpbm] = +b.dataset.n0 + 24; save(); rerender(); });
  flowOkBind();
  mapPlan();
}
// 「정상으로 표시」: the server stores it and leaves the deviation out from then on; the toast can take it back.
function flowOkBind() {
  $('#view').querySelectorAll('[data-flow-ok]').forEach(b => b.onclick = async () => {
    const x = (state.flow?.items || []).find(y => y.id === b.dataset.flowOk && (y.server || '') === b.dataset.srv);
    if (!x) return;
    b.disabled = true; b.textContent = '저장 중…';
    const r = await api.flowOk(x.server, x.id, true, { rule: x.rule, reason: x.reason });
    if (r.status !== 200) { b.disabled = false; b.textContent = '정상으로 표시'; return uiAlert(r.body?.error || `저장 실패 (${r.status})`); }
    await refresh();
    toast(`「${cut(x.reason, 30)}」 정상으로 표시`, async () => { await api.flowOk(x.server, x.id, false); await refresh(); });
  });
}

// ---------- 진행 타임라인: one coordinator and the agents below it on one time axis ----------
let tlSel = null;
try { tlSel = localStorage.getItem('adash.tlcoord') || null; } catch {}
let tlToken = 0, tlWin = null;  // hours shown (0 = all); null = all for a small tree, the last 6 hours for a big one
try { const v = localStorage.getItem('adash.tlwin'); tlWin = v === null ? null : +v; } catch {}
const TL_WIN = [[2, '2시간'], [6, '6시간'], [24, '24시간'], [0, '전체']], TL_MAX = 80;
function tlChoices() {
  const { groups } = mapModel();
  return groups.flatMap(g => g.bands.filter(b => b.coord.sess && (b.work.length || b.review.length || b.coord.sess.role === 'coordinator')).map(b => ({ b, g })));
}
function tlHtml() {
  needReviews();
  const ch = tlChoices();
  if (!ch.length) return '<div class="empty">시간축에 놓을 코디네이터가 없습니다.</div>';
  const pick = ch.find(x => x.b.coord.id === tlSel) || ch[0];
  const opt = x => { const n = x.b.coord, d = bandNodes(x.b).reduce((a, y) => a + y.devs.length, 0);
    return `<option value="${esc(n.id)}"${x === pick ? ' selected' : ''}>${d ? `⚠${d} ` : ''}${esc(cutW(n.name, 50))} · ${esc(NODE_ST[n.st] || '')} · 하위 ${x.b.work.length + x.b.review.length}</option>`; };
  return `<div class="controls tl-ctl"><label>코디네이터 <select id="tl-pick" class="field">${ch.map(opt).join('')}</select></label>
      <span class="seg" id="tl-win" role="group" aria-label="기간">${TL_WIN.map(([h, l]) => `<button type="button" data-h="${h}">${h ? '최근 ' + l : l}</button>`).join('')}</span></div>
    <div class="legend tl-leg"><span><i class="tl-k bar"></i>막대 = aplan 계획 단계(시작~끝)</span><span><i class="tl-k act"></i>회색 막대 = 계획 없음(첫 기록~마지막 기록)</span><span><i class="tl-k hatch"></i>빗금 = 결과 없음 · 응답 없음</span><span><i class="tl-k msg"></i>보라 점선 = 메시지</span><span><i class="tl-k now"></i>파란 선 = 지금</span></div>
    <div id="tl-body" data-pick="${esc(pick.b.coord.id)}"><div class="empty">계획을 불러오는 중…</div></div>`;
}
const TL_ROW = 34, TL_LABEL = 190;
const STEP_WORD = { done: '완료', skip: '건너뜀', fail: '실패', run: '진행 중' };
async function tlFill() {
  const el = $('#tl-body'), id = el?.dataset.pick;
  if (!el) return;
  const pick = tlChoices().find(x => x.b.coord.id === id);
  if (!pick) return;
  const my = ++tlToken;
  const { b, g } = pick, rows = [];
  const push = (n, depth) => rows.push({ n, depth });
  push(b.coord, 0);
  const bands = g.bands.filter(x => x === b || (() => { for (let p = x.coord.parent; p;) { if (p === b.coord.id) return true; p = g.bands.find(y => y.coord.id === p)?.coord.parent; } return false; })());
  for (const x of bands) { if (x !== b) push(x.coord, x.depth - b.depth); [...x.work, ...x.review].sort((p, q) => (taskT0(p) || Infinity) - (taskT0(q) || Infinity)).forEach(n => push(n, x.depth - b.depth + 1)); }
  // The window and the row cap come before fetching plans: a tree of hundreds of workers draws its recent part.
  const win = tlWin ?? (rows.length > 40 ? 6 : 0), from = win ? Date.now() - win * 3600e3 : 0;
  $('#tl-win')?.querySelectorAll('button').forEach(x => { x.classList.toggle('on', +x.dataset.h === win); x.setAttribute('aria-pressed', +x.dataset.h === win); });
  const planned = rows.filter((r, i) => i && !r.n.sess).length;
  let shown = rows.filter((r, i) => !i || (r.n.sess && taskT0(r.n) && (!from || (taskT1(r.n) ?? Date.now()) >= from)));
  if (shown.length > TL_MAX) { const keep = new Set([shown[0], ...shown.slice(1).sort((p, q) => (taskT1(q.n) || 0) - (taskT1(p.n) || 0)).slice(0, TL_MAX - 1)]); shown = shown.filter(r => keep.has(r)); }
  const meta = { from, planned, out: rows.length - planned - shown.length, win, handles: bands.flatMap(x => [x.fam?.handle, ...(x.fam?.extra || [])].filter(Boolean).map(h => [h, x.coord.id])) };
  const sess = [...new Set(shown.map(r => r.n.sess).filter(Boolean))];
  const draw = plans => { if (my === tlToken && $('#tl-body') === el) { el.innerHTML = tlBody(shown, plans, meta); tlBind(); } };
  if (sess.every(s => planCache.get(s.path)?.sig === planSig(s))) draw(Object.fromEntries(sess.map(s => [s.path, planCache.get(s.path).plans])));
  else { if (!el.querySelector('.tl')) draw(Object.fromEntries(sess.map(s => [s.path, planCache.get(s.path)?.plans || []]))); draw(await plansFor(sess)); }
  if (!talk.data) { await talkOnce(); if (talk.data && my === tlToken) tlFill(); }
}
// When a row's work started: its task's start (a reused session takes the task later), else the session's.
const taskT0 = n => { const t = n.taskId && IX.tasks[n.taskId], s = n.sess; const a = s?.started && toDate(s.started).getTime(), c = t?.created_at && toDate(t.created_at).getTime(); return a ? Math.max(a, c || 0) : c || null; };
const taskT1 = n => { const t = n.taskId && IX.tasks[n.taskId], s = n.sess;
  if (t?.completed_at) return toDate(t.completed_at).getTime();
  if (s) return OPEN(status(s)) ? Date.now() : toDate(s.last_ts).getTime();
  return null; };
function tlBody(rows, plans, meta = {}) {
  const now = Date.now(), live = rows.some(r => r.n.sess && OPEN(status(r.n.sess)));
  const t0s = rows.map(r => taskT0(r.n)).filter(Boolean), t1s = rows.map(r => taskT1(r.n)).filter(Boolean);
  if (!t0s.length) return '<div class="empty">시작한 에이전트가 없습니다.</div>';
  const T0 = Math.max(Math.min(...t0s), meta.from || 0), T1 = Math.max(live ? now : Math.max(...t1s), T0 + 10 * 60e3);
  const W = Math.max(560, ($('#tl-body')?.clientWidth || 900) - TL_LABEL - 24), X = t => (t - T0) / (T1 - T0) * W;
  const span = (T1 - T0) / 60e3, steps = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440], step = steps.find(s => W / (span / s) >= 70) || 1440;
  const ticks = []; for (let m = 0; m <= span; m += step) ticks.push(`<span style="left:${X(T0 + m * 60e3)}px">${m < 60 ? m + '분' : Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : '')}</span>`);
  const missingOf = new Map();  // reviewer task -> the verdict that passed without it
  for (const x of state.flow?.items || []) if (x.rule === 'missing') for (const id of x.task_ids.slice(1)) missingOf.set(id, x);
  const rowOf = new Map();
  rows.forEach((r, i) => { for (const h of r.n.sess ? [r.n.sess.own_handle, r.n.sess.orca_focus] : []) if (h && !rowOf.has(h)) rowOf.set(h, i); });
  for (const [h, id] of meta.handles || []) { const i = rows.findIndex(r => r.n.id === id); if (i >= 0 && !rowOf.has(h)) rowOf.set(h, i); }  // a coordinator's script drivers
  const bar = (a, b, cls, label, tip) => { const l = X(Math.max(a, T0)), w = Math.max(3, X(Math.min(b, T1)) - l); return `<div class="tl-b ${cls}" style="left:${l}px;width:${w}px" title="${esc(tip)}">${w > 34 ? esc(label) : ''}</div>`; };
  const track = r => {
    const n = r.n, s = n.sess, a = taskT0(n), z = taskT1(n);
    if (!s || !a) return `<span class="st tl-none">${esc(NODE_ST[n.st] || '')}${n.item?.open ? ' · 선행 ' + esc(cut(n.item.deps.join(', '), 40)) : ''}</span>`;
    let h = '';
    const ended = ENDED(status(s)), stalled = status(s) === 'stalled', last = toDate(s.last_ts).getTime();
    const steps = (plans[s.path] || []).flatMap(p => p.steps.map((x, i) => ({ ...x, i, n: p.steps.length })))
      .filter(x => x.ts0 && x.st !== 'todo').map(x => ({ ...x, a: new Date(x.ts0).getTime(), b: x.ts1 ? new Date(x.ts1).getTime() : x.st === 'run' && !ended && !stalled ? Math.min(now, z || now) : last }))
      .filter(x => x.b > a - 60e3 && x.a < (z || now) + 60e3);  // a reused session: only the steps inside this task's own window
    if (steps.length) for (const x of steps) { const st = ended && x.st === 'run' ? 'miss' : x.st;
      h += bar(Math.max(x.a, a), Math.min(x.b, z || x.b), 'st-' + st, x.t, `계획 단계 ${x.i + 1}/${x.n} · ${x.t} · ${st === 'miss' ? '표시 안 됨(세션 종료)' : STEP_WORD[x.st] || ''} · ${hhmm(new Date(x.a).toISOString())}~${x.ts1 ? hhmm(x.ts1) : st === 'run' ? '지금' : hhmm(s.last_ts)} (${mins(Math.max(0, Math.min(x.b, z || x.b) - x.a))})`); }
    else { const why = s.plan && !(plans[s.path] || []).length ? '계획 시각 없음' : '계획 없음';  // a plan the server could not send times for is not 「계획 없음」
      h += bar(a, z || last, 'act', why, `${why} · 첫 기록 ${hhmm(new Date(a).toISOString())} ~ ${OPEN(status(s)) ? '지금' : '마지막 기록 ' + hhmm(s.last_ts)}`); }
    if (stalled) h += bar(last, now, 'hatch bad', `응답 없음 ${human((now - last) / 1000)}`, `응답 없음 — 마지막 기록 ${hhmm(s.last_ts)} 이후 ${human((now - last) / 1000)}`);
    const miss = n.taskId && missingOf.get(n.taskId);
    if (miss) { const v = IX.tasks[miss.task_id], vd = v?.completed_at ? toDate(v.completed_at).getTime() : now; h += bar(a, Math.max(vd, a + 60e3), 'hatch', '결과 없음', `결과 없음 — 판정이 ${v?.completed_at ? hhmm(toDate(v.completed_at).toISOString()) : ''}에 이 리뷰 없이 통과`); }
    return h;
  };
  const msgs = (talk.data?.messages || []).filter(m => m.type !== 'heartbeat' && m.created_at && rowOf.has(m.from_term) && rowOf.has(m.to_term) && m.from_term !== m.to_term)
    .map(m => ({ m, t: toDate(m.created_at).getTime(), a: rowOf.get(m.from_term), b: rowOf.get(m.to_term) })).filter(x => x.t >= T0 && x.t <= T1);
  const lines = msgs.map(x => { const top = Math.min(x.a, x.b) * TL_ROW + TL_ROW / 2, hgt = Math.abs(x.a - x.b) * TL_ROW;
    return `<div class="tl-msg" style="left:${X(x.t)}px;top:${top}px;height:${hgt}px" title="${esc(`${TALK_TYPES[x.m.type]?.[0] || x.m.type} · ${hhmm(toDate(x.m.created_at).toISOString())} · ${rows[x.a].n.name} → ${rows[x.b].n.name}\n${x.m.subject || ''}`)}"><i style="top:${x.b > x.a ? hgt - 4 : -2}px"></i></div>`; }).join('');
  const label = r => { const n = r.n, d = n.devs?.length; const nm = `${r.depth ? '└ '.padStart(r.depth * 2 + 1, ' ') : ''}${cutW(n.name, 26)}`;
    return `<span class="tl-l" title="${esc(n.name)}">${n.sess ? `<a href="#s=${encodeURIComponent(n.sess.path)}">${esc(nm)}</a>` : esc(nm)}${d ? ` <span class="mp-dev ${sevOf(n.devs) === 2 ? 'bad' : 'warn'}">⚠${d}</span>` : ''}</span>`; };
  const devRows = rows.filter(r => r.n.devs?.length), okRows = rows.filter(r => r.n.sess && judged(r.n) && !r.n.devs?.length && ENDED_ST(r.n.st) && r.n.st !== 'fail');
  const okCards = okRows.slice(0, 3).map(r => { const s = r.n.sess, pl = (plans[s.path] || []).slice(-1)[0], t = r.n.taskId && IX.tasks[r.n.taskId];
    const inOrder = pl && pl.steps.every((x, i, xs) => x.st === 'done' && (!i || (xs[i - 1].ts1 || '') <= (x.ts1 || '')));
    const took = taskT0(r.n) && taskT1(r.n) ? taskT1(r.n) - taskT0(r.n) : null;
    return `<div class="box tl-card ok"><b>✓ ${esc(cutW(r.n.name, 34))} — 정상</b><div class="st">${pl ? `aplan ${pl.steps.length}단계를 ${[inOrder && '순서대로', pl.steps.every(x => x.st === 'done' || x.st === 'skip') ? '모두 끝냄' : '일부 남김'].filter(Boolean).join(' ')}` : '계획 없이 끝남'}${took ? ` · ${mins(took)}` : ''}</div></div>`; }).join('');
  const devCards = devRows.flatMap(r => r.n.devs.map(x => `<div class="box tl-card ${x.severity}"><b>⚠ ${esc(cutW(r.n.name, 30))} — ${esc(x.rule_name)}</b><div>${esc(x.reason)}</div><ul class="st">${x.evidence.map(e => `<li>${esc(e)}</li>`).join('')}</ul>
    <button type="button" class="act" data-flow-ok="${esc(x.id)}" data-srv="${esc(x.server || '')}">정상으로 표시</button></div>`)).join('');
  return `<div class="tscroll tl-scroll"><div class="tl" style="width:${TL_LABEL + W + 16}px">
      <div class="tl-ax" style="padding-left:${TL_LABEL}px"><div style="width:${W}px">${ticks.join('')}</div></div>
      <div class="tl-rows" style="--tl-w:${W}px">${rows.map(r => `<div class="tl-row st-${r.n.st}">${label(r)}<div class="tl-tr">${track(r)}</div></div>`).join('')}
        <div class="tl-over" style="left:${TL_LABEL}px;width:${W}px">${lines}${live ? `<div class="tl-now" style="left:${X(now)}px" title="지금 ${hhmm(new Date(now).toISOString())}"></div>` : ''}</div></div>
      <div class="st tl-foot">시작 ${esc(new Date(T0).toLocaleString('ko-KR', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }))} 기준 경과 · ${live ? '지금까지' : '마지막 기록까지'} · 에이전트 ${rows.filter(r => r.n.sess).length}${meta.out ? ` · 기간 밖·상한(${TL_MAX}줄)으로 뺀 에이전트 ${meta.out}` : ''}${meta.planned ? ` · 생성 예정 ${meta.planned}(시작 전이라 그리지 않음)` : ''} · 메시지 ${msgs.length}${talk.data ? '' : ' (메시지 불러오는 중)'}</div></div></div>
    <div class="tl-cards">${devCards || (rows.some(r => judged(r.n)) ? '<div class="box tl-card ok"><b>✓ 이 코디네이터 아래 흐름 이탈 없음</b></div>' : '<div class="box tl-card"><b>이 에이전트들의 메트릭 서버는 흐름 판정을 보내지 않습니다</b></div>')}${okCards}</div>`;
}
function tlBind() {
  flowOkBind();
  $('#tl-win')?.querySelectorAll('button').forEach(b => b.onclick = () => { tlWin = +b.dataset.h; try { localStorage.setItem('adash.tlwin', tlWin); } catch {} tlFill(); });
  const sel = $('#tl-pick');
  if (sel) sel.onchange = () => { tlSel = sel.value; try { localStorage.setItem('adash.tlcoord', tlSel); } catch {} renderAgents(); };
}

function agViewBind() {
  $('#ag-view').querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', b.dataset.k === agView);
    b.setAttribute('aria-pressed', b.dataset.k === agView);
    b.onclick = () => { agView = b.dataset.k; try { localStorage.setItem('adash.agview', agView); } catch {} renderAgents(); };
  });
}
// ---------- 캐릭터 모드: the agents tab as an office ----------
// Same sessions and filters as the tree. A worktree is one room (coordinators first, then by state), and rooms one
// family spans are linked person to person by a line in the family's colour (officeRooms, chLinks). A room is one scene (wall with decorations, floor); each agent is one of the original
// anime-style characters (frontend/chars, made by scripts/char-sprites.py), framed whole or from the waist up
// (charFrame, set in the bar's 「캐릭터 설정」 panel — charPanel) and shows the generated pose for the state as an SD
// chibi in pixel art. The pose and speech bubble carry the state (a sign and words, not motion alone — A3). A person is a button: a click opens the session like a card. People
// stand on the room's grid in order (chLayout) and are not moved by hand.
let charFrame = 'bust';  // bust | full
try { charFrame = localStorage.getItem('adash.charframe') === 'full' ? 'full' : 'bust'; } catch {}
const CH_SIGN = { bg: '◍', stalled: '!', idle: 'z', done: '✓' };
const isBoss = s => s.role === 'coordinator' || isSubCoord(s);
const chHash = t => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
// A sheet is 8 frames in a row (w × h each, top = where the head starts as a share of h), one pose per frame — or 32,
// four sets (A–D) of the same 8 poses, each set its own action, and a person shows one set at a time (chAct). full and
// bust are anime illustrations (the base the SD is drawn from); sd and sdb are the same character as an SD chibi in pixel art, whole and from
// the waist up (what the office shows, pw × ph):
// 0 standing, 1 typing on a laptop, 2 coffee, 3 worried, 4 dozing, 5 peace sign, 6 hand up, 7 frame 0 with eyes shut.
// The coordinators (kaede, yuki) wear a headset; the script drivers' person (nova) is a humanoid android; a session's
// hash picks the person, so they keep theirs across refreshes.
const CH_ART = {
  ren: {full:{w:168,h:320,top:[0.031,0.037,0.031,0.034,0.047,0.028,0.05,0.031,0.05,0.041,0.037,0.034,0.034,0.044,0.037,0,0.031,0.037,0.031,0.034,0.047,0.028,0.031,0.028,0.031,0.037,0.037,0.034,0.041,0.028,0.025,0.028]},bust:{w:181,h:240,top:[0.054,0.067,0.071,0.062,0.071,0.075,0.133,0.058,0.037,0.071,0.067,0.062,0.1,0.117,0.096,0.037,0.05,0.058,0.062,0.062,0.067,0.079,0.062,0.058,0.071,0.058,0.067,0.062,0.067,0.037,0.075,0.071]},sd:{pw:62,ph:83,top:[0.048,0.048,0.048,0.048,0.072,0.048,0.048,0.048,0.0,0.036,0.036,0.036,0.024,0.012,0.024,0.0,0.036,0.036,0.036,0.036,0.024,0.024,0.024,0.036,0.048,0.048,0.06,0.048,0.036,0.024,0.024,0.024]},sdb:{pw:82,ph:83,top:[0.072,0.072,0.06,0.06,0.096,0.072,0.06,0.072,0.0,0.048,0.048,0.048,0.036,0.024,0.036,0.012,0.036,0.024,0.024,0.024,0.036,0.036,0.024,0.024,0.048,0.048,0.048,0.048,0.036,0.06,0.024,0.048]},sdr:{pw:62,ph:83,top:[0.048,0.048,0.048,0.048,0.036,0.036,0.048,0.048,0.024,0.024,0.024,0.024,0.024,0.012,0.024,0.024,0.036,0.036,0.036,0.036,0.024,0.024,0.024,0.024,0.048,0.048,0.048,0.048,0.024,0.024,0.024,0.024]},sdbr:{pw:82,ph:83,top:[0.048,0.036,0.06,0.06,0.06,0.036,0.06,0.06,0.024,0.036,0.036,0.036,0.024,0.024,0.024,0.024,0.036,0.024,0.024,0.036,0.024,0.024,0.024,0.024,0.048,0.048,0.048,0.048,0.024,0.024,0.036,0.036]},sdd:{pw:62,ph:83,top:[0.048,0.048,0.06,0.06,0.048,0.048,0.048,0.048]},sdbd:{pw:82,ph:83,top:[0.072,0.072,0.072,0.072,0.048,0.072,0.048,0.048]}},
  hina: {full:{w:172,h:320,top:[0.022,0.022,0.025,0.025,0.025,0.022,0.025,0.022,0.006,0.019,0.019,0.019,0.009,0.022,0.016,0,0.022,0.019,0.019,0.019,0.013,0.016,0.016,0.016,0.028,0.013,0.016,0.022,0.013,0.019,0.013,0.013]},bust:{w:185,h:240,top:[0.042,0.037,0.037,0.037,0.042,0.037,0.042,0.037,0.008,0.008,0.008,0.008,0.029,0.029,0.029,0.008,0.042,0.033,0.037,0.033,0.025,0.025,0.025,0.029,0.042,0.033,0.033,0.037,0.008,0.008,0.008,0.008]},sd:{pw:61,ph:82,top:[0.024,0.024,0.012,0.012,0.024,0.012,0.024,0.012,0.012,0.024,0.024,0.012,0.037,0.024,0.037,0.012,0.0,0.0,0.0,0.0,0.024,0.024,0.024,0.024,0.012,0.0,0.0,0.0,0.012,0.0,0.012,0.012]},sdb:{pw:81,ph:82,top:[0.037,0.024,0.024,0.024,0.037,0.024,0.037,0.024,0.012,0.037,0.037,0.024,0.049,0.037,0.049,0.012,0.012,0.012,0.012,0.0,0.024,0.024,0.024,0.024,0.012,0.0,0.0,0.012,0.024,0.012,0.012,0.024]},sdr:{pw:61,ph:82,top:[0.024,0.024,0.012,0.024,0.012,0.012,0.012,0.012,0.037,0.024,0.024,0.024,0.024,0.024,0.024,0.024,0.0,0.0,0.0,0.0,0.012,0.012,0.012,0.012,0.0,0.0,0.0,0.0,0.012,0.012,0.012,0.012]},sdbr:{pw:81,ph:82,top:[0.024,0.024,0.024,0.024,0.012,0.012,0.024,0.024,0.049,0.037,0.037,0.037,0.024,0.024,0.037,0.037,0.012,0.012,0.012,0.012,0.024,0.024,0.024,0.024,0.012,0.012,0.012,0.012,0.012,0.012,0.012,0.012]},sdd:{pw:61,ph:82,top:[0.024,0.024,0.024,0.024,0.012,0.012,0.012,0.012]},sdbd:{pw:81,ph:82,top:[0.024,0.024,0.037,0.037,0.024,0.012,0.024,0.012]}},
  kaede: {full:{w:161,h:320,top:[0.019,0.022,0.019,0.019,0.025,0.022,0.05,0.019,0,0.028,0.022,0.022,0.013,0.025,0.019,0.025,0.016,0.019,0.016,0.016,0.009,0.013,0.013,0.006,0.016,0.019,0.031,0.019,0.016,0.022,0.016,0.016]},bust:{w:183,h:240,top:[0.033,0.037,0.033,0.037,0.05,0.046,0.121,0.05,0.008,0.054,0.05,0.054,0.058,0.075,0.054,0.008,0.033,0.033,0.033,0.033,0.046,0.037,0.05,0.042,0.025,0.029,0.033,0.025,0.029,0.033,0.029,0.029]},sd:{pw:60,ph:83,top:[0.036,0.036,0.036,0.036,0.048,0.048,0.048,0.048,0.012,0.036,0.036,0.036,0.048,0.048,0.048,0.012,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.048,0.036,0.036,0.048]},sdb:{pw:81,ph:84,top:[0.048,0.048,0.048,0.048,0.071,0.06,0.06,0.06,0.012,0.06,0.06,0.06,0.06,0.06,0.06,0.024,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.06,0.048,0.048,0.06]},sdr:{pw:60,ph:83,top:[0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.048,0.048,0.048,0.048,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036]},sdbr:{pw:81,ph:84,top:[0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.036,0.048,0.048,0.048]},sdd:{pw:60,ph:83,top:[0.036,0.036,0.048,0.048,0.036,0.036,0.036,0.036]},sdbd:{pw:81,ph:84,top:[0.048,0.048,0.06,0.06,0.048,0.048,0.048,0.048]}},
  yuki: {full:{w:193,h:320,top:[0.025,0.028,0.025,0.031,0.028,0.025,0.053,0.025,0.019,0.047,0.05,0.047,0.041,0.047,0.037,0,0.022,0.028,0.022,0.025,0.025,0.019,0.037,0.022,0.025,0.028,0.022,0.028,0.009,0.009,0.013,0.013]},bust:{w:182,h:240,top:[0.054,0.05,0.054,0.058,0.054,0.05,0.071,0.054,0.021,0.05,0.054,0.025,0.025,0.087,0.062,0.025,0.054,0.046,0.054,0.021,0.054,0.05,0.054,0.054,0.054,0.058,0.083,0.092,0.067,0.037,0.058,0.075]},sd:{pw:61,ph:82,top:[0.024,0.024,0.024,0.024,0.024,0.024,0.024,0.024,0.0,0.024,0.024,0.024,0.024,0.024,0.012,0.0,0.024,0.037,0.037,0.024,0.037,0.037,0.037,0.037,0.0,0.0,0.0,0.0,0.024,0.024,0.024,0.024]},sdb:{pw:81,ph:82,top:[0.037,0.037,0.037,0.037,0.037,0.024,0.037,0.024,0.0,0.037,0.037,0.037,0.024,0.024,0.024,0.0,0.037,0.049,0.049,0.037,0.049,0.049,0.049,0.049,0.0,0.0,0.0,0.0,0.037,0.037,0.037,0.024]},sdr:{pw:61,ph:82,top:[0.024,0.024,0.024,0.024,0.012,0.012,0.012,0.012,0.024,0.024,0.024,0.024,0.024,0.024,0.024,0.024,0.024,0.037,0.037,0.037,0.037,0.037,0.037,0.037,0.024,0.024,0.024,0.024,0.037,0.024,0.037,0.024]},sdbr:{pw:81,ph:82,top:[0.024,0.024,0.024,0.024,0.012,0.012,0.012,0.012,0.037,0.037,0.037,0.037,0.037,0.037,0.037,0.024,0.037,0.049,0.049,0.049,0.049,0.049,0.049,0.049,0.037,0.037,0.037,0.037,0.049,0.037,0.049,0.037]},sdd:{pw:61,ph:82,top:[0.024,0.037,0.049,0.037,0.024,0.024,0.024,0.024]},sdbd:{pw:81,ph:82,top:[0.037,0.037,0.061,0.049,0.037,0.024,0.024,0.024]}},
  nova: {full:{w:181,h:320,top:[0.056,0.037,0.056,0.022,0.031,0.022,0.031,0.022,0.016,0.087,0.059,0.081,0.019,0.047,0.022,0.0,0.025,0.025,0.025,0.056,0.075,0.019,0.022,0.044,0.044,0.037,0.044,0.072,0.025,0.022,0.022,0.022]},bust:{w:188,h:240,top:[0.062,0.067,0.067,0.062,0.092,0.087,0.108,0.092,0.046,0.083,0.083,0.075,0.079,0.079,0.079,0.046,0.058,0.058,0.058,0.058,0.046,0.05,0.046,0.05,0.071,0.071,0.067,0.062,0.067,0.054,0.054,0.058]},sd:{pw:62,ph:84,top:[0.048,0.036,0.048,0.036,0.048,0.048,0.048,0.048,0.012,0.06,0.06,0.06,0.06,0.048,0.06,0.012,0.048,0.048,0.048,0.048,0.083,0.071,0.071,0.071,0.024,0.024,0.024,0.024,0.036,0.024,0.012,0.024]},sdb:{pw:83,ph:84,top:[0.06,0.06,0.06,0.048,0.06,0.06,0.06,0.06,0.012,0.083,0.083,0.083,0.119,0.071,0.119,0.012,0.06,0.06,0.06,0.06,0.107,0.095,0.095,0.095,0.036,0.036,0.036,0.036,0.048,0.036,0.024,0.036]},sdr:{pw:62,ph:84,top:[0.048,0.048,0.048,0.036,0.048,0.048,0.048,0.048,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.048,0.048,0.048,0.048,0.06,0.06,0.071,0.071,0.024,0.024,0.024,0.024,0.024,0.024,0.024,0.024]},sdbr:{pw:83,ph:84,top:[0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.083,0.071,0.083,0.083,0.083,0.083,0.131,0.131,0.06,0.06,0.06,0.06,0.083,0.083,0.095,0.095,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036]},sdd:{pw:62,ph:84,top:[0.06,0.06,0.06,0.06,0.048,0.048,0.048,0.048]},sdbd:{pw:83,ph:84,top:[0.071,0.071,0.071,0.071,0.071,0.071,0.071,0.071]}},
  // 운영실 (HUB's who), drawn by char-gen.sh like the rest
  sera: {full:{w:166,h:320,top:[0.013,0.019,0.013,0.013,0.019,0.013,0.047,0.013,0.053,0.025,0.019,0.013,0.013,0.019,0.028,0.013,0.013,0.019,0.013,0.013,0.019,0.013,0.022,0.013,0.013,0.016,0.013,0.013,0.016,0.009,0.009,0.009]},bust:{w:180,h:240,top:[0.037,0.037,0.042,0.033,0.025,0.029,0.029,0.025,0.025,0.096,0.096,0.096,0.037,0.054,0.046,0.025,0.029,0.033,0.029,0.029,0.025,0.025,0.025,0.025,0.046,0.046,0.042,0.046,0.037,0.029,0.033,0.033]},sd:{pw:62,ph:85,top:[0.059,0.059,0.059,0.059,0.035,0.035,0.035,0.035,0.024,0.047,0.047,0.047,0.071,0.071,0.059,0.012,0.047,0.047,0.035,0.035,0.059,0.047,0.047,0.059,0.047,0.047,0.047,0.047,0.059,0.047,0.071,0.059]},sdb:{pw:83,ph:86,top:[0.07,0.07,0.07,0.07,0.047,0.047,0.047,0.047,0.035,0.058,0.058,0.058,0.093,0.093,0.081,0.023,0.058,0.058,0.058,0.047,0.07,0.07,0.07,0.07,0.058,0.058,0.058,0.058,0.07,0.058,0.081,0.07]},sdr:{pw:62,ph:85,top:[0.059,0.059,0.059,0.059,0.047,0.047,0.047,0.047,0.047,0.059,0.047,0.047,0.047,0.035,0.047,0.047,0.047,0.047,0.047,0.047,0.059,0.059,0.047,0.047,0.047,0.047,0.047,0.047,0.035,0.035,0.035,0.035]},sdbr:{pw:83,ph:86,top:[0.07,0.07,0.07,0.07,0.058,0.058,0.058,0.058,0.07,0.07,0.07,0.07,0.058,0.047,0.058,0.058,0.058,0.058,0.058,0.058,0.07,0.07,0.07,0.07,0.058,0.058,0.058,0.058,0.047,0.047,0.047,0.047]},sdd:{pw:62,ph:85,top:[0.059,0.047,0.059,0.059,0.047,0.047,0.047,0.047]},sdbd:{pw:83,ph:86,top:[0.07,0.07,0.07,0.081,0.058,0.058,0.058,0.058]}},
  daichi: {full:{w:184,h:320,top:[0.025,0.025,0.028,0.025,0.031,0.022,0.028,0.025,0.019,0.028,0.031,0.041,0.016,0.041,0.028,0.0,0.025,0.025,0.028,0.025,0.022,0.016,0.022,0.013,0.025,0.022,0.022,0.025,0.025,0.019,0.016,0.009]},bust:{w:190,h:240,top:[0.054,0.062,0.054,0.046,0.046,0.042,0.079,0.046,0.0,0.067,0.067,0.054,0.042,0.096,0.092,0.0,0.017,0.025,0.017,0.013,0.021,0.021,0.033,0.021,0.054,0.054,0.054,0.046,0.029,0.017,0.017,0.017]},sd:{pw:63,ph:83,top:[0.036,0.036,0.036,0.048,0.06,0.036,0.036,0.048,0.024,0.048,0.048,0.06,0.048,0.048,0.048,0.012,0.06,0.06,0.06,0.048,0.06,0.048,0.048,0.048,0.048,0.036,0.036,0.036,0.048,0.048,0.036,0.048]},sdb:{pw:84,ph:83,top:[0.048,0.048,0.048,0.072,0.072,0.06,0.06,0.072,0.036,0.06,0.06,0.072,0.072,0.072,0.06,0.024,0.072,0.072,0.072,0.072,0.072,0.06,0.06,0.072,0.06,0.048,0.06,0.048,0.06,0.072,0.06,0.06]},sdr:{pw:63,ph:83,top:[0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.036,0.048,0.048,0.048,0.036,0.036,0.048,0.036,0.036,0.06,0.048,0.048,0.048,0.036,0.036,0.036,0.036,0.072,0.06,0.072,0.072,0.048,0.048,0.048,0.048]},sdbr:{pw:84,ph:83,top:[0.036,0.036,0.036,0.048,0.048,0.048,0.048,0.048,0.072,0.06,0.048,0.06,0.06,0.06,0.06,0.06,0.072,0.072,0.072,0.072,0.06,0.06,0.06,0.06,0.096,0.084,0.096,0.096,0.06,0.06,0.06,0.06]},sdd:{pw:63,ph:83,top:[0.036,0.036,0.036,0.036,0.024,0.024,0.024,0.024]},sdbd:{pw:84,ph:83,top:[0.048,0.036,0.048,0.048,0.036,0.036,0.036,0.036]}},
  mina: {full:{w:186,h:320,top:[0.022,0.025,0.022,0.022,0.031,0.022,0.05,0.025,0.019,0.034,0.034,0.028,0.025,0.025,0.028,0.003,0.022,0.025,0.022,0.022,0.022,0.019,0.041,0.019,0.022,0.022,0.022,0.022,0.025,0.016,0.022,0.022]},bust:{w:187,h:240,top:[0.058,0.058,0.058,0.05,0.058,0.062,0.083,0.067,0.025,0.087,0.087,0.087,0.1,0.1,0.096,0.025,0.062,0.058,0.058,0.054,0.05,0.058,0.075,0.062,0.05,0.05,0.042,0.046,0.054,0.054,0.046,0.054]},sd:{pw:68,ph:86,top:[0.07,0.07,0.07,0.07,0.07,0.058,0.058,0.058,0.012,0.07,0.07,0.07,0.07,0.07,0.07,0.023,0.058,0.058,0.058,0.058,0.07,0.07,0.07,0.07,0.081,0.07,0.081,0.081,0.081,0.058,0.058,0.07]},sdb:{pw:90,ph:87,top:[0.092,0.08,0.08,0.08,0.092,0.069,0.069,0.069,0.023,0.08,0.08,0.08,0.092,0.092,0.092,0.034,0.08,0.08,0.08,0.08,0.092,0.092,0.092,0.092,0.103,0.092,0.092,0.092,0.092,0.08,0.08,0.092]},sdr:{pw:68,ph:86,top:[0.07,0.07,0.07,0.07,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.081,0.081,0.081,0.081,0.058,0.07,0.07,0.07]},sdbr:{pw:90,ph:87,top:[0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.069,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.103,0.103,0.103,0.092,0.08,0.08,0.08,0.08]},sdd:{pw:68,ph:86,top:[0.058,0.058,0.058,0.047,0.047,0.047,0.047,0.047]},sdbd:{pw:90,ph:87,top:[0.069,0.069,0.069,0.069,0.069,0.069,0.069,0.069]}},
  toru: {full:{w:194,h:320,top:[0.031,0.034,0.031,0.031,0.041,0.034,0.075,0.031,0.016,0.037,0.037,0.037,0.037,0.041,0.044,0.016,0.028,0.031,0.028,0.028,0.031,0.025,0.028,0.022,0.028,0.034,0.028,0.031,0.041,0.031,0.028,0.025]},bust:{w:184,h:240,top:[0.067,0.067,0.067,0.067,0.067,0.062,0.104,0.071,0.033,0.083,0.075,0.071,0.05,0.108,0.108,0.037,0.058,0.067,0.062,0.062,0.071,0.067,0.079,0.075,0.067,0.058,0.058,0.058,0.046,0.054,0.05,0.05]},sd:{pw:65,ph:87,top:[0.08,0.08,0.08,0.069,0.08,0.057,0.069,0.057,0.023,0.08,0.08,0.069,0.092,0.08,0.092,0.011,0.069,0.08,0.08,0.069,0.046,0.046,0.069,0.057,0.069,0.069,0.069,0.069,0.069,0.057,0.069,0.069]},sdb:{pw:86,ph:88,top:[0.114,0.102,0.102,0.114,0.114,0.08,0.091,0.08,0.023,0.102,0.102,0.102,0.125,0.114,0.125,0.023,0.091,0.136,0.091,0.091,0.068,0.057,0.08,0.08,0.08,0.08,0.068,0.068,0.102,0.125,0.091,0.102]},sdr:{pw:65,ph:87,top:[0.08,0.069,0.08,0.08,0.08,0.08,0.08,0.069,0.08,0.08,0.08,0.08,0.069,0.069,0.069,0.069,0.069,0.069,0.069,0.069,0.034,0.034,0.046,0.046,0.092,0.092,0.092,0.092,0.069,0.069,0.069,0.08]},sdbr:{pw:86,ph:88,top:[0.091,0.091,0.102,0.091,0.091,0.091,0.091,0.091,0.102,0.102,0.102,0.102,0.091,0.091,0.091,0.102,0.091,0.091,0.091,0.091,0.045,0.057,0.068,0.068,0.114,0.102,0.114,0.102,0.091,0.091,0.091,0.091]},sdd:{pw:65,ph:87,top:[0.069,0.08,0.092,0.092,0.069,0.069,0.069,0.057]},sdbd:{pw:86,ph:88,top:[0.091,0.102,0.159,0.114,0.08,0.08,0.08,0.08]}},
  midori: {full:{w:167,h:320,top:[0.019,0.019,0.019,0.019,0.019,0.016,0.05,0.019,0.0,0.037,0.031,0.056,0.025,0.019,0.019,0.05,0.019,0.022,0.019,0.019,0.022,0.013,0.016,0.016,0.016,0.019,0.016,0.019,0.016,0.016,0.009,0.016]},bust:{w:186,h:240,top:[0.05,0.046,0.05,0.05,0.042,0.042,0.046,0.046,0.004,0.075,0.075,0.079,0.058,0.062,0.062,0.008,0.046,0.042,0.046,0.046,0.042,0.037,0.042,0.042,0.046,0.05,0.042,0.042,0.033,0.042,0.037,0.033]},sd:{pw:63,ph:88,top:[0.091,0.091,0.091,0.08,0.08,0.08,0.08,0.08,0.045,0.091,0.091,0.091,0.091,0.091,0.091,0.023,0.068,0.057,0.057,0.057,0.068,0.068,0.068,0.068,0.091,0.091,0.102,0.091,0.068,0.057,0.057,0.068]},sdb:{pw:84,ph:90,top:[0.122,0.111,0.111,0.1,0.1,0.111,0.1,0.1,0.056,0.111,0.111,0.111,0.111,0.111,0.111,0.033,0.078,0.078,0.078,0.078,0.089,0.089,0.089,0.1,0.122,0.122,0.122,0.122,0.089,0.078,0.078,0.089]},sdr:{pw:63,ph:88,top:[0.091,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.091,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.091,0.08,0.08,0.08,0.102,0.102,0.102,0.102,0.068,0.068,0.068,0.068]},sdbr:{pw:84,ph:90,top:[0.111,0.111,0.111,0.111,0.1,0.1,0.111,0.111,0.111,0.111,0.111,0.111,0.1,0.1,0.111,0.1,0.111,0.111,0.1,0.1,0.111,0.1,0.111,0.111,0.122,0.122,0.122,0.122,0.089,0.089,0.089,0.089]},sdd:{pw:63,ph:88,top:[0.091,0.08,0.091,0.091,0.057,0.057,0.057,0.057]},sdbd:{pw:84,ph:90,top:[0.111,0.111,0.111,0.111,0.078,0.078,0.078,0.078]}},
  gonta: {full:{w:202,h:320,top:[0.022,0.025,0.022,0.019,0.041,0.019,0.087,0.022,0.003,0.044,0.041,0.031,0.016,0.031,0.019,0.003,0.019,0.022,0.022,0.022,0.041,0.019,0.037,0.019,0.019,0.025,0.022,0.025,0.044,0.019,0.019,0.019]},bust:{w:189,h:240,top:[0.108,0.108,0.104,0.104,0.125,0.108,0.179,0.108,0.075,0.121,0.117,0.104,0.121,0.138,0.129,0.075,0.075,0.075,0.075,0.075,0.075,0.075,0.075,0.075,0.113,0.108,0.104,0.1,0.108,0.087,0.092,0.104]},sd:{pw:64,ph:84,top:[0.048,0.048,0.048,0.048,0.083,0.071,0.071,0.071,0.024,0.06,0.06,0.06,0.071,0.071,0.071,0.048,0.06,0.06,0.06,0.06,0.083,0.071,0.06,0.06,0.06,0.06,0.06,0.06,0.083,0.036,0.06,0.071]},sdb:{pw:86,ph:85,top:[0.059,0.059,0.059,0.059,0.118,0.094,0.094,0.094,0.035,0.082,0.082,0.082,0.082,0.094,0.094,0.059,0.082,0.082,0.082,0.071,0.106,0.094,0.082,0.082,0.082,0.082,0.082,0.082,0.106,0.035,0.082,0.094]},sdr:{pw:64,ph:84,top:[0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.071,0.071,0.071,0.071,0.06,0.06,0.071,0.071,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06,0.06]},sdbr:{pw:86,ph:85,top:[0.059,0.059,0.059,0.059,0.071,0.071,0.071,0.071,0.082,0.094,0.094,0.094,0.082,0.082,0.094,0.094,0.082,0.082,0.082,0.082,0.082,0.082,0.082,0.082,0.082,0.082,0.082,0.082,0.082,0.082,0.082,0.082]},sdd:{pw:64,ph:84,top:[0.036,0.036,0.048,0.036,0.06,0.06,0.06,0.06]},sdbd:{pw:86,ph:85,top:[0.047,0.047,0.059,0.047,0.071,0.071,0.071,0.071]}},
  fumi: {full:{w:180,h:320,top:[0.025,0.028,0.025,0.031,0.031,0.031,0.041,0.028,0.025,0.028,0.025,0.028,0.025,0.019,0.022,0.006,0.022,0.025,0.025,0.025,0.025,0.022,0.025,0.019,0.028,0.028,0.034,0.031,0.028,0.022,0.016,0.019]},bust:{w:183,h:240,top:[0.062,0.062,0.062,0.062,0.067,0.062,0.1,0.067,0.062,0.071,0.067,0.062,0.062,0.062,0.067,0.062,0.062,0.067,0.062,0.062,0.062,0.067,0.067,0.062,0.067,0.067,0.067,0.062,0.062,0.062,0.062,0.062]},sd:{pw:66,ph:86,top:[0.07,0.07,0.07,0.07,0.07,0.058,0.058,0.058,0.047,0.07,0.058,0.058,0.07,0.058,0.07,0.035,0.058,0.058,0.058,0.058,0.047,0.047,0.047,0.047,0.07,0.07,0.07,0.07,0.081,0.07,0.081,0.081]},sdb:{pw:87,ph:87,top:[0.092,0.092,0.092,0.092,0.092,0.08,0.08,0.08,0.069,0.092,0.08,0.08,0.08,0.08,0.08,0.046,0.08,0.08,0.08,0.08,0.057,0.057,0.057,0.057,0.092,0.092,0.092,0.092,0.103,0.092,0.103,0.103]},sdr:{pw:66,ph:86,top:[0.07,0.07,0.07,0.07,0.058,0.058,0.07,0.07,0.058,0.058,0.058,0.058,0.058,0.047,0.058,0.058,0.081,0.081,0.081,0.081,0.07,0.07,0.07,0.07,0.081,0.081,0.081,0.081,0.07,0.07,0.07,0.07]},sdbr:{pw:87,ph:87,top:[0.092,0.092,0.092,0.092,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.069,0.069,0.069,0.069,0.103,0.103,0.103,0.103,0.08,0.08,0.08,0.08,0.103,0.103,0.103,0.103,0.092,0.092,0.092,0.092]},sdd:{pw:66,ph:86,top:[0.07,0.07,0.07,0.07,0.047,0.047,0.047,0.047]},sdbd:{pw:87,ph:87,top:[0.092,0.092,0.092,0.08,0.057,0.057,0.057,0.069]}},
  sho: {full:{w:179,h:320,top:[0.019,0.019,0.019,0.019,0.044,0.019,0.091,0.019,0.028,0.022,0.019,0.013,0.031,0.019,0.022,0.006,0.019,0.022,0.019,0.019,0.041,0.016,0.019,0.016,0.019,0.019,0.019,0.022,0.028,0.006,0.009,0.013]},bust:{w:190,h:240,top:[0.092,0.096,0.092,0.096,0.096,0.075,0.167,0.092,0.029,0.083,0.087,0.087,0.104,0.104,0.108,0.029,0.054,0.054,0.054,0.054,0.092,0.071,0.079,0.079,0.071,0.071,0.062,0.067,0.046,0.033,0.033,0.042]},sd:{pw:62,ph:85,top:[0.059,0.082,0.094,0.082,0.082,0.082,0.094,0.059,0.024,0.059,0.059,0.059,0.082,0.082,0.071,0.012,0.071,0.059,0.059,0.059,0.059,0.047,0.059,0.047,0.047,0.047,0.047,0.047,0.071,0.047,0.047,0.047]},sdb:{pw:82,ph:86,top:[0.081,0.081,0.081,0.081,0.093,0.081,0.128,0.081,0.035,0.058,0.07,0.058,0.105,0.105,0.093,0.023,0.07,0.07,0.081,0.07,0.07,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.093,0.058,0.058,0.07]},sdr:{pw:62,ph:85,top:[0.059,0.082,0.059,0.059,0.024,0.024,0.047,0.047,0.082,0.082,0.082,0.082,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.059,0.047,0.047,0.047,0.047,0.047,0.047,0.047,0.047,0.047,0.047,0.047,0.047]},sdbr:{pw:82,ph:86,top:[0.07,0.081,0.07,0.07,0.023,0.023,0.058,0.058,0.105,0.105,0.105,0.105,0.081,0.07,0.081,0.081,0.07,0.07,0.07,0.07,0.047,0.047,0.047,0.047,0.058,0.058,0.058,0.058,0.058,0.058,0.058,0.058]},sdd:{pw:62,ph:85,top:[0.094,0.094,0.082,0.071,0.094,0.094,0.059,0.059]},sdbd:{pw:82,ph:86,top:[0.128,0.128,0.093,0.093,0.116,0.07,0.07,0.07]}},
  aki: {full:{w:168,h:320,top:[0.016,0.016,0.019,0.016,0.028,0.019,0.022,0.022,0.0,0.031,0.025,0.041,0.019,0.028,0.013,0.044,0.016,0.013,0.016,0.016,0.016,0.013,0.013,0.013,0.013,0.016,0.013,0.016,0.013,0.006,0.006,0.006]},bust:{w:190,h:240,top:[0.062,0.071,0.062,0.058,0.025,0.025,0.129,0.046,0.004,0.046,0.042,0.046,0.033,0.104,0.067,0.004,0.025,0.029,0.021,0.021,0.021,0.013,0.017,0.017,0.004,0.008,0.004,0.008,0.008,0.004,0.004,0.0]},sd:{pw:61,ph:88,top:[0.08,0.08,0.08,0.08,0.091,0.091,0.091,0.091,0.034,0.08,0.08,0.091,0.068,0.08,0.068,0.023,0.08,0.08,0.08,0.08,0.068,0.068,0.068,0.068,0.08,0.091,0.08,0.091,0.091,0.091,0.091,0.091]},sdb:{pw:81,ph:89,top:[0.112,0.112,0.112,0.112,0.112,0.124,0.112,0.124,0.045,0.112,0.101,0.101,0.09,0.112,0.101,0.034,0.101,0.112,0.112,0.112,0.09,0.079,0.09,0.09,0.112,0.112,0.112,0.124,0.124,0.124,0.124,0.124]},sdr:{pw:61,ph:88,top:[0.08,0.08,0.08,0.08,0.091,0.091,0.091,0.091,0.114,0.102,0.091,0.102,0.102,0.091,0.091,0.091,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08,0.08]},sdbr:{pw:81,ph:89,top:[0.112,0.112,0.112,0.112,0.112,0.112,0.112,0.112,0.146,0.146,0.135,0.146,0.124,0.124,0.135,0.135,0.101,0.101,0.101,0.101,0.101,0.101,0.101,0.101,0.112,0.112,0.112,0.112,0.112,0.112,0.112,0.112]},sdd:{pw:61,ph:88,top:[0.08,0.08,0.08,0.08,0.091,0.091,0.091,0.091]},sdbd:{pw:81,ph:89,top:[0.101,0.101,0.112,0.101,0.112,0.112,0.112,0.112]}},
};
// Three lists, one a role: coordinators (boss), workers (crew) and the script drivers' people (drv) — a driver is no
// session, so it is drawn from its own list, else from the workers' when that list is empty.
const CH_BOSS = ['kaede', 'yuki'], CH_CREW = ['ren', 'hina'], CH_DRV = ['nova'];
const chList = r => r === 'boss' ? CH_BOSS : r === 'driver' ? CH_DRV : CH_CREW;
const chRoleOf = c => c?.driver ? 'driver' : c?.boss ? 'boss' : 'crew';  // a chars.json entry's or meta's role
const chListed = who => [CH_BOSS, CH_CREW, CH_DRV].find(l => l.includes(who));
// More people without a deploy: chars/chars.json (the R2 bucket behind functions/chars, written by
// scripts/char-publish.py) is { chars: { <who>: { name, look, boss, v, art: { full, bust, sd, sdb } } } }, the strips
// beside it. Read on load and again with every build check (each minute, and when the page comes back), so a person
// put up — from the 「캐릭터」 tab's 「새 캐릭터」 or by hand — shows without a reload; v goes on their picture URLs, so a
// redrawn one shows too (driver: true puts them with the script drivers). meta: { <who>: { name, look, boss, driver } }
// lays the tab's changes over a built-in person. Each read
// starts again from the built-in people, so a person taken down leaves. Added people join the lists after the built-in
// ones, so a session already drawn may change hands once. hidden: [<who>] lists built-in people
// deleted for good from the tab (char-publish.py --remove); they leave the lists, but never the last coordinator or
// worker (the drivers' list may empty).
let chSeen = '', chBase = null;
// Move a person to the list of a role (boss, crew, driver), never emptying the coordinators or the workers.
function chRole(who, role) {
  const from = chListed(who), to = chList(role);
  if (from && from !== to && (from === CH_DRV || from.length > 1)) { from.splice(from.indexOf(who), 1); to.push(who); }
}
const chVer = {}, chR2 = new Set(), chHidden = new Set();  // chR2: everyone chars.json lists; chHidden: built-ins taken down
async function chLoad() {
  let t, j;
  // No chars.json (a server without the R2 Function, like dev-frontend.py offline) is no roster: nothing is kept from
  // the built-in people alone, or every new session would be pinned to them for good.
  try { const r = await fetch('chars/chars.json', { cache: 'no-cache' }); if (!r.ok) return; t = await r.text(); j = JSON.parse(t); } catch { return; }
  if (t === chSeen) return;
  chSeen = t;
  chBase ||= { art: { ...CH_ART }, info: { ...CH_INFO }, boss: [...CH_BOSS], crew: [...CH_CREW], drv: [...CH_DRV] };
  for (const k of Object.keys(CH_ART)) if (!(k in chBase.art)) { delete CH_ART[k]; delete CH_INFO[k]; }
  Object.assign(CH_ART, chBase.art); Object.assign(CH_INFO, chBase.info);
  CH_BOSS.splice(0, Infinity, ...chBase.boss); CH_CREW.splice(0, Infinity, ...chBase.crew); CH_DRV.splice(0, Infinity, ...chBase.drv);
  for (const k of Object.keys(chVer)) delete chVer[k];
  chR2.clear();
  for (const [who, c] of Object.entries(j?.chars || {})) {
    const n = c?.art?.full?.top?.length;
    if (!/^[a-z0-9-]+$/.test(who) || ![8, 32].includes(n) || !['bust', 'sd', 'sdb'].every(k => c.art[k]?.top?.length === n)) continue;
    // sdr, sdbr: the 「실행 중」 motion (8 frames a set), only when both are whole
    // sdd, sdbd: the 「완료」 motion (8 frames, set A)
    if (!['sdr', 'sdbr'].every(k => c.art[k]?.top?.length === n)) { delete c.art.sdr; delete c.art.sdbr; }
    if (!['sdd', 'sdbd'].every(k => c.art[k]?.top?.length === 8)) { delete c.art.sdd; delete c.art.sdbd; }
    CH_ART[who] = c.art;
    CH_INFO[who] = [String(c.name || who), String(c.look || '')];
    if (c.v) chVer[who] = String(c.v);
    chR2.add(who);
    if (!chListed(who)) chList(chRoleOf(c)).push(who);
    else chRole(who, chRoleOf(c));  // a built-in person redrawn from the tab (their entry carries the role)
  }
  // meta: a built-in person's name, look and role as changed in the tab (char-publish.py --meta)
  for (const [who, x] of Object.entries(j?.meta || {})) {
    if (!(who in chBase.art) || chR2.has(who)) continue;
    CH_INFO[who] = [String(x.name || CH_INFO[who][0]), String(x.look ?? CH_INFO[who][1])];
    chRole(who, chRoleOf(x));
  }
  chHidden.clear();
  for (const who of Array.isArray(j?.hidden) ? j.hidden : []) {
    const l = who in chBase.art && !chR2.has(who) && chListed(who);
    if (!l || l !== CH_DRV && l.length < 2) continue;
    l.splice(l.indexOf(who), 1);
    delete CH_ART[who]; delete CH_INFO[who];
    chHidden.add(who);
  }
  chReady = true;
  if (state) { chPin(state.all); chxMounted = false; render(); }
}
// 「캐릭터」 tab: a person switched off (false) is left out of the office; a list with everyone off keeps them all.
let chPool = {};
try { chPool = JSON.parse(localStorage.getItem('adash.chpool') || '{}'); } catch {}
const chIn = l => { const k = l.filter(w => chPool[w] !== false); return k.length ? k : l; };
// A session's person is kept in its server's metadata (prefs.json chars → s.char: { who, boss, pick }), so the office,
// the detail, the chat and every device draw the same one whichever copy of the session they hold. chPin runs over
// the snapshot after each refresh: a session without one is given the person its role's list (among the people
// switched on in the 「캐릭터」 tab) holds the fewest of (chLeast), and once kept it stays — a person switched off only
// steers new sessions; it is picked again when its person is gone (deleted for good), or, unless picked by hand, when its person
// is not in the list for its role (a session that became a coordinator takes a coordinator). Before chars.json is read nothing is kept (a person put up there would look
// gone), and a session nothing is kept for yet (a moment before the reply) shows the hash's pick. A pending terminal is
// pinned the same way, and its session takes its person over (chPend, and the server's carry_pending_chars).
// A person picked in a session's detail is kept the same way with pick.
// adash.chpick: picks this device kept before; sent up once, and the server's wins.
let chPick = {}, chReady = false;
try { chPick = JSON.parse(localStorage.getItem('adash.chpick') || '{}'); } catch {}
const chListOf = s => s.role === 'driver' && CH_DRV.length ? CH_DRV : isBoss(s) ? CH_BOSS : CH_CREW;
const chAuto = s => { const l = chIn(chListOf(s)); return l[chHash(s.id || s.path) % l.length]; };
// The fewest is counted over the sessions on show in Orca that keep a person (chCount: its own terminal, or its
// parent's — what inOrca says, read off the list since chPin runs before IX), so the sessions long ended don't weigh
// on the people who held them; a tie goes to the first from the hash's pick on, so devices pinning at once mostly agree.
const chOrca = list => { const f = new Set(list.filter(s => s.orca_focus).map(s => s.id)); return s => !!(s.orca_focus || f.has(s.parent)); };
const chCount = (list, on = chOrca(list)) => { const n = {}; for (const s of list) if (s.char?.who && on(s)) n[s.char.who] = (n[s.char.who] || 0) + 1; return n; };
function chLeast(s, cnt) {
  const l = chIn(chListOf(s)), h = chHash(s.id || s.path);
  let best = l[h % l.length];
  for (let i = 1; i < l.length; i++) { const w = l[(h + i) % l.length]; if ((cnt[w] || 0) < (cnt[best] || 0)) best = w; }
  return best;
}
// A copy without char (the detail read before the snapshot kept one) goes by the snapshot's copy of the session.
const chSnap = s => s.char ? s : state?.all?.find(x => x.path === s.path) || s;
const chFits = (who, boss) => (boss ? CH_BOSS : CH_CREW).includes(who);
const chWho = s => { const t = chSnap(s), c = t.char; return CH_ART[c?.who] && (c.pick || chFits(c.who, isBoss(t))) ? c.who : chAuto(t); };
const chSent = new Set();
// A pending agent (orca-terminal:<handle>, no transcript yet) is pinned like a session; the server hands its person to
// the session that claims the terminal. chPend (handle → who, the last pending picks seen) covers the snapshot where
// the session shows up before the server has done so, so the person never changes at the first prompt.
let chPend = {};
function chPin(list) {
  if (!chReady) return;
  const want = {}, on = chOrca(list), cnt = chCount(list.filter(s => CH_ART[s.char?.who] && (s.char.pick || chFits(s.char.who, isBoss(s)))), on);
  const pend = {};
  for (const s of list) {
    if (!s.path) continue;
    const c = s.char, old = chPick[s.id || s.path], boss = isBoss(s);
    let n = null;
    if (old && CH_ART[old] && !c?.pick) n = { who: old, boss, pick: true };
    else if (!c || !CH_ART[c.who] || !c.pick && !chFits(c.who, boss)) {
      const was = !c && chPend[s.orca_focus];
      n = { who: was && CH_ART[was] && chFits(was, boss) ? was : chLeast(s, cnt), boss, pick: false };
    }
    if (s.pending) pend[s.id] = (n || c)?.who;
    if (old) { delete chPick[s.id || s.path]; try { localStorage.setItem('adash.chpick', JSON.stringify(chPick)); } catch {} }
    if (!n || c && n.who === c.who && n.boss === c.boss && n.pick === c.pick) continue;
    s.char = n;
    if (!n.pick && on(s)) cnt[n.who] = (cnt[n.who] || 0) + 1;
    const key = JSON.stringify(n);
    if (chSent.has(s.path + key)) continue;
    chSent.add(s.path + key);
    (want[key] ||= []).push(s.path);
  }
  chPend = pend;
  for (const [key, ps] of Object.entries(want)) api.pref('char', ps, JSON.parse(key)).catch(() => {});
}
// Keep a person for one session by hand (who) or hand it back to the automatic pick (null), on this page at once.
function chSet(d, who) {
  const t = state?.all?.find(x => x.path === d.path) || d, boss = isBoss(t);
  const n = { who: who || chLeast(t, chCount((state?.all || []).filter(x => x.path !== t.path))), boss, pick: !!who };
  for (const s of new Set([d, t])) s.char = n;
  chSent.add(d.path + JSON.stringify(n));
  api.pref('char', [d.path], n).catch(() => {});
}
const chMove = (st, s) => s.decision ? 'dec' : st;
const CH_POSE = { run: 1, bg: 2, wait: 0, stalled: 3, idle: 4, done: 5, dec: 6 };
// A picture's URL carries a version, or a browser keeps an old one: the custom domain hands chars/* out with a 4-hour
// cache whatever _headers says, so a redrawn built-in strip (8 frames → 32) was cut with the new CH_ART and broke. A
// person in chars.json goes by its v; a built-in file by its content hash, which deploy-frontend.sh writes in below
// (left empty locally, where the dev server sends no-store).
const CH_FILEV = /*@chars-v*/{}/*@*/;
const chV = (who, f) => chVer[who] ? '?v=' + chVer[who] : CH_FILEV[f] ? '?v=' + CH_FILEV[f] : '';
const chSrc = (who, fr) => { const f = `${who}-${fr}.webp`; return `chars/${f}${chV(who, f)}`; };
const chSd = fr => fr === 'bust' ? 'sdb' : 'sd', chSdSrc = (who, fr, mo = '') => { const f = `${who}-sd${fr === 'bust' ? '-bust' : ''}${mo}.png`; return `chars/${f}${chV(who, f)}`; };
// Only a running person changes action: of four sets one shows at random, picked again every CH_ACT_T seconds (offset
// per person, so a room does not change at once). Every other state keeps set A, so a still state always looks the same.
// The same id, pose and time give the same pick on every render and device. A person drawn with the run motion (sdr,
// sdbr: 8 frames a set, scripts/char-gen.sh run) loops it, CH_RUN_MS a frame — working, a pause to think, back to work —
// four times a slot, so a set changes only at a loop's end. One drawn with the done motion (sdd, sdbd: 8 frames of set A,
// char-gen.sh done) loops that while done, calmer: CH_DONE_MS, the peace sign held long between small changes.
const CH_RUN_MS = [700, 400, 400, 400, 1100, 800, 450, 750], CH_RUN_LOOP = CH_RUN_MS.reduce((a, b) => a + b);
const CH_LOOP = { run: ['r', '-run', CH_RUN_MS], done: ['d', '-done', [1000, 500, 600, 600, 700, 600, 400, 600]] };
const CH_ACT_T = 4 * CH_RUN_LOOP / 1000, chSets = who => CH_ART[who].full.top.length / 8;
const chMix = n => { n = Math.imul(n ^ n >>> 16, 0x45d9f3b); n = Math.imul(n ^ n >>> 16, 0x45d9f3b); return (n ^ n >>> 16) >>> 0; };
function chAct(id, mv, sets, t) {  // → [set now, set of the slot before, seconds into this slot]
  if (sets < 2 || mv !== 'run') return [0, 0, CH_ACT_T];
  const h = chHash(id), u = t + h % 1000 / 1000 * CH_ACT_T, k = Math.floor(u / CH_ACT_T), pick = k => chMix(h + chHash(mv) + k * 7919) % sets;
  return [pick(k), pick(k - 1), u - k * CH_ACT_T];
}
const chFrameOf = (who, id, mv) => (CH_POSE[mv] ?? 0) + 8 * chAct(id, mv, chSets(who), Date.now() / 1000)[0];
const chMotion = matchMedia('(prefers-reduced-motion: reduce)');
// the motion strip of this pose (sdr, sdbr, sdd, sdbd), when there is one
const chLoopArt = (who, fr, mv) => CH_LOOP[mv] && CH_ART[who][chSd(fr) + CH_LOOP[mv][0]];
function chLoopFrame(id, mv, sets) {  // → the motion strip's frame now: the slot's set (run), and the frame by the time
  const ms0 = CH_LOOP[mv][2], loop = ms0.reduce((a, b) => a + b), [si, , into] = chAct(id, mv, sets, Date.now() / 1000);
  let k = 0, ms = chMotion.matches ? 0 : mv === 'run' ? into * 1000 % loop : (Date.now() + chHash(id)) % loop;  // done: offset per person
  while (k < 7 && ms >= ms0[k]) ms -= ms0[k++];
  return 8 * si + k;
}
function chFig(st, s, small) {  // small: the session detail's header (1.5× pixels on a 2× screen)
  const who = chWho(s), mv = chMove(st, s), f = chFrameOf(who, s.id || s.path, mv), n = chSets(who) * 8;
  const x = small ? (devicePixelRatio >= 2 ? 1.5 : 1) : 2;
  // the SD pixel sprite at a whole 2× (in the detail 1.5×, a whole 3 device pixels on a 2× screen), so every
  // sprite pixel is a crisp block
  const sd = CH_ART[who][chSd(charFrame)], pw = sd.pw * x, ph = sd.ph * x, lp = chLoopArt(who, charFrame, mv);
  const k = lp ? chLoopFrame(s.id || s.path, mv, chSets(who)) : f, src = chSdSrc(who, charFrame, lp ? CH_LOOP[mv][1] : '');
  return `<span class="ch-fig fig-ai" style="width:${pw}px;height:${ph}px;background-image:url(${src});background-size:${pw * (lp ? lp.top.length : n)}px ${ph}px;background-position:${-k * pw}px 0" data-who="${who}" data-mv="${mv}" data-pw="${pw}"${lp ? ' data-loop=""' : ''} aria-hidden="true"></span>`;
}
// Only sprites in the viewport tick. An office may contain hundreds of people outside its pan/zoom frame.
const chSprites = new Set(), chVisibleSprites = new Set();
const chSpriteObserver = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting) chVisibleSprites.add(target); else chVisibleSprites.delete(target);
    target.classList.toggle('ch-away', !isIntersecting);
  }
});
function chWatchSprites() {
  for (const n of chSprites) if (!n.isConnected) { chSpriteObserver.unobserve(n); chSprites.delete(n); chVisibleSprites.delete(n); }
  document.querySelectorAll('.fig-ai[data-mv]').forEach(n => {
    if (chSprites.has(n)) return;
    chSprites.add(n); chSpriteObserver.observe(n);
  });
}
// A sprite whose slot has passed shows its new set, and the run motion its next frame.
setInterval(() => {
  if (document.hidden || chMotion.matches || chPts.size) return;
  chVisibleSprites.forEach(n => {
    if (!n.isConnected) { chVisibleSprites.delete(n); return; }
    const who = n.dataset.who, id = n.closest('.ch')?.dataset.id || who;
    if (!CH_ART[who]) return;
    const p = `${-('loop' in n.dataset ? chLoopFrame(id, n.dataset.mv, chSets(who)) : chFrameOf(who, id, n.dataset.mv)) * n.dataset.pw}px 0px`;
    if (n.style.backgroundPosition !== p) n.style.backgroundPosition = p;
  });
}, 100);

// The room's wall: shaded decorations in a row (hidden past what the width holds — chLayout).
const WALL = {
  window: () => `<svg viewBox="0 0 60 52" width="60" height="52"><rect class="w3-frame" x="2" y="2" width="56" height="42" rx="3"/><rect class="w3-sky" x="6" y="6" width="22" height="34"/><rect class="w3-sky" x="32" y="6" width="22" height="34"/>
    <ellipse class="w3-cloud" cx="16" cy="16" rx="7" ry="3"/><ellipse class="w3-cloud" cx="21" cy="14" rx="4.6" ry="3.4"/><ellipse class="w3-cloud" cx="44" cy="26" rx="6" ry="2.4"/><path class="w3-glint" d="M10 36L22 10M36 36L44 18"/><rect class="w3-sill" x="0" y="44" width="60" height="5" rx="1.6"/></svg>`,
  shelf: () => `<svg viewBox="0 0 70 52" width="70" height="52"><path class="w3-board" d="M2 22h66v4H2zM2 46h66v4H2z"/><path class="w3-book a" d="M6 6h6v16H6zM40 32h6v14h-6z"/><path class="w3-book b" d="M13 9h5v13h-5zM47 30h5v16h-5z"/>
    <path class="w3-book c" d="M19 4h7v18h-7zM8 34h7v12H8z"/><path class="w3-book d" d="M27 12l5-1 3 11h-5zM16 36h6v10h-6z"/><path class="w3-pot" d="M54 14h10l-1.4 8h-7.2z"/><path class="w3-leaf" d="M59 14C55 12 54 7 56 4C58 6 59 9 59 14zM59 14C60 9 62 6 66 5C66 9 63 13 59 14z"/></svg>`,
  clock: () => { const d = new Date(), hr = (d.getHours() % 12 + d.getMinutes() / 60) * 30, mn = d.getMinutes() * 6;
    return `<svg viewBox="0 0 34 52" width="34" height="52"><circle class="w3-rim" cx="17" cy="20" r="14"/><circle class="w3-face" cx="17" cy="20" r="11.4"/><path class="w3-tick" d="M17 10.6v2M17 27.4v2M7.6 20h2M24.4 20h2"/>
      <path class="w3-hand" d="M17 20v-6" transform="rotate(${hr} 17 20)"/><path class="w3-hand thin" d="M17 20v-8.4" transform="rotate(${mn} 17 20)"/><circle class="w3-pin" cx="17" cy="20" r="1.4"/></svg>`; },
  poster: () => `<svg viewBox="0 0 42 52" width="42" height="52"><rect class="w3-frame dark" x="2" y="3" width="38" height="44" rx="1.6"/><rect class="w3-art" x="5" y="6" width="32" height="38"/><circle class="w3-sun" cx="28" cy="16" r="4.4"/>
    <path class="w3-hill" d="M5 44V33l9-10 7 7 6-5 10 10v9z"/><path class="w3-hill2" d="M5 44v-5l10-7 10 7 12-4v9z"/></svg>`,
  board: () => `<svg viewBox="0 0 74 52" width="74" height="52"><rect class="w3-frame" x="1" y="3" width="72" height="42" rx="2"/><rect class="w3-white" x="4" y="6" width="66" height="36"/><path class="w3-pen a" d="M9 13h22M9 19h16M9 25h20"/>
    <path class="w3-pen b" d="M36 30l6-8 6 5 7-11"/><rect class="w3-note a" x="54" y="9" width="11" height="10" transform="rotate(4 59 14)"/><rect class="w3-note b" x="12" y="31" width="10" height="9" transform="rotate(-5 17 35)"/><rect class="w3-tray" x="20" y="44" width="34" height="3" rx="1"/></svg>`,
};
const WALL_ORDER = ['window', 'shelf', 'window', 'clock', 'poster', 'window', 'board', 'shelf', 'window', 'poster', 'clock', 'window'];
const wallHtml = (key, order = WALL_ORDER) => { const k = chHash(key) % order.length;
  return `<div class="room-wall" aria-hidden="true">${[...order.slice(k), ...order.slice(0, k)].map(w => `<span class="wall-item">${WALL[w]()}</span>`).join('')}</div>`; };

// A bubble's text: home and long paths cut to their last two parts (~/…/a/b), a break allowed after each slash, at most
// 60 characters.
const sayWrap = t => esc(cut(t.replace(/(^|[\s'"=])(\/Users\/[^/\s]+|~)?((?:\/[^/\s]+){3,})/g, (m, pre, home, rest) => `${pre}${home ? '~' : ''}/…${rest.split('/').slice(-2).map(x => '/' + x).join('')}`), 60)).replace(/\//g, '/<wbr>');
function charHtml(s) {
  if (s.drv) return drvCharHtml(s);
  const a = agg(s), st = subBg(s, a, status(s)), la = s.last_action, subs = a.subs.filter(x => x.live).length, m = `var(--m-${modelKey(s.model)})`;
  // 입력 대기 is not the user's to do: no bubble (it would read as a call for attention)
  const say = s.decision ? '결정을 기다려요' : st === 'wait' ? '' : st === 'run' && la ? la.text : ST_LABEL[st] + (st === 'run' ? '' : ' · ' + ago(s.last_ts));
  // 「유휴 · 8시간 전」 breaks only at its dot; an action's text gets short paths that break at their slashes
  const sayHtml = !say ? '' : st !== 'run' || s.decision || !la ? say.split(' · ').map(x => `<span class="nw">${esc(x)}</span>`).join(' · ') : sayWrap(say);
  const sign = s.decision ? '?' : CH_SIGN[st];
  const role = s.role === 'coordinator' ? '코디네이터' : isSubCoord(s) ? '하위 코디네이터' : ROLE[s.role] || '단독';
  const fam = chFam.get(s.path), wp = s.own_handle ? workerPlan(s.own_handle, delegatedOf(s)) : null;
  return `<button type="button" class="ch st-${st}${s.decision ? ' dec' : ''}" data-path="${esc(s.path)}" data-id="${esc(s.id || s.path)}"${fam ? ` data-fam="${esc(fam.keys.join(' '))}"` : ''}
      style="--c:${st === 'stalled' ? `color-mix(in srgb, ${m} 35%, var(--muted))` : m}"
      title="${esc(`${nameOf(s)} · ${ST_LABEL[st]}${la ? '\n' + la.text : ''}\n끌어서 옮기기`)}" aria-label="${esc(`${nameOf(s)}: ${ST_LABEL[st]}${s.decision ? ', 결정 대기' : ''}. 방향키로 옮김`)}">
    <span class="ch-say"${say ? '' : ' hidden'}><span>${sign ? `<b>${sign}</b>` : ''}${sayHtml}</span></span>
    ${chFig(st, s)}
    <span class="ch-tag"><span class="ch-name"><i class="ch-dot" title="${ST_LABEL[st]}"></i><span class="ch-nm">${esc(nameOf(s))}</span></span>
      <span class="ch-meta">${role} · ${esc(modelName(s.model))}${subs ? ` · 서브 ${subs}` : ''}</span>${famChips(s)}${wp ? wpMini(wp, planExtra(s)) : ''}</span>${srvBadge(s)}
  </button>`;
}
// Script drivers on show sit in the office too, as the drivers' person (CH_DRV): one a driver terminal, in the room of
// the worktree it drives (drvPlace, else its family's) and in the team of the coordinator that opened it. Its state is
// its workers' (drvSt), its bubble the tasks it has done and the workers it runs; a click opens its driver page.
function officeDrivers(fams) {
  const all = fs => fs.flatMap(f => [...famDrivers(f).map(d => ({ d, f })), ...all(f.subs)]);
  return all(fams).filter(({ d }) => liveDrv(d)).map(({ d, f }) => {
    const c = f.coord || f.members[0];
    return { id: 'drv-' + d.handle, path: 'drv:' + d.handle, role: 'driver', drv: d, owner: f.coord, title: d.title, state: drvSt(d),
      server: c?.server, place: drvPlace(d.handle) || c?.place, started: c?.started };
  });
}
function drvCharHtml(s) {
  const d = s.drv, st = s.state, run = d.runs[0], wp = workerPlan(null, [d.handle]), t = termOwner(d.handle).t, fam = chFam.get(s.path);
  const nr = d.workers.filter(w => status(w) === 'run').length;
  const say = ['run', 'bg'].includes(st) ? [wp && `태스크 ${wp.done}/${wp.total}`, nr && `워커 ${nr}명 실행 중`].filter(Boolean) : [ST_LABEL[st]];
  const go = drvHref(d.handle);
  const meta = ['스크립트 드라이버', d.drove?.join('·'), t && !t.connected && '연결 끊김'].filter(Boolean).join(' · ');
  return `<button type="button" class="ch drv st-${st}" data-path="${esc(s.path)}" data-id="${esc(s.id)}" data-go="${esc(go)}"${fam ? ` data-fam="${esc(fam.keys.join(' '))}"` : ''} style="--c:var(--accent)"
      title="${esc(`⚙ ${d.title} · 스크립트 드라이버 · ${ST_LABEL[st]}${run ? '\nRun ' + run.objective : ''}\n누르면 드라이버 상세 화면으로`)}" aria-label="${esc(`스크립트 드라이버 ${d.title}: ${ST_LABEL[st]}`)}">
    <span class="ch-say"${say.length ? '' : ' hidden'}><span>${CH_SIGN[st] ? `<b>${CH_SIGN[st]}</b>` : ''}${say.map(x => `<span class="nw">${esc(x)}</span>`).join(' · ')}</span></span>
    ${chFig(st, s)}
    <span class="ch-tag"><span class="ch-name"><i class="ch-dot" title="${ST_LABEL[st]}"></i><span class="ch-nm">⚙ ${esc(d.title)}</span></span>
      <span class="ch-meta">${esc(meta)}</span>${famChips(s)}${wp ? wpMini(wp, planExtra(s.owner, d.handle)) : ''}</span>${srvBadge(s)}
  </button>`;
}
// Session detail: the same person as in the office, in the same pose, beside the title — continuity from the office.
// A click opens the picker (chPicker): any person, coordinator or worker, or back to the hash (자동).
const chShown = () => charMode;
let chPickOpen = false;
const chName = w => CH_INFO[w]?.[0] || w;
function chHero(d) {
  const st = subBg(d, agg(d), status(d)), who = chWho(d), k = d.id || d.path, pick = d.char?.pick;
  return `<button type="button" class="ch d-ch st-${st}${d.decision ? ' dec' : ''}" id="d-ch" data-id="${esc(k)}" aria-expanded="${chPickOpen}" aria-controls="d-chpick"
      title="${esc(chName(who))} · 눌러서 캐릭터 바꾸기" aria-label="${esc(`캐릭터 ${chName(who)}${pick ? ' (직접 고름)' : ''}. 눌러서 바꾸기`)}">
    ${chFig(st, d, true)}<span class="ch-name">${esc(chName(who))}${pick ? ' ✎' : ''}</span></button>`;
}
function chPicker(d) {
  const cur = chWho(d), auto = !d.char?.pick;
  const one = w => { const a = CH_ART[w].sdb;
    return `<button type="button" class="d-chopt${w === cur ? ' on' : ''}" data-pick="${w}" aria-pressed="${w === cur}" title="${esc(CH_INFO[w]?.[1] || '')}">
      <span class="d-chspr" style="width:${a.pw}px;height:${a.ph}px;background-image:url(${chSdSrc(w, 'bust')});background-size:${a.pw * a.top.length}px ${a.ph}px"></span>${esc(chName(w))}</button>`; };
  return `<div class="box d-chpick" id="d-chpick"><div class="d-chpick-h"><b>캐릭터 고르기</b><span class="st">사무실·대화·다른 기기에서도 이 사람으로 보입니다</span>
      <button type="button" class="act" data-pick=""${auto ? ' disabled' : ''}>${auto ? '자동 배정 중' : '자동으로 되돌리기'}</button></div>
    <div class="d-chgrp" role="group" aria-label="코디네이터"><span class="st">코디네이터</span>${CH_BOSS.map(one).join('')}</div>
    <div class="d-chgrp" role="group" aria-label="워커"><span class="st">워커</span>${CH_CREW.map(one).join('')}</div>
    ${CH_DRV.length ? `<div class="d-chgrp" role="group" aria-label="드라이버"><span class="st">드라이버</span>${CH_DRV.map(one).join('')}</div>` : ''}</div>`;
}
const chSt = m => m.drv ? m.state : subBg(m, agg(m), status(m));  // a person's state in the office (a driver: drvSt)
const roomCount = ms => { const n = k => ms.filter(m => k.includes(chSt(m))).length;
  return [['일하는 중', n(['run', 'bg'])], ['결정', ms.filter(m => m.decision).length], ['응답 없음', n(['stalled'])]].filter(([, c]) => c).map(([l, c]) => `${l} <b>${c}</b>`).concat(`전체 <b>${ms.length}</b>`).join(' · '); };
// A project's rooms share a look (projLook): the wall's tint, the floor (planks, stone, carpet or parquet — all quiet, no checks) and the set of
// decorations on the wall, each room turning the set by its own key — so rooms of one project read as one floor of the
// building, and the next project's as another.
const PROJ_HUE = [212, 24, 148, 282, 350, 48, 186, 318, 96, 252];
const PROJ_FLOOR = ['wood', 'stone', 'carpet', 'parquet'];
const PROJ_WALL = [
  ['window', 'shelf', 'window', 'clock', 'poster', 'window', 'board', 'shelf', 'window', 'poster', 'clock', 'window'],
  ['board', 'window', 'clock', 'board', 'window', 'shelf', 'board', 'window', 'clock', 'window'],
  ['shelf', 'poster', 'window', 'shelf', 'clock', 'poster', 'window', 'shelf', 'poster', 'window'],
  ['poster', 'window', 'poster', 'clock', 'window', 'board', 'poster', 'window', 'shelf', 'window'],
];
const projLook = proj => { if (!proj) return null; const h = chHash(proj);
  return { hue: PROJ_HUE[h % PROJ_HUE.length], floor: PROJ_FLOOR[(h >>> 4) % PROJ_FLOOR.length], wall: PROJ_WALL[(h >>> 8) % PROJ_WALL.length] }; };
const roomBox = (title, key, ms, extra = '', proj = '') => { const lk = projLook(proj);
  return `<section class="box room${lk ? ` fl-${lk.floor}` : ''}" data-room="${esc(key)}"${lk ? ` style="--rh:${lk.hue}"` : ''}><div class="room-h"><b>${title}</b>${extra}<span class="room-n">${roomCount(ms)}</span></div>
    <div class="room-floor">${wallHtml(key, lk?.wall)}${ms.map(charHtml).join('')}</div></section>`; };
// One room per worktree (wtKey): everyone on show sits where they run, so a coordinator and the workers it sent to other
// worktrees sit in different rooms. Each coordinator with workers on show leads a team with its own colour and name
// (chFam, FAM_TEAM, teamName): its people wear a chip in that colour — the coordinator 「★ QA-123 로그인 오류 팀 팀장 · N명」, a worker 「◆ QA-123 로그인 오류 팀」,
// the coordinator's title and room in the tooltip — and chLinks draws a line in that colour from the coordinator to
// each worker in another room. Rooms a family spans are laid out together, the room with a top
// coordinator first.
// A family is a team: its colour and a short name from its ticket and work (teamName), rather than a long session title.
const FAM_TEAM = [[212, '파도'], [24, '노을'], [148, '숲'], [282, '라벤더'], [350, '장미'], [48, '햇살'], [186, '호수'], [318, '벚꽃'], [96, '새싹'], [252, '밤하늘']];
// The team's name says what it works on: the ticket key (the QA driver's ticket, else a key in the coordinator's title,
// worktree or branch) and the work — the ticket's summary, else the coordinator's title with the key taken out. A
// coordinator with neither keeps the colour's name (파도팀).
const TICKET_RE = /[A-Z][A-Z0-9]+-\d+/;
function teamName(c, qh, fallback) {
  const qa = qaOf(c, qh), p = c.place || {};
  const key = qa?.t.key || [c.title, p.worktree, p.branch].map(x => String(x || '').match(TICKET_RE)?.[0]).find(Boolean) || '';
  const work = (qa?.t.summary || (c.title !== c.id?.slice(0, 8) && nameOf(c)) || '').replace(new RegExp(`\\[?${key || '\\b\\B'}\\]?[\\s:·-]*`, 'g'), '').replace(/\s+/g, ' ').trim();
  return key || work ? `${key}${key && work ? ' ' : ''}${cut(work, 18)} 팀` : fallback;
}
let chFam = new Map(), chLinkList = [];
let famShown = new Set(), famSlot = new Map();  // coordinator path → its colour slot in FAM_TEAM, kept across renders and reloads
try { famSlot = new Map(JSON.parse(localStorage.getItem('adash.famslot')) || []); } catch {}
const roomName = p => p?.worktree || p?.project || '위치 미상';
function officeRooms(people) {
  const up = coordOf(families().fams), by = new Map(), on = new Set(people.map(s => s.path)), fams = new Map(), pairs = [];
  for (const s of people) { const k = wtKey(s); (by.get(k) || by.set(k, []).get(k)).push(s); }
  for (const s of people) {
    const c = s.drv ? s.owner : up.get(s.path)?.coord;
    if (!c || !on.has(c.path)) continue;
    (fams.get(c.path) || fams.set(c.path, { c, ws: [] }).get(c.path)).ws.push(s);
    if (wtKey(c) !== wtKey(s)) pairs.push([wtKey(c), wtKey(s)]);
  }
  // a family keeps the colour it first got (famSlot): a newcomer takes the lowest colour no team on show wears, so
  // teams ending or coming back never shift the others' colours
  chFam = new Map(); chLinkList = [];
  needReviews();  // the QA driver's tickets name the teams
  const qh = qaHandles(), taken = new Map(), byAge = [...fams.values()].sort((x, y) => byStart(x.c, y.c));
  // teams already on show keep theirs first; one coming back whose colour went to another meanwhile gets a free one
  const used = new Set();
  const keep = f => famShown.has(f.c.path) * 2 + famSlot.has(f.c.path);
  for (const f of [...byAge].sort((x, y) => keep(y) - keep(x))) {
    let n = famSlot.get(f.c.path);
    if (n == null || used.has(n)) { n = 0; while (used.has(n)) n++; famSlot.set(f.c.path, n); }
    used.add(n);
  }
  famShown = new Set(fams.keys());
  if (famSlot.size > 200) for (const p of [...famSlot.keys()].slice(0, famSlot.size - 200)) if (!fams.has(p)) famSlot.delete(p);
  try { localStorage.setItem('adash.famslot', JSON.stringify([...famSlot])); } catch {}
  byAge.forEach(f => {
    const i = famSlot.get(f.c.path), [hue, tn] = FAM_TEAM[i % FAM_TEAM.length], k = wtKey(f.c), away = f.ws.filter(w => wtKey(w) !== k);
    let team = teamName(f.c, qh, tn + '팀' + (i >= FAM_TEAM.length ? ' ' + (Math.floor(i / FAM_TEAM.length) + 1) : ''));
    const n = (taken.get(team) || 0) + 1;
    taken.set(team, n);
    if (n > 1) team += ' ' + n;
    const cm = chFam.get(f.c.path) || {};
    chFam.set(f.c.path, { ...cm, hue: cm.hue ?? hue, keys: [...(cm.keys || []), f.c.path], boss: { hue, team, n: f.ws.filter(w => !w.drv).length, away: away.length } });
    for (const w of f.ws) {
      const wm = chFam.get(w.path) || {};
      chFam.set(w.path, { ...wm, hue, keys: [f.c.path, ...(wm.keys || [])], of: { c: f.c, hue, team, room: wtKey(w) !== k ? roomName(f.c.place) : '' } });
    }
    away.forEach(w => chLinkList.push({ from: f.c.path, to: w.path, hue, fam: f.c.path, team, name: nameOf(f.c) }));
  });
  // linked rooms form groups (union-find); groups by their most urgent person, a lone room after the linked ones
  const root = new Map([...by.keys()].map(k => [k, k])), find = k => root.get(k) === k ? k : find(root.get(k));
  for (const [x, y] of pairs) root.set(find(x), find(y));
  const rank = k => Math.min(...by.get(k).map(sessRank)), lead = k => by.get(k).some(m => m.role === 'coordinator');
  const late = k => by.get(k).map(m => m.started || '').sort().pop() || '';
  const groups = new Map();
  for (const k of by.keys()) (groups.get(find(k)) || groups.set(find(k), []).get(find(k))).push(k);
  const order = [...groups.values()].map(ks => ks.sort((x, y) => lead(y) - lead(x) || rank(x) - rank(y) || late(y).localeCompare(late(x))))
    .sort((x, y) => (y.length > 1) - (x.length > 1) || Math.min(...x.map(rank)) - Math.min(...y.map(rank)) || late(y[0]).localeCompare(late(x[0]))).flat();
  // the server goes with each room, so renderOffice can put each server's rooms in its own company
  return order.map(k => {
    const ms = by.get(k).sort((x, y) => isBoss(y) - isBoss(x) || sessRank(x) - sessRank(y) || byStart(x, y)), p = ms.find(m => m.place)?.place, name = roomName(p);
    return { srv: ms[0].server || '', proj: p?.project || '', ms, html: roomBox(`<span title="${esc(placeLabel(p))}">▣ ${esc(name)}</span>`, k, ms, p?.project && p.project !== name ? `<span class="st">${esc(p.project)}</span>` : '', p?.project) };
  });
}
// A person's family chips (charHtml): as a coordinator, then as a worker (a sub-coordinator wears both).
function famChips(s) {
  const m = chFam.get(s.path);
  if (!m) return '';
  const chip = (hue, txt, tip) => `<span class="ch-fam" style="--fh:${hue}" title="${esc(tip)}">${txt}</span>`;
  return (m.boss ? chip(m.boss.hue, `★ ${m.boss.team}<span class="ch-far-x"> 팀장 · ${m.boss.n}명</span>`, `${m.boss.team} 팀장 — 이 코디네이터의 워커 ${m.boss.n}명${m.boss.away ? `, 그중 ${m.boss.away}명은 다른 워크트리 방 (선으로 이어짐)` : ''}`) : '')
    + (m.of ? chip(m.of.hue, `◆ ${m.of.team}`, `${m.of.team} 팀원 — 팀장(코디네이터) ${nameOf(m.of.c)}${m.of.room ? `, ▣ ${m.of.room} 방` : ', 같은 방'}`) : '');
}
// The family lines, over the plane: a dotted thread in the family's colour from the coordinator's side to the side of
// each of its workers in another room (the sides facing each other, at the waist, clear of bubbles and name tags),
// sagging a little across the corridor, a dot at each end and, at the bottom of the first thread of each family, the
// team's name. It is redrawn after each layout.
function chLinks() {
  const w = $('#view .ch-world');
  if (!w) return;
  w.querySelectorAll('.ch-links, .ch-link-tag').forEach(x => x.remove());
  if (!chLinkList.length) return;
  const wr = w.getBoundingClientRect(), z = wr.width / w.offsetWidth || 1;
  const fig = path => { const f = w.querySelector(`.ch[data-path="${CSS.escape(path)}"] .ch-fig`); if (!f) return null; const r = f.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - wr.left) / z, y: (r.top + r.height * .62 - wr.top) / z, hw: r.width / z * .36 }; };
  const side = (p, toward) => ({ x: p.x + Math.sign(toward - p.x || 1) * p.hw, y: p.y });
  let svg = '', tags = '';
  const named = new Set();
  for (const l of chLinkList) {
    const a = fig(l.from), b = fig(l.to);
    if (!a || !b) continue;
    const A = side(a, b.x), B = side(b, a.x);
    const sag = Math.min(60, 16 + Math.hypot(B.x - A.x, B.y - A.y) * .06), low = Math.max(A.y, B.y) + sag;
    const d = `M${A.x} ${A.y}C${A.x + (B.x - A.x) * .3} ${low} ${B.x - (B.x - A.x) * .3} ${low} ${B.x} ${B.y}`;
    svg += `<g class="ch-link" data-fam="${esc(l.fam)}" style="--fh:${l.hue}"><path d="${d}"/><circle class="boss" cx="${A.x}" cy="${A.y}" r="4"/><circle cx="${B.x}" cy="${B.y}" r="4"/></g>`;
    if (!named.has(l.fam)) {
      named.add(l.fam);
      tags += `<span class="ch-link-tag" data-fam="${esc(l.fam)}" style="--fh:${l.hue};left:${(A.x + B.x) / 2}px;top:${(A.y + B.y) / 8 + low * .75}px" title="${esc(`${l.team} — 팀장 ${l.name}`)}">${esc(l.team)}</span>`;
    }
  }
  if (svg) w.insertAdjacentHTML('beforeend', `<svg class="ch-links" width="${w.offsetWidth}" height="${w.offsetHeight}" aria-hidden="true">${svg}</svg>${tags}`);
  chHot(w.dataset.hot);
}
// Pointing at (or focusing) a person shows their team's lines — hidden otherwise — and fades everyone else.
function chHot(fam) {
  const w = $('#view .ch-world');
  if (!w) return;
  if (fam) w.dataset.hot = fam; else delete w.dataset.hot;
  w.classList.toggle('fam-hot', !!fam);
  w.querySelectorAll('.ch-link, .ch-link-tag, .ch[data-fam]').forEach(x => x.classList.toggle('fam-on', !!fam && x.dataset.fam.split(' ').includes(fam)));
}

// Places: everyone sits on the room's grid, in order. Places once moved by hand (adash.chpos) are dropped.
try { localStorage.removeItem('adash.chpos'); } catch {}
let chStale = false;  // a live update during a pan waits for the release
const CH_GAP = 6;
function chLayout() {
  $('#view').querySelectorAll('.room-floor').forEach(fl => {
    const us = [...fl.querySelectorAll('.ch')], W = fl.clientWidth;
    fl.querySelectorAll('.wall-item').forEach((it, i) => it.hidden = i >= Math.max(2, Math.floor(W / 130)));
    if (!us.length) return;
    // the first row's bubbles sit on the lower wall, below its decorations
    // grown labels (chApply's --lz) reach past a person's box: the bubble up, the name plate down. A row is as tall as
    // its tallest person (one with two family chips stands taller than one with none), so no name plate runs under
    // the row below.
    const hOf = u => u.offsetHeight + (chLz - 1) * ((u.querySelector('.ch-tag')?.offsetHeight || 0) + (u.querySelector('.ch-say')?.offsetHeight || 0));
    const uw = us[0].offsetWidth, cols = Math.max(1, Math.floor(W / uw)), slot = W / cols, top = parseFloat(getComputedStyle(fl).getPropertyValue('--wall-h')) - 54;
    const rowY = [top];
    us.forEach((u, i) => { const r = Math.floor(i / cols); rowY[r + 1] = Math.max(rowY[r + 1] || 0, rowY[r] + hOf(u) + CH_GAP); });
    us.forEach((u, i) => chPlace(u, slot * (i % cols) + (slot - uw) / 2, rowY[Math.floor(i / cols)]));
    fl.style.height = rowY[rowY.length - 1] + CH_GAP + 'px';
  });
  chLinks();
}
const chPlace = (u, x, y) => { u.style.left = x + 'px'; u.style.top = y + 'px'; u.style.zIndex = 10 + Math.round(y); };
function chBind(us = $('#view').querySelectorAll('.ch')) {  // us: the people put in anew by chPatch
  chWatchSprites();
  us.forEach(u => {
    u.onclick = () => {
      if (Date.now() - chPanAt < 400) return;
      if (u.dataset.staff) { staffGo(u); return; }
      if ('go' in u.dataset) { if (u.dataset.go) location.hash = u.dataset.go; return; }  // a script driver
      openSession(u.dataset.path);
    };
    if (u.dataset.fam) { u.onpointerenter = u.onfocus = () => chHot(u.dataset.fam.split(' ').pop()); u.onpointerleave = u.onblur = () => chHot(null); }
    // a staff member turns to you at once, not at the next tick (:hover is not yet set inside pointerenter)
    if (u.dataset.staff) u.onpointerenter = u.onpointerleave = u.onfocus = u.onblur = () => setTimeout(() => staffTick([u]));
  });
  staffTick([...us].filter(u => u.dataset.staff));
}
addEventListener('resize', () => {
  if (!$('#view .office')) return;
  const v = $('#view .staff-village');  // turned between landscape and portrait: the village lies the other way
  if (v && (v.classList.contains('vl-wide') !== staffWide() || v.classList.contains('vl-tall') !== staffTall())) { renderOffice(); return; }
  chLayout(); staffBoardFit(); chApply();
});

// The office is a canvas: the rooms are laid out on one plane (.ch-world) inside a box that fills the screen below the
// header (.ch-canvas, no page scroll), moved by dragging the floor (one finger on touch), the wheel or trackpad, and
// zoomed with Ctrl/⌘ + wheel, a pinch or the − / + buttons. 「맞춤」 fits every room in view and keeps fitting as the
// office changes, until the view is moved by hand. The view is kept on this device (adash.chview).
// fitW: the zoom is 맞춤's, so the plane is no wider than the screen: it stays centred across, and the wheel, trackpad or a
// drag moves it only up and down — no sideways drift while reading down a tall office — until it is zoomed.
let chView = { x: 0, y: 0, z: 1, fit: true, fitW: true };
let chLz = 1;  // the label growth chLayout last spaced the rows for
try { chView = { ...chView, ...JSON.parse(localStorage.getItem('adash.chview') || '{}'), fit: true }; } catch {}  // a load opens fitted too
let chPanAt = 0, chSaveT;
const chViewSave = () => { clearTimeout(chSaveT); chSaveT = setTimeout(() => { try { localStorage.setItem('adash.chview', JSON.stringify(chView)); } catch {} }, 300); };
// the part of the canvas a fit fills: beside an open staff panel and clear of the bar floating on the bottom (or top)
function chFrame(cv) {
  const cw = cv.clientWidth, ch = cv.clientHeight;
  const dt = document.documentElement.dataset.dock === 'top' && $('ds-dock:not([open])')?.getBoundingClientRect();
  const top = dt ? Math.max(14, dt.bottom - cv.getBoundingClientRect().top + 8) : 14;
  const dk = document.documentElement.dataset.dock === 'bottom' && $('ds-dock:not([open])')?.getBoundingClientRect();
  const room = ch - top - (dk ? Math.max(8, cv.getBoundingClientRect().bottom - dk.top + 8) : 8);
  const pn = cv.querySelector('.ch-panel'), side = pn && cw > 700 ? pn.offsetWidth + 20 : 0;
  return { top, room, fw: cw - side };
}
function chApply() {
  const cv = $('#ch-canvas'), w = cv?.querySelector('.ch-world');
  if (!w) return;
  const ww = w.offsetWidth, wh = w.offsetHeight, { top, room, fw } = chFrame(cv);
  if (chView.fit) {
    let z = Math.min(1, (fw - 24) / ww, room / wh);
    if (z < .5) z = Math.min(1, (fw - 24) / ww);  // too small to read: fit the width and pan down instead
    chView.z = z; chView.fitW = true;
    chView.x = (fw - ww * z) / 2;
    chView.y = top + (wh * z < room ? (room - wh * z) / 2 : 0);
  }
  else if (chView.fitW) chView.x = (fw - ww * chView.z) / 2;
  // the office stays inside the frame: one smaller than it moves only within it, one larger only as far as its edges
  // (12px in from the sides), so no one is pushed off screen or left a strip of empty floor away
  const lim = (v, a, b) => Math.min(Math.max(a, b), Math.max(Math.min(a, b), v));
  chView.x = lim(chView.x, 12, fw - 12 - ww * chView.z);
  chView.y = lim(chView.y, top, top + room - wh * chView.z);
  w.style.transform = `translate(${chView.x}px, ${chView.y}px) scale(${chView.z})`;
  // the corridor floor moves and scales with the plane (the backdrop in app.css)
  cv.style.setProperty('--bx', chView.x + 'px'); cv.style.setProperty('--by', chView.y + 'px'); cv.style.setProperty('--bz', chView.z);
  // labels grow back as the view shrinks, so names and bubbles stay readable when zoomed out (up to 1.5×; .ch-far hides
  // the role line and the chips' counts). Rows open up to make room, so the layout is redone when the growth changes noticeably.
  const lz = Math.min(1.5, Math.max(1, .9 / chView.z));
  cv.style.setProperty('--lz', lz);
  cv.classList.toggle('ch-far', lz > 1.25);
  if (Math.abs(lz - chLz) > .1) { chLz = lz; chLayout(); }
  $('#k-zoom').textContent = Math.round(chView.z * 100) + '%';
  $('#zoom-btn').setAttribute('aria-pressed', chView.fit);
}
let chApplyRaf = 0;
function chQueueApply() {
  if (!chApplyRaf) chApplyRaf = requestAnimationFrame(() => { chApplyRaf = 0; chApply(); });
}
// zoom by k around a point of the canvas (px from its top left)
function chZoom(k, px, py) {
  const z = Math.min(2, Math.max(.25, chView.z * k)), f = z / chView.z;
  chView.x = px - (px - chView.x) * f; chView.y = py - (py - chView.y) * f; chView.z = z; chView.fit = chView.fitW = false;
  chQueueApply(); chViewSave();
}
function chFit() { chView.fit = true; }
// the canvas takes the screen below its top (to the very bottom on a phone or half folded, down to the bar's sheet
// when that is the lower half); the page itself does not scroll. It keeps to the viewport: when iOS lays an installed
// PWA out shorter than its screen (iPhone Duo sideways, now and then: 867×587 of 951×669), a box reaching past it is
// cut (#109), and a page taller than the viewport makes iOS change the viewport back and forth — the office and the
// bar blinked (#113, #114). The strip left below takes the corridor's colour (chTint).
function chSize() {
  const cv = $('#ch-canvas');
  if (!cv) return;
  // the canvas is fixed (app.css): it takes the view's place across and from the view's top to the viewport's bottom
  // (down to the bar's sheet when that is the lower half)
  const posture = document.documentElement.dataset.posture, sheet = posture === 'laptop' && $('ds-dock[open]');
  const v = $('#view').getBoundingClientRect(), bottom = sheet ? sheet.getBoundingClientRect().top - 7 : innerHeight;
  Object.assign(cv.style, { left: v.left + 'px', top: v.top + 'px', width: v.width + 'px', height: Math.max(240, bottom - v.top) + 'px' });
  staffBoardFit();
  chApply();
}
// the bar's zoom figure: pressed, 맞춤 (the view is zoomed by a pinch, Ctrl/⌘ + wheel or the trackpad; no buttons)
$('#zoom-btn').onclick = () => { if (!$('#ch-canvas')) return; chView.fit = true; chApply(); chViewSave(); };
const chPts = new Map();
document.addEventListener('pointerdown', e => {
  if (!e.target.closest?.('#ch-canvas') || e.target.closest('.ch-panel')) return;
  if (e.pointerType === 'mouse' && e.button) return;
  // a primary pointer comes down only when no other is down: any still held are ones whose release was lost
  if (e.isPrimary) chPts.clear();
  chPts.set(e.pointerId, [e.clientX, e.clientY]);
});
addEventListener('pointermove', e => {
  const p = chPts.get(e.pointerId);
  if (!p) return;
  const cv = $('#ch-canvas');
  if (!cv) return;
  if (chPts.size === 1) {
    const dx = e.clientX - p[0], dy = e.clientY - p[1];
    if (Math.abs(dx) + Math.abs(dy) > 2) chPanAt = Date.now();
    chView.x += dx; chView.y += dy; chView.fit = false;
    chQueueApply();
  } else if (chPts.size === 2) {  // pinch: zoom by the change of the fingers' distance, around their middle
    const r = cv.getBoundingClientRect();
    const [q] = [...chPts].filter(([id]) => id !== e.pointerId).map(([, v]) => v);
    const d0 = Math.hypot(p[0] - q[0], p[1] - q[1]), d1 = Math.hypot(e.clientX - q[0], e.clientY - q[1]);
    chPanAt = Date.now();
    if (d0 > 0) chZoom(d1 / d0, (e.clientX + q[0]) / 2 - r.left, (e.clientY + q[1]) / 2 - r.top);
  }
  p[0] = e.clientX; p[1] = e.clientY;
});
const chUp = e => {
  if (!chPts.delete(e.pointerId) || chPts.size) return;
  if (chApplyRaf) { cancelAnimationFrame(chApplyRaf); chApplyRaf = 0; chApply(); }
  chViewSave();
  if (chStale) { chStale = false; renderOffice(); }
};
addEventListener('pointerup', chUp); addEventListener('pointercancel', chUp);
// A release can be lost — a long press or a system gesture on touch, Ctrl+click's context menu, switching windows
// mid-drag — and a pointer left held kept every live update waiting (renderOffice) until the next release: the office
// stood still, its worker counts old. Leaving the window or opening a menu lets go of every pointer.
const chLetGo = () => { if (!chPts.size) return; chPts.clear(); chViewSave(); if (chStale) { chStale = false; renderOffice(); } };
addEventListener('blur', chLetGo); addEventListener('contextmenu', chLetGo);
document.addEventListener('visibilitychange', () => { if (document.hidden) chLetGo(); });
document.addEventListener('wheel', e => {
  const cv = e.target.closest?.('#ch-canvas');
  if (!cv || e.target.closest('.ch-panel')) return;  // the staff panel scrolls itself
  e.preventDefault();
  const r = cv.getBoundingClientRect(), u = e.deltaMode === 1 ? 16 : 1;
  if (e.ctrlKey || e.metaKey) return chZoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * u)) * .006), e.clientX - r.left, e.clientY - r.top);
  chView.x -= e.deltaX * u; chView.y -= e.deltaY * u; chView.fit = false;
  chApply(); chViewSave();
}, { passive: false });
addEventListener('resize', () => chSize());
// iOS can lay an installed PWA out shorter than its screen (app.css :root.ch-full). The strip below is not painted from
// the html background but takes the page's theme-color (#0f1215 in dark), so while the office fills the screen the
// theme-color is the corridor floor's colour and the office reaches the edge to the eye. theme.js sets it back to --bg
// on a theme change; this runs after it (a mutation callback) and puts the office's colour back.
const chTintCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const chTint = () => {
  const m = document.querySelector('meta[name=theme-color]'), root = document.documentElement;
  if (!m || !chTintCtx) return;
  const cs = getComputedStyle(root), c = root.classList.contains('ch-full') ? cs.backgroundColor : cs.getPropertyValue('--bg').trim();
  // as #rrggbb: the meta tag may not take color-mix() or color(srgb …)
  chTintCtx.clearRect(0, 0, 1, 1); chTintCtx.fillStyle = '#000'; chTintCtx.fillStyle = c; chTintCtx.fillRect(0, 0, 1, 1);
  const hex = '#' + [...chTintCtx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => v.toString(16).padStart(2, '0')).join('');
  if (m.content !== hex) m.content = hex;
};
new MutationObserver(chTint).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
// half folded or opened again: the office's width changed, so its rooms are laid out anew (after the bar's sheet has moved)
addEventListener('ds-posture', () => requestAnimationFrame(() => { if ($('#view .office')) renderOffice(); }));
// iOS: the on-screen keyboard pans the page up to the field, and closing it can leave the page there — the floating bar
// and the office then sit too high, and the office (its page cannot scroll) has no way back. Once the keyboard is gone,
// put the office back at the top and re-anchor the fixed layer elsewhere.
window.visualViewport?.addEventListener('resize', () => {
  if (document.activeElement?.matches('input, textarea, [contenteditable="true"]')) return;  // still typing
  if (document.documentElement.classList.contains('ch-full')) { if (scrollY || visualViewport.offsetTop) scrollTo(0, 0); chSize(); }
  else if (visualViewport.offsetTop) scrollTo(scrollX, scrollY);
});

// 운영실: on 홈 each screen of HUB is a staff member in a room of their own, furnished for the job — a name plate, the
// wall in the room's colour (--sh, a hue) with two decorations of the trade (STAFF_WALL, or the office's WALL) and a
// piece of furniture on the floor (STAFF_PROP). The bubble is the tile's rough figure, the state its tone (hot: busy,
// bad: stalled, else standing by); pressing them goes to that screen.
const calDots = () => [0, 1, 2, 3].flatMap(r => [0, 1, 2, 3, 4].map(c => `<rect x="${7 + c * 6.4}" y="${20 + r * 6.6}" width="3.6" height="3"/>`)).join('');
const STAFF_WALL = {
  calendar: () => `<svg viewBox="0 0 44 52" width="44" height="52"><rect class="w3-white w3-edge" x="3" y="7" width="38" height="41" rx="2.5"/><path class="w3-bad" d="M3 9.5A2.5 2.5 0 0 1 5.5 7h33A2.5 2.5 0 0 1 41 9.5V16H3z"/>
    <path class="w3-ring" d="M13 3v8M31 3v8"/><g class="w3-dim">${calDots()}</g><circle class="w3-circ" cx="22.6" cy="34.7" r="4.4"/></svg>`,
  mail: () => `<svg viewBox="0 0 56 52" width="56" height="52"><rect class="w3-frame dark" x="3" y="6" width="50" height="42" rx="2"/>
    <rect class="w3-white" x="8" y="11" width="18" height="13"/><path class="w3-env" d="M8 11l9 7 9-7"/><rect class="w3-white" x="30" y="11" width="18" height="13"/><path class="w3-env" d="M30 11l9 7 9-7"/>
    <rect class="w3-white" x="8" y="30" width="18" height="13"/><path class="w3-env" d="M8 30l9 7 9-7"/><rect class="w3-note a" x="30" y="30" width="18" height="13" transform="rotate(-4 39 36)"/></svg>`,
  monitors: () => `<svg viewBox="0 0 64 52" width="64" height="52">${[[2, 3], [34, 3], [2, 27], [34, 27]].map(([x, y]) => `<rect class="w3-dark" x="${x}" y="${y}" width="28" height="21" rx="2"/><rect class="w3-scr" x="${x + 2}" y="${y + 2}" width="24" height="17"/>`).join('')}
    <path class="w3-pen ok" d="M6 19l5-5 4 3 5-7 5 4"/><circle class="w3-bad" cx="48" cy="13.5" r="4"/><path class="w3-pen b" d="M6 33h12M6 37h16M6 41h9"/><path class="w3-pen ok" d="M38 44l6-8 4 4 8-8"/></svg>`,
  warning: () => `<svg viewBox="0 0 42 52" width="42" height="52"><path class="w3-warnf" d="M21 8l18 34H3z"/><path class="w3-inkf" d="M19.4 19h3.2l-.6 12h-2zM19.5 34h3v3h-3z"/></svg>`,
  checklist: () => `<svg viewBox="0 0 40 52" width="40" height="52"><rect class="w3-frame dark" x="4" y="5" width="32" height="45" rx="3"/><rect class="w3-white" x="7" y="10" width="26" height="37"/><rect class="w3-alu" x="13" y="2" width="14" height="7" rx="2"/>
    ${[15, 23, 31].map(y => `<path class="w3-chk" d="M10 ${y}l2 2 3.5-4"/><path class="w3-line" d="M19 ${y + 1}h11"/>`).join('')}<path class="w3-x" d="M10.5 38.5l4 4M14.5 38.5l-4 4"/><path class="w3-line" d="M19 41h11"/></svg>`,
  flasks: () => `<svg viewBox="0 0 64 52" width="64" height="52"><path class="w3-board" d="M2 44h60v4H2z"/>
    <path class="w3-glass" d="M10 18h7v8l7 18H3l7-18z"/><path class="w3-f2" d="M6 36h15l3 8H3z"/>
    ${[[30, 'w3-f4'], [37, 'w3-f5'], [44, 'w3-f1']].map(([x, c]) => `<rect class="w3-glass" x="${x}" y="18" width="5" height="26" rx="2.5"/><rect class="${c}" x="${x}" y="31" width="5" height="13" rx="2.5"/>`).join('')}
    <circle class="w3-glass" cx="56" cy="37" r="6.5"/><path class="w3-f3" d="M49.6 38h12.8a6.5 6.5 0 0 1-12.8 0z"/><rect class="w3-glass" x="54" y="22" width="4" height="10"/></svg>`,
  coins: () => `<svg viewBox="0 0 60 52" width="60" height="52"><rect class="w3-frame" x="2" y="4" width="56" height="42" rx="2"/><rect class="w3-white" x="5" y="7" width="50" height="36"/>
    <rect class="w3-f3" x="9" y="31" width="6" height="9"/><rect class="w3-f3" x="18" y="26" width="6" height="14"/><rect class="w3-f3" x="27" y="20" width="6" height="20"/><rect class="w3-okf" x="36" y="13" width="6" height="27"/>
    <circle class="w3-coin" cx="48.5" cy="16" r="5.6"/><text class="w3-coin-t" x="48.5" y="19" text-anchor="middle">$</text></svg>`,
  kanban: () => `<svg viewBox="0 0 74 52" width="74" height="52"><rect class="w3-frame" x="1" y="3" width="72" height="42" rx="2"/><rect class="w3-white" x="4" y="6" width="66" height="36"/><path class="w3-line" d="M26 9v30M48 9v30"/>
    <rect class="w3-note a" x="8" y="10" width="14" height="9"/><rect class="w3-note b" x="8" y="22" width="14" height="9"/><rect class="w3-note a" x="30" y="10" width="14" height="9" transform="rotate(3 37 14)"/>
    <rect class="w3-f3" x="52" y="10" width="14" height="9"/><rect class="w3-f3" x="52" y="22" width="14" height="9"/><rect class="w3-f3" x="52" y="31" width="14" height="8" transform="rotate(-3 59 35)"/><rect class="w3-tray" x="20" y="44" width="34" height="3" rx="1"/></svg>`,
  pipeline: () => `<svg viewBox="0 0 74 52" width="74" height="52"><rect class="w3-frame" x="1" y="3" width="72" height="42" rx="2"/><rect class="w3-white" x="4" y="6" width="66" height="36"/><path class="w3-line thick" d="M12 21h50"/>
    ${[[12, 'w3-okf'], [24.5, 'w3-okf'], [37, 'w3-okf'], [49.5, 'w3-warnf'], [62, 'w3-alu']].map(([x, c]) => `<circle class="${c}" cx="${x}" cy="21" r="4.6"/><path class="w3-line" d="M${x - 4} 33h8"/>`).join('')}</svg>`,
  timeline: () => `<svg viewBox="0 0 60 52" width="60" height="52"><rect class="w3-white w3-edge" x="8" y="6" width="44" height="40"/><rect class="w3-rim" x="4" y="3" width="52" height="6" rx="3"/><rect class="w3-rim" x="4" y="43" width="52" height="6" rx="3"/>
    <path class="w3-line" d="M17 13v27"/><circle class="w3-f1" cx="17" cy="16" r="2.6"/><circle class="w3-f2" cx="17" cy="25" r="2.6"/><circle class="w3-f3" cx="17" cy="34" r="2.6"/><path class="w3-line" d="M23 16h22M23 25h16M23 34h20"/></svg>`,
  gantt: () => `<svg viewBox="0 0 74 52" width="74" height="52"><rect class="w3-frame" x="1" y="3" width="72" height="42" rx="2"/><rect class="w3-white" x="4" y="6" width="66" height="36"/>
    <rect class="w3-f1" x="8" y="10" width="22" height="5" rx="1"/><rect class="w3-f2" x="22" y="18" width="24" height="5" rx="1"/><rect class="w3-f3" x="38" y="26" width="18" height="5" rx="1"/><rect class="w3-f4" x="50" y="34" width="16" height="5" rx="1"/><path class="w3-x" d="M44 8v32"/></svg>`,
  blueprint: () => `<svg viewBox="0 0 66 52" width="66" height="52"><rect class="w3-bp" x="3" y="5" width="60" height="42" rx="1"/><path class="w3-bpl" d="M10 12h46v28H10zM30 12v14h26M10 26h12M40 26v14"/><path class="w3-bpl thin" d="M22 26a8 8 0 0 1 8-8"/><circle class="w3-pin" cx="6" cy="8" r="1.6"/><circle class="w3-pin" cx="60" cy="8" r="1.6"/></svg>`,
  status: () => `<svg viewBox="0 0 56 52" width="56" height="52"><rect class="w3-dark" x="4" y="4" width="48" height="44" rx="3"/>
    ${[9, 19, 29, 39].map((y, i) => `<rect class="w3-scr" x="9" y="${y}" width="27" height="6" rx="1"/><rect class="w3-okf" x="10" y="${y + 1.5}" width="${[20, 12, 24, 8][i]}" height="3" rx="1"/><circle class="${i === 2 ? 'w3-warnf' : 'w3-okf'} w3-led" cx="44" cy="${y + 3}" r="2"/>`).join('')}</svg>`,
};
const STAFF_PROP = {
  cabinet: `<svg viewBox="0 0 40 62" width="40" height="62"><ellipse class="w3-shadow" cx="20" cy="59" rx="17" ry="2.6"/><rect class="w3-alu" x="4" y="8" width="32" height="50" rx="2"/><path class="w3-seam" d="M4 24.5h32M4 41h32"/>
    <rect class="w3-dark" x="15" y="14" width="10" height="3" rx="1"/><rect class="w3-dark" x="15" y="30" width="10" height="3" rx="1"/><rect class="w3-dark" x="15" y="47" width="10" height="3" rx="1"/><rect class="w3-white" x="11" y="2" width="17" height="7" transform="rotate(-6 20 5)"/></svg>`,
  plant: `<svg viewBox="0 0 44 66" width="44" height="66"><ellipse class="w3-shadow" cx="22" cy="63" rx="14" ry="2.6"/><path class="w3-leaf" d="M22 40C11 36 5 24 9 12C16 20 21 28 22 40zM22 40C23 26 29 16 39 10C41 24 33 36 22 40zM22 40C19 26 20 12 24 2C30 14 28 30 22 40z"/>
    <path class="w3-pot" d="M11 42h22l-3 20H14z"/><rect class="w3-pot" x="9" y="39" width="26" height="5" rx="2"/></svg>`,
  easel: `<svg viewBox="0 0 46 66" width="46" height="66"><ellipse class="w3-shadow" cx="23" cy="63" rx="16" ry="2.4"/><path class="w3-board" d="M10 63L21 6h4l11 57h-3L23 16 13 63z"/>
    <rect class="w3-white w3-edge" x="5" y="9" width="36" height="28" rx="1"/><path class="w3-pen a" d="M10 31l7-8 6 4 9-11"/><rect class="w3-note a" x="30" y="12" width="8" height="7"/><rect class="w3-board" x="4" y="37" width="38" height="3"/></svg>`,
  lab: `<svg viewBox="0 0 66 60" width="66" height="60"><ellipse class="w3-shadow" cx="33" cy="57" rx="30" ry="2.6"/><rect class="w3-board" x="2" y="32" width="62" height="5" rx="1"/><path class="w3-board" d="M6 37h4v19H6zM56 37h4v19h-4z"/>
    <path class="w3-glass" d="M12 12h6v7l6 13H6l6-13z"/><path class="w3-f4" d="M8 27h14l2 5H6z"/><rect class="w3-alu" x="32" y="27" width="22" height="3"/>
    ${[[35, 'w3-f1'], [41, 'w3-f5'], [47, 'w3-f2']].map(([x, c]) => `<rect class="w3-glass" x="${x}" y="13" width="4" height="19" rx="2"/><rect class="${c}" x="${x}" y="22" width="4" height="10" rx="2"/>`).join('')}</svg>`,
  safe: `<svg viewBox="0 0 46 60" width="46" height="60"><ellipse class="w3-shadow" cx="23" cy="57" rx="20" ry="2.6"/><rect class="w3-dark" x="3" y="10" width="40" height="46" rx="3"/><rect class="w3-safe" x="7" y="14" width="32" height="38" rx="2"/>
    <circle class="w3-alu" cx="23" cy="33" r="8"/><circle class="w3-dark" cx="23" cy="33" r="2.4"/><path class="w3-seam" d="M23 25.5v3M23 37.5v3M15.5 33h3M27.5 33h3"/><rect class="w3-alu" x="34" y="30" width="3" height="7" rx="1"/>
    <ellipse class="w3-coin" cx="13" cy="8.5" rx="6" ry="2"/><ellipse class="w3-coin" cx="13" cy="6" rx="6" ry="2"/><ellipse class="w3-coin" cx="13" cy="3.5" rx="6" ry="2"/></svg>`,
  boxes: `<svg viewBox="0 0 58 54" width="58" height="54"><ellipse class="w3-shadow" cx="29" cy="51" rx="27" ry="2.6"/><rect class="w3-box" x="4" y="26" width="26" height="24"/><rect class="w3-box2" x="3" y="24" width="28" height="5"/><rect class="w3-white" x="11" y="34" width="12" height="7"/>
    <rect class="w3-box" x="31" y="30" width="23" height="20"/><rect class="w3-box2" x="30" y="28" width="25" height="5"/><rect class="w3-white" x="37" y="37" width="11" height="6"/>
    <rect class="w3-box" x="9" y="8" width="20" height="16"/><rect class="w3-box2" x="8" y="6" width="22" height="4"/><rect class="w3-white" x="14" y="13" width="10" height="5"/></svg>`,
  rack: `<svg viewBox="0 0 40 68" width="40" height="68"><ellipse class="w3-shadow" cx="20" cy="65" rx="17" ry="2.6"/><rect class="w3-dark" x="4" y="4" width="32" height="60" rx="2"/>
    ${[9, 20, 31, 42, 53].map((y, i) => `<rect class="w3-scr" x="8" y="${y}" width="24" height="8" rx="1"/><circle class="w3-okf w3-led" cx="28" cy="${y + 4}" r="1.5" style="animation-delay:${i * .3}s"/><path class="w3-line light" d="M11 ${y + 4}h10"/>`).join('')}</svg>`,
};
const hubSt = r => r.tone === 'bad' ? 'stalled' : r.tone === 'hot' ? 'run' : 'wait';
// The staff are not sessions, so they do not act out a state the way an agent does (one pose for one state). They
// behave as people at work (staffMv): a quiet one goes about a routine — standing, at the laptop, a coffee, a stretch —
// a pose a STAFF_SLOT, picked by the clock and their id so every device agrees, and dozes at night; one with something
// to look at (hot) raises a hand to call you over, and one with something stuck (bad) looks worried. They react, too:
// pointed at or focused they turn to you and greet (h.hi in the bubble, a hand up, or a peace sign when they were
// calling), face the pointer while it is near (staffFace), raise a hand for a moment when their figure changes
// (data-news), and hop before taking you to their screen (staffGo). staffTick lays this on the people on screen each
// second without a render: the pose (a sprite swapped) and the emote over their head.
const STAFF_ROUTINE = ['wait', 'run', 'wait', 'bg', 'run', 'done', 'run'], STAFF_SLOT = 9, STAFF_NEWS_MS = 2600;
function staffMv(id, tone, u) {
  if (u?.matches(':hover, :focus-visible')) return tone === 'hot' ? 'done' : 'dec';
  if (u && +u.dataset.news > Date.now()) return 'dec';
  if (tone === 'bad') return 'stalled';
  if (tone === 'hot') return 'dec';
  if (todOf() === 'night') return 'idle';
  const h = chHash(id), k = Math.floor((Date.now() / 1000 + h % 1000 / 1000 * STAFF_SLOT) / STAFF_SLOT);
  return STAFF_ROUTINE[chMix(h + k * 7919) % STAFF_ROUTINE.length];
}
const STAFF_EMO = { dec: '!', stalled: '!!', idle: 'z', done: '♪' };
// A bubble's ring (r.pie): the figure's parts as a small doughnut from twelve o'clock, clockwise, each part in its own
// colour; a gauge is one part and the rest left to the faint track. Only a figure that is a share has one (the agents'
// states, the QA tickets' stages, the tests' results, a limit, the projects' progress) — a bare count or a sum does
// not, nor one with nothing to share out. Numbers in the bubble's words stand out (staffNum).
const staffPie = parts => { const on = (parts || []).filter(p => p.n > 0 && p.c !== 'transparent'), sum = (parts || []).reduce((a, p) => a + Math.max(0, p.n), 0); let o = 0;
  if (!on.length) return '';
  return `<svg class="sb-pie" viewBox="0 0 36 36" width="34" height="34" aria-hidden="true"><circle class="sb-track" cx="18" cy="18" r="15.915"/>${on.map(p => {
    const f = p.n / sum * 100, c = `<circle cx="18" cy="18" r="15.915" stroke="${p.c}" stroke-dasharray="${f.toFixed(2)} ${(100 - f).toFixed(2)}" stroke-dashoffset="${(25 - o).toFixed(2)}"/>`; o += f; return c; }).join('')}</svg>`; };
const staffNum = t => esc(t).replace(/\$?\d[\d.,]*(?:%|개|명)?/g, '<em>$&</em>');
const staffMe = (id, who) => ({ id: 'staff-' + id, path: 'staff-' + id, role: 'staff', char: { who, pick: true } });
function staffHtml(h, r = hubVal(h)) {
  // each screen has its own person, dressed for the job (h.who); one not drawn yet takes the agents' people in
  // turn, so the rooms next to each other have different faces
  const who = CH_ART[h.who] ? h.who : [...CH_CREW, ...CH_BOSS][HUB.indexOf(h) % 6], st = hubSt(r), tone = r.tone || '', mv = staffMv('staff-' + h.id, tone), say = [r.v, r.sub, r.from && '← ' + r.from].filter(Boolean).join(' · ');
  return `<button type="button" class="ch staff st-${st}${h.id === 'decide' && r.tone ? ' dec' : ''}" data-staff="${h.id}" data-id="staff-${h.id}" data-who="${who}" data-tone="${tone}" style="--c:var(--accent)"
      title="${esc(`${h.staff} · ${h.name}\n${say}\n누르면 ${h.name} 화면으로`)}" aria-label="${esc(`${h.staff}: ${h.name}. ${say}`)}">
    <span class="ch-say staff-say">${r.pie ? staffPie(r.pie) : ''}<span><b>${staffNum(r.v)}</b>${r.from ? `<small>← ${esc(cut(r.from, 40))}</small>` : r.sub ? `<small>${staffNum(cut(r.sub, 40))}</small>` : ''}</span></span>
    <span class="staff-hi" aria-hidden="true"><span>${esc(h.hi || `${h.name} 화면으로 안내할게요`)}</span></span>
    <span class="staff-body" aria-hidden="true"><i class="staff-spot"></i>${chFig(mv, staffMe(h.id, who))}</span>
    <span class="ch-tag"><span class="ch-name"><i class="ch-dot"></i><span class="ch-nm">${h.staff}</span></span>
      <span class="ch-meta">${h.name} →</span></span>
  </button>`;
}
const staffSeen = new Map();  // a staff member's figure (r.v) as last seen, to react when it changes
function staffTick(us = document.querySelectorAll('#ch-canvas .ch.staff')) {
  us.forEach(u => {
    const body = u.querySelector('.staff-body'), fig = body?.querySelector('.ch-fig'), id = u.dataset.id, tone = u.dataset.tone;
    if (!fig) return;
    const v = u.querySelector('.ch-say b')?.textContent, was = staffSeen.get(id);
    if (was !== undefined && was !== v) u.dataset.news = Date.now() + STAFF_NEWS_MS;
    staffSeen.set(id, v);
    const mv = staffMv(id, tone, u), hi = u.matches(':hover, :focus-visible');
    const emo = hi ? '♪' : +u.dataset.news > Date.now() ? '!' : STAFF_EMO[mv] && (mv !== 'done' || tone) ? STAFF_EMO[mv] : '';
    if (body.dataset.emo !== emo) { if (emo) body.dataset.emo = emo; else delete body.dataset.emo; }
    if (fig.dataset.mv === mv) return;
    const t = document.createElement('template');
    t.innerHTML = chFig(mv, staffMe(u.dataset.staff, u.dataset.who));
    fig.replaceWith(t.content.firstElementChild);
  });
}
setInterval(() => { if (!document.hidden) staffTick(); }, 1000);
function staffGo(u) {
  if (chMotion.matches) { location.hash = '#' + u.dataset.staff; return; }
  u.classList.add('staff-go');
  setTimeout(() => { location.hash = '#' + u.dataset.staff; }, 240);
}
// the staff face a mouse pointer near them (within three of their heights), and lean a little its way
let staffFaceRaf = 0;
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || staffFaceRaf || chPts.size) return;
  staffFaceRaf = requestAnimationFrame(() => {
    staffFaceRaf = 0;
    document.querySelectorAll('#ch-canvas .ch.staff .staff-body').forEach(b => {
      const r = b.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const near = Math.hypot(dx, dy) < r.height * 3, side = !near || Math.abs(dx) < r.width / 4 ? 0 : Math.sign(dx);
      if (b.dataset.face !== String(side)) b.dataset.face = side;
    });
  });
});
// The rooms stand as a village rather than a grid (운영실 배치 시안 D): a plaza in the middle with the office sign, a road
// across and one down, and each screen a little house by the road — its room under a roof in the room's colour, as wide
// as its screen weighs (a stuck one widest). Every house has its own lot (STAFF_LOT, by id), so nobody moves when the
// weights change; trees stand on the empty lot and round the plaza.
const STAFF_W = [200, 230, 270, 320];
const STAFF_LOT = { decide: 'a', agents: 'b', worktrees: 'c', designs: 'd', compare: 'e', tests: 'f', talk: 'g', projects: 'h', usage: 'i' };
const TREE = (k = 1) => `<svg viewBox="0 0 48 64" width="${48 * k}" height="${64 * k}"><ellipse class="w3-shadow" cx="24" cy="61" rx="16" ry="3"/><rect class="w3-board" x="21" y="40" width="6" height="21" rx="2"/>
    <circle class="w3-hill" cx="15" cy="32" r="12"/><circle class="w3-hill" cx="33" cy="32" r="12"/><circle class="w3-leaf" cx="24" cy="20" r="16"/></svg>`;
const staffCell = h => { const r = hubVal(h), w = hubWeight(r);
  return `<div class="vl-house w${w}" style="--lot:${STAFF_LOT[h.id]};--sh:${h.hue};--cw:${STAFF_W[w]}px"><i class="vl-roof" aria-hidden="true"></i><span class="staff-plate" aria-hidden="true">${h.room}</span>
    <div class="room-floor staff-cell" data-room="staff-${h.id}">
    <div class="room-wall" aria-hidden="true">${h.wall.map(k => `<span class="wall-item">${(STAFF_WALL[k] || WALL[k])()}</span>`).join('')}</div>
    <span class="staff-prop" aria-hidden="true">${STAFF_PROP[h.prop] || ''}</span>${staffHtml(h, r)}</div></div>`; };
// On a landscape view (wider than tall, past the phone width) the village lies in two rows of wide houses (.vl-wide in
// app.css), so it is not taller than the screen and zoomed out to fit
const staffWide = () => { const v = $('#view'); return v.clientWidth > 700 && v.clientWidth >= innerHeight; };
// On a screen stood on end (HUB_TALL, as 홈's tiles) the village stands three houses across round a plaza in the middle
// (.vl-tall), and below it a notice board carries 「최근 활동」 (hubEvents) down to the bottom of the screen (staffBoardFit).
const staffTall = () => HUB_TALL.matches && !staffWide();
// Else a view no wider than a phone (a phone, or the page's half of a half-folded screen, where the viewport is wide)
// lays it out two houses across (.vl-narrow)
const staffBoard = () => `<div class="vl-board"><b class="vl-board-h">게시판 · 최근 활동</b><div class="vl-board-list">${hubEvents().map(e =>
  `<a class="vl-note" href="#${e.go}"><time>${hubEvTime(e)}</time><span>${esc(e.t)}</span><em>${e.k}</em></a>`).join('') || '<span class="st">지난 24시간 동안 기록 없음</span>'}</div></div>`;
function staffBoardFit() {
  const cv = $('#ch-canvas'), w = cv?.querySelector('.ch-world'), b = w?.querySelector('.vl-board');
  if (!b) return;
  // as tall as makes the plane, fitted to the width, reach the bottom of the frame (chApply's fit)
  const { room, fw } = chFrame(cv), z = Math.min(1, (fw - 24) / w.offsetWidth);
  b.style.height = '0px';
  b.style.height = Math.max(220, Math.floor(room / z - w.offsetHeight - 1)) + 'px';
}
function staffRoom(people) {
  needReviews();  // the QA room's figure needs the 워크트리 리뷰 data
  const mine = hmMine(), todo = mine.length, from = hmFrom(mine);
  return `<section class="box room staff-room"><div class="room-h"><b>운영실</b><span class="st">화면마다 맡은 사람 · 누르면 그 화면</span><span class="room-n">${todo ? `<span title="${esc(from)}">내 차례 <b>${todo}</b> (${esc(cut(from, 60))})</span> · ` : ''}전체 <b>${HUB.length}</b></span></div>
    <div class="staff-village${staffWide() ? ' vl-wide' : staffTall() ? ' vl-tall' : $('#view').clientWidth <= 700 ? ' vl-narrow' : ''}"><div class="vl-plaza">${['nw', 'ne', 'sw', 'se'].map(k => `<span class="vl-tree t-${k}" aria-hidden="true">${TREE(.8)}</span>`).join('')}${lobbySign(people)}</div>
      <div class="vl-grove" aria-hidden="true">${TREE(1.1)}${TREE(.8)}${TREE()}</div>${HUB.map(staffCell).join('')}</div>${staffTall() ? staffBoard() : ''}</section>`;
}

// The time of day for the office's light and window sky
const todOf = (h = new Date().getHours()) => h >= 6 && h < 10 ? 'morning' : h >= 10 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'evening' : 'night';
const TOD_NAME = { morning: '아침', day: '낮', evening: '저녁', night: '밤' };
// The lobby: a glass wall onto the city (its sky follows the time of day), and in front of it a reception desk with a
// lamp, the office sign, a lounge (sofa, rug), a coffee machine and a water cooler
function lobbyHtml(people) {
  const desk = `<svg class="lb-wide" viewBox="0 0 150 96" width="240" height="154"><rect class="lb-wood2" x="6" y="44" width="138" height="50" rx="6"/><rect class="lb-wood" x="2" y="38" width="146" height="12" rx="4"/>
    <rect class="lb-dark" x="88" y="20" width="34" height="20" rx="2"/><rect class="lb-metal" x="100" y="38" width="10" height="3"/><path class="lb-dark" d="M24 38v-22h3v22z"/><path class="lb-lamp" d="M14 14h24l-6-10h-12z"/>
    <rect class="lb-metal" x="44" y="30" width="26" height="8" rx="2"/><rect class="lb-pot" x="128" y="24" width="12" height="14" rx="2"/><path class="lb-leaf" d="M134 24c-8-4-8-14-3-18c3 5 4 11 3 18zM134 24c2-9 7-14 12-14c0 7-5 12-12 14z"/></svg>`;
  const lounge = `<svg class="lb-wide" viewBox="0 0 210 96" width="320" height="146"><ellipse class="lb-rug" cx="105" cy="86" rx="100" ry="10"/><rect class="lb-sofa" x="10" y="34" width="120" height="30" rx="12"/>
    <rect class="lb-sofa2" x="18" y="52" width="104" height="24" rx="8"/><rect class="lb-sofa" x="4" y="46" width="18" height="32" rx="8"/><rect class="lb-sofa" x="118" y="46" width="18" height="32" rx="8"/>
    <rect class="lb-dark" x="154" y="20" width="26" height="58" rx="4"/><rect class="lb-metal" x="158" y="26" width="18" height="12" rx="2"/><rect class="lb-lamp" x="163" y="44" width="8" height="4" rx="1"/><rect class="lb-metal" x="160" y="58" width="14" height="10"/>
    <rect class="lb-metal" x="186" y="46" width="20" height="32" rx="3"/><rect class="lb-water" x="188" y="16" width="16" height="30" rx="6"/></svg>`;
  return `<div class="ch-lobby" aria-hidden="true"><i class="lb-city"></i>${desk}${lobbySign(people)}${lounge}</div>`;
}
function lobbySign(people) {
  const d = new Date(), busy = people.filter(s => ['run', 'bg'].includes(subBg(s, agg(s), status(s)))).length;
  return `<div class="lobby-sign"><b>AGENT OFFICE</b>
      <span>${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]}) · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} · ${TOD_NAME[todOf(d.getHours())]}</span>
      <small>출근 ${people.length}명 · 일하는 중 ${busy}</small></div>`;
}
// A company's sign (one per metrics server, once two or more are on): across the plane above its rooms, with the
// server's name, its rooms and people, and the server's address in the tooltip.
// 「프로젝트별」 (chSort, the bar's 정렬 button, this device only): a company's rooms by project, in name order, each
// project a block of its own (.ch-pgrp) — its sign (a strip in the project's colour, projLook) over its rooms, as many
// columns wide as it has rooms (at most the grid's), so small projects stand side by side in a row instead of each
// taking one; the rooms of a project keep their order.
// 「팀순」 leaves the order officeRooms gives (linked rooms together, the most urgent first).
let chSort = 'team';
try { if (localStorage.getItem('adash.chsort') === 'proj') chSort = 'proj'; } catch {}
const chSortShow = () => { $('#k-chsort').textContent = chSort === 'proj' ? '프로젝트별' : '팀순'; $('#chsort-btn').setAttribute('aria-pressed', chSort === 'proj'); };
chSortShow();
$('#chsort-btn').onclick = () => {
  chSort = chSort === 'proj' ? 'team' : 'proj';
  try { localStorage.setItem('adash.chsort', chSort); } catch {}
  chSortShow();
  chView.fit = true;  // the rooms move: fit them all again
  if ($('#view .office')) renderOffice();
};
// the project pinned on top (the pin on its sign, this device only, one at most): first, and alone in its row
let chTop = '';
try { chTop = localStorage.getItem('adash.chtop') || ''; } catch {}
const projPin = p => p && p === chTop ? 0 : 1;
document.addEventListener('click', e => {
  const b = e.target.closest?.('#ch-canvas .pj-pin');
  if (!b || Date.now() - chPanAt < 400) return;
  chTop = chTop === b.dataset.pjpin ? '' : b.dataset.pjpin;
  try { chTop ? localStorage.setItem('adash.chtop', chTop) : localStorage.removeItem('adash.chtop'); } catch {}
  chView.fit = true;  // the rooms move: fit them all again
  renderOffice();
});
function byProj(rs, cols) {
  if (chSort !== 'proj') return rs.map(r => r.html);
  const by = new Map();
  for (const r of rs) (by.get(r.proj) || by.set(r.proj, []).get(r.proj)).push(r);
  return [...by].sort(([x], [y]) => projPin(x) - projPin(y) || !x - !y || x.localeCompare(y, 'ko')).map(([proj, prs]) => { const lk = projLook(proj);
    return `<div class="ch-pgrp${proj && proj === chTop ? ' pg-solo' : ''}" data-proj="${esc((prs[0].srv || '') + '|' + proj)}" style="--span:${Math.min(cols, prs.length)}${lk ? `;--rh:${lk.hue}` : ''}">${projSign(proj, prs)}${prs.map(r => r.html).join('')}</div>`; });
}
function projSign(proj, rs) {
  const ms = rs.flatMap(r => r.ms), busy = ms.filter(s => ['run', 'bg'].includes(chSt(s))).length, dec = ms.filter(s => s.decision).length, lk = projLook(proj);
  return `<div class="ch-proj"${lk ? ` style="--rh:${lk.hue}"` : ''}><b class="pj-name">${proj ? `▤ ${esc(proj)}` : '위치 미상'}</b>
    <span class="pj-n">방 <b>${rs.length}</b> · <b>${ms.length}</b>명 · 일하는 중 <b>${busy}</b>${dec ? ` · 결정 <b>${dec}</b>` : ''}</span>
    ${proj ? `<button class="pj-pin${proj === chTop ? ' on' : ''}" data-pjpin="${esc(proj)}" aria-pressed="${proj === chTop}" title="${proj === chTop ? '맨 위 고정 풀기' : '맨 위에 고정 (한 줄 단독)'}">${proj === chTop ? '★' : '☆'}</button>` : ''}</div>`;
}
function coSign(x, rs) {
  const ms = rs.flatMap(r => r.ms), busy = ms.filter(s => ['run', 'bg'].includes(chSt(s))).length, dec = ms.filter(s => s.decision).length;
  return `<div class="ch-co" title="${esc(`메트릭 서버 ${x.url}`)}"><b class="co-name">${esc(x.name)}</b>
    <span class="co-n">방 <b>${rs.length}</b> · 출근 <b>${ms.length}</b>명 · 일하는 중 <b>${busy}</b>${dec ? ` · 결정 <b>${dec}</b>` : ''}</span></div>`;
}

let chLast = {};  // the office last built (renderOffice): its element, its HTML and that HTML parsed (tree)
// Live updates change mostly words: 「n분 전」, the lobby's clock, an action in a tooltip, a count. They are written into
// the office on screen instead of rebuilding it: a rebuild restarts every sprite's animation (the 완료 hop, a 결정's
// pulse), which showed as the characters blinking every few seconds. chPatch walks the last tree (a),
// the new one (b) and the office on screen (l) together and gathers the changes (ctx.ops), or returns false to rebuild:
// a changed part inside CH_SOFT is put in whole, a changed tooltip or label is set, and the rooms on the plane and the
// people in a room (CH_KEYED) are matched by key (chKey) — one that changed in shape (a person in another state) is
// put in anew (ctx.fresh), the rest are patched and stay, moved only when the order changed. Anything else rebuilds.
// The office's own additions (chLinks' lines and team tags, after everything) are not in the trees and are left alone.
const CH_SOFT = '.ch-say, .ch-meta, .ch-wp, .room-n, .lobby-sign, .wall-item, .co-n, .pj-n, .vl-board-list', CH_KEYED = '.ch-world, .ch-pgrp, .room-floor';
const chKey = n => n.dataset.room || n.dataset.proj || n.dataset.id || n.className + '|' + (n.title || '');
function chPatch(l, a, b, ctx) {
  if (!l || a.nodeType !== b.nodeType || l.nodeType !== a.nodeType) return false;
  if (a.nodeType !== 1) { if (a.data !== b.data) ctx.ops.push(() => { l.data = b.data; }); return true; }
  if (a.tagName !== b.tagName) return false;
  if (a.matches(CH_SOFT)) {
    if (a.outerHTML !== b.outerHTML) ctx.ops.push(() => {
      for (const { name } of a.attributes) if (!b.hasAttribute(name)) l.removeAttribute(name);
      for (const { name, value } of b.attributes) l.setAttribute(name, value);
      l.innerHTML = b.innerHTML;
    });
    return true;
  }
  for (const n of new Set([...a.getAttributeNames(), ...b.getAttributeNames()])) {
    const v = b.getAttribute(n);
    if (a.getAttribute(n) === v) continue;
    if (n === 'style' && a.matches('.ch-world')) {  // the grid's columns and room width; the live style keeps the view
      ctx.ops.push(() => ['--cols', '--room-w'].forEach(k => l.style.setProperty(k, b.style.getPropertyValue(k))));
      continue;
    }
    if (n !== 'title' && n !== 'aria-label') return false;
    ctx.ops.push(() => v === null ? l.removeAttribute(n) : l.setAttribute(n, v));
  }
  if (a.matches(CH_KEYED)) return chPatchKeyed(l, a, b, ctx);
  if (a.childNodes.length !== b.childNodes.length) return false;
  for (let i = 0; i < a.childNodes.length; i++) if (!chPatch(l.childNodes[i], a.childNodes[i], b.childNodes[i], ctx)) return false;
  return true;
}
// The elements of l stand in the order of a's (text between them is only spacing and is left as it is).
function chPatchKeyed(l, a, b, ctx) {
  const old = new Map([...a.children].map((x, i) => [chKey(x), [x, l.children[i]]]));
  const plan = [...b.children].map(y => {
    const [x, n] = old.get(chKey(y)) || [];
    if (n && chPatch(n, x, y, ctx)) { old.delete(chKey(y)); return n; }
    return y;
  });
  if (plan.every((n, i) => n === l.children[i]) && plan.length === a.children.length) return true;
  ctx.ops.push(() => {
    // what is not kept leaves; then each in its place, a new one cloned from b (which stays the tree for next time)
    [...old.values()].forEach(([, n]) => n?.remove());
    let at = l.firstElementChild;
    for (const p of plan) {
      const n = p.isConnected ? p : document.importNode(p, true);
      if (n !== at) {
        l.insertBefore(n, at);
        // a moved or new element's animations start again: on the clock's phase like the rest, and a new 완료 hops
        // from the start while a moved one does not hop again
        n.style.setProperty('--ph', `${-(Date.now() % 12000) / 1000}s`);
        n.style.setProperty('--ph-once', n === p ? '-9s' : '0s');
        if (n !== p) ctx.fresh.push(n);
      } else at = at.nextElementSibling;
    }
  });
  return true;
}
function renderOffice() {
  if (chPts.size) { chStale = true; return; }  // a live update during a pan waits for the release
  const { fams, solos } = families();
  const fv = fams.filter(liveFam).sort((a, b) => famRank(a) - famRank(b) || b.started.localeCompare(a.started));
  const sv = byRank(solos.filter(liveSess), sessRank);
  const home = route().v === 'home';
  const people = [...fv.flatMap(f => f.members.filter(m => !filtering() || liveSess(m))), ...sv];
  // 홈 seats only the 운영실; the agents' rooms are the agents tab's
  if (home) chLinkList = [];
  const placed = home ? [] : officeRooms([...people, ...officeDrivers(fv)]);
  // Two or more servers on: each server is a company of its own — a sign across the plane, then that server's rooms —
  // in the order of the server list. Team lines still cross companies.
  const cos = multiSrv() ? srvOn().map(x => ({ x, rs: placed.filter(r => r.srv === x.id) })).filter(c => c.rs.length) : [];
  // rooms in a grid as square as it goes (the biggest company's rooms), one column on a narrow screen; together as wide as the canvas at 100%
  const most = cos.length ? Math.max(...cos.map(c => c.rs.length)) : placed.length || 1;
  const narrow = $('#view').clientWidth <= 700, cols = narrow ? 1 : Math.ceil(Math.sqrt(most));
  const rooms = [home ? staffRoom(people) : ''].concat(cos.length ? cos.flatMap(c => [coSign(c.x, c.rs), ...byProj(c.rs, cols)]) : byProj(placed, cols)).filter(Boolean);
  const roomW = Math.max(narrow ? 300 : 680, Math.floor(($('#view').clientWidth - 2 - (narrow ? 24 : 56) - 28 * (cols - 1)) / cols));
  // 홈's village on a landscape view lies in two rows of wide houses (staffWide): it needs the width of five of them
  const wide = home && staffWide() ? 1560 : 0;
  document.documentElement.classList.add('ch-full');
  if (scrollY) scrollTo(0, 0);
  // A live update that keeps the office's shape is written into it (chPatch). Otherwise a phase taken from the clock
  // (a multiple of every loop's length) keeps the characters' motion from restarting.
  const html = `<div class="ch-canvas tod-${todOf()}" id="ch-canvas" aria-label="사무실: 바닥을 끌어 이동, Ctrl·⌘ + 휠이나 두 손가락으로 확대">
      ${rooms.length ? `<div class="ch-world office" style="--cols:${cols};--room-w:${Math.max(roomW, wide)}px;--ph:@PH@">${home ? '' : lobbyHtml(people)}${rooms.join('')}</div>` : '<div class="empty">표시할 에이전트가 없습니다.</div>'}
    </div>`;
  const now = $('#ch-canvas');
  if (now && now === chLast.el) {
    if (html === chLast.html) { chLayout(); chSize(); return; }  // the width may have changed
    const t = document.createElement('template');
    t.innerHTML = html;
    const ctx = { ops: [], fresh: [] };
    if (chPatch(now, chLast.tree, t.content.firstElementChild, ctx)) {
      ctx.ops.forEach(f => f());
      chLast = { el: now, html, tree: t.content.firstElementChild };
      chLayout();  // a bubble or a label may be taller or shorter, a person new
      if (ctx.fresh.length) chBind(ctx.fresh.flatMap(n => n.matches('.ch') ? [n] : [...n.querySelectorAll('.ch')]));
      chSize();
      return;
    }
  }
  $('#view').innerHTML = html.replace('@PH@', `${-(Date.now() % 12000) / 1000}s;--ph-once:${-(Date.now() % 2400) / 1000}s`);
  const t = document.createElement('template');
  t.innerHTML = html;
  chLast = { el: $('#ch-canvas'), html, tree: t.content.firstElementChild };
  chLayout();
  chBind();
  chSize();
}

// ---------- 「캐릭터」 tab: each person's pictures, from the generated base to the SD sprite ----------
// One pose at a time in both stages, so the chain reads left to right: 베이스 (frontend/chars/<who>-<fr>.webp, cut
// from the AI sheet by char-sprites.py) → SD 픽셀 (<who>-sd[-bust].png, an SD chibi pixel sheet drawn from the full base,
// what the office shows). A person can be left out of the office (chPool, this device only);
// the counts are the sessions on show (liveSess) drawn as that person now. Live updates leave the page alone (chxMounted).
const CH_INFO = {
  ren: ['렌', '검은 머리 · 둥근 안경 · 남색 카디건'], hina: ['히나', '분홍빛 포니테일 · 니트 조끼'],
  kaede: ['카에데', '검은 긴 머리 · 헤드셋 · 차콜 재킷'], yuki: ['유키', '은발 · 헤드셋 · 하늘색 셔츠'],
  nova: ['노바', '흰 휴머노이드 · 청록 LED 눈 · 검은 바이저'],
  // 운영실 (HUB's who): never handed to a session
  sera: ['세라', '쪽진 갈색 머리 · 남색 정장 · 리본 블라우스'], daichi: ['다이치', '언더컷 · 회색 조끼 · 사원증 목걸이'],
  mina: ['미나', '청록 단발 · 검사 가운 · 루페 목걸이'], toru: ['토루', '주황 머리 · 보안경 · 실험 가운'],
  midori: ['미도리', '적갈색 땋은 머리 · 초록 차양 · 토시'], gonta: ['곤타', '노란 모자 · 작업복 · 공구 벨트'],
  fumi: ['후미', '긴 라벤더 머리 · 갈색 코트 · 붉은 목도리'], sho: ['쇼', '넘긴 남색 머리 · 회색 재킷 · 터틀넥'],
  aki: ['아키', '빨간 베레모 · 연필 · 도면 통'],
};
const CH_POSE_L = [  // per set (A–D), as char-gen.sh's CELLS draws them
  ['서 있기 · 입력 대기', '타이핑 · 실행 중', '커피 · 백그라운드', '걱정 · 응답 없음', '졸음 · 유휴', '브이 · 완료', '손 들기 · 결정 대기', '눈 감기 · 깜빡임'],
  ['기지개 · 입력 대기', '태블릿 · 실행 중', '차 · 백그라운드', '골똘 · 응답 없음', '하품 · 유휴', '만세 · 완료', '손짓 · 결정 대기', '눈 감기 · 깜빡임'],
  ['팔짱 · 입력 대기', '서류 · 실행 중', '샌드위치 · 백그라운드', '글썽 · 응답 없음', '베개 · 유휴', '엄지척 · 완료', '물음표 팻말 · 결정 대기', '눈 감기 · 깜빡임'],
  ['뒷짐 · 입력 대기', '휴대폰 입력 · 실행 중', '휴대폰 · 백그라운드', '경악 · 응답 없음', '코 풍선 · 유휴', '주먹 불끈 · 완료', '클립보드 · 결정 대기', '눈 감기 · 깜빡임'],
];
const cx = { kind: 'bust', set: 'a' };  // the redraw's choice
let cxRedraws = [];  // every server's redraws (/api/chars/jobs), polled with the jobs
let chx = { fr: 'bust', pose: 1, sel: '' }, chxMounted = false;  // pose: set × 8 + pose (0–31); sel: the person shown
try { Object.assign(chx, JSON.parse(localStorage.getItem('adash.chars') || '{}')); } catch {}
if ('set' in chx) { chx.pose = chx.pose % 8 + 8 * (chx.set | 0); delete chx.set; }
if (!(chx.pose >= 0 && chx.pose < 32)) chx.pose = 1;
const chxSave = () => { try { localStorage.setItem('adash.chars', JSON.stringify(chx)); } catch {} };
const chxPose = who => chx.pose < chSets(who) * 8 ? chx.pose : chx.pose % 8;  // a person with set A only shows its pose
const chxSel = () => { const l = [...CH_BOSS, ...CH_CREW, ...CH_DRV]; return l.includes(chx.sel) ? chx.sel : l[0]; };
const CX_ROLE = [['', '워커', 'crew'], ['1', '코디네이터', 'boss'], ['d', '드라이버', 'driver']];  // the role seg: its key, label, list
const cxRole = who => CX_ROLE.find(r => chList(r[2]) === chListed(who)) || CX_ROLE[0];
const chxR2 = who => chR2.has(who) && !(who in (chBase?.art || {}));  // put up from the page, not built in
const CX_SET = 'ABCD', CX_KIND = [['full', '전신'], ['bust', '상반신'], ['sd', 'SD 픽셀']];
// The office's seven looks, in the office's style and frame, each set coming in turn as it does there.
const CX_PV = [['run', 0], ['bg', 0], ['wait', 0], ['stalled', 0], ['idle', 0], ['done', 0], ['wait', 1]];
function chxStages(who) {
  const fr = chx.fr, a = CH_ART[who][fr], sd = CH_ART[who][chSd(fr)], f = chxPose(who), n = a.top.length, H = 180, W = Math.round(a.w * H / a.h), pw = sd.pw * 2, ph = sd.ph * 2;
  const spr = (src, w, h, cls) => `<span class="cx-spr ${cls}" style="width:${w}px;height:${h}px;background-image:url(${src});background-size:${w * n}px ${h}px;background-position:${-f * w}px 0"></span>`;
  const st = (name, sub, pic) => `<figure class="cx-st"><div class="cx-pic">${pic}</div><figcaption><b>${name}</b><span>${sub}</span></figcaption></figure>`;
  const arr = (l, t) => `<div class="cx-arr" title="${esc(t)}"><span>${l}</span><i aria-hidden="true"></i></div>`;
  return st('베이스', `AI 생성 원본 · ${a.w}×${a.h}`, spr(chSrc(who, fr), W, H, 'cx-base'))
    + arr('SD화', `전신 베이스를 참조로 AI 가 2등신 SD 픽셀 시트를 그리고(hina 외는 hina 의 SD 를 비율 템플릿으로), char-sprites.py 가 ${sd.ph}행 격자에 블록마다 가장 많은 색으로 정리`)
    + st('SD 픽셀', `사무실 그림 · ${sd.pw}×${sd.ph} · 2배`, spr(chSdSrc(who, fr), pw, ph, 'cx-px'));
}
// The list: one small tile a person — face, name, how many sessions they draw now (liveSess), off when left out.
function chxTile(who, n, cur) {
  const a = CH_ART[who].sdb, on = chPool[who] !== false, rd = cxRedraws.find(r => r.who === who && r.state === 'running');
  return `<button type="button" class="cx-tile${who === cur ? ' on' : ''}${on ? '' : ' off'}" data-sel="${who}" aria-pressed="${who === cur}" title="${esc(CH_INFO[who]?.[1] || '')}">
    <span class="cx-face" style="width:${a.pw}px;height:${a.ph}px;background-image:url(${chSdSrc(who, 'bust')});background-size:${a.pw * a.top.length}px ${a.ph}px" aria-hidden="true"></span>
    <b>${esc(chName(who))}</b><small>${rd ? '<i class="cx-busy"></i>다시 그리는 중' : on ? `세션 ${n}` : '배치 안 함'}${chxR2(who) ? ' · R2' : ''}</small></button>`;
}
// The person shown: the chosen pose in the three stages, all 32 poses (a row a set), the office's looks, and managing
// them — name, look and role (chars.json), one sheet redrawn (a metric server's Mac draws it and puts it up), delete.
function chxDetail(who, n) {
  const [name, look] = CH_INFO[who], role = cxRole(who), on = chPool[who] !== false, sets = chSets(who), f = chxPose(who);
  const sd = CH_ART[who][chSd(chx.fr)], last = role[2] !== 'driver' && chList(role[2]).length < 2, srv = srvOn().find(x => x.live);
  const rows = [...Array(sets).keys()].map(s => `<div class="cx-row" role="group" aria-label="세트 ${CX_SET[s]}"><span class="cx-set">${CX_SET[s]}</span>${[...Array(8).keys()].map(i => {
    const k = s * 8 + i, l = `세트 ${CX_SET[s]} · ${CH_POSE_L[s][i]}`;
    return `<button type="button" class="cx-pose${k === f ? ' on' : ''}" data-pose="${k}" aria-pressed="${k === f}" data-tip="${esc(l)}" aria-label="${esc(l)}">
      <span style="width:${sd.pw}px;height:${sd.ph}px;background-image:url(${chSdSrc(who, chx.fr)});background-size:${sd.pw * sd.top.length}px ${sd.ph}px;background-position:${-k * sd.pw}px 0"></span></button>`;
  }).join('')}</div>`).join('');
  const pv = CX_PV.map(([st, dec]) => {
    const s = { id: `cxpv-${who}-${st}-${dec}`, path: '', char: { who, pick: true }, decision: dec ? {} : null };  // pick: shown as this person whatever its role
    return `<div class="ch d-ch cx-pv st-${st}${dec ? ' dec' : ''}" data-id="${s.id}">${chFig(st, s, true)}<span class="ch-name">${dec ? '결정 대기' : ST_LABEL[st]}</span></div>`;
  }).join('');
  const rd = cxRedraws.find(r => r.who === who);
  const rdMsg = !rd ? '' : rd.state === 'running' ? `<span class="sp-msg"><i class="cx-busy"></i>${CX_KIND.find(k => k[0] === rd.kind)[1]} 세트 ${rd.set.toUpperCase()} — ${rd.step === 'draw' ? 'Codex 가 그리는 중' : 'R2 에 올리는 중'} · ${Math.max(1, Math.round((Date.now() / 1000 - rd.started) / 60))}분째</span>`
    : rd.state === 'failed' ? `<span class="sp-msg bad">${esc(rd.error || '실패했습니다')}</span>` : `<span class="sp-msg ok">${CX_KIND.find(k => k[0] === rd.kind)[1]} 세트 ${rd.set.toUpperCase()} 를 다시 그려 올렸습니다</span>`;
  const seg = (id, l, cur) => `<span class="seg" id="${id}">${l.map(([k, t]) => `<button type="button" data-k="${k}" class="${k === cur ? 'on' : ''}" aria-pressed="${k === cur}">${t}</button>`).join('')}</span>`;
  return `<section class="cx-detail surface" data-who="${who}" aria-label="${esc(name)}">
    <div class="cx-h"><h2>${esc(name)}</h2><span class="badge">${role[1]}</span>${chxR2(who) ? '<span class="badge" title="배포 없이 R2 에 올린 캐릭터">R2</span>' : ''}<code>${who}</code>
      <span class="cx-look">${esc(look)}</span>
      <span class="cx-n">${on ? `맡은 세션 <b>${n}</b>` : '배치 안 함'}</span>
      <label class="cx-on"><input type="checkbox" data-pool="${who}"${on ? ' checked' : ''}> 사무실에 배치</label></div>
    <div class="cx-sub"><b>${esc(`세트 ${CX_SET[f >> 3]} · ${CH_POSE_L[f >> 3][f % 8]}`)}</b>${seg('cx-fr', [['bust', '상반신'], ['full', '전신']], chx.fr)}</div>
    <div class="cx-flow">${chxStages(who)}</div>
    <h3 class="cx-hd">포즈 ${sets * 8}개 <small>세트마다 같은 8포즈를 다른 동작으로 — 사무실은 실행 중일 때만 ${CH_ACT_T}초마다 세트를 무작위로 바꾸고(그동안 5초 실행 중 모션을 되풀이, 완료는 잔잔한 5초 모션), 다른 상태는 세트 A${sets < 4 ? ' · 이 캐릭터는 세트 A 뿐 (다시 그리면 생김)' : ''}</small></h3>
    <div class="cx-grid">${rows}</div>
    <h3 class="cx-hd">사무실에서 <small>${charFrame === 'bust' ? '상반신' : '전신'} (캐릭터 설정에서 바꿈)</small></h3>
    <div class="cx-pvs">${pv}</div>
    <h3 class="cx-hd">관리</h3>
    <div class="cx-mng">
      <div class="lp-row"><span>이름</span><input class="field" data-cx-meta="name" value="${esc(name)}" maxlength="20" autocomplete="off">
        <input class="field cx-look-in" data-cx-meta="look" value="${esc(look)}" maxlength="80" placeholder="생김새 (예: 빨간 단발 · 노란 우비)" autocomplete="off">
        ${seg('cx-role', CX_ROLE, role[0])}
        <button type="button" class="act" data-cx-save${srv ? '' : ' disabled'} title="${srv ? '모든 기기의 목록·사무실에 반영 (chars.json)' : '연결된 메트릭 서버가 없습니다'}">저장</button></div>
      <div class="lp-row"><span>다시 그리기</span>${seg('cx-rk', CX_KIND, cx.kind)}${seg('cx-rs', [...CX_SET].map(l => [l.toLowerCase(), l]), cx.set)}
        <button type="button" class="act" data-cx-redraw${srv && rd?.state !== 'running' ? '' : ' disabled'} title="${srv ? '이 시트 한 장만 Codex 로 다시 그리고, 네 장을 다시 잘라 R2 에 올림 (몇 분)' : '연결된 메트릭 서버가 없습니다'}">${CX_KIND.find(k => k[0] === cx.kind)[1]} 세트 ${cx.set.toUpperCase()} 다시 그리기</button>${rdMsg}</div>
      <p class="lp-help">전신을 다시 그려도 같은 세트의 상반신·SD 는 예전 전신을 따른 그대로입니다 — 필요하면 이어서 다시 그리세요. 그림은 서버의 Mac 에서 ChatGPT 구독의 Codex 로 그립니다.</p>
      <div class="cx-files"><code>chars/${who}-${chx.fr}.webp</code><code>chars/${who}-sd${chx.fr === 'bust' ? '-bust' : ''}.png</code>
        <button type="button" class="act" data-copy="scripts/char-gen.sh ${who} ${chx.fr} ~/.cache/agent-dashboard/char-sheets ${CX_SET[f >> 3].toLowerCase()}" title="이 시트를 터미널에서 다시 그리는 명령을 복사">명령 복사</button>
        ${last ? '' : `<button type="button" class="act danger" data-cx-del="${who}" title="모든 기기의 사무실에서 영구히 뺌 (되돌릴 수 없음)">영구 삭제</button>`}</div>
    </div>
  </section>`;
}
// 「새 캐릭터」: one picture (and a name) from this device goes to a metric server, which hands it with a brief to an Orca
// agent in the agent-dashboard repo: the agent writes the description, draws the full sheet from the picture, then bust
// and the SD sheet from that (scripts/char-gen.sh), and puts them up (scripts/char-publish.py). The job list below the
// form reads how far each got from the files the agent leaves (/api/chars/jobs), every few seconds while one runs; a
// job turning 「게시됨」 reloads chars.json, so the new person joins without a reload. The form survives re-renders (cn).
const cn = { open: false, img: '', fname: '', who: '', name: '', look: '', role: '', notes: '', agent: 'claude', server: null, busy: false, msg: '', cls: '' };
let cnJobs = null, cnSeen = '', cnTimer = 0;
const CN_STEPS = [['ref', '원본'], ['desc', '설명'], ['full', '전신'], ['bust', '상반신'], ['sd', 'SD'], ['published', '게시']];
const CN_WHO = /^[a-z][a-z0-9-]{1,23}$/;
// Why 「Orca 에 맡기기」 is off, one line per unmet condition; 「검사」 shows them, the button turns on when it is empty.
const cnWhy = () => [
  !cn.img && '원본 그림을 고르세요',
  !cn.name.trim() && '표시 이름이 비었습니다',
  !cn.who ? '영문 이름이 비었습니다' : !CN_WHO.test(cn.who) && `영문 이름 「${cn.who}」 — 소문자로 시작, 소문자·숫자·- 만, 2~24자`,
  /'/.test(cn.name + cn.look) && "표시 이름·생김새에 작은따옴표(') 는 못 씁니다",
  !cn.server && '켜진 메트릭 서버가 없습니다',
  cn.busy && '앞선 요청을 보내는 중입니다',
].filter(Boolean);
const cnCan = () => !cnWhy().length;
function cnHtml() {
  const on = srvOn();
  if (!on.some(x => x.id === cn.server)) cn.server = on[0]?.id || null;
  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  return `<section class="cn surface" id="cn" aria-labelledby="cn-h">
    <div class="cx-h"><h3 id="cn-h">새 캐릭터</h3><span class="cx-look">원본 그림 한 장 → Orca 에이전트가 설명을 쓰고 전신·상반신·SD 픽셀을 4세트(32포즈)씩 그려 배포 없이 올립니다 · 40~60분</span></div>
    <div class="cn-body">
      <label class="cn-drop${cn.img ? ' has' : ''}" title="PNG·JPEG·WebP, 10MB 까지 — 사람 사진이면 얼굴은 닮게 그리지 않고 머리·옷·색만 가져옵니다">
        ${cn.img ? `<img src="${cn.img}" alt="고른 원본 그림">` : '<span>원본 그림 고르기<br><small>또는 여기에 끌어 놓기</small></span>'}
        <input type="file" accept="image/png,image/jpeg,image/webp" data-cn-file hidden></label>
      <div class="cn-form">
        <label class="lp-row"><span>표시 이름</span><input class="field" data-cn="name" value="${esc(cn.name)}" placeholder="미오" maxlength="20" autocomplete="off"></label>
        <label class="lp-row"><span>영문 이름</span><input class="field" data-cn="who" value="${esc(cn.who)}" placeholder="mio" maxlength="24" spellcheck="false" autocomplete="off" pattern="[a-z][a-z0-9\\-]{1,23}"></label>
        <div class="lp-row"><span>역할</span><span class="seg" data-cn-seg="role"><button type="button" data-k="">워커</button><button type="button" data-k="1">코디네이터 (헤드셋)</button><button type="button" data-k="d">스크립트 드라이버</button></span></div>
        <label class="lp-row"><span>생김새</span><input class="field" data-cn="look" value="${esc(cn.look)}" placeholder="비우면 에이전트가 원본을 보고 씀 (예: 빨간 단발 · 노란 우비)" maxlength="80" autocomplete="off"></label>
        <textarea class="field" data-cn="notes" rows="2" maxlength="1000" placeholder="요청 (선택) — 예: 안경은 빼고, 머리는 더 길게" aria-label="요청">${esc(cn.notes)}</textarea>
        <div class="lp-row"><span>에이전트</span><span class="seg" data-cn-seg="agent"><button type="button" data-k="claude">Claude</button><button type="button" data-k="codex">Codex</button></span>
          ${on.length > 1 ? `<select class="field" data-cn="server" aria-label="서버">${on.map(x => opt(x.id, x.name, cn.server)).join('')}</select>` : ''}</div>
        <p class="lp-help">영문 이름은 파일 이름이 됩니다(소문자·숫자·<code>-</code>). 그림은 그 서버의 Mac 에서 Codex 이미지 생성으로 그리고, 에이전트는 Orca 의 agent-dashboard 탭에 뜹니다.</p>
        <div class="lp-foot"><span class="sp-msg ${cn.cls}">${esc(cn.msg)}</span>
          <button type="button" class="act big" data-cn-check title="맡기기 버튼이 꺼진 까닭을 봅니다">검사</button>
          <button class="act big accent" data-cn-go${cnCan() ? '' : ' disabled'}>${cn.busy ? '맡기는 중…' : 'Orca 에 맡기기'}</button></div>
      </div>
    </div>
  </section>`;
}
// The jobs worth a look: running or failed ones, and the ones done in the last day.
function cnJobsHtml() {
  const jobs = (cnJobs || []).filter(j => j.state === 'running' || j.state === 'failed' || j.state === 'published' && Date.now() / 1000 - j.updated < 86400);
  if (!jobs.length) return '';
  const ago = t => { const m = Math.round((Date.now() / 1000 - t) / 60); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : `${Math.round(m / 60)}시간 전`; };
  return `<div class="cn-jobs surface">${jobs.map(j => {
    const st = j.state === 'published' ? ['ok', '게시됨'] : j.state === 'removed' ? ['', '삭제됨'] : j.state === 'failed' ? ['bad', '실패'] : ['run', '만드는 중'];
    const steps = CN_STEPS.map(([k, l], i) => {
      const d = k === 'ref' || j.done.includes(k), next = !d && j.state === 'running' && CN_STEPS.slice(0, i).every(([x]) => x === 'ref' || j.done.includes(x));
      return `<li class="${d ? 'on' : next ? 'now' : ''}">${l}</li>`;
    }).join('');
    const pic = (f, l) => `<a href="${api.charFile(j.server, j.id, f, j.updated)}" target="_blank" rel="noopener" title="${l} — 새 탭에서 크게"><img src="${api.charFile(j.server, j.id, f, j.updated)}" alt="${l}" loading="lazy"></a>`;
    return `<article class="cn-job" data-job="${esc(j.id)}">
      <div class="cn-pics">${pic('ref', '원본')}${['full', 'bust', 'sd'].filter(f => j.sheets.includes(f)).map(f => pic(f, CN_STEPS.find(x => x[0] === f)[1] + ' 시트')).join('')}</div>
      <div class="cn-meta"><div class="cx-h"><h3>${esc(j.name)}<span class="badge">${j.driver ? '드라이버' : j.boss ? '코디네이터' : '워커'}</span></h3><code>${esc(j.who)}</code>
        <span class="cn-st ${st[0]}">${st[1]}</span><span class="cx-n">${esc(j.agent)} · ${ago(j.created)} 시작</span></div>
        <ol class="cn-steps" aria-label="진행">${steps}</ol>
        ${j.error ? `<p class="sp-msg bad">${esc(j.error)}</p>` : ''}
        <div class="cx-files">${j.handle && j.state === 'running' ? `<button type="button" class="act" data-cn-focus="${esc(j.handle)}">Orca 에서 보기</button>` : ''}
          ${j.state !== 'running' ? `<button type="button" class="act" data-cn-rm="${esc(j.id)}" data-srv="${esc(j.server)}" title="작업 폴더를 지움 (올린 캐릭터는 그대로 — 내리려면 char-publish.py --remove)">목록에서 지우기</button>` : ''}</div>
      </div></article>`;
  }).join('')}</div>`;
}
function cnBind() {
  const el = $('#cn');
  if (!el) return;
  const redraw = () => { el.outerHTML = cnHtml(); cnBind(); };
  const pick = f => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { cn.msg = 'PNG·JPEG·WebP 만 됩니다'; cn.cls = 'bad'; return redraw(); }
    if (f.size > 10 << 20) { cn.msg = '10MB 까지입니다'; cn.cls = 'bad'; return redraw(); }
    const r = new FileReader();
    r.onload = () => { cn.img = r.result; cn.fname = f.name; cn.msg = ''; redraw(); };
    r.readAsDataURL(f);
  };
  const drop = el.querySelector('.cn-drop');
  el.querySelector('[data-cn-file]').onchange = e => pick(e.target.files[0]);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); pick(e.dataTransfer.files[0]); };
  el.querySelectorAll('[data-cn-seg] button').forEach(b => {
    const k = b.closest('[data-cn-seg]').dataset.cnSeg, v = b.dataset.k;
    b.classList.toggle('on', cn[k] === v); b.setAttribute('aria-pressed', cn[k] === v);
    b.onclick = () => { cn[k] = v; redraw(); };
  });
  el.querySelectorAll('[data-cn]').forEach(f => f.oninput = f.onchange = () => {
    cn[f.dataset.cn] = f.value;
    el.querySelector('[data-cn-go]').disabled = !cnCan();
  });
  el.querySelector('[data-cn-go]').onclick = cnCreate;
  el.querySelector('[data-cn-check]').onclick = () => {
    const why = cnWhy();
    cn.msg = why.length ? why.join(' · ') : '맡길 수 있습니다'; cn.cls = why.length ? 'bad' : 'ok';
    redraw();
  };
  cnJobsBind();
}
function cnJobsBind() {
  $('#cn-jobs')?.querySelectorAll('[data-cn-focus]').forEach(b => b.onclick = () => api.focus(b.dataset.cnFocus)
    .then(x => x.status !== 200 && toast(x.body?.error || 'Orca 전환 실패')));
  $('#cn-jobs')?.querySelectorAll('[data-cn-rm]').forEach(b => b.onclick = async () => {
    const r = await api.charRemove(b.dataset.srv, b.dataset.cnRm);
    if (r.status !== 200) return toast(r.body?.error || '지우지 못했습니다');
    cnPoll();
  });
}
async function cnCreate() {
  if (!cnCan()) return;
  const say = (msg, cls = '') => { cn.msg = msg; cn.cls = cls; const el = $('#cn'); if (el) { el.outerHTML = cnHtml(); cnBind(); } };
  cn.busy = true; say('원본을 보내고 에이전트를 띄우는 중…');
  const r = await api.charCreate(cn.server, { who: cn.who, name: cn.name.trim(), look: cn.look.trim(), boss: cn.role === '1', driver: cn.role === 'd', notes: cn.notes.trim(),
    agent: cn.agent, image: cn.img.slice(cn.img.indexOf(',') + 1) });
  cn.busy = false;
  if (r.status !== 202) return say(r.body?.error || `맡기지 못했습니다 (${r.status})`, 'bad');
  const name = cn.name.trim();
  Object.assign(cn, { img: '', fname: '', who: '', name: '', look: '', notes: '' });
  say(`「${name}」 을(를) Orca 에 맡겼습니다 — 아래에서 진행을 봅니다`, 'ok');
  toast(`「${cut(name, 20)}」 캐릭터 생성을 Orca 에 맡겼습니다`);
  cnPoll();
}
// The job list, refreshed in place (the form keeps its focus): every 5 s while a job or a redraw runs and this tab is
// shown. A redraw's news rebuilds the tab unless a field in it has the focus; one done reads chars.json again.
let cxSeen = '';
async function cnPoll() {
  clearTimeout(cnTimer);
  if (route().v !== 'chars') return;
  if (document.hidden) { cnTimer = setTimeout(cnPoll, 5000); return; }
  let jobs, redraws;
  try { ({ jobs, redraws } = await api.charState()); } catch { jobs = cnJobs || []; redraws = cxRedraws; }
  const run = redraws.some(r => r.state === 'running'), rk = JSON.stringify(redraws) + (run ? Math.floor(Date.now() / 60000) : '');
  if (rk !== cxSeen) {
    const done = redraws.some(r => r.state === 'done' && !cxRedraws.some(x => x.who === r.who && x.state === 'done' && x.ended === r.ended));
    cxSeen = rk; cxRedraws = redraws;
    if (done) { chSeen = ''; await chLoad(); }
    if (!$('#view').contains(document.activeElement) || !document.activeElement.matches('input, textarea, select')) { chxMounted = false; renderChars(true); }
  }
  const before = new Set((cnJobs || []).filter(j => j.state === 'published').map(j => j.id));
  const key = JSON.stringify(jobs);
  if (key !== cnSeen) {
    cnSeen = key;
    const first = cnJobs === null;
    cnJobs = jobs;
    const el = $('#cn-jobs');
    if (el) { el.innerHTML = cnJobsHtml(); cnJobsBind(); }
    if (!first && jobs.some(j => j.state === 'published' && !before.has(j.id))) chLoad();
  }
  if (jobs.some(j => j.state === 'running') || redraws.some(r => r.state === 'running')) cnTimer = setTimeout(cnPoll, 5000);
}
// 「삭제」: a metric server runs char-publish.py --remove, then this page reads chars.json again at once (other pages
// within a minute). A person put up without a deploy (R2) loses their pictures there; a built-in one (in the deploy) is
// listed as hidden instead, for good. The last of a list stays.
async function chDelete(who, b) {
  const name = CH_INFO[who]?.[0] || who, srv = srvOn().find(x => x.live)?.id, r2 = chR2.has(who) && !(who in chBase?.art);
  if (!srv) return toast('연결된 메트릭 서버가 없습니다');
  if (!await uiConfirm(`「${name}」(${who}) 캐릭터를 영구 삭제할까요? 되돌릴 수 없습니다.\n\n${r2 ? 'R2 의 그림과 목록 항목, 메트릭 서버의 작업 폴더(원본·시트)까지 지웁니다.' : '기본 캐릭터라 다시 올릴 수 없게 목록에서 지웁니다.'} 모든 기기의 사무실에서 빠지고, 맡던 세션은 다른 캐릭터가 이어받습니다.`, { ok: '영구 삭제', danger: true })) return;
  b.disabled = true; b.textContent = '삭제 중…';
  const r = await api.charUnpublish(srv, who);
  if (r.status !== 200) { b.disabled = false; b.textContent = '삭제'; return toast(r.body?.error || `삭제하지 못했습니다 (${r.status})`); }
  delete chPool[who];
  try { localStorage.setItem('adash.chpool', JSON.stringify(chPool)); } catch {}
  chSeen = '';
  await chLoad();
  cnPoll();
  toast(`「${cut(name, 20)}」 캐릭터를 영구 삭제했습니다`);
}
function renderChars(fromPoll) {
  if (chxMounted) return;  // nothing here follows the live data closely enough to rebuild under the pointer
  const cnt = {}; [...state.sessions.filter(liveSess), ...officeDrivers(families().fams)].forEach(s => { const w = chWho(s); cnt[w] = (cnt[w] || 0) + 1; });
  const who = chxSel(), all = [...CH_BOSS, ...CH_CREW, ...CH_DRV], placed = all.filter(w => chPool[w] !== false).length;
  const group = (title, l) => `<div class="cx-grp"><h3>${title} <small>${l.filter(w => chPool[w] !== false).length}/${l.length}명 배치</small></h3>
    <div class="cx-tiles">${l.map(w => chxTile(w, cnt[w] || 0, who)).join('')}</div></div>`;
  $('#view').innerHTML = `<div class="controls cx-top"><span class="st">캐릭터 ${all.length}명 · 사무실에 ${placed}명 — 한 목록에서 모두 끄면 그 목록 전원이 배치됩니다(이 기기에만 저장). 배치는 새 세션에만 적용되고, 한번 정해진 세션의 캐릭터는 바뀌지 않습니다.</span>
      <button type="button" class="act${cn.open ? ' on' : ''}" id="cx-new" aria-expanded="${cn.open}">${cn.open ? '새 캐릭터 닫기' : '+ 새 캐릭터'}</button></div>
    ${cn.open ? cnHtml() : ''}
    <div id="cn-jobs">${cnJobsHtml()}</div>
    <div class="cx-wrap"><nav class="cx-side" aria-label="캐릭터">${group('코디네이터', CH_BOSS)}${group('워커', CH_CREW)}${CH_DRV.length ? group('드라이버', CH_DRV) : ''}</nav>${chxDetail(who, cnt[who] || 0)}</div>`;
  const again = () => { chxSave(); chxMounted = false; renderChars(); };
  const v = $('#view'), srv = () => srvOn().find(x => x.live)?.id;
  v.querySelectorAll('[data-sel]').forEach(b => b.onclick = () => { chx.sel = b.dataset.sel; again(); });
  v.querySelectorAll('#cx-fr button').forEach(b => b.onclick = () => { chx.fr = b.dataset.k; again(); });
  v.querySelectorAll('.cx-pose').forEach(b => b.onclick = () => { chx.pose = +b.dataset.pose; again(); });
  v.querySelectorAll('#cx-rk button').forEach(b => b.onclick = () => { cx.kind = b.dataset.k; again(); });
  v.querySelectorAll('#cx-rs button').forEach(b => b.onclick = () => { cx.set = b.dataset.k; again(); });
  v.querySelectorAll('#cx-role button').forEach(b => b.onclick = () => v.querySelectorAll('#cx-role button').forEach(x => {
    x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }));
  $('#cx-new').onclick = () => { cn.open = !cn.open; again(); };
  v.querySelectorAll('[data-pool]').forEach(c => c.onchange = () => {
    if (c.checked) delete chPool[c.dataset.pool]; else chPool[c.dataset.pool] = false;
    try { localStorage.setItem('adash.chpool', JSON.stringify(chPool)); } catch {}
    again();
  });
  const meta = () => ({ who, name: v.querySelector('[data-cx-meta="name"]').value.trim(), look: v.querySelector('[data-cx-meta="look"]').value.trim(),
    boss: v.querySelector('#cx-role button.on')?.dataset.k === '1', driver: v.querySelector('#cx-role button.on')?.dataset.k === 'd' });
  v.querySelector('[data-cx-save]').onclick = async e => {
    const b = e.currentTarget, m = meta();
    if (!m.name) return toast('이름이 비었습니다');
    b.disabled = true; b.textContent = '저장 중…';
    const r = await api.charMeta(srv(), m);
    b.disabled = false; b.textContent = '저장';
    if (r.status !== 200) return toast(r.body?.error || `저장하지 못했습니다 (${r.status})`);
    chSeen = ''; await chLoad();
    toast(`「${cut(m.name, 20)}」 을(를) 저장했습니다`);
  };
  v.querySelector('[data-cx-redraw]').onclick = async e => {
    const b = e.currentTarget, m = meta(), what = `${CX_KIND.find(k => k[0] === cx.kind)[1]} 세트 ${cx.set.toUpperCase()}`;
    if (!await uiConfirm(`「${chName(who)}」 의 ${what} 시트를 다시 그릴까요?\n\n서버의 Mac 에서 Codex 가 한 장을 새로 그리고, 네 세트를 다시 잘라 R2 에 올립니다(몇 분). 올라가면 모든 기기에서 바뀝니다.`, { ok: '다시 그리기' })) return;
    b.disabled = true;
    const r = await api.charRedraw(srv(), { ...m, name: CH_INFO[who][0], look: CH_INFO[who][1], boss: CH_BOSS.includes(who), driver: CH_DRV.includes(who), kind: cx.kind, set: cx.set });
    if (r.status !== 202) { b.disabled = false; return toast(r.body?.error || `시작하지 못했습니다 (${r.status})`); }
    cxRedraws = [...cxRedraws.filter(x => x.who !== who), { ...r.body.redraw, server: srv() }];
    toast(`${what} 을(를) 다시 그리기 시작했습니다`);
    again();
  };
  v.querySelectorAll('[data-cx-del]').forEach(b => b.onclick = () => chDelete(b.dataset.cxDel, b));
  v.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => navigator.clipboard?.writeText(b.dataset.copy)
    .then(() => toast('명령을 복사했습니다'), () => toast('복사하지 못했습니다')));
  if (cn.open) cnBind(); else cnJobsBind();
  chxMounted = true;
  if (!fromPoll) cnPoll();
}

function renderAgents() {
  if (charMode) return renderOffice();
  const { fams, solos } = families();
  const fv = fams.filter(liveFam), sv = solos.filter(liveSess);
  // 「서버별 보기」: one block per server that is on, in list order. A family belongs to its coordinator's server.
  const famSrv = f => (f.coord || f.members[0])?.server;
  const top = state.sessions.filter(s => !s.parent), up = agView === 'wt' ? coordOf(fams) : null;
  const one = x => agView === 'wt' ? wtHtml(top, fams, up, x)
    : agentsHtml(fv.filter(f => !x || famSrv(f) === x.id), sv.filter(s => !x || s.server === x.id), x);
  const seg = `<div class="controls ag-controls"><span class="seg" id="ag-view"><button data-k="tree">코디네이터 트리</button><button data-k="wt">워크트리별</button><button data-k="map">관계 지도</button><button data-k="tl">타임라인</button></span>${stalledAllBtn()}</div>`;
  if (agView === 'map' || agView === 'tl') {  // the flow views: one picture over every server that is on
    $('#view').innerHTML = seg + (agView === 'map' ? mapHtml() : tlHtml());
    $('#view').dataset.ag = agView;
    agViewBind();
    if (agView === 'map') mapBind(); else { tlBind(); tlFill(); }
    return;
  }
  const h = srvView === 'split' && multiSrv() ? srvOn().map(one).join('').replace('sec-h srv-h', 'sec-h srv-h first') : one(null);
  const html = seg + testsHtml() + (h || '<div class="empty">표시할 에이전트가 없습니다.</div>');
  // morph over the same view drawn last time (dataset.ag), a full draw after another tab or view
  const v = $('#view');
  morph(v, html, !(v.dataset.ag === agView && v.querySelector(':scope > .ag-controls')));
  v.dataset.ag = agView;
  agViewBind();
  { const el = $('#view .tests-sec'); if (el) el.ontoggle = () => testsOpen = el.open; }  // survives live re-renders
  $('#view').querySelectorAll('.card[data-path]').forEach(c => c.onclick = () => openSession(c.dataset.path));
  $('#view').querySelectorAll('[data-fold]').forEach(b => b.onclick = e => { e.stopPropagation(); foldAll(b.dataset.fold === 'open'); });
  $('#view').querySelectorAll('[data-ttoggle]').forEach(b => b.onclick = e => {
    if (e.target.closest('a')) return;
    e.stopPropagation();
    const k = b.dataset.ttoggle, cur = b.closest('.tk').classList.contains('open') || b.querySelector('.tk-arrow')?.textContent === '▾';
    famMin[k] = !cur;
    try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
    { const sv = saveScroll(); renderAgents(); restoreScroll(sv); }
  });
  $('#view').querySelectorAll('[data-ftoggle]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const k = 'drvfin:' + b.dataset.ftoggle;
    famMin[k] = !famMin[k];
    try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
    { const sv = saveScroll(); renderAgents(); restoreScroll(sv); }
  });
  $('#view').querySelectorAll('[data-dtoggle]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const k = 'drv:' + b.dataset.dtoggle, d = families().fams.flatMap(f => f.drivers || []).find(x => x.handle === b.dataset.dtoggle);
    famMin[k] = (d ? drvOpen(d) : !famMin[k]) ? (d ? drvFoldSnap(d) : { at: Date.now() }) : false;  // fold remembers what it saw, so only news reopens it
    try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
    { const sv = saveScroll(); renderAgents(); restoreScroll(sv); }
  });
  $('#view').querySelectorAll('[data-toggle]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const f = (function find(list) { for (const x of list) { if (x.key === b.dataset.toggle) return x; const r = find(x.subs); if (r) return r; } })(families().fams);
    if (!f) return;
    famMin[f.key] = !isMin(f);
    try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
    { const sv = saveScroll(); renderAgents(); restoreScroll(sv); }
  });
  $('#view').querySelectorAll('[data-wtoggle]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const k = 'wt:' + b.dataset.wtoggle;
    famMin[k] = !famMin[k];
    try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
    { const sv = saveScroll(); renderAgents(); restoreScroll(sv); }
  });
  $('#view').querySelectorAll('[data-jump]').forEach(a => a.onclick = e => { e.preventDefault(); e.stopPropagation(); wtJump(a.dataset.jump); });
  $('#view').querySelectorAll('[data-wtgo]').forEach(a => a.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    const k = a.dataset.wtgo;
    if (famMin['wt:' + k]) { famMin['wt:' + k] = false; try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {} renderAgents(); }
    document.getElementById(wtId(k))?.scrollIntoView({ block: 'start' });
  });
  wtMark();
}

// 「워크트리별」 보기: top-level sessions grouped by the worktree they run in (placeKey; per server too once more than
// one is on, since the same path on two Macs is two worktrees). Subagents stay folded into their parent's card.
// Inside a worktree the coordinator → worker relation is kept as a small tree. A worker whose coordinator runs in
// another worktree gets a one-line link up to it, and that coordinator lists those workers per worktree.
const wtKey = s => (multiSrv() ? (s.server || '') + '|' : '') + placeKey(s.place);
const wtId = k => 'wt-' + [...k].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
// The family each worker sits under in the coordinator tree, so script-driven workers resolve to the session that
// opened the script, as they do there.
function coordOf(fams) {
  const m = new Map();
  m.head = new Map();  // coordinator path -> the family it heads, for folding its block like the tree view does
  const walk = f => { if (f.coord) m.head.set(f.coord.path, f); f.workers.forEach(w => m.set(w.path, f)); f.subs.forEach(x => { if (x.coord) m.set(x.coord.path, f); walk(x); }); };
  fams.forEach(walk);
  return m;
}
// A small stand-in for a session drawn in another worktree: role, name, state and that worktree; it links to the card.
function wtProxy(x) {
  const st = status(x), r = x.role === 'coordinator' ? ['coord', '코디네이터'] : isSubCoord(x) ? ['subcoord', '하위 코디네이터'] : ['worker', '워커'];
  return `<a class="wt-proxy wt-px-${r[0]}" href="#s=${encodeURIComponent(x.path)}" data-jump="${esc(x.path)}" title="${esc(placeLabel(x.place))} 의 카드로 이동"><span class="badge ${r[0]}">${r[1]}</span><b class="wt-px-nm">${esc(nameOf(x))}</b>${pill(st, x)}<span class="wt-px-wt">▣ ${esc(wtShort(x.place))}</span><span class="wt-px-go">카드로 이동 ↗</span></a>`;
}
// Each worktree holds, ordered by state like the tree view: the families whose coordinator runs there (drawn by
// famHtml, folding included), its solo sessions, and per coordinator elsewhere a block headed by that coordinator's
// stand-in with its workers (and sub-trees) that run here.
function wtHtml(top, fams, up, srv) {
  const inSrv = x => !srv || x.server === srv.id;
  const all = [], flat = f => { all.push(f); f.subs.forEach(flat); };
  fams.forEach(flat);
  const secs = new Map(), sec = k => secs.get(k) || secs.set(k, { key: k, items: [], ext: new Map() }).get(k);
  const addExt = (k, pf, it) => {
    const S = sec(k);
    let g = S.ext.get(pf.key);
    if (!g) { S.ext.set(pf.key, g = { pf, list: [], r: 9, started: '' }); S.items.push(g); }
    g.list.push(it); g.r = Math.min(g.r, it.r); if (it.started > g.started) g.started = it.started;
  };
  for (const f of all) {
    if (!f.coord || !inSrv(f.coord) || !liveFam(f)) continue;
    const k = wtKey(f.coord), pf = up.get(f.coord.path), it = { f, r: famRank(f) - (famPinned(f) ? PIN_LEAD : 0), started: f.started };
    if (!pf) sec(k).items.push(it);
    else if (!pf.coord || wtKey(pf.coord) !== k) addExt(k, pf, it);  // a sub-tree whose parent runs elsewhere
  }
  // Script drivers move to their ticket's worktree, under a stand-in of the coordinator that opened them; their workers
  // there are drawn inside the driver block.
  const drvAt = new Map();  // moved driver handle -> its worktree key
  const tkAt = new Map();  // worktree key -> every driver drawn there, for the checkbox plan under its header
  for (const f of all) {
    if (!f.coord || !inSrv(f.coord) || !liveFam(f)) continue;
    for (const d of famDrivers(f)) {
      const k = drvWtKey(d, f);
      if (k && liveDrv(d)) (tkAt.get(k) || tkAt.set(k, []).get(k)).push(d);
      if (!k || k === wtKey(f.coord) || !liveDrv(d)) continue;
      drvAt.set(d.handle, k);
      addExt(k, f, { d, place: drvPlace(d.handle), r: drvRank(d), started: d.workers.map(w => w.started || '').sort().pop() || '' });
    }
  }
  // Coordinator-less families (their coordinator is outside the window) count as "elsewhere" for every worker.
  for (const s of top) {
    if (!inSrv(s) || up.head.has(s.path) || !liveSess(s)) continue;
    if (s.viaHandle && drvAt.get(s.viaHandle) === wtKey(s)) continue;  // drawn in its driver's block
    const pf = up.get(s.path), k = wtKey(s), it = { s, r: sessRank(s) - (s.pinned ? PIN_LEAD : 0), started: s.started || '' };
    if (!pf) sec(k).items.push(it);
    else if (!pf.coord || wtKey(pf.coord) !== k) addExt(k, pf, it);
  }
  // Worktrees under a coordinator come first, grouped by their top coordinator: its own worktree, then the ones its
  // workers and drivers run in. Worktrees with only solo sessions follow. Inside a group (and among the solo ones) by state.
  const rootOf = f => { for (let n = 0; f.coord && up.get(f.coord.path) && n < 8; n++) f = up.get(f.coord.path); return f.key; };
  const byState = (a, b) => a.r - b.r || b.started.localeCompare(a.started);
  const list = [...secs.values()].map(x => {
    const own = x.items.find(it => it.f && !up.get(it.f.coord.path)), ext = x.items.find(it => it.list);
    return { ...wtSec(x, tkAt.get(x.key)), root: own ? rootOf(own.f) : ext ? rootOf(ext.pf) : null, head: !!own };
  }).filter(x => x.html);
  const groups = new Map();
  for (const x of list) if (x.root) (groups.get(x.root) || groups.set(x.root, []).get(x.root)).push(x);
  const lead = xs => xs.find(x => x.head) || xs.slice().sort(byState)[0];
  const ordered = [...groups.values()].sort((a, b) => byState(lead(a), lead(b))).map(xs => xs.sort((a, b) => b.head - a.head || byState(a, b)));
  // A group or solo worktree holding a pinned item (its r lowered by PIN_LEAD) leads the whole list, in the same order.
  const blocks = [...ordered, ...list.filter(x => !x.root).sort(byState).map(x => [x])], pinG = xs => +!xs.some(x => pinnedR(x.r));
  list.splice(0, list.length, ...blocks.filter(xs => !pinG(xs)).flat(), ...blocks.filter(pinG).flat());
  const n = list.reduce((a, x) => a + x.n, 0);
  const fold = `<span class="fold-all"><button class="act" data-fold="open" title="코디네이터 묶음·드라이버·티켓·저장소를 모두 펼침">모두 펼치기</button><button class="act" data-fold="min" title="모두 최소화">모두 최소화</button></span>`;
  const head = srv ? `<div class="sec-h srv-h">${srvTitle(srv)}<span>에이전트 ${n} · 워크트리 ${list.length}</span>${fold}</div>` : `<div class="sec-h"><h2>에이전트 ${n}</h2><span>워크트리 ${list.length}</span>${fold}</div>`;
  if (!list.length) return srv ? head + '<div class="empty srv-empty">표시할 에이전트가 없습니다.</div>' : '';
  // Sections wrap in sort order and share each line equally (two on a line take half each, a lone one the full width);
  // the span (1–3) sets how narrow a section may get, so a wide one starts a new line rather than squeeze.
  return head + `<div class="wt-wrap"><div class="wt-tiles">${list.map(x => `<div class="wt-tile s${x.span}">${x.html}</div>`).join('')}</div></div>`;
}
const WT_ST = ['stalled', 'wait', 'run', 'bg', 'idle', 'done'];
function wtSec({ key, items }, drivers = []) {
  // Sessions drawn here, for the header: family members in this worktree that pass the filters, plus their coordinators.
  const ss = new Set();
  for (const it of items) for (const x of it.list || [it]) {
    if (x.s) ss.add(x.s);
    else if (x.d) x.d.workers.filter(m => wtKey(m) === key && liveSess(m)).forEach(m => ss.add(m));
    else x.f.members.filter(m => wtKey(m) === key && (m === x.f.coord || liveSess(m))).forEach(m => ss.add(m));
  }
  const arr = [...ss], min = famMin['wt:' + key], drvs = items.flatMap(it => it.list || [it]).filter(x => x.d);
  if (!arr.length && !drvs.length) return { n: 0 };
  const folded = it => +!!(it.f && shut(it.f)) - (pinnedR(it.r) ? 2 : 0);  // pinned first, minimised coordinators after expanded ones
  items.sort((a, b) => folded(a) - folded(b) || a.r - b.r || b.started.localeCompare(a.started));
  // span: columns (1–3) the section takes in the worktree tile grid, from its widest row — a card row's length, an open
  // driver's own tile span, 3 for an expanded coordinator family.
  let span = 1;
  const want = n => { span = Math.max(span, Math.min(3, n)); };
  const grp = x => x.f ? 0 : x.d ? 1 : 2;  // under a coordinator: sub-trees, then drivers, then plain workers (as in famHtml)
  const grid = (its, solo) => {
    let out = '', cells = [];
    const flush = () => { if (cells.length) { want(cells.length); out += `<div class="grid">${cells.join('')}</div>`; } cells = []; };
    for (const it of its) {
      if (it.list) { flush(); out += `<div class="family nested wt-ext st-${famStatus(it.list.map(x => ({ st: x.f ? x.f.st : x.d ? drvSt(x.d) : status(x.s) })))}"><div class="wt-px-row"><div class="grid">${it.pf.coord ? wtProxy(it.pf.coord)
        : `<div class="wt-proxy off"><span class="badge coord">코디네이터</span><b class="wt-px-nm">${esc(ownerName(it.pf.handle))}</b><span class="wt-px-wt">추적 범위 밖</span></div>`}</div></div><div class="tree">${grid(it.list.sort((a, b) => grp(a) - grp(b) || a.r - b.r || b.started.localeCompare(a.started)))}</div></div>`; }
      else if (it.d) { flush(); const h = driverHtml(it.d, true); want(h.startsWith(TILE) ? +h.slice(TILE.length, h.indexOf('-->')) : 1); out += cellsJoin([h]); }
      else if (it.f) { if (shut(it.f)) cells.push(miniFam(it.f)); else { flush(); want(3); out += famHtml(it.f, key); } }
      else cells.push(card(it.s, solo && it.s.role === 'solo' ? 'solo' : ''));
    }
    flush();
    return out;
  };
  const p = arr.find(s => s.place)?.place || drvs[0]?.place;
  const cnt = {}; arr.forEach(s => { const st = status(s); cnt[st] = (cnt[st] || 0) + 1; });
  const nc = arr.filter(s => s.role === 'coordinator').length, nw = arr.filter(s => s.role === 'worker').length, ns = arr.length - nc - nw;
  const cross = items.filter(it => it.list).reduce((a, it) => a + it.list.filter(x => !x.d).length, 0);
  const name = roomName(p);
  const body = min ? '' : drivers.map(d => ticketsHtml(d, filtering())).join('') + grid(items, true);
  const html = `<section class="wt-sec st-${famStatus(arr.map(m => ({ st: status(m) })))}" id="${wtId(key)}" data-wtkey="${esc(key)}">
    <div class="wt-h" title="${esc(p?.path || '')}"><span class="wt-proj">${esc(p?.project || '')}</span><h3>▣ ${esc(name)}</h3>${p?.branch && p.branch !== name ? `<span class="wt-br">⎇ ${esc(p.branch)}</span>` : ''}${srvBadge(arr[0])}
      <span class="wt-cnt"><span>에이전트 <b>${arr.length}</b></span>${nc ? `<span>코디네이터 <b>${nc}</b></span>` : ''}${nw ? `<span>워커 <b>${nw}</b></span>` : ''}${ns ? `<span>단독 <b>${ns}</b></span>` : ''}${drvs.length ? `<span title="이 워크트리의 티켓을 맡은 스크립트 드라이버">드라이버 <b>${drvs.length}</b></span>` : ''}${cross ? `<span title="코디네이터가 다른 워크트리에 있는 워커">다른 워크트리 코디네이터 소속 <b>${cross}</b></span>` : ''}</span>
      <span class="wt-pills">${WT_ST.filter(k => cnt[k]).map(k => `<ds-pill state="${k}">${ST_LABEL[k]} ${cnt[k]}</ds-pill>`).join('')}</span>
      <button class="tgl" data-wtoggle="${esc(key)}">${min ? '▸ 펼치기' : '▾ 최소화'}</button></div>
    ${body}</section>`;
  return { n: arr.length, html, span: min ? 1 : span, r: Math.min(...items.map(it => it.r)), started: items.map(it => it.started).sort().pop() || '' };
}
// A relation link scrolls to its target card and marks it for a moment; a folded worktree is opened first, and a
// target that is not on screen (filtered out, another tab) opens the session instead.
let wtFlash = null;
function wtJump(path) {
  const s = state.sessions.find(x => x.path === path), k = s && wtKey(s);
  // Open what hides the target: its worktree, and every folded family above it.
  let changed = false;
  if (k && famMin['wt:' + k]) { famMin['wt:' + k] = false; changed = true; }
  const up = coordOf(families().fams);
  for (let f = up.get(path), n = 0; f && n < 8; f = f.coord && up.get(f.coord.path), n++) if (isMin(f)) { famMin[f.key] = false; changed = true; }
  if (changed) { try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {} renderAgents(); }
  const sel = `.card[data-path="${CSS.escape(path)}"]`, el = $('#view').querySelector(sel);
  if (!el) return openSession(path);
  el.scrollIntoView({ block: 'center' });  // not smooth: a live re-render restores the scroll it saved and would cut a smooth one short
  wtFlash = { sel, until: Date.now() + 1800 };
  wtMark();
}
function wtMark() {
  if (!wtFlash || Date.now() > wtFlash.until) return (wtFlash = null);
  const el = $('#view').querySelector(wtFlash.sel);
  if (!el) return;
  el.classList.add('wt-flash');
  setTimeout(() => el.classList.remove('wt-flash'), wtFlash.until - Date.now());
}

// ---------- compare (live bars, keyed so widths animate) ----------
const METRICS = {
  cost: { label: '비용', v: a => a.cost, f: usd, parts: a => a.parts, colors: ['--s-input', '--s-write', '--s-read', '--s-out'], names: ['입력', '캐시 쓰기', '캐시 읽기', '출력'] },
  ctx: { label: '현재 컨텍스트', v: a => a.ctx, f: fmt },
  turns: { label: '턴', v: a => a.turns, f: fmt },
  tokens: { label: '총 토큰', v: a => Object.values(a.tok).reduce((p, q) => p + q, 0), f: fmt, parts: a => a.tok, colors: ['--s-input', '--s-write', '--s-read', '--s-out'], names: ['입력', '캐시 쓰기', '캐시 읽기', '출력'] },
  output: { label: '출력 토큰', v: a => a.output, f: fmt },
  both: { label: '스킬 + MCP', v: a => a.both ?? (a.skills + a.mcp), f: fmt, use: 'both_use', unit: '스킬·MCP', nm: n => n.startsWith('mcp:') ? 'MCP · ' + mcpName(n.slice(4)) : n },
  useInj: { label: '스킬·MCP 주입 토큰', v: a => a.useInj ?? sumUse(a.uses?.inj_use), f: fmt, use: 'inj_use', unit: '스킬·MCP', tok: 1, nm: n => n.startsWith('mcp:') ? 'MCP · ' + mcpName(n.slice(4)) : n },
  useCarry: { label: '스킬·MCP 누적 토큰', v: a => a.useCarry ?? sumUse(a.uses?.carry_use), f: fmt, use: 'carry_use', unit: '스킬·MCP', tok: 1, nm: n => n.startsWith('mcp:') ? 'MCP · ' + mcpName(n.slice(4)) : n },
  useCost: { label: '스킬·MCP 누적 비용', v: a => a.useCost ?? sumUse(a.uses?.cost_use), f: usd, use: 'cost_use', unit: '스킬·MCP', tok: 1, nm: n => n.startsWith('mcp:') ? 'MCP · ' + mcpName(n.slice(4)) : n },
};
const GROUPS = { agent: '에이전트별', family: '코디네이터 그룹별', model: '모델별' };
// Skill / MCP metrics can also be grouped by the skill or server itself (bars stacked by the models that used it).
// 「서버별」 joins once more than one metric server is on.
const groupsAll = () => multiSrv() ? { ...GROUPS, server: '서버별' } : GROUPS;
const groupsFor = m => METRICS[m].use ? { name: METRICS[m].unit + '별', ...groupsAll() } : groupsAll();
let cmp = { metric: 'cost', group: 'agent', view: 'total', span: 24, unit: 60, tod: [0, 24] }, cmpMounted = false;
try { Object.assign(cmp, JSON.parse(localStorage.getItem('adash.cmp') || '{}')); } catch {}
// 「시간당」 view: metrics that can be split by the hour the turn happened in.
const HOURLY = { cost: h => h[4], tokens: h => h[0] + h[1] + h[2] + h[3], output: h => h[3] };
const VIEWS = { total: '합계', hourly: '시간별' }, SPANS = { 1: '1시간', 6: '6시간', 24: '24시간', 72: '72시간', 168: '7일' };
const WEEK = 168;  // the 7-day span also reads /api/history (sessions older than the live window), grouped per agent only
const UNITS = { 60: '1시간', 30: '30분', 15: '15분', 5: '5분' };  // bar width in minutes (server slots are 5 min)
if (!VIEWS[cmp.view]) cmp.view = 'total';
if (!SPANS[cmp.span]) cmp.span = 24;
if (!UNITS[cmp.unit]) cmp.unit = 60;
if (!Array.isArray(cmp.tod) || !(cmp.tod[0] < cmp.tod[1])) cmp.tod = [0, 24];
const unitOf = () => cmp.span === WEEK && cmp.unit < 15 ? 15 : cmp.unit;  // 5-minute bars over a week would be sub-pixel
const groupOf = () => cmp.view === 'hourly' && cmp.span === WEEK ? 'agent' : cmp.group;
if (cmp.view === 'hourly' && !HOURLY[cmp.metric]) cmp.metric = 'cost';
if (!METRICS[cmp.metric]) cmp.metric = 'cost';  // a saved metric may no longer exist (e.g. the old tool count)
if (!groupsFor(cmp.metric)[cmp.group]) cmp.group = 'agent';

function cmpItems(group = cmp.group) {
  const top = state.sessions.filter(s => !s.parent && liveSess(s));
  if (group === 'name') {
    // Every session counts its own calls (subagents included), keyed by skill or MCP server.
    const M = METRICS[cmp.metric], by = new Map();
    for (const s of state.sessions.filter(x => (!onlyLive || x.live || Date.now() - (msOf(x.last_ts) || 0) < LIVE_GRACE) && (!onlyOpen() || inOpen(x)))) {
      for (const [k, c] of Object.entries(useOf(s, M.use) || {})) {
        let g = by.get(k);
        if (!g) by.set(k, g = { key: 'u:' + k, name: M.nm ? M.nm(k) : k, live: false, users: new Set(), models: {}, a: { skills: 0, mcp: 0, both: 0, [cmp.metric]: 0 } });
        g.a[cmp.metric] += c; g.live ||= s.live; g.users.add(s.parent || s.path);
        const mk = modelKey(s.model); g.models[mk] = (g.models[mk] || 0) + c;
      }
    }
    return [...by.values()].map(g => ({ ...g, st: g.live ? 'run' : 'idle', sub: `에이전트 ${g.users.size} · ${Object.entries(g.models).sort((a, b) => b[1] - a[1]).map(([k, c]) => `${k} ${M.f(c)}`).join(' · ')}`,
      segs: Object.entries(g.models).sort((a, b) => b[1] - a[1]).map(([k, c]) => [c, `var(--m-${k})`, k]) }));
  }
  if (group === 'agent') return top.map(s => {
    const a = agg(s);
    return { key: s.path, id: s.id, kind: s.kind, name: nameOf(s), model: s.model, live: a.live, st: subBg(s, a, status(s)), a, sub: `${multiSrv() ? srvName(s.server) + ' · ' : ''}${ROLE[s.role]} · ${modelName(s.model)}${a.subs.length ? ' · 서브 ' + a.subs.length : ''}`, go: () => openSession(s.path) };
  });
  const groups = new Map();
  const put = (key, name, sub, s, go) => {
    const a = agg(s);
    let g = groups.get(key);
    if (!g) groups.set(key, g = { key, name, sub, model: s.model, live: false, go, n: 0, a: { cost: 0, costKnown: true, parts: { input: 0, cache_write: 0, cache_read: 0, output: 0 }, tok: { input: 0, cache_write: 0, cache_read: 0, output: 0 }, turns: 0, tools: 0, output: 0, ctx: 0, slots: {} } });
    g.n++; g.live ||= a.live;
    g.a.cost += a.cost || 0; g.a.costKnown &&= a.costKnown && a.cost != null;
    for (const k in g.a.parts) { g.a.parts[k] += a.parts[k] || 0; g.a.tok[k] += a.tok[k] || 0; }
    g.a.turns += a.turns; g.a.tools += a.tools; g.a.skills = (g.a.skills || 0) + a.skills; g.a.mcp = (g.a.mcp || 0) + a.mcp;
    g.a.uses = Object.fromEntries(Object.keys(a.uses).map(k => [k, mergeUse([g.a.uses?.[k], a.uses[k]])])); g.a.output += a.output; g.a.ctx = Math.max(g.a.ctx, a.ctx); g.a.slots = mergeSlots([g.a.slots, a.slots]);
  };
  if (group === 'model') top.forEach(s => put(modelName(s.model), modelName(s.model), '', s, null));
  else if (group === 'server') top.forEach(s => put('srv:' + s.server, srvName(s.server) || '서버 미상', '', s, null));
  else {
    const { fams, solos } = families();
    // Workers launched by a driver script form their own row under their coordinator, so drivers compare side by side.
    fams.forEach(f => {
      const cname = f.coord ? nameOf(f.coord) : '코디네이터 (범위 밖)', go = f.coord ? () => openSession(f.coord.path) : null;
      const drv = Object.fromEntries((f.drivers || []).map(d => [d.handle, d]));
      const hasDrv = Object.keys(drv).length > 0;
      f.members.forEach(s => {
        const d = s.viaHandle && drv[s.viaHandle];
        if (d) put('d:' + d.handle, `${cname} › ⚙ ${termOwner(d.handle).t?.title || d.title}`, (tk => `드라이버 · 티켓 ${tk.length > 5 ? tk.slice(0, 5).join('·') + ` 외 ${tk.length - 5}` : tk.join('·') || '–'}`)([...new Set((ticketsOf(d) || []).map(k => k.pkg))]), s, go);
        else put('f:' + f.key, cname, hasDrv ? '코디네이터 본인 · 직속' : '', s, go);
      });
    });
    solos.forEach(s => put(s.path, nameOf(s), '단독', s, () => openSession(s.path)));
  }
  for (const g of groups.values()) {
    if (group === 'model' || group === 'server') g.sub = `에이전트 ${g.n}`;
    else if (!g.sub) g.sub = `코디네이터 트리 · 에이전트 ${g.n}`;
    else if (g.key.startsWith('d:') || g.sub === '코디네이터 본인 · 직속') g.sub += ` · 에이전트 ${g.n}`;
    if (!g.a.costKnown && g.a.cost === 0) g.a.cost = null;
  }
  return [...groups.values()];
}

function renderCompare() {
  if (!groupsFor(cmp.metric)[cmp.group] && cmp.group === 'server') cmp.group = 'agent';  // back to one server
  const M = METRICS[cmp.metric];
  if (!cmpMounted) {
    const hourly = cmp.view === 'hourly';
    $('#view').innerHTML = `<div class="controls">
        <div class="seg" id="seg-v">${Object.entries(VIEWS).map(([k, l]) => `<button data-k="${k}">${l}</button>`).join('')}</div>
        <div class="seg" id="seg-m">${Object.entries(METRICS).filter(([k]) => !hourly || HOURLY[k]).map(([k, m]) => `<button data-k="${k}">${m.label}</button>`).join('')}</div>
        <div class="seg" id="seg-g">${Object.entries(hourly ? (cmp.span === WEEK ? { agent: GROUPS.agent } : groupsAll()) : groupsFor(cmp.metric)).map(([k, l]) => `<button data-k="${k}">${l}</button>`).join('')}</div>
        ${hourly ? `<div class="seg" id="seg-u" title="막대 하나의 시간 폭">${Object.entries(UNITS).map(([k, l]) => `<button data-k="${k}"${cmp.span === WEEK && +k < 15 ? ' disabled title="7일 범위에서는 15분 이상"' : ''}>${l}</button>`).join('')}</div>
        <div class="seg" id="seg-s" title="표시 범위">${Object.entries(SPANS).map(([k, l]) => `<button data-k="${k}">최근 ${l}</button>`).join('')}</div>
        <span class="tod" title="하루 중 이 시간대의 막대만 보여 줍니다">시간대
          <select id="tod-a" class="field">${Array.from({ length: 24 }, (_, i) => `<option value="${i}">${String(i).padStart(2, '0')}시</option>`).join('')}</select> –
          <select id="tod-b" class="field">${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}">${String(i + 1).padStart(2, '0')}시</option>`).join('')}</select>
          <button id="tod-all">전체</button><button id="tod-work">08–20시</button></span>` : ''}</div>
      <div class="legend" id="cmp-leg"></div>
      <div class="cmp" id="cmp"></div>
      <div class="st" id="cmp-note" style="margin-top:8px"></div>`;
    for (const [id, key] of [['#seg-v', 'view'], ['#seg-m', 'metric'], ['#seg-g', 'group'], ['#seg-u', 'unit'], ['#seg-s', 'span']])
      $(id)?.querySelectorAll('button').forEach(b => b.onclick = () => {
        cmp[key] = ['span', 'unit'].includes(key) ? +b.dataset.k : b.dataset.k;
        if (key === 'span') cmpMounted = false;  // the 7-day span narrows the group and unit buttons
        if (key === 'view') { cmpMounted = false; if (cmp.view === 'hourly') { if (!HOURLY[cmp.metric]) cmp.metric = 'cost'; if (cmp.group === 'name') cmp.group = 'agent'; } }
        if (key === 'metric') { cmpMounted = false; if (cmp.group === 'name' && !METRICS[cmp.metric].use) cmp.group = 'agent'; }  // group buttons depend on the metric
        try { localStorage.setItem('adash.cmp', JSON.stringify(cmp)); } catch {} $('#cmp').innerHTML = ''; renderCompare(); });
    const setTod = (a, b) => { cmp.tod = a < b ? [a, b] : [b, a]; if (cmp.tod[0] === cmp.tod[1]) cmp.tod = [0, 24]; try { localStorage.setItem('adash.cmp', JSON.stringify(cmp)); } catch {} renderCompare(); };
    if ($('#tod-a')) {
      $('#tod-a').onchange = $('#tod-b').onchange = () => setTod(+$('#tod-a').value, +$('#tod-b').value);
      $('#tod-all').onclick = () => setTod(0, 24);
      $('#tod-work').onclick = () => setTod(8, 20);
    }
    cmpMounted = true;
  }
  document.querySelectorAll('#seg-m button').forEach(b => b.classList.toggle('on', b.dataset.k === cmp.metric));
  document.querySelectorAll('#seg-g button').forEach(b => b.classList.toggle('on', b.dataset.k === groupOf()));
  document.querySelectorAll('#seg-v button').forEach(b => b.classList.toggle('on', b.dataset.k === cmp.view));
  document.querySelectorAll('#seg-s button').forEach(b => b.classList.toggle('on', +b.dataset.k === cmp.span));
  document.querySelectorAll('#seg-u button').forEach(b => b.classList.toggle('on', +b.dataset.k === unitOf()));
  if ($('#tod-a')) { $('#tod-a').value = cmp.tod[0]; $('#tod-b').value = cmp.tod[1]; }
  if (cmp.view === 'hourly') return renderHourly();
  $('#cmp-leg').innerHTML = M.use && cmp.group !== 'name' ? (() => {
      const tot = mergeUse(cmpItems().map(i => i.a.uses?.[M.use]));
      return Object.entries(tot).sort((a, b) => b[1] - a[1]).map(([k, c]) => `<span><i style="background:${useColor(k)}"></i>${esc(M.nm ? M.nm(k) : k)} ${M.f(c)}</span>`).join('') + `<span>막대 색 = ${M.unit}</span>`;
    })() : M.parts ? M.names.map((n, i) => `<span><i style="background:var(${M.colors[i]})"></i>${n}</span>`).join('')
    : ['opus', 'fable', 'sonnet', 'haiku', 'gpt'].map(k => `<span><i style="background:var(--m-${k})"></i>${k}</span>`).join('') + `<span>${cmp.group === 'name' ? '막대 색 = 호출한 모델 비율' : '막대 색 = 모델'}</span>`;
  const items = cmpItems().filter(i => M.v(i.a) != null && !(M.use && !M.v(i.a))).sort((a, b) => M.v(b.a) - M.v(a.a));  // usage metrics skip rows with no calls
  const unpriced = cmp.metric === 'cost' ? cmpItems().filter(i => M.v(i.a) == null).length : 0;
  const max = Math.max(1e-9, ...items.map(i => M.v(i.a)));
  const box = $('#cmp'), seen = new Set();
  const useRows = M.use && cmp.group !== 'name';
  if (useRows) useRank = Object.fromEntries(Object.entries(mergeUse(items.map(i => i.a.uses?.[M.use]))).sort((a, b) => b[1] - a[1]).map(([k], i) => [k, i]));
  if (useRows) items.forEach(it => {
    const e = Object.entries(it.a.uses?.[M.use] || {}).sort((a, b) => b[1] - a[1]);
    it.segs = e.map(([k, c]) => [c, useColor(k), M.nm ? M.nm(k) : k]);
    it.sub = e.length ? e.map(([k, c]) => `${M.nm ? M.nm(k) : k} ${M.f(c)}`).join(' · ') : `${M.unit} 호출 없음`;
  });
  items.forEach((it, idx) => {
    seen.add(it.key);
    let row = box.querySelector(`.row[data-k="${CSS.escape(it.key)}"]`);
    if (!row) {
      row = document.createElement('div'); row.className = 'row'; row.dataset.k = it.key;
      row.innerHTML = `<div class="nm"><b><span class="dot"></span><span class="n"></span></b><span class="st s"></span></div><div class="track"></div><div class="val"></div>`;
    }
    row.onclick = it.go || null;
    row.style.cursor = it.go ? 'pointer' : 'default';
    row.querySelector('.dot').className = 'dot' + (it.live ? ' live' : '');
    row.className = 'row st-' + (it.st || (it.live ? 'run' : 'idle'));
    row.querySelector('.n').textContent = it.name;
    row.querySelector('.s').textContent = it.sub;
    const v = M.v(it.a), track = row.querySelector('.track');
    const segs = it.segs || (M.parts ? Object.values(M.parts(it.a)).map((x, i) => [x, `var(${M.colors[i]})`]) : [[v, `var(--m-${modelKey(it.model)})`]]);
    while (track.children.length > segs.length) track.lastChild.remove();
    while (track.children.length < segs.length) { const d = document.createElement('div'); d.style.width = '0'; track.appendChild(d); }
    const pv = M.parts || it.segs ? segs.reduce((a, s) => a + s[0], 0) || 1 : v || 1;
    segs.forEach(([x, c], i) => { const d = track.children[i]; d.style.background = c; d.style.width = (v / max * 100 * (x / pv)) + '%'; d.title = it.segs ? `${segs[i][2]} ${M.f(x)}` : M.parts ? `${M.names[i]} ${M.f(x)}` : ''; d.textContent = useRows ? M.f(x) : ''; d.className = useRows ? 'cnt' : ''; });
    row.querySelector('.val').innerHTML = `${M.f(v)}${!it.a.costKnown && cmp.metric === 'cost' ? '+' : ''}<small>${cmp.metric === 'cost' && it.a.turns ? usd(v / it.a.turns) + '/턴' : ''}</small>`;
    if (box.children[idx] !== row) box.insertBefore(row, box.children[idx] || null);
  });
  [...box.children].forEach(r => { if (!seen.has(r.dataset.k)) r.remove(); });
  if (useRows) $('#cmp-leg').innerHTML = Object.entries(useRank).map(([k]) => `<span><i style="background:${useColor(k)}"></i>${esc(M.nm ? M.nm(k) : k)} ${M.f(mergeUse(items.map(i => i.a.uses?.[M.use]))[k])}</span>`).join('') + `<span>막대 색 = ${M.unit} · 칸 안 숫자 = ${M.tok ? M.label.replace('스킬·MCP ', '') : '호출 횟수'}</span>`;
  if (!items.length) box.innerHTML = `<div class="empty">${cmp.group === 'name' ? `호출된 ${M.unit}가 없습니다.` : '비교할 에이전트가 없습니다.'}</div>`;
  $('#cmp-note').textContent = (unpriced ? `단가가 없는 에이전트 ${unpriced}개는 비용 비교에서 빠졌습니다. pricing.json 에 단가를 넣으면 포함됩니다. ` : '') + '비용은 API 단가 환산 추정치입니다 (Claude: claude-api 기준 · GPT: OpenAI Standard 단가). '
    + (METRICS[cmp.metric].tok ? '스킬·MCP 토큰은 호출 다음 턴의 컨텍스트 증가로 근사합니다 (같은 턴의 병렬 호출은 균등 분배). 주입 = 한 번 들어간 양 · 누적 = 이후 압축 전까지 매 턴 다시 읽힌 합 · 비용 = 누적을 첫 턴 캐시 쓰기, 이후 캐시 읽기 단가로 환산. ' : '')
    + (cmp.group === 'name' ? ({ skills: '스킬 호출 = Claude Skill 도구 + Codex SKILL.md 읽기. ', mcp: 'MCP 호출 = mcp__<서버>__ 도구 호출. ', both: '스킬(Skill 도구·SKILL.md 읽기)과 MCP 서버 호출을 함께 셉니다. ' }[cmp.metric]) + '서브에이전트 호출도 포함합니다. ' : cmp.group !== 'model' ? '서브에이전트 사용량은 부모 에이전트에 합산합니다. ' : '') + '값은 실시간으로 갱신됩니다.';
}

// ---------- compare · per hour (stacked bars, one colour per group) ----------
const HR_SLOTS = 7;  // categorical slots --c1..--c7; the rest fold into 기타
// Round axis step: 1, 2 or 5 × 10^k so gridlines read $50, $100 … rather than $66.22.
const niceStep = raw => { const p = 10 ** Math.floor(Math.log10(raw)), f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
const hrColor = new Map();  // group key -> slot; a group keeps its colour while it stays in the top slots
// /api/history, fetched only while the 7-day span is on screen and refreshed every 5 minutes (sooner while the
// server is still building it).
let hist = null, histAt = 0, histBusy = false;
function needHist() {
  if (histBusy || Date.now() - histAt < 300e3) return;
  histBusy = true;
  api.history().then(d => { hist = d; histAt = Date.now() - (d?.scanning ? 270e3 : 0); })
    .catch(() => { histAt = Date.now() - 240e3; })
    .finally(() => { histBusy = false; if (route().v === 'compare' && cmp.view === 'hourly') renderCompare(); });
}
// Per-agent rows for the 7-day span: the live sessions' rows plus older sessions from /api/history, a subagent
// folded into its parent agent the same way agg() does for live ones.
function weekItems() {
  const items = cmpItems('agent'), byId = new Map(items.map(it => [it.kind + ':' + it.id, it]));
  if (onlyLive || onlyOpen() || !hist) return items;  // past sessions are neither running nor open in Orca (or Brzo)
  const ss = hist.sessions || [], titles = Object.fromEntries(ss.filter(x => !x.parent).map(x => [x.kind + ':' + x.id, x.title]));
  for (const x of ss) {
    const id = x.kind + ':' + (x.parent || x.id);
    let it = byId.get(id);
    if (!it) byId.set(id, it = { key: 'h:' + id, id: x.parent || x.id, kind: x.kind, name: titles[id] || (x.parent || x.id).slice(0, 8), model: x.model, a: { slots: {} } }), items.push(it);
    it.a = { ...it.a, slots: mergeSlots([it.a.slots, x.slots]) };
  }
  return items;
}
function renderHourly() {
  const week = cmp.span === WEEK, M = METRICS[cmp.metric], H = HOURLY[cmp.metric], box = $('#cmp'), U = unitOf(), per = U / 5;  // server slots per bar
  if (week) needHist();
  const now = Math.floor(Date.now() / (U * 6e4)), n = Math.max(1, cmp.span * 60 / U), lo = now - n + 1;
  const off = new Date().getTimezoneOffset(), localMin = b => b * U - off, at = b => new Date(b * U * 6e4);  // bar index -> local clock
  const [ta, tb] = cmp.tod, todOn = ta > 0 || tb < 24;
  // Bars shown: inside the span and starting within the chosen time of day; the hours between are cut out.
  const vis = [];
  for (let b = lo; b <= now; b++) { const hod = (((localMin(b) % 1440) + 1440) % 1440) / 60; if (hod >= ta && hod < tb) vis.push(b); }
  const shown = new Set(vis);
  // 5-minute slots -> bars of U minutes, keeping only the bars shown
  const rebin = ss => { const o = {}; for (const [k, v] of Object.entries(ss || {})) { const b = Math.floor(k / per); if (!shown.has(b)) continue; const t = o[b] ||= [0, 0, 0, 0, 0]; v.forEach((x, i) => t[i] += x); } return o; };
  const items = (week ? weekItems() : cmpItems(groupOf())).map(it => ({ ...it, bins: rebin(it.a.slots) }))
    .map(it => ({ ...it, tot: Object.values(it.bins).reduce((a, h) => a + H(h), 0) }))
    .filter(it => it.tot > 0).sort((a, b) => b.tot - a.tot);
  const top = items.slice(0, HR_SLOTS), rest = items.slice(HR_SLOTS), keys = new Set(top.map(i => i.key));
  for (const k of [...hrColor.keys()]) if (!keys.has(k)) hrColor.delete(k);
  const used = new Set(hrColor.values());
  for (const it of top) if (!hrColor.has(it.key)) { let c = 1; while (used.has(c)) c++; hrColor.set(it.key, c); used.add(c); }
  const series = top.map(it => ({ key: it.key, name: it.name, tot: it.tot, h: it.bins, c: `var(--c${hrColor.get(it.key)})`, go: it.go }));
  if (rest.length) series.push({ key: '~', name: `기타 ${rest.length}개`, tot: rest.reduce((a, i) => a + i.tot, 0), h: mergeSlots(rest.map(i => i.bins)), c: 'var(--m-other)' });
  const todTxt = todOn ? ` · ${String(ta).padStart(2, '0')}–${String(tb).padStart(2, '0')}시만` : '';
  $('#cmp-leg').innerHTML = series.map(x => `<span><i style="background:${x.c}"></i>${esc(x.name)} <b>${M.f(x.tot)}</b></span>`).join('') + (series.length ? `<span>최근 ${SPANS[cmp.span]}${todTxt} 합계 · 막대 = ${UNITS[U]} · 색 = ${(groupsAll()[groupOf()] || GROUPS.agent).replace('별', '')}</span>` : '');
  $('#cmp-note').textContent = `시간은 이 기기의 현지 시각입니다. 각 턴의 사용량을 그 턴이 끝난 시각의 ${UNITS[U]} 칸에 넣습니다. 상위 7개 그룹에만 색을 주고 나머지는 「기타」로 묶습니다. `
    + (todOn ? '시간대 밖의 시간은 그래프에서 잘라 내고, 날짜가 바뀌는 곳에 점선을 긋습니다. ' : '')
    + (week ? `7일 범위는 지금 대시보드가 보고 있는 세션에 지난 기록(5분마다 갱신${hist ? ', 마지막 ' + hhmm(new Date(hist.updated * 1000).toISOString()) : ''})을 더해 에이전트별로만 나눕니다${onlyLive || onlyOpen() ? ` — 「${onlyLive ? '실행 중만' : onlyOrca ? 'Orca 에 열린 것만' : 'Brzo 에 열린 것만'}」이 켜져 있어 지난 기록은 빠졌습니다` : ''}. ` : '')
    + (cmp.metric === 'cost' ? '비용은 API 단가 환산 추정치이며, 단가가 없는 모델의 턴은 빠집니다. ' : '') + (groupOf() !== 'model' ? '서브에이전트 사용량은 부모 에이전트에 합산합니다. ' : '') + '값은 실시간으로 갱신됩니다.';
  if (week && !hist && !onlyLive && !onlyOpen()) { box.innerHTML = '<div class="empty">지난 7일 기록을 불러오는 중입니다…</div>'; return; }
  if (!series.length) { box.innerHTML = `<div class="empty">최근 ${SPANS[cmp.span]}${todTxt} 동안 사용량이 없습니다.${week && hist?.scanning ? '<br><small>서버가 지난 기록을 아직 모으는 중입니다.</small>' : ''}</div>`; return; }
  const val = (x, b) => (x.h[b] ? H(x.h[b]) : 0);
  const col = vis.map(b => series.reduce((a, x) => a + val(x, b), 0));
  const multiDay = new Set(vis.map(b => Math.floor(localMin(b) / 1440))).size > 1;
  const w = box.clientWidth - 24 || 600, h = (narrow() ? 200 : 260) + (multiDay ? 12 : 0);
  const pl = 48, pr = 6, pt = 10, pb = multiDay ? 34 : 22, iw = w - pl - pr, ih = h - pt - pb, bw = iw / Math.max(1, vis.length);
  const top0 = Math.max(1e-9, ...col), tick = niceStep(top0 / 4), nt = Math.ceil(top0 / tick), max = tick * nt, y = v => pt + ih - v / max * ih;
  let g = `<svg width="${w}" height="${h}" class="hr-chart">`;
  for (let i = 0; i <= nt; i++) { const v = tick * i; g += `<line x1="${pl}" x2="${w - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${pl - 5}" y="${y(v) + 3}" text-anchor="end">${M.f(v)}</text>`; }
  const gap = bw > 6 ? Math.min(4, bw * 0.2) : bw > 3 ? 1 : 0;
  vis.forEach((b, k) => {
    const x = pl + k * bw + gap / 2, bwid = Math.max(1, bw - gap);
    let base = 0;
    for (const s of series) {
      const v = val(s, b);
      if (v <= 0) continue;
      const y0 = y(base), y1 = y(base + v), hh = y0 - y1;
      // 2px panel-coloured gap between stacked segments, dropped when a segment is too thin to keep it
      g += `<rect x="${x}" y="${y1}" width="${bwid}" height="${hh > 3 ? hh - 2 : Math.max(hh, 0.5)}" fill="${s.c}"/>`;
      base += v;
    }
  });
  // Axis labels land on round clock times: the smallest of these minute steps that leaves ~44px per label.
  const stepMin = [5, 10, 15, 30, 60, 120, 180, 240, 360, 720, 1440].find(m => m >= U && iw / (vis.length * U / m) >= 44) || 1440;
  const hm = d => `${d.getHours()}${d.getMinutes() ? ':' + String(d.getMinutes()).padStart(2, '0') : '시'}`;
  const WD = '일월화수목금토';
  let prevDay = null, dated = multiDay;  // a single-day chart puts the date on its first tick
  vis.forEach((b, k) => {
    const x = pl + k * bw, d = at(b), day = Math.floor(localMin(b) / 1440), newDay = day !== prevDay;
    if (newDay && k > 0) g += `<line x1="${x}" x2="${x}" y1="${pt}" y2="${pt + ih}" stroke="var(--muted)" stroke-dasharray="3 3" opacity=".6"/>`;
    if (multiDay && newDay) g += `<text x="${x + 2}" y="${h - 4}" class="day">${d.getMonth() + 1}/${d.getDate()} (${WD[d.getDay()]})</text>`;
    if (!(((localMin(b) % stepMin) + stepMin) % stepMin)) { g += `<text x="${x}" y="${pt + ih + 14}" text-anchor="${k ? 'middle' : 'start'}">${dated ? '' : `${d.getMonth() + 1}/${d.getDate()} `}${hm(d)}</text>`; dated = true; }
    prevDay = day;
  });
  vis.forEach((b, k) => { g += `<rect class="hit" data-k="${k}" x="${pl + k * bw}" y="${pt}" width="${bw}" height="${ih}" fill="transparent"/>`; });
  box.innerHTML = g + '</svg>';
  const tip = $('#tip');
  box.querySelectorAll('.hit').forEach(r => {
    const k = +r.dataset.k, b = vis[k], d0 = at(b), d1 = at(b + 1);
    r.onmousemove = e => {
      const rows = series.map(s => [s, val(s, b)]).filter(([, v]) => v > 0).sort((a, c) => c[1] - a[1]);
      const t = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const html = `<b>${d0.getMonth() + 1}/${d0.getDate()} (${WD[d0.getDay()]}) ${t(d0)}–${t(d1)}</b> · ${M.label} ${M.f(col[k])}`
        + (rows.length ? rows.map(([s, v]) => `<br><i class="sw" style="background:${s.c}"></i>${esc(s.name)} <b>${M.f(v)}</b>`).join('') : '<br>사용 없음');
      tip.show(html, e);
    };
    r.onmouseleave = () => tip.hide();
  });
}

// ---------- run detail (reached from links on other screens) ----------
// ---------- 「구현 ① 프로젝트」 티켓 진행 (/api/impl-progress) ----------
// A workflow-canvas impl-project run (구현 ①) dispatches one 구현 ② run per ticket; each ticket's checkboxes live in its
// worktree ledger. One box per ① run: totals, then every ticket of its 1-map.txt in topological order (also the ones no
// ② run has reached yet), each opening to its checkbox list. The closing 「완료」 checkbox is listed but greyed and left
// out of the totals. Fetched on demand (not in the snapshot), re-read at most every 8 s while the view re-renders.
const ipCache = {};  // query string -> {at, json, data, busy}
const ipOpen = new Set();  // launch + ticket key of opened ticket rows; survives live re-renders
function ipGet(q, again) {
  const k = new URLSearchParams(q).toString(), c = ipCache[k] ||= { at: 0, json: '', data: null };
  if (!c.busy && Date.now() - c.at > 8000) {
    c.busy = true;
    api.implProgress(q).then(d => {
      c.busy = false; c.at = Date.now();
      const j = JSON.stringify(d);
      if (j !== c.json) { c.json = j; c.data = d; again(); }
    }).catch(() => { c.busy = false; c.at = Date.now(); });
  }
  return c.data;
}
const IP_ST = { todo: '미착수', running: '진행 중', blocked: '막힘', finishing: '마무리 중', done: '완료', out: '범위 밖' };
const IP_CB = { done: '완료', committed: '커밋됨 · 마감 중', running: '실행 중', pending: '대기', blocked: '막힘' };
const ipStep = x => x.status === 'done' || x.status === 'committed' ? 'done' : x.status === 'running' ? 'run' : x.status === 'blocked' ? 'blocked' : '';
// A ticket whose checkboxes are all done is 완료 only once its 구현 ② run has nothing left: after the last checkbox the run
// still goes on (다음 회차 · 소비자 실서버 대조 · 브랜치 통합 검증 · 완료 보고). While that run has a task that is not
// completed / failed / cancelled the ticket is 마무리 중. An untracked run (old, other machine) counts as finished.
const ipRunOpen = id => (state.orca.tasks[id] || []).some(t => !['completed', 'failed', 'cancelled'].includes(t.status));
function ipLive(list) {
  return (list || []).map(p => {
    const tickets = p.tickets.map(t => t.state === 'done' && t.child?.runId && ipRunOpen(t.child.runId) ? { ...t, state: 'finishing' } : t);
    return { ...p, tickets, summary: { ...p.summary, tickets_done: tickets.filter(t => !t.separate && t.state === 'done').length,
                                       finishing: tickets.filter(t => t.state === 'finishing').length } };
  });
}
function implProgressHtml(list) {
  if (!list?.length) return '';
  return ipLive(list).map(p => {
    const s = p.summary, pct = s.total ? Math.round(s.done / s.total * 100) : 0;
    const row = t => {
      const id = p.launch + ':' + t.key, open = ipOpen.has(id), c = t.current, work = t.items.filter(x => !x.closing);
      const st = t.state === 'todo' ? (t.child ? '착수 전' : '미착수') : IP_ST[t.state];
      const tip = t.state === 'finishing' ? `체크박스는 모두 끝 · ② ${t.child.launch} 가 마무리 단계(통합 검증·완료 보고 등) 진행 중` : t.ledger ? `장부 ${t.ledger}` : t.separate ? '이 실행이 디스패치하지 않는 티켓' : t.child ? `② ${t.child.launch} · 장부 없음` : '② 실행 없음';
      return `<div class="tk ip-t ${t.separate ? 'ip-out' : ''} ${open ? 'open' : ''}">
        <div class="tk-h" ${t.items.length ? `data-iptoggle="${esc(id)}"` : ''} title="${esc(tip)}"><span class="tk-arrow">${t.items.length ? (open ? '▾' : '▸') : ''}</span>
          <span class="ip-layer" title="1-map.txt 순서·층">${t.layer ?? '–'}</span><span class="tk-key">${esc(t.key)}</span><b>${esc(t.label || '')}</b>${t.repo ? `<span>${esc(t.repo)}</span>` : ''}${t.unmapped ? '<span class="st">맵 밖</span>' : ''}
          ${c && t.state !== 'done' && t.state !== 'finishing' ? `<span class="ip-cur ${c.status}" title="${esc(c.cb + ' ' + c.text)}">${esc(c.cb)} ${esc(cut(c.text, 28))} · ${IP_CB[c.status]}</span>` : ''}
          <span class="tk-bar">${t.total ? pbar({ steps: work.map(ipStep) }) : ''}</span>
          <span class="ip-n">${t.total != null ? `<b>${t.done}/${t.total}</b>` : t.separate ? '' : '<span class="st" title="장부가 없어 체크박스 수를 모름 (Jira 는 읽지 않음)">?/?</span>'}</span>
          <span class="ip-st ${t.state}">${st}${t.state === 'todo' && !t.total ? '<small> (수 미상)</small>' : ''}</span></div>
        ${open ? `<div class="tk-body">${t.items.map(x => `<div class="cbr ip-cb ${x.closing ? 'closing' : ''}" title="${esc(x.raw || '')}"><span class="cbn">${esc(x.cb)}</span><span class="ip-cbt">${esc(x.text)}</span><span class="st">${esc(x.kind || '')}</span><span class="tkc ${x.status === 'running' ? 'run' : x.status}">${IP_CB[x.status]}</span>${x.closing ? '<span class="st">합계 제외</span>' : ''}</div>`).join('')}</div>` : ''}</div>`;
    };
    return `<div class="box ip"><h3>구현 ① 티켓 진행 <span class="st">${esc(p.title)}${p.epic ? ' · 에픽 ' + esc(p.epic) : ''}${p.runId ? ' · ' + esc(p.runId) : ''}</span></h3>
      <div class="pline ip-sum"><span>체크박스 <b>${s.done}/${s.total}</b> (${pct}%)</span><span>완료 티켓 <b>${s.tickets_done}/${s.tickets}</b>${s.finishing ? ` · 마무리 중 ${s.finishing}` : ''}</span>${s.unknown ? `<span class="st" title="장부가 아직 없는 티켓은 체크박스 수를 몰라 합계에 들지 않음">수 미상 티켓 ${s.unknown}</span>` : ''}<span class="st">「완료」 마감 칸은 합계 제외</span></div>
      <div class="tks">${p.tickets.map(row).join('')}</div></div>`;
  }).join('');
}
function implProgressBind(again) {
  $('#view').querySelectorAll('[data-iptoggle]').forEach(b => b.onclick = e => {
    if (e.target.closest('a')) return;
    e.stopPropagation();
    const k = b.dataset.iptoggle;
    if (ipOpen.has(k)) ipOpen.delete(k); else ipOpen.add(k);
    again();
  });
}
// The same progress in the agent list, under its coordinator (expanded family and folded card): one line of totals per ①
// run and the tickets as chips grouped by repository like the driver plan's ticketStrip — done/total and, while it runs,
// the current checkbox. 범위 밖 (separate-run) tickets are left out. One unfiltered fetch serves every coordinator.
const IP_TKC = { done: 'done', finishing: 'bg', running: 'run', blocked: 'fail', todo: 'pending' };
const ipListAgain = () => route().v === 'agents' && !charMode && agView !== 'map' && agView !== 'tl' && (() => { const sv = saveScroll(); renderAgents(); restoreScroll(sv); })();
function ipOfFam(f) {
  const hs = [f.handle, ...(f.extra || [])].filter(Boolean);
  return hs.length ? ipLive(ipGet({}, ipListAgain) || []).filter(p => hs.includes(p.coordinator) && p.tickets.some(t => !t.separate)) : [];
}
function ipListHtml(f) {
  return ipOfFam(f).map(p => {
    const s = p.summary, pct = s.total ? Math.round(s.done / s.total * 100) : 0;
    const ts = p.tickets.filter(t => !t.separate), groups = [];
    for (const t of ts) { const r = t.repo || '저장소 미상'; let g = groups.find(x => x.repo === r); if (!g) groups.push(g = { repo: r, items: [] }); g.items.push(t); }
    const chip = t => {
      const cls = IP_TKC[t.state] || 'pending', c = t.state !== 'done' && t.state !== 'finishing' && t.current;
      const n = t.total != null ? `${t.done}/${t.total}` : '?/?';
      const st = t.state === 'todo' ? (t.child ? '착수 전' : '미착수') : IP_ST[t.state];
      const tip = `${t.key}${t.label ? ' ' + t.label : ''}${t.repo ? ' · ' + t.repo : ''} · ${st} · 체크박스 ${n}${t.total == null ? ' (장부 없음 · 수 미상)' : ''}${t.state === 'finishing' ? '\n체크박스는 모두 끝 · ② 실행이 마무리 단계 진행 중' : ''}${c ? `\n현재 ${c.cb} ${c.text} · ${IP_CB[c.status]}` : ''}`;
      return `<span class="tkc ${cls} ip-c" title="${esc(tip)}"><i>${TK_IC[cls] || '·'}</i>${t.label ? `${esc(t.label)} <span class="ip-c-key">${esc(t.key)}</span>` : esc(t.key)} <b>${n}</b>${c ? `<span class="ip-c-cur">${esc(c.cb)}</span>` : ''}</span>`;
    };
    return `<div class="ip-list"><div class="pline"><b>구현 ① 티켓 진행</b> ${p.runId ? `<a href="#r=${esc(p.runId)}" onclick="event.stopPropagation()" title="Run 상세에서 티켓별 체크박스 목록">${esc(cut(p.title, 40))}</a>` : esc(cut(p.title, 40))} · 체크박스 <b>${s.done}/${s.total}</b> (${pct}%) · 완료 티켓 <b>${s.tickets_done}/${s.tickets}</b>${s.finishing ? ` · 마무리 중 <b>${s.finishing}</b>` : ''}${s.unknown ? ` · <span title="장부가 아직 없어 체크박스 수를 모르는 티켓 — 합계에 들지 않음">수 미상 ${s.unknown}</span>` : ''}</div>
      <div class="xp-strip">${groups.map(g => `<div class="xp-grp"><span class="xp-repo-n">${esc(g.repo)}</span><div class="cbr">${g.items.map(chip).join('')}</div></div>`).join('')}</div></div>`;
  }).join('');
}

function renderRun(id) {
  const run = state.orca.runs.find(r => r.id === id);
  if (!run) { $('#view').innerHTML = '<a class="back" href="#agents" onclick="history.length > 1 && (history.back(), event.preventDefault())">← 뒤로</a><div class="empty">Run 을 찾을 수 없습니다 (최근 Run 만 추적).</div>'; return; }
  const tasks = state.orca.tasks[run.id] || [];
  const workers = Object.fromEntries(state.orca.workers.filter(w => w.runId === run.id).map(w => [w.taskId, w]));
  const sessByTask = Object.fromEntries(state.sessions.filter(s => s.task_id).map(s => [s.task_id, s]));
  const coord = state.sessions.find(s => s.own_handle === run.coordinator_handle && !s.parent);
  const byId = Object.fromEntries(tasks.map(t => [t.id, t]));
  const depsOf = t => { try { return JSON.parse(t.deps || '[]'); } catch { return []; } };
  const depth = {};
  const lvl = (t, seen = new Set()) => {
    if (depth[t.id] !== undefined) return depth[t.id];
    if (seen.has(t.id)) return 0; seen.add(t.id);
    const ds = depsOf(t).map(i => byId[i]).filter(Boolean);
    return depth[t.id] = ds.length ? 1 + Math.max(...ds.map(x => lvl(x, seen))) : 0;
  };
  tasks.forEach(t => lvl(t));
  const stages = [];
  tasks.forEach(t => (stages[depth[t.id]] ||= []).push(t));
  const raw = Object.fromEntries((runFull?.tasks || []).map(x => [x.id, x.result]));
  const result = t => { try { return JSON.parse(raw[t.id] || 'null') || (t.outcome ? { outcome: t.outcome } : null); } catch { return null; } };
  const counts = tasks.reduce((a, t) => (a[t.status] = (a[t.status] || 0) + 1, a), {});
  const wcost = tasks.reduce((a, t) => a + (sessByTask[t.id]?.cost || 0), 0);
  const start = tasks.map(t => toDate(t.created_at)).sort((a, b) => a - b)[0];
  const end = new Date(Math.max(...tasks.map(t => t.completed_at ? new Date(t.completed_at) : new Date())));
  const span = Math.max(1, end - start);
  const gantt = tasks.map(t => {
    const s0 = toDate(t.created_at), e0 = t.completed_at ? new Date(t.completed_at) : new Date();
    return `<tr><td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.display_name || t.task_title || t.id)}</td><td style="min-width:120px">
      <div style="position:relative;height:14px;background:var(--bg);border-radius:3px">
      <div style="position:absolute;left:${(s0 - start) / span * 100}%;width:${Math.max(0.5, (e0 - s0) / span * 100)}%;top:0;bottom:0;background:${STATUS_COLOR(t.status)};border-radius:3px"></div></div></td>
      <td class="n" style="width:56px">${dur(t.created_at, t.completed_at)}</td></tr>`;
  }).join('');
  $('#view').innerHTML = `<a class="back" href="#agents" onclick="history.length > 1 && (history.back(), event.preventDefault())">← 뒤로</a>
    <h2 class="d">${esc(run.objective)}</h2>
    <div class="sub-h">${run.id} · 생성 ${ago(run.created_at)}</div>
    <div class="rel box"><b>상위 코디네이터</b>${coord ? `<a href="#s=${encodeURIComponent(coord.path)}">${esc(nameOf(coord))}</a> ${modelChip(coord.model)} <span class="st">${usd(coord.cost)} · ${coord.turns}턴</span>` : `${ownerLink(run.coordinator_handle)} <span class="st">${ownerNote(run.coordinator_handle)}</span>`}</div>
    <div class="kpis">
      <div class="kpi"><span>태스크</span><b>${tasks.length}</b></div>
      ${Object.entries(counts).map(([k, v]) => `<div class="kpi"><span>${esc(k)}</span><b style="color:${STATUS_COLOR(k)}">${v}</b></div>`).join('')}
      <div class="kpi"><span>워커 비용 합계</span><b>${usd(wcost)}</b></div>
      <div class="kpi"><span>경과</span><b>${dur(tasks[0]?.created_at, tasks.every(t => t.completed_at) ? end.toISOString() : null)}</b></div>
    </div>
    ${implProgressHtml(ipGet({ run: run.id }, () => route().v === 'run' && route().id === id && (() => { const sv = saveScroll(); renderRun(id); restoreScroll(sv); })()))}
    <div class="box"><h3>태스크 관계도 <span class="st">코디네이터 → deps 단계 순 · 노드를 누르면 워커 세션</span></h3><div class="gwrap" id="run-graph"></div></div>
    <div class="box"><h3>타임라인</h3><div class="tscroll"><table>${gantt}</table></div></div>`;
  runGraph(run, tasks, stages, depsOf, workers, result, sessByTask, coord);
  implProgressBind(() => { const sv = saveScroll(); renderRun(id); restoreScroll(sv); });
}

function runGraph(run, tasks, stages, depsOf, workers, result, sessByTask, coord) {
  const el = $('#run-graph');
  const NW = 230, NH = 58, CG = 64, RG = 12, PAD = 14;
  const cols = [[{ id: 'coord' }], ...stages.map(st => st || [])];
  const H = Math.max(...cols.map(c => c.length)) * (NH + RG) - RG + PAD * 2;
  const W = cols.length * (NW + CG) - CG + PAD * 2;
  const pos = {};
  cols.forEach((c, ci) => { const top = (H - (c.length * (NH + RG) - RG)) / 2; c.forEach((n, ri) => pos[n.id] = { x: PAD + ci * (NW + CG), y: top + ri * (NH + RG) }); });
  const edge = (a, b, cls) => { const p = pos[a], q = pos[b]; if (!p || !q) return ''; const x1 = p.x + NW, y1 = p.y + NH / 2, x2 = q.x - 6, y2 = q.y + NH / 2, mx = (x1 + x2) / 2; return `<path class="gedge ${cls}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" marker-end="url(#arr)"/>`; };
  let edges = '';
  for (const t of tasks) {
    const deps = depsOf(t).filter(d => pos[d]);
    if (!deps.length) edges += edge('coord', t.id, 'coord');
    for (const d of deps) edges += edge(d, t.id, 'dep');
  }
  const box = (id, x, y, color, title, l2, l3) => `<g class="rnode gnode" data-id="${esc(id)}" transform="translate(${x},${y})">
      <rect width="${NW}" height="${NH}" rx="7" fill="var(--bg)" stroke="${color}"/><rect width="5" height="${NH}" rx="2" fill="${color}"/>
      <text x="14" y="18">${esc(cut(title, 30))}</text><text class="m" x="14" y="35">${esc(cut(l2, 38))}</text><text class="m" x="14" y="50">${esc(cut(l3, 38))}</text></g>`;
  let nodes = box('coord', pos.coord.x, pos.coord.y, 'var(--coord)', '코디네이터' + (coord ? ' · ' + nameOf(coord) : ''), coord ? `${modelName(coord.model)} · ${coord.turns}턴 · ctx ${fmt(coord.ctx_now)}` : run.coordinator_handle, coord ? `비용 ${usd(coord.cost)} · 태스크 ${tasks.length}` : `태스크 ${tasks.length}`);
  for (const t of tasks) {
    const r = result(t), w = workers[t.id], s = sessByTask[t.id];
    const model = s?.model || w?.model || '';
    nodes += box(t.id, pos[t.id].x, pos[t.id].y, STATUS_COLOR(t.status), t.display_name || t.task_title || t.id,
      `${t.status}${r?.outcome ? ' · ' + r.outcome : ''} · ${dur(t.created_at, t.completed_at)}`,
      s ? `${modelName(model)} · ${s.turns}턴 · ${usd(s.cost)}` : modelName(model));
  }
  el.style.overflow = 'auto';
  el.innerHTML = `<svg width="${W}" height="${H}" style="width:${W}px;cursor:default"><defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--muted)"/></marker></defs>${edges}${nodes}</svg>`;
  const tip = $('#tip'), byId = Object.fromEntries(tasks.map(t => [t.id, t]));
  el.querySelectorAll('.rnode').forEach(g => {
    const t = byId[g.dataset.id];
    g.onclick = () => { const s = t ? sessByTask[t.id] : coord; if (s) openSession(s.path); };
    if (!t) return;
    g.onmousemove = e => {
      const r = result(t);
      tip.show(`<b>${esc(t.display_name || t.task_title)}</b><br>${esc(t.status)} · ${dur(t.created_at, t.completed_at)}${r?.body ? '<br>' + esc(r.body.replace(/\/private\/tmp\S+\//g, '…/')).replace(/\n/g, '<br>') : ''}`, e);
    };
    g.onmouseleave = () => tip.hide();
  });
}

// ---------- session detail ----------
// ---------- script driver detail (#dr=<handle>): a driver terminal is a coordinator without a session ----------
// Found as a family's script driver (with the tickets it drove), as the head of a family whose run a script owns, or
// from its runs and Orca terminal alone. The page reuses the coordinator's orchestration parts: plan bar, checkbox flow,
// tickets, E2E runs and the worker table. It has no transcript, so no chat, metrics or log.
function driverOf(h) {
  const fams = (function all(fs) { return fs.flatMap(f => [f, ...all(f.subs)]); })(families().fams);
  for (const f of fams) { const d = famDrivers(f).find(x => x.handle === h); if (d) return { ...d, owner: f.coord }; }
  const head = fams.find(f => !f.coord && f.handle === h);
  const runs = IX.runsByCoord[h] || [], t = termOwner(h);
  if (!head && !runs.length && !t.t) return null;
  const workers = head ? head.workers : state.sessions.filter(s => s.role === 'worker' && s.coord_handle === h && !s.parent);
  return { handle: h, title: t.title || 'script', workers, runs: head?.runs || runs, owner: null };
}
function renderDriver(h) {
  const d = driverOf(h), back = '<a class="back" href="#agents" onclick="history.length > 1 && (history.back(), event.preventDefault())">← 뒤로</a>';
  if (!d) { $('#view').innerHTML = back + '<div class="empty">드라이버를 찾을 수 없습니다 (Orca 터미널·Run 목록에 없음).</div>'; return; }
  const dd = { path: 'drv:' + h, own_handle: h };  // key for the flow selection; own_handle feeds wpChart
  const o = termOwner(h), t = o.t, st = drvSt(d), p = drvPlace(h), by = o.by;
  const ws = byRank(d.workers, sessRank), wp = workerPlan(h);
  const n = k => ws.filter(w => status(w) === k).length, cost = ws.reduce((a, w) => a + (agg(w).cost || 0), 0);
  const last = ws.map(w => w.last_ts).filter(Boolean).sort().pop(), first = ws.map(w => w.started).filter(Boolean).sort()[0];
  const rel = [
    d.owner && `<div class="rel"><b>코디네이터</b><a href="#s=${encodeURIComponent(d.owner.path)}">${esc(nameOf(d.owner))}</a> ${modelChip(d.owner.model)}</div>`,
    by && by !== d.owner && `<div class="rel"><b>연 세션</b><a href="#s=${encodeURIComponent(by.path)}">${esc(nameOf(by))}</a></div>`,
    d.drove?.length && `<div class="rel"><b>맡은 티켓</b>${d.drove.map(esc).join(' · ')}</div>`,
    d.runs.length && `<div class="rel"><b>Run</b>${d.runs.map(r => { const ts = state.orca.tasks[r.id] || [];
      return `<a href="#r=${r.id}">${esc(cut(r.objective, 60))}</a> <span class="st">태스크 ${ts.filter(x => SETTLED_T.includes(x.status)).length}/${ts.length}</span>`; }).join(' · ')}</div>`,
  ].filter(Boolean).join('');
  const tk = ticketsHtml(d), e2e = e2eDriverHtml(d);
  $('#view').innerHTML = `${back}
    <h2 class="d">⚙ ${esc(d.title)}</h2>
    <div class="sub-h"><span class="badge subcoord">스크립트 드라이버</span> · <b title="${esc(p?.path || '')}">▣ ${esc(placeLabel(p))}</b>${srvBadge(d.owner) ? ' · ' + srvBadge(d.owner) : ''}<br>${esc(h)}${first ? ` · 첫 워커 ${esc(new Date(toDate(first)).toLocaleString('ko-KR', { hour12: false }))}` : ''}${t ? '' : ' · Orca 터미널 목록에 없음 (종료됨 또는 다른 기기)'}</div>
    <div class="c-top" style="margin:-4px 0 12px">${pill(st, { last_ts: last, state_reason: '' })}${t && !t.connected ? '<span class="badge" style="color:var(--bad)">연결 끊김</span>' : ''}<span class="acts">${t?.connected ? focusBtn(h, true) : ''}</span></div>
    ${rel ? `<div class="box">${rel}</div>` : ''}
    <div class="box o-sum">${wp ? wpBar(wp, planExtra(d.owner, h)) : ''}<div class="pline"><span>워커 <b>${ws.length}</b></span><span>실행 중 <b style="color:var(--run)">${n('run')}</b></span>${n('wait') ? `<span>입력 대기 <b>${n('wait')}</b></span>` : ''}${n('stalled') ? `<span>응답 없음 <b style="color:var(--bad)">${n('stalled')}</b></span>` : ''}<span>워커 합계 비용 <b>${usd(cost)}</b></span></div></div>
    ${wp ? `<div class="box"><h3>체크박스 흐름 <span class="st">${wp.byDeps ? 'deps 순서' : 'deps 없음 · 만든 순서'}</span></h3>${flowBox(dd, wp)}
      <details id="d-wpchart" ${openState.wpchart ? 'open' : ''}><summary class="st">시간 추이 (계획 · 생성 · 완료)</summary><div id="wp-chart" style="margin-top:8px"></div></details></div>` : ''}
    ${tk || e2e ? `<div class="box"><h3>티켓</h3>${tk}${e2e}</div>` : ''}
    ${ws.length ? `<div class="box"><h3>워커 <span class="st">실행 중 ${n('run')} · 합계 비용 ${usd(cost)} · 합계 턴 ${fmt(ws.reduce((x, w) => x + agg(w).turns, 0))}</span></h3>${workerTable(dd, ws, wp)}</div>` : '<div class="box st">이 드라이버가 띄운 워커 세션이 아직 없습니다.</div>'}
    ${testsTabHtml(testRunsUnder(ws.map(w => w.path), [h]), true)}`;
  testHistLoad()?.then(ok => ok && route().v === 'driver' && route().id === h && reDetail());
  if (wp) flowBind(dd);
  workerTableBind(dd);
  const wc = $('#d-wpchart');
  if (wc) { wc.ontoggle = () => { openState.wpchart = wc.open; if (wc.open) wpChart(dd); }; if (wc.open) wpChart(dd); }
  $('#view').querySelectorAll('[data-ttoggle]').forEach(b => b.onclick = e => {
    if (e.target.closest('a')) return;
    famMin[b.dataset.ttoggle] = !b.closest('.tk').classList.contains('open');
    try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
    reDetail();
  });
}
function renderSession(navigated) {
  if (navigated) chPickOpen = false;
  const d = detail, a = agg(d), tk = d.tokens, totalIn = tk.input + tk.cache_read + tk.cache_write;
  const tools = Object.entries(d.by_tool).sort((x, y) => y[1].ctx_growth - x[1].ctx_growth);
  const scroll = $('.log')?.scrollTop;
  const task = d.role === 'worker' ? IX.tasks[d.task_id] : null, run = task ? IX.runOf[d.task_id] : null;
  const coord = d.role === 'worker' ? state.sessions.find(s => s.own_handle === d.coord_handle && !s.parent) : null;
  const kids = d.own_handle ? byRank(state.sessions.filter(s => s.role === 'worker' && s.coord_handle === d.own_handle && !s.parent), sessRank) : [];
  const parent = d.parent ? IX.byId[d.parent] : null;
  const cp = d.cost_parts;
  let rel = '';
  if (coord || (d.role === 'worker')) rel += `<div class="rel"><b>코디네이터</b>${coord ? `<a href="#s=${encodeURIComponent(coord.path)}">${esc(nameOf(coord))}</a> ${modelChip(coord.model)}` : (d.coord_handle ? `${ownerLink(d.coord_handle)} <span class="st">${ownerNote(d.coord_handle)}</span>` : '<span class="st">추적 범위 밖</span>')}${run ? ` · Run <a href="#r=${run.id}">${esc(cut(run.objective, 50))}</a>` : ''}${task ? ` · 태스크 <span style="color:${STATUS_COLOR(task.status)}">${esc(task.status)}</span>` : ''}</div>`;
  // A worker's checkbox mates (구현 · 리뷰 × 2 · 판정 of the same 「<ticket>#<n>」), so siblings are one click away.
  const tm = task && TASK_NAME.exec(taskName(task));
  if (tm?.[2] && run) {
    const pre = `${tm[1]}#${tm[2]} `, mates = (state.orca.tasks[run.id] || []).filter(t => t.id !== task.id && taskName(t).startsWith(pre));
    if (mates.length) rel += `<div class="rel"><b>같은 체크박스</b>${mates.map(t => { const w = estIndex().sess[t.id], nm = esc(taskName(t).slice(pre.length));
      return w ? `<a href="#s=${encodeURIComponent(w.path)}">${nm}</a> <span class="st">${ST_LABEL[status(w)]}</span>` : `<span class="st">${nm} · ${esc(t.status)}</span>`; }).join(' · ')}</div>`;
  }
  if (parent) rel += `<div class="rel"><b>부모 세션</b><a href="#s=${encodeURIComponent(parent.path)}">${esc(nameOf(parent))}</a></div>`;
  const subsHtml = a.subs.length ? `<details class="box" id="d-subs" ${openState.subs ? 'open' : ''}><summary><b>서브에이전트 ${a.subs.length}</b> <span class="st">합계 비용 ${usd(a.subs.reduce((x, k) => x + (k.cost || 0), 0))}</span></summary><div class="grid" style="margin-top:10px">${a.subs.map(k => card(k)).join('')}</div></details>` : '';
  const kpisHtml = `
    <div class="kpis">
      <div class="kpi"><span>턴</span><b>${d.turns}</b></div>
      <div class="kpi" title="${ctxTitle(d)}"><span>현재 컨텍스트</span><b class="${ctxLvl(d)}">${fmt(d.ctx_now)}</b>${d.ctx_window ? `<small> / ${fmt(d.ctx_window)}</small>` : ''}</div>
      <div class="kpi"><span>피크 · 평균</span><b>${fmt(d.ctx_peak)}</b><small> · ${fmt(d.ctx_avg)}</small></div>
      <div class="kpi"><span>비용</span><b>${usd(d.cost)}</b>${d.cost != null && d.turns ? `<small> · ${usd(d.cost / d.turns)}/턴</small>` : ''}</div>
      <div class="kpi"><span>스킬 호출</span><b>${d.skills}</b><small> · ${d.skill_kinds}종</small></div>
      <div class="kpi"><span>압축</span><b>${d.compactions}</b></div>
      <div class="kpi"><span>총 입력</span><b>${fmt(totalIn)}</b><small> · 캐시 ${totalIn ? Math.round(tk.cache_read / totalIn * 100) : 0}%</small></div>
      <div class="kpi"><span>총 출력</span><b>${fmt(tk.output)}</b></div>
    </div>`;
  const costHtml = `
    ${cp ? `<div class="box"><h3>비용 구성 <span class="st">${usd(d.cost)}${a.subs.length ? ` · 서브에이전트 포함 ${usd(a.cost)}` : ''}</span></h3>
      <div class="track" style="height:22px">${[['input', '--s-input'], ['cache_write', '--s-write'], ['cache_read', '--s-read'], ['output', '--s-out']].map(([k, c]) => `<div style="width:${cp[k] / (d.cost || 1) * 100}%;background:var(${c})" title="${k} ${usd(cp[k])}"></div>`).join('')}</div>
      <div class="legend" style="margin-top:6px">${[['input', '입력', '--s-input'], ['cache_write', '캐시 쓰기', '--s-write'], ['cache_read', '캐시 읽기', '--s-read'], ['output', '출력', '--s-out']].map(([k, n, c]) => `<span><i style="background:var(${c})"></i>${n} ${usd(cp[k])}</span>`).join('')}</div></div>` : `<div class="box st">이 모델(${esc(modelName(d.model))})은 단가가 없어 비용을 계산하지 않았습니다. pricing.json 에 단가를 넣으면 표시됩니다.</div>`}`;
  const ctxHtml = `
    <div class="box"><h3>턴별 컨텍스트 <span class="legend" style="margin:0"><span><i style="background:var(--s-read)"></i>캐시 읽기</span><span><i style="background:var(--s-write)"></i>캐시 쓰기</span><span><i style="background:var(--s-input)"></i>새 입력</span><span><i style="background:var(--warn)"></i>압축</span></span></h3><div id="ctx-chart"></div></div>`;
  const useHtml = `
      <div class="box"><h3>작업 분류 <span class="st">도구 호출 ${d.tool_calls}회 · 무엇에 썼는지 기준</span></h3>
        ${chipRow('스킬', d.skill_use, '--s-write')}${chipRow('MCP', d.mcp_use, '--accent', mcpName)}
        ${(() => {
          const calls = bothUse(d), rows = Object.entries(d.use_tok || {}).sort((a, b) => b[1][2] - a[1][2] || b[1][1] - a[1][1]);
          if (!rows.length) return '';
          const nm = METRICS.both.nm;
          return `<div class="tscroll" style="margin:8px 0"><table><tr><th>스킬·MCP</th><th class="n">호출</th><th class="n" title="호출 결과가 컨텍스트에 한 번 들어간 토큰">주입</th><th class="n">호출당</th><th class="n" title="압축 전까지 이후 매 턴 다시 읽힌 토큰 합">누적</th><th class="n" title="누적을 첫 턴 캐시 쓰기, 이후 캐시 읽기 단가로 환산">누적 비용</th></tr>
          ${rows.map(([k, [inj, carry, cost]]) => `<tr><td>${esc(nm(k))}</td><td class="n">${calls[k] || 0}</td><td class="n">${fmt(inj)}</td><td class="n">${fmt(inj / (calls[k] || 1))}</td><td class="n">${fmt(carry)}</td><td class="n">${usd(cost)}</td></tr>`).join('')}</table></div>`;
        })()}
        <div class="tscroll" style="margin-top:8px"><table><tr><th>분류</th><th class="n">호출</th><th class="n">컨텍스트 증가</th><th class="n">호출당</th></tr>
        ${tools.map(([n, b]) => `<tr><td>${esc(n)}</td><td class="n">${b.calls}</td><td class="n">${fmt(b.ctx_growth)}</td><td class="n">${fmt(b.ctx_growth / b.calls)}</td></tr>`).join('') || '<tr><td colspan=4 class="st">도구 호출 없음</td></tr>'}</table></div>
        <div class="st" style="margin-top:6px">스킬은 Skill 도구 호출과 SKILL.md 읽기(Codex)를 셉니다. 컨텍스트 증가는 도구 결과가 다음 턴을 얼마나 키웠는지로 근사합니다. 누적은 그 토큰이 압축 전까지 매 턴 다시 읽힌 합입니다.</div></div>`;
  const logHtml = `
      <div class="box"><h3>로그 <span class="st">최근 ${d.log.length}건</span></h3>
        <div class="log">${d.log.map(l => `<div class="${l.role} ${hlTurn !== null && l.turn === hlTurn ? 'hl' : ''}"><span class="st">${hhmm(l.ts)}</span><span class="r">${l.role}${l.turn >= 0 ? ' #' + (l.turn + 1) : ''}</span>
          <span class="${l.error ? 'err' : ''}"><b class="r">${window.innerWidth <= 700 || isFold() ? esc(l.role) + ' ' : ''}</b>${esc(l.text)}${l.detail ? ' <span class="st">' + esc(l.detail) + '</span>' : ''}${l.size ? ' <span class="st">(' + fmt(l.size) + '자)</span>' : ''}</span></div>`).join('')}</div></div>`;
  // The page is one tab per kind of content, opening on 요약 (relations and a tile per tab). A coordinator (workers, a
  // worker plan or a driver plan) has 오케스트레이션 too.
  const wp = d.own_handle ? workerPlan(d.own_handle, delegatedOf(d)) : null, plans = plansOf(d);
  const ipHtml = d.own_handle ? implProgressHtml(ipGet({ term: d.own_handle }, () => route().v === 'session' && detail === d && reDetail())) : '';
  const orch = !!(wp || kids.length || plans.length || ipHtml);
  const truns = testRunsUnder([d.path], [d.own_handle, ...delegatedOf(d)]), tmany = orch || truns.some(t => t.sess.path !== d.path);
  const kc = kids.reduce((x, k) => x + (agg(k).cost || 0), 0);
  const attn = kids.some(k => ['stalled', 'wait'].includes(status(k)) || k.decision) || wp?.fail;
  const lp = d.plans?.[d.plans.length - 1], lpDone = lp ? lp.steps.filter(x => x.st === 'done' || x.st === 'skip').length : 0;
  const docs = designRefsBox(d) + vaultBox(d);
  const tabs = [
    orch && ['orch', '오케스트레이션', attn ? 'bad' : '', `${ipHtml}${wp ? `<div class="box"><h3>체크박스 흐름 <span class="st">${wp.byDeps ? 'deps 순서' : 'deps 없음 · 만든 순서'}</span></h3>${flowBox(d, wp)}
        <details id="d-wpchart" ${openState.wpchart ? 'open' : ''}><summary class="st">시간 추이 (계획 · 생성 · 완료)</summary><div id="wp-chart" style="margin-top:8px"></div></details></div>` : ''}
      ${extPlansHtml(plans)}
      ${kids.length ? `<div class="box"><h3>워커 <span class="st">실행 중 ${kids.filter(k => agg(k).live).length} · 합계 비용 ${usd(kc)} · 합계 턴 ${fmt(kids.reduce((x, k) => x + agg(k).turns, 0))}</span></h3>${workerTable(d, kids, wp)}</div>` : ''}`],
    ['plan', lp ? `계획 ${lpDone}/${lp.steps.length}` : '계획', '', planBox(d)],
    ['chat', '대화', '', null],
    ['tests', `테스트${truns.length ? ' ' + truns.length : ''}`, truns.some(testLive) ? 'run' : truns.find(t => !testLive(t)) && testFailed(truns.find(t => !testLive(t))) ? 'bad' : '', testsTabHtml(truns, tmany)],
    docs && ['docs', '문서', '', docs],
    ['stats', '지표', '', kpisHtml + costHtml + subsHtml + ctxHtml + useHtml],
    ['log', '로그', '', logHtml],
  ].filter(Boolean);
  tabs.unshift(['sum', '요약', '', null]);
  const tab = dtabOf(d, tabs.map(t => t[0]), 'sum');
  const body = `<span class="seg d-tabs" role="tablist">${tabs.map(([k, l, dot]) => `<button type="button" role="tab" data-dtab-btn="${k}"${k === tab ? ' class="on"' : ''}>${esc(l)}${dot ? `<i class="d-tab-dot ${dot}"></i>` : ''}</button>`).join('')}</span>
    <div class="d-pane" data-dtab="sum"${tab === 'sum' ? '' : ' hidden'}>${rel ? `<div class="box">${rel}</div>` : ''}${sumTiles(d, { has: tabs.map(t => t[0]), wp, kids, attn, lp, lpDone, truns })}</div>
    ${tabs.filter(t => t[3] != null).map(([k, , , html]) => `<div class="d-pane" data-dtab="${k}"${k === tab ? '' : ' hidden'}>${html}</div>`).join('')}`;
  const ch = chShown(), who = chName(chWho(d));
  const html = `<a class="back" href="#agents">← 에이전트</a>
    ${ch ? `<div class="d-hero">${chHero(d)}<div class="d-head">` : ''}
    <h2 class="d">${esc(nameOf(d))}</h2>
    <div class="sub-h">${d.role !== 'solo' ? `<span class="badge ${d.role === 'coordinator' ? 'coord' : isSubCoord(d) ? 'subcoord' : 'worker'}">${isSubCoord(d) ? '하위 코디네이터' : ROLE[d.role]}</span> ` : ''}${modelChip(d.model)} · ${d.kind}${srvBadge(d) ? ' · ' + srvBadge(d) : ''} · <b title="${esc(d.cwd || '')}">▣ ${esc(placeLabel(d.place))}</b><br>${esc(d.id)} · 시작 ${d.started ? esc(new Date(toDate(d.started)).toLocaleString('ko-KR', { hour12: false })) : '–'} · ${OPEN(status(d)) ? '가동' : '가동(종료)'} ${lifetime(d)}</div>${ch ? '</div>' : ''}
    <div class="c-top" style="margin:-4px 0 12px">${pill(status(d), d)}${actBtns(d, true)}${d.last_action ? `<span class="now" style="flex:1"><b>${status(d) === 'run' ? '지금' : '마지막'}</b>${esc(NOW_ROLE[d.last_action.role] || '')} · ${esc(d.last_action.text)}</span>` : ''}</div>
    ${ch ? `</div>${chPickOpen ? chPicker(d) : ''}` : ''}
    ${body}
    <section class="box chat-box" data-dtab="chat" data-chat-box="${esc(d.path)}"${tab === 'chat' ? '' : ' hidden'}><h3>${esc(who)} 와 대화 <span class="st">Orca 터미널에 입력합니다 · Enter 보내기, Shift+Enter 줄바꿈</span></h3>${chatHtml(d)}</section>`;
  // A live update keeps the chat box itself (what is being typed, the focus, an IME composition) and replaces the rest.
  const keep = $('#view > .chat-box');
  if (keep?.dataset.chatBox === d.path) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const slot = [...tpl.content.children].find(x => x.classList.contains('chat-box')), nodes = [...tpl.content.childNodes], i = nodes.indexOf(slot);
    keep.querySelector('h3').replaceWith(slot.querySelector('h3'));
    [...$('#view').childNodes].forEach(x => x !== keep && x.remove());
    keep.before(...nodes.slice(0, i)); keep.after(...nodes.slice(i + 1));
  } else $('#view').innerHTML = html;
  chatPaint(d.path);
  $('#view').querySelectorAll('.card[data-path]').forEach(c => c.onclick = () => openSession(c.dataset.path));
  for (const k of ['subs', 'prevplans', 'design', 'vault', 'wpchart']) { const el = $('#d-' + k); if (el) el.ontoggle = () => { openState[k] = el.open; if (k === 'wpchart' && el.open) wpChart(d); }; }
  const go = k => { secSave(d, 'tab', k); dtabShow(d, k, true); };
  $('#view').querySelectorAll('[data-dtab-btn]').forEach(b => b.onclick = () => go(b.dataset.dtabBtn));
  $('#view').querySelectorAll('[data-dtab-go]').forEach(t => {
    t.onclick = e => { if (!e.target.closest('a')) { go(t.dataset.dtabGo); $('.d-tabs').scrollIntoView({ block: 'nearest' }); } };
    t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); } };
  });
  $('#view').querySelectorAll('[data-vstep]').forEach(b => b.onclick = () => openStep(...JSON.parse(b.dataset.vstep)));
  $('#view').querySelectorAll('[data-ttoggle]').forEach(b => b.onclick = e => {
    if (e.target.closest('a')) return;
    famMin[b.dataset.ttoggle] = !b.closest('.tk').classList.contains('open');
    try { localStorage.setItem('adash.min', JSON.stringify(famMin)); } catch {}
    { const sv = saveScroll(); renderSession(); restoreScroll(sv); }
  });
  const reSess = () => { const sv = saveScroll(); renderSession(); restoreScroll(sv); };
  if ($('#d-ch')) $('#d-ch').onclick = () => { chPickOpen = !chPickOpen; reSess(); };
  $('#view').querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
    chSet(d, b.dataset.pick || null);
    reSess();
  });
  ticketGraphBind();
  workerTableBind(d);
  implProgressBind(reDetail);
  dtabShow(d, tab, navigated || scroll === undefined, scroll);
  testHistLoad()?.then(ok => ok && route().v === 'session' && detail === d && reDetail());
}
// The 요약 tab: one tile per other tab, as the home screen does for the screens — a figure, a line under it and a small
// chart or the few rows that matter; a tile opens its tab. Tiles that need attention turn red.
function sumTiles(d, { has, wp, kids, attn, lp, lpDone, truns }) {
  const tile = (k, z, name, big, sub, chart, tone) => has.includes(k) ? `<section class="hw ${z} hub d-tile" data-dtab-go="${k}" tabindex="0" role="button" aria-label="${name} 탭 열기"><h3><span class="hw-name">${name}</span><span class="hw-more" aria-hidden="true">→</span></h3>
    <div class="hw-body"><div class="hw-big${tone ? ' ' + tone : ''}">${big}</div><div class="st">${sub}</div>${chart ? `<div class="hub-chart">${chart}</div>` : ''}</div></section>` : '';
  const rows = xs => xs.map(([l, v]) => `<div class="hub-sum"><b>${esc(l)}</b><span>${esc(v)}</span></div>`).join('');
  const n = k => kids.filter(w => k.includes(status(w))).length;
  // 오케스트레이션: workers by state, the worker plan bar, the workers that need a look (else the running ones)
  const watch = kids.filter(w => ['stalled', 'wait'].includes(status(w)) || w.decision), runK = kids.filter(w => status(w) === 'run');
  const orch = tile('orch', 'M', '오케스트레이션', kids.length ? `워커 ${kids.length}` : wp ? `태스크 ${wp.total}` : '드라이버 계획',
    esc([kids.length && `실행 중 ${n(['run', 'bg'])}`, n(['stalled', 'wait']) && `주의 ${n(['stalled', 'wait'])}`, kids.length && `완료 ${n(['done', 'idle'])}`].filter(Boolean).join(' · ')),
    (wp ? wpBar(wp, planExtra(d)) : hubSeg([['완료', ['done', 'idle'], 'done'], ['실행', ['run', 'bg'], 'run'], ['대기', ['wait'], 'wait'], ['응답 없음', ['stalled'], 'fail']].map(([l, k, c]) => ({ l, n: n(k), c }))))
      + rows((watch.length ? watch : runK).slice(0, 3).map(w => [nameOf(w), w.decision ? '결정 대기' : ST_LABEL[status(w)]])), attn ? 'bad' : '');
  // 계획: steps done, the step on now and the next ones
  const ended = ENDED(status(d)), cur = lp ? lp.steps.findIndex(x => x.st === 'run' || x.st === 'fail') : -1;
  const plan = tile('plan', 'M', '계획', lp ? `${lpDone}/${lp.steps.length}` : '없음',
    esc(!lp ? '이 세션은 계획을 남기지 않았습니다' : cur >= 0 ? `${lp.steps[cur].st === 'fail' ? '✕' : '▶'} ${cut(lp.steps[cur].t, 70)}` : lpDone === lp.steps.length ? '모두 완료' : ended ? `${lp.steps.length - lpDone}단계 표시 안 됨` : '다음 단계 대기'),
    lp ? `<div class="pbar">${lp.steps.map(x => `<i class="${ended && (x.st === 'run' || x.st === 'todo') ? 'miss' : x.st === 'todo' ? '' : x.st}"></i>`).join('')}</div>`
      + rows((lpDone < lp.steps.length ? lp.steps.map((x, i) => [i, x]).filter(([, x]) => x.st !== 'done' && x.st !== 'skip').slice(0, 3) : lp.steps.map((x, i) => [i, x]).slice(-3))
        .map(([i, x]) => [`${i + 1}. ${x.t}`, x.st === 'run' ? '진행 중' : x.st === 'fail' ? '실패' : x.st === 'done' ? (x.ts0 && x.ts1 ? dur(x.ts0, x.ts1) : '완료') : x.st === 'skip' ? '건너뜀' : '남음'])) : '',
    lp?.steps.some(x => x.st === 'fail') ? 'bad' : '');
  // 테스트: finished runs as pass/fail columns (oldest left), then the latest few
  const fin = truns.filter(t => !testLive(t)), live = truns.filter(testLive), nf = fin.filter(testFailed).length;
  const tests = tile('tests', 'M', '테스트', truns.length ? `${fin.length}회` : '없음',
    esc(truns.length ? [`통과 ${fin.length - nf}`, `실패 ${nf}`, live.length && `실행 중 ${live.length}`].filter(Boolean).join(' · ') : '실행한 테스트 기록이 없습니다'),
    hubCols(fin.slice(0, 24).reverse().map(t => ({ f: 1, c: testFailed(t) ? 'bad' : 'ok', t: `${t.label || t.key} · ${testFailed(t) ? '실패' : '통과'}` })))
      + rows([...live, ...fin].slice(0, 3).map(t => [t.label || t.key, `${testLive(t) ? '실행 중' : testFailed(t) ? '실패' : '통과'} · ${testLive(t) ? dur(t.started_at) + '째' : ago(t.finished_at)}`])),
    fin[0] && testFailed(fin[0]) ? 'bad' : live.length ? 'hot' : '');
  // 대화: what the agent is on, and the last thing said to it
  const lastIn = [...d.log].reverse().find(l => l.role === 'user');
  const chat = tile('chat', 'S', '대화', esc(ST_LABEL[status(d)] || status(d)), esc(d.last_action ? `${NOW_ROLE[d.last_action.role] || ''} · ${cut(d.last_action.text, 80)}` : '아직 활동 없음'),
    lastIn ? rows([['마지막 입력', `${hhmm(lastIn.ts)}`]]) + `<div class="st d-tile-q">${esc(cut(lastIn.text, 120))}</div>` : '', d.decision ? 'hot' : '');
  // 문서: the design documents it read and the vault notes it wrote
  const refs = [...new Set((d.design_refs || []).map(x => x.doc))], notes = d.vault_notes || [];
  const docs = tile('docs', 'S', '문서', refs.length + notes.length ? `${refs.length + notes.length}개` : '없음',
    esc([refs.length && `설계 ${refs.length}`, notes.length && `볼트 노트 ${notes.length}`].filter(Boolean).join(' · ') || '읽은 설계문서도, 만든 볼트 노트도 없습니다'),
    rows([...notes.slice(0, 2).map(x => [x.title, '노트']), ...refs.slice(0, 3 - Math.min(2, notes.length)).map(x => [x.split('/').pop(), '설계'])]));
  // 지표: cost, the context against its window, the cache share
  const tk = d.tokens, tin = tk.input + tk.cache_read + tk.cache_write;
  const stats = tile('stats', 'S', '지표', usd(d.cost), esc(`턴 ${d.turns} · 압축 ${d.compactions} · 도구 ${d.tool_calls}회`),
    hubMeters([d.ctx_window && { l: '컨텍스트', f: d.ctx_now / d.ctx_window, v: fmt(d.ctx_now), c: ctxLvl(d) === 'bad' ? 'ctx-bad' : ctxLvl(d) === 'warn' ? 'ctx-warn' : '' },
      tin && { l: '캐시 읽기', f: tk.cache_read / tin, v: Math.round(tk.cache_read / tin * 100) + '%' }].filter(Boolean)));
  // 로그: the last few lines
  const lastL = d.log[d.log.length - 1];
  const log = tile('log', 'S', '로그', `${d.log.length}건`, esc(lastL ? `마지막 ${hhmm(lastL.ts)}` : '기록 없음'),
    rows(d.log.slice(-3).reverse().map(l => [l.text, NOW_ROLE[l.role] || l.role])), d.log.slice(-3).some(l => l.error) ? 'bad' : '');
  return `<div class="hm-grid d-tiles">${orch}${plan}${tests}${chat}${docs}${stats}${log}</div>`;
}
// The detail's tabs: the one picked is kept per session (adash.dsec, beside the old section state); a tab that is
// not there for this session falls back to the role's default.
const dtabOf = (d, ks, dflt) => { const k = secOpen(d, 'tab', dflt); return ks.includes(k) ? k : dflt; };
// Show tab k and draw what needs a width (charts, the flow graph) or a scroll position (log, chat) now that it is seen.
// fresh: a newly opened page or a picked tab, where the log starts at its end; otherwise it keeps logTop.
function dtabShow(d, k, fresh, logTop) {
  $('#view').querySelectorAll('[data-dtab]').forEach(x => x.hidden = x.dataset.dtab !== k);
  $('#view').querySelectorAll('[data-dtab-btn]').forEach(b => b.classList.toggle('on', b.dataset.dtabBtn === k));
  if (k === 'orch') { flowBind(d); if (openState.wpchart) wpChart(d); }
  if (k === 'plan') planChart(d);
  if (k === 'stats') ctxChart(d);
  if (k === 'chat') chatPaint(d.path);
  const log = k === 'log' && $('.log');
  if (!log) return;
  if (hlTurn !== null) log.querySelector('.hl')?.scrollIntoView({ block: 'center' });
  else if (fresh || d.live || logTop === undefined) log.scrollTop = log.scrollHeight;
  else log.scrollTop = logTop;
}

function ctxChart(d) {
  const el = $('#ctx-chart'), T = d.turn_list, w = el.clientWidth || 600, h = narrow() ? 170 : 210;
  if (!T.length) { el.innerHTML = '<div class="st">아직 턴이 없습니다.</div>'; return; }
  const pl = 40, pr = 6, pt = 8, pb = 18, iw = w - pl - pr, ih = h - pt - pb, bw = iw / T.length;
  const max = Math.max(d.ctx_window && d.ctx_peak > d.ctx_window * 0.5 ? d.ctx_window : 0, ...T.map(t => t.ctx)) * 1.05;
  const y = v => pt + ih - v / max * ih, comp = new Set(d.compaction_turns);
  let s = `<svg width="${w}" height="${h}">`;
  for (let i = 0; i <= 4; i++) { const v = max / 4 * i; s += `<line x1="${pl}" x2="${w - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${pl - 5}" y="${y(v) + 3}" text-anchor="end">${fmt(v)}</text>`; }
  if (d.ctx_window && d.ctx_window <= max) s += `<line x1="${pl}" x2="${w - pr}" y1="${y(d.ctx_window)}" y2="${y(d.ctx_window)}" stroke="var(--bad)" stroke-dasharray="4 3"/>`;
  T.forEach((t, i) => {
    const x = pl + i * bw, bwid = Math.max(1, bw - (bw > 4 ? 1 : 0));
    let base = 0;
    for (const [v, c] of [[t.cache_read, '--s-read'], [t.cache_write, '--s-write'], [t.input, '--s-input']]) { if (v > 0) s += `<rect x="${x}" y="${y(base + v)}" width="${bwid}" height="${y(base) - y(base + v)}" fill="var(${c})"/>`; base += v; }
    if (comp.has(i)) s += `<rect x="${x}" y="${pt}" width="${Math.max(2, bwid)}" height="${ih}" fill="var(--warn)" opacity=".35"/>`;
    s += `<rect class="hit" data-i="${i}" x="${x}" y="${pt}" width="${Math.max(bw, 1)}" height="${ih}" fill="transparent"/>`;
  });
  const step = Math.ceil(T.length / (w < 500 ? 5 : 10));
  for (let i = 0; i < T.length; i += step) s += `<text x="${pl + i * bw + bw / 2}" y="${h - 4}" text-anchor="middle">${i + 1}</text>`;
  el.innerHTML = s + '</svg>';
  const tip = $('#tip');
  el.querySelectorAll('.hit').forEach(r => {
    const show = e => { const t = T[+r.dataset.i]; tip.show(`<b>턴 #${+r.dataset.i + 1}</b> · ${hhmm(t.ts)}<br>컨텍스트 ${fmt(t.ctx)} · 출력 ${fmt(t.output)}${t.tools.length ? '<br>도구: ' + esc(t.tools.join(', ')) : ''}`, e); };
    r.onmousemove = show; r.onmouseleave = () => tip.hide();
    r.onclick = e => { hlTurn = +r.dataset.i; tip.hide(); secSave(d, 'tab', 'log'); renderSession(); };
  });
}

// Cut by display width: Hangul and other wide glyphs count ~1.8 Latin characters.
const cutW = (t, units) => { t = String(t ?? ''); let w = 0, i = 0; for (; i < t.length; i++) { w += /[\u1100-\uffdc]/.test(t[i]) ? 1.8 : 1; if (w > units) return t.slice(0, i) + '…'; } return t; };

// Attention first: stalled → waiting for input → running → planned → done → idle.
const RANK = { stalled: 0, wait: 1, run: 2, bg: 2, planned: 3, blocked: 3, done: 4, idle: 5 };
const famRank = f => Math.min(...f.members.map(m => m.decision ? -1 : RANK[status(m)] ?? 5), workerPlan(f.handle, f.extra)?.waiting ? 3 : 9);

// ---------- 상호작용 (messages between sessions, from Orca's orchestration inbox, the QA driver's terminal-send log and workflow-canvas execution logs) ----------
const TALK_TYPES = { question: ['질문', 'var(--warn)'], escalation: ['에스컬레이션', 'var(--bad)'], worker_done: ['완료 보고', 'var(--done)'], status: ['상태·답', 'var(--accent)'], dispatch: ['지시', 'var(--c7)'], heartbeat: ['heartbeat', 'var(--idle)'] };
// A message typed into the receiver's terminal (`qa-driver tell`) rather than mailed through the inbox.
// A workflow-canvas 실행: the canvas's request and brief to the coordinator it launched, and what that coordinator
// reported back through the canvas API (its execution log, .executions/<launch>/events.jsonl).
const viaBadge = m => m.via === 'terminal' ? `<span class="talk-via" title="orca terminal send 로 입력창에 넣은 메시지 (qa-driver tell 기록)">터미널</span>`
  : m.via === 'canvas' ? `<span class="talk-via" title="workflow-canvas 실행 로그 (${esc(m.launch || '')})">워크플로</span>` : '';
const talk = { types: new Set(['question', 'escalation', 'worker_done', 'status', 'dispatch']), who: '', q: '', threads: true, limit: 1500, view: localStorage.getItem('talkView') || 'chat', hours: 24, pair: null, sel: null, room: '', inRoom: false, pos: {}, open: new Set(), fold: new Set(), data: null, key: null, at: 0, busy: false, err: null };
let talkMounted = false;

// One end of a message -> {name, path, note}. A session that owns the terminal wins; otherwise the Orca terminal
// title, otherwise what the address itself says (a Run's coordinator, a task's worker).
// ch: whose face the chat view draws, the session itself, else a stand-in the hash gives a person (a boss for a Run's
// coordinator, a driver's person for a script driver's terminal), so the same address keeps one face.
function talkEnd(term, kind, raw, m) {
  const s = term && (state.all || state.sessions).find(x => x.own_handle === term && !x.parent);
  if (s) return { key: term, name: nameOf(s), path: s.path, model: s.model, st: status(s), coord: s.role === 'coordinator' || isSubCoord(s), ch: s };
  const t = term && (state.orca.terminals || []).find(x => x.handle === term);
  const run = m.run_id && state.orca.runs.find(r => r.id === m.run_id), key = term || raw;
  if (kind === 'run') return { key, name: t?.title ? `${t.title} (코디네이터)` : `Run 코디네이터${run ? ' · ' + cut(run.objective, 30) : ''}`, note: '세션 추적 범위 밖', coord: true, ch: officeDrivers(families().fams).some(x => x.drv.handle === term) ? { id: 'drv-' + term, role: 'driver' } : { id: key, role: 'coordinator' } };
  if (kind === 'canvas') return { key: raw, name: `워크플로 · ${m.canvas_name || raw.slice(7)}`, note: '워크플로 캔버스', ch: { id: raw, role: 'driver' } };
  if (kind === 'dispatch') return { key, name: IX.tasks[m.task_id]?.display_name || t?.title || '워커 ' + raw.slice(9, 21), note: '세션 추적 범위 밖', ch: { id: key, role: 'worker' } };
  return { key, name: t?.title || (term ? '터미널 ' + term.slice(5, 13) : raw), note: t ? 'Orca 터미널' : '종료된 터미널', ch: { id: key } };
}

// Which coordinator a conversation sits under: the top family of the coordinator tree (families) that holds either
// end's terminal — the coordinator itself, its workers, sub-coordinators and their workers, script drivers — else the
// end that is a coordinator outside session tracking (a Run's coordinator). -> {key, name, ch, path} or null.
function talkGroupOf() {
  const by = new Map();
  const walk = (f, root) => {
    [f.coord, ...f.members, ...f.workers].forEach(m => { if (m?.own_handle && !by.has(m.own_handle)) by.set(m.own_handle, root); });
    [f.handle, ...(f.extra || []), ...(f.drivers || []).map(d => d.handle)].forEach(h => { if (h && !by.has(h)) by.set(h, root); });
    f.subs.forEach(x => walk(x, root));
  };
  families().fams.forEach(f => walk(f, f));
  const ofEnd = e => {
    const f = by.get(e.key);
    if (f) {
      const c = f.coord, t = termOwner(f.handle);
      return { key: 'f:' + (c?.path || f.handle), name: c ? nameOf(c) : t.title || '코디네이터 ' + String(f.handle || '').slice(5, 13), ch: c || { id: f.handle, role: 'coordinator' }, path: c?.path };
    }
    return e.coord ? { key: 'c:' + e.key, name: e.name, ch: e.ch, path: e.path } : null;
  };
  const pick = (a, b) => ofEnd(a) || ofEnd(b);
  pick.end = ofEnd;
  return pick;
}
// Rows (rooms or threads) under their coordinator's heading, newest group first; rows under no coordinator come last.
// A heading folds its group (talk.fold, kept across repaints).
function talkGrouped(rows, endsOf, rowHtml) {
  const gOf = talkGroupOf(), groups = new Map(), loose = [];
  rows.forEach(r => { const g = gOf(...endsOf(r)); if (!g) return loose.push(r); (groups.get(g.key) || groups.set(g.key, { ...g, rows: [] }).get(g.key)).rows.push(r); });
  if (!groups.size) return rows.map(rowHtml).join('');
  const head = (g, n, last) => {
    const shut = talk.fold.has(g.key);
    return `<button class="talk-gh${shut ? ' shut' : ''}" data-gk="${esc(g.key)}" aria-expanded="${!shut}" title="${shut ? '펼치기' : '접기'}">${g.ch ? chFace(g.ch, 22) : ''}<span class="badge coord">코디네이터</span>
      <b>${esc(cutW(g.name, 40))}</b><small class="st">${n} · 마지막 ${ago(last)}</small><span class="talk-gh-c">${shut ? '▸' : '▾'}</span></button>`;
  };
  const lastOf = r => r.last || '';
  const out = [...groups.values()].sort((x, y) => lastOf(y.rows[0]).localeCompare(lastOf(x.rows[0])))
    .map(g => `<div class="talk-grp">${head(g, `${g.rows.length}개`, lastOf(g.rows[0]))}${talk.fold.has(g.key) ? '' : `<div class="talk-grp-b">${g.rows.map(rowHtml).join('')}</div>`}</div>`);
  if (loose.length) out.push(`<div class="talk-grp loose"><div class="talk-gh-x st">코디네이터 밖 · ${loose.length}개</div><div class="talk-grp-b">${loose.map(rowHtml).join('')}</div></div>`);
  return out.join('');
}
const talkFoldWire = box => box.querySelectorAll('.talk-gh').forEach(b => b.onclick = e => {
  e.stopPropagation(); const k = b.dataset.gk; talk.fold.has(k) ? talk.fold.delete(k) : talk.fold.add(k); drawTalk();
});

async function loadTalk(force) {
  const key = talk.limit + '|' + talk.types.has('heartbeat');
  if (talk.busy || (!force && talk.key === key && Date.now() - talk.at < 5000)) return;
  talk.busy = true;
  try { const d = await api.interactions(talk.limit, talk.types.has('heartbeat')); talk.data = d; talk.err = d?.error || null; talk.key = key; }
  catch (e) { talk.err = String(e?.message || e); }
  finally { talk.at = Date.now(); talk.busy = false; }
}

function setTalkView(v) {
  talk.view = v; localStorage.setItem('talkView', v);
  $('#view').querySelectorAll('[data-tv]').forEach(b => b.classList.toggle('on', b.dataset.tv === v));
  $('#talk-th').closest('label').style.display = v === 'list' ? '' : 'none';
  drawTalk();
}

// Graph: one node per session (or terminal) that sent or received, one arrow per direction between two of them.
// Positions come from a small force layout and are kept across refreshes, so the picture holds still while
// new messages arrive; a node can be dragged where it reads best.
// X0, Y0: the corner of the cell the nodes are kept in (a coordinator group's own cell, see drawTalkGraph).
function talkLayout(nodes, edges, W, H, X0 = 0, Y0 = 0) {
  const P = talk.pos, PX = Math.min(60, W / 4), fresh = nodes.filter(n => !P[n.key]);
  if (!fresh.length && nodes.every(n => !P[n.key].dirty)) return;
  const hash = k => [...k].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const nb = {};
  edges.forEach(e => { (nb[e.a] ||= []).push(e.b); (nb[e.b] ||= []).push(e.a); });
  fresh.forEach(n => {  // start next to a placed neighbour, else on a circle
    const k = (nb[n.key] || []).find(x => P[x]), h = hash(n.key), ang = (h % 360) * Math.PI / 180;
    P[n.key] = k ? { x: P[k].x + Math.cos(ang) * 60, y: P[k].y + Math.sin(ang) * 60 } : { x: X0 + W / 2 + Math.cos(ang) * W * .35, y: Y0 + H / 2 + Math.sin(ang) * H * .35 };
  });
  const iters = fresh.length === nodes.length ? 420 : 160, K = Math.sqrt(W * H / Math.max(1, nodes.length)) * .55;
  for (let it = 0; it < iters; it++) {
    const t = 1 - it / iters, F = {};
    nodes.forEach(n => F[n.key] = { x: 0, y: 0 });
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = P[nodes[i].key], b = P[nodes[j].key];
      let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy || .01;
      if (d2 > 9 * K * K) continue;
      const f = K * K / d2;
      F[nodes[i].key].x += dx * f; F[nodes[i].key].y += dy * f; F[nodes[j].key].x -= dx * f; F[nodes[j].key].y -= dy * f;
    }
    edges.forEach(e => {
      const a = P[e.a], b = P[e.b], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01, f = d / K * (1 + Math.log2(e.n) * .15);
      F[e.a].x += dx / d * f * d * .02; F[e.a].y += dy / d * f * d * .02; F[e.b].x -= dx / d * f * d * .02; F[e.b].y -= dy / d * f * d * .02;
    });
    nodes.forEach(n => {
      const p = P[n.key], f = F[n.key];
      if (p.pin) return;
      f.x += (X0 + W / 2 - p.x) * .012; f.y += (Y0 + H / 2 - p.y) * .012;  // gravity keeps separate groups on screen
      const m = Math.hypot(f.x, f.y) || 1, step = Math.min(m, 18 * t + 1);
      p.x = Math.max(X0 + PX, Math.min(X0 + W - PX, p.x + f.x / m * step)); p.y = Math.max(Y0 + 30, Math.min(Y0 + H - 40, p.y + f.y / m * step));
    });
  }
  nodes.forEach(n => delete P[n.key].dirty);
}

function drawTalkGraph(msgs) {
  const nodes = {}, edges = {};
  msgs.forEach(m => {
    [m.f, m.t].forEach(e => { nodes[e.key] ||= { ...e, sent: 0, recv: 0, last: '' }; });
    nodes[m.f.key].sent++; nodes[m.t.key].recv++;
    [m.f.key, m.t.key].forEach(k => { if (m.created_at > nodes[k].last) nodes[k].last = m.created_at; });
    if (m.f.key === m.t.key) return;
    const e = edges[m.f.key + '>' + m.t.key] ||= { a: m.f.key, b: m.t.key, n: 0, types: {}, last: '' };
    e.n++; e.types[m.type] = (e.types[m.type] || 0) + 1; if (m.created_at > e.last) e.last = m.created_at;
  });
  const NL = Object.values(nodes), EL = Object.values(edges), box = $('#talk-list');
  if (!NL.length) { box.innerHTML = `<div class="empty">${talk.data ? '조건에 맞는 메시지가 없습니다.' : '불러오는 중…'}</div>`; return; }
  // A node's coordinator group: its own, else the one most of its conversations sit under (a workflow canvas, say)
  const gOf = talkGroupOf(), votes = {};
  msgs.forEach(m => { const g = gOf(m.f, m.t); if (g) [m.f.key, m.t.key].forEach(k => { const v = (votes[k] ||= {}); (v[g.key] ||= { g, n: 0 }).n++; }); });
  NL.forEach(n => { n.g = gOf.end(n) || Object.values(votes[n.key] || {}).sort((x, y) => y.n - x.n)[0]?.g || null; });
  // Each coordinator group gets a cell of its own, laid out alone and packed in rows, so groups never overlap;
  // nodes under no coordinator share the last cell. A conversation between two groups is an edge across cells.
  const W = Math.max(720, box.clientWidth - 2), parts = new Map();
  NL.forEach(n => { const k = n.g?.key || ''; (parts.get(k) || parts.set(k, []).get(k)).push(n); });
  const cells = [...parts.entries()].sort((x, y) => (x[0] === '') - (y[0] === '') || y[1].length - x[1].length).map(([k, ns]) => {
    const side = Math.round(Math.max(240, Math.sqrt(ns.length) * 115));
    return { k, ns, w: Math.min(W, side * (ns.length > 12 ? 1.4 : 1)), h: side };
  });
  let cx = 0, cy = 0, rowH = 0;
  cells.forEach(c => { if (cx && cx + c.w > W) { cx = 0; cy += rowH + 16; rowH = 0; } c.x = cx; c.y = cy; cx += c.w + 16; rowH = Math.max(rowH, c.h); });
  cells.forEach(c => {
    const cell = `${c.x},${c.y},${c.w},${c.h}`, inside = new Set(c.ns.map(n => n.key));
    c.ns.forEach(n => { const p = talk.pos[n.key]; if (p && p.cell !== cell) delete talk.pos[n.key]; });  // moved to another cell: place afresh
    talkLayout(c.ns, EL.filter(e => inside.has(e.a) && inside.has(e.b)), c.w, c.h, c.x, c.y);
    c.ns.forEach(n => { talk.pos[n.key].cell = cell; });
  });
  const P = talk.pos, r = n => 7 + Math.min(16, Math.sqrt(n.sent + n.recv) * 1.6);
  const sel = talk.sel && nodes[talk.sel] ? talk.sel : null;
  const near = sel ? new Set([sel, ...EL.filter(e => e.a === sel || e.b === sel).flatMap(e => [e.a, e.b])]) : null;
  const top = e => Object.entries(e.types).sort((x, y) => y[1] - x[1])[0][0];
  const edgeSvg = EL.map(e => {
    const a = P[e.a], b = P[e.b], A = nodes[e.a], B = nodes[e.b], both = edges[e.b + '>' + e.a];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const bend = both ? 22 : 0, mx = (a.x + b.x) / 2 - uy * bend, my = (a.y + b.y) / 2 + ux * bend;  // two directions curve apart
    const sx = a.x + ux * r(A), sy = a.y + uy * r(A), ex = b.x - ux * (r(B) + 4), ey = b.y - uy * (r(B) + 4);
    const ty = top(e), w = 1.2 + Math.log2(e.n) * 1.1, dim = near && !(e.a === sel || e.b === sel);
    const tip = `${A.name} → ${B.name}\n${Object.entries(e.types).map(([k, v]) => `${TALK_TYPES[k]?.[0] || k} ${v}`).join(' · ')}\n마지막 ${hm(e.last)} · ${ago(e.last)}\n누르면 이 둘의 대화방으로`;
    return `<g class="tg-e ${dim ? 'dim' : ''}" data-a="${esc(e.a)}" data-b="${esc(e.b)}"><path d="M${sx},${sy} Q${mx},${my} ${ex},${ey}" stroke="${TALK_TYPES[ty]?.[1] || 'var(--muted)'}" stroke-width="${w}" marker-end="url(#tg-${ty})"/>
      <path class="tg-hit" d="M${sx},${sy} Q${mx},${my} ${ex},${ey}"/>${e.n > 1 ? `<text x="${(sx + 2 * mx + ex) / 4}" y="${(sy + 2 * my + ey) / 4 - 3}" class="tg-n">${e.n}</text>` : ''}<title>${esc(tip)}</title></g>`;
  }).join('');
  const nodeSvg = NL.map(n => {
    const p = P[n.key], R = r(n), dim = near && !near.has(n.key);
    const fill = n.st ? (n.st === 'run' ? 'color-mix(in srgb, var(--ok) 22%, var(--panel))' : n.st === 'wait' ? 'color-mix(in srgb, var(--warn) 22%, var(--panel))' : 'var(--panel)') : 'var(--panel2)';
    const tip = `${n.name}${n.note ? ' · ' + n.note : ''}\n보냄 ${n.sent} · 받음 ${n.recv} · 마지막 ${ago(n.last)}\n누르면 연결만 강조 · 두 번 누르면 세션 상세`;
    return `<g class="tg-v ${dim ? 'dim' : ''} ${n.key === sel ? 'sel' : ''}" data-k="${esc(n.key)}" transform="translate(${p.x},${p.y})">
      <circle r="${R}" fill="${fill}" stroke="${n.coord ? 'var(--coord)' : n.path ? 'var(--accent)' : 'var(--muted)'}" stroke-width="${n.coord ? 2.6 : 1.6}" ${n.path ? '' : 'stroke-dasharray="3 2"'}/>
      ${n.model ? `<circle r="3.5" fill="var(--m-${modelKey(n.model)})"/>` : ''}
      <text y="${R + 13}" text-anchor="middle" class="tg-l">${esc(cutW(n.name, 26))}</text><title>${esc(tip)}</title></g>`;
  }).join('');
  const GB = {};
  NL.forEach(n => { if (!n.g) return; const p = P[n.key], R = r(n) + 14, b = GB[n.g.key] ||= { g: n.g, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, n: 0 };
    b.x0 = Math.min(b.x0, p.x - R - 30); b.x1 = Math.max(b.x1, p.x + R + 30); b.y0 = Math.min(b.y0, p.y - R - 14); b.y1 = Math.max(b.y1, p.y + R + 16); b.n++; });
  const grpSvg = Object.values(GB).filter(b => b.n > 1).map(b => `<g class="tg-grp"><rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" rx="14"/>
    <text x="${b.x0 + 10}" y="${b.y0 + 14}">★ ${esc(cutW(b.g.name, 34))}</text><title>${esc(b.g.name)} 아래 대화 · 노드 ${b.n}</title></g>`).join('');
  const xs = NL.flatMap(n => [P[n.key].x, ...(GB[n.g?.key]?.n > 1 ? [GB[n.g.key].x0 + 90, GB[n.g.key].x1 - 90] : [])]), ys = NL.flatMap(n => [P[n.key].y, ...(GB[n.g?.key]?.n > 1 ? [GB[n.g.key].y0 + 30, GB[n.g.key].y1 - 40] : [])]);
  const vx = Math.max(0, Math.min(...xs) - 90), vy = Math.max(0, Math.min(...ys) - 30), vw = Math.max(...xs) + 90 - vx, vh = Math.max(...ys) + 40 - vy;
  const markers = Object.entries(TALK_TYPES).map(([k, [, c]]) => `<marker id="tg-${k}" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${c}"/></marker>`).join('');
  const info = sel ? (() => {
    const n = nodes[sel], outE = EL.filter(e => e.a === sel), inE = EL.filter(e => e.b === sel);
    return `<div class="tg-info"><b>${n.path ? `<a href="#s=${encodeURIComponent(n.path)}">${esc(n.name)}</a>` : esc(n.name)}</b> <span class="st">보냄 ${n.sent} · 받음 ${n.recv} · 상대 ${new Set([...outE.map(e => e.b), ...inE.map(e => e.a)]).size}</span>
      <button class="act" id="tg-list">이 세션 메시지를 리스트로</button> <button class="act" id="tg-clear">강조 해제</button></div>`;
  })() : '';
  box.innerHTML = `<div class="gwrap tg-wrap">${info}<svg id="tg-svg" width="${vw}" height="${vh}" viewBox="${vx} ${vy} ${vw} ${vh}"><defs>${markers}</defs>${grpSvg}${edgeSvg}${nodeSvg}</svg>
    <div class="st">점선 상자 = 한 코디네이터 아래의 대화 · 원 = 세션(테두리 보라 = 코디네이터, 점선 = 세션 추적 범위 밖) · 원 크기 = 주고받은 메시지 수 · 화살표 = 보낸 쪽 → 받는 쪽, 굵기 = 건수, 색 = 가장 많은 종류. 노드를 끌어 옮길 수 있고, 화살표를 누르면 그 둘의 대화방이 채팅으로 열립니다.</div></div>`;
  if (sel) {
    $('#tg-list').onclick = () => { talk.who = sel; talk.sel = null; $('#talk-who').value = sel; setTalkView('list'); };
    $('#tg-clear').onclick = () => { talk.sel = null; drawTalk(); };
  }
  const svg = $('#tg-svg');
  svg.querySelectorAll('.tg-e').forEach(g => g.onclick = () => {
    talk.pair = [g.dataset.a, g.dataset.b]; talk.pair.names = [nodes[g.dataset.a].name, nodes[g.dataset.b].name];
    talk.room = [...talk.pair].sort((x, y) => x.localeCompare(y)).join('\n'); talk.inRoom = true; setTalkView('chat');
  });
  svg.querySelectorAll('.tg-v').forEach(g => {
    const k = g.dataset.k;
    g.ondblclick = () => { if (nodes[k].path) openSession(nodes[k].path); };
    g.onpointerdown = e => {
      e.preventDefault();
      const pt = svg.createSVGPoint(), at = ev => { pt.x = ev.clientX; pt.y = ev.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
      const s0 = at(e), p = P[k], o = { x: p.x - s0.x, y: p.y - s0.y };
      let moved = false;
      const mv = ev => { const q = at(ev); if (!moved && Math.hypot(q.x - s0.x, q.y - s0.y) < 4) return; moved = true; p.x = q.x + o.x; p.y = q.y + o.y; p.pin = true; g.setAttribute('transform', `translate(${p.x},${p.y})`); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (moved) drawTalk(); else { talk.sel = talk.sel === k ? null : k; drawTalk(); } };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    };
  });
}

// Chat: the messages as a messenger, a room per pair that talked. Each message sits beside its sender's face (chFace);
// in a room the coordinator (else whoever spoke first) talks from the right, so a coordinator and a worker read as a
// dialogue. A reply quotes what it answers. On a narrow screen the room list and the room take turns.
function drawTalkChat(msgs) {
  const rooms = {};
  msgs.forEach(m => {
    const [a, b] = [m.f, m.t].sort((x, y) => x.key.localeCompare(y.key)), k = a.key + '\n' + b.key;
    const r = rooms[k] ||= { k, a, b, msgs: [], last: '', unread: 0 };
    r.msgs.push(m); if (m.created_at > r.last) r.last = m.created_at; if (!m.read) r.unread++;
  });
  const RL = Object.values(rooms).sort((x, y) => y.last.localeCompare(x.last)), box = $('#talk-list');
  if (!RL.length) { box.innerHTML = `<div class="empty">${talk.data ? '조건에 맞는 메시지가 없습니다.' : '불러오는 중…'}</div>`; return; }
  const room = rooms[talk.room] || RL[0];
  room.msgs.sort((x, y) => x.created_at.localeCompare(y.created_at));
  const right = room.a.coord !== room.b.coord ? (room.a.coord ? room.a : room.b) : room.msgs[0].f;
  const face = (e, px) => chFace(e.ch, px), nm = e => esc(cutW(e.name, 30));
  const link = e => e.path ? `<a href="#s=${encodeURIComponent(e.path)}">${nm(e)}</a>` : `<span title="${esc(e.note || '')}">${nm(e)}</span>`;
  const pair = r => `<span class="tc-pair">${face(r.a, 30)}${face(r.b, 30)}</span>`;
  const list = talkGrouped(RL.slice(0, 300), r => [r.a, r.b], r => {
    const l = r.msgs.reduce((x, y) => y.created_at > x.created_at ? y : x), c = TALK_TYPES[l.type]?.[1] || 'var(--muted)';
    return `<button class="tc-room${r === room ? ' on' : ''}" data-room="${esc(r.k)}">${pair(r)}
      <span class="tc-rt"><b>${nm(r.a)} · ${nm(r.b)}</b><small><i style="background:${c}"></i>${esc(chName(chWho(l.f.ch)))}: ${esc(cut(l.subject || l.question || l.body || '', 60))}</small></span>
      <span class="tc-rm"><small>${ago(r.last)}</small>${r.unread ? `<em title="안 읽음">${r.unread}</em>` : `<small>${r.msgs.length}</small>`}</span></button>`;
  });
  const byId = Object.fromEntries(room.msgs.map(m => [m.id, m]));
  let day = '', prev = null;
  const log = room.msgs.slice(-300).map(m => {
    const me = m.f.key === right.key, [label, color] = TALK_TYPES[m.type] || [m.type, 'var(--muted)'], isOpen = talk.open.has(m.id);
    const d = new Date(toDate(m.created_at)).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
    const sep = d !== day ? `<div class="tc-day"><span>${d}</span></div>` : '';
    const first = sep || prev?.f.key !== m.f.key; day = d; prev = m;
    const q = m.thread_id && m.thread_id !== m.id && byId[m.thread_id];
    const text = m.question || m.body || '';
    const extra = [m.key, m.outcome && `결과 ${m.outcome}`, m.phase && `단계 ${m.phase}`, m.priority && m.priority !== 'normal' && `우선순위 ${m.priority}`, !m.read && '안 읽음', m.failed && '전달 실패'].filter(Boolean).join(' · ');
    return `${sep}<div class="chat-b tc-b ${me ? 'me' : 'them'}${first ? '' : ' cont'}" style="--c:${color}">${me ? '' : first ? face(m.f, 34) : '<span class="chat-face"></span>'}
      <div class="tc-col">${first ? `<span class="tc-who">${esc(chName(chWho(m.f.ch)))} <small>${nm(m.f)}</small></span>` : ''}
        <div class="tc-row"><div class="chat-t tc-t${isOpen ? ' open' : ''}" data-mid="${esc(m.id)}" title="누르면 ${isOpen ? '접기' : '전체 보기'}">
          ${q ? `<div class="tc-q">↪ ${esc(cut(q.subject || q.question || q.body || '', 80))}</div>` : ''}
          <span class="talk-ty">${esc(label)}</span>${viaBadge(m)} <b>${esc(m.subject || '(제목 없음)')}</b>
          ${text ? `<div class="tc-body">${chatText(isOpen ? text : cut(text.replace(/\s+/g, ' '), 280))}${isOpen && m.cut ? '<span class="st"> … (잘림)</span>' : ''}</div>` : ''}
          ${extra ? `<div class="tc-x">${esc(extra)}</div>` : ''}
          ${isOpen && m.files.length ? `<div class="tc-x">수정한 파일 ${m.files.length}: ${m.files.map(f => esc(f.split('/').pop())).join(', ')}</div>` : ''}</div>
        <span class="chat-ts" title="${esc(m.created_at)}">${chatTime(m.created_at)}</span></div></div>
      ${me ? first ? face(m.f, 34) : '<span class="chat-face"></span>' : ''}</div>`;
  }).join('');
  // Repaints keep the room's place: at the bottom when it was there (or the room is new), else where it was read.
  const oldLog = box.querySelector('.tc-log'), oldList = box.querySelector('.tc-list');
  const stick = !oldLog || oldLog.dataset.room !== room.k || oldLog.scrollHeight - oldLog.scrollTop - oldLog.clientHeight < 40;
  const top = oldLog?.scrollTop, listTop = oldList?.scrollTop;
  box.innerHTML = `<div class="tc-wrap${talk.inRoom ? ' in-room' : ''}"><div class="tc-list" role="list">${list}</div>
    <div class="tc-room-v"><div class="tc-head"><button class="act tc-back" aria-label="대화 목록">‹</button>${pair(room)}
      <span class="tc-ht"><b>${link(room.a)} <span class="talk-arrow">↔</span> ${link(room.b)}</b><small class="st">메시지 ${room.msgs.length}${room.msgs.length > 300 ? ' · 최근 300개만' : ''} · 마지막 ${ago(room.last)}</small></span></div>
      <div class="chat-log tc-log" role="log" data-room="${esc(room.k)}">${log}</div></div></div>`;
  const nl = box.querySelector('.tc-log');
  nl.scrollTop = stick ? nl.scrollHeight : top;
  if (listTop) box.querySelector('.tc-list').scrollTop = listTop;
  box.querySelectorAll('.tc-room').forEach(b => b.onclick = () => { talk.room = b.dataset.room; talk.inRoom = true; drawTalk(); });
  talkFoldWire(box);
  box.querySelector('.tc-back').onclick = () => { talk.inRoom = false; drawTalk(); };
  nl.querySelectorAll('.tc-t').forEach(el => el.onclick = e => {
    if (e.target.closest('a') || getSelection().toString()) return;
    const id = el.dataset.mid; talk.open.has(id) ? talk.open.delete(id) : talk.open.add(id); drawTalk();
  });
}

async function renderTalk() {
  if (!talkMounted) {
    $('#view').innerHTML = `<div class="controls">
        <span class="seg" id="talk-view">${[['chat', '채팅'], ['list', '리스트'], ['graph', '그래프']].map(([k, l]) => `<button data-tv="${k}" class="${talk.view === k ? 'on' : ''}">${l}</button>`).join('')}</span>
        <span class="talk-types">${Object.entries(TALK_TYPES).map(([k, [l, c]]) => `<label class="chk talk-t" style="--c:${c}"><input type="checkbox" data-tt="${k}" ${talk.types.has(k) ? 'checked' : ''}> ${l} <b id="tc-${k}"></b></label>`).join('')}</span>
        <label>세션 <select id="talk-who" class="field"><option value="">전체</option></select></label>
        <input id="talk-q" class="field talk-q" type="search" placeholder="제목·본문 검색" value="${esc(talk.q)}">
        <label class="chk"><input type="checkbox" id="talk-th" ${talk.threads ? 'checked' : ''}> 질문·답을 스레드로 묶기</label>
        <label>기간 <select id="talk-hours" class="field">${[[1, '1시간'], [6, '6시간'], [24, '24시간'], [72, '3일'], [0, '전체']].map(([h, l]) => `<option value="${h}" ${h === talk.hours ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>최근 <select id="talk-lim" class="field">${[500, 1500, 5000].map(n => `<option ${n === talk.limit ? 'selected' : ''}>${n}</option>`).join('')}</select>건</label>
        <span id="talk-pair"></span><span class="st" id="talk-sub"></span></div>
      <div id="talk-list"><div class="empty">불러오는 중…</div></div>`;
    $('#view').querySelectorAll('[data-tt]').forEach(c => c.onchange = () => { c.checked ? talk.types.add(c.dataset.tt) : talk.types.delete(c.dataset.tt); renderTalk(); });
    $('#talk-who').onchange = e => { talk.who = e.target.value; drawTalk(); };
    $('#talk-q').oninput = e => { talk.q = e.target.value; drawTalk(); };
    $('#talk-th').onchange = e => { talk.threads = e.target.checked; drawTalk(); };
    $('#talk-hours').onchange = e => { talk.hours = +e.target.value; drawTalk(); };
    $('#talk-lim').onchange = e => { talk.limit = +e.target.value; renderTalk(); };
    $('#view').querySelectorAll('[data-tv]').forEach(b => b.onclick = () => setTalkView(b.dataset.tv));
    $('#talk-th').closest('label').style.display = talk.view === 'list' ? '' : 'none';
    talkMounted = true;
  }
  if (talk.data) drawTalk();
  await loadTalk();
  if (route().v === 'talk') { const sv = saveScroll(); drawTalk(); restoreScroll(sv); }
}

function drawTalk() {
  if (!talkMounted || !$('#talk-list')) return;
  if (talk.err && !talk.data) { $('#talk-list').innerHTML = `<div class="empty">Orca 메시지 조회 실패<br><small>${esc(talk.err)}</small></div>`; return; }
  const since = talk.hours ? new Date(Date.now() - talk.hours * 3600e3).toISOString().slice(0, 19) : '';
  const all = (talk.data?.messages || []).filter(m => !since || (m.created_at || '') >= since).map(m => ({ ...m, f: talkEnd(m.from_term, m.from_kind, m.from, m), t: talkEnd(m.to_term, m.to_kind, m.to, m) }));
  // Participant list: everyone who sent or received, busiest first.
  const ppl = {};
  all.forEach(m => [m.f, m.t].forEach(e => { (ppl[e.key] ||= { name: e.name, n: 0 }).n++; }));
  const who = $('#talk-who'), opts = '<option value="">전체</option>' + Object.entries(ppl).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `<option value="${esc(k)}" ${k === talk.who ? 'selected' : ''}>${esc(cutW(v.name, 40))} (${v.n})</option>`).join('');
  if (who.dataset.opts !== opts) { who.innerHTML = opts; who.dataset.opts = opts; }
  Object.keys(TALK_TYPES).forEach(k => { const el = $('#tc-' + k); if (el) el.textContent = k === 'heartbeat' && !talk.types.has(k) ? '' : all.filter(m => m.type === k).length; });
  const q = talk.q.trim().toLowerCase();
  const pk = talk.pair, hit = m => talk.types.has(m.type) && (!talk.who || m.f.key === talk.who || m.t.key === talk.who)
    && (!pk || (m.f.key === pk[0] && m.t.key === pk[1]) || (m.f.key === pk[1] && m.t.key === pk[0]))
    && (!q || [m.subject, m.body, m.question, m.f.name, m.t.name].some(x => String(x || '').toLowerCase().includes(q)));
  $('#talk-pair').innerHTML = pk ? `<span class="talk-pchip">${esc(cutW(pk.names[0], 24))} ↔ ${esc(cutW(pk.names[1], 24))} 사이만 <button class="act" id="talk-pair-x">✕</button></span>` : '';
  if (pk) $('#talk-pair-x').onclick = () => { talk.pair = null; drawTalk(); };
  if (talk.view !== 'list') {
    const sel = all.filter(hit);
    $('#talk-sub').textContent = `메시지 ${sel.length} · Orca 에서 ${talk.data?.fetched ?? 0}건 읽음${talk.err ? ' · 갱신 실패: ' + talk.err : ''}`;
    return talk.view === 'graph' ? drawTalkGraph(sel) : drawTalkChat(sel);
  }
  // Threads: a reply carries the root's id in thread_id; the root keeps the newest activity of the thread.
  let rows;
  if (talk.threads) {
    const byId = Object.fromEntries(all.map(m => [m.id, m])), groups = {};
    all.forEach(m => { const root = m.thread_id && byId[m.thread_id] ? m.thread_id : m.thread_id || m.id; (groups[root] ||= []).push(m); });
    rows = Object.entries(groups).filter(([, g]) => g.some(hit)).map(([root, g]) => {
      g.sort((a, b) => a.created_at.localeCompare(b.created_at));
      const head = byId[root] || g[0];
      return { head, replies: g.filter(m => m !== head), last: g[g.length - 1].created_at };
    }).sort((a, b) => b.last.localeCompare(a.last));
  } else rows = all.filter(hit).map(m => ({ head: m, replies: [], last: m.created_at }));
  const shown = rows.length, total = rows.reduce((a, r) => a + 1 + r.replies.length, 0);
  $('#talk-sub').textContent = `${talk.threads ? `스레드 ${shown} · ` : ''}메시지 ${total} · Orca 에서 ${talk.data?.fetched ?? 0}건 읽음${talk.err ? ' · 갱신 실패: ' + talk.err : ''}`;
  const end = e => e.path ? `<a href="#s=${encodeURIComponent(e.path)}">${esc(cutW(e.name, 44))}</a>${e.model ? ' ' + modelChip(e.model) : ''}` : `<span title="${esc(e.note || '')}">${esc(cutW(e.name, 44))}</span>`;
  const one = (m, reply) => {
    const [label, color] = TALK_TYPES[m.type] || [m.type, 'var(--muted)'], isOpen = talk.open.has(m.id);
    const extra = [m.key, m.outcome && `결과 ${m.outcome}`, m.phase && `단계 ${m.phase}`, m.priority && m.priority !== 'normal' && `우선순위 ${m.priority}`, !m.read && '안 읽음', m.failed && '전달 실패'].filter(Boolean).join(' · ');
    const text = m.question || m.body || '';
    return `<div class="talk-m ${reply ? 'reply' : ''} ${isOpen ? 'open' : ''}" data-mid="${esc(m.id)}" style="--c:${color}">
      <div class="talk-h"><span class="talk-ty">${esc(label)}</span>${viaBadge(m)}<span class="talk-ends">${end(m.f)} <span class="talk-arrow">→</span> ${end(m.t)}</span>
        <span class="st talk-when" title="${esc(m.created_at)}">${hm(m.created_at)} · ${ago(m.created_at)}</span></div>
      <div class="talk-s">${esc(m.subject || '(제목 없음)')}${extra ? ` <span class="st">· ${esc(extra)}</span>` : ''}</div>
      ${text ? `<div class="talk-b">${esc(isOpen ? text : cut(text.replace(/\s+/g, ' '), 220))}${isOpen && m.cut ? '<span class="st"> … (잘림)</span>' : ''}</div>` : ''}
      ${isOpen && m.files.length ? `<div class="st talk-f">수정한 파일 ${m.files.length}: ${m.files.map(f => esc(f.split('/').pop())).join(', ')}</div>` : ''}</div>`;
  };
  $('#talk-list').innerHTML = rows.length ? talkGrouped(rows.slice(0, 600), r => [r.head.f, r.head.t], r => `<div class="talk-g">${one(r.head)}${r.replies.map(m => one(m, true)).join('')}</div>`)
    + (rows.length > 600 ? `<div class="empty">최근 600개만 표시 (필터로 좁혀 보세요)</div>` : '')
    : `<div class="empty">${talk.data ? '조건에 맞는 메시지가 없습니다.' : '불러오는 중…'}</div>`;
  talkFoldWire($('#talk-list'));
  $('#talk-list').querySelectorAll('.talk-m').forEach(el => el.onclick = e => {
    if (e.target.closest('a') || getSelection().toString()) return;
    const id = el.dataset.mid; talk.open.has(id) ? talk.open.delete(id) : talk.open.add(id); drawTalk();
  });
}

// ---------- live updates ----------
// The server announces a new version only when the snapshot shows something new, and a refresh fetches only what
// changed (api.state), but each one still rebuilds the view: coalesce bursts into at most one refresh per MIN_GAP,
// hold it while the user is clicking or scrolling, and skip work while the tab is hidden.
const MIN_GAP = 4000;
let pending = false, again = false, lastRun = 0, gapT = null, stale = false;
// A redraw replaces the view's HTML: one landing mid-click eats the click, mid-scroll it jumps. Hold it while a pointer
// is down (at most HOLD_DOWN_MS, in case its pointerup went elsewhere) and for HOLD_MS after a scroll, wheel or key.
const HOLD_MS = 400, HOLD_DOWN_MS = 5000;
let downAt = 0, quietAt = 0;
addEventListener('pointerdown', () => { downAt = Date.now(); }, true);
for (const ev of ['pointerup', 'pointercancel', 'blur']) addEventListener(ev, () => { downAt = 0; quietAt = Date.now() + HOLD_MS; }, true);
for (const ev of ['wheel', 'keydown', 'scroll', 'touchmove']) addEventListener(ev, () => { quietAt = Date.now() + HOLD_MS; }, { capture: true, passive: true });
const holdFor = () => downAt && Date.now() - downAt < HOLD_DOWN_MS ? HOLD_MS : quietAt - Date.now();
// Check again after asynchronous fetches, and for the age-label timer which does not go through pump().
function whenQuiet() {
  return new Promise(resolve => {
    const check = () => {
      if (document.hidden) { document.addEventListener('visibilitychange', check, { once: true }); return; }
      const wait = holdFor();
      if (wait > 0) setTimeout(check, wait); else resolve();
    };
    check();
  });
}
let idleRenderPending = false;
async function renderWhenIdle() {
  if (idleRenderPending) return;
  idleRenderPending = true;
  try { await whenQuiet(); await render(); }
  finally { idleRenderPending = false; }
}
// now: the user changed what to show (e.g. a metric server turned off), so skip the gap.
async function pump(now) {
  if (document.hidden) { stale = true; return; }
  if (pending) { again = true; return; }
  const wait = now ? 0 : Math.max(lastRun + MIN_GAP - Date.now(), holdFor());
  if (wait > 0) { if (!gapT) gapT = setTimeout(() => { gapT = null; pump(); }, wait); return; }
  pending = true;
  // A failed fetch or a render that throws on unexpected data keeps the last screen and says so, instead of an
  // unhandled rejection that leaves the view half-drawn with no sign anything went wrong.
  try { again = false; lastRun = Date.now(); refreshError = null; await refresh(); }
  catch (e) { refreshError = String(e?.message || e); console.error(e); if (state) renderHealth(); }
  finally { pending = false; }
  if (again) pump();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && stale) { stale = false; pump(); } });
// Native apps resume after WebKit/network suspension even when visibilitychange was never delivered.
// Reconnect without replacing the page: native tabs, sheets, scroll and unsaved forms remain in place.
window.adashNative = {
  resume() {
    api.resume();
    stale = false;
    pump(true);
    checkBuildSoon();
  },
};

// A tab opened before a new deployment keeps old logic (e.g. no hidden filter): reload once build.json changes.
// An installed PWA is mostly resumed, not reopened, so the check also runs when the page comes back (shown,
// focused, back online), at most every 10 s; before the reload the service worker updates too.
let pageBuild, buildChecked = 0;
async function checkBuild() {
  buildChecked = Date.now();
  chLoad();  // characters put up since: no deploy, so no reload either
  const b = await api.build();
  if (pageBuild === undefined) pageBuild = b;
  else if (b && b !== pageBuild) {
    await navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
    location.reload();
  }
}
const checkBuildSoon = () => { if (!document.hidden && Date.now() - buildChecked > 10000) checkBuild(); };
checkBuild();
setInterval(checkBuildSoon, 60000);
document.addEventListener('visibilitychange', checkBuildSoon);
addEventListener('focus', checkBuildSoon);
addEventListener('online', checkBuildSoon);
addEventListener('pageshow', e => { if (e.persisted) checkBuildSoon(); });
// 「메트릭 서버」 panel, opened from the connection badge: the servers this device reads (each tried before it is
// added), which of them are on, and whether the agents view merges them or splits them per server. It also opens by
// itself when no server has connected after a few seconds (a new device, the server down), since an empty dashboard
// alone does not say why.
const srvState = x => !x.on ? ['', '꺼짐'] : x.live ? ['ok', '연결됨'] : x.error ? ['bad', x.error] : ['bad', '연결 안 됨'];
function serverPanel() {
  const el = $('#server-panel'), list = api.servers();
  el.innerHTML = `<div class="pop-h"><b>메트릭 서버</b><span class="st">이 기기에만 저장 · 체크한 서버만 보입니다</span><button class="act" data-sp="close">닫기</button></div>
    <div class="sp-row"><span>보기</span><span class="seg" id="sp-view"><button data-k="merged">합쳐 보기</button><button data-k="split">서버별 보기</button></span></div>
    ${list.map(x => `<div class="sp-srv" data-id="${x.id}">
      <div class="sp-row"><input type="checkbox" data-on${x.on ? ' checked' : ''} title="이 서버를 화면에 포함">
        <input class="sp-name" data-name value="${esc(x.name)}" title="이름 (바꾸면 바로 저장)">
        <button class="act" data-sp="test">시험</button><button class="act" data-sp="del">삭제</button></div>
      <div class="sp-row sp-sub"><code>${esc(x.url)}</code><span class="sp-msg ${srvState(x)[0]}" data-st>${esc(srvState(x)[1])}</span></div>
    </div>`).join('') || '<div class="sp-msg bad">등록된 서버가 없습니다.</div>'}
    <div class="sp-row sp-add"><input id="sp-new-name" placeholder="이름 (선택)" spellcheck="false">
      <input id="sp-url" type="url" spellcheck="false" autocomplete="url" placeholder="${esc(api.DEFAULT)}"><button class="act big" data-sp="add">추가</button></div>
    <div class="sp-msg" id="sp-msg"></div>
    <ul class="sp-help">
      <li>이 Mac 에서: <code>${esc(api.DEFAULT)}</code></li>
      <li>다른 기기(tailnet)에서: 그 Mac 에서 <code>tailscale serve --bg 8787</code> 후 <code>https://&lt;mac&gt;.&lt;tailnet&gt;.ts.net</code></li>
      <li>서버는 이 페이지 주소를 허용해야 합니다: <code>--origin ${esc(location.origin)}</code></li>
      <li>Chrome 이 「로컬 네트워크의 기기에 접근」 권한을 물으면 허용해야 합니다 (주소창 왼쪽 사이트 설정에서 바꿀 수 있음)</li>
    </ul>`;
  const msg = $('#sp-msg'), say = (text, cls = '') => { msg.className = 'sp-msg ' + cls; msg.textContent = text; };
  const verdict = r => !r.ok ? [r.error, 'bad'] : r.api !== api.API_VERSION ? [`연결은 되지만 서버 API v${r.api} 가 페이지 v${api.API_VERSION} 와 다릅니다`, 'bad'] : ['연결됩니다', 'ok'];
  // Every change goes through setServers, which reconnects; the snapshot is refetched at once. The panel stays open
  // (data-sticky: only 닫기 or its button closes it) and redraws with the new list.
  const apply = list => { api.setServers(list); pump(true); serverPanel(); };
  el.querySelectorAll('#sp-view button').forEach(b => {
    b.classList.toggle('on', b.dataset.k === srvView);
    b.onclick = () => { srvView = b.dataset.k; try { localStorage.setItem('adash.srvview', srvView); } catch {} render(); serverPanel(); };
  });
  el.querySelectorAll('.sp-srv').forEach(row => {
    const id = row.dataset.id, cur = () => api.servers().map(x => ({ ...x }));
    row.querySelector('[data-on]').onchange = e => apply(cur().map(x => x.id === id ? { ...x, on: e.target.checked } : x));
    row.querySelector('[data-name]').onchange = e => { api.setServers(cur().map(x => x.id === id ? { ...x, name: e.target.value } : x)); render(); };
    row.querySelector('[data-sp=del]').onclick = async () => { if (await uiConfirm(`${api.server(id).name} 을(를) 목록에서 지울까요?`)) apply(cur().filter(x => x.id !== id)); };
    row.querySelector('[data-sp=test]').onclick = async () => {
      const st = row.querySelector('[data-st]');
      st.className = 'sp-msg'; st.textContent = '시험 중…';
      const [text, cls] = verdict(await api.probe(api.server(id).url));
      st.className = 'sp-msg ' + cls; st.textContent = text;
    };
  });
  const add = async () => {
    const url = $('#sp-url').value.trim().replace(/\/+$/, '');
    if (!url) return say('주소를 입력하세요', 'bad');
    if (api.servers().some(x => x.url === url)) return say('이미 등록된 주소입니다', 'bad');
    say('시험 중…');
    const r = await api.probe(url), [text, cls] = verdict(r);
    say(text, cls);
    if (cls === 'ok' || await uiConfirm(`${text}\n그래도 추가할까요?`)) apply([...api.servers(), { name: $('#sp-new-name').value, url, on: true }]);
  };
  el.querySelector('[data-sp=add]').onclick = add;
  $('#sp-url').onkeydown = e => { if (e.key === 'Enter') add(); };
  el.querySelector('[data-sp=close]').onclick = () => { el.hidden = true; };
  el.hidden = false;
}
// Connection badge: 실시간 when every server that is on streams, n/m when some do; the panel's status lines follow.
function renderConn() {
  const on = srvOn(), live = on.filter(x => x.live).length;
  $('#conn').className = live ? 'conn on' + (live < on.length ? ' part' : '') : 'conn';
  $('#conn span').textContent = !on.length ? '서버 없음' : live === on.length ? '실시간' + (on.length > 1 ? ` ${live}` : '') : live ? `실시간 ${live}/${on.length}` : '재연결 중';
  $('#conn').title = on.map(x => `${x.name} (${x.url}): ${srvState(x)[1]}`).join('\n') + '\n눌러서 메트릭 서버 설정';
  $('#srv-btn').className = 'dock-btn ' + $('#conn').className.replace('conn', '').trim();
  $('#srv-btn').dataset.tip = '메트릭 서버 · ' + $('#conn span').textContent;
  const el = $('#server-panel');
  if (!el.hidden) for (const x of api.servers()) {
    const st = el.querySelector(`.sp-srv[data-id="${x.id}"] [data-st]`), [cls, text] = srvState(x);
    if (st && st.textContent !== '시험 중…') { st.className = 'sp-msg ' + cls; st.textContent = text; }
  }
}
// The badge and the bar's server button both toggle the panel. It is a .dock-pop: opening it closes any other one.
$('#conn').onclick = $('#srv-btn').onclick = () => { if ($('#server-panel').hidden) serverPanel(); else $('#server-panel').hidden = true; };
setTimeout(() => { if (!srvOn().some(x => x.live) && $('#server-panel').hidden) serverPanel(); }, 4000);
// 「새 에이전트」 panel: start an agent through Orca on a metric server's Mac — in a new worktree (its own branch off
// the repo default, setup hook run) or in a worktree that exists — or type a prompt into a running agent's terminal.
// The form survives re-renders in lp; places (Orca's repos and worktrees) are asked of the chosen server.
const lp = { mode: 'worktree', server: null, places: null, placesOf: null, repo: '', worktree: '', name: '', agent: 'claude',
  model: '', effort: '', title: '', prompt: '', handle: '', text: '', busy: false, msg: '', cls: '' };
const lpTargets = () => (state?.all || state?.sessions || []).filter(s => s.orca_focus && !s.parent && !closing.has(s.orca_focus))
  .sort((a, b) => (OPEN(status(b)) - OPEN(status(a))) || String(b.last_ts || '').localeCompare(String(a.last_ts || '')));
async function lpLoad(fresh) {
  const srv = lp.server;
  lp.places = null; lp.placesOf = srv;
  const p = await api.places(srv, fresh);
  if (lp.server !== srv) return;
  lp.places = p || { error: '이 서버는 「새 에이전트」를 지원하지 않습니다 (서버를 새 버전으로 재시작)' };
  if (!lp.places.error) {
    if (!lp.places.repos.some(r => r.id === lp.repo)) lp.repo = lp.places.repos[0]?.id || '';
    if (!lp.places.worktrees.some(w => w.id === lp.worktree)) lp.worktree = '';
  }
  if (!$('#launch-panel').hidden) launchPanel();
}
function launchPanel(mode, handle) {
  const el = $('#launch-panel'), on = srvOn();
  if (mode) lp.mode = mode;
  if (handle) { lp.handle = handle; lp.msg = ''; }
  if (!on.some(x => x.id === lp.server)) lp.server = on[0]?.id || null;
  if (lp.mode !== 'send' && lp.server && lp.placesOf !== lp.server) lpLoad();
  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  const p = lp.places, wts = p?.worktrees || [], repoName = id => p?.repos.find(r => r.id === id)?.name || '';
  const where = lp.mode === 'send' ? '' : !p ? '<div class="sp-msg">Orca 목록을 읽는 중…</div>' : p.error ? `<div class="sp-msg bad">${esc(p.error)}</div>`
    : lp.mode === 'worktree' ? `<label class="lp-row"><span>저장소</span><select class="field" data-lp="repo">${p.repos.map(r => opt(r.id, r.name, lp.repo)).join('')}</select></label>
      <label class="lp-row"><span>이름</span><input class="field" data-lp="name" value="${esc(lp.name)}" placeholder="fix-login-500" spellcheck="false" autocomplete="off" pattern="[A-Za-z0-9][A-Za-z0-9._\\-]*" maxlength="60"></label>
      <p class="lp-help">기본 브랜치에서 새 브랜치를 따고 setup 훅을 돌린 뒤 에이전트를 띄웁니다. 이름은 영문·숫자·<code>.-_</code> (브랜치 이름이 됨).</p>`
    : `<label class="lp-row"><span>워크트리</span><select class="field" data-lp="worktree">${opt('', '고르세요', lp.worktree)}${p.repos.map(r => {
        const ws = wts.filter(w => w.repo === r.id);
        return ws.length ? `<optgroup label="${esc(r.name)}">${ws.map(w => opt(w.id, `${w.name}${w.main ? ' (메인)' : ''}${w.branch && w.branch !== w.name ? ' · ' + w.branch : ''}`, lp.worktree)).join('')}</optgroup>` : '';
      }).join('')}</select></label>
      <p class="lp-help">고른 워크트리에 에이전트 탭을 하나 더 띄웁니다 (워커). 같은 체크아웃을 쓰므로 다른 에이전트와 같은 파일을 고치지 않게 나눠 주세요.</p>`;
  const targets = lpTargets();
  if (lp.mode === 'send' && !targets.some(s => s.orca_focus === lp.handle)) lp.handle = targets[0]?.orca_focus || '';
  const body = lp.mode === 'send' ? (targets.length ? `<label class="lp-row"><span>에이전트</span><select class="field" data-lp="handle">${targets.map(s =>
      opt(s.orca_focus, `${cut(nameOf(s), 40)} · ${wtShort(s.place)} · ${ST_LABEL[status(s)]}`, lp.handle)).join('')}</select></label>
      <textarea class="field" data-lp="text" rows="5" placeholder="에이전트에게 보낼 말 (Enter 까지 눌러 보냄)" aria-label="보낼 프롬프트">${esc(lp.text)}</textarea>
      <p class="lp-help">Orca 터미널에 그대로 입력하고 Enter 를 누릅니다. 에이전트가 응답 중이면 지금 턴이 끝난 뒤 읽습니다.</p>`
      : '<div class="sp-msg">Orca 터미널에 연결된 에이전트가 없습니다.</div>')
    : `${where}
      <div class="lp-row"><span>에이전트</span><span class="seg" data-lp-seg="agent">${['claude', 'codex'].map(a => `<button type="button" data-k="${a}"${lp.agent === a ? ' class="on"' : ''}>${a === 'claude' ? 'Claude' : 'Codex'}</button>`).join('')}</span></div>
      <label class="lp-row"><span>모델</span><input class="field" data-lp="model" value="${esc(lp.model)}" placeholder="기본 (${lp.agent === 'claude' ? '예: opus, sonnet' : '예: gpt-5.5'})" spellcheck="false" autocomplete="off">
        <select class="field" data-lp="effort" aria-label="effort"${lp.model ? '' : ' disabled'}>${opt('', 'effort 기본', lp.effort)}${['low', 'medium', 'high', 'xhigh', 'max'].map(x => opt(x, x, lp.effort)).join('')}</select></label>
      <label class="lp-row"><span>탭 이름</span><input class="field" data-lp="title" value="${esc(lp.title)}" placeholder="${esc(lp.mode === 'worktree' ? lp.name || '워크트리 이름' : wts.find(w => w.id === lp.worktree)?.name || '하는 일 (예: 로그인 500 원인 추적)')}" maxlength="60"></label>
      <textarea class="field" data-lp="prompt" rows="5" placeholder="첫 프롬프트 (비우면 에이전트만 띄움)" aria-label="첫 프롬프트">${esc(lp.prompt)}</textarea>`;
  const can = !lp.busy && (lp.mode === 'send' ? lp.handle && lp.text.trim()
    : p && !p.error && (lp.mode === 'worktree' ? lp.repo && /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/.test(lp.name) : lp.worktree));
  el.innerHTML = `<div class="pop-h"><b>새 에이전트</b><span class="st">Orca 로 띄움</span><button class="act" data-lp-close>닫기</button></div>
    <div class="lp-row"><span class="seg" data-lp-seg="mode"><button type="button" data-k="worktree">새 워크트리</button><button type="button" data-k="agent">기존 워크트리</button><button type="button" data-k="send">프롬프트 보내기</button></span></div>
    ${on.length > 1 && lp.mode !== 'send' ? `<label class="lp-row"><span>서버</span><select class="field" data-lp="server">${on.map(x => opt(x.id, x.name, lp.server)).join('')}</select></label>` : ''}
    ${body}
    <div class="lp-foot"><span class="sp-msg ${lp.cls}">${esc(lp.msg)}</span>
      ${lp.mode === 'send' ? '' : '<button class="act" data-lp-reload title="Orca 의 저장소·워크트리 목록을 다시 읽음">새로고침</button>'}
      <button class="act big accent" data-lp-go${can ? '' : ' disabled'}>${lp.busy ? (lp.mode === 'send' ? '보내는 중…' : '띄우는 중…') : lp.mode === 'send' ? '보내기' : '띄우기'}</button></div>`;
  el.querySelectorAll('[data-lp-seg] button').forEach(b => {
    const k = b.closest('[data-lp-seg]').dataset.lpSeg;
    b.classList.toggle('on', lp[k] === b.dataset.k);
    b.onclick = () => { lp[k] = b.dataset.k; lp.msg = ''; launchPanel(); };
  });
  el.querySelectorAll('[data-lp]').forEach(f => {
    const k = f.dataset.lp;
    f.oninput = f.onchange = e => {
      lp[k] = f.value;
      if (k === 'model' && !f.value) lp.effort = '';
      // selects and the model box change what else is shown; typing elsewhere only re-checks the button
      if (f.tagName === 'SELECT' || (k === 'model' && e.type === 'change')) { if (k === 'server') lp.placesOf = null; launchPanel(); }
      else el.querySelector('[data-lp-go]').disabled = lp.busy || (lp.mode === 'send' ? !(lp.handle && lp.text.trim())
        : !(p && !p.error && (lp.mode === 'worktree' ? lp.repo && /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/.test(lp.name) : lp.worktree)));
    };
  });
  el.querySelector('[data-lp-reload]')?.addEventListener('click', () => lpLoad(true));
  el.querySelector('[data-lp-close]').onclick = () => { el.hidden = true; };
  el.querySelector('[data-lp-go]').onclick = () => lp.mode === 'send' ? lpSend() : lpLaunch();
  el.hidden = false;
}
const lpSay = (msg, cls = '') => { lp.msg = msg; lp.cls = cls; if (!$('#launch-panel').hidden) launchPanel(); };
async function lpSend() {
  const s = lpTargets().find(x => x.orca_focus === lp.handle), who = s ? `「${cut(nameOf(s), 30)}」` : '에이전트';
  lp.busy = true; lpSay('');
  const r = await api.send(lp.handle, lp.text.trim()).catch(() => ({ status: 502, body: { error: '대시보드 서버에 보내지 못했습니다' } }));
  lp.busy = false;
  if (r.status !== 200) return lpSay(r.body?.error || `보내지 못했습니다 (${r.status})`, 'bad');
  lp.text = '';
  const said = r.body.started ? `${who} 에 보냈습니다` : `${who} 터미널에 넣었습니다 — 지금 턴이 끝나면 읽습니다`;
  lpDone();
  toast(said);
}
async function lpLaunch() {
  const body = { kind: lp.mode, agent: lp.agent, model: lp.model.trim(), effort: lp.model.trim() ? lp.effort : '', title: lp.title.trim(), prompt: lp.prompt.trim(),
    ...(lp.mode === 'worktree' ? { repo: lp.repo, name: lp.name.trim() } : { worktree: lp.worktree }) };
  lp.busy = true; lpSay(lp.mode === 'worktree' ? '워크트리를 만들고 setup 을 돌리는 중… (수십 초 걸릴 수 있음)' : '에이전트를 띄우는 중…');
  const r = await api.launch(lp.server, body).catch(() => ({ status: 502, body: { error: '대시보드 서버에 보내지 못했습니다' } }));
  if (r.status !== 202) { lp.busy = false; return lpSay(r.body?.error || `띄우지 못했습니다 (${r.status})`, 'bad'); }
  const label = r.body.label, t0 = Date.now();
  let j = null;
  while (Date.now() - t0 < 6 * 60e3) {
    await new Promise(res => setTimeout(res, 1500));
    try { j = await api.closeJob(r.body.job); } catch { continue; }
    if (!j || j.state === 'done') break;
  }
  lp.busy = false;
  const err = !j ? '결과를 찾을 수 없습니다 (대시보드 서버가 재시작됨) — Orca 에서 확인하세요'
    : j.state !== 'done' ? '6분 안에 끝나지 않았습니다 — Orca 에서 확인하세요' : j.failed?.[0]?.error;
  if (err) return lpSay(err, 'bad');
  Object.assign(lp, { name: '', title: '', prompt: '', placesOf: null });
  lpDone();
  $('#toast').show(`「${cut(label, 30)}」 에이전트를 띄웠습니다${j.note ? ' · ' + j.note : ''}`, j.handle ? { action: 'Orca 에서 열기', onAction: () => api.focus(j.handle)
    .then(x => x.status !== 200 && toast(x.body?.error || 'Orca 전환 실패')) } : {});
}
$('#launch-btn').onclick = () => { if ($('#launch-panel').hidden) launchPanel(); else $('#launch-panel').hidden = true; };
// ---------- chat ----------
// The conversation with an agent as a chat with its person (chWho): its replies on the left beside its face, the
// prompts on the right, and a box that types into the agent's Orca terminal (api.send, as 「프롬프트 보내기」). Two
// done: the toast says so, and the panel closes (it opens next time without the old message)
const lpDone = () => { lp.msg = ''; lp.cls = ''; $('#launch-panel').hidden = true; };
// places: the session page (a box under the header) and a sheet over the agents list or the office, opened by a right
// click or a long press on a card or a person. The conversation is /api/chat, read again when the session's last_ts
// moves; a live update repaints only the log, so the box keeps what is being typed (and an IME composition).
const chat = { cache: {}, draft: {}, sent: {}, busy: {}, note: {}, stick: {}, top: {} };
const chatSess = p => (state?.all || state?.sessions || []).find(x => x.path === p) || (detail?.path === p ? detail : null);
const chatHandle = s => s && (s.orca_focus ?? state?.all?.find(x => x.path === s.path)?.orca_focus) || '';
const chatTime = ts => ts ? new Date(toDate(ts)).toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '';
// A message as said: escaped, with its **bold** and `code` drawn (the rest of the markdown stays as typed).
const chatText = t => esc(t).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
const chatNorm = t => String(t || '').replace(/\s+/g, ' ').trim();
function chatGet(s) {
  const c = chat.cache[s.path] ||= { msgs: null, ts: undefined, busy: false };
  if (c.ts !== s.last_ts && !c.busy) {
    const ts = s.last_ts;
    c.busy = true;
    api.chat(s.path).then(m => { c.msgs = m || []; c.err = false; }).catch(() => { c.msgs ||= []; c.err = true; })
      .finally(() => { c.ts = ts; c.busy = false; chatPaint(s.path); });
  }
  return c.msgs;
}
// A person's face: the top of their SD bust sprite (pose 0), scaled to fill a circle of size px.
function chFace(s, size = 32) {
  const a = CH_ART[chWho(s)].sdb, k = size * 1.5 / a.pw, w = a.pw * k;
  return `<span class="chat-face" style="width:${size}px;height:${size}px;background-image:url(${chSdSrc(chWho(s), 'bust')});background-size:${a.pw * a.top.length * k}px ${a.ph * k}px;background-position:${-(w - size) / 2}px ${-a.top[0] * a.ph * k}px" aria-hidden="true"></span>`;
}
function chatLogHtml(s) {
  const msgs = chatGet(s), c = chat.cache[s.path], face = chFace(s);
  if (!msgs) return '<div class="chat-empty st">대화를 읽는 중…</div>';
  // Sent from here and not yet in the log: shown as pending until the prompt turns up there.
  const sent = chat.sent[s.path] = (chat.sent[s.path] || []).filter(x => !msgs.some(m => m.role === 'user' && msOf(m.ts) >= x.at - 60e3
    && chatNorm(m.text).startsWith(chatNorm(x.text).slice(0, 40))));
  const them = (m, first) => `<div class="chat-b them${first ? '' : ' cont'}">${first ? face : '<span class="chat-face"></span>'}<div class="chat-t">${chatText(m.text)}</div><span class="chat-ts">${chatTime(m.ts)}</span></div>`;
  const me = (m, pend) => `<div class="chat-b me${pend ? ' pend' : ''}"><span class="chat-ts">${pend ? (m.queued ? '대기 · 턴이 끝나면 읽음' : '보냄') : chatTime(m.ts)}</span><div class="chat-t">${chatText(m.text)}</div></div>`;
  const st = status(s), la = s.last_action;
  const rows = msgs.map((m, i) => m.role === 'user' ? me(m) : them(m, msgs[i - 1]?.role !== 'assistant'));
  rows.push(...sent.map(x => me(x, true)));
  if (s.decision) rows.push(`<div class="chat-b them note">${face}<div class="chat-t"><b>결정을 기다려요</b> · ${esc(cut(s.decision.question || s.decision.questions?.[0]?.question || '', 120))}</div></div>`);
  else if (st === 'run') rows.push(`<div class="chat-b them note">${face}<div class="chat-t"><span class="chat-dots" aria-label="작업 중"><i></i><i></i><i></i></span>${la ? ` <span class="st">${esc(cut(la.text, 80))}</span>` : ''}</div></div>`);
  if (!rows.length) return `<div class="chat-empty st">${c?.err ? '대화를 읽지 못했습니다' : '아직 대화가 없습니다'}</div>`;
  return (msgs.length >= 200 ? '<div class="chat-empty st">최근 200개만 보입니다</div>' : '') + rows.join('');
}
function chatHtml(s) {
  const p = s.path, h = chatHandle(s), busy = chat.busy[p], [msg, cls] = chat.note[p] || ['', ''];
  return `<div class="chat" data-chat="${esc(p)}">
    <div class="chat-log" role="log" aria-label="${esc(nameOf(s))} 와의 대화">${chatLogHtml(s)}</div>
    <form class="chat-form"><textarea class="field chat-in" rows="1" aria-label="${esc(chName(chWho(s)))} 에게 보낼 말"
        placeholder="${h ? `${esc(chName(chWho(s)))} 에게 말하기` : 'Orca 터미널에 연결되지 않아 보낼 수 없습니다'}" title="Enter 보내기 · Shift+Enter 줄바꿈"${h ? '' : ' disabled'}>${esc(chat.draft[p] || '')}</textarea>
      <button class="act big accent" type="submit"${h && !busy && (chat.draft[p] || '').trim() ? '' : ' disabled'}>${busy ? '보내는 중…' : '보내기'}</button></form>
    <div class="chat-note sp-msg ${cls}"${msg ? '' : ' hidden'}>${esc(msg)}</div></div>`;
}
// Repaint every chat on show for a session: the log, and the form's state, leaving the text box itself alone.
function chatPaint(p) {
  const s = chatSess(p);
  document.querySelectorAll('.chat[data-chat]').forEach(el => {
    if (el.dataset.chat !== p || !s) return;
    const log = el.querySelector('.chat-log'), h = chatHandle(s), busy = chat.busy[p], [msg, cls] = chat.note[p] || ['', ''];
    const html = chatLogHtml(s);
    if (log.dataset.html !== html) { log.innerHTML = html; log.dataset.html = html; }
    log.scrollTop = chat.stick[p] !== false ? log.scrollHeight : chat.top[p] || 0;
    const ta = el.querySelector('.chat-in'), b = el.querySelector('.chat-form button'), n = el.querySelector('.chat-note');
    ta.disabled = !h;
    chatGrow(ta);
    b.disabled = !h || busy || !(chat.draft[p] || '').trim();
    b.textContent = busy ? '보내는 중…' : '보내기';
    n.hidden = !msg; n.textContent = msg; n.className = `chat-note sp-msg ${cls}`;
  });
  const dlg = $('#chat-dlg');
  if (dlg?.open && dlg.dataset.path === p && s) {
    dlg.querySelector('.chat-dlg-s').textContent = `${chName(chWho(s))} · ${ST_LABEL[status(s)]}`;
    const o = dlg.querySelector('.chat-dlg-orca'), html = chatCloseBtn(s);
    if (o.dataset.html !== html) { o.innerHTML = html; o.dataset.html = html; }
  }
}
// The sheet's 「Orca 에서 닫기」 (the 「닫기」 beside it only closes the sheet): the same confirm as a card's 「닫기」.
const chatCloseBtn = s => { const h = chatHandle(s);
  return h && !closing.has(h) ? `<button type="button" class="act danger" data-act="close" data-handle="${esc(h)}" data-path="${esc(s.path)}" title="Orca 에서 이 터미널을 닫음 (세션 기록은 남음)">Orca 에서 닫기</button>` : ''; };
const chatSync = () => new Set([...document.querySelectorAll('.chat[data-chat]')].map(el => el.dataset.chat)).forEach(chatPaint);
async function chatSend(p) {
  const s = chatSess(p), h = chatHandle(s), text = (chat.draft[p] || '').trim();
  if (!h || !text || chat.busy[p]) return;
  chat.busy[p] = true; chat.note[p] = null; chatPaint(p);
  const r = await api.send(h, text).catch(() => ({ status: 502, body: { error: '대시보드 서버에 보내지 못했습니다' } }));
  chat.busy[p] = false;
  if (r.status === 200) {
    (chat.sent[p] ||= []).push({ text, at: Date.now(), queued: !r.body.started });
    chat.draft[p] = ''; chat.stick[p] = true;
    document.querySelectorAll('.chat[data-chat]').forEach(el => { if (el.dataset.chat === p) { const ta = el.querySelector('.chat-in'); ta.value = ''; chatGrow(ta); } });
  } else chat.note[p] = [r.body?.error || `보내지 못했습니다 (${r.status})`, 'bad'];
  chatPaint(p);
}
const chatGrow = ta => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 160) + 'px'; };
const COARSE = matchMedia('(pointer: coarse)');
document.addEventListener('input', e => {
  const ta = e.target.closest?.('.chat-in');
  if (!ta) return;
  const p = ta.closest('.chat').dataset.chat;
  chat.draft[p] = ta.value;
  chatGrow(ta);
  ta.form.querySelector('button').disabled = !chatHandle(chatSess(p)) || chat.busy[p] || !ta.value.trim();
});
// Enter sends (not mid-composition: Korean input ends a syllable with Enter); on a touch keyboard Enter is a new line.
document.addEventListener('keydown', e => {
  const ta = e.target.closest?.('.chat-in');
  if (!ta || e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229 || COARSE.matches) return;
  e.preventDefault();
  chatSend(ta.closest('.chat').dataset.chat);
});
document.addEventListener('submit', e => {
  const f = e.target.closest('.chat-form');
  if (!f) return;
  e.preventDefault();
  chatSend(f.closest('.chat').dataset.chat);
});
document.addEventListener('scroll', e => {
  const log = e.target.classList?.contains('chat-log') && e.target;
  if (!log) return;
  const p = log.closest('.chat').dataset.chat;
  chat.stick[p] = log.scrollTop + log.clientHeight >= log.scrollHeight - 24;
  chat.top[p] = log.scrollTop;
}, true);

// The sheet: a modal over the page, the person and their state on top, 「상세」 to the session page.
function chatOpen(p) {
  const s = chatSess(p);
  if (!s) return;
  let d = $('#chat-dlg');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'chat-dlg'; d.className = 'dialog chat-dlg';
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-chat-close], [data-chat-detail]')) d.close(); });
    document.body.appendChild(d);
  }
  if (d.open && d.dataset.path === p) return;
  d.dataset.path = p;
  d.innerHTML = `<div class="chat-dlg-in"><div class="chat-dlg-h">${chFace(s, 44)}<div class="chat-dlg-t"><b>${esc(nameOf(s))}</b><span class="st chat-dlg-s"></span></div>
      <span class="chat-dlg-orca"></span><a class="act" href="#s=${encodeURIComponent(p)}" data-chat-detail>상세</a><button type="button" class="act" data-chat-close>닫기</button></div>${chatHtml(s)}</div>`;
  chat.stick[p] = true;
  if (!d.open) d.showModal();
  chatPaint(p);
  const ta = d.querySelector('.chat-in');
  chatGrow(ta);
  if (!COARSE.matches && !ta.disabled) ta.focus(); else d.querySelector('[data-chat-close]').focus();
}
// Right click, or a still press of half a second (finger or pen), on an agent card or a person in the office. The
// click that ends a long press does not also open the session; a pan under it is let go.
const chatTarget = el => el.closest?.('.card[data-path], .ch[data-path]');
const chatSkip = el => el.closest('[data-act], a, input, textarea, select, .acts');
document.addEventListener('contextmenu', e => {
  const t = chatTarget(e.target);
  if (!t || chatSkip(e.target)) return;
  e.preventDefault();
  chatOpen(t.dataset.path);
});
let chatHold = null, chatHeld = false;
document.addEventListener('pointerdown', e => {
  clearTimeout(chatHold?.t); chatHold = null;
  const t = e.pointerType !== 'mouse' && chatTarget(e.target);
  if (!t || chatSkip(e.target)) return;
  chatHold = { x: e.clientX, y: e.clientY, t: setTimeout(() => {
    chatHold = null; chatHeld = true;
    dispatchEvent(new PointerEvent('pointercancel'));  // ends a pan before the sheet covers it
    navigator.vibrate?.(10);
    chatOpen(t.dataset.path);
  }, 500) };
});
addEventListener('pointermove', e => { if (chatHold && Math.hypot(e.clientX - chatHold.x, e.clientY - chatHold.y) > 10) { clearTimeout(chatHold.t); chatHold = null; } });
addEventListener('pointerup', () => { clearTimeout(chatHold?.t); chatHold = null; });
addEventListener('pointercancel', e => { if (e.isTrusted) { clearTimeout(chatHold?.t); chatHold = null; } });
document.addEventListener('click', e => { if (chatHeld) { chatHeld = false; e.stopPropagation(); e.preventDefault(); } }, true);
// ---------- projects ----------
// Project progress from the metric servers started with --projects-dir (one progress.json per project; the servers
// derive every figure, this only lays it out). Two views of the same list:
// - 프로젝트별: one straight line of stages per project, always in stage order. A project folds open (accordion) into
//   its stages and steps.
// - 전체 시계열: one trunk with a branch per project, git-graph style (pjTimeline). Picking a project focuses its
//   branch and opens the same detail below the graph (가로) or beside it (세로).
// Picking a step splits the detail: the stages and steps on one side, the step's Obsidian note on the other. The
// documents themselves open in Obsidian: a step's 「Obsidian」 button, the note's title, its 「Obsidian 에서 열기」, and
// the [[links]] in it (obsLink, or a search for a link outside the project folder).
const PJ_ST = { done: '완료', failed: '실패', active: '진행 중', pending: '예정', scheduling: '일정 미정', empty: '작업 없음' };
const PJ_C = { done: 'var(--done)', failed: 'var(--bad)', active: 'var(--run)', pending: 'var(--muted)', scheduling: 'var(--idle)', empty: 'var(--idle)' };
const pjFin = st => st.status === 'done' || st.status === 'failed';
// A stage's status as a class name. 'empty' would also pick up the design system's empty-state block (.empty: padding
// 40px, centred), which pushed a stage with no steps off its line: it is drawn as 'blank'.
const pjCls = s => s === 'empty' ? 'blank' : s;
// A note in Obsidian (obsLink): its absolute path comes from the project's progress.json path (absolute).
const pjObsidian = obsLink;
const pjAbs = (p, rel) => p.path.replace(/[^/]*$/, '') + rel;
const pjPct = x => x.total ? Math.round(x.counts.done / x.total * 100) : 0;
const pjPeriod = (a, b) => a ? (b && b !== a ? `${a} ~ ${b}` : a) : '날짜 미정';
const pjChip = s => `<span class="chip" style="--c: ${PJ_C[s]}">${PJ_ST[s] || s}</span>`;
// A project is named by its server and folder name; server ids carry no ':'.
const pjKeyOf = p => `${p.server}:${p.name}`;
const pjSplitKey = k => { const i = k.indexOf(':'); return [k.slice(0, i), k.slice(i + 1)]; };
// A stage node: its number in a circle; an active one's ring is a gauge of its finished steps (--pct).
const pjNode = st => `<i class="pj-dot" style="--pct: ${pjPct(st)}">${st.no}</i>`;

let pj = { view: 'flow', orient: 'auto' };  // adash.proj: which view, and the timeline's orientation (auto|h|v)
try { Object.assign(pj, JSON.parse(localStorage.getItem('adash.proj') || '{}')); } catch {}
const pjSave = () => { try { localStorage.setItem('adash.proj', JSON.stringify(pj)); } catch {} };
let pjData = null;         // api.projects(); dropped when a server says its projects changed
let pjFull = {};           // key -> api.project() (with steps); dropped with pjData
const pjNotes = {};        // key + '\n' + path -> api.note()
let pjOpen = null;         // 프로젝트별: the project folded open
let pjFocus = null;        // 전체 시계열: the focused project
let pjNote = null;         // the note in the split: {key, path}, or null
let pjScrollTo = null;     // a stage number to bring into view once the detail is drawn
const pjStage = {};        // key -> the stage picked in the detail; a phone shows only that stage's steps
let pjSrcKey = '';         // the servers on and their connection, as of the last projects fetch (connect() watches it)
const pjVertical = () => pj.orient === 'v' || (pj.orient === 'auto' && innerWidth < innerHeight);

async function renderProjects() {
  if (!pjData) { try { pjData = await api.projects(); } catch { pjData = { enabled: false, dirs: [], projects: [] }; } }
  if (route().v !== 'projects') return;
  const d = pjData, tl = pj.view === 'timeline', vert = tl && pjVertical();
  const seg = (key, opts) => `<span class="seg" data-pj-seg="${key}">${opts.map(([k, l]) => `<button type="button" data-k="${k}" class="${pj[key] === k ? 'on' : ''}">${l}</button>`).join('')}</span>`;
  const broken = [...d.dirs.filter(x => x.error).map(x => `${srvName(x.server)} ${x.dir}: ${x.error}`),
    ...(tl ? d.projects.filter(p => p.error).map(p => `${p.name}: ${p.error}`) : [])];
  $('#view').innerHTML = `<div class="controls">
      ${seg('view', [['flow', '프로젝트별'], ['timeline', '전체 시계열']])}
      ${tl ? seg('orient', [['auto', '자동'], ['h', '가로'], ['v', '세로']]) : ''}
      <div class="legend pj-leg">${['done', 'active', 'scheduling', 'failed'].map(s => `<span><i style="background:${PJ_C[s]}"></i>${PJ_ST[s]}</span>`).join('')}
        ${tl ? '<span>날짜 간격은 일정 비율이 아님 · 막대 = 진행 중 (시작일 → 오늘)</span>' : ''}</div>
    </div>
    ${!d.enabled ? pjNoSource(d)
      : !d.projects.length ? '<div class="empty">progress.json 이 있는 프로젝트 폴더가 없습니다.</div>'
      : tl ? `<div class="pj-tlwrap${vert ? ' side' : ''}${pjFocus ? ' focused' : ''}"><div class="box pj-tl hscroll" id="pj-tl"></div><div class="pj-focus" id="pj-focus"></div></div>`
      : `<div class="pj-list">${pjByStart(d.projects).map(pjRow).join('')}</div>`}
    ${broken.map(e => `<div class="pj-err">${esc(e)}</div>`).join('')}`;
  if (!d.enabled || !d.projects.length) return;
  if (tl) {
    pjTimeline($('#pj-tl'), d, vert);
    if (pjFocus && d.projects.some(p => pjKeyOf(p) === pjFocus)) pjDetail($('#pj-focus'), pjFocus); else pjFocus = null;
  } else if (pjOpen) {
    const box = [...document.querySelectorAll('[data-pj-detail]')].find(x => x.dataset.pjDetail === pjOpen);
    if (box) pjDetail(box, pjOpen); else pjOpen = null;
  }
}

// No server that is on sends projects: say, per server, why not, and offer the server panel (to add or turn one on).
const PJ_SRC = { off: '--projects-dir 없이 떠 있음', old: '프로젝트 기능이 없는 서버 버전 (새 코드로 다시 띄워야 함)', error: '연결할 수 없음' };
function pjNoSource(d) {
  const rows = (d.sources || []).map(x => `<li><b>${esc(srvName(x.server))}</b> <span class="st">${esc(api.server(x.server)?.url || '')}</span> — ${PJ_SRC[x.state] || x.state}</li>`).join('');
  return `<div class="empty">프로젝트 진행을 보내는 메트릭 서버가 없습니다.
    ${rows ? `<ul class="pj-src">${rows}</ul>` : '<br><small>켜진 메트릭 서버가 없습니다.</small>'}
    <small><code>--projects-dir</code> 로 띄운 서버를 「메트릭 서버」에서 추가하거나 켜세요.</small><br>
    <button type="button" class="act big accent" data-pj-servers>메트릭 서버 열기</button></div>`;
}

// 프로젝트별 order: by start date, earliest first; undated and broken ones last, then by name.
const pjByStart = ps => [...ps].sort((a, b) => (a.error ? '\uffff' : a.start || '\ufffe').localeCompare(b.error ? '\uffff' : b.start || '\ufffe') || a.name.localeCompare(b.name));

// 프로젝트별: a project is a <details class="box"> whose summary is its line of stages; opening it shows the detail.
function pjRow(p) {
  if (p.error) return `<div class="box pj-row"><div class="pj-head"><b>${esc(p.name)}</b>${srvBadge(p)}</div><div class="pj-err">${esc(p.error)}</div></div>`;
  const k = pjKeyOf(p), pct = Math.round((p.ratio || 0) * 100);
  const line = p.stages.map((st, i) => {
    const link = pjFin(st) && p.stages[i + 1] && pjFin(p.stages[i + 1]);  // green only between two finished stages
    const tip = `${st.no}. ${st.name} — ${PJ_ST[st.status]}${st.total ? ` · ${st.counts.done}/${st.total}` : ''}${pjFin(st) && st.end ? ` · 완료 ${st.end}` : ''}`;
    return `<span class="pj-st ${pjCls(st.status)}${link ? ' link' : ''}${p.current?.no === st.no ? ' cur' : ''}${pjStageOf(p) === st.no ? ' sel' : ''}" data-st="${st.no}" title="${esc(tip)}">${pjNode(st)}<span>${esc(st.name)}</span></span>`;
  }).join('');
  return `<details class="box pj-row${p.status === 'done' ? ' fin' : ''}" data-pj="${esc(k)}"${pjOpen === k ? ' open' : ''}><summary>
      <span class="pj-head"><b>${esc(p.name)}</b>${srvBadge(p)}${pjChip(p.status)}
        <span class="st">${p.counts.done}/${p.total} · ${pct}% · 현재 ${p.current ? esc(`${p.current.no}. ${p.current.name}`) : '-'}</span></span>
      <span class="pj-flow hscroll">${line}</span></summary>
    <div class="pj-detail" data-pj-detail="${esc(k)}"></div></details>`;
}

// The stage picked in a project's detail: the one chosen last, else the current one, else the first.
const pjStageOf = p => pjStage[pjKeyOf(p)] ?? p.current?.no ?? p.stages[0]?.no;
// Mark the picked stage on the project's line and in its detail.
function pjPick(key, no) {
  pjStage[key] = no;
  const row = [...document.querySelectorAll('details.pj-row')].find(x => x.dataset.pj === key);
  row?.querySelectorAll('[data-st], [data-st-sec]').forEach(x => x.classList.toggle('sel', +(x.dataset.st || x.dataset.stSec) === no));
  if (row) pjCenter(row);
}
// An open project's line wider than its card (a phone) runs sideways: bring the picked stage to the middle.
function pjCenter(row) {
  const flow = row.querySelector('.pj-flow'), node = flow?.querySelector('.pj-st.sel');
  if (!node || flow.scrollWidth <= flow.clientWidth) return;
  const f = flow.getBoundingClientRect(), n = node.getBoundingClientRect();
  flow.scrollTo({ left: flow.scrollLeft + n.left - f.left - (f.width - n.width) / 2, behavior: 'smooth' });
}

// The detail of one project into box: figures, then the stages with their steps, split with the open note.
async function pjDetail(box, key) {
  let p = pjFull[key];
  if (!p) {
    box.innerHTML = '<div class="st pj-wait">불러오는 중…</div>';
    try { p = pjFull[key] = await api.project(...pjSplitKey(key)); } catch { p = null; }
    if (!box.isConnected) return;
  }
  if (!p || p.error) { box.innerHTML = `<div class="empty">${esc(p?.error || '프로젝트를 불러오지 못했습니다.')}</div>`; return; }
  const pct = Math.round((p.ratio || 0) * 100), split = pjNote?.key === key;
  box.innerHTML = `<div class="kpis pj-kpis">
      <div class="kpi pj-dup"><span>완료 스텝</span><b>${p.counts.done}/${p.total}</b><small> · ${pct}%</small></div>
      <div class="kpi pj-dup"><span>현재 단계</span><b>${p.current ? esc(`${p.current.no}. ${p.current.name}`) : '-'}</b></div>
      <div class="kpi"><span>기간</span><b class="pj-sm">${pjPeriod(p.start, p.end)}</b></div>
      ${p.template ? `<div class="kpi"><span>템플릿</span><b class="pj-sm">${esc(p.template)}</b></div>` : ''}
    </div>
    <div class="prog pj-prog"><div style="width: ${pct}%; background: var(--done)"></div></div>
    <div class="pj-split${split ? ' on' : ''}">
      <div class="pj-stages">${p.stages.map(st => `<section class="pj-stage${pjStageOf(p) === st.no ? ' sel' : ''}" data-st-sec="${st.no}">
        <h4><span class="pj-st ${pjCls(st.status)}${p.current?.no === st.no ? ' cur' : ''}">${pjNode(st)}</span>${esc(st.name)} ${pjChip(st.status)}
          <span class="st">${st.total ? `${st.counts.done}/${st.total}` : ''}${st.start ? ` · ${pjPeriod(st.start, st.end)}` : ''}</span></h4>
        ${st.steps.length ? `<ul class="pj-steps">${st.steps.map(sp => `<li><button type="button" class="pj-step${split && pjNote.path === sp.path ? ' on' : ''}" data-pj-step="${esc(sp.path)}">
            <i class="pj-sdot ${sp.status}"></i><span class="pj-stitle">${esc(sp.title)}</span><span class="st pj-long">${sp.date ? pjPeriod(sp.date, sp.endDate) : PJ_ST.scheduling}</span><span class="st pj-short">${sp.date ? pjPeriod(sp.date.slice(5), sp.endDate?.slice(5)).replace(' ~ ', '~') : '미정'}</span></button>
            <a class="act pj-obs" href="${pjObsidian(pjAbs(p, sp.path))}" aria-label="${esc(sp.title)} — Obsidian 에서 열기" data-tip="Obsidian 에서 열기">Obsidian</a></li>`).join('')}</ul>`
          : '<div class="st pj-none"><i class="pj-sdot"></i>이 단계 폴더에 스텝 문서가 없습니다</div>'}
      </section>`).join('')}</div>
      <div class="pj-note" data-pj-note></div>
    </div>`;
  if (split) pjShowNote(box, p);
  if (pjScrollTo && box.dataset.pjDetail) pjPick(key, pjScrollTo);
  if (pjScrollTo) { box.querySelector(`[data-st-sec="${pjScrollTo}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); pjScrollTo = null; }
}

// The note half of the split: the step's facts when the note is a step, then the note itself.
async function pjShowNote(box, p) {
  const pane = box.querySelector('[data-pj-note]'), { key, path } = pjNote, ck = key + '\n' + path;
  box.querySelectorAll('.pj-step').forEach(b => b.classList.toggle('on', b.dataset.pjStep === path));
  let n = pjNotes[ck];
  if (!n) {
    pane.innerHTML = '<div class="st pj-wait">불러오는 중…</div>';
    try { n = pjNotes[ck] = await api.note(p.server, p.name, path); } catch (e) { n = { error: String(e.message || e) }; }
    if (!pane.isConnected || pjNote?.path !== path) return;
  }
  const bar = `<div class="pj-nbar"><span class="st">${esc(path)}</span><button type="button" class="act" data-pj-nclose aria-label="노트 닫기">닫기 ✕</button></div>`;
  if (!n || n.error) { pane.innerHTML = bar + `<div class="empty">${esc(n?.error || '노트를 찾을 수 없습니다.')}</div>`; return; }
  const st = p.stages.find(s => s.steps.some(x => x.path === path)), sp = st?.steps.find(x => x.path === path);
  let md = n.content, fm = [];
  const m = md.match(/^---\n([\s\S]*?)\n---\n?/);
  if (m) { md = md.slice(m[0].length); fm = m[1].split('\n').map(l => l.match(/^([\w-]+):\s*(.*)$/)).filter(Boolean); }
  const title = fm.find(x => x[1] === 'title')?.[2] || path.split('/').pop().replace(/\.md$/, '');
  const links = Object.fromEntries((n.links || []).map(l => [l.target, l.path]));
  pane.innerHTML = bar + `<h3 class="pj-ntitle"><a href="${pjObsidian(n.abs)}" title="Obsidian 에서 열기">${esc(title)}</a> ${sp ? pjChip(sp.status) : ''}</h3>
    ${sp ? `<div class="kpis pj-kpis"><div class="kpi"><span>${sp.status === 'active' ? '시작 ~ 마지막 작업일' : sp.status === 'pending' ? '계획' : '날짜'}</span><b class="pj-sm">${pjPeriod(sp.date, sp.endDate)}</b></div>
      <div class="kpi"><span>단계</span><b class="pj-sm">${st.no}. ${esc(st.name)}</b><small> · ${PJ_ST[st.status]}</small></div></div>` : ''}
    <div class="pj-acts"><a class="act big accent" href="${pjObsidian(n.abs)}">Obsidian 에서 열기</a>
      <span class="st">수정 ${new Date(n.mtime * 1000).toLocaleString('ko-KR', { hour12: false })}</span></div>
    ${fm.length ? `<table class="pj-fm">${fm.filter(x => x[1] !== 'title').map(([, k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}
    <article class="pj-md">${pjMarkdown(md, links, rel => pjAbs(p, rel))}</article>`;
}

// A small Markdown renderer for notes: headings, paragraphs, lists, quotes, code, tables, rules; inline code, bold,
// italic, links and [[wikilinks]] (a link the server resolved inside the project folder opens that note in Obsidian,
// any other one searches Obsidian for it). Everything is escaped first, so a note cannot inject markup.
function pjMarkdown(md, links, absOf) {
  const inline = t => {
    const code = [];
    t = esc(t).replace(/`([^`]+)`/g, (_, c) => `\u0000${code.push(c) - 1}\u0000`);
    t = t.replace(/!?\[\[([^\]|#\n]+)(#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]/g, (_, target, h, alias) => {
      const to = target.trim(), label = alias || to.split('/').pop() + (h || ''), path = links[to.replace(/&amp;/g, '&')];
      return path ? `<a class="pj-wl" href="${pjObsidian(absOf(path))}" title="Obsidian 에서 열기">${label}</a>`
        : `<a class="pj-wl out" href="obsidian://search?query=${encodeURIComponent(to)}" title="프로젝트 폴더 밖 노트 — Obsidian 에서 검색">${label}</a>`;
    });
    t = t.replace(/\[([^\]]+)\]\(((?:https?|obsidian):\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
    t = t.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
    return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${code[i]}</code>`);
  };
  const out = [], L = md.split('\n');
  for (let i = 0; i < L.length;) {
    const l = L[i];
    if (/^```/.test(l)) {
      const body = []; for (i++; i < L.length && !/^```/.test(L[i]); i++) body.push(L[i]);
      out.push(`<pre><code>${esc(body.join('\n'))}</code></pre>`); i++; continue;
    }
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) { out.push(`<h${Math.min(6, m[1].length + 3)}>${inline(m[2])}</h${Math.min(6, m[1].length + 3)}>`); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^>/.test(l)) { const q = []; for (; i < L.length && /^>/.test(L[i]); i++) q.push(L[i].replace(/^>\s?/, '')); out.push(`<blockquote>${q.map(inline).join('<br>')}</blockquote>`); continue; }
    if (/^\s*\|/.test(l)) {
      const rows = []; for (; i < L.length && /^\s*\|/.test(L[i]); i++) if (!/^\s*\|[\s:|-]+\|\s*$/.test(L[i])) rows.push(L[i].trim().replace(/^\||\|$/g, '').split(/\|(?![^[]*\]\])/));  // a [[target|alias]] keeps its |
      out.push(`<div class="tscroll"><table>${rows.map((r, j) => `<tr>${r.map(c => j ? `<td>${inline(c.trim())}</td>` : `<th>${inline(c.trim())}</th>`).join('')}</tr>`).join('')}</table></div>`); continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      const ol = /^\s*\d/.test(l), items = [];
      for (; i < L.length && /^\s*([-*+]|\d+[.)])\s+/.test(L[i]); i++) {
        const depth = Math.floor(L[i].match(/^\s*/)[0].length / 2);
        items.push(`<li style="margin-left: ${depth * 16}px">${inline(L[i].replace(/^\s*([-*+]|\d+[.)])\s+/, '').replace(/^\[([ xX])\]\s*/, (_, c) => c === ' ' ? '☐ ' : '☑ '))}</li>`);
      }
      out.push(ol ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`); continue;
    }
    if (!l.trim()) { i++; continue; }
    const para = []; for (; i < L.length && L[i].trim() && !/^(#{1,6}\s|>|```|\s*\||\s*([-*+]|\d+[.)])\s+)/.test(L[i]); i++) para.push(L[i]);
    if (!para.length) para.push(L[i++]);  // never stall on a line no rule above took
    out.push(`<p>${para.map(inline).join('<br>')}</p>`);
  }
  return out.join('');
}

// 전체 시계열 into box. The time axis is ordinal: every date something happens (a fork, a stage finishing, a stage
// starting, today) gets a slot and slots sit at an even step, so nodes are evenly spaced however far apart their dates
// are. A project forks off the trunk the day its first step starts and runs in its own lane: a finished stage sits at
// the slot it finished, stages finishing the same day run side by side on parallel tracks, a stage in progress runs as
// a bar from its start to today, and a project whose stages are all finished merges back. Time runs left -> right
// (가로) or top -> bottom (세로); everything is laid out as (t, c) = (time, across) and P() maps it to x/y.
function pjTimeline(box, d, vert) {
  const ps = d.projects.filter(p => !p.error)
    .sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999") || a.name.localeCompare(b.name));
  const now = new Date(), todayS = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const isDone = p => p.status === "done" || p.status === "failed";

  // slots: every distinct event date, evenly spaced
  const dates = new Set([todayS]);
  ps.forEach(p => {
    if (p.start) dates.add(p.start);
    p.stages.forEach(st => { if (pjFin(st) && st.end) dates.add(st.end); if (st.status === "active" && st.start) dates.add(st.start); });
  });
  const slots = [...dates].sort(), slotOf = d => slots.indexOf(d), last = slots.length - 1, todaySlot = slotOf(todayS);
  // each node carries its stage name on the side away from the trunk, so steps and tracks leave room for it
  const STEP = vert ? 54 : 84, R = 11, TRACK = vert ? 70 : 46, INNER = 36, LANEGAP = 38, NAME = vert ? 0 : R + 16;
  const T0 = vert ? STEP + 90 : STEP + 30, TAIL = vert ? 30 : 60, CPAD = vert ? 60 : 20;
  const T = s => T0 + s * STEP, tEnd = T(todaySlot) + STEP * 0.45;
  const P = (t, c) => vert ? [c, t] : [t, c];
  const pt = (t, c) => P(t, c).join(",");

  // per project: track allocation. Track 0 is the branch line itself; it carries the finished stages from the fork on.
  const lanes = ps.map(p => {
    const fork = p.start ? slotOf(p.start) : todaySlot;
    const items = [], busy = [];  // busy[track] = [[from, to], ...] in slot units
    const take = (from, to, min = 0) => {
      for (let j = min; ; j++) {
        busy[j] = busy[j] || [];
        if (busy[j].every(([a, b]) => to <= a || from >= b)) { busy[j].push([from, to]); return j; }
      }
    };
    const byDay = {};
    p.stages.filter(st => pjFin(st) && st.end).forEach(st => (byDay[st.end] = byDay[st.end] || []).push(st));
    const finSlots = Object.keys(byDay).map(slotOf).sort((a, b) => a - b);
    busy[0] = finSlots.length ? [[fork - 0.5, finSlots[finSlots.length - 1] + 0.5]] : [];  // nothing finished: free for a bar
    finSlots.forEach(s => {
      const sts = byDay[slots[s]].sort((a, b) => a.no - b.no);
      items.push({kind: "fin", s, st: sts[0], track: 0});
      sts.slice(1).forEach(st => items.push({kind: "fin", s, st, track: take(s - 0.5, s + 0.5, 1)}));
    });
    p.stages.filter(st => st.status === "active").sort((a, b) => (a.start || "").localeCompare(b.start || "") || a.no - b.no)
      .forEach(st => { const s = st.start ? slotOf(st.start) : todaySlot; items.push({kind: "active", s, st, track: take(s - 0.5, last + 1)}); });
    return {p, fork, items, tracks: Math.max(1, busy.length)};
  });
  // each branch's extent in time: fork, how far its line runs (own items, and every point a parallel track leaves
  // or rejoins it), merge, and its label
  const measure = document.createElement("canvas").getContext("2d"), FONT = getComputedStyle(document.body).fontFamily;
  lanes.forEach(L => {
    const {p, fork, items} = L;
    // fork between slots (never on an earlier date's line), leaving the branch line a short run before its first slot
    L.forkT = T(fork) - STEP * 0.7; L.laneStart = T(fork) - STEP * 0.4;
    L.mainEnd = L.laneStart + STEP * 0.3;
    items.forEach(it => {
      if (it.track === 0) L.mainEnd = Math.max(L.mainEnd, it.kind === "active" ? tEnd : T(it.s));
      else L.mainEnd = Math.max(L.mainEnd, T(it.s) + (it.kind === "fin" ? STEP / 2 : -STEP / 2));
    });
    L.mergeT = isDone(p) ? L.mainEnd + STEP / 2 : null;
    L.todo = p.stages.filter(st => !pjFin(st) && st.status !== "active");
    L.stat = `${p.counts.done}/${p.total} · ${Math.round((p.ratio || 0) * 100)}%` + (vert || !L.todo.length ? "" : ` · 시작 전 ${L.todo.map(st => st.no).join("·")}`);
    measure.font = `600 12px ${FONT}`; const wName = measure.measureText(p.name).width;
    measure.font = `11px ${FONT}`; const wStat = measure.measureText(L.stat).width;
    const end = Math.max(L.mergeT ?? 0, items.some(it => it.kind === "active") ? tEnd + 10 : 0, L.mainEnd + 14);
    // 가로: the label runs along the trunk side of the line; 세로: it stands above the fork, centered on the lane
    L.t0 = vert ? L.forkT - 52 : L.forkT;
    L.t1 = vert ? end : Math.max(end, L.laneStart + 6 + wName + 8 + wStat + 10);
    L.half = vert ? Math.max(wName, wStat, 90) / 2 + 6 : 0;
  });
  // placement: each branch (in fork order) takes the spot nearest the trunk, on either side, where neither its body
  // (label band to outermost track) nor its fork path from the trunk overlaps a branch already placed during the
  // time they share. A branch that has ended frees its space for later forks.
  const boxes = [];  // {t0, t1, c0, c1} relative to the trunk (c = 0)
  const hit = b => boxes.some(o => b.t0 < o.t1 && o.t0 < b.t1 && b.c0 < o.c1 && o.c0 < b.c1);
  lanes.forEach(L => {
    const outer = (L.tracks - 1) * TRACK, band = INNER - 6;  // band: the label strip on the trunk side (가로)
    const reach = vert ? L.half : band;  // how far this branch reaches toward the trunk from its line (label)
    const cands = [];
    [1, -1].forEach(side => {
      cands.push(side * Math.max(INNER, reach + 14));  // 세로 labels stand centered on the lane: keep them off the trunk
      boxes.forEach(o => { if (side > 0 ? o.c1 > 0 : o.c0 < 0) cands.push(side > 0 ? o.c1 + reach + 12 : o.c0 - reach - 12); });
    });
    cands.sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
    // when every spot's fork path would cross a branch alive at that moment, accept the crossing rather than drift
    // further out
    for (const strict of [true, false]) { if (L.c0 != null) break; for (const c of cands) {
      const side = c > 0 ? 1 : -1;
      const inner = vert ? c - side * L.half : c - side * band, far = vert ? c + side * Math.max(outer + 36, L.half) : c + side * (outer + NAME);
      const body = {t0: L.t0, t1: L.t1, c0: Math.min(inner, far) - 8, c1: Math.max(inner, far) + 8};
      const path = {t0: L.forkT - 2, t1: L.laneStart + 2, c0: Math.min(0, c) + (c > 0 ? 3 : 0), c1: Math.max(0, c) - (c < 0 ? 3 : 0)};
      if (hit(body) || (strict && hit(path))) continue;
      L.side = side; L.c0 = c; boxes.push(body, path); break;
    } }
    if (L.c0 == null) {  // cannot happen with the outermost candidates above; never leave a branch unplaced
      L.side = 1; L.c0 = Math.max(0, ...boxes.map(o => o.c1)) + reach + 12;
    }
  });
  const reachOut = L => L.c0 + L.side * ((L.tracks - 1) * TRACK + NAME);  // outermost track, with its stage names
  const cMin = Math.min(0, ...lanes.map(reachOut)) - CPAD - (vert ? 0 : 20);
  const cMax = Math.max(0, ...lanes.map(reachOut)) + CPAD;
  const trunk = -cMin + (vert ? 30 : 0), CLEN = trunk + cMax;
  lanes.forEach(L => { L.c0 += trunk; });  // lane offsets were relative to the trunk
  const [W, H] = P(T(last) + TAIL, CLEN);
  const o = [`<svg width="${W}" height="${H}">`];
  const line = (ta, ca, tb, cb, attrs) => { const [x1, y1] = P(ta, ca), [x2, y2] = P(tb, cb); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${attrs}/>`; };
  const text = (t, c, s, attrs = "") => { const [x, y] = P(t, c); return `<text x="${x}" y="${y}" ${attrs}>${s}</text>`; };
  const curve = (ta, ca, tb, cb) => { const m = (ta + tb) / 2; return `M${pt(ta, ca)} C${pt(m, ca)} ${pt(m, cb)} ${pt(tb, cb)}`; };

  slots.forEach((d, s) => {
    const lbl = (s === todaySlot ? "오늘 " : "") + `${+d.slice(5, 7)}/${+d.slice(8)}`;
    o.push(line(T(s), vert ? 0 : 24, T(s), CLEN, `stroke="color-mix(in srgb, var(--muted) 16%, transparent)"`),
           vert ? text(T(s) + 4, 6, lbl, `class="pj-m" dominant-baseline="middle"${s === todaySlot ? ' style="fill:var(--run)"' : ""}`)
                : text(T(s), 16, lbl, `class="pj-m" text-anchor="middle"${s === todaySlot ? ' style="fill:var(--run)"' : ""}`));
  });
  const tTrunkEnd = T(todaySlot) + STEP * 0.6;
  o.push(line(T0 - STEP * 0.85, trunk, tTrunkEnd, trunk, `stroke="var(--muted)" stroke-width="5" stroke-linecap="round" opacity=".55"`),
         `<path d="M${pt(tTrunkEnd + 9, trunk)} L${pt(tTrunkEnd, trunk - 7)} L${pt(tTrunkEnd, trunk + 7)}z" fill="var(--muted)" opacity=".55"/>`);

  // the stage's name beside its node: 가로 on the outer side (below a lower lane, above an upper one), 세로 under it
  const stageName = (t, c, side, st) => {
    const name = st.name.length > 8 ? st.name.slice(0, 7) + "…" : st.name;
    const [x, y] = vert ? P(t + R + 13, c) : P(t, c + side * (R + 13) + (side > 0 ? 4 : 0));
    return `<text class="pj-sname ${pjCls(st.status)}" x="${x}" y="${y}" text-anchor="middle">${esc(name)}</text>`;
  };
  const node = (p, t, c, st) => {
    const [x, y] = P(t, c), active = st.status === "active";
    const fill = active ? "var(--panel)" : st.status === "failed" ? "var(--bad)" : "var(--done)";
    const stroke = active ? "var(--run)" : fill, color = active ? "var(--run)" : "var(--on-accent)";
    const tip = `${p.name}\n${st.no}. ${st.name} — ${active ? `진행 중 (${st.start} 시작)` : `${st.status} ${st.end}`} · ${st.counts.done}/${st.total}`;
    const cur = p.current && p.current.no === st.no;
    const halo = cur ? `<circle cx="${x}" cy="${y}" r="${R + 3}" fill="none" stroke="var(--run)" stroke-width="2" class="pj-halo"/>` : "";
    // a surface-colored ring keeps touching nodes and the lines under them apart
    const base = `<circle cx="${x}" cy="${y}" r="${R + 2.5}" fill="var(--panel)"/>`;
    let body;
    if (active) {
      // the ring is a gauge of the stage's finished steps, clockwise from the top
      const C = 2 * Math.PI * (R - 1.5), f = st.total ? st.counts.done / st.total : 0;
      body = `<circle cx="${x}" cy="${y}" r="${R - 1.5}" fill="color-mix(in srgb, var(--run) 12%, var(--panel))" stroke="color-mix(in srgb, var(--run) 38%, var(--panel))" stroke-width="3.5"/>` +
        `<circle cx="${x}" cy="${y}" r="${R - 1.5}" fill="none" stroke="var(--run)" stroke-width="3.5" stroke-linecap="round"
                 stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 ${x} ${y})"/>`;
    } else body = `<circle cx="${x}" cy="${y}" r="${R}" fill="${fill}" stroke="var(--chart-rim)" stroke-width="1.5"/>`;
    return `<g class="pj-nd" data-st="${st.no}">${halo}${base}${body}<circle cx="${x}" cy="${y}" r="${R + 3}" fill="transparent"><title>${esc(tip)}</title></circle>` +
      `<text x="${x}" y="${y + 4}" text-anchor="middle" style="font-size:11px;font-weight:700;fill:${color};pointer-events:none">${st.no}</text></g>`;
  };
  lanes.forEach(L => {
    const {p, items, side, c0, forkT, laneStart, mainEnd, mergeT, todo, stat} = L, cOf = j => c0 + side * j * TRACK, done = isDone(p);
    const k = pjKeyOf(p), on = pjFocus === k;
    o.push(`<g class="pj-br${on ? ' on' : pjFocus ? ' dim' : ''}" data-pj="${esc(k)}" role="button" tabindex="0" aria-label="${esc(p.name)} 상세" aria-expanded="${on}">`,
           `<path d="${curve(forkT, trunk, laneStart, c0)} L${pt(mainEnd, c0)}${done ? " " + curve(mainEnd, c0, mergeT, trunk).replace("M", "L") : ""}" fill="none" stroke="var(--idle)" stroke-width="2.5"/>`,
           `<circle cx="${P(forkT, trunk)[0]}" cy="${P(forkT, trunk)[1]}" r="5" fill="var(--panel)" stroke="var(--muted)" stroke-width="2"/>`);
    if (done) o.push(`<circle cx="${P(mergeT, trunk)[0]}" cy="${P(mergeT, trunk)[1]}" r="5" fill="var(--done)"/>`);
    const fins0 = items.filter(it => it.kind === "fin" && it.track === 0);
    if (fins0.length > 1) o.push(line(T(fins0[0].s), c0, T(fins0[fins0.length - 1].s), c0, `stroke="var(--done)" stroke-width="2.5"`));
    items.forEach(it => {
      const c = cOf(it.track), t = T(it.s);
      // where a parallel track splits off: half a slot back on the branch line, or, in the fork's own slot, where the
      // line has just begun
      const split = curve(Math.max(t - STEP / 2, laneStart), c0, t, c);
      if (it.kind === "fin" && it.track > 0)  // a parallel finish: leaves the branch, then rejoins it
        o.push(`<path d="${split} ${curve(t, c, t + STEP / 2, c0).replace("M", "L")}" fill="none" stroke="var(--done)" stroke-width="2"/>`);
      if (it.kind === "active") {
        if (it.track > 0) o.push(`<path d="${split}" fill="none" stroke="var(--run)" stroke-width="2"/>`);
        o.push(line(t, c, tEnd, c, `stroke="var(--run)" stroke-width="6" stroke-linecap="round" opacity=".35"`),
               line(t, c, tEnd, c, `stroke="var(--run)" stroke-width="2"`),
               `<path d="M${pt(tEnd + 8, c)} L${pt(tEnd, c - 5)} L${pt(tEnd, c + 5)}z" fill="var(--run)"/>`);
      }
    });
    items.forEach(it => o.push(node(p, T(it.s), cOf(it.track), it.st), stageName(T(it.s), cOf(it.track), side, it.st)));
    if (vert) {
      // above the fork, where the lane has not begun; 시작 전 goes here too (lanes are too close at the bottom)
      const [x, y] = P(forkT - (todo.length ? 44 : 30), c0);
      o.push(`<text class="pj-lblv" x="${x}" y="${y}" text-anchor="middle" style="font-weight:600">${esc(p.name)}<tspan class="pj-m" x="${x}" dy="15" style="font-weight:400">${stat}</tspan>` +
             (todo.length ? `<tspan class="pj-m" x="${x}" dy="14" style="font-weight:400">시작 전 ${todo.map(st => st.no).join("·")}</tspan>` : "") + `</text>`);
    } else {
      // on the trunk side of the branch line, just past the fork
      o.push(text(laneStart + 6, c0 + (side > 0 ? -16 : 26), `${esc(p.name)}<tspan class="pj-m" dx="8" style="font-weight:400">${stat}</tspan>`, `style="font-weight:600"`));
    }
    o.push(`</g>`);
  });
  o.push(`</svg>`);
  box.innerHTML = o.join("");
  // a label running off either edge (outer lanes in 세로) is pulled back inside
  box.querySelectorAll(".pj-lblv").forEach(t => {
    const b = t.getBBox(), dx = Math.max(6 - b.x, 0) || Math.min(W - 6 - (b.x + b.width), 0);
    if (dx) t.querySelectorAll("tspan").forEach(s => s.setAttribute("x", +s.getAttribute("x") + dx)), t.setAttribute("x", +t.getAttribute("x") + dx);
  });
  // a graph larger than its box (a phone) opens on today, where the work in progress is, with the trunk in the middle
  const [tx, ty] = P(T(todaySlot), trunk);
  box.scrollLeft = vert ? tx - box.clientWidth / 2 : tx - box.clientWidth * 0.7;
  if (vert) box.scrollTop = ty - box.clientHeight * 0.7;
}

// Opening a project (프로젝트별): one at a time, like an accordion. Fires for the open attribute a redraw sets too.
document.addEventListener('toggle', e => {
  const row = e.target;
  if (!row.matches?.('details.pj-row')) return;
  const k = row.dataset.pj, box = row.querySelector('[data-pj-detail]');
  if (row.open) {
    document.querySelectorAll('details.pj-row[open]').forEach(x => { if (x !== row) x.open = false; });
    if (pjOpen !== k) { pjOpen = k; if (pjNote?.key !== k) pjNote = null; }
    if (!box.firstChild) pjDetail(box, k);
    pjCenter(row);
  } else if (pjOpen === k) { pjOpen = null; pjNote = null; box.innerHTML = ''; }
}, true);

function pjSelect(k, stage) {
  // 전체 시계열: a branch (or one of its stages) focuses that project; the same branch again lets it go.
  pjFocus = pjFocus === k && !stage ? null : k;
  if (pjNote && pjNote.key !== pjFocus) pjNote = null;
  pjScrollTo = stage || null;
  renderProjects().then(() => {
    const g = pjFocus && [...document.querySelectorAll('.pj-br')].find(x => x.dataset.pj === pjFocus), tl = $('#pj-tl');
    if (!g || !tl) return;
    // bring the branch into view in the graph, and the detail into the window
    const b = g.getBBox();
    if (tl.scrollWidth > tl.clientWidth) tl.scrollTo({ left: Math.max(0, b.x - 40), behavior: 'smooth' });
    if (tl.scrollHeight > tl.clientHeight) tl.scrollTo({ top: Math.max(0, b.y - 40), behavior: 'smooth' });
    if (!pjVertical()) $('#pj-focus').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

// On a phone the note takes the stages' place (and gives it back): bring the top of that place into view. Not when
// the note stands beside the stages (two columns).
const pjPhoneTop = box => {
  const split = box.querySelector('.pj-split');
  if (split && matchMedia('(max-width: 700px)').matches && getComputedStyle(split).gridTemplateColumns.split(' ').length < 2)
    split.scrollIntoView({ block: 'start', behavior: 'smooth' });
};

document.addEventListener('click', e => {
  if (route().v !== 'projects') return;
  const t = e.target, seg = t.closest('[data-pj-seg] button');
  if (t.closest('[data-pj-servers]')) return serverPanel();
  if (seg) {
    const key = seg.closest('[data-pj-seg]').dataset.pjSeg;
    pj[key] = seg.dataset.k; pjSave(); if (key === 'view') pjNote = null;
    return renderProjects();
  }
  // a stage on a project's line: open the project there (an open one stays open)
  const node = t.closest('details.pj-row > summary .pj-st');
  if (node) {
    const row = node.closest('details.pj-row');
    pjScrollTo = +node.dataset.st;
    pjPick(row.dataset.pj, pjScrollTo);
    if (row.open) { e.preventDefault(); row.querySelector(`[data-st-sec="${pjScrollTo}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); pjScrollTo = null; }
    return;
  }
  const br = t.closest('.pj-br');
  if (br) return pjSelect(br.dataset.pj, +t.closest('.pj-nd')?.dataset.st || 0);
  const box = t.closest('[data-pj-detail], #pj-focus'), key = box && (box.dataset.pjDetail || pjFocus);
  if (!box || !key || !pjFull[key]) return;
  const step = t.closest('[data-pj-step]');
  if (step) {
    if (pjNote?.key === key && pjNote.path === step.dataset.pjStep) pjNote = null;  // the open step again closes the split
    else pjNote = { key, path: step.dataset.pjStep };
    box.querySelector('.pj-split').classList.toggle('on', !!pjNote);
    if (pjNote) pjShowNote(box, pjFull[key]); else box.querySelectorAll('.pj-step.on').forEach(b => b.classList.remove('on'));
    pjPhoneTop(box);
  } else if (t.closest('[data-pj-nclose]')) {
    pjNote = null; box.querySelector('.pj-split').classList.remove('on'); box.querySelectorAll('.pj-step.on').forEach(b => b.classList.remove('on'));
    pjPhoneTop(box);
  }
});
// the graph's branches are role="button": Enter or Space picks one, as a click does
document.addEventListener('keydown', e => {
  const br = (e.key === 'Enter' || e.key === ' ') && e.target.closest?.('.pj-br');
  if (br) { e.preventDefault(); pjSelect(br.dataset.pj, 0); }
});

// A vertical wheel over something that only scrolls sideways (.hscroll: the 가로 timeline, a project's line of
// stages) scrolls it sideways. At either end the wheel falls through to the page, so it never traps the page scroll;
// a sideways trackpad swipe, Shift+wheel and Ctrl+wheel (zoom) are left to the browser.
addEventListener('wheel', e => {
  if (e.shiftKey || e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
  const el = e.target.closest?.('.hscroll');
  if (!el || el.scrollWidth <= el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) return;
  const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1), max = el.scrollWidth - el.clientWidth;
  if ((dy < 0 && el.scrollLeft <= 0) || (dy > 0 && el.scrollLeft >= max - 1)) return;
  e.preventDefault();
  el.scrollLeft = Math.max(0, Math.min(max, el.scrollLeft + dy));
}, { passive: false });

// ---------- 설계문서 ----------
// Design documents from the metric servers that index a design folder (server: prefs design_dirs / --design-dir), and
// which `## ` sections the sessions read (the servers take that from the session logs). Left: the documents by feature
// folder with how many sessions read each. Middle: the document, rendered with marked and mermaid (pinned on a CDN,
// loaded the first time the tab opens), a 「세션 N · M회」 badge on every section. Right: the sessions that read the
// picked section (on narrow screens the same list opens under the heading). A session opens its detail.
// #dz=<server>|<document key>|<section> names what is open; the section is changed in place (no history entry).
const DZ_LIBS = {
  marked: ['https://cdn.jsdelivr.net/npm/marked@15.0.7/marked.min.js', 'sha384-H+hy9ULve6xfxRkWIh/YOtvDdpXgV2fmAGQkIDTxIgZwNoaoBal14Di2YTMR6MzR'],
  mermaid: ['https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js', 'sha384-rbtjAdnIQE/aQJGEgXrVUlMibdfTSa4PQju4HDhN3sR2PmaKFzhEafuePsl9H/9I'],
};
const dzLibs = {};
const dzLib = name => dzLibs[name] ||= new Promise((ok, fail) => {
  const s = document.createElement('script');
  [s.src, s.integrity] = DZ_LIBS[name];
  s.crossOrigin = 'anonymous';
  s.onload = () => ok(window[name]);
  s.onerror = () => { delete dzLibs[name]; fail(new Error(name + ' 을 불러오지 못했습니다')); };
  document.head.append(s);
});
// ---------- 워크플로 캔버스 (#canvas) ----------
// workflow-canvas (40_Tools/workflow-canvas) in an iframe, at the address each metrics server gives for this device
// (api.canvas → /api/canvas): its loopback on that Mac, the tailscale serve https address on the tailnet. With several
// servers a switch picks the Mac (adash.canvas: its server id). Built once (cvMounted): live updates must not rebuild
// the iframe and reload the canvas. The frame opens it with ?readonly&view=executions: the execution overview, view only, locked (workflow-canvas hides its edit,
// save, run and delete controls); 새 창 opens the plain address for editing on the canvas itself.
let cvMounted = false, cvSel = null;
try { cvSel = localStorage.getItem('adash.canvas'); } catch {}
function cvReadonly(url) {
  try { const u = new URL(url); u.searchParams.set('readonly', '1'); u.searchParams.set('view', 'executions'); return u.href; } catch { return url; }
}
async function renderCanvas(reload) {
  if (cvMounted && !reload) return;
  cvMounted = true;
  $('#view').innerHTML = `<div class="sec-h"><h2>워크플로 캔버스</h2><span>메트릭 서버가 알려 주는 주소로 <code>workflow-canvas</code> 의 전체 실행 현황을 보기 전용으로 띄웁니다 (워크플로를 누르면 진행 단계가 펼쳐지고, 편집은 새 창에서). 다른 기기에서는 그 맥의 <code>tailscale serve</code> 주소로 열립니다.</span></div>
    <div class="controls" id="cv-ctl"><span class="st">주소를 묻는 중…</span></div><div id="cv-body"></div>`;
  const list = await api.canvas();
  if (route().v !== 'canvas') return;
  const cur = list.find(c => c.server === cvSel && c.url) || list.find(c => c.url) || list[0];
  if (!cur) { $('#cv-ctl').innerHTML = ''; $('#cv-body').innerHTML = '<div class="empty">켜진 메트릭 서버가 없습니다.</div>'; return; }
  $('#cv-ctl').innerHTML = `${list.length > 1 ? `<span class="seg" id="cv-seg">${list.map(c => `<button data-k="${esc(c.server)}" class="${c === cur ? 'on' : ''}">${esc(c.name)}</button>`).join('')}</span>` : ''}
    ${cur.url ? `<code class="st">${esc(cur.url)}</code><a class="act big" href="${esc(cur.url)}" target="_blank" rel="noopener">새 창</a>` : ''}
    <button class="act big" id="cv-reload">새로 고침</button>`;
  $('#cv-body').innerHTML = !cur.url ? `<div class="empty">${esc(cur.name)}: ${esc(cur.error || '캔버스 주소가 없습니다')}</div>`
    : `${cur.up ? '' : `<div class="st" style="margin-bottom:8px">${esc(cur.name)} 의 캔버스 서버가 응답하지 않습니다 (<code>local.workflow-canvas</code>).</div>`}
       <iframe class="cv-f" src="${esc(cvReadonly(cur.url))}" title="워크플로 캔버스 — ${esc(cur.name)}"></iframe>`;
  $('#cv-reload').onclick = () => renderCanvas(true);
  document.querySelectorAll('#cv-seg button').forEach(b => b.onclick = () => {
    cvSel = b.dataset.k;
    try { localStorage.setItem('adash.canvas', cvSel); } catch {}
    renderCanvas(true);
  });
}
// ---------- 녹화 영상 (#media) ----------
// Recordings the record skills left on a server's Mac (~/Movies/ego-record, aside-record, mobile-record) and the explainer videos (~/Movies/explainer-video) that its data folder media.json
// publishes: a player, and the recording's timeline (ego-record's .timeline.txt) whose times seek the player. Their
// notes' file:// links open only on that Mac; this is how a device on the tailnet watches them. The view is built once
// (mdMounted): live updates must not rebuild the <video> and stop it.
// Each pane owns its scroll area. In a narrow layout the player and timeline share a bounded grid, so the picture
// can never cover a timeline row. Reading elsewhere pauses following until the reader asks for the current scene.
let mdMounted = false, mdData = null;
let mdCleanup = () => {};
let mdSel = null;  // adash.media: the recording last opened, server + '\n' + path
const MD_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4];
let md = { fold: matchMedia('(max-width: 700px)').matches, side: 'tl', q: '', kind: '', project: '', order: 'recent', follow: true, sw: {}, closed: [], rate: 1 };
try { mdSel = localStorage.getItem('adash.media'); Object.assign(md, JSON.parse(localStorage.getItem('adash.media.view') || '{}')); } catch {}
if (!Array.isArray(md.closed)) md.closed = [];
md.rate = MD_RATES.includes(md.rate) ? md.rate : 1;
// full screen with the timeline (mdPlay sets them for the recording shown): mdFull(on), and the fullscreenchange handler
let mdFull = () => {}, mdFsChange = () => {}, mdFsWas = false, mdPosture = () => {};
// iPhone app: Picture in Picture as the app is put away. The app's own paused player follows the video shown here
// (mdPip, {pip} messages) and AVKit starts PiP from it; it calls adashPip('start') to pause this one while PiP plays,
// and adashPip('stop', t, playing) when the app is back (or PiP closed) to go on from PiP's position.
let mdPipVideo = null;
window.adashPip = (what, t, playing) => {
  const v = mdPipVideo;
  if (!v?.isConnected) return;
  if (what === 'start') return v.pause();
  if (Number.isFinite(t)) v.currentTime = t;
  if (playing) v.play().catch(() => {});
};
function mdPip(video) {
  const post = window.webkit?.messageHandlers?.adash;
  if (window.adashApp !== 'ios' || !post) return () => {};
  mdPipVideo = video;
  let sent = 0;
  // removed from the page (another recording, the list rebuilt) the video pauses: src '' then lets the app's go
  const tell = () => {
    sent = Date.now();
    const r = video.getBoundingClientRect(), on = video.isConnected;
    try { post.postMessage({ pip: { src: on ? video.currentSrc : '', t: video.currentTime, playing: on && !video.paused && !video.ended, rate: video.playbackRate, rect: [r.x, r.y, r.width, r.height] } }); } catch {}
  };
  const events = ['loadedmetadata', 'play', 'pause', 'seeked', 'ratechange', 'ended'];
  const time = () => { if (Date.now() - sent > 1000) tell(); };
  for (const ev of events) video.addEventListener(ev, tell);
  video.addEventListener('timeupdate', time);
  return () => {
    for (const ev of events) video.removeEventListener(ev, tell);
    video.removeEventListener('timeupdate', time);
    if (mdPipVideo !== video) return;
    mdPipVideo = null;
    try { post.postMessage({ pip: { src: '', t: 0, playing: false, rate: 1, rect: [0, 0, 0, 0] } }); } catch {}
  };
}
// half folded (<html data-posture>, ds fold.js — on iPhone Duo the app passes the hinge, WebKit has no viewport segments)
addEventListener('ds-posture', () => { if (route().v === 'media') mdPosture(); });
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => mdFsChange());
addEventListener('keydown', e => {
  if (!document.querySelector('.md-full')) return;
  if (e.key === 'Escape') { mdFull(false); return; }
  if (e.target.closest?.('input:not(.md-seek), select, textarea, button, .md-lines, [contenteditable]')) return;
  if (mdKeys(e.key)) e.preventDefault();
});
let mdKeys = () => false;  // the full-screen player's keys (mdPlay): space, ←, →
let mdSide = () => {}, mdSeek = () => {};  // the shown recording's side list redrawn (a new search), and a seek in it (mdPlay)
// Search: every recording each server lists is searched here, so the merged view of several servers needs nothing
// more from them. A query is words; a recording matches when each word is somewhere in its name, start time, folder,
// timeline or captions (the explainer's narration), case and Hangul composition aside. Its hits are the timeline and
// caption lines holding any word, by time.
// What a recording is for, as its server says (its folder decides it when it is written: the record skills' runs are QA,
// the explainer's videos are for learning). A server from before kinds says nothing; it then shows under 전체 only.
const MD_KINDS = { qa: 'QA', learn: '학습' };
const mdNorm = s => String(s || '').normalize('NFC').toLowerCase();
const mdTerms = () => [...new Set(mdNorm(md.q).split(/\s+/).filter(Boolean))];
function mdFind(v, terms) {
  const head = mdNorm([v.name, v.project, v.ticket, v.started, v.root, MD_KINDS[v.kind]].join(' '));
  const lines = [...v.timeline.map(r => ({ ...r, side: 'tl', s: mdNorm(r.kind + ' ' + r.text) })),
    ...(v.captions || []).map(r => ({ ...r, side: 'cap', s: mdNorm(r.text) }))];
  if (!terms.every(w => head.includes(w) || lines.some(l => l.s.includes(w)))) return null;
  return { head: terms.some(w => head.includes(w)), lines: lines.filter(l => terms.some(w => l.s.includes(w))).sort((a, b) => a.t - b.t) };
}
// the text with the query's words marked (escaped)
function mdMark(text, terms) {
  if (!terms.length) return esc(text);
  const t = String(text || ''), low = mdNorm(t), on = new Array(t.length).fill(false);
  if (low.length !== t.length) return esc(t);  // lower-casing changed the length: mark nothing rather than the wrong letters
  for (const w of terms) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + 1)) on.fill(true, i, i + w.length);
  let out = '', i = 0;
  while (i < t.length) {
    let j = i;
    while (j < t.length && on[j] === on[i]) j++;
    out += on[i] ? `<mark>${esc(t.slice(i, j))}</mark>` : esc(t.slice(i, j));
    i = j;
  }
  return out;
}
const mdSave = () => { try { localStorage.setItem('adash.media.view', JSON.stringify(md)); } catch {} };
// the full-screen controls' icons (a streaming player's: circular arrows with the seconds inside them)
const MD_ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="5.5" y="4" width="4.5" height="16" rx="1"/><rect x="14" y="4" width="4.5" height="16" rx="1"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4 3.5v4h4"/></svg>',
  fwd: '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M20 3.5v4h-4"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};
const mdKey = v => v.server + '\n' + v.path;
const mdClock = t => `${t >= 3600 ? Math.floor(t / 3600) + ':' : ''}${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
const mdSize = n => n >= 1 << 20 ? (n / (1 << 20)).toFixed(1) + 'MB' : Math.round(n / 1024) + 'KB';
const mdProject = v => v.project || (v.kind === 'learn' ? '학습 영상' : '프로젝트 미분류');
const mdRecent = v => Date.parse(v.started?.replace(' ', 'T')) / 1000 || Number(v.mtime) || 0;
// A wide but short screen (a foldable opened and held sideways, a tablet in landscape): beside the list the player
// and the timeline stack in what height is left under the page's head, and the picture shrinks to a strip. Such a
// screen opens with the list folded, as a phone does, so the two sit side by side and the picture takes the height.
const MD_SHORT = matchMedia('(min-width: 701px) and (max-height: 760px)');
async function renderMedia(reload) {
  if (mdMounted && !reload) return;
  if (!mdMounted) $('#view').innerHTML = `<div class="sec-h"><h2>녹화 영상</h2><span>영상을 찾고, 타임라인에서 원하는 장면으로 이동하세요.</span></div>
    <div class="controls md-tools"><button class="act big" id="md-reload">새로 고침</button>
      <span class="seg" id="md-kind"></span>
      <input type="search" id="md-q" class="md-q" placeholder="검색 — 프로젝트·티켓·이름·타임라인·자막" aria-label="녹화 검색" value="${esc(md.q)}">
      <select class="field" id="md-project" aria-label="영상 프로젝트"></select>
      <select class="field" id="md-order" aria-label="영상 정렬"><option value="recent">최근 영상순</option><option value="name">이름순</option><option value="group">프로젝트·티켓별</option></select>
      <label class="st"><input type="checkbox" id="md-fold"${md.fold || MD_SHORT.matches ? ' checked' : ''}> 목록 접기</label><span class="st" id="md-sum"></span></div><div id="md-body"><div class="empty">불러오는 중…</div></div>`;
  mdMounted = true;
  $('#md-reload').onclick = async e => { e.target.disabled = true; await renderMedia(true); e.target.disabled = false; };
  $('#md-fold').onchange = e => { md.fold = e.target.checked; mdSave(); $('#md-body .md-wrap')?.classList.toggle('md-folded', md.fold); };
  const showList = () => { md.fold = false; $('#md-fold').checked = false; $('#md-body .md-wrap')?.classList.remove('md-folded'); };
  $('#md-kind').onclick = e => { const b = e.target.closest('button[data-k]'); if (!b) return; md.kind = b.dataset.k; showList(); mdSave(); mdDrawList(); };
  $('#md-q').oninput = e => { md.q = e.target.value; showList(); mdSave(); mdDrawList(); mdSide(); };
  $('#md-project').onchange = e => { md.project = e.target.value; showList(); mdSave(); mdDrawList(); };
  $('#md-order').value = ['recent', 'name', 'group'].includes(md.order) ? md.order : 'recent';
  $('#md-order').onchange = e => { md.order = e.target.value; showList(); mdSave(); mdDrawList(); };
  try { mdData = await api.media(); } catch { mdData = null; }
  if (route().v !== 'media') return;
  const vs = mdData?.videos || [];
  const projects = [...new Set(vs.map(mdProject))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  if (!projects.includes(md.project)) md.project = '';
  $('#md-project').innerHTML = `<option value="">모든 프로젝트</option>` + projects.map(p => `<option value="${esc(p)}"${md.project === p ? ' selected' : ''}>${esc(p)}</option>`).join('');
  $('#md-sum').textContent = `${vs.length}개${mdData?.missing?.length ? ` · 찾을 수 없음 ${mdData.missing.length}개` : ''}${mdData?.old ? ' · 이 기능이 없는 서버 있음' : ''}`;
  if (!vs.length) {
    $('#md-body').innerHTML = `<div class="empty">공개한 녹화가 없습니다. 영상이 있는 맥의 서버 데이터 폴더 <code>media.json</code> 에 <code>{"published": ["ego-record/&lt;파일 이름&gt;.mp4"]}</code> 처럼 적으면 여기에 나옵니다.</div>`
      + (mdData?.missing || []).map(m => `<div class="rv-err">찾을 수 없음: ${esc(m.path)}</div>`).join('');
    return;
  }
  const cur = vs.find(v => mdKey(v) === mdSel) || [...vs].sort((a, b) => mdRecent(b) - mdRecent(a))[0];
  mdSel = mdKey(cur);
  const folded = md.fold || $('#md-fold').checked;
  $('#md-body').innerHTML = `<div class="md-wrap${folded ? ' md-folded' : ''}"><div class="md-list" aria-label="프로젝트·티켓별 녹화 목록"></div>
    <div class="md-main" id="md-main"></div></div>`
    + (mdData.missing || []).map(m => `<div class="rv-err">찾을 수 없음: ${esc(m.path)}</div>`).join('');
  // a recording opens it; a hit under it opens it at that line (or only seeks when it is already the one shown)
  const focusPlayer = () => {
    const phone = matchMedia('(max-width: 700px)').matches;
    if (!phone && !MD_SHORT.matches) return;
    md.fold = true; $('#md-fold').checked = true; mdSave();
    $('#md-body .md-wrap').classList.add('md-folded');
    if (phone) $('#md-main').scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  $('#md-body').querySelector('.md-list').onclick = e => {
    const b = e.target.closest('.md-item, .md-hit');
    if (!b) return;
    const v = vs.find(x => mdKey(x) === b.dataset.k), t = b.dataset.t == null ? null : +b.dataset.t;
    if (b.dataset.side) md.side = b.dataset.side;
    if (mdSel === b.dataset.k && $('#md-main .md-video')) { if (t != null) { mdSide(); mdSeek(t); } focusPlayer(); return; }
    mdSel = b.dataset.k;
    try { localStorage.setItem('adash.media', mdSel); } catch {}
    $('#md-body').querySelectorAll('.md-item').forEach(x => { const on = x.dataset.k === mdSel; x.classList.toggle('on', on); x.setAttribute('aria-current', on ? 'true' : 'false'); });
    mdPlay(v, t);
    focusPlayer();
  };
  $('#md-body .md-list').addEventListener('toggle', e => {
    const key = e.target.dataset.group;
    if (!key || mdTerms().length) return;
    md.closed = md.closed.filter(k => k !== key);
    if (!e.target.open) md.closed.push(key);
    mdSave();
  }, true);
  mdDrawList();
  mdPlay(cur);
}
// The recording list, narrowed by the search: each match with up to MD_HITS of its lines (time and text, the words
// marked) to open it at, and how many more there are.
const MD_HITS = 5;
// Keep server identity in every group: two Macs may publish the same project/ticket names.
function mdGroups(found) {
  const groups = new Map();
  for (const entry of found) {
    const v = entry.v, qa = v.kind === 'qa';
    const project = qa ? v.project || '프로젝트 미분류' : MD_KINDS[v.kind] ? '학습 영상' : '기타 녹화';
    const key = JSON.stringify([v.server, v.kind || '', project]);
    if (!groups.has(key)) groups.set(key, { key, name: project, server: v.server, qa, entries: [], tickets: new Map() });
    const group = groups.get(key);
    group.entries.push(entry);
    if (qa) {
      // Older servers can still separate recordings by the ticket in their title.
      const ticket = v.ticket || v.name.match(/\b[A-Z][A-Z0-9]*-\d+\b/)?.[0] || '티켓 미분류';
      if (!group.tickets.has(ticket)) group.tickets.set(ticket, []);
      group.tickets.get(ticket).push(entry);
    }
  }
  const byName = (a, b) => a.localeCompare(b, 'ko', { numeric: true });
  const recent = g => Math.max(...g.entries.map(({ v }) => v.mtime || 0));
  return [...groups.values()].sort((a, b) => Number(b.qa) - Number(a.qa) || recent(b) - recent(a) || byName(a.name, b.name));
}
function mdDrawList() {
  const box = $('#md-body .md-list');
  if (!box) return;
  const all = mdData?.videos || [], multi = new Set(all.map(v => v.server)).size > 1, terms = mdTerms();
  $('#md-kind').innerHTML = [['', '전체'], ...Object.entries(MD_KINDS)].map(([k, l]) => `<button data-k="${k}"${k === md.kind ? ' class="on"' : ''} aria-pressed="${k === md.kind}">${l} ${k ? all.filter(v => v.kind === k).length : all.length}</button>`).join('');
  const vs = all.filter(v => (!md.kind || v.kind === md.kind) && (!md.project || mdProject(v) === md.project));
  const found = vs.map(v => ({ v, f: terms.length ? mdFind(v, terms) : null })).filter(x => !terms.length || x.f)
    .sort((a, b) => md.order === 'name' ? a.v.name.localeCompare(b.v.name, 'ko', { numeric: true }) : mdRecent(b.v) - mdRecent(a.v));
  const n = found.reduce((a, x) => a + (x.f?.lines.length || 0), 0);
  $('#md-sum').textContent = `${terms.length ? `${vs.length}개 중 ${found.length}개 일치 · ${n}줄` : vs.length + '개'}${mdData?.missing?.length ? ` · 찾을 수 없음 ${mdData.missing.length}개` : ''}${mdData?.old ? ' · 이 기능이 없는 서버 있음' : ''}`;
  const entryHtml = ({ v, f }) => {
    const k = esc(mdKey(v)), lines = f?.lines || [];
    const on = mdKey(v) === mdSel, date = v.started || (mdRecent(v) ? new Date(mdRecent(v) * 1000).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
    return `<div class="md-entry" role="listitem"><button class="md-item${on ? ' on' : ''}" data-k="${k}" aria-current="${on}">
      <span class="md-item-context">${MD_KINDS[v.kind] ? `<span class="md-kind k-${v.kind}">${MD_KINDS[v.kind]}</span>` : ''}<span>${mdMark(v.ticket || mdProject(v), terms)}</span><span class="md-selected">선택한 영상</span></span>
      <b>${mdMark(v.name, terms)}</b><span class="st">${mdMark(date, terms)}${date ? ' · ' : ''}${v.timeline.length}개 장면${v.captions?.length ? ' · 자막' : ''}${multi ? ' · ' + esc(srvName(v.server)) : ''}</span></button>
      ${lines.length ? `<div class="md-hits">${lines.slice(0, MD_HITS).map(l => `<button class="md-hit" data-k="${k}" data-t="${l.t}" data-side="${l.side}">
        <span class="md-t">${mdClock(Math.floor(l.t))}</span><span class="md-x">${l.side === 'cap' ? '' : `<span class="md-k">${esc(l.kind)}</span> `}${mdMark(l.text, terms)}</span></button>`).join('')}
        ${lines.length > MD_HITS ? `<span class="st md-more">외 ${lines.length - MD_HITS}줄 — 열면 옆 목록에 표시됩니다</span>` : ''}</div>` : ''}</div>`;
  };
  const groupHtml = (key, name, entries, body, cls, extra = '') => `<details class="${cls}" data-group="${esc(key)}"${terms.length || !md.closed.includes(key) ? ' open' : ''}>
    <summary><span>${mdMark(name, terms)}${extra}</span><span class="md-count">${entries.length}개</span></summary>${body}</details>`;
  box.innerHTML = !found.length ? `<div class="empty">${terms.length ? `「${esc(md.q.trim())}」와 일치하는 ` : ''}녹화가 없습니다.<button class="act md-reset">필터 초기화</button></div>` : md.order !== 'group'
    ? `<div class="md-entries" role="list">${found.map(entryHtml).join('')}</div>` : mdGroups(found).map(g => {
    const body = g.qa ? [...g.tickets].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([ticket, entries]) =>
      groupHtml(JSON.stringify([g.key, ticket]), ticket, entries, `<div class="md-entries" role="list">${entries.map(entryHtml).join('')}</div>`, 'md-ticket')).join('')
      : `<div class="md-entries" role="list">${g.entries.map(entryHtml).join('')}</div>`;
    return groupHtml(g.key, g.name, g.entries, `<div class="md-group-body">${body}</div>`, 'md-group', multi ? `<small class="st">${esc(srvName(g.server))}</small>` : '');
  }).join('');
  box.querySelector('.md-reset')?.addEventListener('click', () => {
    md.q = ''; md.kind = ''; md.project = ''; $('#md-q').value = ''; $('#md-project').value = '';
    mdSave(); mdDrawList(); mdSide();
  });
}
function mdPlay(v, startAt) {
  mdCleanup();
  const box = $('#md-main');
  const speedControl = () => `<label class="md-rate">배속 <select class="field md-speed" aria-label="재생 속도">${MD_RATES.map(rate => `<option value="${rate}"${rate === md.rate ? ' selected' : ''}>${rate}×</option>`).join('')}</select></label>`;
  box.innerHTML = `<div class="md-context"><div><span class="st">${esc(mdProject(v))}${v.ticket ? ' · ' + esc(v.ticket) : ''}</span><h3 class="md-title">${esc(v.name)}</h3></div><span class="st">${v.timeline.length}개 장면${v.captions?.length ? ' · 자막 포함' : ''}</span></div>
    <div class="md-duo"><div class="md-stage">
      <video class="md-video" controls playsinline controlslist="nofullscreen" preload="metadata" src="${esc(api.mediaFile(v.server, v.path))}"></video>
      <div class="md-ov"><div class="md-ov-top"><b class="md-ov-title">${esc(v.name)}</b>${speedControl()}<button class="md-ov-x" aria-label="전체 화면 닫기">${MD_ICON.x}</button></div>
        <div class="md-ov-mid"><button class="md-ov-skip" data-skip="-10" aria-label="10초 뒤로">${MD_ICON.back}<b>10</b></button>
          <button class="md-ov-pp" aria-label="재생">${MD_ICON.play}</button>
          <button class="md-ov-skip" data-skip="10" aria-label="10초 앞으로">${MD_ICON.fwd}<b>10</b></button></div>
        <div class="md-ov-bot"><div class="md-ov-track"><input type="range" class="md-seek" min="0" max="1000" step="1" value="0" aria-label="재생 위치"></div>
          <div class="md-ov-info"><span class="md-ov-time">00:00 / 00:00</span><span class="md-ov-scene"></span></div></div></div>
      <div class="md-bar">${speedControl()}<button class="act md-fs" aria-pressed="false">타임라인과 함께 전체 화면</button></div></div>
    <div class="md-grip" role="separator" aria-orientation="vertical" aria-label="타임라인 너비 — 끌어서 조절, 두 번 누르면 처음대로" tabindex="0" hidden></div>
    <div class="md-side"></div></div>`;
  const video = box.querySelector('video'), side = box.querySelector('.md-side');
  video.defaultPlaybackRate = video.playbackRate = md.rate;
  // A recording whose clock started before its first frame opens with an empty edit (the server's lead, seconds):
  // the player shows nothing for that long, so it starts at the first frame and never goes back before it.
  const lead = v.lead > 0.05 ? v.lead : 0;
  if (lead) {
    const clamp = () => { if (video.currentTime < lead - 0.05) video.currentTime = lead; };
    video.addEventListener('seeked', clamp);
    video.addEventListener('play', clamp);
  }
  const speeds = box.querySelectorAll('.md-speed');
  speeds.forEach(select => select.addEventListener('change', () => {
    const rate = +select.value;
    if (MD_RATES.includes(rate)) video.defaultPlaybackRate = video.playbackRate = rate;
  }));
  // Native player controls can also change speed. Keep both menus and the saved preference in sync.
  video.addEventListener('ratechange', () => {
    const rate = video.playbackRate;
    if (!MD_RATES.includes(rate)) return;
    speeds.forEach(select => { select.value = rate; });
    md.rate = rate;
    mdSave();
  });
  const pipCleanup = mdPip(video);
  let rows = [], pausedFollow = false;
  // The side list: the timeline, or the captions (the narration, one line a cue) when there are any — a tab each when
  // both are there. The search's words are marked in it, and its lines that hold one are tinted.
  mdSide = () => {
    if (!side.isConnected) return;
    const caps = v.captions || [], kind = caps.length && (md.side === 'cap' || !v.timeline.length) ? 'cap' : 'tl';
    const list = kind === 'cap' ? caps : v.timeline, terms = mdTerms();
    const tab = (k, label, n) => `<button class="md-tab${k === kind ? ' on' : ''}" data-side="${k}" aria-pressed="${k === kind}">${label} ${n}</button>`;
    const head = v.timeline.length && caps.length ? tab('tl', '타임라인', v.timeline.length) + tab('cap', '자막', caps.length) : `${kind === 'cap' ? '자막' : '타임라인'} ${list.length}줄`;
    side.innerHTML = `<div class="md-side-h"><div class="md-side-tabs">${head}</div>
      <div class="md-position"><span class="md-position-time">00:00 / 00:00</span><span class="md-position-index"></span></div>
      <div class="md-current-scene">재생할 장면을 선택하세요</div>
      <div class="md-follow-tools"><label><input type="checkbox" class="md-follow"${md.follow ? ' checked' : ''}> 재생 위치 따라가기</label><button class="act md-locate">현재 위치로</button></div><span class="md-follow-state st"></span></div>
      <div class="md-lines" tabindex="0" aria-label="${kind === 'cap' ? '자막' : '타임라인'} 스크롤 영역">${list.length ? `<ol class="md-tl${kind === 'cap' ? ' md-cap' : ''}">${list.map(r => `<li${terms.length && terms.some(w => mdNorm((r.kind || '') + ' ' + r.text).includes(w)) ? ' class="md-hit-on"' : ''}><button class="md-line" data-t="${r.t}"><span class="md-t">${mdClock(Math.floor(r.t))}</span><span class="md-x">${kind === 'cap' ? '' : `<span class="md-k k-${esc(r.kind)}">${esc(r.kind)}</span>`}${mdMark(r.text, terms)}</span><span class="md-playing">현재</span></button></li>`).join('')}</ol>`
      : '<div class="empty">이 영상에는 타임라인이나 자막이 없습니다.</div>'}</div>`;
    rows = [...side.querySelectorAll('.md-tl li')];
    side.querySelector('.md-follow').onchange = e => { md.follow = e.target.checked; pausedFollow = false; mdSave(); video.ontimeupdate?.(); if (md.follow) follow(rows[at]); };
    side.querySelector('.md-lines').addEventListener('wheel', pauseFollow, { passive: true });
    side.querySelector('.md-lines').addEventListener('touchstart', pauseFollow, { passive: true });
    side.querySelector('.md-lines').addEventListener('pointerdown', pauseFollow, { passive: true });
    side.querySelector('.md-lines').addEventListener('keydown', e => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) pauseFollow(); });
    at = -1;
    video.ontimeupdate?.();
  };
  // a tab switches the list; a whole line seeks (a bigger target than its time on a phone), and the player keeps playing from there
  side.addEventListener('click', e => {
    const tb = e.target.closest('.md-tab');
    if (tb) { md.side = tb.dataset.side; mdSave(); mdSide(); return; }
    if (e.target.closest('.md-locate')) { pausedFollow = false; video.ontimeupdate?.(); follow(rows[at]); return; }
    const line = e.target.closest('.md-line');
    if (!line || getSelection()?.toString()) return;
    pausedFollow = false;
    mdSeek(+line.dataset.t);
  });
  // Scroll only the timeline's body, never the document. Manual reading suspends following explicitly.
  let at = -1;
  const pauseFollow = () => { pausedFollow = true; video.ontimeupdate?.(); };
  const follow = li => {
    if (!li) return;
    const lines = side.querySelector('.md-lines'), r = li.getBoundingClientRect(), viewport = lines.getBoundingClientRect();
    if (r.top < viewport.top + 8 || r.bottom > viewport.bottom - 8)
      lines.scrollTo({ top: Math.max(0, lines.scrollTop + r.top - viewport.top - lines.clientHeight / 3), behavior: 'auto' });
  };
  // Full screen with the timeline: the player's own full screen (dropped from its controls) shows the video alone, so
  // the pair (.md-duo.md-full) covers the page instead — beside each other when wide, the video on top when tall, and
  // split at the hinge on a half-folded foldable (CSS viewport segments). The page (<html>), not the pair, is what goes
  // full screen: Chrome fits a full-screen element into one segment of a half-folded screen. iPhone has no element
  // full screen: the class alone then covers the page. Chrome on Android may still put the video alone in full screen when the phone turns while
  // playing; that is swapped for the pair when the browser allows it. iPhone's own player (its controls' full-screen
  // button) is turned back into the pair at once. Half folding (data-posture) opens the pair by itself, as it opens the
  // dock's sheet in the other half, and unfolding closes it again unless it was opened by hand.
  const duo = box.querySelector('.md-duo'), fsBtn = box.querySelector('.md-fs');
  const root = document.documentElement, fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const setFull = on => {
    duo.classList.toggle('md-full', on);
    video.controls = !on;  // its own controls: their full screen would take the whole screen, both halves of a fold too
    ovShow(on);
    document.documentElement.classList.toggle('md-lock', on);
    fsBtn.textContent = on ? '전체 화면 닫기' : '타임라인과 함께 전체 화면';
    fsBtn.setAttribute('aria-pressed', on);
    if (on) requestAnimationFrame(() => follow(rows[at]));  // opened by hand: show the playing line once
  };
  mdFull = async on => {
    if (on === duo.classList.contains('md-full')) return;
    setFull(on);
    try {
      if (on) await (root.requestFullscreen?.({ navigationUI: 'hide' }) ?? root.webkitRequestFullscreen?.());
      else if (fsEl()) await (document.exitFullscreen?.() ?? document.webkitExitFullscreen?.());
    } catch {}
  };
  let auto = false;  // opened by half folding: unfolding closes it
  fsBtn.onclick = () => { auto = false; mdFull(!duo.classList.contains('md-full')); };
  mdPosture = () => {
    if (!duo.isConnected) return;
    const half = !!root.dataset.posture;
    if (half && !duo.classList.contains('md-full')) { auto = true; setFull(true); }
    else if (!half && auto) { auto = false; mdFull(false); }
  };
  video.addEventListener('webkitbeginfullscreen', () => setTimeout(() => { video.webkitExitFullscreen?.(); mdFull(true); }));
  mdFsChange = () => {
    const el = fsEl();
    if (el === video) root.requestFullscreen?.().then(() => setFull(true), () => {});
    else if (!el && duo.classList.contains('md-full') && mdFsWas) setFull(false);  // left by Back or Esc
    mdFsWas = !!el;
  };
  // The streaming-style controls over the video in full screen (.md-ov): a tap shows them or, shown while playing,
  // hides them; while playing they fade 3 s after the last touch. The bar marks each timeline line's time.
  const ov = box.querySelector('.md-ov'), pp = ov.querySelector('.md-ov-pp'), seek = ov.querySelector('.md-seek');
  const otime = ov.querySelector('.md-ov-time'), scene = ov.querySelector('.md-ov-scene');
  let ovT = 0, dragging = false;
  function ovShow(on) {
    clearTimeout(ovT);
    ov.classList.toggle('on', on);
    if (on && !video.paused && !ov.querySelector('select:focus')) ovT = setTimeout(() => ov.classList.remove('on'), 3000);
  }
  ov.addEventListener('focusin', () => ovShow(true));
  ov.addEventListener('focusout', () => setTimeout(() => ovShow(ov.classList.contains('on')), 0));
  ov.addEventListener('pointerdown', e => { if (e.target.closest('select')) clearTimeout(ovT); });
  ov.addEventListener('change', () => ovShow(true));
  const paint = () => {
    const d = video.duration || 0, p = d ? video.currentTime / d : 0;
    if (!dragging) seek.value = Math.round(p * 1000);
    seek.style.setProperty('--p', (dragging ? seek.value / 10 : p * 100) + '%');
    otime.textContent = `${mdClock(Math.floor(video.currentTime))} / ${mdClock(Math.floor(d))}`;
  };
  const ppIcon = () => { pp.innerHTML = video.paused ? MD_ICON.play : MD_ICON.pause; pp.setAttribute('aria-label', video.paused ? '재생' : '일시 정지'); };
  const toggle = () => { video.paused ? video.play().catch(() => {}) : video.pause(); };
  const skip = n => { video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + n)); };
  video.addEventListener('loadedmetadata', () => {
    const d = video.duration;
    // the stacked layout sizes the picture's row by the recording's own shape (a phone recording stands tall)
    if (video.videoWidth && video.videoHeight) duo.style.setProperty('--md-ar', (video.videoHeight / video.videoWidth).toFixed(4));
    if (startAt != null) { video.currentTime = Math.max(startAt, lead); startAt = null; video.play().catch(() => {}); }
    else if (lead && video.currentTime < lead) video.currentTime = lead;
    if (d) seek.parentElement.insertAdjacentHTML('beforeend', v.timeline.filter(r => r.t > 0 && r.t < d).map(r => `<i class="md-tick" style="left:${(r.t / d * 100).toFixed(2)}%"></i>`).join(''));
    video.ontimeupdate?.();
  });
  video.addEventListener('play', () => { ppIcon(); if (ov.classList.contains('on')) ovShow(true); });
  video.addEventListener('pause', () => { ppIcon(); if (duo.classList.contains('md-full')) ovShow(true); });
  // a tap on the picture (not on a control): show the controls, or hide them when they are up and it plays
  box.querySelector('.md-stage').addEventListener('click', e => {
    if (!duo.classList.contains('md-full') || e.target.closest('button, input, select, label')) return;
    ovShow(!ov.classList.contains('on') || video.paused);
  });
  ov.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b === pp) toggle();
    else if (b.dataset.skip) skip(+b.dataset.skip);
    else if (b.classList.contains('md-ov-x')) { auto = false; mdFull(false); return; }
    ovShow(true);
  });
  seek.addEventListener('pointerdown', () => { dragging = true; clearTimeout(ovT); });
  seek.addEventListener('input', () => { dragging = true; seek.style.setProperty('--p', seek.value / 10 + '%'); if (video.duration) video.currentTime = seek.value / 1000 * video.duration; });
  seek.addEventListener('change', () => { dragging = false; ovShow(true); });
  mdKeys = k => {
    if (k === ' ' || k === 'k') toggle();
    else if (k === 'ArrowLeft') skip(-10);
    else if (k === 'ArrowRight') skip(10);
    else return false;
    ovShow(true);
    return true;
  };
  // a search hit in the list for the recording already shown: seek there, and bring its line into view
  mdSeek = t => {
    video.currentTime = t;
    video.play().catch(() => {});
    video.ontimeupdate?.();
    requestAnimationFrame(() => follow(rows.find(li => Math.abs(+li.querySelector('.md-line').dataset.t - t) < 0.01)));
  };
  // The timeline's width beside the video (an iPhone held sideways, full screen or not; any wide screen too): the grip
  // between them drags it, a double tap puts the layout's own width back, ← → on the focused grip step it. Kept as a
  // share of the pair's width for each layout (md.sw.page | md.sw.full), so turning or resizing keeps the proportion.
  // Not offered where the halves are fixed: half folded or split at a hinge, or stacked.
  const grip = box.querySelector('.md-grip'), stage = box.querySelector('.md-stage');
  const swKey = () => duo.classList.contains('md-full') ? 'full' : 'page';
  const swMin = 200, vMin = 240;
  const swSet = frac => {
    const w = duo.clientWidth;
    if (frac == null) { duo.style.removeProperty('--md-sw'); return; }
    duo.style.setProperty('--md-sw', Math.round(Math.max(swMin, Math.min(w - vMin, frac * w))) + 'px');
  };
  const gripPlace = () => {
    if (!duo.isConnected) return;
    const wrap = box.closest('.md-wrap'), list = wrap.querySelector('.md-list');
    if (matchMedia('(max-width: 700px)').matches) { wrap.style.removeProperty('--md-room'); wrap.style.removeProperty('--md-list-room'); }
    else {
      // Down to what covers the page's bottom: the web bar when it sits there, or the app's own tab bar
      // (--native-bar), never a fixed guess, so the player and the list both end where the screen ends.
      const dock = document.getElementById('dock'), dr = dock && getComputedStyle(dock).display !== 'none' ? dock.getBoundingClientRect() : null;
      let reserve = Math.max(12, parseFloat(getComputedStyle(root).getPropertyValue('--native-bar')) || 0);
      if (dr?.height && dr.top > innerHeight / 2) reserve = Math.max(reserve, innerHeight - dr.top + 8);
      const room = el => Math.max(280, Math.floor(innerHeight - reserve - (el.getBoundingClientRect().top + scrollY))) + 'px';
      wrap.style.setProperty('--md-room', room(duo));
      wrap.style.setProperty('--md-list-room', room(list));
    }
    swSet(md.sw?.[swKey()]);
    const beside = side.offsetLeft > stage.offsetLeft + 40 && side.offsetTop < stage.offsetTop + stage.offsetHeight
      && !root.dataset.posture && !matchMedia('(horizontal-viewport-segments: 2)').matches;
    grip.hidden = !beside;
    if (beside) grip.style.left = (stage.offsetLeft + stage.offsetWidth + side.offsetLeft) / 2 + 'px';
    if (md.follow && !pausedFollow) requestAnimationFrame(() => follow(rows[at]));
  };
  const swSave = px => { md.sw = { ...md.sw, [swKey()]: px / duo.clientWidth }; mdSave(); gripPlace(); };
  grip.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    grip.classList.add('on');
    const r = duo.getBoundingClientRect(), gap = side.offsetLeft - stage.offsetLeft - stage.offsetWidth;
    const move = ev => swSave(r.right - ev.clientX - gap / 2);
    const up = () => { grip.classList.remove('on'); grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });
  grip.addEventListener('dblclick', () => { const sw = { ...md.sw }; delete sw[swKey()]; md.sw = sw; mdSave(); gripPlace(); });
  grip.addEventListener('keydown', e => {
    const n = e.key === 'ArrowLeft' ? 24 : e.key === 'ArrowRight' ? -24 : 0;
    if (!n) return;
    e.preventDefault(); e.stopPropagation();  // not the full-screen player's 10-second skip
    swSave(side.offsetWidth + n);
  });
  const resize = new ResizeObserver(gripPlace), mutation = new MutationObserver(gripPlace);
  resize.observe(box);
  mutation.observe(duo, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', gripPlace);
  mdCleanup = () => { pipCleanup(); resize.disconnect(); mutation.disconnect(); removeEventListener('resize', gripPlace); clearTimeout(ovT); };
  gripPlace();
  mdPosture();  // half folded already: open the pair now (after the controls above exist)
  // the line now playing: the last one whose time has passed
  video.ontimeupdate = () => {
    paint();
    let now = -1;
    rows.forEach((li, i) => { if (+li.querySelector('.md-line').dataset.t <= video.currentTime + 0.01) now = i; });
    const current = rows[now];
    side.querySelector('.md-position-time').textContent = otime.textContent;
    side.querySelector('.md-position-index').textContent = `${now + 1} / ${rows.length}`;
    const text = current?.querySelector('.md-x'), tag = text?.querySelector('.md-k')?.textContent || '';
    side.querySelector('.md-current-scene').textContent = text ? text.textContent.slice(tag.length) : rows.length ? '첫 장면 전' : '장면 정보 없음';
    side.querySelector('.md-follow-state').textContent = pausedFollow && md.follow ? '다른 구간을 읽는 중 · 현재 위치로 누르면 다시 따라갑니다' : md.follow ? '재생 위치를 따라갑니다' : '자유롭게 타임라인을 탐색합니다';
    scene.textContent = v.timeline.filter(r => r.t <= video.currentTime + 0.01).pop()?.text || '';
    if (now === at) return;
    rows[at]?.classList.remove('md-now');
    rows[at]?.querySelector('.md-line').removeAttribute('aria-current');
    current?.classList.add('md-now');
    current?.querySelector('.md-line').setAttribute('aria-current', 'step');
    at = now;
    if (md.follow && !pausedFollow) follow(current);
  };
  mdSide();
}

let dz = { pane: true, q: '', last: null, lastIn: {}, fold: {} };  // adash.design: the toggles, the last document (overall and per project), the sidebar boxes left open or closed
try { Object.assign(dz, JSON.parse(localStorage.getItem('adash.design') || '{}')); } catch {}
const dzSave = () => { try { localStorage.setItem('adash.design', JSON.stringify(dz)); } catch {} };
let dzList = null, dzListV = null;  // api.designs(), dropped when a server's index or references change
const dzDocs = {};                  // server + '\n' + key -> api.design()
let dzMounted = null;               // what the view was built for; live updates then redraw only the counts
let dzScroll = null;                // a section to bring into view once the document is drawn
let dzPanel = null;                 // narrow screens: the sidebar box or the readers shown in the page ('proj'|'docs'|'readers')
const dzHash = (server, key, sec) => '#dz=' + encodeURIComponent([server, key, sec || ''].join('|'));
const dzName = key => key.split('/').slice(2).join('/') || key;  // without "feature-designs/<slug>/"
// a document as its folder's index.html names it: the H1 without its path prefix, under "01 챕터" when the page lists it
const dzTitle = (key, title) => title || dzName(key);
const dzChap = (ch, chapter) => ch ? `${String(ch).padStart(2, '0')} ${chapter || ''}`.trim() : '';
const dzSlug = key => key.split('/').length > 2 ? key.split('/')[1] : '(폴더 바로 아래)';
const dzNo = r => r.no ? '§' + r.no : cut(r.section || '문서 전체', 12);
// a section's readers (sessions that read it; a search hit alone does not count): the server's per-session rows
function dzReaders(doc, sec) {
  return (doc.refs || []).filter(r => (sec === undefined || r.section === sec) && r.reads);
}
const dzCount = rows => ({ s: new Set(rows.map(r => r.session)).size, n: rows.reduce((a, r) => a + r.reads, 0) });

async function renderDesigns() {
  const r = route(), ver = state.design?.version ?? '';
  if (!dzList || dzListV !== ver) {
    dzListV = ver;
    try { dzList = await api.designs(); } catch { dzList = null; }
    dzList ||= { enabled: false, sources: [], dirs: [], docs: [], plans: [] };
    for (const k of Object.keys(dzDocs)) delete dzDocs[k];
    if (route().v !== 'designs') return;
  }
  let { server, key, sec } = r;
  if (!key && dz.last) [server, key] = dz.last;
  const meta = key && dzList.docs.find(x => x.server === server && x.key === key);
  if (meta && (dz.last?.[0] !== server || dz.last?.[1] !== key || dz.lastIn[server + '|' + dzSlug(key)] !== key)) {
    dz.last = [server, key]; dz.lastIn[server + '|' + dzSlug(key)] = key; dzSave();
  }
  const ck = meta ? server + '\n' + key : '';
  let doc = ck && dzDocs[ck];
  if (meta && !doc) {
    try { doc = dzDocs[ck] = await api.design(server, key); } catch (e) { doc = { error: String(e.message || e) }; }
    doc ||= { error: '문서를 찾을 수 없습니다.' };
    if (route().v !== 'designs') return;
  }
  const mk = [ck, doc?.mtime, multiSrv(), dz.pane].join('\n');
  if (dzMounted !== mk || !$('#dz-side')) {
    // the sidebar boxes: as they were for the same document (edited, a server added); else as last left on a wide
    // screen, and on a phone closed once a document is open (the document is the page there)
    const same = dzMounted?.split('\n')[0] === ck, wide = innerWidth > 900;
    // the project box closes once a project (a document in it) is picked; its summary names the one picked
    const fold = k => { const el = same && $(`[data-fold="${k}"]`); return el ? el.open : k === 'proj' ? !meta : wide ? dz.fold[k] ?? true : !meta; };
    if (sec && !same) dzScroll = sec;
    if (!same && dz.tocShut) { dz.tocShut = false; dzSave(); }
    dzMounted = mk;
    $('#view').innerHTML = `<div class="controls dz-ctl">
        <span class="st" id="dz-sum"></span></div>
      ${!dzList.enabled ? dzNoSource() : `<div class="dz${meta ? dz.pane ? '' : ' no-pane' : ' empty-doc'}">
        <div class="dz-side" id="dz-side">
          <details class="box dz-box dz-projbox" data-fold="proj"${fold('proj') ? ' open' : ''}><summary><b>설계 프로젝트</b> <span class="st">${meta ? esc(dzSlug(key)) : ''}</span></summary>
            <div id="dz-projs"></div></details>
          <details class="box dz-box" data-fold="docs"${fold('docs') ? ' open' : ''}><summary><b>문서</b> <span class="st">${meta ? esc(dzTitle(key, meta.title)) : ''}</span></summary>
            <input class="field dz-q" type="search" placeholder="제목·챕터·파일 이름으로 거르기" value="${esc(dz.q)}" aria-label="문서 거르기">
            <div id="dz-list"></div></details></div>
        <div class="dz-main">${meta ? `<div class="box dz-head" id="dz-head"></div><article class="box dz-doc" id="dz-doc"></article>`
          : '<div class="empty">왼쪽에서 설계 프로젝트와 문서를 고르세요. 숫자는 그 문서를 읽거나 검색한 세션 수입니다.</div>'}</div>
        ${meta && dz.pane ? '<aside class="box dz-pane" id="dz-pane"></aside>' : ''}
        <div class="dz-fab" id="dz-fab">
          <div class="dz-fab-menu" id="dz-fab-menu" role="menu" hidden>
            <button type="button" class="dz-fb" role="menuitem" data-dz-panel="docs"><ds-icon name="book"></ds-icon><span>문서 선택</span></button>
            ${meta && dz.pane ? '<button type="button" class="dz-fb" role="menuitem" data-dz-panel="readers"><ds-icon name="users"></ds-icon><span>읽은 세션</span></button>' : ''}</div>
          <button type="button" class="dz-fab-btn" data-dz-fab aria-haspopup="menu" aria-expanded="false" aria-controls="dz-fab-menu" aria-label="문서 선택 · 읽은 세션"><ds-icon name="book"></ds-icon></button></div>
        <dialog class="dialog dz-modal" id="dz-modal" aria-label="설계문서">
          <div class="dz-mh" id="dz-mh"></div>
          <div class="dz-mb" id="dz-mb"></div></dialog></div>`}`;
    if (meta) await dzArticle(doc);
    if (route().v !== 'designs' || dzMounted !== mk) return;
  }
  if (!dzList.enabled) return;
  dzFit(); dzPanelSet(dzPanel);
  const fresh = !$('#dz-list')?.children.length;
  dzFill(server, key, sec, meta, doc);
  const on = fresh && $('#dz-list .dz-d.on'), list = $('#dz-list');  // a newly drawn list shows the open document
  if (on && list.scrollHeight > list.clientHeight) list.scrollTop = on.offsetTop - 40;
}

// On a wide screen the grid fills the window below the header and controls, down to the bar's room (main's bottom
// padding), so the page itself does not scroll (see .dz in app.css). Measured from innerHeight, not 100dvh: an iOS app
// held sideways (iPhone Duo) can lay the page out shorter or taller than dvh says, and the grid then stopped short of
// the bar or ran under it.
function dzFit() {
  const g = $('.dz');
  if (!g) return;
  const top = Math.round(g.getBoundingClientRect().top + scrollY), pad = parseFloat(getComputedStyle($('main')).paddingBottom) || 0;
  g.style.setProperty('--dz-top', top + 'px');
  g.style.setProperty('--dz-h', Math.max(320, Math.floor(innerHeight - top - pad)) + 'px');
}
addEventListener('resize', () => { if (route().v === 'designs') { dzFit(); dzPanelSet(dzPanel); } });

// Narrow screens (≤900px) keep only the document on the page, and only the page scrolls. A small button right of the
// floating bar offers 「문서 선택」 and 「읽은 세션」; each opens a modal. 「문서 선택」 shows the open project's documents
// with their table of contents, and its head switches to the project list (picking a project comes back to its
// documents). The sidebar and the readers box move into the modal while it is open and back into the grid after.
function dzPanelSet(name) {
  const g = $('.dz'), fab = $('#dz-fab'), dlg = $('#dz-modal');
  if (!g || !fab || !dlg) return;
  dzPanel = innerWidth <= 900 && name && g.querySelector(name === 'readers' ? '#dz-pane' : `[data-fold="${name}"]`) ? name : null;
  const side = $('#dz-side'), pane = $('#dz-pane'), body = $('#dz-mb');
  if (dzPanel) {
    const fresh = !dlg.open || dlg.dataset.panel !== dzPanel;
    dlg.dataset.panel = dzPanel;
    if (side.parentNode !== body) body.append(side);
    if (pane && pane.parentNode !== body) body.append(pane);
    if (dzPanel !== 'readers') g.querySelector(`[data-fold="${dzPanel}"]`).open = true;
    const slug = dz.last ? dzSlug(dz.last[1]) : '';
    $('#dz-mh').innerHTML = (dzPanel === 'docs' ? `<button type="button" class="act dz-mp" data-dz-panel="proj" aria-label="설계 프로젝트 바꾸기"><ds-icon name="layers"></ds-icon><span>${esc(slug || '설계 프로젝트')}</span><i aria-hidden="true">▾</i></button>`
      : dzPanel === 'proj' ? `<b>설계 프로젝트</b>${slug ? '<button type="button" class="tgl" data-dz-panel="docs">문서로</button>' : ''}`
      : '<span></span>') + '<button type="button" class="tgl dz-mx" data-dz-close>닫기</button>';
    if (!dlg.open) { dlg.showModal(); dlg.querySelector('.dz-mx').focus({ focusVisible: false }); }
    if (fresh) {  // a tab opens at the picked project or document
      const on = dzPanel === 'proj' ? $('#dz-projs .dz-d.on') : dzPanel === 'docs' ? $('#dz-list .dz-d.on') : null;
      body.scrollTop = on ? on.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 60 : 0;
    }
  } else {
    if (side.parentNode !== g) g.prepend(side);
    if (pane && pane.parentNode !== g) $('.dz-main').after(pane);
    if (dlg.open) dlg.close();
  }
  fab.querySelector('.dz-fab-btn').classList.toggle('on', !!dzPanel);
  // the button: right of the floating bar, level with it; over the bar's right end when there is no room beside it
  const d = document.querySelector('ds-dock')?.getBoundingClientRect(), w = fab.offsetWidth, h = fab.offsetHeight;
  if (d?.width) {
    const beside = innerWidth - d.right >= w + 14;
    fab.style.cssText = beside ? `left:${Math.round(d.right + 8)}px; top:${Math.round(d.top + (d.height - h) / 2)}px`
      : `left:${Math.round(Math.min(d.right, innerWidth - 8) - w)}px; top:${Math.round(d.top > innerHeight / 2 ? d.top - h - 8 : d.bottom + 8)}px`;
    fab.classList.toggle('down', d.top < innerHeight / 2);  // the popover opens towards the middle of the screen
  } else fab.style.cssText = '';
}

// No server that is on indexes design documents: say, per server, why not.
const DZ_SRC = { off: '설계 폴더 없이 떠 있음 (prefs.json 의 design_dirs 나 --design-dir)', old: '설계문서 기능이 없는 서버 버전 (새 코드로 다시 띄워야 함)', error: '연결할 수 없음' };
function dzNoSource() {
  const rows = (dzList.sources || []).map(x => `<li><b>${esc(srvName(x.server))}</b> <span class="st">${esc(api.server(x.server)?.url || '')}</span> — ${DZ_SRC[x.state] || x.state}</li>`).join('');
  return `<div class="empty">설계문서를 색인하는 메트릭 서버가 없습니다.${rows ? `<ul class="pj-src">${rows}</ul>` : '<br><small>켜진 메트릭 서버가 없습니다.</small>'}</div>`;
}

// The document body into #dz-doc: Markdown (raw HTML shown as text, links and pictures resolved inside the design
// folder), a picture, or a PDF.
async function dzArticle(doc) {
  const art = $('#dz-doc');
  if (doc.error) { art.innerHTML = `<div class="empty">${esc(doc.error)}</div>`; return; }
  const file = k => api.designFile(doc.server, k);
  if (doc.kind === 'image') { art.innerHTML = `<img class="dz-img" src="${esc(file(doc.key))}" alt="${esc(dzName(doc.key))}">`; return; }
  if (doc.kind === 'pdf') { art.innerHTML = `<iframe class="dz-pdf" src="${esc(file(doc.key))}" title="${esc(dzName(doc.key))}"></iframe>`; return; }
  art.innerHTML = '<div class="st pj-wait">불러오는 중…</div>';
  let marked;
  try { marked = await dzLib('marked'); } catch (e) { art.innerHTML = `<div class="empty">${esc(e.message)}</div><pre class="dz-raw">${esc(doc.content)}</pre>`; return; }
  if (!art.isConnected) return;
  const dir = doc.key.replace(/[^/]*$/, ''), keys = new Set(dzList.docs.filter(x => x.server === doc.server).map(x => x.key));
  const resolve = href => {  // a relative link inside the design folder -> its document key
    const parts = (dir + href.split(/[?#]/)[0]).split('/'), out = [];
    for (const p of parts) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); }
    try { return decodeURIComponent(out.join('/')); } catch { return out.join('/'); }
  };
  const ext = h => /^(https?:|mailto:)/i.test(h);
  const renderer = {
    html: ({ text }) => esc(text),
    code: ({ text, lang }) => lang === 'mermaid' ? `<pre class="mermaid">${esc(text)}</pre>` : `<pre><code>${esc(text)}</code></pre>`,
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens), t = title ? ` title="${esc(title)}"` : '';
      if (ext(href)) return `<a href="${esc(href)}"${t} target="_blank" rel="noreferrer">${label}</a>`;
      if (/^#/.test(href)) return `<span${t}>${label}</span>`;
      const k = resolve(href);
      if (keys.has(k)) return k.endsWith('.md') ? `<a href="${esc(dzHash(doc.server, k))}"${t}>${label}</a>` : `<a href="${esc(file(k))}"${t} target="_blank" rel="noreferrer">${label}</a>`;
      return `<span class="dz-dead" title="${esc(href)} — 설계 폴더 밖이거나 없음">${label}</span>`;
    },
    image({ href, text }) {
      const k = ext(href) ? null : resolve(href);
      return ext(href) || keys.has(k) ? `<img src="${esc(ext(href) ? href : file(k))}" alt="${esc(text)}" loading="lazy">` : `<span class="dz-dead">[그림: ${esc(text || href)}]</span>`;
    },
  };
  art.innerHTML = new marked.Marked({ gfm: true, renderer }).parse(doc.content.replace(/^---\n[\s\S]*?\n---\n/, ''));
  dzHeadings(art, doc);
  const charts = art.querySelectorAll('pre.mermaid');
  if (!charts.length) return;
  try {
    const mermaid = await dzLib('mermaid');
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'default' });
    await mermaid.run({ nodes: charts, suppressErrors: true });
  } catch (e) { charts.forEach(c => c.classList.add('dz-raw')); }
}

// Tie the rendered <h2>s to the server's table of contents (same order; titles compared without Markdown marks), and
// put the preamble's place at the top.
const dzNorm = t => String(t).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_~]/g, '').replace(/\s+/g, ' ').trim();
function dzHeadings(art, doc) {
  const toc = doc.toc || [], hs = [...art.querySelectorAll('h2')];
  let i = 0;
  for (const h of hs) {
    const t = dzNorm(h.textContent), j = toc.findIndex((s, k) => k >= i && dzNorm(s.title) === t);
    if (j < 0) continue;
    h.dataset.sec = toc[j].id; i = j + 1;
  }
  const pre = toc.find(s => s.start === 1 && !s.no && (s.id === '머리말' || s.id === '본문'));
  if (pre) art.insertAdjacentHTML('afterbegin', `<div class="dz-pre" data-sec="${esc(pre.id)}"><span class="st">${pre.id === '본문' ? '본문 (## 제목 없음)' : '머리말 (첫 ## 앞)'}</span></div>`);
}

// A folder's documents in its index.html's reading order, one group per chapter; a folder without such a page is one
// group with no heading (chapter null).
function dzChapters(xs) {
  if (!xs.some(x => x.ch)) return [[null, xs]];
  const groups = new Map();
  [...xs].sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.key.localeCompare(b.key))
    .forEach(x => { const c = dzChap(x.ch, x.chapter); groups.has(c) || groups.set(c, []); groups.get(c).push(x); });
  return [...groups];
}

// Everything that moves with new references: the sidebar's counts, the header, the badges, the readers.
function dzFill(server, key, sec, meta, doc) {
  $('#dz-sum').textContent = `문서 ${dzList.docs.filter(x => x.kind === 'md').length} · 그림·PDF ${dzList.docs.filter(x => x.kind !== 'md').length} · 참조 ${dzList.refs}건`;
  // projects: server (when several) -> feature folder, recently changed first; one opens its last (else first) document
  const bySrv = {};
  for (const x of dzList.docs) ((bySrv[x.server] ||= {})[dzSlug(x.key)] ||= []).push(x);
  // a folder with an index.html shows only what its viewer lists (captures, raw notes and the like stay out)
  for (const slugs of Object.values(bySrv)) for (const [slug, xs] of Object.entries(slugs)) if (xs.some(x => x.ch)) slugs[slug] = xs.filter(x => x.ch);
  const cur = key ? server + '|' + dzSlug(key) : '';
  const first = (srv, xs) => xs.find(x => x.key === dz.lastIn[srv + '|' + dzSlug(x.key)])
    || [...xs].sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (b.kind === 'md') - (a.kind === 'md') || a.key.localeCompare(b.key))[0];
  $('#dz-projs').innerHTML = Object.entries(bySrv).map(([srv, slugs]) => `${multiSrv() ? `<div class="dz-srv">${esc(srvName(srv))}</div>` : ''}<ul class="dz-ul">${Object.entries(slugs)
    .sort((a, b) => Math.max(...b[1].map(x => x.mtime)) - Math.max(...a[1].map(x => x.mtime)))
    .map(([slug, xs]) => {
      const n = xs.filter(x => x.sessions).length, src = dzList.dirs.filter(d => d.server === srv)[xs[0].src];
      return `<li><a class="dz-d${srv + '|' + slug === cur ? ' on' : ''}${n ? '' : ' zero'}" href="${esc(dzHash(srv, first(srv, xs).key))}" title="${esc(src ? `${src.dir}${src.branch ? ` (${src.branch})` : ''}` : '')}">
        <span>${esc(slug)}</span>${src && !src.configured ? '<span class="dz-wt" aria-label="워크트리 사본">▣</span>' : ''}<span class="badge${n ? ' dz-n' : ''}" title="읽힌 문서 ${n} / 전체 ${xs.length}">${n}/${xs.length}</span></a></li>`;
    }).join('')}</ul>`).join('');
  // documents: the open project's, by chapter; a filter searches every project
  const q = dz.q.toLowerCase(), hit = x => !q || [x.key, x.title, x.chapter].some(t => t && t.toLowerCase().includes(q));
  // the open document unfolds its table of contents under it (accordion); pressing it again folds it
  const toc = doc && !doc.error && doc.kind === 'md' ? doc.toc || [] : [];
  const docLink = x => { const on = x.server === server && x.key === key, unfold = on && toc.length && !dz.tocShut;
    return `<li><a class="dz-d${on ? ' on' : ''}${x.sessions ? '' : ' zero'}" href="${esc(dzHash(x.server, x.key))}"${on && toc.length ? ` data-dz-fold aria-expanded="${unfold ? 'true' : 'false'}"` : ''} title="${esc(`${dzName(x.key)}\n읽기 ${x.reads} · 검색 ${x.searches} · 세션 ${x.sessions}`)}">
    <span>${on && toc.length ? (unfold ? '▾ ' : '▸ ') : x.kind === 'md' ? '' : x.kind === 'pdf' ? '▤ ' : '▧ '}${esc(dzTitle(x.key, x.title))}</span><span class="badge${x.sessions ? ' dz-n' : ''}">${x.sessions}</span></a>${unfold ? `<ul class="dz-toc">${toc.map(t => {
      const c = dzCount(dzReaders(doc, t.id));
      return `<li><button type="button" class="dz-t${t.id === sec ? ' on' : ''}${c.s ? '' : ' zero'}" data-dz-sec="${esc(t.id)}" data-dz-toc title="${esc(`${t.title}\n${t.start}–${t.end}행 · 세션 ${c.s} · ${c.n}회`)}"><span>${esc(t.title)}</span><span class="badge${c.s ? ' dz-n' : ''}">${c.s}</span></button></li>`;
    }).join('')}</ul>` : ''}</li>`; };
  const chapters = xs => dzChapters(xs).map(([chap, ys]) => `${chap === null ? '' : `<div class="dz-ch">${esc(chap)}</div>`}<ul class="dz-ul">${ys.map(docLink).join('')}</ul>`).join('');
  const mine = cur ? bySrv[server]?.[dzSlug(key)] || [] : [];
  $('#dz-list').innerHTML = q
    ? Object.entries(bySrv).flatMap(([srv, slugs]) => Object.entries(slugs).map(([slug, xs]) => [srv, slug, xs.filter(hit)]))
      .filter(([, , xs]) => xs.length).map(([srv, slug, xs]) => `<div class="dz-srv">${esc((multiSrv() ? srvName(srv) + ' · ' : '') + slug)}</div>${chapters(xs)}`).join('') || '<div class="st">맞는 문서가 없습니다.</div>'
    : mine.length ? chapters(mine) : '<div class="st">설계 프로젝트를 고르세요.</div>';
  if (!meta || !doc || doc.error) return;
  // header: where the copy comes from, and the plans' design_commit against its HEAD
  const s = doc.source || {}, head = s.head ? s.head.slice(0, 7) : '';
  const chap = dzChap(doc.ch, doc.chapter);
  $('#dz-head').innerHTML = `<div class="dz-title"><b title="${esc(dzName(key))}">${esc(dzTitle(key, doc.title))}</b>${srvBadge(doc)} <span class="st">${esc((chap ? chap + ' · ' : '') + dzSlug(key))}</span></div>
    <div class="dz-ver"><span title="${esc(s.dir || '')}">▣ ${esc(s.repo || '')}${s.worktree && s.worktree !== s.repo ? ' · ' + esc(s.worktree) : ''}${s.branch ? ` (${esc(s.branch)})` : ''}${head ? ` · HEAD <code>${head}</code>` : ''}</span>
      ${doc.copies?.length > 1 ? `<span class="st" title="${esc(doc.copies.map(c => `${c.worktree || c.dir} ${c.branch || ''}`).join('\n'))}">사본 ${doc.copies.length}곳 (설정 폴더 → 최근 수정 순으로 이것)</span>` : ''}
      ${(doc.plans || []).map(p => `<span class="dz-cm ${p.same ? 'ok' : 'diff'}">문서 버전 <code>design_commit ${esc((p.design_commit || '').slice(0, 7))}</code> · ${p.same ? '현재 HEAD 와 같음' : `HEAD 와 다름${p.same_file === true ? ' (이 문서는 같음)' : p.same_file === false ? ' (이 문서도 바뀜)' : ''}`}${p.project ? ` <span class="st">${esc(p.project)}</span>` : ''}</span>`).join('')}
      <span class="st">수정 ${esc(new Date(doc.mtime * 1000).toLocaleString('ko-KR', { hour12: false }))}</span></div>`;
  // badges on every section
  const art = $('#dz-doc');
  art.querySelectorAll('.dz-b, .dz-inline').forEach(x => x.remove());
  art.querySelectorAll('[data-sec]').forEach(h => {
    const c = dzCount(dzReaders(doc, h.dataset.sec));
    h.classList.toggle('on', h.dataset.sec === sec);
    h.insertAdjacentHTML('beforeend', ` <button type="button" class="badge dz-b${c.s ? '' : ' zero'}" data-dz-sec="${esc(h.dataset.sec)}" aria-label="${esc(h.dataset.sec)} 섹션을 읽은 세션 보기">세션 ${c.s} · ${c.n}회</button>`);
  });
  const pane = dz.pane ? dzPane(doc, sec, doc.toc || []) : '';
  if ($('#dz-pane')) $('#dz-pane').innerHTML = pane;
  const at = sec && [...art.querySelectorAll('[data-sec]')].find(h => h.dataset.sec === sec);
  // two frames on, after render() has put the old scroll position back
  if (dzScroll !== null) { const to = dzScroll && at || art; dzScroll = null; requestAnimationFrame(() => requestAnimationFrame(() => to.scrollIntoView({ block: 'start' }))); }
}

// The readers of a section (or of the whole document) as session rows; the sections a session read that the current
// table of contents no longer has are listed at the end of the document view.
const DZ_ROWS = 40;  // readers listed at most, newest first
function dzPane(doc, sec, toc) {
  const one = sec !== undefined && sec !== '' && (toc.some(s => s.id === sec) || (doc.refs || []).some(r => r.section === sec));
  const rows = one ? dzReaders(doc, sec) : Object.values(dzReaders(doc).reduce((o, r) => {
    const x = o[r.session] ||= { ...r, reads: 0, searches: 0, cover: null, secs: new Set() };
    x.reads += r.reads; x.searches += r.searches; x.secs.add(r.section);
    if (r.last > x.last) x.last = r.last;
    return o;
  }, {}));
  rows.sort((a, b) => (b.last || '').localeCompare(a.last || ''));
  const live = new Map(state.sessions.map(s => [s.path, s]));
  const item = r => {
    const s = live.get(r.path), tk = r.ticket ? `<span class="badge">티켓 ${esc(r.ticket)}</span>` : '';
    const kinds = [r.reads ? `<span class="chip" style="--c: var(--accent)">read${r.cover != null ? ' ' + Math.round(r.cover * 100) + '%' : ''}</span>` : '',
      r.searches ? `<span class="chip" style="--c: var(--s-write)">search ${r.searches}</span>` : ''].join('');
    return `<li><a class="dz-s" href="${r.path ? '#s=' + encodeURIComponent(r.path) : '#'}" title="${esc(`${r.session}${r.lines?.length ? '\n읽은 줄 ' + r.lines.map(([a, b]) => a === b ? a : a + '–' + b).join(', ') : ''}${r.exact ? '' : '\n(셸 명령에서 근사)'}`)}">
      <span class="dz-st"><b>${esc(r.title || r.session.slice(0, 8))}</b>${tk}${s ? pill(status(s), s) : ''}${r.parent ? '<span class="badge">서브에이전트</span>' : ''}</span>
      <span class="dz-k">${kinds}<span class="st">${r.reads + r.searches}회${r.secs ? ` · 섹션 ${r.secs.size}` : ''} · ${esc(ago(r.last))}</span></span></a></li>`;
  };
  const gone = [...new Set((doc.refs || []).map(r => r.section))].filter(x => x && !toc.some(s => s.id === x));
  return `<h3 class="dz-ph"><span>${one ? `「${esc(sec)}」 섹션을 읽은 세션` : '이 문서를 읽은 세션'} <span class="st">${rows.length}</span></span><button type="button" class="tgl" data-dz-hide aria-label="읽은 세션 숨기기">숨기기</button></h3>
    ${rows.length ? `<ul class="dz-ss">${rows.slice(0, DZ_ROWS).map(item).join('')}</ul>${rows.length > DZ_ROWS ? `<div class="st">최근 ${DZ_ROWS}개만 보입니다 (전체 ${rows.length})</div>` : ''}` : '<div class="st">읽은 세션이 없습니다.</div>'}
    ${one ? `<button type="button" class="act" data-dz-sec="">문서 전체 보기</button>` : `<div class="st dz-hint">섹션 제목의 배지를 누르면 그 섹션을 읽은 세션만 봅니다. 누르면 세션 상세로 갑니다.</div>`}
    ${!one && gone.length ? `<h3>현재 목차에 없는 섹션</h3><ul class="dz-gone">${gone.map(g => `<li><button type="button" class="tgl" data-dz-sec="${esc(g)}">${esc(g)}</button></li>`).join('')}</ul>` : ''}`;
}

document.addEventListener('click', e => {
  if (route().v !== 'designs') return;
  const pic = e.target.closest('.dz-doc img');
  if (pic && !pic.closest('a')) { dzZoom(pic, e); return; }  // a picture opens large (one inside a link stays a link)
  if (e.target.closest('[data-dz-fab]')) { dzMenu($('#dz-fab-menu').hidden); return; }
  const pb = e.target.closest('[data-dz-panel]');
  if (pb) { dzMenu(false); dzPanelSet(pb.dataset.dzPanel); return; }
  dzMenu(false);
  if (e.target.closest('[data-dz-close]') || e.target.id === 'dz-modal') { dzPanelSet(null); return; }  // 닫기, or the backdrop
  if (dzPanel && e.target.closest('.dz [data-fold] > summary')) { e.preventDefault(); return; }  // a tab's box stays open
  // picking a document closes the modal; picking a project opens it and comes back to its documents
  const pick = dzPanel && e.target.closest('.dz a[href^="#"]:not([data-dz-fold])');
  if (pick) dzPanel = pick.closest('#dz-projs') ? 'docs' : null;
  const f = e.target.closest('[data-dz-fold]');
  if (f) { e.preventDefault(); dz.tocShut = !dz.tocShut; dzSave(); render(); return; }
  if (e.target.closest('[data-dz-hide]')) { dz.pane = false; dzSave(); render(); return; }
  const b = e.target.closest('[data-dz-sec]');
  if (!b) return;
  if (!b.hasAttribute('data-dz-toc') && !dz.pane) { dz.pane = true; dzSave(); }  // a section badge brings the readers back
  const r = route(), key = r.key || dz.last?.[1], server = r.server || dz.last?.[0], cur = r.sec || '';
  const toc = b.hasAttribute('data-dz-toc');  // the table of contents picks and goes there; a badge toggles
  const sec = !toc && b.dataset.dzSec === cur ? '' : b.dataset.dzSec;  // the open section again lets it go
  if (toc) { dzScroll = sec; dzPanel = null; }
  else if (innerWidth <= 900 && sec && dz.pane) dzPanel = 'readers';  // a badge on a phone shows its readers
  history.replaceState(null, '', dzHash(server, key, sec));
  render();
});
// A picture in a document, large over the page: it fits the screen first; pressing it shows it at its own size (at
// least twice the fitted size, so a small picture still grows; scrolled to where it was pressed) and pressing again fits it back. 닫기, Esc or anywhere around the picture closes.
function dzZoom(img) {
  let d = $('#dz-zoom');
  if (!d) {
    document.body.insertAdjacentHTML('beforeend', `<dialog class="dz-zoom" id="dz-zoom" aria-label="그림 크게 보기">
      <button type="button" class="tgl dz-zx">닫기</button><div class="dz-zb"><img alt=""></div></dialog>`);
    d = $('#dz-zoom');
    d.addEventListener('click', e => {
      const z = e.target.closest('.dz-zb img');
      if (!z) { d.close(); return; }
      const box = d.querySelector('.dz-zb'), r = z.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      if (!d.classList.toggle('full')) { z.style.width = ''; return; }
      z.style.width = Math.round(Math.max(z.naturalWidth, r.width * 2)) + 'px';  // its own size, at least twice the fitted
      box.scrollLeft = z.offsetWidth * fx - box.clientWidth / 2;
      box.scrollTop = z.offsetHeight * fy - box.clientHeight / 2;
    });
    d.addEventListener('close', () => { d.querySelector('img').removeAttribute('src'); });
  }
  const z = d.querySelector('img');
  d.classList.remove('full'); z.style.width = '';
  z.src = img.currentSrc || img.src; z.alt = img.alt;
  d.showModal();
  d.querySelector('.dz-zx').focus({ focusVisible: false });
}
// the button's popover: 「문서 선택」 · 「읽은 세션」
function dzMenu(open) {
  const m = $('#dz-fab-menu');
  if (!m || m.hidden === !open) return;
  m.hidden = !open;
  $('#dz-fab .dz-fab-btn').setAttribute('aria-expanded', open);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') dzMenu(false); });
// Esc closes the modal natively; put the boxes back
document.addEventListener('close', e => { if (e.target.id === 'dz-modal' && dzPanel) dzPanelSet(null); }, true);
// 「읽은 세션 보기」 lives in the floating bar's filters, shown on this tab on a wide screen only
$('#dz-pane-chk').onchange = e => { dz.pane = e.target.checked; dzSave(); render(); };
document.addEventListener('input', e => {
  if (!e.target.classList?.contains('dz-q')) return;
  dz.q = e.target.value; dzSave();
  const r = route();
  dzFill(r.server || dz.last?.[0], r.key || dz.last?.[1], r.sec, null, null);
});

// A sidebar box opened or closed by hand on a wide screen stays so through reloads (redraws leave the boxes alone).
document.addEventListener('toggle', e => {
  const f = e.target;
  if (!f.matches?.('details[data-fold]') || f.dataset.fold === 'proj' || innerWidth <= 900 || dz.fold[f.dataset.fold] === f.open) return;
  dz.fold[f.dataset.fold] = f.open; dzSave();
}, true);

// Session detail: the design sections the session (and its subagents) read, per document.
function designRefsBox(d) {
  const rows = d.design_refs || [];
  if (!rows.length) return '';
  const docs = {};
  rows.forEach(x => (docs[x.doc] ||= []).push(x));
  const part = x => [x.reads ? `read${x.cover != null ? ' ' + Math.round(x.cover * 100) + '%' : ''}` : '', x.searches ? `search ${x.searches}` : '', `${x.reads + x.searches}회`].filter(Boolean).join(' · ');
  return `<details class="box" id="d-design" ${openState.design ?? true ? 'open' : ''}><summary><b>참고한 설계 섹션</b> <span class="st">문서 ${Object.keys(docs).length} · 섹션 ${rows.length}${rows.some(x => x.sub) ? ' · 서브에이전트 포함' : ''}</span></summary>
    <div class="dz-rd">${Object.entries(docs).map(([doc, xs]) => `<div><a href="${esc(dzHash(d.server, doc))}" title="${esc(dzName(doc))}"><b>${esc(dzTitle(doc, xs[0].doc_title))}</b></a> <span class="st">${esc([dzChap(xs[0].doc_ch, xs[0].doc_chapter), dzSlug(doc)].filter(Boolean).join(' · '))}</span>
      <ul>${xs.map(x => `<li><a href="${esc(dzHash(d.server, doc, x.section))}">${esc(x.section || '문서 전체')}</a> <span class="st">— ${esc(part(x))}${x.sub ? ' · 서브에이전트' : ''}</span></li>`).join('')}</ul></div>`).join('')}</div></details>`;
}

// Ticket graph node: the sections its sessions read, most read first ("§5 · §9"); the documents are in the tooltip, since a
// box is too narrow for them.
function ticketDesignBadge(p, n) {
  const rows = p.design_refs?.[n] || [];
  if (!rows.length) return '';
  const tip = rows.map(x => `${dzTitle(x.doc, x.doc_title)} — ${x.section} (세션 ${x.sessions} · ${x.count}회)`).join('\n');
  // the same number from two documents gets the document's title in front (cut short), so "§2 · §2" never shows
  const top = rows.slice(0, 3), twice = top.filter(x => top.some(y => y !== x && dzNo(y) === dzNo(x)));
  const lbl = x => (twice.includes(x) ? cut(dzTitle(x.doc, x.doc_title), 8) : '') + dzNo(x);
  return `<div class="tg-d" title="${esc('읽은 설계 섹션\n' + tip)}">${top.map(x => esc(lbl(x))).join(' · ')}${rows.length > 3 ? ` <span>+${rows.length - 3}</span>` : ''}</div>`;
}

// ---------- 홈 helpers ----------

// Data the snapshot does not carry, fetched once per change and kept: 「최근 볼트 문서」.
const hmFetch = {};
function hmData(key, fn, sig) {
  const c = hmFetch[key];
  if (c && c.sig === sig) return c.data;
  if (!c?.loading) {
    hmFetch[key] = { ...c, loading: true };
    fn().then(d => { hmFetch[key] = { sig, data: d }; }, () => { hmFetch[key] = { sig, data: null }; })
      .finally(() => { if (route().v === 'home') render(); });
  }
  return c?.data;
}

// 내 차례: what waits for a person — a 결정 버튼 question, a QA ticket at a user gate (반출 승인 with its worktree still
// there: without one there is nothing to approve, only a driver state left behind; 막힘), and an agent at an approval or
// report step of its plan (보고 ask). A 막힘 older than HM_STALE is a leftover, not today's work: it leaves the list (the
// 워크트리 tab still has it). Questions first, then the rest; the longest wait first within each.
const HM_STALE = 24 * 3600e3;
// A plan step that hands the turn to the person: the agent stops there for a go-ahead, not for its next instruction.
const HM_ASK = /승인|보고|컨펌|확인 요청|검토 요청|결정|피드백|선택/;
function hmMine() {
  const out = [], dec = state.decisions;
  const sessOf = q => state.all.find(s => s.decision?.id === q.id) || (q.session_id && state.all.find(s => s.kind === 'claude' && s.id === q.session_id));
  for (const q of dec?.pending || []) out.push({ kind: 'dec', at: q.created_at * 1000, q, s: sessOf(q) });
  for (const set of wtData.sets || []) if (!set.retired) for (const t of set.tickets) {
    const qa = t.qa;
    if (!qa || qa.ignored || jiraStage(t) === 'hold') continue;  // a ticket Jira has at 보류 is parked, not the user's turn
    const at = qa.at?.[qa.stage] ? new Date(qa.at[qa.stage]).getTime() : null;
    if (qa.blocked) { if (at && Date.now() - at < HM_STALE) out.push({ kind: 'blocked', at, t, set }); }
    else if (qa.stage === 'committed' && t.repos.length) out.push({ kind: 'approve', at: qa.at?.committed ? new Date(qa.at.committed).getTime() : null, t, set });
  }
  // an agent waiting for its next instruction (입력 대기) is not the user's to do, unless its plan stopped at a step that
  // asks for the person (hmAsk)
  for (const s of state.sessions) if (!s.parent && hmAsk(s)) out.push({ kind: 'ask', at: toDate(s.last_ts).getTime(), s });
  const order = { dec: 0, ask: 1, blocked: 2, approve: 3 };
  return out.sort((a, b) => order[a.kind] - order[b.kind] || (a.at || Infinity) - (b.at || Infinity));
}
// On the board: running, background or waiting, a pending question, a record in the last hour, or 응답 없음 for under
// six hours (a session stalled since yesterday is a leftover, not work in progress).
const hmRecent = s => { const st = status(s); return ['run', 'bg', 'wait'].includes(st) || s.decision || ageS(s.last_ts) < (st === 'stalled' ? 6 * 3600 : 3600); };

// An agent at a step of its plan that hands the turn to the person (보고 확인). One whose last turn handed a message to
// another agent (s.awaits: their terminals) waits for that agent while it is still at work, whatever its step says.
const hmAwaits = s => s.awaits?.length && state.all.some(x => x !== s && s.awaits.includes(x.orca_focus || x.own_handle) && ['run', 'bg'].includes(status(x)));
const hmAsk = s => !s.decision && status(s) === 'wait' && s.plan?.cur_text && s.plan.done < s.plan.total && HM_ASK.test(s.plan.cur_text) && !hmAwaits(s);

// ---------- 「홈」: one tile per screen — the office's 운영실 staff ----------
// Every screen on the bar has a tile on 홈 with a rough figure of what is there now, a small chart of it, and a click
// goes to it. In 캐릭터 모드 the same list (HUB) is the 운영실: each tile a staff member in a room furnished for the job
// (staffRoom), the figure in their bubble. A figure's tone: hot (something to look at) or bad (something stuck).
// A tile's size and place follow its weight (hubWeight): stuck first and largest, then what to look at, then the
// quiet ones, and a screen with nothing to show last and smallest.
// Charts, in the page's bar vocabulary: columns (hw-spark) with each column's value in its tooltip, a proportional
// state bar (pbar prop) with a legend, and meters (ctxbar). n: how many marks the tile's size holds.
const hubCols = (xs, cls = '') => xs.length ? `<div class="hw-spark hub-cols ${cls}">${xs.map(x => `<i class="${x.c || ''}" style="height:${Math.max(4, x.f * 100).toFixed(1)}%" title="${esc(x.t)}"></i>`).join('')}</div>` : '';
const hubSeg = parts => { const on = parts.filter(p => p.n);
  return on.length ? `<div class="pbar prop hub-seg">${on.map(p => `<i class="${p.c}" style="flex:${p.n}" title="${esc(`${p.l} ${p.n}`)}"></i>`).join('')}</div>
    <div class="wp-leg hub-leg">${on.map(p => `<span><i class="sw ${p.c}"></i> ${p.l} ${p.n}</span>`).join('')}</div>` : ''; };
const hubMeters = xs => xs.map(x => `<div class="hub-meter" title="${esc(x.t || '')}"><span class="hub-ml">${esc(x.l)}</span><span class="ctxbar"><div class="${x.c || ''}" style="width:${Math.min(100, Math.max(1, x.f * 100)).toFixed(1)}%"></div></span><span class="hub-mv">${esc(x.v)}</span></div>`).join('');
// A figure's origin (r.from): what the attention comes from — tickets, sessions, tests — named, at most three and the
// rest counted; shown on the tile, in the bubble and in its tooltip, so a badge says where it came from.
const hubFrom = (...gs) => gs.filter(([, xs]) => xs.length).map(([l, xs]) => `${l} ${xs.slice(0, 3).join(', ')}${xs.length > 3 ? ` 외 ${xs.length - 3}` : ''}`).join(' · ');
// A 내 차례 item's name: the session for a question or a report, the ticket for a 막힘 or an approval.
const hmName = x => x.t ? x.t.key : x.s ? cut(nameOf(x.s), 30) : x.q?.agent || '에이전트';
// 내 차례 (on 홈's tile; the 홈 tab's badge has only its 결정) by where each came from: the kind and the session or ticket
const HM_KIND = { dec: '결정', ask: '보고', blocked: '막힘', approve: '반출 승인' };
const hmFrom = (mine = hmMine()) => hubFrom(...Object.entries(HM_KIND).map(([k, l]) => [l, mine.filter(x => x.kind === k).map(hmName)]));
const HUB_N = { S: 6, M: 12, L: 18 };
const HUB_ROWS = { S: 2, M: 3, L: 6 };
// A screen stood on end (세로 방향, wider than 900): the tiles run two to a row (app.css), each tile lists a few more
// lines (hubRows, r.list) and 「최근 활동」 fills the screen below them (hubFeed).
const HUB_TALL = matchMedia('(orientation: portrait) and (min-width: 901px)');
HUB_TALL.addEventListener('change', () => { if (route().v === 'home') render(); });
const hubRows = z => HUB_ROWS[z] + (HUB_TALL.matches ? 2 : 0);
const HUB_LIST = 3;
const hubList = xs => xs.map(([l, v]) => `<div class="hub-sum"><b>${esc(l)}</b><span>${esc(v)}</span></div>`).join('');
// Today's cost from midnight per hour, over every session's 5-minute slots.
function hubCostHours() {
  const day0 = new Date().setHours(0, 0, 0, 0), hours = new Array(new Date().getHours() + 1).fill(0);
  for (const s of state.sessions) for (const [k, v] of Object.entries(s.slots || {})) { const t = +k * 300e3; if (t >= day0) hours[Math.floor((t - day0) / 3600e3)] += v[4]; }
  return hours;
}
// Sessions with a record in each hour since midnight, as columns.
function hubActiveHours() {
  const day0 = new Date().setHours(0, 0, 0, 0), hours = new Array(new Date().getHours() + 1).fill(0).map(() => new Set());
  for (const s of state.sessions) if (!s.parent) for (const k of Object.keys(s.slots || {})) { const t = +k * 300e3; if (t >= day0) hours[Math.floor((t - day0) / 3600e3)].add(s.path); }
  const max = Math.max(...hours.map(h => h.size), 1);
  return hubCols(hours.map((h, i) => ({ f: h.size / max, c: i === hours.length - 1 ? 'cur' : '', t: `${i}시 세션 ${h.size}` }))) + '<div class="hub-axis"><span>0시</span><span>시간대별 활동 세션</span><span>지금</span></div>';
}
let hubPjLoad = null;
const HUB = [
  { id: 'decide', name: '결정 대기', who: 'sera', staff: '비서', room: '비서실', hi: '결정할 일, 바로 정리해 드릴게요', hue: 200, wall: ['calendar', 'mail'], prop: 'cabinet', val: () => {
    const qs = state.decisions?.pending || [], n = qs.length, unread = (state.decisions?.inbox || []).filter(r => !r.read).length, ask = state.sessions.filter(s => !s.parent && hmAsk(s)).length;
    const ages = qs.map(q => ({ q, a: Date.now() / 1000 - q.created_at })), max = Math.max(...ages.map(x => x.a), 1);
    const mine = hmMine(), from = hubFrom(['결정', mine.filter(x => x.kind === 'dec').map(hmName)], ['보고', mine.filter(x => x.kind === 'ask').map(hmName)]);
    return { v: n ? `결정 ${n}` : '없음', sub: [n && `가장 오래 ${human(max)}`, ask && `보고 확인 ${ask}`, unread && `메일함 ${unread}`].filter(Boolean).join(' · ') || '기다리는 질문 없음', from, tone: n ? 'hot' : '', live: n + ask + unread > 0,
      chart: z => hubCols(ages.slice(0, HUB_N[z]).map(x => ({ f: x.a / max, c: 'cur', t: `${cut(x.q.questions?.[0]?.question || x.q.questions?.[0]?.header || '', 60)} · ${human(x.a)} 기다림` })), 'cap'),
      list: n => hubList([...ages].sort((x, y) => y.a - x.a).slice(0, n).map(x => [cut(x.q.questions?.[0]?.header || x.q.questions?.[0]?.question || '질문', 50), `${human(x.a)} 기다림`])) }; } },
  { id: 'agents', name: '에이전트', who: 'daichi', staff: '매니저', room: '관리실', hi: '에이전트들 상황 보고드리죠', hue: 220, wall: ['kanban', 'monitors'], prop: 'plant', val: () => {
    const ss = state.sessions.filter(s => !s.parent && hmRecent(s)), c = k => ss.filter(s => k.includes(status(s))).length, dev = state.flow?.items?.length || 0;
    return { v: `실행 ${c(['run', 'bg'])}`, sub: [`입력 대기 ${c(['wait'])}`, c(['stalled']) && `응답 없음 ${c(['stalled'])}`, dev && `흐름 이탈 ${dev}`].filter(Boolean).join(' · '),
      from: hubFrom(['응답 없음', ss.filter(s => status(s) === 'stalled').map(s => cut(nameOf(s), 30))]), tone: c(['stalled']) ? 'bad' : '', live: ss.length > 0,
      pie: [['run', 'var(--ok)'], ['bg', 'color-mix(in srgb, var(--ok) 50%, var(--muted))'], ['wait', 'var(--warn)'], ['stalled', 'var(--bad)']].map(([k, cl]) => ({ n: c([k]), c: cl }))
        .concat({ n: c(['idle', 'done']), c: 'var(--line)' }),
      chart: z => (z === 'L' ? hubActiveHours() : '') + hubSeg(['run', 'bg', 'wait', 'stalled'].map(k => ({ c: 'k-' + k, l: ST_LABEL[k], n: c([k]) })).concat({ c: 'k-idle', l: '그 밖', n: c(['idle', 'done']) })),
      // the ones to look at: 응답 없음 first, then 입력 대기, the longest quiet first
      list: n => hubList(ss.filter(s => ['stalled', 'wait'].includes(status(s))).sort((a, b) => (status(a) === 'stalled' ? 0 : 1) - (status(b) === 'stalled' ? 0 : 1) || (a.last_ts || '').localeCompare(b.last_ts || ''))
        .slice(0, n).map(s => [cut(nameOf(s), 50), `${ST_LABEL[status(s)]} · ${ago(s.last_ts)}`])) }; } },
  { id: 'worktrees', name: '워크트리 리뷰', who: 'mina', staff: 'QA 담당', room: 'QA실', hi: '리뷰할 워크트리 보여드릴게요', hue: 280, wall: ['pipeline', 'checklist'], prop: 'easel', val: () => {
    const sets = (wtData.sets || []).filter(x => !x.retired);  // an ended QA has nothing left in the pipeline
    if (!sets.length) return { v: '—', sub: wtData.sets?.length ? '진행 중인 QA 없음' : 'QA 묶음 없음' };
    // a ticket left at 커밋 완료 with no worktree is a driver state left behind, not one waiting for approval (as on 내 차례);
    // one Jira has at 보류 is parked, so none of the counts take it
    const ts = sets.flatMap(x => x.tickets).filter(t => t.qa && !t.qa.ignored && t.qa.stage !== 'cleaned' && !(t.qa.stage === 'committed' && !t.repos.length) && jiraStage(t) !== 'hold'), mine = hmMine();
    const stuck = t => t.qa.blocked && Date.now() - new Date(t.qa.at?.[t.qa.stage] || 0).getTime() < HM_STALE;  // a 막힘 over a day old counts at its stage
    const oks = mine.filter(x => x.kind === 'approve'), ok = oks.length;
    // the tickets still in the pipeline (정리 left out) by where they stand, a ring of them with its legend
    const g = [['막힘', 'var(--bad)', stuck], ['승인 대기', 'var(--warn)', t => t.qa.stage === 'committed'], ['작업 중', 'var(--ok)', t => ['analysis', 'implementing', 'reviewing', 'approved'].includes(t.qa.stage)],
      ['대기', 'var(--idle)', t => ['selected', 'worktree'].includes(t.qa.stage)], ['반출됨', 'var(--done)', t => t.qa.stage === 'delivered']];
    const left = new Set(ts), cnt = g.map(([l, c, f]) => { const xs = [...left].filter(f); xs.forEach(t => left.delete(t)); return { l, c, n: xs.length, xs }; });
    const bl = cnt[0].n, work = cnt[2].n;
    return { v: ok ? `반출 승인 ${ok}` : `작업 중 ${work}`, sub: [`진행 티켓 ${ts.length}`, bl && `막힘 ${bl}`].filter(Boolean).join(' · '),
      from: hubFrom(['막힘', cnt[0].xs.map(t => t.key)], ['승인', oks.map(x => x.t.key)], ['작업', ok || bl ? [] : cnt[2].xs.map(t => t.key)]), tone: bl ? 'bad' : ok ? 'hot' : '', live: work + ok + bl > 0, pie: cnt,
      chart: () => `<div class="hub-donut"><ds-donut segments="${cnt.map(x => `${x.n} ${x.c}`).join('; ')}" value="${ts.length}" caption="티켓"></ds-donut>
        <div class="hub-leg">${cnt.filter(x => x.n).map(x => `<span><i class="sw" style="background:${x.c}"></i> ${x.l} ${x.n}</span>`).join('')}</div></div>`,
      list: n => hubList(cnt.flatMap(x => x.xs.map(t => [t.key, `${x.l} · ${QA_ST[t.qa.stage] || t.qa.stage}`])).slice(0, n)) }; } },
  { id: 'tests', name: '테스트', who: 'toru', staff: '테스터', room: '시험실', hi: '테스트 결과 확인하실래요?', hue: 160, wall: ['flasks', 'checklist'], prop: 'lab', val: () => {
    const all = testItems(), live = all.filter(testLive).length, fin = all.filter(t => !testLive(t)).sort((a, b) => (a.finished_at || '').localeCompare(b.finished_at || ''));
    const bad = fin.filter(testFailed).length;
    const nm = t => cut(t.label || t.key, 30);
    return { v: live ? `실행 중 ${live}` : `실패 ${bad}`, sub: `24시간 실행 ${fin.length}${live ? ` · 실패 ${bad}` : ''}`,
      from: hubFrom(['실패', fin.filter(testFailed).reverse().map(nm)], ['실행', all.filter(testLive).map(nm)]), tone: bad ? 'bad' : live ? 'hot' : '', live: all.length > 0,
      pie: [{ n: fin.length - bad, c: 'var(--ok)' }, { n: bad, c: 'var(--bad)' }, { n: live, c: 'var(--accent)' }],
      chart: z => hubCols(fin.slice(-HUB_N[z]).map(t => { const f = testFailed(t); return { f: f ? 1 : .55, c: f ? 'bad' : 'ok', t: `${cut(t.label || t.key, 40)} · ${f ? `실패 ${t.failed || ''}` : TEST_END[testEnd(t)][1]} · ${ago(t.finished_at)}` }; }), 'cap'),
      list: n => hubList(fin.slice(-n).reverse().map(t => [nm(t), `${TEST_END[testEnd(t)][1]} · ${ago(t.finished_at)}`])) }; } },
  { id: 'compare', name: '비교 · 비용', who: 'midori', staff: '회계', room: '회계실', hi: '오늘 비용 정리해 뒀어요', hue: 45, wall: ['coins', 'clock'], prop: 'safe', val: () => {
    const hs = hubCostHours(), sum = hs.reduce((a, x) => a + x, 0), max = Math.max(...hs, 1e-9);
    return { v: usd(sum), sub: '오늘 0시부터', live: sum > 0,
      chart: () => hubCols(hs.map((x, i) => ({ f: x / max, c: i === hs.length - 1 ? 'cur' : '', t: `${i}시 ${usd(x)}` }))),
      // today's dearest sessions (their subagents' records count apart, as on 비교)
      list: n => { const day0 = new Date().setHours(0, 0, 0, 0);
        return hubList(state.sessions.filter(s => !s.parent).map(s => [s, Object.entries(s.slots || {}).reduce((a, [k, v]) => +k * 300e3 >= day0 ? a + v[4] : a, 0)])
          .filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map(([s, c]) => [cut(nameOf(s), 50), usd(c)])); } }; } },
  { id: 'usage', name: '플랜 사용량', who: 'gonta', staff: '관리인', room: '계기실', hi: '한도 계기판 보러 가요', hue: 190, wall: ['status', 'warning'], prop: 'rack', val: () => {
    const live = (state.plan_usage || []).filter(a => !a.stale && !a.note), lim = live.flatMap(a => (a.limits || []).filter(b => b.percent != null).map(b => ({ a, b })));
    const top = Math.max(-1, ...lim.map(x => x.b.percent));
    if (top < 0) return { v: '—', sub: '사용량 정보 없음' };
    const hi = lim.filter(x => x.b.percent === top)[0];
    return { v: `${top}%`, sub: `가장 높은 한도 · 계정 ${live.length}`, from: top >= 70 ? hubFrom(['한도', [`${(hi.a.email || '').split('@')[0]} · ${hi.b.name || ''}`]]) : '', tone: top >= 90 ? 'bad' : top >= 70 ? 'hot' : '', live: true,
      pie: [{ n: top, c: top >= 90 ? 'var(--bad)' : top >= 70 ? 'var(--warn)' : 'var(--accent)' }, { n: 100 - top, c: 'transparent' }],
      chart: z => hubMeters(lim.sort((x, y) => y.b.percent - x.b.percent).slice(0, hubRows(z)).map(({ a, b }) => ({ l: `${(a.email || '').split('@')[0]} · ${b.name || ''}`, f: b.percent / 100, v: `${b.percent}%`, c: b.percent >= 90 ? 'ctx-bad' : b.percent >= 70 ? 'ctx-warn' : '' }))) }; } },
  { id: 'talk', name: '상호작용', who: 'fumi', staff: '기록원', room: '기록실', hi: '누가 누구와 일했는지 적어 뒀어요', hue: 30, wall: ['timeline', 'clock'], prop: 'boxes', val: () => {
    const on = families().fams.filter(f => f.members.some(hmRecent)), ws = f => f.members.filter(m => m !== f.coord);
    return { v: `묶음 ${on.length}`, sub: `워커 ${on.reduce((a, f) => a + ws(f).length, 0)}명 · 최근 1시간`, live: on.length > 0,
      // in words: who leads each team and how its workers stand
      chart: z => on.slice(0, hubRows(z)).map(f => { const c = k => ws(f).filter(m => k.includes(status(m))).length;
        return `<div class="hub-sum"><b>${esc(cut(f.coord ? nameOf(f.coord) : '묶음', 40))}</b><span>워커 ${ws(f).length}${[['실행', ['run', 'bg']], ['대기', ['wait']], ['응답 없음', ['stalled']], ['완료', ['done']]].map(([l, k]) => c(k) ? ` · ${l} ${c(k)}` : '').join('')}</span></div>`; }).join('') }; } },
  { id: 'projects', name: '프로젝트', who: 'sho', staff: 'PM', room: 'PM실', hi: '프로젝트 진척 보러 가시죠', hue: 260, wall: ['gantt', 'calendar'], prop: 'easel', val: () => {
    if (!pjData) { hubPjLoad ||= api.projects().then(d => { pjData = d; }, () => { pjData = { enabled: false, projects: [] }; }).finally(() => { hubPjLoad = null; if (route().v === 'home') render(); }); return { v: '…', sub: '불러오는 중' }; }
    if (!pjData.enabled) return { v: '—', sub: '프로젝트 폴더 없음' };
    const ps = (pjData.projects || []).filter(p => !p.error && (p.ratio || 0) < 1);  // a finished project is not shown
    if (!ps.length) return { v: '없음', sub: '진행 중인 프로젝트 없음' };
    const avg = Math.round(ps.reduce((a, p) => a + (p.ratio || 0), 0) / ps.length * 100);
    return { v: `${ps.length}개`, sub: `진행 중 · 평균 ${avg}%`, live: true, pie: [{ n: avg, c: 'var(--accent)' }, { n: 100 - avg, c: 'transparent' }],
      chart: z => hubMeters(ps.slice(0, hubRows(z)).map(p => ({ l: p.name, f: p.ratio || 0, v: `${Math.round((p.ratio || 0) * 100)}%`, t: p.current?.name || '' }))) }; } },
  { id: 'designs', name: '설계문서', who: 'aki', staff: '설계자', room: '설계실', hi: '설계문서 펼쳐 볼까요?', hue: 210, wall: ['blueprint', 'poster'], prop: 'easel', val: () => {
    const d = hmData('design', () => api.designs(), state.design?.version ?? '');
    if (d === undefined) return { v: '…', sub: '불러오는 중' };
    if (!d?.enabled) return { v: '—', sub: '설계 폴더 없음' };
    const top = [...d.docs].filter(x => x.sessions).sort((a, b) => b.sessions - a.sessions);
    return { v: `${d.docs.length}개`, sub: `세션이 읽은 문서 ${top.length}`,
      // the most read documents, each a link straight to it on 설계문서
      chart: z => top.slice(0, { S: 3, M: 4, L: 7 }[z] + (HUB_TALL.matches ? 3 : 0)).map(x => `<a class="hub-doc" href="#dz=${encodeURIComponent(x.server + '|' + x.key)}"><span>${esc(cut(x.title || x.key.split('/').pop(), 44))}<small>${esc(x.key.split('/').slice(-2, -1)[0] || '')}</small></span><em>세션 ${x.sessions}</em></a>`).join('') }; } },
];
const hubVal = h => { try { return h.val() || { v: '—', sub: '' }; } catch (e) { return { v: '—', sub: e.message }; } };
// stuck 3, something to look at 2, something going on 1, nothing 0; the size follows
const hubWeight = r => r.tone === 'bad' ? 3 : r.tone === 'hot' ? 2 : r.live ? 1 : 0;
const HUB_SIZE = ['S', 'S', 'M', 'L'];
const hubTile = ({ h, r, w }) => { const z = HUB_SIZE[w];
  let g = '';
  try { g = (r.chart?.(z) || '') + (HUB_TALL.matches && r.list ? r.list(HUB_LIST) : ''); } catch {}
  return `<section class="hw ${z} hub${w ? '' : ' quiet'}" data-go="#${h.id}"><h3><span class="hw-name">${h.name}</span><span class="hw-note">${h.staff}</span><a class="hw-more" href="#${h.id}" aria-label="${h.name} 화면으로">→</a></h3>
    <div class="hw-body"><div class="hw-big${r.tone ? ' ' + r.tone : ''}">${esc(r.v)}</div><div class="st">${esc(r.sub)}</div>${r.from ? `<div class="st hw-from" title="${esc(r.from)}">← ${esc(r.from)}</div>` : ''}${g ? `<div class="hub-chart">${g}</div>` : ''}</div></section>`; };
// the tiles in weight order (the list's own order within a weight)
const hubOrder = () => HUB.map((h, i) => { const r = hubVal(h); return { h, r, w: hubWeight(r), i }; }).sort((a, b) => b.w - a.w || a.i - b.i);

function renderHome() {
  needReviews();
  const mine = hmMine(), from = hmFrom(mine);  // the tab's badge, and where it came from
  $('#view').innerHTML = `<div class="sec-h hm-h"><h2>홈</h2><span>${srvOn().length > 1 ? `서버 ${srvOn().length} · ` : ''}${hhmm(new Date().toISOString())} 갱신</span>${mine.length ? `<span class="hm-todo" title="${esc(from)}">내 차례 <b>${mine.length}</b> ← ${esc(from)}</span>` : ''}</div>
    <div class="hm-grid hub-grid">${hubOrder().map(hubTile).join('')}</div>${HUB_TALL.matches ? hubFeed() : ''}`;
  $('#view').querySelectorAll('[data-go]').forEach(t => t.onclick = e => { if (!e.target.closest('a')) location.hash = t.dataset.go; });
  hubFeedFit();
}
// 「최근 활동」: what happened on every screen in the last day, newest first — a session's last record (its state and
// plan step), a session starting, a test run ending, a question asked, a QA ticket reaching a stage, a message between
// agents. The card reaches the bottom of the screen and scrolls inside.
const HUB_FEED_N = 80;
function hubEvents() {
  if (!talk.busy && Date.now() - talk.at > 60e3) loadTalk().then(() => { if (route().v === 'home' && HUB_TALL.matches) render(); });
  const now = Date.now(), ev = [], add = (at, t, k, go) => { if (at && now - at < 24 * 3600e3 && at < now + 60e3) ev.push({ at, t, k, go }); };
  for (const s of state.sessions) if (!s.parent) {
    const st = status(s), step = s.plan?.cur_text && s.plan.done < s.plan.total ? ` · ${s.plan.cur_text}` : '';
    add(msOf(s.last_ts), `${nameOf(s)} — ${ST_LABEL[st] || st}${step}`, '에이전트', 'agents');
    add(msOf(s.started), `${nameOf(s)} 시작`, '에이전트', 'agents');
  }
  for (const t of testItems()) { const nm = t.label || t.key;
    if (testLive(t)) add(msOf(t.started_at), `${nm} 실행 시작`, '테스트', 'tests');
    else add(msOf(t.finished_at), `${nm} ${testFailed(t) ? `실패${t.failed ? ' ' + t.failed : ''}` : TEST_END[testEnd(t)][1]}`, '테스트', 'tests'); }
  for (const q of state.decisions?.pending || []) add(q.created_at * 1000, `결정 질문 — ${q.questions?.[0]?.header || q.questions?.[0]?.question || ''}`, '결정 대기', 'decide');
  for (const set of wtData.sets || []) for (const t of set.tickets) for (const [k, at] of Object.entries(t.qa?.at || {})) add(new Date(at).getTime(), `${t.key} ${QA_ST[k] || k}`, '워크트리 리뷰', 'worktrees');
  for (const m of talk.data?.messages || []) if (talk.types.has(m.type) && m.created_at)
    add(msOf(m.created_at), `${talkEnd(m.from_term, m.from_kind, m.from, m).name} → ${talkEnd(m.to_term, m.to_kind, m.to, m).name} · ${TALK_TYPES[m.type]?.[0] || m.type}${m.subject ? ' · ' + m.subject : ''}`, '상호작용', 'talk');
  return ev.sort((a, b) => b.at - a.at).slice(0, HUB_FEED_N);
}
const hubEvTime = e => new Date(e.at).toTimeString().slice(0, 5);
function hubFeed() {
  const rows = hubEvents();
  return `<section class="hw hm-feed"><h3><span class="hw-name">최근 활동</span><span class="hw-note">모든 화면 · 24시간 · 시간순</span></h3>
    <div class="hw-body">${rows.map(e => `<a class="hm-ev" href="#${e.go}"><time>${hubEvTime(e)}</time><span>${esc(e.t)}</span><em>${e.k}</em></a>`).join('') || '<div class="st">지난 24시간 동안 기록 없음</div>'}</div></section>`;
}
// the card runs from where it starts to the bottom of the screen, above the bar (main's bottom padding)
function hubFeedFit() {
  const f = $('#view .hm-feed');
  if (!f) return;
  const top = f.getBoundingClientRect().top + scrollY, pad = parseFloat(getComputedStyle($('main')).paddingBottom) || 0;
  f.style.height = Math.max(280, innerHeight - top - pad) + 'px';
}

function connect() {
  const last = {};
  let wasLive = false;
  api.events({
    version: v => { const i = v.indexOf(':'), id = v.slice(0, i); if (last[id] !== v) { last[id] = v; pump(); } },
    // a server's projects changed: drop what was fetched and redraw the projects view (an open note stays as it is)
    projects: () => { pjData = null; pjFull = {}; if (['projects', 'home'].includes(route().v)) render(); },
    change: () => {
      renderConn();
      // which servers are on and connected decides where projects come from: refetch them when that changes
      const srcKey = srvOn().map(x => `${x.id}${x.live ? '+' : '-'}`).join(',');
      if (srcKey !== pjSrcKey) { pjSrcKey = srcKey; pjData = null; pjFull = {}; if (route().v === 'projects') render(); }
      const live = srvOn().some(x => x.live);
      if (live && !wasLive) checkBuild();
      wasLive = live;
    },
  });
}
connect();
setInterval(() => { if (state && !document.hidden && (['agents', 'talk', 'tests', 'usage'].includes(route().v) || onlyLive && route().v === 'compare')) renderWhenIdle(); }, 15000); // keep "n분 전" fresh; let the 「실행 중만」 grace expire
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => {
  if (route().v === 'session' && detail) renderSession();
  if (route().v === 'projects' && pj.view === 'timeline') render();  // 자동 orientation follows the window's shape
  if (route().v === 'home') hubFeedFit();
}, 200); });
