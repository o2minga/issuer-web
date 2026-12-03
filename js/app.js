import { api, session } from './api.js?v=s29';
import { CONFIG } from './config.js';
import { sim, resetDemo, removeProject } from './mock.js?v=s29';
import { esc, won, qty, dt, day, group, isDigits, rateToPct, pctToRate, isPct, toIsoKst } from './util.js';

const app = document.getElementById('app');
const state = { company: null, me: null, simMin: false, eventPage: 0 };

/* ---------- 공통 ---------- */
const ST = {
  company: { SUBMITTED: ['등록 대기', 'warn'], PENDING: ['등록 대기', 'warn'], APPROVED: ['승인', 'ok'], REJECTED: ['반려', 'red'] },
  review: { NONE: ['미신청', 'gray'], RECEIVED: ['접수', 'blue'], UNDER_REVIEW: ['검토 중', 'blue'], SUPPLEMENT_REQUIRED: ['보완 요청', 'warn'], APPROVED: ['승인', 'ok'], REJECTED: ['반려', 'red'], SUBMITTED: ['제출', 'blue'] },
  application: { SUBMITTED: ['신청 완료', 'blue'], UNDER_REVIEW: ['검토 중', 'blue'], APPROVED: ['승인', 'ok'], REJECTED: ['반려', 'red'] },
  contract: { PROPOSED: ['계약안 제시', 'blue'], ACCEPTED: ['체결', 'ok'], SUPERSEDED: ['새 버전으로 대체', 'gray'] },
  offering: { DRAFT: ['준비', 'gray'], FILING_PENDING: ['신고 대기', 'gray'], FILING_APPROVED: ['신고 승인', 'gray'], PUBLISHED: ['공모 공개', 'blue'], OPEN: ['청약 진행', 'blue'], CLOSED: ['마감', 'warn'], ALLOCATED: ['배정 완료', 'ok'], PAYMENT_CONFIRMED: ['납입 확정', 'ok'], COMPLETED: ['공모 완료', 'ok'], CANCELLED: ['모집 취소', 'red'] },
  allocation: { PENDING: ['대기', 'gray'], PROCESSING: ['처리 중', 'blue'], CONFIRMED: ['모집 성립', 'ok'], FAILED: ['모집 취소', 'red'] },
  security: { PREPARING: ['준비', 'gray'], READY_FOR_ISSUANCE: ['발행 준비 완료', 'blue'], ISSUING: ['발행 중', 'blue'], ISSUED: ['발행 완료', 'ok'], CLOSING: ['종료 대기', 'warn'], REDEEMING: ['권리 소멸 중', 'warn'], EXTINGUISHED: ['종료', 'gray'], CANCELLED: ['발행 취소', 'red'] },
  trading: { NOT_OPEN: ['거래 전', 'gray'], OPEN: ['거래 가능', 'ok'], SUSPENDED: ['거래 정지', 'red'], CLOSED: ['거래 종료', 'gray'] },
  round: { PENDING: ['준비', 'gray'], CALCULATED: ['산정 완료', 'blue'], CONFIRMED: ['분배 확정', 'blue'], PAYING: ['지급 처리 중', 'warn'], COMPLETED: ['지급 완료', 'ok'], ON_HOLD: ['보류', 'red'] },
  valuation: { COMPLETED: ['평가 완료', 'ok'], PUBLISHED: ['평가 완료', 'ok'], DRAFT: ['작성 중', 'gray'] },
  report: { DRAFT: ['작성 중', 'gray'], SUBMITTED: ['검토 중', 'blue'], UNDER_REVIEW: ['검토 중', 'blue'], APPROVED: ['확정', 'ok'], REJECTED: ['반려', 'red'] },
  closure: { PREPARING: ['종료 대기', 'warn'], BLOCKED: ['미결 해소 대기', 'warn'], PAUSING: ['거래 정지 중', 'blue'], WAITING_APPROVAL: ['승인 대기', 'blue'], REDEEMING: ['권리 소멸 중', 'blue'], RECONCILING: ['최종 대사 중', 'blue'], COMPLETED: ['종료 확정', 'ok'], FAILED: ['처리 실패', 'red'] },
  recon: { NONE: ['대기', 'gray'], PENDING: ['대사 대기', 'warn'], APPLYING: ['반영 중', 'blue'], APPLIED: ['일치', 'ok'], FAILED: ['반영 실패', 'red'], MISMATCH: ['불일치', 'red'] },
  step: { REQUESTED: ['요청', 'blue'], PROCESSING: ['처리 중', 'blue'], WAITING_APPROVAL: ['승인 대기', 'blue'], RECONCILING: ['대사 중', 'blue'], APPROVED: ['승인', 'ok'], FAILED: ['실패', 'red'], ON_HOLD: ['보류', 'red'], RECORDED: ['기재 완료', 'ok'], APPLIED: ['일치', 'ok'], MISMATCH: ['불일치', 'red'], COMPLETED: ['발행 확정', 'ok'], PENDING: ['대기', 'warn'], PAID: ['지급 완료', 'ok'] },
};
const badge = (map, key) => {
  const [label, color] = ST[map]?.[key] ?? [key ?? '-', 'gray'];
  return `<span class="badge ${color}">${esc(label)}</span>`;
};
const kv = (rows) => `<dl class="kv">${rows.map(([k, v, c]) => `<dt>${k}</dt><dd class="${c ?? ''}">${v}</dd>`).join('')}</dl>`;
const metric = (label, value) => `<div class="metric"><span>${label}</span><b>${value}</b></div>`;
const empty = (title, msg) => `<div class="empty"><b>${esc(title)}</b>${esc(msg)}</div>`;
const waiting = (what) => `<div class="card">${empty(`${what} 정보가 아직 없습니다`, '증권사 처리가 끝나면 이곳에 표시됩니다.')}</div>`;
const skeleton = '<div class="skeleton"></div><div class="spacer"></div><div class="skeleton"></div>';

function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), 3800);
}

function fail(e) {
  if (e?.status === 401 && location.hash !== '#/login') {
    session.clear();
    state.company = null;
    state.me = null;
    sessionStorage.setItem('issuer.next', location.hash);
    toast('로그인이 만료되었습니다. 다시 로그인해 주세요.', 'error');
    location.hash = '#/login';
    return;
  }
  toast(e?.message ?? '알 수 없는 오류가 발생했습니다.', 'error');
}

async function locked(btn, fn) {
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = '처리 중…';
  try {
    return await fn();
  } catch (e) {
    fail(e);
  } finally {
    if (btn.isConnected) {
      btn.disabled = false;
      btn.textContent = label;
    }
  }
}

async function tryGet(path) {
  try {
    return { data: await api.get(path) };
  } catch (e) {
    if (e.status === 404) return { missing: e };
    throw e;
  }
}

const UNIT_PRICE = 10000; // 좌당 발행 단가(원)
const DOC_TYPES = { BUSINESS_PLAN: '사업계획서', INVESTMENT_PLAN: '투자계획서', ETC: '기타 증빙' };
const REPORT_DOC_TYPES = { SALES_PROOF: '매출 증빙', COST_PROOF: '비용 증빙', ETC: '기타 증빙' };
const ALLOWED_EXT = ['pdf', 'png', 'jpg', 'jpeg', 'xlsx', 'docx'];

function checkFile(file) {
  if (!file) return '파일을 선택해 주세요.';
  const ext = file.name.split('.').pop().toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) return `허용 형식: ${ALLOWED_EXT.join(', ')}`;
  if (file.size > 10 * 1024 * 1024) return '파일은 10MB 이하여야 합니다.';
  return null;
}

/* ---------- 레이아웃 ---------- */
const SI = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const SIDE_ICONS = {
  home: SI('<path d="M4 11.2L12 4l8 7.2"/><path d="M6 10v9.5h4.5v-5.5h3v5.5H18V10"/>'),
  trend: SI('<path d="M4 4v16h16"/><path d="M7.5 15l3.5-4 3 2.5 4.5-6"/><path d="M15.5 7.5H18.5V10.5"/>'),
  doc: SI('<path d="M7 3.5h7.2L19 8.3V20a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/><path d="M14 3.7V8.5h4.8"/><path d="M9.5 13h5M9.5 16.5h5"/>'),
  chart: SI('<path d="M4 4v16h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>'),
  shield: SI('<path d="M12 3.5l7 2.8v5.4c0 4.3-2.9 7.6-7 9.3-4.1-1.7-7-5-7-9.3V6.3l7-2.8z"/><path d="M9 12.2l2.2 2.2 4-4.4"/>'),
  coin: SI('<circle cx="12" cy="12" r="8.5"/><path d="M8.5 9l3.5 4 3.5-4M8.5 13.2h7M12 13v3.5M8.5 11.2h7"/>'),
  swap: SI('<path d="M5 8.5h13.5M15 5l3.5 3.5L15 12"/><path d="M19 15.5H5.5M9 12l-3.5 3.5L9 19"/>'),
  leaf: SI('<path d="M5 19c0-7.5 4.5-13 14-14 0 9.5-5.5 14-13 14"/><path d="M5 19c2-4 5-7 9-9"/>'),
  lock: SI('<rect x="5" y="10.5" width="14" height="9.5" rx="1.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><path d="M12 14.5v2"/>'),
};
function sidebar() {
  const pid = state.nav?.pid ?? state.projects?.[0]?.projectId ?? null;
  const tab = state.nav?.tab ?? null;
  const item = (label, href, on, icon) => (href
    ? `<a class="ap-item ${on ? 'on' : ''}" href="${href}"><i>${icon}</i><span>${label}</span></a>`
    : `<span class="ap-item off" title="사업을 먼저 등록해 주세요"><i>${icon}</i><span>${label}</span></span>`);
  const hs = location.hash;
  const exSel = hs.indexOf('#/live/') === 0 ? 'ex:live' : hs.indexOf('#/history/pilot') === 0 ? 'ex:pilot' : null;
  // 예시 사업(WattON Charge / Pilot)은 실제 사업 번호가 없으므로, 메뉴를 그 사업의 화면으로만 연결한다
  const VMENU = {
    'ex:live': { overview: '#/live/home', distribution: '#/live/report', trading: '#/live/charge', custody: '#/live/status', profit: '#/live/profit', payout: '#/live/payout', closure: '#/live/closure' },
    'ex:pilot': { overview: '#/history/pilot', custody: '#/history/pilot/custody', distribution: '#/history/pilot/report', profit: '#/history/pilot/profit', payout: '#/history/pilot/payout', closure: '#/history/pilot' },
  };
  // 같은 화면을 가리키는 메뉴(실적 제출 / 이익 분배 / 지급 결과 등)가 여러 개여도 하나만 선택 표시한다
  const ORDER = [['overview', '사업 현황'], ['distribution', '실적 제출 및 검토 결과'], ['trading', '증권 및 시장 현황'], ['custody', '증권 관리 결과'], ['profit', '이익 분배'], ['payout', '지급 결과'], ['closure', '사업 종료']];
  const stored = sessionStorage.getItem('issuer.menu');
  const pick = (keys) => { const ls = ORDER.filter(([k]) => keys.includes(k)).map((x) => x[1]); return ls.includes(stored) ? stored : ls[0]; };
  const chosen = exSel ? pick(Object.keys(VMENU[exSel]).filter((k) => VMENU[exSel][k] === hs)) : pick(tab ? [tab] : []);
  const pl = (k, label, icon) => {
    if (exSel) {
      const h = VMENU[exSel][k];
      return h ? `<a class="ap-item ${hs === h && label === chosen ? 'on' : ''}" href="${h}" data-menu="${label}"><i>${icon}</i><span>${label}</span></a>`
        : `<a class="ap-item" href="${exSel === 'ex:pilot' ? '#/history/pilot' : '#/live/home'}"><i>${icon}</i><span>${label}</span></a>`;
    }
    return pid ? `<a class="ap-item ${tab === k && label === chosen ? 'on' : ''}" href="#/projects/${pid}/${k}" data-menu="${label}"><i>${icon}</i><span>${label}</span></a>`
      : `<span class="ap-item off" title="사업을 먼저 등록해 주세요"><i>${icon}</i><span>${label}</span></span>`;
  };
  const all = state.projects ?? [];
  const liveP = all.filter((x) => ['ISSUED', 'CLOSING', 'REDEEMING'].includes(x.lifecycleStatus));
  const doneP = all.filter((x) => x.lifecycleStatus === 'EXTINGUISHED');
  const prepP = all.filter((x) => !['ISSUED', 'CLOSING', 'REDEEMING', 'EXTINGUISHED'].includes(x.lifecycleStatus));
  const items = [
    { g: '진행 중인 사업', c: 'live', list: [...liveP.map((x) => [String(x.projectId), x.name]), ['ex:live', 'WattON Charge 1.0']] },
    { g: '준비 중인 사업', c: 'prep', list: prepP.map((x) => [String(x.projectId), x.name]) },
    { g: '함께해 온 사업', c: 'done', list: [...doneP.map((x) => [String(x.projectId), x.name]), ['ex:pilot', 'WattON Pilot 0.9']] },
  ];
  const curVal = exSel || (pid != null ? String(pid) : '');
  let curName = '등록된 사업 없음';
  items.forEach((g) => g.list.forEach(([v, n]) => { if (v === curVal) curName = n; }));
  const menu = items.filter((g) => g.list.length).map((g) => `<div class="ps-group ${g.c}"><p><i></i>${g.g}<em>${g.list.length}</em></p>${g.list.map(([v, n]) => `<button type="button" class="ps-opt ${v === curVal ? 'on' : ''}" role="option" aria-selected="${v === curVal}" data-ps-val="${esc(v)}"><span>${esc(n)}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`).join('')}</div>`).join('');
  const opts = `<div class="ps" data-ps><button type="button" class="ps-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="사업 선택"><span>${esc(curName)}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="ps-menu" role="listbox" hidden>${menu}</div></div>`;
  return `<aside class="ap-side" aria-label="사업 메뉴">
    <a class="ap-back" href="#/">‹&nbsp;&nbsp;우리 기업의 성장</a>
    ${opts}
    ${item('프로젝트 홈', '#/', hs === '#/' || hs === '' || hs.indexOf('#/prep/') === 0, SIDE_ICONS.home)}
    <p class="ap-group">사업 관리</p>
    ${pl('overview', '사업 현황', SIDE_ICONS.trend)}${pl('distribution', '실적 제출 및 검토 결과', SIDE_ICONS.doc)}
    <p class="ap-group">증권 관리</p>
    ${pl('trading', '증권 및 시장 현황', SIDE_ICONS.chart)}${pl('custody', '증권 관리 결과', SIDE_ICONS.shield)}
    <p class="ap-group">분배 및 종료</p>
    ${pl('profit', '이익 분배', SIDE_ICONS.coin)}${pl('payout', '지급 결과', SIDE_ICONS.swap)}${pl('closure', '사업 종료', SIDE_ICONS.leaf)}
    <div class="ap-partner"><b>함께하는 금융 파트너</b><span>금융 업무가<br>궁금하신가요?</span><a class="ap-partner-btn" href="#/support">전담 지원 안내</a></div>
    <div class="ap-brand"><b>우리투자증권</b><span>우리의 내일을 함께 만드는 금융</span></div>
  </aside>`;
}

function layout(active, inner) {
  state.active = active;
  const nav = [['#/projects', '탐색', 'projects'], ['#/projects/new', '조달', 'new'], ['#/', '성장', 'home'], [null, '고객사례', ''], [null, '도움말', '']];
  const name = state.company?.name ?? '';
  return `
  <header class="ap-header"><div class="ap-header-in">
    <div class="ap-brandbar"><button class="ap-toggle" data-act="side-toggle" aria-label="사이드바 열기/닫기" aria-expanded="${localStorage.getItem('issuer.side') !== 'closed'}"><span></span><span></span><span></span></button>
    <a class="lp-logo" href="#/" aria-label="우리투자증권"><img src="img/logo-woori.png" alt="우리투자증권"></a></div>
    <nav class="ap-nav" aria-label="메인 메뉴">
      <span class="ap-user"><i>${esc(name.replace(/^\(주\)/, '').charAt(0) || 'W')}</i>${esc(name)} 대표님 <em>✦</em></span>
      <button class="ap-logout" data-act="logout">로그아웃</button></nav>
  </div></header>
  <div class="ap-body ${localStorage.getItem('issuer.side') === 'closed' ? 'ap-collapsed' : ''}">
    ${sidebar()}
    <div class="ap-col"><main id="main">${inner}</main>
    <footer class="ap-foot"><span>© 1ST WON · 우리투자증권</span></footer></div>
  </div>
  ${simPanel()}`;
}

function simPanel() {
  // 증권사 시뮬레이터 패널은 기본 숨김. 주소 뒤에 ?sim 을 붙이면 표시됩니다 (예: http://127.0.0.1:3101/?sim#/)
  if (!new URLSearchParams(location.search).has('sim')) return '';
  if (!CONFIG.mock) return '';
  const s = sim.status();
  const pct = s.hasProject ? Math.round((s.index / s.total) * 100) : 0;
  let body;
  if (!s.hasProject) {
    body = '<p class="muted">사업을 등록하면 증권사 처리 단계를 시뮬레이션할 수 있습니다.</p>';
  } else if (s.done) {
    body = '<p><b>모든 단계가 끝났습니다.</b></p>';
  } else {
    body = `<div>다음 증권사 처리 <b>(${s.index + 1}/${s.total})</b></div><div>${esc(s.label)}</div>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <button class="btn primary" data-act="sim-next" ${s.ready ? '' : 'disabled'}>증권사 처리 진행</button>
      ${s.hint ? `<small>⏳ ${esc(s.hint)}</small>` : ''}
      ${s.canRejectReport ? '<button class="btn" data-act="sim-reject">실적 반려로 진행 (예외 시나리오)</button>' : ''}
      ${s.canRequestSupplement ? '<button class="btn" data-act="sim-supplement">보완 요청으로 진행 (예외 시나리오)</button>' : ''}`;
  }
  return `<aside class="sim ${state.simMin ? 'min' : ''}" aria-label="증권사 시뮬레이터">
    <div class="sim-head" data-act="sim-toggle"><b>증권사 웹 시뮬레이터 (데모)</b><span>${state.simMin ? '▲' : '▼'}</span></div>
    <div class="sim-body">${body}<div class="row" style="margin-top:12px"><button class="btn sm" data-act="sim-reset" style="flex:1;margin-top:0">예시 사업으로 초기화</button><button class="btn sm" data-act="sim-clear" style="flex:1;margin-top:0">빈 상태로 초기화</button></div>
    <small>실제 연동 시 이 단계들은 증권사 웹이 처리합니다.</small></div></aside>`;
}

/* ---------- 라우터 ---------- */
async function route() {
  const hash = location.hash || '#/';
  document.documentElement.classList.remove('lp-snap');
  state.nav = null;
  if (hash.startsWith('#/login')) return loginView();
  if (hash === '#/welcome' || (hash === '#/' && !session.valid())) {
    if (session.valid()) {
      location.hash = '#/';
      return;
    }
    return landingView();
  }
  if (!session.valid()) {
    session.clear();
    state.company = null;
    sessionStorage.setItem('issuer.next', hash);
    location.hash = '#/login';
    return;
  }
  try {
    // 세션 시작 시 현재 사용자(권한·상태)를 서버 기준으로 다시 확인한다. 401 은 fail() 이 로그인으로 보낸다
    if (!state.me) {
      try { state.me = await api.get('/issuer/auth/me'); } catch (e) {
        if (e.status === 403) { // 비활성·권한 없는 계정: 세션을 끊고 안내한다
          session.clear();
          toast('이용할 수 없는 계정입니다. 담당자에게 문의해 주세요.', 'error');
          location.hash = '#/login';
          return;
        }
        throw e;
      }
    }
    if (!state.company) state.company = await api.get('/issuer/me/company');
    // 사이드바 사업 선택 목록: 새로고침·직접 진입 시에도 항상 채워 둔다
    if (!state.projects) state.projects = (await api.get('/issuer/projects?page=0&size=20')).items;
    let m;
    if (hash === '#/' || hash === '') await homeView();
    else if (hash === '#/history/pilot') historyView();
    else if (hash === '#/history/pilot/record') historyRecordView();
    else if ((m = hash.match(/^#\/history\/pilot\/(report|profit|payout)$/))) pilotSection(m[1]);
    else if (hash === '#/live/charge') liveHomeView();
    else if (hash === '#/live/home') liveDashView();
    else if ((m = hash.match(/^#\/live\/(report|profit|payout|closure)$/))) liveWaitView(m[1]);
    else if (hash === '#/live/status') csLive('live');
    else if (hash === '#/history/pilot/custody') csLive('pilot');
    else if (hash === '#/live/info') liveInfoView();
    else if ((m = hash.match(/^#\/notices(?:\/(\d+))?$/))) noticesView(m[1]);
    else if (hash === '#/support') supportView();
    else if ((m = hash.match(/^#\/prep\/([\w-]+)$/))) await prepView(m[1]);
    else if (hash === '#/projects') await projectsView();
    else if (hash === '#/projects/new') newProjectView();
    else if ((m = hash.match(/^#\/projects\/([\w-]+)(?:\/(\w+))?$/))) await detailView(m[1], m[2] ?? 'overview');
    else location.hash = '#/';
  } catch (e) {
    fail(e);
  }
}
window.addEventListener('hashchange', route);

const go = (h) => {
  if (location.hash === h) route();
  else location.hash = h;
};

/* ---------- 로그인 전 메인 ---------- */
function landingView() {
  const nav = [['explore', '탐색'], ['funding', '조달'], ['growth', '성장'], ['cases', '고객사례'], ['help', '도움말']];
  const cases = [
    ['앨범 제작', '제작·홍보 비용', '앨범별 약정 수익'],
    ['신제품 출시', '초도 생산·판매 비용', '제품별 매출·비용'],
    ['게임 출시', '개발·출시 비용', '타이틀별 매출·비용'],
  ];
  const steps = [
    ['사업 등록·서류 제출', '사업 내용과 자금 사용 계획, 증빙서류를 제출합니다.'],
    ['심사·가치평가', '증권사가 사업을 심사하고 모의 가치평가를 진행합니다.'],
    ['발행 신청·계약', '발행을 신청하고 투자계약안을 확인해 체결에 동의합니다.'],
    ['공모·발행·조달금', '청약과 배정을 거쳐 증권이 발행되고 조달금이 지급됩니다.'],
  ];
  const growth = [
    ['실적 제출', '분배 기간의 매출·비용과 진행 현황을 증빙과 함께 제출합니다.'],
    ['이익 분배', '확정된 실적에 따라 계약상 분배금을 확인하고 지급을 요청합니다.'],
    ['종료·정산', '최종 정산과 권리 소멸까지 처리 결과를 확인합니다.'],
  ];
  const faq = [
    ['투자계약증권이 무엇인가요?', '특정 공동사업의 결과에 따라 손익을 배분받는 계약상 권리가 표시된 증권입니다. 코인이 아니라 증권이며, 증권사가 모집 주선과 고객계좌 관리를 맡습니다.'],
    ['목표 금액보다 적게 모이면 어떻게 되나요?', '이 상품은 최소 성립 비율이 100%입니다. 목표 10,000좌에 못 미치면 발행하지 않고 모집을 취소하며, 받은 금액은 전액 환불합니다.'],
    ['투자자 정보를 볼 수 있나요?', '발행인에게는 개별 투자자의 식별정보가 제공되지 않습니다. 모집·보유·유통 현황은 집계된 결과만 확인할 수 있습니다.'],
    ['원금과 수익이 보장되나요?', '보장되지 않습니다. 투자자는 사업 성과에 따른 계약상 분배를 받으며, 분배금은 투자금보다 적거나 0원일 수 있습니다.'],
  ];
  app.innerHTML = `
  <div class="lp">
    <svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="creamMul" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0.961 0 0 0 0  0 0.961 0 0 0  0 0 0.949 0 0  0 0 0 1 0"/></filter></svg>
    <header class="lp-header"><div class="lp-header-in">
      <a class="lp-logo" href="#/welcome" aria-label="우리투자증권"><img src="img/logo-woori.png" alt="우리투자증권"></a>
      <nav class="lp-nav" aria-label="메인 메뉴"><a class="lp-login" href="#/login">로그인</a></nav>
    </div></header>

    <main id="main">
      <section class="lp-hero" id="hero">
        <img class="lp-wm" src="assets/logo.png" alt="" aria-hidden="true">
        <div class="lp-hero-text">
          <p class="lp-eyebrow">우리투자증권의 기업금융, 1ST WON</p>
          <h1>사업의 다음 성장,<br>함께 준비해요.</h1>
          <p class="lp-lead">새로운 자금조달의 가능성부터<br>발행 이후의 관리까지, 함께해요.</p>
        </div>
        <div class="lp-art">
          <video id="heroVideo" src="assets/hero.mp4" poster="img/hero.jpg" autoplay muted loop playsinline preload="auto" aria-label="작업실에서 일하는 사업자들과 마스코트가 골목을 걷는 영상"></video>
        </div>
      </section>

      <section class="lp-panel lp-p-stats" id="explore">
        <img class="lp-stats-wm" src="img/wibee.png?v=3" alt="위비프렌즈 캐릭터들" aria-hidden="true">
        <div class="lp-stats">
          <h2>우리투자증권의 압도적인<br>고객 수와 경험,</h2>
          <div class="lp-stat-row">
            <div><span>고객 계좌 수</span><b>1,200만 +</b></div>
            <div><span>월간 앱 이용자 수</span><b>480만 +</b></div>
            <div><span>누적 모집 지원 사업</span><b>2,000개 +</b></div>
          </div>
        </div>
      </section>

      <section class="lp-panel lp-p-funding" id="funding">
        <div class="lp-wide">
          <h2 class="lp-bigtitle">우리투자증권의 압도적인 고객 수와 경험,<br>당신의 비즈니스 성장으로 이어져요</h2>
          <div class="lp-sechead"><h3>자금조달</h3><p>꼼꼼한 심사로 완성하는 신뢰할 수 있는 모집,<br>투자자에게는 믿을 수 있는 기회가 되어 모집 성공률이 높아져요.</p></div>
          <div class="lp-duo">
            <article class="lp-tile"><h4>정교한 사업 심사</h4><p>사업 계획과 증빙서류를 바탕으로<br>증권사가 꼼꼼히 심사하고<br>모의 가치평가까지 진행해요.</p>
              <img class="lp-pic review" src="img/review.png" alt="" aria-hidden="true"></article>
            <article class="lp-tile wide"><div><h4>믿을 수 있는<br>다양한 투자자</h4><p>우리투자증권 고객에게 사업이 소개되어 모집 목표를 향해 함께할 투자자를 만날 수 있어요.</p></div>
              <img class="lp-pic phone" src="img/phone.png" alt="" aria-hidden="true"></article>
          </div>
        </div>
      </section>

      <section class="lp-panel lp-p-growth" id="growth">
        <div class="lp-wide">
          <div class="lp-sechead"><h3>성장 관리</h3><p>발행 이후에도 이어지는 관리,<br>실적 보고부터 이익 분배까지 한 곳에서 확인하고 처리해요.</p></div>
          <div class="lp-duo">
            <article class="lp-tile wide"><div><h4>간편한 실적 보고</h4><p>분배 기간의 매출·비용과 진행 현황을 증빙과 함께 제출하면 증권사 확인 결과가 바로 반영돼요.</p></div>
              <img class="lp-pic report" src="img/report.png" alt="" aria-hidden="true"></article>
            <article class="lp-tile"><h4>투명한 이익 분배</h4><p>확정된 실적에 따라 계약상<br>분배금을 확인하고<br>지급을 요청할 수 있어요.</p>
              <img class="lp-pic payout" src="img/payout-icons.png?v=2" alt="" aria-hidden="true"></article>
          </div>
        </div>
      </section>

      <section class="lp-panel lp-p-cases" id="cases">
        <div class="lp-wide">
          <h2 class="lp-bigtitle dark">발행인의<br>성장 스토리를 확인해보세요</h2>
          <div class="lp-duo even">
            <article class="lp-story"><div class="lp-story-img a"><img src="img/story1.jpg" alt="노트북을 보며 사업 계획을 논의하는 두 사람"></div>
              <p>우리투자증권의 심사와 모집 절차 덕분에 시제품 이후 외주 생산 자금을 계획대로 모을 수 있었어요.</p>
              <button class="lp-link" data-act="soon">WattON Biz 사례 보기 &gt;</button></article>
            <article class="lp-story"><div class="lp-story-img b"><img src="img/story2.jpg" alt="작업실에서 태블릿으로 사업을 관리하는 사업자"></div>
              <p>사업 등록부터 실적 보고까지 한 화면에서 처리돼서 앨범 제작 이후 관리가 훨씬 쉬워졌어요.</p>
              <button class="lp-link" data-act="soon">앨범 제작 사례 보기 &gt;</button></article>
          </div>
        </div>
      </section>

      <section class="lp-panel lp-p-help" id="help">
        <div class="lp-wide">
          <h2 class="lp-bigtitle navy">발행의 시작과<br>운영을 쉽게</h2>
          <p class="lp-bigsub">가이드와 고객센터를 통해 쉽게 시작해보세요</p>
          <div class="lp-duo even">
            <article class="lp-help-card light"><h4>발행인 가이드</h4><button class="lp-link" data-act="soon">자세히보기 &gt;</button>
              <img class="lp-pic help-guide" src="img/help-guide.png" alt="" aria-hidden="true"></article>
            <article class="lp-help-card blue"><h4>발행인 고객센터</h4><button class="lp-link" data-act="soon">채팅 문의하기 &gt;</button>
              <img class="lp-pic help-chat" src="img/help-chat.png" alt="" aria-hidden="true"></article>
          </div>
        </div>
      </section>

      <section class="lp-panel lp-p-end" id="start">
        <div class="lp-end">
          <h2>우리투자증권과 함께<br>사업의 다음 성장을 시작하세요</h2>
          <p>자금조달부터 성장 관리까지, 우리투자증권이 사업의 모든 단계를 함께합니다.</p>
        </div>
        <footer class="lp-end-foot">
          <div class="footer-links"><a href="#/welcome">이용약관</a><a href="#/welcome">개인정보 처리방침</a><a href="#/welcome">운영 정책</a></div>
        </footer>
      </section>
    </main>

    <nav class="lp-dots" aria-label="섹션 이동"></nav>
  </div>`;
  document.documentElement.classList.add('lp-snap');
  const ids = ['hero', ...nav.map(([id]) => id), 'start'];
  const dots = document.querySelector('.lp-dots');
  dots.innerHTML = ids.map((id, i) => `<a href="#/welcome" data-act="scroll" data-target="${id}" aria-label="${i + 1}번째 화면"></a>`).join('');
  const targets = ids.map((id) => document.getElementById(id));
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) dots.querySelectorAll('a').forEach((a, i) => a.classList.toggle('on', targets[i] === e.target));
  }), { threshold: 0.55 });
  targets.forEach((t) => t && io.observe(t));
  const hv = document.getElementById('heroVideo');
  if (hv && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    hv.removeAttribute('autoplay');
    hv.pause();
  }
  window.scrollTo(0, 0);
}

/* ---------- 로그인 ---------- */
function loginView() {
  if (session.valid()) {
    location.hash = '#/';
    return;
  }
  app.innerHTML = `
  <div class="lp lg-page">
    <header class="lp-header"><div class="lp-header-in">
      <a class="lp-logo" href="#/welcome" aria-label="우리투자증권"><img src="img/logo-woori.png" alt="우리투자증권"></a>
      <nav class="lp-nav" aria-label="메인 메뉴"><a class="lp-login" href="#/login">로그인</a></nav>
    </div></header>
    <main id="main" class="lg-main">
      <section class="lg-text">
        <p class="lg-eyebrow">우리투자증권의 기업금융, 1ST WON</p>
        <h1>사업의 다음 성장,<br>함께 준비해요.</h1>
        <p class="lg-lead">새로운 자금조달의 가능성부터<br>발행 이후의 관리까지, 함께해요.</p>
        <img class="lg-wm" src="assets/logo.png" alt="" aria-hidden="true">
      </section>
      <section class="lg-card">
        <p class="lg-kicker">기업 담당자</p>
        <h2>로그인</h2>
        <p class="lg-sub">발행인 계정으로 로그인해 업무 화면으로 이동하세요.</p>
        <form data-form="login" novalidate>
          <div class="field"><label for="loginId">아이디</label><input type="text" id="loginId" name="loginId" placeholder="아이디" autocomplete="username" autofocus><div class="err" data-err="loginId"></div></div>
          <div class="field"><label for="password">비밀번호</label>
            <div class="pw-wrap"><input type="password" id="password" name="password" placeholder="비밀번호" autocomplete="current-password"><button type="button" class="pw-toggle" id="pwToggle" aria-controls="password">보기</button></div>
            <div class="err" data-err="password"></div></div>
          <div class="err" data-err="form" style="margin-bottom:12px" role="alert"></div>
          <button class="lg-submit" type="submit">로그인 <span aria-hidden="true">→</span></button>
        </form>
        ${CONFIG.mock ? '<button type="button" class="lg-fill" id="fillDemo">데모 계정 자동 입력</button><p class="lg-demo">데모 계정 · 아이디 <code>ceo01</code> / 비밀번호 <code>demo1234</code></p>' : ''}
      </section>
    </main>
    <footer class="lg-foot">우리투자증권 · 1ST WON</footer>
  </div>`;
  const fillDemo = document.getElementById('fillDemo');
  if (fillDemo) {
    fillDemo.addEventListener('click', () => {
      const id = document.getElementById('loginId');
      const pwd = document.getElementById('password');
      id.value = 'ceo01';
      pwd.value = 'demo1234';
      [id, pwd].forEach((el) => el.dispatchEvent(new Event('input', { bubbles: true })));
      document.querySelectorAll('.lg-card [data-err]').forEach((e) => { e.textContent = ''; });
      document.querySelector('.lg-submit').focus();
    });
  }
  const pw = document.getElementById('password');
  const tg = document.getElementById('pwToggle');
  tg.addEventListener('click', () => {
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    tg.textContent = show ? '숨기기' : '보기';
  });
  window.scrollTo(0, 0);
}

const setErr = (form, name, msg) => {
  const el = form.querySelector(`[data-err="${name}"]`);
  if (el) el.textContent = msg ?? '';
  const input = form.querySelector(`[name="${name}"]`);
  if (input) input.classList.toggle('invalid', !!msg);
};

const forms = {
  async login(form) {
    const loginId = form.loginId.value.trim();
    const password = form.password.value;
    setErr(form, 'loginId', loginId ? '' : '아이디를 입력해 주세요.');
    setErr(form, 'password', password ? '' : '비밀번호를 입력해 주세요.');
    setErr(form, 'form', '');
    if (!loginId || !password) return;
    const btn = form.querySelector('button[type=submit]');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = '로그인 중…';
    try {
      const r = await api.post('/issuer/auth/login', { loginId, password });
      session.set({ accessToken: r.accessToken, expiresAt: r.expiresAt });
      state.company = null;
      state.me = null;
      const next = sessionStorage.getItem('issuer.next');
      sessionStorage.removeItem('issuer.next');
      go(next && !next.startsWith('#/login') ? next : '#/');
    } catch (e) {
      const msg = e.status === 401 ? '아이디 또는 비밀번호가 올바르지 않습니다.'
        : e.status === 403 ? '이용할 수 없는 계정입니다. 담당자에게 문의해 주세요.'
        : e.status === 503 ? '서비스를 일시적으로 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.'
        : e.message;
      setErr(form, 'form', msg);
      form.password.value = '';
    } finally {
      btn.disabled = false;
      btn.textContent = '로그인';
    }
  },

  async project(form) {
    const f = form;
    const val = (n) => f[n].value.trim();
    const errors = {};
    for (const n of ['name', 'description', 'fundUsePlan']) if (!val(n)) errors[n] = '필수 항목입니다.';
    for (const n of ['totalCost', 'targetAmount', 'expectedRevenue', 'expectedCost']) {
      const v = val(n).replaceAll(',', '');
      if (!isDigits(v)) errors[n] = '원 단위 숫자만 입력해 주세요.';
    }
    if (!errors.totalCost && !errors.targetAmount && BigInt(val('targetAmount').replaceAll(',', '')) > BigInt(val('totalCost').replaceAll(',', ''))) {
      errors.targetAmount = '목표 조달금액은 총사업비를 넘을 수 없습니다.';
    }
    for (const n of ['minSuccessRate', 'profitShareRate']) if (!isPct(val(n))) errors[n] = '0~100 사이 숫자를 입력해 주세요.';
    if (!val('startAt')) errors.startAt = '시작일을 선택해 주세요.';
    if (!val('endAt')) errors.endAt = '종료일을 선택해 주세요.';
    if (val('startAt') && val('endAt') && val('startAt') > val('endAt')) errors.endAt = '종료일은 시작일 이후여야 합니다.';
    for (const n of ['name', 'description', 'fundUsePlan', 'totalCost', 'targetAmount', 'expectedRevenue', 'expectedCost', 'minSuccessRate', 'profitShareRate', 'startAt', 'endAt']) setErr(f, n, errors[n]);
    if (Object.keys(errors).length) {
      f.querySelector('.invalid')?.focus();
      return;
    }
    const num = (n) => val(n).replaceAll(',', '');
    const btn = f.querySelector('button[type=submit]');
    await locked(btn, async () => {
      const r = await api.post('/issuer/projects', {
        // 명세 필수 필드
        companyId: state.company.companyId, name: val('name'), summary: val('description'),
        fundingPurpose: val('fundUsePlan'), businessCost: num('totalCost'),
        // 공모 조건 입력(명세 외 확장 필드)
        targetAmount: num('targetAmount'),
        expectedRevenue: num('expectedRevenue'), expectedCost: num('expectedCost'),
        startAt: toIsoKst(val('startAt')), endAt: toIsoKst(val('endAt'), true),
        minSuccessRate: pctToRate(val('minSuccessRate')), profitShareRate: pctToRate(val('profitShareRate')),
      });
      state.projects = null;
      toast('사업이 등록되었습니다. 증빙서류를 첨부해 주세요.', 'ok');
      location.hash = `#/projects/${r.projectId}`;
    });
  },

  async upload(form) {
    const file = form.file.files[0];
    const msg = checkFile(file);
    setErr(form, 'file', msg);
    if (msg) return;
    await locked(form.querySelector('button[type=submit]'), async () => {
      await api.upload(form.dataset.path, file, form.documentType.value);
      toast('증빙서류를 첨부했습니다.', 'ok');
      await route();
    });
  },

  drreport(form) {
    const v = drValidate(form, true);
    if (!v) return;
    drPending = { form, v };
    drModal(form, v);
  },

  async report(form) {
    const errors = {};
    for (const n of ['actualRevenue', 'actualCost']) if (!isDigits(form[n].value.replaceAll(',', '').trim())) errors[n] = '원 단위 숫자만 입력해 주세요.';
    if (!form.progress.value.trim()) errors.progress = '사업 진행 현황을 입력해 주세요.';
    for (const n of ['actualRevenue', 'actualCost', 'progress']) setErr(form, n, errors[n]);
    if (Object.keys(errors).length) return;
    await locked(form.querySelector('button[type=submit]'), async () => {
      await api.post(`/issuer/distribution-rounds/${form.dataset.round}/performance-reports`, {
        actualRevenue: form.actualRevenue.value.replaceAll(',', '').trim(),
        actualCost: form.actualCost.value.replaceAll(',', '').trim(),
        progress: form.progress.value.trim(),
      });
      toast('실적 초안을 저장했습니다. 증빙을 첨부한 뒤 제출해 주세요.', 'ok');
      await route();
    });
  },
};

document.addEventListener('submit', (e) => {
  const name = e.target.dataset?.form;
  if (name && forms[name]) {
    e.preventDefault();
    forms[name](e.target);
  }
});

/* ---------- 액션 ---------- */
function resetAll(withSample) {
  const msg = withSample ? '데모 데이터를 지우고 예시 사업이 등록된 상태로 돌아갑니다. 계속할까요?' : '데모 데이터를 모두 지웁니다. 계속할까요?';
  if (!confirm(msg)) return;
  resetDemo(withSample);
  for (const k of Object.keys(sessionStorage)) if (k.startsWith('issuer.consent.')) sessionStorage.removeItem(k);
  state.eventPage = 0;
  toast('초기화했습니다.');
  go('#/');
}

let drPending = null;
const actions = {
  'db-tab'(btn) { document.getElementById('dbTable').innerHTML = dbTableHtml(state.dbRows ?? [], btn.dataset.f); },
  async 'dr-save'(btn) {
    const form = btn.closest('form');
    const v = drValidate(form, false);
    if (!v) return;
    await locked(btn, async () => {
      await drPersist(form, v, false);
      toast('임시 저장했어요. 증빙을 첨부하고 제출해 주세요.', 'ok');
      await route();
    });
  },
  async 'dr-final'(btn) {
    if (!drPending) return;
    const { form, v } = drPending;
    await locked(btn, async () => {
      await drPersist(form, v, true);
      document.getElementById('drModal')?.remove();
      drPending = null;
      toast('실적을 제출했어요. 증권사 검토를 기다려 주세요.', 'ok');
      await route();
    });
  },
  'dr-cancel'() { document.getElementById('drModal')?.remove(); },
  async logout(btn) {
    await locked(btn, async () => {
      try { await api.post('/issuer/auth/logout'); } catch { /* 서버 응답과 무관하게 로컬 세션은 종료한다 */ }
    });
    session.clear();
    state.company = null;
    state.me = null;
    location.hash = '#/welcome';
  },
  scroll(el) {
    document.getElementById(el.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  'project-delete'(btn) {
    if (!confirm(`"${btn.dataset.name}" (사업 #${btn.dataset.id}) 을(를) 삭제할까요?
등록한 서류와 진행 내역이 모두 사라지며 되돌릴 수 없습니다.`)) return;
    if (removeProject(btn.dataset.id)) toast('사업을 삭제했습니다.', 'ok');
    state.projects = null;
    route();
  },
  'live-range'(btn) {
    const box = document.getElementById(btn.dataset.target || 'liveChart');
    box.innerHTML = liveChart(btn.dataset.r, box.dataset.vol !== '0');
    btn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
  },
  'side-toggle'(btn) {
    const body = document.querySelector('.ap-body');
    const closed = body.classList.toggle('ap-collapsed');
    localStorage.setItem('issuer.side', closed ? 'closed' : 'open');
    btn.setAttribute('aria-expanded', String(!closed));
  },
  soon() { toast('시연 화면에서는 제공하지 않는 기능입니다.'); },
  'sim-next'(btn) {
    if (sim.next()) toast('증권사 처리가 반영되었습니다.', 'ok');
    route();
  },
  'sim-reject'() { sim.rejectReport(); toast('증권사가 실적을 반려했습니다.'); route(); },
  'sim-supplement'() { sim.requestSupplement(); toast('증권사가 보완 자료를 요청했습니다.'); route(); },
  'sim-reset'() { resetAll(true); },
  'sim-clear'() { resetAll(false); },
  'sim-toggle'() { state.simMin = !state.simMin; document.querySelector('.sim')?.classList.toggle('min', state.simMin); document.querySelector('.sim-head span').textContent = state.simMin ? '▲' : '▼'; },

  async 'review-request'(btn) {
    await locked(btn, async () => {
      await api.post(`/issuer/projects/${btn.dataset.pid}/review-requests`, { documentIds: (btn.dataset.docs || '').split(',').filter(Boolean) });
      toast('사업 심사를 신청했습니다.', 'ok');
      await route();
    });
  },
  // CEO-032 보완 자료 제출: 보완 요청 이후 새로 첨부한 서류의 ID 를 보낸다
  async 'supplement-submit'(btn) {
    const documentIds = (btn.dataset.docs || '').split(',').filter(Boolean);
    if (!documentIds.length) {
      toast('보완 요청 이후에 새로 첨부한 서류가 필요합니다.', 'error');
      return;
    }
    await locked(btn, async () => {
      await api.post(`/issuer/projects/${btn.dataset.pid}/review-supplements`, { reviewId: btn.dataset.review, documentIds });
      toast('보완 자료를 제출했습니다. 증권사가 다시 검토합니다.', 'ok');
      await route();
    });
  },
  async apply(btn) {
    await locked(btn, async () => {
      await api.post(`/issuer/projects/${btn.dataset.pid}/issuance-applications`, { reviewId: btn.dataset.review, desiredQuantity: btn.dataset.qty, desiredUnitPrice: btn.dataset.price });
      toast('발행을 신청했습니다.', 'ok');
      await route();
    });
  },
  async consent(btn) {
    const box = document.getElementById('consentBox');
    if (!box.checked) {
      toast('계약 내용 확인에 체크해 주세요.', 'error');
      return;
    }
    await locked(btn, async () => {
      try {
        await api.post(`/issuer/contracts/${btn.dataset.contract}/consents`, { version: Number(btn.dataset.version) });
        toast('계약 체결에 동의했습니다.', 'ok');
      } catch (e) {
        // 409: 이미 동의했거나 계약 버전이 바뀐 경우 — 안내 후 최신 계약안을 다시 불러온다
        if (e.status !== 409) throw e;
        toast(e.message, 'error');
        await route();
        return;
      }
      sessionStorage.setItem(`issuer.consent.${btn.dataset.contract}`, '1');
      await route();
    });
  },
  async 'payment-request'(btn) {
    const box = document.getElementById('fundBox');
    if (box && !box.checked) {
      toast('지급 재원 확보를 확인해 주세요.', 'error');
      return;
    }
    await locked(btn, async () => {
      await api.post(`/issuer/distribution-rounds/${btn.dataset.round}/payment-requests`, { expectedVersion: Number(btn.dataset.version) });
      toast('분배금 지급을 요청했습니다.', 'ok');
      await route();
    });
  },
  async 'report-submit'(btn) {
    await locked(btn, async () => {
      await api.post(`/issuer/performance-reports/${btn.dataset.report}/submit`);
      toast('실적을 제출했습니다. 증권사 검토를 기다려 주세요.', 'ok');
      await route();
    });
  },
  async file(btn) {
    try {
      const r = await api.openFile(btn.dataset.file, btn.dataset.name);
      if (r.demo) toast(`데모: "${r.fileName}" 파일은 실제 서버 연결 시 열립니다.`);
    } catch (e) { fail(e); }
  },
  'fill-sample'() {
    const f = document.querySelector('[data-form="project"]');
    const set = (n, v) => { f[n].value = v; };
    const n = (state.projects ?? []).filter((x) => x.name.startsWith('WattON Biz')).length;
    set('name', n ? `WattON Biz 1.${n}` : 'WattON Biz 1.0');
    set('description', 'AI 전력 사용 패턴 분석 기술을 보유한 WattON의 소상공인용 전력관리기기 생산·판매 사업입니다. 시제품과 성능 검증을 완료했으며 외주 생산 자금을 모집합니다.');
    set('totalCost', '400000000'); set('targetAmount', '100000000');
    set('expectedRevenue', '600000000'); set('expectedCost', '400000000');
    const d = new Date();
    set('startAt', d.toISOString().slice(0, 10));
    d.setMonth(d.getMonth() + 18);
    set('endAt', d.toISOString().slice(0, 10));
    set('fundUsePlan', '외주 생산 및 초도 양산 비용');
    set('minSuccessRate', '100'); set('profitShareRate', '40');
  },
  'events-prev'() { state.eventPage = Math.max(0, state.eventPage - 1); route(); },
  'events-next'() { state.eventPage += 1; route(); },
  'trade-range'(btn) { state.tradeRange = btn.dataset.r; route(); },
};

document.addEventListener('click', (e) => {
  const mi = e.target.closest ? e.target.closest('.ap-item[data-menu]') : null;
  if (mi) {
    sessionStorage.setItem('issuer.menu', mi.dataset.menu);
    if (mi.getAttribute('href') === location.hash) route(); // 같은 화면이면 선택 표시만 갱신
  }
  const psb = e.target.closest('.ps-btn');
  const pso = e.target.closest('.ps-opt');
  document.querySelectorAll('.ps').forEach((p) => {
    const open = psb && p.contains(psb) ? p.querySelector('.ps-menu').hidden : false;
    p.querySelector('.ps-menu').hidden = !open;
    p.querySelector('.ps-btn').setAttribute('aria-expanded', String(open));
  });
  if (pso) {
    const v = pso.dataset.psVal;
    location.hash = v === 'ex:live' ? '#/live/home' : v === 'ex:pilot' ? '#/history/pilot' : `#/projects/${v}/overview`;
    return;
  }
  if (psb) return;

  const el = e.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) {
    e.preventDefault();
    actions[el.dataset.act](el);
  }
});

document.addEventListener('change', (e) => {
  if (e.target.matches('[data-switch]')) {
    const v = e.target.value;
    location.hash = v === 'ex:live' ? '#/live/home' : v === 'ex:pilot' ? '#/history/pilot' : `#/projects/${v}/overview`;
  }
});

document.addEventListener('input', (e) => {
  if (e.target.matches('[data-money]')) {
    const raw = e.target.value.replace(/[^\d]/g, '');
    e.target.value = raw ? group(raw) : '';
  }
  const f = e.target.closest ? e.target.closest('.dr-form') : null;
  if (f) drCalcUpdate(f);
});

/* ---------- 홈 ---------- */
const eok = (n) => {
  try {
    const v = BigInt(n);
    return v % 100000000n === 0n ? `${v / 100000000n}억` : group(String(v));
  } catch { return '-'; }
};
const ymd = (iso) => (iso ? String(iso).slice(0, 10) : '-');
const monthsBetween = (a, b) => {
  const x = new Date(a); const y = new Date(b);
  return Number.isNaN(x) || Number.isNaN(y) ? null : (y.getFullYear() - x.getFullYear()) * 12 + (y.getMonth() - x.getMonth());
};

/* 사업의 실제 진행 업무를 API 조회 결과로 판단한다 */
async function projectStage(x, d) {
  const pid = x.projectId;
  const sid = x.securityId ?? d?.security?.securityId ?? null;
  const get = async (path) => { try { return await api.get(path); } catch { return null; } };

  if (!sid) {
    if (['RECEIVED', 'UNDER_REVIEW', 'SUBMITTED'].includes(x.reviewStatus)) return ['증권사 심사 진행 중', 'blue'];
    if (x.reviewStatus === 'REJECTED') return ['심사 반려 · 사유 확인 후 보완이 필요합니다', 'red'];
    if (x.reviewStatus === 'SUPPLEMENT_REQUIRED') return ['심사 보완 요청 · 사유 확인이 필요합니다', 'warn'];
    if (x.reviewStatus === 'APPROVED') {
      const ap = (await get(`/issuer/projects/${pid}/issuance-applications`))?.issuanceApplication;
      if (!ap) return ['심사 승인 · 발행 신청이 필요합니다', 'warn'];
      if (!ap.contractAvailable) return [ap.status === 'APPROVED' ? '발행 신청 승인 완료 · 계약안 제시 대기' : ap.status === 'REJECTED' ? '발행 신청 반려' : '발행 신청 완료 · 증권사 검토 대기', ap.status === 'REJECTED' ? 'red' : 'blue'];
      const c = await get(`/issuer/issuance-applications/${ap.applicationId}/contract`);
      if (c?.status === 'ACCEPTED') return ['계약 체결 완료 · 증권 생성 대기', 'blue'];
      if (c && (!!c.acceptedAt || sessionStorage.getItem(`issuer.consent.${c.contractId}`) === '1')) return ['계약 동의 완료 · 증권사 체결 확인 대기', 'blue'];
      return ['투자계약안 도착 · 계약 동의가 필요합니다', 'warn'];
    }
    const docs = new Set((d?.documents ?? []).map((t) => t.documentType));
    const need = ['BUSINESS_PLAN', 'INVESTMENT_PLAN'].filter((t) => !docs.has(t)).length;
    return need ? [`증빙서류 첨부 필요 (${2 - need}/2)`, 'warn'] : ['서류 준비 완료 · 심사 신청이 필요합니다', 'warn'];
  }

  if (x.lifecycleStatus === 'EXTINGUISHED') return ['사업 종료 완료', 'gray', 5];
  if (['CLOSING', 'REDEEMING'].includes(x.lifecycleStatus)) return ['사업 종료 대기 · 정산·대사 확인 중', 'warn', 4];

  if (x.lifecycleStatus === 'ISSUED') {
    const [rounds, reports, dist] = await Promise.all([
      get(`/issuer/securities/${sid}/reporting-rounds`),
      get(`/issuer/securities/${sid}/performance-reports`),
      get(`/issuer/securities/${sid}/distribution-rounds`),
    ]);
    const round = rounds?.items?.[0];
    const last = reports?.items?.at(-1);
    const dr = dist?.items?.[0];
    if (dr?.status === 'COMPLETED' && /^0+$/.test(String(dr.investorConfirmedAmount ?? ''))) return ['분배금 0원 · 지급 없이 정상 완료', 'ok', 4];
    if (dr?.status === 'COMPLETED') return ['분배금 지급 완료', 'ok', 4];
    if (dr?.status === 'PAYING') return ['분배금 지급 처리 중', 'blue', 3];
    if (dr?.status === 'CONFIRMED' && /^0+$/.test(String(dr.investorConfirmedAmount ?? ''))) return ['분배금 0원 · 지급 없이 정상 완료', 'ok', 4];
    if (dr?.status === 'CONFIRMED') return ['분배 확정 · 지급 요청이 필요합니다', 'warn', 3];
    if (!round) return ['증권 관리 정상 · 분배 회차 등록 대기', 'ok', 0];
    if (['SUBMITTED', 'UNDER_REVIEW'].includes(last?.status)) return ['실적 증권사 검토 중', 'blue', 1];
    if (last?.status === 'REJECTED') return ['실적 반려 · 수정 후 재제출이 필요합니다', 'red', 0];
    if (last?.status === 'APPROVED') return ['실적 확정 · 분배 확정 대기', 'blue', 2];
    return [last ? '실적 작성 중 · 제출이 필요합니다' : '실적 제출이 필요합니다', 'warn', 0];
  }

  const [o, iss, pay] = await Promise.all([
    get(`/issuer/projects/${pid}/offering`),
    get(`/issuer/projects/${pid}/issuance`),
    get(`/issuer/projects/${pid}/funding-payout`),
  ]);
  if (iss?.issuanceStatus === 'COMPLETED' && pay?.status && pay.status !== 'PAID') return ['증권 발행 완료 · 조달금 지급 대기', 'blue'];
  const os = o?.offeringStatus;
  if (os === 'OPEN') return ['청약 진행 중', 'blue'];
  if (os === 'CLOSED') return ['청약 마감 · 배정 확인 중', 'blue'];
  if (os === 'CANCELLED') return ['모집 취소 · 청약금 환불 진행', 'red'];
  if (['ALLOCATED', 'PAYMENT_CONFIRMED'].includes(os)) return ['모집 성립 · 증권 발행 진행 중', 'blue'];
  if (os === 'COMPLETED') return ['공모 완료 · 증권 발행 확인 중', 'blue'];
  return ['증권 생성 완료 · 공모 준비 중', 'blue'];
}

/* ---------- 진행 중인 사업 홈(시장 반응) · 예시 데이터 ---------- */
const DAY = 86400000;
const LIVE_EX = (() => {
  // 체결이 있었던 날짜(발행 후 경과일)와 그날의 마지막 체결가격, 거래량(좌)
  const days = [0, 6, 15, 23, 34, 47, 58, 71, 84, 97, 111, 124, 139, 152, 163, 172, 182];
  const prices = [10000, 10000, 9950, 9950, 10050, 10050, 10050, 9900, 9900, 9775, 9775, 9875, 9725, 9725, 9800, 9800, 9800];
  const raw = [120, 30, 55, 70, 30, 150, 40, 30, 160, 45, 80, 55, 60, 75, 35, 85, 100];
  const sum0 = raw.reduce((a, b) => a + b, 0);
  const vols = raw.map((v) => Math.round((v * 1240) / sum0));
  vols[8] += 1240 - vols.reduce((a, b) => a + b, 0);
  const start = Date.UTC(2026, 5, 1);
  const pts = days.map((dd, i) => ({ t: start + dd * DAY, price: prices[i], vol: vols[i] }));
  return { issue: 10000, name: 'WattON Charge 1.0', units: 10000, trades: 23, pts, start, end: Date.UTC(2026, 10, 30), lastAt: '2026-11-30 14:55', asOf: '2026-11-30 15:00' };
})();

let LC = null; // 현재 그려진 차트의 좌표 정보(호버 툴팁용)

/* 기간별 표시 방식: 가로축은 실제 날짜(시간 비례), 거래량은 기간에 맞춰 일/주/2주 단위로 묶어서 표시 */
const LC_RANGES = { '1m': { days: 30, bucket: 1, unit: '일별' }, '3m': { days: 90, bucket: 7, unit: '주별' }, all: { days: 182, bucket: 14, unit: '2주별' } };

function liveChart(range, withVol = true) {
  const d = LIVE_EX;
  const cfg = LC_RANGES[range] || LC_RANGES.all;
  const endT = d.end, startT = endT - cfg.days * DAY, span = endT - startT;
  const W = withVol ? 780 : 1080, L = 10, R = 66, T = 18, PB = 222;
  const H = withVol ? 352 : 262;
  const lo = 9600, hi = 10200;
  const xt = (t) => L + ((t - startT) / span) * (W - L - R);
  const y = (v) => T + ((hi - v) / (hi - lo)) * (PB - T);
  const cur = d.pts.at(-1).price;
  const before = d.pts.filter((q) => q.t < startT).at(-1);
  const pts = d.pts.filter((q) => q.t >= startT && q.t <= endT);
  const startPrice = before ? before.price : pts[0].price;
  let path = `M${xt(startT)},${y(startPrice)}`;
  pts.forEach((q) => { path += ` H${xt(q.t)} V${y(q.price)}`; });
  path += ` H${xt(endT)}`;
  const area = `${path} V${PB} H${xt(startT)} Z`;
  const grid = [10200, 10000, 9800, 9600].map((v) => {
    const base = v === 10000;
    const label = v === cur ? '' : `<text x="${W - R + 12}" y="${y(v) + 4}" class="lc-ax">${group(String(v))}</text>`;
    return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="lc-grid ${base ? 'base' : ''}"/>${label}`;
  }).join('');
  const md = (t) => { const dt = new Date(t); return `${String(dt.getUTCMonth() + 1).padStart(2, '0')}.${String(dt.getUTCDate()).padStart(2, '0')}`; };
  const tickN = range === '1m' ? 5 : 4;
  const ticks = Array.from({ length: tickN }, (_, k) => {
    const t = startT + (span * k) / (tickN - 1);
    return `<text x="${xt(t)}" y="${PB + 22}" text-anchor="${k === 0 ? 'start' : k === tickN - 1 ? 'end' : 'middle'}" class="lc-ax">${md(t)}</text>`;
  }).join('');

  // 거래량: 기간(bucket) 단위로 합산
  const bsz = cfg.bucket * DAY;
  const nb = Math.ceil((span + 1) / bsz);
  const sums = Array(nb).fill(0);
  const bkOf = (t) => Math.min(nb - 1, Math.max(0, Math.floor((t - startT) / bsz)));
  pts.forEach((q) => { sums[bkOf(q.t)] += q.vol; });
  const mx = Math.max(...sums, 1);
  const step = mx > 400 ? 100 : mx > 160 ? 50 : 20;
  const maxV = Math.ceil(mx / step) * step;
  const VT = 286, VB = 342;
  const yEnd = withVol ? VB : PB;
  const bw = Math.max(7, Math.min(24, ((W - L - R) / nb) * 0.62));
  const dirOf = (b) => {
    const inB = pts.filter((q) => bkOf(q.t) === b); if (!inB.length) return '';
    const last = inB.at(-1); const idx = pts.indexOf(last); const prev = idx > 0 ? pts[idx - 1].price : startPrice;
    return last.price > prev ? 'up' : last.price < prev ? 'dn' : '';
  };
  const bars = sums.map((v, b) => {
    if (!v) return '';
    const h = Math.max(3, (v / maxV) * (VB - VT));
    const cxb = xt(startT + (b + 0.5) * bsz);
    return `<rect x="${Math.min(Math.max(cxb, L + bw / 2), W - R - bw / 2) - bw / 2}" y="${VB - h}" width="${bw}" height="${h}" rx="3.5" class="lc-bar ${dirOf(b)}" data-b="${b}"/>`;
  }).join('');
  const dots = pts.map((q) => (q.t === endT ? '' : `<circle cx="${xt(q.t)}" cy="${y(q.price)}" r="2.6" class="lc-pt"/>`)).join('');
  const vol = pts.reduce((a, q) => a + q.vol, 0);
  const cnt = Math.max(1, Math.round((d.trades * vol) / 1240));
  const cx = xt(endT), cy = y(cur);
  LC = {
    pts, W, H, x: (i) => xt(pts[i].t), y, bk: (i) => bkOf(pts[i].t), sums,
    tip: (i) => {
      const q = pts[i]; const df = q.price - d.issue; const sg = df < 0 ? '−' : df > 0 ? '+' : '';
      return { date: `2026.${md(q.t)}`, price: group(String(q.price)), pct: `${sg}${Math.abs((df / d.issue) * 100).toFixed(2)}%`, up: df >= 0, vol: group(String(q.vol)) };
    },
  };
  return `
    <div class="lc-wrap">
      <svg viewBox="0 0 ${W} ${H}" class="lc-svg" role="img" aria-label="증권 체결가격과 거래량 추이">
        <defs>
          <linearGradient id="lcArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2b7cc2" stop-opacity=".22"/><stop offset=".7" stop-color="#2b7cc2" stop-opacity=".05"/><stop offset="1" stop-color="#2b7cc2" stop-opacity="0"/></linearGradient>
          <linearGradient id="lcLine" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#5aa9e6"/><stop offset="1" stop-color="#1f6fb5"/></linearGradient>
          <linearGradient id="lcBar" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8ebfea"/><stop offset="1" stop-color="#cfe2f5"/></linearGradient>
          <linearGradient id="lcBarUp" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ee6f77"/><stop offset="1" stop-color="#f8cdd0"/></linearGradient>
          <linearGradient id="lcBarOn" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2b7cc2"/><stop offset="1" stop-color="#6aaee8"/></linearGradient>
          <filter id="lcGlow" x="-10%" y="-30%" width="120%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#2b7cc2" flood-opacity=".28"/></filter>
        </defs>
        ${grid}
        <text x="${L + 2}" y="${y(10000) - 7}" class="lc-base-tx">발행가 10,000</text>
        <path d="${area}" fill="url(#lcArea)" class="lc-area"/>
        <path d="${path}" class="lc-line" pathLength="1" filter="url(#lcGlow)"/>
        ${dots}
        <line class="lc-cross" x1="0" x2="0" y1="${T}" y2="${yEnd}" style="display:none"/>
        <circle class="lc-hdot" r="5.5" style="display:none"/>
        <circle cx="${cx}" cy="${cy}" r="9" class="lc-pulse"/>
        <circle cx="${cx}" cy="${cy}" r="5" class="lc-dot"/>
        <g class="lc-pill"><rect x="${W - R + 6}" y="${cy - 11}" width="58" height="22" rx="11"/><text x="${W - R + 35}" y="${cy + 4}" text-anchor="middle">${group(String(cur))}</text></g>
        ${ticks}
        ${withVol ? `
        <text x="${L}" y="${VT - 14}" class="lc-vt">거래량 <tspan class="lc-vu">${cfg.unit}</tspan></text>
        <text x="${W - R + 64}" y="${VT - 14}" text-anchor="end" class="lc-ax">단위: 좌</text>
        <line x1="${L}" x2="${W - R}" y1="${VB}" y2="${VB}" class="lc-grid"/>
        <text x="${W - R + 12}" y="${VT + 4}" class="lc-ax">${maxV}</text><text x="${W - R + 12}" y="${VB + 4}" class="lc-ax">0</text>
        ${bars}
        ` : ""}
      </svg>
      <div class="lc-tip" role="status" style="display:none"></div>
    </div>
    <div class="lc-foot"><span>거래량 <b>${group(String(vol))}좌</b></span><span>거래 건수 <b>${cnt}건</b></span><span>기준 <b>11-30 15:00</b></span></div>`;
}

function lcClear(w) {
  const set = (sel, v) => { const el = w.querySelector(sel); if (el) el.style.display = v; };
  set('.lc-tip', 'none'); set('.lc-cross', 'none'); set('.lc-hdot', 'none');
  w.querySelectorAll('.lc-bar.on').forEach((b) => b.classList.remove('on'));
}
document.addEventListener('pointermove', (e) => {
  const wrap = e.target.closest ? e.target.closest('.lc-wrap') : null;
  document.querySelectorAll('.lc-wrap').forEach((w) => { if (w !== wrap) lcClear(w); });
  if (!wrap || !LC) return;
  const svg = wrap.querySelector('svg');
  const r = svg.getBoundingClientRect();
  const vx = ((e.clientX - r.left) / r.width) * LC.W;
  let best = 0;
  LC.pts.forEach((_, i) => { if (Math.abs(LC.x(i) - vx) < Math.abs(LC.x(best) - vx)) best = i; });
  const q = LC.pts[best];
  const px = LC.x(best), py = LC.y(q.price);
  const line = svg.querySelector('.lc-cross'), dot = svg.querySelector('.lc-hdot');
  line.setAttribute('x1', px); line.setAttribute('x2', px); line.style.display = '';
  dot.setAttribute('cx', px); dot.setAttribute('cy', py); dot.style.display = '';
  const bk = LC.bk(best);
  svg.querySelectorAll('.lc-bar').forEach((b) => b.classList.toggle('on', Number(b.dataset.b) === bk));
  const t = LC.tip(best);
  const tip = wrap.querySelector('.lc-tip');
  tip.innerHTML = `<b>${t.date}</b><span>체결가격<strong>${t.price}원</strong></span><span>발행가 대비<strong class="${t.up ? 'up' : 'dn'}">${t.pct}</strong></span><span>거래량<strong>${t.vol}좌</strong></span>`;
  tip.style.display = 'flex';
  const sx = (px / LC.W) * r.width, w = tip.offsetWidth;
  tip.style.left = `${Math.min(Math.max(sx - w / 2, 4), r.width - w - 4)}px`;
  tip.style.top = `${Math.max((py / LC.H) * r.height - tip.offsetHeight - 16, 0)}px`;
});
document.addEventListener('pointerout', (e) => { if (!e.relatedTarget || !e.relatedTarget.closest || !e.relatedTarget.closest('.lc-wrap')) document.querySelectorAll('.lc-wrap').forEach(lcClear); });

function liveDashView() {
  const d = LIVE_EX;
  const cur = d.pts.at(-1).price;
  const diff = cur - d.issue;
  const pct = ((diff / d.issue) * 100).toFixed(2);
  const sign = diff < 0 ? '−' : '+';
  const chip = (k, v, cls = '') => `<div class="ld-chip ${cls}"><small>${k}</small><b>${v}</b></div>`;
  app.innerHTML = layout('home', `
    <div class="ld-head">
      <div><h1>${esc(d.name)} <em class="ld-state">• 사업 운영 중</em></h1><p>우리 동네를 잇는 전기차 충전 인프라</p></div>
      <a class="ld-ghost" href="#/live/info">사업 정보 보기</a>
    </div>
    <section class="ld-sum">
      <div><span>확정 조달금액</span><b>1억<small>원</small></b></div>
      <div><span>총 발행 좌수</span><b>${group(String(d.units))}<small>좌</small></b></div>
      <div><span>사업기간 · 18개월</span><strong>2026-06-01 ~ 2027-11-30</strong></div>
    </section>
    <div class="ld-grid">
      <div class="ld-main">
        <section class="ld-card">
          <div class="ld-card-head"><h2>증권 가격</h2><a class="ld-more" href="#/live/charge">시장 현황 <i>›</i></a></div>
          <div class="lh-price"><b>${group(String(cur))}</b><small>원</small><span class="down">${sign}${group(String(Math.abs(diff)))}원 (${sign}${Math.abs(Number(pct)).toFixed(2)}%)</span></div>
          <div class="lh-sub"><span>최초 발행가격 대비 · ${group(String(d.issue))}원</span>
            <span class="lh-range" role="group" aria-label="기간"><button data-act="live-range" data-target="dashChart" data-r="1m">1개월</button><button data-act="live-range" data-target="dashChart" data-r="3m">3개월</button><button data-act="live-range" data-target="dashChart" data-r="all" class="on">전체</button></span></div>
          <div id="dashChart" data-vol="0">${liveChart('all', false)}</div>
        </section>
        <section class="ld-care">
          <i class="ld-shield"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 12l2.2 2.2L15.5 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></i>
          <div><b>대표님의 증권, 우리투자증권이 관리하고 있어요</b><small>계좌부·분산원장 대사 확인 완료 · ${d.asOf}</small></div>
          <div class="ld-care-r"><em>• 정상 관리 중</em><a class="ld-more" href="#/live/status">관리 결과 보기 <i>›</i></a></div>
        </section>
      </div>
      <aside class="ld-story">
        <h3>함께 키워가는<br>우리의 다음</h3>
        <p>작은 시작이 모여<br>하나의 여정이 됩니다.</p>
        <img src="img/story-tall.jpg" alt="" aria-hidden="true">
        <div class="ld-note n1"><small>다음 여정을 향해</small><b>결실과 새로운 시작</b></div>
        <div class="ld-note n2"><small>지금 함께하는 단계</small><b>사업을 키워가는 중</b></div>
        <div class="ld-note n3"><small>2026.06</small><b>첫 씨앗을 심었어요</b></div>
      </aside>
    </div>
    <section class="ld-next">
      <i class="ld-cal"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 10h16M9 3v4M15 3v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></i>
      <div><h3>다음 금융 업무를 미리 준비하세요</h3><p>사업 종료 후 실적 제출이 예정되어 있어요. 매출·비용 증빙자료를 준비해 주세요.</p></div>
      <a class="ld-next-btn" href="#/live/report">제출 안내 확인</a>
    </section>
    <p class="ld-fine">증권 가격의 변화는 기업의 추가 조달금이나 실제 사업 손익의 변화를 의미하지 않습니다. 성장 여정은 금융 업무의 진행을 나타내며, 사업 수익률을 의미하지 않습니다.</p>`);
}

/* 아직 준비되지 않은 단계: "기다리고 있어요" 안내 화면 (WattON Charge 1.0) */
const WAIT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 10h16M9 3v4M15 3v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
function waitHtml(m) {
  return `${m.top ?? ''}
    <div class="pf-title"><h1>${m.title}</h1></div><p class="pf-sub">${m.sub}</p>
    <section class="pf-card pf-wait"><i class="pf-wait-ico">${WAIT_ICON}</i><h2>${m.card}</h2><p>${m.desc}</p>
      <a class="pf-btn ghost pf-wait-btn" href="${m.href}">${m.btn}</a></section>`;
}
function csLive(kind) {
  const live = kind === 'live';
  app.innerHTML = layout('home', csHtml(live
    ? { name: LIVE_EX.name, phase: 'run', tone: 'ok', book: '10,000', ledger: '10,000', total: '10,000좌', transfer: '• 기록 반영 확인', transferTone: 'ok', at: '2026-11-30 15:00' }
    : { name: 'WattON Pilot 0.9', phase: 'close', tone: 'ok', book: '0', ledger: '0', total: '10,000좌', transfer: '• 기록 반영 확인', transferTone: 'ok', at: '2026-10-07 10:00' }));
}
function liveWaitView(kind) {
  const nm = LIVE_EX.name;
  const M = {
    report: { title: '사업의 실적을 들려줄 시간을 준비해요', sub: '사업 운영이 마무리되면 매출과 비용을 제출하고 증권사 검토 결과를 확인할 수 있어요.', card: '실적 제출 시점을 기다리고 있어요', desc: '현재는 사업 운영 중이에요. 증권사가 분배 회차를 등록하면<br>제출할 수 있어요. 준비가 되면 이곳에서 안내해 드려요.', btn: '현재 사업 현황 확인', href: '#/live/home', phase: 'run' },
    profit: { title: '성과를 나누는 다음 단계', sub: '실적이 확정되면 계약에 따른 분배금 산정 결과가 제공됩니다.', card: '사업 실적 확정을 기다리고 있어요', desc: '확정 전 매출과 손익으로 분배금을 산정하지 않습니다. 우리투자증권이 실적<br>검토와 계약 확인을 마친 뒤 안내합니다.', btn: '현재 사업 현황 확인', href: '#/live/home', phase: 'run' },
    payout: { title: '분배금 지급은 다음 순서예요', sub: '분배금이 확정되면 지급 요청과 처리 결과를 확인할 수 있어요.', card: '분배금 확정을 기다리고 있어요', desc: '이익 분배가 확정되면 지급을 요청할 수 있어요.<br>지급 요청 이후의 처리 결과는 이곳에서 확인해요.', btn: '이익 분배 단계 확인', href: '#/live/profit', phase: 'run' },
    closure: { title: '사업 종료는 마지막 단계예요', sub: '분배와 최종 정산이 끝나면 증권사가 권리 소멸과 최종 대사를 진행해요.', card: '종료 절차를 기다리고 있어요', desc: '사업이 운영 중이라 종료 절차가 시작되지 않았어요.<br>필수 금융 업무가 끝난 뒤 종료 결과를 안내해 드려요.', btn: '현재 사업 현황 확인', href: '#/live/home', phase: 'run' },
  }[kind];
  app.innerHTML = layout('home', waitHtml({ ...M, top: pfTop(nm, M.phase) }));
}

function liveInfoView() {
  const d = LIVE_EX;
  const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  app.innerHTML = layout('home', `${pfTop(d.name, 'run')}
    <div class="pf-title"><h1>${esc(d.name)} 사업 정보</h1><em class="pf-chip blue">• 사업 운영 중</em></div><p class="pf-sub">발행된 증권과 사업의 확정 정보입니다.</p>
    <section class="pf-card"><dl class="pf-lines">${row('사업 내용', '우리 동네를 잇는 전기차 충전 인프라')}${row('증권명', esc(d.name))}${row('확정 조달금액', '1억원')}${row('총 발행 좌수', `${group(String(d.units))}좌`)}${row('최초 발행가격', `${group(String(d.issue))}원`)}${row('사업 기간', '2026-06-01 ~ 2027-11-30 (18개월)')}${row('투자자 이익 배분율', '40%')}${row('데이터 기준 시점', d.asOf)}</dl>
      <a class="pf-btn ghost" href="#/live/home">사업 홈으로 돌아가기</a></section>`);
}

function supportView() {
  app.innerHTML = layout('home', waitHtml({ title: '전담 지원을 준비하고 있어요', sub: '금융 업무가 궁금하실 때 도움을 받을 수 있도록 준비 중이에요.', card: '전담 지원 안내를 준비하고 있어요', desc: '지원 채널이 준비되면 이곳에서 안내해 드려요.', btn: '프로젝트 홈으로', href: '#/' }));
}

function liveHomeView() {
  const d = LIVE_EX;
  const cur = d.pts.at(-1).price;
  const diff = cur - d.issue;
  const pct = Math.abs((diff / d.issue) * 100).toFixed(2);
  const sign = diff < 0 ? '−' : '+';
  const row = (k, v, c = '') => `<li><span>${k}</span><b class="${c}">${v}</b></li>`;
  app.innerHTML = layout('home', `
    <div class="lh-top">
      <div class="gp-crumb"><a href="#/">성장</a><i>›</i><a href="#/live/home">${esc(d.name)}</a><i>›</i><span>시장 현황</span></div>
    </div>
    <h1 class="lh-title">시장의 반응을 한눈에</h1>
    <p class="hs-sub">발행한 증권의 실제 체결가격과 허용된 거래 집계를 확인하세요.</p>
    <div class="hs-grid">
      <section class="hs-card lh-chart">
        <div class="lh-head"><h2>증권 가격 및 거래량</h2><span class="lh-basis">• 최근 체결 기준</span></div>
        <div class="lh-price"><b>${group(String(cur))}</b><small>원</small><span class="down">${sign}${group(String(Math.abs(diff)))}원 (${sign}${pct}%)</span></div>
        <div class="lh-sub"><span>최초 발행가격 대비 · ${group(String(d.issue))}원</span>
          <span class="lh-range" role="group" aria-label="기간"><button data-act="live-range" data-r="1m">1개월</button><button data-act="live-range" data-r="3m">3개월</button><button data-act="live-range" data-r="all" class="on">전체</button></span></div>
        <div id="liveChart">${liveChart('all')}</div>
      </section>
      <section class="hs-card"><h2>발행 및 거래 정보</h2><ul>
        ${row('증권명', esc(d.name))}${row('최초 발행가격', `${group(String(d.issue))}원`)}${row('최근 체결가격', `${group(String(cur))}원`)}
        ${row('발행가 대비 등락률', `${sign}${pct}%`, 'blue')}${row('총 발행 좌수', `${group(String(d.units))}좌`)}
        ${row('최근 체결일시', d.lastAt)}${row('데이터 기준시점', d.asOf)}${row('권리자 집계', 'API 제공 범위 확인 중')}
      </ul><p class="lh-note">발행인을 위한 집계 정보입니다. 개별 권리자와 거래 상대방의 정보는 제공하지 않습니다.</p></section>
    </div>`);
}

/* WattON Pilot 0.9 (예시 종료 사업): 실적 / 이익 분배 / 지급 결과 */
function pilotSection(kind) {
  const nm = 'WattON Pilot 0.9';
  if (kind === 'profit') {
    app.innerHTML = layout('home', pfProfitHtml({
      name: nm, phase: 'close', title: '함께 만든 성과, 약속한 만큼 나눠요', chip: '분배금 산정 완료', tone: 'ok', stateText: '지급 완료',
      sub: '투자계약에 따른 전체 이익 분배 결과입니다.', profitLabel: '확정 사업 손익', profit: '1억원', pct: '40', zero: false, investor: '4,000만원', company: '6,000만원',
      steps: [{ t: '사업 실적 확정', s: '증빙 검토에 따른 확정 손익 확인', done: true }, { t: '기준일 권리자 확정', s: '증권사 확인 결과에 따른 권리 확인', done: true }, { t: '계약에 따른 분배금 산정', s: '전체 분배금 4,000만원', done: true }, { t: '지급 처리', s: '지급 처리 완료', done: true }],
      btn: { label: '지급 결과 확인', href: '#/history/pilot/payout' }, fine: '개별 권리자 정보는 제공되지 않아요. 기업 귀속 이익은 송금액이 아니에요.',
    }));
    return;
  }
  if (kind === 'payout') {
    app.innerHTML = layout('home', pfPayoutHtml({
      name: nm, phase: 'close', title: '약속한 분배, 처리 결과를 확인해요', chip: '지급 완료', tone: 'ok', bigLabel: '실제 지급액', big: '4,000만원',
      rows: [['지급 요청 상태', '접수 완료'], ['분배 예정액', '4,000만원'], ['실제 지급액', '40,000,000원'], ['지급 처리일시', '2026-10-06 14:30'], ['지급 처리 결과', '정상 처리', 'ok']],
      steps: [{ t: '분배 지급 결과 확인', s: '실제 처리 결과와 일시를 확인했어요', done: true }, { t: '권리 소멸 및 최종 대사', s: '권리 소멸과 최종 대사가 완료됐어요', done: true }, { t: '사업 종료 확인', s: '필수 금융 업무가 모두 완료됐어요', done: true }],
      btn: { label: '사업 종료 현황', href: '#/history/pilot' },
    }));
    return;
  }
  const row = (k, v) => `<li><span>${k}</span><b>${v}</b></li>`;
  const ok = (t) => `<b class="hs-ok">• ${t}</b>`;
  const C = {
    report: ['실적 제출 및 검토 결과', '실적이 확정되었어요', [
      ['실적 기록', [row('실제 매출', '500,000,000원'), row('실제 비용', '400,000,000원'), row('확정 손익', '100,000,000원'), row('사업 진행 현황', '시제품 양산 완료 및 정산 완료')]],
      ['증권사 검토', [row('검토 결과', ok('확정')), row('제출 버전', 'v1'), row('확정 일시', '2026-10-03 11:00'), row('반려 이력', '없음')]],
    ]],
  }[kind];
  app.innerHTML = layout('home', `
    <div class="gp-crumb"><a href="#/">성장</a><i>›</i><span>WattON Pilot 0.9</span><i>›</i><span>${C[0]}</span></div>
    <div class="hs-title"><h1>${C[1]}</h1><span class="hs-state">• 사업 종료 · 읽기 전용</span></div>
    <p class="hs-sub">WattON Pilot 0.9의 ${C[0]} 기록입니다. 새로운 업무를 요청할 수 없습니다.</p>
    <div class="hs-grid">${C[2].map(([t, rows]) => `<section class="hs-card"><h2>${t}</h2><ul>${rows.join('')}</ul></section>`).join('')}</div>
    <section class="hs-band"><div><h3>대표님의 다음 성장도 함께하겠습니다</h3><p>쌓아온 금융 경험을 바탕으로 새로운 사업을 준비해 보세요.</p></div><a class="gp-cta" href="#/projects/new">새로운 사업 준비하기</a></section>`);
}

function historyRecordView() {
  const row = (k, v) => `<li><span>${k}</span><b>${v}</b></li>`;
  const ok = (t) => `<b class="hs-ok">• ${t}</b>`;
  app.innerHTML = layout('home', `
    <div class="gp-crumb"><a href="#/">성장</a><i>›</i><span>WattON Pilot 0.9</span></div>
    <div class="hs-title"><h1>WattON Pilot 0.9의 성장 기록</h1><span class="hs-state">• 사업 종료 · 읽기 전용</span></div>
    <p class="hs-sub">완료된 사업의 읽기 전용 기록입니다. 새로운 업무를 요청할 수 없습니다.</p>
    <div class="hs-grid">
      <section class="hs-card"><h2>최종 사업 성과</h2><ul>
        ${row('확정 매출', '500,000,000원')}${row('확정 비용', '400,000,000원')}${row('확정 손익', '100,000,000원')}
        ${row('투자자 전체 이익 분배금', '40,000,000원')}${row('기업 귀속 이익', '60,000,000원')}${row('지급 처리일시', '2026-10-06 14:30')}
      </ul></section>
      <section class="hs-card"><h2>금융 업무 완료 기록</h2><ul>
        ${row('증권 계좌부 관리', ok('완료'))}${row('최종 분배 지급', ok('정상 처리'))}${row('증권 권리 소멸', ok('완료'))}${row('최종 대사 결과', ok('정상'))}
        ${row('사업 종료일시', '2026-10-07 10:00')}
      </ul><a class="hs-link" href="#/history/pilot">종료 기록 보기 &nbsp;›</a></section>
    </div>
    <section class="hs-band"><div><h3>대표님의 다음 성장도 함께하겠습니다</h3><p>쌓아온 금융 경험을 바탕으로 새로운 사업을 준비해 보세요.</p></div>
      <a class="gp-cta" href="#/projects/new">새로운 사업 준비하기</a></section>`);
}

/* ---------- 사업 단계 안내 페이지(종료·진행·준비 공통 디자인) ---------- */
const wonShort = (n) => {
  try {
    const v = BigInt(n); const neg = v < 0n; const a = neg ? -v : v;
    const t = a % 100000000n === 0n ? `${a / 100000000n}억원` : a % 10000n === 0n ? `${group(String(a / 10000n))}만원` : `${group(String(a))}원`;
    return (neg ? '−' : '') + t;
  } catch { return '-'; }
};

function completionView(d, active = 'home') {
  const stat = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
  const tag = { done: '<i class="hc-done">• 완료</i>', now: '<i class="hc-now">• 진행 중</i>', wait: '<i class="hc-wait">대기</i>' };
  const step = (x) => `<div class="hc-step ${x.state}"><b>${x.name}</b>${tag[x.state]}<small>${x.date ?? '-'}</small><small>${x.note ?? ''}</small></div>`;
  app.innerHTML = layout(active, `
    <article class="hc-card">
      <section class="hc-hero">
        <div class="hc-hero-text">
          <span class="hc-badge ${d.tone ?? ''}">• ${d.badge}</span>
          <h1>${d.title}</h1>
          <p>${d.sub}</p>
          <small>${esc(d.caption)}</small>
        </div>
        <img class="hc-hero-img" src="${d.img}" alt="" aria-hidden="true">
      </section>
      <section class="hc-stats">${d.stats.map(([k, v]) => stat(k, v)).join('')}</section>
      <section class="hc-flow">
        <div class="hc-flow-head"><h2>${d.flowTitle}</h2><span class="hc-ok ${d.flowTone ?? ''}">• ${d.flowTag}</span></div>
        <div class="hc-steps ${d.steps.length > 4 ? 'c3' : ''}">${d.steps.map(step).join('')}</div>
        <p class="hc-note">${d.note}</p>
      </section>
      <section class="hc-foot">${d.foot.map((f) => `<a class="gp-btn ${f.primary ? 'hc-primary' : 'white'}" href="${f.href}">${f.label}</a>`).join('')}</section>
    </article>`);
}

function historyView() {
  completionView({
    badge: '모든 금융 업무 완료', title: '대표님, 또 하나의 여정을<br>마치셨네요!',
    sub: '사업의 시작부터 마지막 금융 업무까지,<br>우리투자증권과 함께해 주셔서 감사합니다.', caption: 'WattON Pilot 0.9 · 종료 기록', img: 'img/history-wibee.jpg',
    stats: [['확정 조달금액', '1억원'], ['사업 운영 기간', '18개월'], ['최종 확정 손익', '1억원'], ['최종 이익 분배금', '4,000만원']],
    flowTitle: '시작의 약속부터, 마지막 확인까지', flowTag: '정상 종료',
    steps: [
      { name: '실적 확정', state: 'done', date: '2026-10-03', note: '증권사 검토 완료' }, { name: '분배 지급', state: 'done', date: '2026-10-06', note: '40,000,000원 처리' },
      { name: '권리 소멸', state: 'done', date: '2026-10-07', note: '소멸 처리 완료' }, { name: '최종 대사', state: 'done', date: '2026-10-07', note: '최종 확인 정상' },
    ],
    note: '종료 확인: 2026-10-07 10:00 KST · 권리 소멸 및 최종 대사를 포함한 금융 업무 완료 기준',
    foot: [{ label: '성장 이력 보기', href: '#/history/pilot/record' }, { label: '새로운 사업 준비하기', href: '#/projects/new', primary: true }],
  });
}

/* 실제(등록한) 사업의 "사업 종료" 화면: 종료 전에는 진행 상태에 맞게 같은 디자인으로 보여준다 */
async function closureView(pid, p) {
  const sid = p.security?.securityId ?? null;
  const v = p.submittedVersion ?? {};
  const [dist, clo, pay, reps] = sid ? await Promise.all([
    tryGet(`/issuer/securities/${sid}/distribution-rounds`), tryGet(`/issuer/securities/${sid}/closure`),
    tryGet(`/issuer/projects/${pid}/funding-payout`), tryGet(`/issuer/securities/${sid}/performance-reports`),
  ]) : [{}, {}, {}, {}];
  const d0 = dist.data?.items?.[0]; const c = clo.data; const last = reps.data?.items?.at(-1);
  const zero = !!d0 && d0.investorConfirmedAmount != null && /^0+$/.test(String(d0.investorConfirmedAmount));
  const closed = c?.status === 'COMPLETED';
  const closing = !!c && !closed;
  const mo = v.startAt && v.endAt ? monthsBetween(v.startAt, v.endAt) : null;
  const confirmed = last?.status === 'APPROVED';
  const steps = [
    { name: '실적 확정', state: confirmed ? 'done' : ['SUBMITTED', 'UNDER_REVIEW'].includes(last?.status) ? 'now' : 'wait', date: confirmed ? ymd(d0?.confirmedAt) : '-', note: confirmed ? '증권사 검토 완료' : ['SUBMITTED', 'UNDER_REVIEW'].includes(last?.status) ? '증권사 검토 중' : '실적 제출 전' },
    { name: '분배 지급', state: d0?.status === 'COMPLETED' ? 'done' : ['CONFIRMED', 'PAYING'].includes(d0?.status) ? 'now' : 'wait', date: d0?.status === 'COMPLETED' ? ymd(d0.confirmedAt) : '-',
      note: d0?.status === 'COMPLETED' ? (zero ? '분배금 0원 · 지급 없이 정상 완료' : `${won(d0.investorConfirmedAmount)} 처리`) : d0?.status === 'PAYING' ? '지급 처리 중' : d0?.status === 'CONFIRMED' ? '지급 요청 필요' : '분배 확정 전' },
    { name: '권리 소멸', state: closed ? 'done' : closing ? 'now' : 'wait', date: closed ? ymd(c.reconciledAt) : '-', note: closed ? '소멸 처리 완료' : closing ? '소멸 진행 중' : '종료 절차 전' },
    { name: '최종 대사', state: closed && c.reconciliationStatus === 'APPLIED' ? 'done' : closing ? 'now' : 'wait', date: closed ? ymd(c.reconciledAt) : '-', note: closed ? '최종 확인 정상' : c?.reconciliationStatus === 'MISMATCH' ? '불일치 확인 중' : closing ? '대사 확인 중' : '종료 후 확인' },
  ];
  const stats = [
    ['확정 조달금액', pay.data?.raisedAmount ? wonShort(pay.data.raisedAmount) : v.targetAmount ? wonShort(v.targetAmount) : '-'],
    ['사업 운영 기간', mo != null ? `${mo}개월` : '-'],
    ['최종 확정 손익', d0?.confirmedProfit != null ? wonShort(d0.confirmedProfit) : '확정 전'],
    ['최종 이익 분배금', d0?.investorConfirmedAmount != null ? wonShort(d0.investorConfirmedAmount) : '확정 전'],
  ];
  const foot = [{ label: closed ? '성장 이력 보기' : '실적 제출 및 검토 결과', href: `#/projects/${pid}/distribution` }];
  if (closed) foot.push({ label: '새로운 사업 준비하기', href: '#/projects/new', primary: true });
  let cfg;
  if (closed) {
    cfg = { badge: '모든 금융 업무 완료', title: '대표님, 또 하나의 여정을<br>마치셨네요!', sub: '사업의 시작부터 마지막 금융 업무까지,<br>우리투자증권과 함께해 주셔서 감사합니다.', img: 'img/history-wibee.jpg', flowTag: '정상 종료', flowTone: '',
      note: `종료 확인: ${dt(c.reconciledAt)} · 권리 소멸 및 최종 대사를 포함한 금융 업무 완료 기준` };
  } else if (closing) {
    cfg = { badge: '종료 절차 진행 중', tone: 'blue', title: '종료 절차를<br>확인하고 있어요', sub: '신규 거래가 중단되었고, 미확정 거래와 미지급 건,<br>최종 대사를 증권사가 확인하고 있습니다.', img: 'img/closure-progress.png', flowTag: '종료 대기', flowTone: 'warn',
      note: '종료 확정이 아닙니다. 미확정 거래나 미완료 지급이 있으면 종료가 확정되지 않습니다.' };
  } else if (sid) {
    cfg = { badge: '사업 운영 중', tone: 'blue', title: '사업이 순조롭게<br>이어지고 있어요', sub: '실적 제출과 이익 분배, 마지막 확인까지<br>우리투자증권이 함께합니다.', img: 'img/closure-progress.png', flowTag: '종료 전', flowTone: 'warn',
      note: '종료 절차는 분배와 최종 정산이 끝난 뒤 증권사가 시작합니다.' };
  } else {
    cfg = { badge: '발행 전', tone: 'blue', title: '아직 종료 단계가<br>아니에요', sub: '증권 발행이 끝난 뒤 실적 제출, 이익 분배,<br>종료 절차가 차례로 이어집니다.', img: 'img/growth-wide.jpg', flowTag: '시작 전', flowTone: 'warn',
      note: '발행·조달금 단계까지 진행되면 이곳에서 종료까지의 과정을 확인할 수 있습니다.' };
  }
  completionView({ ...cfg, caption: `${p.project.name} · ${closed ? '종료 기록' : '진행 현황'}`, stats, flowTitle: '시작의 약속부터, 마지막 확인까지', steps, foot });
}

/* 준비 중인 사업 홈 (같은 디자인) */
async function prepView(pid) {
  state.nav = { pid, tab: null };
  app.innerHTML = layout('home', skeleton);
  const p = await api.get(`/issuer/projects/${pid}`);
  const sid = p.security?.securityId ?? null;
  const v = p.submittedVersion ?? {};
  const [rev, ap, off, pay] = await Promise.all([
    tryGet(`/issuer/projects/${pid}/review`), tryGet(`/issuer/projects/${pid}/issuance-applications`),
    sid ? tryGet(`/issuer/projects/${pid}/offering`) : { missing: true }, sid ? tryGet(`/issuer/projects/${pid}/funding-payout`) : { missing: true },
  ]);
  const a = ap.data?.issuanceApplication;
  const contract = a?.contractAvailable ? await tryGet(`/issuer/issuance-applications/${a.applicationId}/contract`) : null;
  const done = [true, rev.data?.status === 'APPROVED', a?.status === 'APPROVED', contract?.data?.status === 'ACCEPTED', ['ALLOCATED', 'PAYMENT_CONFIRMED', 'COMPLETED'].includes(off.data?.offeringStatus), pay.data?.status === 'PAID'];
  const names = ['사업 등록', '심사', '발행 신청', '계약 체결', '공모', '발행·조달금'];
  const notes = [
    ['사업 정보 등록 완료', ''], [rev.data?.status === 'REJECTED' ? '심사 반려' : '증권사 심사', rev.data?.status === 'APPROVED' ? '승인 완료' : p.project.status === 'DRAFT' ? '서류 첨부·심사 신청 필요' : '심사 진행 중'],
    ['발행 신청', a ? (a.status === 'APPROVED' ? '승인 완료' : '접수 완료') : '심사 승인 후 신청'], ['투자계약 체결', contract?.data?.status === 'ACCEPTED' ? '체결 완료' : '계약 동의 필요'],
    ['공모·청약', off.data ? '모집 성립' : '증권 생성 후 시작'], ['발행·조달금 지급', pay.data ? '지급 완료' : '공모 성립 후 진행'],
  ];
  const nowIdx = done.indexOf(false);
  const steps = names.map((n, i) => ({ name: n, state: done[i] ? 'done' : i === nowIdx ? 'now' : 'wait', date: '-', note: i === 0 ? ymd(p.project.createdAt) + ' 등록' : notes[i][1] }));
  const mo = v.startAt && v.endAt ? monthsBetween(v.startAt, v.endAt) : null;
  const cur = nowIdx === -1 ? '모든 준비 단계 완료' : names[nowIdx];
  completionView({
    badge: '사업 준비 중', tone: 'blue', title: '대표님, 사업의 첫걸음을<br>준비하고 있어요',
    sub: '등록부터 심사, 발행 신청, 공모까지<br>우리투자증권이 단계마다 함께합니다.', caption: `${p.project.name} · 현재 단계: ${cur}`, img: 'img/prep-friends.jpg',
    stats: [['목표 조달금액', v.targetAmount ? wonShort(v.targetAmount) : '-'], ['총 발행 예정 좌수', v.targetAmount ? `${group(String(BigInt(v.targetAmount) / 10000n))}좌` : '-'],
      ['사업 기간', mo != null ? `${mo}개월` : '-'], ['승인 금액', rev.data?.approvedAmount ? wonShort(rev.data.approvedAmount) : '심사 후 확정']],
    flowTitle: '첫 약속부터, 발행까지', flowTag: nowIdx === -1 ? '준비 완료' : '준비 진행 중', flowTone: nowIdx === -1 ? '' : 'warn', steps,
    note: '증권 발행·조달금 지급까지 끝나면 사업이 "진행 중인 사업"으로 옮겨집니다.',
    foot: [{ label: '단계별 상세 보기', href: `#/projects/${pid}/overview`, primary: true }],
  });
}

/* 기업 등록 상태 안내: 승인 전/반려 시 사유와 함께 알려준다 (승인되면 표시 없음) */
function companyNotice(style = '') {
  const c = state.company;
  if (!c || !c.registrationStatus || c.registrationStatus === 'APPROVED') return '';
  if (c.registrationStatus === 'REJECTED') {
    return `<div class="callout red" ${style ? `style="${style}"` : ''}><b>기업 등록이 반려되었습니다.</b><br>반려 사유: ${esc(c.reason || '사유가 전달되지 않았습니다. 증권사에 문의해 주세요.')}<br>승인된 기업만 사업을 등록할 수 있습니다. 기업 정보를 보완해 다시 등록을 요청해 주세요.</div>`;
  }
  return `<div class="callout warn" ${style ? `style="${style}"` : ''}><b>기업 등록 승인을 기다리고 있습니다.</b><br>증권사가 기업 등록을 검토하고 있으며, 승인 후 사업을 등록할 수 있습니다.</div>`;
}

const NOTICES = [
  { id: 1, tag: '안내', title: '[안내] 사업 운영 현황 확인 방법', body: '사업 운영 현황은 왼쪽 메뉴의 "사업 현황"에서 확인할 수 있어요. 증권 가격과 거래 현황, 증권 관리 상태를 한 화면에서 볼 수 있어요.' },
  { id: 2, tag: '공지', title: '[공지] 증권 관리 결과가 업데이트됐어요', body: '"증권 관리 결과"에서 계좌부와 분산원장의 대사 결과를 확인할 수 있어요. 대사가 끝나기 전에는 정상 확정으로 표시하지 않아요.' },
  { id: 3, tag: '안내', title: '[안내] 이익 분배 일정 확인하기', body: '실적이 확정되면 "이익 분배"에서 분배금 산정 결과를, "지급 결과"에서 지급 처리 결과를 확인할 수 있어요.' },
];

function noticesView(id) {
  app.innerHTML = layout('home', `<div class="gp-crumb"><a href="#/">성장</a><i>›</i><span>공지사항</span></div>
    <div class="pf-title"><h1>공지사항</h1></div><p class="pf-sub">우리투자증권이 전하는 새 소식입니다.</p>
    <section class="pf-card db-notices">${NOTICES.map((n) => `<details ${String(n.id) === String(id) ? 'open' : ''}><summary><em>${n.tag}</em><span>${n.title}</span></summary><p>${n.body}</p></details>`).join('')}</section>`);
}

const DB_TABS = [['all', '전체'], ['live', '운영 중'], ['prep', '준비 중'], ['done', '종료']];
function dbTableHtml(rows, f) {
  const n = (k) => (k === 'all' ? rows.length : rows.filter((r) => r.tone === k).length);
  const list = f === 'all' ? rows : rows.filter((r) => r.tone === f);
  return `<div class="db-tabs" role="tablist">${DB_TABS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === f}" class="${k === f ? 'on' : ''}" data-act="db-tab" data-f="${k}">${l} ${n(k)}</button>`).join('')}</div>
    <table class="db-tbl"><thead><tr><th>사업명</th><th>상태</th><th>확정 조달금액</th></tr></thead><tbody>
    ${list.length ? list.map((r) => `<tr><td><a href="${r.href}">${esc(r.name)}</a></td><td><a href="${r.href}"><span class="db-st ${r.tone}"><i></i>${r.chip}</span></a></td><td><a href="${r.href}">${r.amount ? wonShort(r.amount).replace('원', ' 원') : '-'}</a></td></tr>`).join('') : '<tr><td colspan="3" class="db-none">해당하는 사업이 없습니다.</td></tr>'}
    </tbody></table>`;
}

async function homeView() {
  app.innerHTML = layout('home', skeleton);
  const list = await api.get('/issuer/projects?page=0&size=20');
  state.projects = list.items;
  const c = state.company;
  const ongoing = list.items.filter((x) => x.lifecycleStatus !== 'EXTINGUISHED');
  const done = list.items.filter((x) => x.lifecycleStatus === 'EXTINGUISHED');
  const details = await Promise.all(ongoing.map(async (x) => {
    try { return await api.get(`/issuer/projects/${x.projectId}`); } catch { return null; }
  }));
  const stages = await Promise.all(ongoing.map((x, i) => projectStage(x, details[i])));
  const isLive = (x) => ['ISSUED', 'CLOSING', 'REDEEMING'].includes(x.lifecycleStatus);
  const sums = await Promise.all(ongoing.map(async (x) => {
    if (!isLive(x) || !x.securityId) return null;
    try { return await api.get(`/issuer/securities/${x.securityId}/summary`); } catch { return null; }
  }));
  const liveIdx = ongoing.map((_, i) => i).filter((i) => isLive(ongoing[i]));
  const prepIdx = ongoing.map((_, i) => i).filter((i) => !isLive(ongoing[i]));
  const card = (x, i) => {
    const d0 = details[i];
    const v = details[i]?.submittedVersion ?? {};
    const target = v.targetAmount ?? null;
    const units = target ? group(String(BigInt(target) / 10000n)) : '-';
    const mo = v.startAt && v.endAt ? monthsBetween(v.startAt, v.endAt) : null;
    const stateLabel = x.lifecycleStatus ? (ST.security[x.lifecycleStatus]?.[0] ?? x.lifecycleStatus) : (ST.review[x.reviewStatus]?.[0] ?? '준비 중');
    const running = ['ISSUED', 'CLOSING', 'REDEEMING'].includes(x.lifecycleStatus);
    const stage = stages[i];
    return `<article class="gp-card">
      <div class="gp-card-top"><div><h3>${esc(x.name)}</h3><p>${esc(d0?.project?.createdAt ? day(d0.project.createdAt) + ' 등록' : '')}${v.description ? ` · ${esc(String(v.description).slice(0, 40))}…` : ''}</p></div>
        <span class="gp-state">• ${running ? '사업 운영 중' : esc(stateLabel)}</span></div>
      <div class="gp-metrics">
        <div><span>확정 조달금액</span><b>${target ? `${eok(target)}<small>원</small>` : '-'}</b></div>
        <div><span>총 발행 좌수</span><b>${units}<small>좌</small></b></div>
        <div><span>사업기간${mo != null ? ` · ${mo}개월` : ''}</span><strong>${ymd(v.startAt)} ~ ${ymd(v.endAt)}</strong></div>
      </div>
      <div class="gp-card-foot"><span class="gp-stage ${stage[1]}">• ${esc(stage[0])}</span>
        <span class="gp-btns">
        <a class="gp-btn" href="#/prep/${esc(x.projectId)}">자세히 보기</a></span></div>
    </article>`;
  };
  const liveHtml = (o) => {
    const sm = o.sm;
    const trade = sm ? `
      <div class="gp-mts"><div class="gp-mts-head"><b>MTS 거래 현황</b>${badge('trading', sm.tradingStatus)}</div>
        <div class="gp-mts-grid">
          <div><span>체결 건수</span><b>${esc(sm.tradeCount)}<small>건</small></b></div>
          <div><span>체결 수량</span><b>${group(String(sm.tradeQuantity))}<small>좌</small></b></div>
          <div><span>체결 금액</span><b>${group(String(sm.tradeAmount))}<small>원</small></b></div>
          <div><span>유효 수량</span><b>${group(String(sm.activeQuantity))}<small>좌</small></b></div>
          <div><span>권리자 수</span><b>${esc(sm.holderCount)}<small>명</small></b></div>
        </div></div>` : '';
    const now = o.stage[2] ?? 0;
    const ops = ['실적 제출', '실적 확정', '분배 확정', '지급 완료', '종료'].map((n, k) => `<span class="${k < now ? 'done' : k === now ? 'now' : ''}"><i>${k < now ? '✓' : k + 1}</i>${n}</span>`).join('');
    return `<article class="gp-card gp-live">
      <div class="gp-card-top"><div><h3>${esc(o.name)}</h3><p>${esc(o.desc)}</p></div>
        <span class="gp-state">• ${esc(o.state)}</span></div>
      <div class="gp-metrics">
        <div><span>확정 조달금액</span><b>${o.target ? `${eok(o.target)}<small>원</small>` : '-'}</b></div>
        <div><span>총 발행 좌수</span><b>${o.units}<small>좌</small></b></div>
        <div><span>사업기간${o.mo != null ? ` · ${o.mo}개월` : ''}</span><strong>${esc(o.period)}</strong></div>
      </div>
      ${trade}
      <div class="gp-card-foot"><span class="gp-stage ${o.stage[1]}">• ${esc(o.stage[0])}</span>
        <span class="gp-btns"><a class="gp-btn" ${o.homeHref}>자세히 보기</a></span></div>
    </article>`;
  };
  const liveCard = (i) => {
    const x = ongoing[i];
    const v = details[i]?.submittedVersion ?? {};
    const sm = sums[i];
    const target = v.targetAmount ?? null;
    return liveHtml({
      name: x.name, desc: v.description ? `${String(v.description).slice(0, 48)}…` : '발행인 사업',
      state: ['CLOSING', 'REDEEMING'].includes(x.lifecycleStatus) ? '종료 대기 · 거래 중단' : '사업 운영 중',
      target, units: sm?.issuedQuantity && sm.issuedQuantity !== '0' ? group(sm.issuedQuantity) : (target ? group(String(BigInt(target) / 10000n)) : '-'),
      mo: v.startAt && v.endAt ? monthsBetween(v.startAt, v.endAt) : null, period: `${ymd(v.startAt)} ~ ${ymd(v.endAt)}`,
      sm, stage: stages[i],
      tradeHref: `href="#/projects/${esc(x.projectId)}/trading"`, homeHref: `href="#/projects/${esc(x.projectId)}"`,
    });
  };
  const exampleLive = () => liveHtml({
    name: 'WattON Charge 1.0', example: true, desc: '우리 동네를 잇는 전기차 충전 인프라',
    state: '사업 운영 중', target: '100000000', units: '10,000', mo: 18, period: '2026-06-01 ~ 2027-11-30',
    sm: { tradingStatus: 'OPEN', tradeCount: 23, tradeQuantity: '1240', tradeAmount: '12150000', activeQuantity: '10000', holderCount: 4 },
    stage: ['실적 제출이 필요합니다', 'warn', 0],
    tradeHref: 'href="#/" data-act="soon"', homeHref: 'href="#/live/home"',
  });
  // 종료된 사업: 기간·최종 확정 손익·금융 업무 결과를 API 조회 결과로 채운다
  const wonUnit = (n) => {
    try {
      const v = BigInt(n); const neg = v < 0n; const a = neg ? -v : v;
      const t = a % 100000000n === 0n ? `${a / 100000000n}억원` : a % 10000n === 0n ? `${group(String(a / 10000n))}만원` : `${group(String(a))}원`;
      return (neg ? '−' : '') + t;
    } catch { return '-'; }
  };
  const doneInfo = await Promise.all(done.map(async (x) => {
    const [pd, dist, clo] = await Promise.all([
      tryGet(`/issuer/projects/${x.projectId}`), x.securityId ? tryGet(`/issuer/securities/${x.securityId}/distribution-rounds`) : null,
      x.securityId ? tryGet(`/issuer/securities/${x.securityId}/closure`) : null,
    ]);
    const v = pd?.data?.submittedVersion;
    const profit = dist?.data?.items?.[0]?.confirmedProfit;
    const closed = clo?.data?.status === 'COMPLETED' && clo.data.reconciliationStatus === 'APPLIED';
    return {
      projectId: x.projectId, name: x.name, target: v?.targetAmount ?? null,
      period: v?.startAt && v?.endAt ? `${ymd(v.startAt)} ~ ${ymd(v.endAt)}` : '-',
      profit: profit != null ? wonUnit(profit) : '-',
      result: closed ? '지급·권리 소멸·최종 대사 완료' : '사업 종료',
    };
  }));
  const past = [
    ...doneInfo.map((x) => ({ name: x.name, period: x.period, raised: x.profit, result: x.result, id: x.projectId })),
    { name: 'WattON Pilot 0.9', period: '2025-04-01 ~ 2026-09-30', raised: '1억원', result: '지급·권리 소멸·최종 대사 완료', demo: true },
  ];
  const rows = [
    ...liveIdx.map((i) => ({ name: ongoing[i].name, chip: '운영 중', tone: 'live', amount: details[i]?.submittedVersion?.targetAmount ?? null, href: `#/projects/${esc(ongoing[i].projectId)}` })),
    { name: LIVE_EX.name, chip: '운영 중', tone: 'live', amount: '100000000', href: '#/live/home' },
    ...prepIdx.map((i) => ({ name: ongoing[i].name, chip: '준비 중', tone: 'prep', amount: details[i]?.submittedVersion?.targetAmount ?? null, href: `#/prep/${esc(ongoing[i].projectId)}` })),
    ...doneInfo.map((x) => ({ name: x.name, chip: '정상 종료', tone: 'done', amount: x.target, href: `#/projects/${esc(x.projectId)}/closure` })),
    { name: 'WattON Pilot 0.9', chip: '정상 종료', tone: 'done', amount: '100000000', href: '#/history/pilot' },
  ];
  const d = LIVE_EX;
  const mStart = new Date(d.end); mStart.setUTCDate(1);
  const monthVol = d.pts.filter((q) => q.t >= Date.UTC(mStart.getUTCFullYear(), mStart.getUTCMonth(), 1)).reduce((a, q) => a + q.vol, 0);
  const monthPct = Math.round((monthVol / d.units) * 1000) / 10;
  const who = String(c?.name ?? '').replace('(주)', '').trim();
  const arrow = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const quick = (ico, label, href) => `<a class="db-quick" href="${href}"><i>${ico}</i><span>${label}</span>${arrow}</a>`;
  app.innerHTML = layout('home', `
    <section class="gp-banner gp-banner-full">
      <img class="gp-banner-bg" src="img/growth-wide.jpg" alt="" aria-hidden="true">
      <div class="gp-banner-text"><span class="gp-eyebrow">GROWING TOGETHER</span><h2>안녕하세요, ${esc(who)} 대표님</h2>
        <p>진행 중인 사업 ${liveIdx.length + 1}개 · 준비 중인 사업 ${prepIdx.length}개 · 함께해 온 사업 ${past.length}개<br>우리투자증권과 쌓아가는 금융의 기록입니다.</p></div>
      <a class="gp-cta gp-banner-cta" href="#/projects/new">새로운 사업 준비하기</a>
    </section>
    ${companyNotice('margin: 72px 0 8px; position: relative; z-index: 2;')}
    <div class="gp-sec"><h2>진행 중인 사업</h2><i class="gp-cnt">| ${liveIdx.length + 1}건</i></div>
    <div class="db-row">
      <section class="db-card db-main">
        <div class="db-title"><h2><a href="#/live/home">${esc(d.name)}</a></h2><em class="db-chip live">사업 운영 중</em></div>
        <p class="db-desc">우리 동네를 잇는 전기차 충전 인프라</p>
        <div class="db-chart-head"><h3>거래 현황</h3><span class="lh-range" role="group" aria-label="기간"><button data-act="live-range" data-target="dbChart" data-r="1m">1개월</button><button data-act="live-range" data-target="dbChart" data-r="3m">3개월</button><button data-act="live-range" data-target="dbChart" data-r="all" class="on">전체</button></span></div>
        <div id="dbChart">${liveChart('all', true)}</div>
        <div class="db-legend"><span><i class="up"></i>가격 상승 거래</span><span><i class="dn"></i>가격 하락 거래</span></div>
      </section>
      <section class="db-card">
        <h2 class="db-h">이번 달 진행 상황</h2>
        <div class="db-prog"><span>이번 달 체결 수량</span><b>${group(String(monthVol))}<small>좌</small></b><em>발행 좌수 대비 ${monthPct}%</em><div class="db-bar"><i style="width:${Math.max(monthPct, 1.5)}%"></i></div></div>
        ${quick(SIDE_ICONS.trend, '사업 현황 확인', '#/live/home')}${quick(SIDE_ICONS.doc, '증권 관리 결과', '#/live/status')}${quick(SIDE_ICONS.coin, '이익 분배 준비', '#/live/profit')}
      </section>
      <section class="db-card">
        <span class="db-eyebrow">NOTICE</span>
        <div class="db-title"><h2 class="db-h">공지사항</h2><a class="db-all" href="#/notices">전체 보기 →</a></div>
        <ul class="db-notice">${NOTICES.map((n) => `<li><a href="#/notices/${n.id}"><em>${n.tag}</em><span>${n.title}</span>${arrow}</a></li>`).join('')}</ul>
        <p class="db-fine">새 소식을 이곳에서 확인하세요.</p>
      </section>
    </div>
    <section class="db-card db-table"><h2 class="db-h">내 사업</h2><div id="dbTable">${dbTableHtml(rows, 'all')}</div></section>`);
  state.dbRows = rows;
}

function projectTable(items) {
  if (!items.length) return empty('등록된 사업이 없습니다', '사업을 등록하고 증빙서류를 제출해 보세요.');
  return `<table class="table"><thead><tr><th>사업명</th><th>심사</th><th>증권 상태</th><th></th></tr></thead><tbody>
    ${items.map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${badge('review', p.reviewStatus)}</td>
    <td>${p.lifecycleStatus ? badge('security', p.lifecycleStatus) : '<span class="muted">-</span>'}</td>
    <td class="right"><a class="btn sm" href="#/projects/${esc(p.projectId)}">상세</a></td></tr>`).join('')}</tbody></table>`;
}

async function projectsView() {
  app.innerHTML = layout('projects', skeleton);
  const list = await api.get('/issuer/projects?page=0&size=20');
  state.projects = list.items;
  app.innerHTML = layout('projects', `
    <div class="page-title"><div><h1>사업 관리</h1><p>등록한 사업과 연결된 증권 현황입니다.</p></div><a class="btn primary" href="#/projects/new">사업 등록</a></div>
    <section class="card">${projectTable(list.items)}</section>`);
}

/* ---------- 사업 등록 ---------- */
function newProjectView() {
  const money = (n, label, hint = '') => `<div class="field"><label for="${n}">${label}</label><div class="suffix"><input type="text" id="${n}" name="${n}" inputmode="numeric" data-money autocomplete="off"><span>원</span></div>${hint ? `<div class="hint">${hint}</div>` : ''}<div class="err" data-err="${n}"></div></div>`;
  const pct = (n, label, hint) => `<div class="field"><label for="${n}">${label}</label><div class="suffix"><input type="text" id="${n}" name="${n}" inputmode="decimal" autocomplete="off"><span>%</span></div><div class="hint">${hint}</div><div class="err" data-err="${n}"></div></div>`;
  app.innerHTML = layout('new', `
    ${companyNotice('margin-bottom: 16px;')}
    <div class="page-title"><div><div class="crumb"><a href="#/projects">사업 관리</a> › 사업 등록</div><h1>사업 등록</h1><p>희망 조건을 입력해 주세요. 확정 조건은 증권사가 별도로 정합니다.</p></div>
      <button class="btn" data-act="fill-sample" type="button">WattON 예시 채우기</button></div>
    <section class="card"><form data-form="project" novalidate>
      <div class="form-grid">
        <div class="field full"><label for="name">사업명</label><input type="text" id="name" name="name" maxlength="80"><div class="err" data-err="name"></div></div>
        <div class="field full"><label for="description">사업 내용</label><textarea id="description" name="description"></textarea><div class="err" data-err="description"></div></div>
        ${money('totalCost', '총사업비')}
        ${money('targetAmount', '목표 조달금액', '총사업비 이하여야 합니다.')}
        ${money('expectedRevenue', '예상 매출')}
        ${money('expectedCost', '예상 비용')}
        <div class="field"><label for="startAt">사업 시작일</label><input type="date" id="startAt" name="startAt"><div class="err" data-err="startAt"></div></div>
        <div class="field"><label for="endAt">사업 종료일</label><input type="date" id="endAt" name="endAt"><div class="err" data-err="endAt"></div></div>
        <div class="field full"><label for="fundUsePlan">자금 사용 계획</label><textarea id="fundUsePlan" name="fundUsePlan"></textarea><div class="err" data-err="fundUsePlan"></div></div>
        ${pct('minSuccessRate', '희망 최소 성립 비율', '12/2 시연은 100%(전량 발행 또는 미발행)입니다.')}
        ${pct('profitShareRate', '투자자 이익 배분율', '12/2 시연은 40%입니다. 원금은 보장되지 않습니다.')}
      </div>
      <div class="row" style="justify-content:flex-end;margin-top:8px"><a class="btn" href="#/projects">취소</a><button class="btn primary" type="submit">사업 등록</button></div>
    </form></section>`);
}

/* ---------- 사업 상세 ---------- */
const TABS = [['overview', '개요·서류'], ['review', '심사'], ['contract', '발행 신청·계약'], ['offering', '공모·청약'], ['issuance', '발행·조달금']];

async function detailView(pid, tab) {
  state.nav = { pid, tab };
  app.innerHTML = layout('projects', skeleton);
  const p = await api.get(`/issuer/projects/${pid}`);
  if (tab === 'closure') { await closureView(pid, p); return; }
  const ctx = { pid, p, sid: p.security?.securityId ?? null };
  const head = `
    <div class="page-title"><div><div class="crumb"><a href="#/projects">사업 관리</a> › ${esc(p.project.name)}</div>
      <h1>${esc(p.project.name)}</h1></div>
      <div class="row">${p.lifecycleStatus ? badge('security', p.lifecycleStatus) : ''}</div></div>
    <nav class="tabs" aria-label="사업 상세 탭">${TABS.map(([k, l]) => `<a href="#/projects/${pid}/${k}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
  app.innerHTML = layout('projects', (['distribution', 'profit', 'payout', 'custody'].includes(tab) ? '' : head) + `<div id="tab">${skeleton}</div>`);
  const fn = { overview: tabOverview, review: tabReview, contract: tabContract, offering: tabOffering, issuance: tabIssuance, trading: tabTrading, distribution: tabDistribution, profit: tabProfit, payout: tabPayout, custody: tabCustody, closure: tabClosure }[tab] ?? tabOverview;
  try {
    document.getElementById('tab').innerHTML = await fn(ctx);
    document.querySelectorAll('.dr-form').forEach(drCalcUpdate);
  } catch (e) {
    document.getElementById('tab').innerHTML = `<div class="card">${empty('불러오지 못했습니다', e.message)}</div>`;
    if (e.status === 401) fail(e);
  }
}

async function tabOverview({ pid, p, sid }) {
  const v = p.submittedVersion;
  const draft = p.project.status === 'DRAFT';
  const have = (t) => p.documents.some((d) => d.documentType === t);
  const ready = have('BUSINESS_PLAN') && have('INVESTMENT_PLAN');

  const probes = await Promise.allSettled([
    api.get(`/issuer/projects/${pid}/review`),
    api.get(`/issuer/projects/${pid}/issuance-applications`),
    sid ? api.get(`/issuer/projects/${pid}/offering`) : Promise.reject(),
    sid ? api.get(`/issuer/projects/${pid}/funding-payout`) : Promise.reject(),
    sid ? api.get(`/issuer/securities/${sid}/distribution-rounds`) : Promise.reject(),
    sid ? api.get(`/issuer/securities/${sid}/closure`) : Promise.reject(),
  ]);
  const [rev, app_, off, pay, dist, clo] = probes.map((x) => (x.status === 'fulfilled' ? x.value : null));
  const done = [
    true,
    rev?.status === 'APPROVED',
    app_?.issuanceApplication?.status === 'APPROVED',
    false,
    ['ALLOCATED', 'PAYMENT_CONFIRMED', 'COMPLETED'].includes(off?.offeringStatus),
    pay?.status === 'PAID',
    dist?.items?.[0]?.status === 'COMPLETED',
    clo?.status === 'COMPLETED',
  ];
  const contract = app_?.issuanceApplication?.contractAvailable ? await tryGet(`/issuer/issuance-applications/${app_.issuanceApplication.applicationId}/contract`) : null;
  done[3] = contract?.data?.status === 'ACCEPTED';
  const names = ['사업 등록', '심사', '발행 신청', '계약 체결', '공모', '발행·조달금'];
  done.length = names.length;
  const nowIdx = done.indexOf(false);
  const stepper = `<div class="stepper s6">${names.map((n, i) => `<div class="step ${done[i] ? 'done' : i === nowIdx ? 'now' : ''}"><i>${done[i] ? '✓' : i + 1}</i>${n}</div>`).join('')}</div>`
    + (done[5] ? '<div class="callout" style="margin-top:16px">발행이 완료되었습니다. 이후 운영 단계(실적·분배·종료)는 <a href="#/">홈의 “진행 중인 사업”</a>에서 확인하세요.</div>' : '');

  const docs = p.documents.length
    ? `<table class="table"><thead><tr><th>유형</th><th>파일명</th><th class="num">크기</th><th></th></tr></thead><tbody>${p.documents.map((d) => `<tr><td>${esc(DOC_TYPES[d.documentType] ?? d.documentType)}</td><td>${esc(d.fileName ?? '-')}</td><td class="num">${d.size ? (d.size / 1024).toFixed(1) + ' KB' : '-'}</td><td class="right"><button class="btn sm" data-act="file" data-file="${esc(d.fileId)}" data-name="${esc(d.fileName ?? '')}">보기</button></td></tr>`).join('')}</tbody></table>`
    : empty('첨부된 서류가 없습니다', '사업계획서와 투자계획서는 필수입니다.');

  const upload = draft ? `
    <form data-form="upload" data-path="/issuer/projects/${pid}/documents" class="row" style="margin-top:14px;align-items:flex-start" novalidate>
      <select name="documentType" style="width:160px">${Object.entries(DOC_TYPES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <div style="flex:1;min-width:200px"><input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.docx"><div class="err" data-err="file"></div></div>
      <button class="btn" type="submit">첨부</button>
    </form><div class="hint muted" style="font-size:.82rem;margin-top:6px">PDF, 이미지, Excel, Word · 10MB 이하 · 심사 신청 후에는 변경할 수 없습니다.</div>` : '';

  const submit = draft
    ? `<div class="check" style="margin-top:18px"><div style="flex:1"><b>사업 심사 신청</b><div class="muted" style="font-size:.88rem">필수 서류(${ready ? '모두 첨부됨' : '사업계획서·투자계획서'})를 갖추면 신청할 수 있습니다. 신청하면 제출 버전이 고정됩니다.</div></div>
        <button class="btn primary" data-act="review-request" data-pid="${pid}" data-docs="${esc(p.documents.map((d) => d.documentId).join(','))}" ${ready ? '' : 'disabled'}>심사 신청</button></div>`
    : `<div class="callout">심사를 신청했습니다. ${esc(dt(v.submittedAt))}</div>`
      + (rev?.status === 'SUPPLEMENT_REQUIRED' ? `<div class="callout warn" style="margin-top:10px"><b>증권사가 보완 자료를 요청했습니다.</b><br>사유 확인과 자료 제출은 <a href="#/projects/${pid}/review">심사 탭</a>에서 진행해 주세요.</div>` : '');

  return `
    <section class="card"><div class="card-head"><h2>진행 현황</h2></div>${stepper}</section>
    <div class="grid c2" style="margin-top:16px">
      <section class="card"><div class="card-head"><h2>사업 정보</h2><span class="badge gray">버전 ${esc(v.version)}</span></div>
        ${kv([
          ['사업 내용', esc(v.description)],
          ['총사업비', won(v.totalCost), 'num'], ['목표 조달금액', won(v.targetAmount), 'num'],
          ['예상 매출', won(v.expectedRevenue), 'num'], ['예상 비용', won(v.expectedCost), 'num'],
          ['사업 기간', `${day(v.startAt)} ~ ${day(v.endAt)}`], ['자금 사용 계획', esc(v.fundUsePlan)],
          ['희망 최소 성립 비율', rateToPct(v.minSuccessRate)], ['희망 이익 배분율', rateToPct(v.profitShareRate)],
        ])}
        <div class="hint muted" style="font-size:.82rem;margin-top:8px">희망 조건입니다. 확정 조건은 증권사가 정합니다.</div></section>
      <section class="card"><div class="card-head"><h2>증빙서류</h2>${draft ? '<span class="badge warn">제출 전</span>' : '<span class="badge ok">제출됨</span>'}</div>
        ${docs}${upload}${submit}</section>
    </div>`;
}

async function tabReview({ pid, p }) {
  const r = await tryGet(`/issuer/projects/${pid}/review`);
  if (r.missing) return `<div class="card">${empty('심사를 신청하지 않았습니다', '개요·서류 탭에서 증빙을 첨부한 뒤 심사를 신청해 주세요.')}<div class="right"><a class="btn primary" href="#/projects/${pid}/overview">개요로 이동</a></div></div>`;
  const d = r.data;
  // CEO-008: 모의 가치평가는 /valuations 에서 별도로 조회한다(응답이 목록 또는 단건이어도 처리)
  const vr = await tryGet(`/issuer/projects/${pid}/valuations`);
  const vd = vr.data;
  const v = (Array.isArray(vd) ? vd : vd?.items ?? (vd ? [vd] : []))[0];
  const supplement = d.status === 'SUPPLEMENT_REQUIRED' ? supplementCard(pid, p, d) : '';
  return supplement + `<section class="card"${supplement ? ' style="margin-top:16px"' : ''}><div class="card-head"><h2>심사·가치평가 결과</h2>${badge('review', d.status)}</div>
    ${['RECEIVED', 'UNDER_REVIEW', 'SUBMITTED'].includes(d.status) ? '<div class="callout">증권사가 심사하고 있습니다. 결과가 확정되면 이곳에 공개됩니다.</div>' : ''}
    ${d.status === 'REJECTED' ? `<div class="callout red"><b>반려 사유</b><br>${esc(d.reason ?? '-')}</div>` : ''}
    ${d.status === 'SUPPLEMENT_REQUIRED' ? `<div class="callout warn"><b>보완 요청</b><br>${esc(d.reason ?? '증권사가 보완 자료를 요청했습니다.')}</div>` : ''}
    ${kv([
      ['심사 번호', esc(d.reviewId)], ['상태', badge('review', d.status)],
      ['승인 금액', won(d.approvedAmount), 'num'],
    ])}
    ${v ? `<h3 style="margin:18px 0 8px;font-size:.95rem">모의 가치평가 ${badge('valuation', v.status)}</h3>${kv([
      ['평가 금액', v.estimatedValue != null ? won(v.estimatedValue) : '-', 'num'], ['평가 요약', esc(v.summary ?? '-')],
    ])}` : ''}
    <div class="hint muted" style="font-size:.82rem;margin-top:8px">공개 확정된 결과만 표시됩니다. 내부 평가와 직원 메모는 제공되지 않습니다.</div></section>`;
}

/* CEO-032: 보완 요청 상태에서 서류를 추가 첨부하고 제출한다 */
function supplementCard(pid, p, d) {
  const since = d.decidedAt ?? '';
  const fresh = p.documents.filter((x) => x.uploadedAt && x.uploadedAt > since);
  const rows = p.documents.map((x) => {
    const isNew = fresh.includes(x);
    return `<tr><td>${esc(DOC_TYPES[x.documentType] ?? x.documentType)}</td><td>${esc(x.fileName ?? '-')}</td><td class="num">${x.size ? (x.size / 1024).toFixed(1) + ' KB' : '-'}</td><td>${isNew ? '<span class="badge blue">보완 제출분</span>' : '<span class="badge gray">기존</span>'}</td></tr>`;
  }).join('');
  return `<section class="card"><div class="card-head"><h2>보완 자료 제출</h2><span class="badge warn">보완 요청</span></div>
    <div class="callout warn"><b>보완 요청 사유</b><br>${esc(d.reason ?? '증권사가 보완 자료를 요청했습니다.')}</div>
    <table class="table" style="margin-top:12px"><thead><tr><th>유형</th><th>파일명</th><th class="num">크기</th><th>구분</th></tr></thead><tbody>${rows}</tbody></table>
    <form data-form="upload" data-path="/issuer/projects/${pid}/documents" class="row" style="margin-top:14px;align-items:flex-start" novalidate>
      <select name="documentType" style="width:160px">${Object.entries(DOC_TYPES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <div style="flex:1;min-width:200px"><input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.docx"><div class="err" data-err="file"></div></div>
      <button class="btn" type="submit">첨부</button>
    </form>
    <div class="check" style="margin-top:18px"><div style="flex:1"><b>보완 자료 제출</b><div class="muted" style="font-size:.88rem">${fresh.length ? `새로 첨부한 서류 ${fresh.length}건을 제출합니다.` : '보완 요청 이후 새로 첨부한 서류가 있어야 제출할 수 있습니다.'}</div></div>
      <button class="btn primary" data-act="supplement-submit" data-pid="${pid}" data-review="${esc(d.reviewId)}" data-docs="${esc(fresh.map((x) => x.documentId).join(','))}" ${fresh.length ? '' : 'disabled'}>보완 자료 제출</button></div>
  </section>`;
}

const TERM_LABELS = { fundingTerms: '모집 조건', useTerms: '자금 사용', reportingTerms: '보고 조건', businessPeriod: '사업 기간', profitShareTerms: '이익 배분', extinctionTerms: '소멸 조건' };

async function tabContract({ pid, p }) {
  // 희망 수량 = 목표 조달금액 ÷ 좌당 단가 (좌당 10,000원)
  let desiredQty = '0';
  try { desiredQty = String(BigInt(p?.submittedVersion?.targetAmount ?? 0) / BigInt(UNIT_PRICE)); } catch { /* 숫자가 아니면 0 */ }
  const rev = await tryGet(`/issuer/projects/${pid}/review`);
  const ap = (await api.get(`/issuer/projects/${pid}/issuance-applications`)).issuanceApplication;
  let apply;
  if (!ap) {
    const ok = rev.data?.status === 'APPROVED';
    apply = `<section class="card"><div class="card-head"><h2>발행 신청</h2><span class="badge gray">미신청</span></div>
      ${ok ? '<p>심사가 승인되었습니다. 발행 및 계좌관리 지원을 신청해 주세요.</p>' : '<div class="callout warn">사업 심사가 승인된 뒤에 발행을 신청할 수 있습니다.</div>'}
      <button class="btn primary" data-act="apply" data-pid="${pid}" data-review="${esc(rev.data?.reviewId ?? '')}" data-qty="${esc(desiredQty)}" data-price="${UNIT_PRICE}" ${ok ? '' : 'disabled'}>발행 신청</button></section>`;
    return apply;
  }
  apply = `<section class="card"><div class="card-head"><h2>발행 신청</h2>${badge('application', ap.status)}</div>
    ${kv([['신청 번호', esc(ap.applicationId)], ['상태', badge('application', ap.status)], ['신청 일시', dt(ap.submittedAt)], ['계약안 열람', ap.contractAvailable ? '가능' : '증권사가 계약안을 제시하면 열람할 수 있습니다']])}</section>`;
  if (!ap.contractAvailable) return apply;

  const c = (await api.get(`/issuer/issuance-applications/${ap.applicationId}/contract`));
  const terms = typeof c.terms === 'string' ? kv([['계약 내용', esc(c.terms)]]) : kv(Object.entries(c.terms ?? {}).map(([k, v]) => [TERM_LABELS[k] ?? esc(k), esc(v)]));
  const consented = (!!c.acceptedAt || sessionStorage.getItem(`issuer.consent.${c.contractId}`) === '1');
  let tail;
  if (c.status === 'ACCEPTED') tail = '<div class="callout" style="margin-top:14px">계약이 체결되었습니다.</div>';
  else if (consented) tail = '<div class="callout" style="margin-top:14px">동의를 완료했습니다. 증권사의 체결 확인을 기다리고 있습니다.</div>';
  else tail = `<label class="check"><input type="checkbox" id="consentBox"><span>계약 내용을 모두 확인했으며, 위 조건으로 계약 체결에 동의합니다. 투자 원금과 수익은 보장되지 않습니다.</span></label>
    <button class="btn primary" data-act="consent" data-contract="${esc(c.contractId)}" data-version="${esc(c.version)}">계약 체결 동의</button>`;
  return apply + `<section class="card"><div class="card-head"><h2>투자계약안 (v${esc(c.version)})</h2>${badge('contract', c.status)}</div>${terms}${tail}</section>`;
}

async function tabOffering({ pid, sid }) {
  if (!sid) return waiting('공모');
  const [o, sub, alloc, tr] = await Promise.all([
    tryGet(`/issuer/projects/${pid}/offering`),
    tryGet(`/issuer/offerings/${sid}/subscription-summary`),
    tryGet(`/issuer/offerings/${sid}/allocation-summary`),
    tryGet(`/issuer/offerings/${sid}/subscription-trends?granularity=DAY`),
  ]);
  const t = o.data?.terms;
  return `
  <section class="card"><div class="card-head"><h2>공모 조건·진행</h2>${o.data ? badge('offering', o.data.offeringStatus) : ''}</div>
    ${o.data ? `${kv([
      ['확정 공모 조건 버전', o.data.termsVersion != null ? `v${esc(o.data.termsVersion)}` : '-'],
      ['발행 단가', won(t.unitPrice), 'num'], ['목표 좌수', qty(t.targetQuantity), 'num'], ['목표 모집액', won(t.targetAmount), 'num'],
      ['최소 성립 비율', rateToPct(t.minSuccessRate)], ['1인 청약 한도', rateToPct(t.personalLimitRate)], ['증거금률', rateToPct(t.depositRate)],
      ['투자자 이익 배분율', rateToPct(t.profitShareRate)], ['발행 수수료율', rateToPct(t.issueFeeRate)],
      ['청약 기간', `${dt(o.data.openAt)} ~ ${dt(o.data.closeAt)}`],
    ])}<div class="hint muted" style="font-size:.82rem;margin-top:8px">공모 진행 상태와 모집 판정은 별개입니다. 판정은 청약 마감 후 확정됩니다. 발행인·증권사·MTS는 같은 확정 공모 조건 버전을 참조합니다.</div>` : empty('공모 정보가 아직 없습니다', '증권사가 공모 조건을 확정하면 표시됩니다.')}</section>
  <div class="grid c2" style="margin-top:16px">
    <section class="card"><div class="card-head"><h2>청약 현황</h2></div>
      ${sub.data ? `<div class="metrics">${metric('유효 청약 수량', qty(sub.data.validQuantity))}${metric('유효 청약 금액', won(sub.data.validAmount))}${metric('참여자 수', `${esc(sub.data.participantCount)}명`)}${metric('경쟁률', `${esc(sub.data.competitionRate)}배`)}${metric('목표 달성률', rateToPct(sub.data.competitionRate ?? sub.data.achievementRate))}</div>
      <div class="hint muted" style="font-size:.82rem;margin-top:12px">개인 정보는 제공되지 않습니다. 경쟁률은 유효 청약 좌수 ÷ 모집 좌수(배), 달성률은 같은 비율을 %로 표시합니다. 120%처럼 100%를 넘을 수 있습니다.</div>` : empty('집계 전입니다', '청약이 시작되면 표시됩니다.')}</section>
    <section class="card"><div class="card-head"><h2>모집 판정·배정</h2>${alloc.data ? badge('allocation', alloc.data.status) : ''}</div>
      ${alloc.data ? `<div class="metrics">${metric('유효 청약', qty(alloc.data.validQuantity))}${metric('배정 수량', qty(alloc.data.allocatedQuantity))}${metric('배정 금액', won(alloc.data.allocatedAmount))}</div>
      <div class="hint muted" style="font-size:.82rem;margin-top:12px">최종 발행은 납입 정산 이후 확정됩니다.</div>` : empty('판정 전입니다', '청약 마감 후 증권사가 판정하면 표시됩니다.')}</section>
  </div>
  ${trendCard(tr.data)}`;
}

/* CEO-020: 체결 수량과 권리이전 확정 수량 비교(구간 선택) */
function tradeCompare(t, range) {
  const seg = [['all', '전체'], ['30d', '최근 30일'], ['7d', '최근 7일']]
    .map(([v, n]) => `<button class="btn sm${v === range ? ' primary' : ''}" data-act="trade-range" data-r="${v}">${n}</button>`).join('');
  const head = `<div class="card-head"><h2>체결·권리이전 확정 비교</h2><span class="row">${seg}</span></div>`;
  if (!t) return `<section class="card" style="margin-top:16px">${head}${empty('집계 전입니다', '거래가 체결되면 표시됩니다.')}</section>`;
  const tq = BigInt(t.tradedQuantity ?? 0), cq = BigInt(t.confirmedQuantity ?? 0);
  const gap = tq - cq;
  const state_ = tq === 0n ? ['거래 없음', 'gray'] : gap === 0n ? ['모두 확정', 'ok'] : gap > 0n ? ['확정 대기 있음', 'warn'] : ['확인 필요', 'red'];
  const pct = tq === 0n ? 0 : Math.min(100, Number((cq * 100n) / tq));
  return `<section class="card" style="margin-top:16px">${head}
    <div class="metrics">${metric('체결 건수', `${esc(t.tradeCount)}건`)}${metric('체결 수량', qty(t.tradedQuantity))}${metric('권리이전 확정 수량', qty(t.confirmedQuantity))}${metric('미확정 수량', qty(String(gap > 0n ? gap : 0n)))}</div>
    <div style="display:flex;align-items:center;gap:10px;margin-top:12px"><span class="badge ${state_[1]}">${state_[0]}</span><div style="flex:1;height:8px;border-radius:4px;background:#e5e7eb;overflow:hidden"><i style="display:block;height:100%;width:${pct}%;background:var(--blue)"></i></div><b>${pct}%</b></div>
    <div class="hint muted" style="font-size:.82rem;margin-top:8px">체결은 매매가 맞춰진 수량, 권리이전 확정은 원장에 실제로 반영된 수량입니다. 두 값이 같아야 종료 절차를 진행할 수 있습니다.</div></section>`;
}

/* CEO-013: 시간대별 누적 청약 추이(개인별 데이터 없음) */
function trendCard(raw) {
  const items = Array.isArray(raw) ? raw : raw?.items ?? [];
  const head = '<div class="card-head"><h2>청약 추이</h2><span class="badge gray">일별 누적</span></div>';
  if (!items.length) return `<section class="card" style="margin-top:16px">${head}${empty('추이 데이터가 없습니다', '청약이 시작되면 누적 추이가 표시됩니다.')}</section>`;
  const W = 640, H = 200, L = 8, R = 8, T = 12, B = 8;
  const max = Math.max(...items.map((x) => Number(x.cumulativeAmount)), 1);
  const x = (i) => L + (items.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (items.length - 1));
  const y = (v) => T + (H - T - B) * (1 - Number(v) / max);
  const pts = items.map((it, i) => `${x(i).toFixed(1)},${y(it.cumulativeAmount).toFixed(1)}`);
  const area = `${L},${H - B} ${pts.join(' ')} ${x(items.length - 1).toFixed(1)},${H - B}`;
  const last = items[items.length - 1];
  const rows = items.slice(-8).reverse().map((it) => `<tr><td>${esc(dt(it.bucketAt))}</td><td class="num">${qty(it.cumulativeQuantity)}</td><td class="num">${won(it.cumulativeAmount)}</td></tr>`).join('');
  return `<section class="card" style="margin-top:16px">${head}
    <div class="metrics">${metric('누적 청약 수량', qty(last.cumulativeQuantity))}${metric('누적 청약 금액', won(last.cumulativeAmount))}${metric('기준 시각', esc(dt(last.bucketAt)))}</div>
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;margin-top:14px" role="img" aria-label="누적 청약 금액 추이">
      <polygon points="${area}" fill="currentColor" opacity=".08" style="color:var(--blue,#2563eb)"/>
      <polyline points="${pts.join(' ')}" fill="none" stroke="var(--blue,#2563eb)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>
    <div class="row" style="justify-content:space-between;font-size:.8rem;color:var(--muted,#6b7280)"><span>${esc(dt(items[0].bucketAt))}</span><span>최대 ${won(max)}</span><span>${esc(dt(last.bucketAt))}</span></div>
    <table class="table" style="margin-top:12px"><thead><tr><th>시각</th><th class="num">누적 수량</th><th class="num">누적 금액</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="hint muted" style="font-size:.82rem;margin-top:8px">개인별 데이터 없이 누적 합계만 제공됩니다. 표는 최근 8개 구간입니다.</div></section>`;
}

async function tabIssuance({ pid, sid }) {
  if (!sid) return waiting('발행');
  const [iss, pay] = await Promise.all([tryGet(`/issuer/projects/${pid}/issuance`), tryGet(`/issuer/projects/${pid}/funding-payout`)]);
  const regFail = iss.data?.registrationStatus === 'FAILED';
  const payNote = { PARTIAL: '지급이 일부만 완료되었습니다. 남은 금액은 증권사가 처리 중입니다.', PARTIALLY_PAID: '지급이 일부만 완료되었습니다. 남은 금액은 증권사가 처리 중입니다.', FAILED: '지급에 실패했습니다. 증권사가 재처리하며, 처리 결과는 이곳에 표시됩니다.' }[pay.data?.status];
  return `
  <section class="card"><div class="card-head"><h2>발행·권리 등록</h2>${iss.data ? badge('step', iss.data.issuanceStatus) : ''}</div>
    ${regFail ? '<div class="callout red">전자등록이 실패했습니다. 발행은 확정되지 않았으며, 증권사가 재처리하면 결과가 표시됩니다.</div>' : ''}
    ${iss.data ? `${kv([
      ['발행 수량', qty(iss.data.manifestQuantity), 'num'], ['전자등록', badge('step', iss.data.registrationStatus)],
      ['고객계좌부 기재', badge('step', iss.data.bookStatus)], ['원장·계좌부 대사', badge('step', iss.data.reconciliationStatus)],
      ['발행 확정', badge('step', iss.data.issuanceStatus)],
    ])}<div class="hint muted" style="font-size:.82rem;margin-top:8px">원장 처리만으로는 발행이 확정되지 않습니다. 대사까지 일치해야 발행 확정으로 표시됩니다.</div>` : empty('발행 전입니다', '납입 정산과 전자등록이 끝나면 표시됩니다.')}</section>
  <section class="card"><div class="card-head"><h2>조달금 지급</h2>${pay.data ? badge('step', pay.data.status) : ''}</div>
    ${payNote ? `<div class="callout ${pay.data.status === 'FAILED' ? 'red' : 'warn'}">${payNote}</div>` : ''}
    ${pay.data ? `<div class="metrics">${metric('확정 조달금액', won(pay.data.raisedAmount))}${metric('발행 수수료 (2%)', won(pay.data.issueFee))}${metric('기업 지급 예정액', won(pay.data.plannedAmount))}${metric('지급 완료액', won(pay.data.paidAmount))}${metric('기업 자체부담금', won(pay.data.ownContribution))}</div>
      <div class="hint muted" style="font-size:.82rem;margin-top:12px">지급 시각 ${esc(dt(pay.data.paidAt))} · 자체부담금 = 총사업비 − 기업 지급 예정액</div>` : empty('지급 전입니다', '발행이 확정되면 모의 지급이 진행됩니다.')}</section>`;
}

async function tabTrading({ sid }) {
  if (!sid) return waiting('증권');
  const pageNo = state.eventPage;
  const range = state.tradeRange ?? 'all';
  const days = { '7d': 7, '30d': 30 }[range];
  const ts = days ? `?from=${encodeURIComponent(new Date(Date.now() - days * 86400e3).toISOString())}` : '';
  const [s, ev, tsum] = await Promise.all([
    api.get(`/issuer/securities/${sid}/summary`),
    api.get(`/issuer/securities/${sid}/rights-events?page=${pageNo}&size=10`),
    tryGet(`/issuer/securities/${sid}/trading-summary${ts}`),
  ]);
  const EV = { MINT: '최초 발행', TRANSFER: '권리 이전', BURN: '권리 소멸' };
  return `
  <div class="callout">개별 권리자와 계좌, 주소 정보는 제공되지 않습니다. 집계된 결과만 확인할 수 있습니다.</div>
  <div class="grid c2">
    <section class="card"><div class="card-head"><h2>증권·권리자</h2>${badge('security', s.lifecycleStatus)}</div>
      <div class="metrics">${metric('발행 수량', qty(s.issuedQuantity))}${metric('유효 수량', qty(s.activeQuantity))}${metric('소멸 수량', qty(s.burnedQuantity))}${metric('권리자 수', `${esc(s.holderCount)}명`)}</div>
      <div class="spacer"></div>
      ${kv([['보유 규모 분포', s.holdingDistribution.length ? s.holdingDistribution.map((d) => `${esc(d.range)}: ${esc(d.count)}명`).join('<br>') : '-'], ['대사 상태', badge('recon', s.reconciliationStatus)], ['기관 범위', esc(s.institutionScope)], ['거래 상태', badge('trading', s.tradingStatus)]])}</section>
    <section class="card"><div class="card-head"><h2>유통 현황</h2></div>
      <div class="metrics">${metric('체결 건수', `${esc(s.tradeCount)}건`)}${metric('체결 수량', qty(s.tradeQuantity))}${metric('체결 금액', won(s.tradeAmount))}</div>
      <div class="spacer"></div>
      <div class="metrics">${metric('권리이전 확정 건수', `${esc(s.confirmedTransferCount)}건`)}${metric('권리이전 확정 수량', qty(s.confirmedTransferQuantity))}</div>
      <div class="hint muted" style="font-size:.82rem;margin-top:12px">체결과 권리이전 확정은 따로 집계합니다. 누적 거래량이며 순보유량이 아닙니다.</div></section>
  </div>
  ${tradeCompare(tsum.data, range)}
  <section class="card" style="margin-top:16px"><div class="card-head"><h2>권리 변동 이력</h2></div>
    ${ev.items.length ? `<table class="table"><thead><tr><th>유형</th><th class="num">수량</th><th>확정 시각</th></tr></thead><tbody>${ev.items.map((e) => `<tr><td>${esc(EV[e.type] ?? e.type)}</td><td class="num">${qty(e.quantity)}</td><td>${dt(e.confirmedAt)}</td></tr>`).join('')}</tbody></table>
      <div class="row" style="justify-content:space-between;margin-top:12px"><span class="muted">총 ${esc(ev.totalCount)}건</span><span class="row"><button class="btn sm" data-act="events-prev" ${pageNo === 0 ? 'disabled' : ''}>이전</button><button class="btn sm" data-act="events-next" ${(pageNo + 1) * 10 >= ev.totalCount ? 'disabled' : ''}>다음</button></span></div>`
      : empty('이력이 없습니다', '발행과 거래가 확정되면 표시됩니다.')}</section>`;
}

/* ---------- 실적 제출 및 검토 결과 ---------- */
const DR_STATE = {
  none: ['사업의 실적을 들려주세요', '제출 준비', 'blue'],
  edit: ['사업의 실적을 들려주세요', '제출 준비', 'blue'],
  rejected: ['실적을 다시 들려주세요', '재제출 필요', 'red'],
  submitted: ['실적을 검토하고 있어요', '검토 중', 'blue'],
  confirmed: ['실적이 확정되었어요', '확정', 'ok'],
};

const drPnl = (rev, cost) => {
  try { return BigInt(rev) - BigInt(cost); } catch { return null; }
};
const drWon = (n) => (n == null ? '계산 전' : `${n < 0n ? '−' : ''}${group(String(n < 0n ? -n : n))}원`);

function drCalcUpdate(form) {
  const num = (n) => form[n].value.replaceAll(',', '').trim();
  const r = num('actualRevenue'); const c = num('actualCost');
  const box = form.querySelector('.dr-calc');
  if (!box) return;
  const okR = isDigits(r); const okC = isDigits(c);
  const pnl = okR && okC ? drPnl(r, c) : null;
  box.querySelector('[data-k="rev"]').textContent = okR ? `${group(r)}원` : '입력 전';
  box.querySelector('[data-k="cost"]').textContent = okC ? `${group(c)}원` : '입력 전';
  const p = box.querySelector('[data-k="pnl"]');
  p.textContent = drWon(pnl);
  p.classList.toggle('neg', pnl != null && pnl < 0n);
  const note = form.querySelector('.dr-zero');
  if (note) note.hidden = !(pnl != null && pnl <= 0n);
}

async function tabDistribution({ sid, pid, p }) {
  const nameHtml = esc(p?.project?.name ?? '');
  if (!sid) return waiting('증권');
  const [rounds, reports, dist] = await Promise.all([
    api.get(`/issuer/securities/${sid}/reporting-rounds`),
    api.get(`/issuer/securities/${sid}/performance-reports`),
    api.get(`/issuer/securities/${sid}/distribution-rounds`),
  ]);
  const round = rounds.items[0];
  const d = dist.items[0];
  const last = reports.items.at(-1);
  const zero = !!d && d.investorConfirmedAmount != null && /^0+$/.test(String(d.investorConfirmedAmount));

  let mode = 'none';
  if (round) {
    if (last?.status === 'APPROVED') mode = 'confirmed';
    else if (['SUBMITTED', 'UNDER_REVIEW'].includes(last?.status)) mode = 'submitted';
    else if (last?.status === 'REJECTED' && last.resubmittable) mode = 'rejected';
    else if (last?.status === 'REJECTED') mode = 'submitted';
    else mode = 'edit';
  }
  const [title, chipText, chipColor] = DR_STATE[mode];
  const crumb = `<div class="crumb"><a href="#/projects">사업 관리</a> › ${nameHtml} › 실적 제출 및 검토 결과</div>`;
  const head = `<div class="dr-head">${crumb}<h1>${title} <em class="dr-chip ${chipColor}">• ${chipText}</em></h1>
    <p>${mode === 'confirmed' || mode === 'submitted' ? '제출한 실적과 증권사 검토 결과를 확인하세요.' : '매출과 비용을 입력하고 증빙자료를 첨부하면 증권사가 검토합니다.'}</p></div>`;

  const banner = {
    none: '현재는 사업 운영 중입니다. 증권사가 분배 회차를 등록하면 실적을 제출할 수 있어요. 지금은 제출 항목과 준비 자료를 확인할 수 있어요.',
    edit: round ? `이번 제출은 분배 회차 ${esc(round.roundNo)}(${day(round.periodStart)} ~ ${day(round.periodEnd)})의 실적이에요. 증권사 검토 전에는 확정되지 않아요.` : '',
    rejected: '',
    submitted: '증권사가 제출한 실적을 검토하고 있어요. 검토가 끝나면 이곳에 결과가 표시돼요.',
    confirmed: '실적이 확정되어 더 이상 수정할 수 없어요. 아래에서 분배 결과를 확인하세요.',
  }[mode];
  const bannerHtml = banner ? `<div class="dr-banner">${banner}</div>` : '';
  const rejectedHtml = mode === 'rejected'
    ? `<div class="dr-reject"><b>증권사가 실적을 반려했어요</b><p>${esc(last.reason ?? '-')}</p><small>같은 분배 회차에 새 버전(v${esc(last.version + 1)})으로 다시 제출할 수 있어요. 이전 값이 채워져 있어요.</small></div>` : '';

  /* 오른쪽 안내 패널 */
  const active = mode === 'submitted' ? 3 : mode === 'confirmed' ? 4 : 1;
  const stepLi = (n, t, s) => `<li class="${n < active ? 'done' : n === active ? 'now' : ''}"><i>${n < active ? '✓' : n}</i><div><b>${t}</b><span>${s}</span></div></li>`;
  const side = `<aside class="dr-side"><i class="dr-side-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 3v5h5M10 13h6M10 17h6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></i>
    <h3>${mode === 'submitted' || mode === 'confirmed' ? '검토는 이렇게 진행돼요' : '미리 준비하면 좋아요'}</h3>
    <ol>${stepLi(1, '매출과 비용 확인', '분배 회차 기간에 해당하는 실적을 입력해 주세요.')}${stepLi(2, '증빙자료 준비', '입력한 금액을 확인할 수 있는 자료를 첨부해 주세요.')}${stepLi(3, '증권사 검토', '검토 이후 확정 성과와 분배 결과가 제공됩니다.')}</ol>
    <div class="dr-side-note">증빙은 PDF · 이미지 · Excel · Word 파일, 파일당 10MB 이하로 첨부할 수 있어요. 제출 후에는 수정할 수 없고, 반려되면 새 버전으로 다시 제출해요.</div></aside>`;

  /* 메인 카드 */
  let main = '';
  if (mode === 'edit' || mode === 'rejected' || mode === 'none') {
    const isDraft = last?.status === 'DRAFT';
    const src = last && (isDraft || mode === 'rejected') ? last : null;
    const dis = mode === 'none' ? 'disabled' : '';
    const money = (n, label, ph, val) => `<div class="dr-field"><label for="${n}">${label} <i>원</i></label><input type="text" id="${n}" name="${n}" inputmode="numeric" data-money autocomplete="off" placeholder="${ph}" value="${val ? group(String(val)) : ''}" ${dis}><div class="err" data-err="${n}"></div></div>`;
    const docsNow = isDraft && last.documents.length ? `<ul class="dr-files">${last.documents.map((x) => `<li><span>${esc(REPORT_DOC_TYPES[x.documentType] ?? x.documentType)} · ${esc(x.fileName)}</span><button type="button" class="btn sm" data-act="file" data-file="${esc(x.fileId)}" data-name="${esc(x.fileName)}">보기</button></li>`).join('')}</ul>` : '';
    main = `<form class="dr-main dr-form" data-form="drreport" data-round="${esc(round?.roundId ?? '')}" data-draft="${isDraft ? esc(last.reportId) : ''}" data-draft-docs="${isDraft ? last.documents.length : 0}" data-d-rev="${isDraft ? esc(last.actualRevenue) : ''}" data-d-cost="${isDraft ? esc(last.actualCost) : ''}" data-d-prog="${isDraft ? esc(last.progress) : ''}" novalidate>
      <h2>사업 실적 입력</h2>
      <p class="dr-sub">입력값은 제출 실적이며, 증권사 검토 전에는 확정되지 않아요.</p>
      ${money('actualRevenue', '실제 매출', '실제 발생한 매출을 입력하세요', src?.actualRevenue)}
      ${money('actualCost', '실제 비용', '사업에 사용한 비용을 입력하세요', src?.actualCost)}
      <div class="dr-calc"><div><span>실제 매출</span><b data-k="rev">입력 전</b></div><i>−</i><div><span>실제 비용</span><b data-k="cost">입력 전</b></div><i>=</i><div class="r"><span>입력값 기준 손익</span><b data-k="pnl">입력 전</b></div></div>
      <p class="dr-zero" hidden>손익이 0원 이하이면 분배 재원은 0원이에요. 이 경우 지급 요청 없이 정상 완료로 처리돼요.</p>
      <div class="dr-field"><label for="progress">사업 진행 현황</label><textarea id="progress" name="progress" placeholder="이번 분배 회차 동안의 사업 진행 상황을 적어 주세요" ${dis}>${esc(src?.progress ?? '')}</textarea><div class="err" data-err="progress"></div></div>
      <div class="dr-drop"><h3>증빙자료 첨부</h3><p>매출·비용을 확인할 수 있는 자료 · 모의 제출용</p>
        ${docsNow}
        <div class="dr-slots"><label>매출 증빙<input type="file" name="fileSales" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.docx" ${dis}></label><label>비용 증빙<input type="file" name="fileCost" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.docx" ${dis}></label></div>
        ${isDraft ? '<small class="dr-hint">저장된 초안의 값을 바꾸면 증빙을 다시 첨부해야 해요.</small>' : ''}
        <div class="err" data-err="file"></div></div>
      <label class="dr-check"><input type="checkbox" id="drAgree" ${dis}><span>입력한 실적과 증빙자료를 확인했으며, 제출값이 확정값과 다를 수 있음을 이해합니다.</span></label>
      <div class="dr-actions"><button type="button" class="dr-btn ghost" data-act="dr-save" ${dis}>임시 저장</button><button type="submit" class="dr-btn" ${dis}>${mode === 'rejected' ? `v${esc(last.version + 1)}로 제출 내용 확인` : '제출 내용 확인'}</button></div>
    </form>`;
  } else {
    const pnl = drPnl(last.actualRevenue, last.actualCost);
    const files = last.documents.length ? `<ul class="dr-files">${last.documents.map((x) => `<li><span>${esc(REPORT_DOC_TYPES[x.documentType] ?? x.documentType)} · ${esc(x.fileName)}</span><button type="button" class="btn sm" data-act="file" data-file="${esc(x.fileId)}" data-name="${esc(x.fileName)}">보기</button></li>`).join('')}</ul>` : '<p class="muted">첨부된 증빙이 없어요.</p>';
    main = `<section class="dr-main"><h2>제출한 실적 <small>v${esc(last.version)} · ${dt(last.submittedAt)}</small></h2>
      <div class="dr-calc ro"><div><span>실제 매출</span><b>${won(last.actualRevenue)}</b></div><i>−</i><div><span>실제 비용</span><b>${won(last.actualCost)}</b></div><i>=</i><div class="r"><span>${mode === 'confirmed' ? '확정 손익' : '제출값 기준 손익'}</span><b class="${(mode === 'confirmed' ? BigInt(last.confirmedProfit ?? 0) : pnl) < 0n ? 'neg' : ''}">${mode === 'confirmed' ? won(last.confirmedProfit) : drWon(pnl)}</b></div></div>
      <h3 class="dr-h3">사업 진행 현황</h3><p class="dr-text">${esc(last.progress)}</p>
      <h3 class="dr-h3">첨부한 증빙</h3>${files}</section>`;
  }

  /* 검토 이력 · 분배 예정 · 지급 */
  const reportTable = reports.items.length ? `<section class="dr-card"><h2>실적 검토 이력</h2><table class="table"><thead><tr><th>버전</th><th>상태</th><th class="num">매출</th><th class="num">비용</th><th class="num">확정 손익</th><th>제출</th></tr></thead><tbody>
    ${reports.items.map((r) => `<tr><td>v${esc(r.version)}</td><td>${badge('report', r.status)}</td><td class="num">${won(r.actualRevenue)}</td><td class="num">${won(r.actualCost)}</td><td class="num">${won(r.confirmedProfit)}</td><td>${dt(r.submittedAt)}</td></tr>`).join('')}</tbody></table></section>` : '';

  let distCard = '';
  if (d && (mode === 'submitted' || mode === 'confirmed')) {
    const planned = !d.confirmedAt;
    distCard = `<section class="dr-card"><div class="card-head"><h2>분배 예정·지급 결과</h2>${zero && ['CONFIRMED', 'COMPLETED'].includes(d.status) ? '<span class="badge ok">정상 완료 · 지급 없음</span>' : badge('round', d.status)}</div>
    <div class="metrics">${metric('기준 시각', dt(d.recordAt))}${metric('대상 권리자 수', d.holderCount == null ? '-' : `${esc(d.holderCount)}명`)}</div><div class="spacer"></div>
    ${kv([
      ['예상 투자자 몫', won(d.investorPlannedAmount), 'num'], ['예상 기업 귀속액', won(d.companyPlannedAmount), 'num'],
      ['확정 손익', won(d.confirmedProfit), 'num'], ['투자자 배분율', d.shareRate ? rateToPct(d.shareRate) : '-'],
      ['확정 투자자 금액', won(d.investorConfirmedAmount), 'num'], ['확정 기업 귀속액', won(d.companyConfirmedAmount), 'num'],
      ['지급 완료액', won(d.paidAmount), 'num'], ['미지급액', won(d.unpaidAmount), 'num'],
    ])}
    <div class="hint muted" style="font-size:.82rem;margin-top:10px">${planned ? '예정액은 제출한 실적 기준의 예상값이에요. ' : ''}개별 권리자 정보는 제공되지 않아요. 기업 귀속액은 송금액이 아니에요. 분배금은 0원일 수 있으며 원금 상환이 아니에요.</div></section>`;
  }
  let pay = '';
  if (zero && d && ['CONFIRMED', 'COMPLETED'].includes(d.status)) {
    pay = '<section class="dr-card"><div class="callout"><b>확정 분배금이 0원이에요.</b><br>이번 회차는 지급 요청 없이 정상 완료로 처리되며, 사업 종료 절차에도 영향을 주지 않아요. 분배금 0원은 원금 상환이나 손실 확정을 의미하지 않아요.</div></section>';
  } else if (d?.status === 'CONFIRMED') {
    pay = `<section class="dr-card"><div class="card-head"><h2>분배금 지급 요청</h2></div>
      <p>확정된 투자자 분배금은 <b>${won(d.investorConfirmedAmount)}</b>이에요. 지급 재원을 확인한 뒤 요청해 주세요. 한 번 요청하면 취소할 수 없어요.</p>
      <label class="check"><input type="checkbox" id="fundBox"><span>확정 분배금의 지급 재원을 확보했음을 확인합니다.</span></label>
      <button class="btn primary" data-act="payment-request" data-round="${esc(d.roundId)}" data-version="${esc(d.version ?? 1)}">지급 요청</button></section>`;
  } else if (d?.status === 'PAYING') {
    pay = '<section class="dr-card"><div class="callout">지급 요청을 접수했어요. 증권사가 모의 지급을 진행하고 있어요.</div></section>';
  }

  return `<div class="dr-page">${head}${bannerHtml}${rejectedHtml}<div class="dr-grid ${mode === 'submitted' || mode === 'confirmed' ? 'eq' : ''}">${main}${side}</div>${reportTable}${d ? `<section class="dr-card dr-links"><span>이어서 확인하세요</span><a class="btn" href="#/projects/${pid}/profit">이익 분배 내역 보기</a><a class="btn" href="#/projects/${pid}/payout">지급 결과 보기</a></section>` : ''}</div>`;
}

/* 입력값 읽기·검증 */
function drRead(form) {
  const num = (n) => form[n].value.replaceAll(',', '').trim();
  const rev = num('actualRevenue'); const cost = num('actualCost'); const progress = form.progress.value.trim();
  const files = [];
  if (form.fileSales.files[0]) files.push({ file: form.fileSales.files[0], type: 'SALES_PROOF' });
  if (form.fileCost.files[0]) files.push({ file: form.fileCost.files[0], type: 'COST_PROOF' });
  return { rev, cost, progress, files };
}

function drValidate(form, forSubmit) {
  const v = drRead(form);
  const errors = {};
  if (!isDigits(v.rev)) errors.actualRevenue = '원 단위 숫자만 입력해 주세요.';
  if (!isDigits(v.cost)) errors.actualCost = '원 단위 숫자만 입력해 주세요.';
  if (!v.progress) errors.progress = '사업 진행 현황을 입력해 주세요.';
  let fileMsg = null;
  for (const f of v.files) { const m = checkFile(f.file); if (m) fileMsg = m; }
  const draft = form.dataset.draft;
  const unchanged = !!draft && v.rev === form.dataset.dRev && v.cost === form.dataset.dCost && v.progress === form.dataset.dProg;
  const have = (unchanged ? Number(form.dataset.draftDocs) : 0) + v.files.length;
  if (!fileMsg && forSubmit && have < 1) fileMsg = draft && !unchanged && Number(form.dataset.draftDocs) > 0 ? '값을 바꾸면 증빙을 다시 첨부해야 해요.' : '증빙자료를 1건 이상 첨부해 주세요.';
  errors.file = fileMsg || null;
  for (const n of ['actualRevenue', 'actualCost', 'progress', 'file']) setErr(form, n, errors[n]);
  if (forSubmit && !errors.file && !document.getElementById('drAgree').checked) {
    toast('실적과 증빙자료 확인에 체크해 주세요.', 'error');
    return null;
  }
  return Object.values(errors).some(Boolean) ? null : { ...v, unchanged, draft };
}

/* 초안 만들기(필요할 때만) → 증빙 업로드 → (선택) 제출 */
async function drPersist(form, v, doSubmit) {
  let reportId = v.unchanged ? v.draft : null;
  if (!reportId) {
    const r = await api.post(`/issuer/distribution-rounds/${form.dataset.round}/performance-reports`, { actualRevenue: v.rev, actualCost: v.cost, progress: v.progress });
    reportId = r.reportId;
  }
  for (const f of v.files) await api.upload(`/issuer/performance-reports/${reportId}/documents`, f.file, f.type);
  if (doSubmit) await api.post(`/issuer/performance-reports/${reportId}/submit`);
  return reportId;
}

function drModal(form, v) {
  document.getElementById('drModal')?.remove();
  const pnl = drPnl(v.rev, v.cost);
  const filesTxt = v.files.length ? v.files.map((f) => `${REPORT_DOC_TYPES[f.type]} · ${esc(f.file.name)}`).join('<br>') : `저장된 초안의 증빙 ${esc(form.dataset.draftDocs)}건`;
  const el = document.createElement('div');
  el.id = 'drModal';
  el.className = 'dr-modal';
  el.innerHTML = `<div class="dr-dialog" role="dialog" aria-modal="true" aria-labelledby="drMt"><h3 id="drMt">이 내용으로 제출할까요?</h3>
    <dl><dt>실제 매출</dt><dd>${group(v.rev)}원</dd><dt>실제 비용</dt><dd>${group(v.cost)}원</dd><dt>입력값 기준 손익</dt><dd class="${pnl < 0n ? 'neg' : ''}">${drWon(pnl)}</dd><dt>진행 현황</dt><dd>${esc(v.progress.length > 80 ? v.progress.slice(0, 80) + '…' : v.progress)}</dd><dt>증빙</dt><dd>${filesTxt}</dd></dl>
    <p>제출하면 수정할 수 없고, 증권사 검토 후 확정돼요.</p>
    <div class="dr-actions"><button type="button" class="dr-btn ghost" data-act="dr-cancel">다시 확인</button><button type="button" class="dr-btn" data-act="dr-final">최종 제출</button></div></div>`;
  document.body.appendChild(el);
  el.querySelector('[data-act="dr-final"]').focus();
}

/* ---------- 증권 관리 결과 (계좌부 ↔ 분산원장 대사) ---------- */
const CS_TONE = {
  ok: { chip: '정상 관리 중', title: '권리 기록을 꼼꼼하게 확인했어요', sub: '계좌관리기관의 대사 결과를 기준으로 안내합니다.', mid: '✓', midText: '대사 확인', recon: '정상 관리 중', tag: '계좌관리기관 확인' },
  warn: { chip: '대사 확인 중', title: '권리 기록을 확인하고 있어요', sub: '대사가 끝나기 전에는 정상 확정으로 표시하지 않습니다.', mid: '…', midText: '대사 대기', recon: '대사 확인 중', tag: '대사 진행 중' },
  red: { chip: '확인 필요', title: '권리 기록에서 차이가 발견되었어요', sub: '정상 확정이 아니며, 증권사가 원인을 확인하고 있습니다.', mid: '!', midText: '불일치', recon: '불일치 확인 중', tag: '불일치 확인 중' },
  gray: { chip: '발행 전', title: '증권 발행 후 확인할 수 있어요', sub: '발행과 전자등록, 대사가 끝나면 권리 기록을 비교해 보여드려요.', mid: '–', midText: '대기', recon: '발행 전', tag: '발행 전' },
};
function csHtml(m) {
  const t = CS_TONE[m.tone];
  const box = (ico, name, qty, sub) => `<div class="cs-box"><i>${ico}</i><b>${name}</b><div class="cs-qty">${qty}<small>${qty === '-' ? '' : '좌'}</small></div><span>${sub}</span></div>`;
  const row = (k, v, c = '') => `<dt>${k}</dt><dd class="${c}">${v}</dd>`;
  const li = (ico, t1, t2) => `<li><i>${ico}</i><div><b>${t1}</b><span>${t2}</span></div></li>`;
  return `${pfTop(m.name, m.phase)}
    <div class="pf-title"><h1>금융의 신뢰는, 보이지 않는 곳에서</h1></div>
    <p class="pf-sub">증권의 권리 기록부터 마지막 확인까지 우리투자증권이 함께합니다.</p>
    <section class="cs-hero ${m.tone}"><i class="cs-shield">${SIDE_ICONS.shield}</i><div><em>• ${t.chip}</em><h2>${t.title}</h2><p>${t.sub}</p></div></section>
    <div class="cs-grid">
      <section class="pf-card"><div class="cs-head"><h2>두 기록, 하나의 정확한 권리</h2><em class="${m.tone}">• ${t.tag}</em></div>
        <p class="cs-sub">우리투자증권이 계좌부와 분산원장 기록을 비교·확인합니다.</p>
        <div class="cs-ledgers">${box(SIDE_ICONS.doc, '증권 계좌부', m.book, '계좌관리기관 관리 기록')}<div class="cs-mid ${m.tone}"><i>${t.mid}</i><small>${t.midText}</small></div>${box(SIDE_ICONS.chart, '분산원장', m.ledger, '분산원장 반영 기록')}</div>
        <div class="pf-info">총량 일치만으로 정상 상태를 판단하지 않습니다. 권리 기록 및 변동 내역에 대한 증권사의 실제 대사 결과를 표시합니다.</div>
        <ul class="cs-list">${li(SIDE_ICONS.swap, '거래에 따른 권리 이전 관리', '허용된 집계 범위에서 기록 반영 결과를 확인합니다.')}${li(SIDE_ICONS.lock, '권리 기록의 지속적인 관리', '발행인은 개별 투자자 기록을 직접 관리하지 않습니다.')}</ul></section>
      <section class="pf-card"><h2>최근 관리 결과</h2>
        <dl class="pf-lines">${row('관리기관', '우리투자증권')}${row('계좌관리기관 대사 결과', `• ${t.recon}`, m.tone)}${row('발행증권 총량', m.total)}${row('권리 이전 관리', m.transfer, m.transferTone ?? '')}${row('최종 확인 시점', m.at)}${row('조회 기준', '프로젝트 단위 집계')}</dl>
        <div class="pf-info cs-side">대표님은 사업에 집중하세요.<br>증권의 권리 기록과 금융 업무는 우리투자증권이 함께 관리합니다.</div></section>
    </div>
    <div class="cs-trio">${li(SIDE_ICONS.doc, '정확한 권리 기록', '발행 이후에도 계좌부를 책임 있게 관리합니다.')}${li(SIDE_ICONS.swap, '연속성 있는 관리', '거래에 따른 권리 변동을 확인합니다.')}${li(SIDE_ICONS.shield, '금융기관의 책임', '대사 결과와 확인 시점을 투명하게 안내합니다.')}</div>`;
}

async function tabCustody({ sid, p }) {
  const base = { name: p.project.name, phase: p.lifecycleStatus === 'EXTINGUISHED' ? 'close' : ['ISSUED', 'CLOSING', 'REDEEMING'].includes(p.lifecycleStatus) ? 'profit' : 'run' };
  const sm = sid ? await tryGet(`/issuer/securities/${sid}/summary`) : { missing: true };
  const s = sm.data;
  if (!s || !s.issuedQuantity || s.issuedQuantity === '0') {
    return csHtml({ ...base, tone: 'gray', book: '-', ledger: '-', total: '-', transfer: '-', at: '-' });
  }
  const tone = s.reconciliationStatus === 'APPLIED' ? 'ok' : s.reconciliationStatus === 'MISMATCH' ? 'red' : 'warn';
  const tc = Number(s.tradeCount); const cc = Number(s.confirmedTransferCount);
  return csHtml({
    ...base, tone, book: qty(s.bookQuantity ?? s.activeQuantity).replace('좌', ''), ledger: qty(s.ledgerQuantity ?? s.activeQuantity).replace('좌', ''),
    total: qty(s.issuedQuantity), transfer: tc > 0 ? (cc === tc ? '• 기록 반영 확인' : '• 반영 확인 중') : '이전 내역 없음', transferTone: tc > 0 ? (cc === tc ? 'ok' : 'warn') : '',
    at: s.reconciledAt ? dt(s.reconciledAt) : '-',
  });
}

/* ---------- 이익 분배 · 지급 결과 (시안 구조) ---------- */
const PF_RING = (pct) => {
  const r = 70; const c = 2 * Math.PI * r; const a = Math.max(0, Math.min(100, pct)) / 100 * c;
  return `<svg class="pf-ring" viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="${r}" fill="none" stroke="#a9c8e4" stroke-width="22"/><circle cx="90" cy="90" r="${r}" fill="none" stroke="#0067ac" stroke-width="22" stroke-dasharray="${a.toFixed(1)} ${(c - a).toFixed(1)}" transform="rotate(-90 90 90)"/></svg>`;
};
const pfTop = (name, onKey) => `<div class="lh-top"><div class="gp-crumb"><a href="#/">성장</a><i>›</i><span>${esc(name)}</span></div>
</div>`;
const pfSteps = (steps) => {
  const now = steps.findIndex((x) => !x.done);
  return `<ol class="pf-steps">${steps.map((x, i) => `<li class="${x.done ? 'done' : i === now ? 'now' : ''}"><i>${x.done ? '✓' : i + 1}</i><div><b>${x.t}</b><span>${x.s}</span></div></li>`).join('')}</ol>`;
};

/* m: 이익 분배 화면 모델 */
function pfProfitHtml(m) {
  const body = m.zero
    ? `<div class="pf-zero"><b>이번 회차의 분배금은 0원이에요</b><p>확정 손익이 0원 이하이면 분배 재원이 없어요. 지급 요청 없이 정상 완료로 처리되며, 원금 상환이나 손실 확정을 의미하지 않아요.</p></div>`
    : `<div class="pf-donut">${PF_RING(m.pct)}<div class="pf-donut-c"><small>투자자 배분 비율</small><b>${m.pct}%</b></div>
        <ul class="pf-legend"><li><span><i class="a"></i>투자자 전체 이익 분배금</span><b>${m.investor}</b></li><li><span><i class="b"></i>기업 귀속 이익</span><b>${m.company}</b></li></ul></div>`;
  return `${pfTop(m.name, m.phase)}
    <div class="pf-title"><h1>${m.title}</h1><em class="pf-chip ${m.tone}">• ${m.chip}</em></div>
    <p class="pf-sub">${m.sub}</p>
    <div class="pf-grid">
      <section class="pf-card"><span class="pf-k">${m.profitLabel}</span><div class="pf-big">${m.profit}</div><p class="pf-note1">계약상 투자자 이익배분율 ${m.pct}%</p>
        ${body}
        <div class="pf-formula"><span>${m.profitLabel.replace('사업 ', '')}</span><b>${m.profit}</b><i>×</i><span>이익배분율</span><b>${m.pct}%</b></div>
        <div class="pf-info">분배금은 사업 이익의 배분이며, 투자 원금의 반환을 의미하지 않습니다. 개별 투자자 분배금은 우리투자증권이 관리합니다.</div></section>
      <section class="pf-card"><h2>우리투자증권이 함께하는 분배</h2>${pfSteps(m.steps)}
        <dl class="pf-rows"><dt>분배 재원</dt><dd>${m.investor}</dd><dt>분배 횟수</dt><dd>사업당 1회</dd><dt>현재 상태</dt><dd class="${m.tone}">• ${m.stateText}</dd></dl>
        ${m.btn.href ? `<a class="pf-btn" href="${m.btn.href}">${m.btn.label}</a>` : `<button class="pf-btn" type="button" disabled>${m.btn.label}</button>`}
        <p class="pf-fine">${m.fine}</p></section>
    </div>`;
}

/* m: 지급 결과 화면 모델 */
function pfPayoutHtml(m) {
  return `${pfTop(m.name, m.phase)}
    <div class="pf-title"><h1>${m.title}</h1><em class="pf-chip ${m.tone}">• ${m.chip}</em></div>
    <p class="pf-sub">예정액과 실제 지급액은 각각의 확인 결과를 기준으로 표시합니다.</p>
    <div class="pf-grid pf2">
      <section class="pf-card"><span class="pf-k">${m.bigLabel}</span><div class="pf-big">${m.big}</div>
        <dl class="pf-lines">${m.rows.map(([k, v, c]) => `<dt>${k}</dt><dd class="${c ?? ''}">${v}</dd>`).join('')}</dl>${m.action ?? ''}</section>
      <section class="pf-card"><h2>남은 금융 업무</h2>${pfSteps(m.steps)}
        ${m.btn.href ? `<a class="pf-btn ghost" href="${m.btn.href}">${m.btn.label}</a>` : ''}</section>
    </div>`;
}

/* 실제 사업 데이터 → 모델 */
async function pfLoad(sid, p) {
  const [dist, reps, clo] = await Promise.all([api.get(`/issuer/securities/${sid}/distribution-rounds`), api.get(`/issuer/securities/${sid}/performance-reports`), tryGet(`/issuer/securities/${sid}/closure`)]);
  const d = dist.items[0]; const last = reps.items.at(-1); const c = clo.data;
  const rate = d?.shareRate ?? p.submittedVersion?.profitShareRate ?? '0.4';
  const pct = rateToPct(rate).replace('%', '');
  const confirmed = !!d?.confirmedAt;
  let profit = d?.confirmedProfit ?? null;
  if (profit == null && last && ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'].includes(last.status)) { try { profit = String(BigInt(last.actualRevenue) - BigInt(last.actualCost)); } catch { /* 무시 */ } }
  const inv = d?.investorConfirmedAmount ?? d?.investorPlannedAmount ?? null;
  const com = d?.companyConfirmedAmount ?? d?.companyPlannedAmount ?? null;
  const zero = !!d && d.investorConfirmedAmount != null && /^0+$/.test(String(d.investorConfirmedAmount));
  return { d, last, c, pct, confirmed, profit, inv, com, zero, closed: c?.status === 'COMPLETED', pid: p.project.projectId, name: p.project.name };
}

async function tabProfit({ sid, p }) {
  if (!sid) return waiting('증권');
  const x = await pfLoad(sid, p);
  const { d, last } = x;
  const paid = d?.status === 'COMPLETED';
  const steps = [
    { t: '사업 실적 확정', s: '증빙 검토에 따른 확정 손익 확인', done: last?.status === 'APPROVED' },
    { t: '기준일 권리자 확정', s: '증권사 확인 결과에 따른 권리 확인', done: d?.holderCount != null },
    { t: '계약에 따른 분배금 산정', s: x.inv != null ? `전체 분배금 ${wonShort(x.inv)}` : '실적 확정 후 산정', done: x.confirmed },
    { t: '지급 처리', s: paid ? (x.zero ? '지급 없이 정상 완료' : '지급 처리 완료') : d?.status === 'PAYING' ? '지급 처리 중' : d?.status === 'CONFIRMED' ? '지급 요청 필요' : '분배 확정 후 진행', done: paid },
  ];
  let title; let chip; let tone; let stateText; let btn;
  if (!d) { title = '이익 분배를 준비하고 있어요'; chip = '분배 회차 전'; tone = 'gray'; stateText = '분배 회차 등록 전'; }
  else if (!x.confirmed) { title = '분배금을 산정하고 있어요'; chip = '분배 예정'; tone = 'blue'; stateText = '실적 검토 중'; }
  else if (x.zero) { title = '이번에는 분배금이 없어요'; chip = '분배금 0원'; tone = 'ok'; stateText = '정상 완료'; }
  else { title = '함께 만든 성과, 약속한 만큼 나눠요'; chip = '분배금 산정 완료'; tone = 'ok'; stateText = paid ? '지급 완료' : d.status === 'PAYING' ? '지급 처리 중' : '지급 요청 필요'; }
  if (d && x.confirmed) btn = { label: d.status === 'CONFIRMED' && !x.zero ? '지급 요청하러 가기' : '지급 결과 확인', href: `#/projects/${x.pid}/payout` };
  else btn = { label: '지급은 분배 확정 후 가능해요', href: null };
  return pfProfitHtml({
    name: x.name, phase: x.closed ? 'close' : 'profit', title, chip, tone, stateText, btn,
    sub: x.confirmed ? '투자계약에 따른 전체 이익 분배 결과입니다.' : '제출한 실적을 기준으로 한 예상 분배 내역입니다. 확정 전에는 달라질 수 있어요.',
    profitLabel: x.confirmed ? '확정 사업 손익' : '예상 사업 손익', profit: x.profit != null ? wonShort(x.profit) : '-',
    pct: x.pct, zero: x.zero, investor: x.inv != null ? wonShort(x.inv) : '-', company: x.com != null ? wonShort(x.com) : '-', steps,
    fine: '개별 권리자 정보는 제공되지 않아요. 기업 귀속 이익은 송금액이 아니에요.',
  });
}

async function tabPayout({ sid, p }) {
  if (!sid) return waiting('증권');
  const x = await pfLoad(sid, p);
  const { d } = x;
  const paid = d?.status === 'COMPLETED'; const pending = d?.status === 'PAYING'; const need = d?.status === 'CONFIRMED' && !x.zero;
  let title; let chip; let tone;
  if (!d || !x.confirmed) { title = '아직 지급 전이에요'; chip = '지급 전'; tone = 'gray'; }
  else if (x.zero) { title = '지급 없이 정상 완료됐어요'; chip = '지급 없음'; tone = 'ok'; }
  else if (paid) { title = '약속한 분배, 처리 결과를 확인해요'; chip = '지급 완료'; tone = 'ok'; }
  else if (pending) { title = '분배금을 지급하고 있어요'; chip = '지급 대기'; tone = 'blue'; }
  else { title = '분배금 지급을 요청해 주세요'; chip = '지급 요청 필요'; tone = 'red'; }
  const planned = x.inv != null ? wonShort(x.inv) : '-';
  const rows = [
    ['지급 요청 상태', x.zero ? '요청 불필요' : paid || pending ? '접수 완료' : need ? '요청 필요' : '요청 전'],
    ['분배 예정액', planned], ['실제 지급액', paid && !x.zero ? won(d.paidAmount) : x.confirmed && !x.zero ? '0원' : '-'],
    ['지급 처리일시', d?.paidAt ? dt(d.paidAt) : '-'], ['지급 처리 결과', x.zero ? '해당 없음' : paid ? '정상 처리' : pending ? '처리 중' : '-', paid || x.zero ? 'ok' : ''],
  ];
  const action = need ? `<div class="pf-req"><b>분배금 지급 요청</b><p>확정된 투자자 분배금은 <b>${won(d.investorConfirmedAmount)}</b>이에요. 지급 재원을 확인한 뒤 요청해 주세요. 한 번 요청하면 취소할 수 없어요.</p>
      <label class="dr-check"><input type="checkbox" id="fundBox"><span>확정 분배금의 지급 재원을 확보했음을 확인합니다.</span></label>
      <button class="pf-btn" data-act="payment-request" data-round="${esc(d.roundId)}" data-version="${esc(d.version ?? 1)}">지급 요청</button></div>` : '';
  const steps = [
    { t: '분배 지급 결과 확인', s: paid || x.zero ? '실제 처리 결과와 일시를 확인했어요' : '지급 처리 후 결과를 확인합니다', done: paid || x.zero },
    { t: '권리 소멸 및 최종 대사', s: x.closed ? '권리 소멸과 최종 대사가 완료됐어요' : '증권사가 후속 업무를 처리합니다', done: x.closed },
    { t: '사업 종료 확인', s: x.closed ? '필수 금융 업무가 모두 완료됐어요' : '필수 금융 업무 완료 이후 종료됩니다', done: x.closed },
  ];
  return pfPayoutHtml({
    name: x.name, phase: x.closed ? 'close' : 'profit', title, chip, tone,
    bigLabel: paid && !x.zero ? '실제 지급액' : '지급 예정액', big: paid && !x.zero ? wonShort(d.paidAmount) : x.zero ? '0원' : planned,
    rows, action, steps, btn: { label: '사업 종료 현황', href: `#/projects/${x.pid}/closure` },
  });
}

async function tabClosure({ sid }) {
  if (!sid) return waiting('증권');
  const c = await tryGet(`/issuer/securities/${sid}/closure`);
  if (c.missing) return `<section class="card">${empty('종료 절차 전입니다', '분배와 최종 정산이 끝나면 증권사가 종료 절차를 시작합니다.')}</section>`;
  const d = c.data;
  return `<section class="card"><div class="card-head"><h2>최종 정산·권리 소멸</h2>${badge('closure', d.status)}</div>
    ${['PAUSING', 'WAITING_APPROVAL', 'REDEEMING', 'RECONCILING'].includes(d.status) ? '<div class="callout">종료 처리 중입니다. 권리 소멸과 최종 대사가 끝나면 종료가 확정됩니다.</div>' : ''}
    ${['FAILED'].includes(d.status) || d.reconciliationStatus === 'MISMATCH' ? '<div class="callout red">최종 대사에서 불일치가 발견되었습니다. 종료가 확정되지 않았으며, 증권사가 원인을 확인하고 있습니다.</div>' : ''}
    ${['PREPARING', 'BLOCKED'].includes(d.status) ? '<div class="callout warn">종료 대기 중입니다. 신규 거래가 중단되었고 미확정 거래·미지급 건과 대사를 확인하고 있습니다. 종료 확정이 아닙니다.</div>' : d.status === 'COMPLETED' ? '<div class="callout">종료가 확정되었습니다. 유효 수량은 0이며 과거 발행·유통·분배 이력은 그대로 조회할 수 있습니다.</div>' : ''}
    <div class="metrics">${metric('소멸 수량', qty(d.extinguishedQuantity))}${metric('잔여 유효 수량', qty(d.outstandingQuantity))}${metric('대사 상태', badge('recon', d.reconciliationStatus))}${metric('종료 시각', dt(d.reconciledAt))}</div></section>`;
}

route();

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.getElementById('drModal')?.remove();
  if (e.key === 'Escape') document.querySelectorAll('.ps').forEach((p) => { p.querySelector('.ps-menu').hidden = true; p.querySelector('.ps-btn').setAttribute('aria-expanded', 'false'); });
});
