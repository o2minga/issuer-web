import { ApiError } from './errors.js';

const KEY = 'issuer.demo.db.v3';
const B = BigInt;
const uuid = () => crypto.randomUUID();
const SAMPLE_ID = '5b0c7a52-8d1e-4f3a-9c6b-2a7d41e0b101';
const SAMPLE_VERSION_ID = '5b0c7a52-8d1e-4f3a-9c6b-2a7d41e0b102';
const COMPANY_ID = '5b0c7a52-8d1e-4f3a-9c6b-2a7d41e0b100';
const now = () => new Date().toISOString();
const plusDays = (n) => new Date(Date.now() + n * 86400000).toISOString();

const sampleProject = () => {
  const start = new Date();
  const end = new Date(start);
  end.setMonth(end.getMonth() + 18);
  return {
    projectId: SAMPLE_ID, name: 'WattON Biz 1.0', status: 'DRAFT', createdAt: now(),
    versions: [{
      versionId: SAMPLE_VERSION_ID, version: 1,
      name: 'WattON Biz 1.0',
      description: 'AI 전력 사용 패턴 분석 기술을 보유한 WattON의 소상공인용 전력관리기기 생산·판매 사업입니다. 시제품과 성능 검증을 완료했으며 외주 생산 자금을 모집합니다.',
      totalCost: '400000000', targetAmount: '100000000',
      expectedRevenue: '600000000', expectedCost: '400000000',
      startAt: start.toISOString(), endAt: end.toISOString(),
      fundUsePlan: '외주 생산 및 초도 양산 비용',
      minSuccessRate: '1', profitShareRate: '0.4', submittedAt: null,
    }],
    documents: [], review: null, application: null, contract: null,
    security: null, offering: null, issuance: null, payout: null, traded: false,
    rightsEvents: [], round: null, reports: [], paymentRequest: null, closure: null, step: 0,
  };
};

const seed = (withSample = true) => ({
  seq: { project: withSample ? 1 : 0, version: withSample ? 1 : 0, file: 0, doc: 0, report: 0 },
  user: { loginId: 'ceo01', password: 'demo1234' },
  company: { companyId: COMPANY_ID, name: '(주)와튼온', registrationStatus: 'APPROVED', reason: null },
  session: null,
  projects: withSample ? [sampleProject()] : [],
  idem: {},
});

let db = load();
function load() {
  try {
    const v = localStorage.getItem(KEY);
    if (v) return JSON.parse(v);
  } catch { /* 저장소 접근 불가 시 메모리만 사용 */ }
  return seed();
}
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* 무시 */ }
};

export function resetDemo(withSample = true) {
  const keep = db.session;
  db = seed(withSample);
  db.session = keep;
  save();
}

/* 데모 전용: 등록한 사업 삭제 (실제 API에는 없는 기능) */
export function removeProject(id) {
  const before = db.projects.length;
  db.projects = db.projects.filter((x) => String(x.projectId) !== String(id));
  save();
  return db.projects.length < before;
}

/* 04_ERROR_CODE 기준: 입력 형식 400 COMMON-001, 인증 AUTH-00x, 권한 403 COMMON-003, 없음 404 COMMON-004,
   상태·버전 충돌 409 COMMON-005, 멱등 키 본문 충돌 409 COMMON-006, 업무 조건 미충족 422 COMMON-007 */
const FORMAT_CODES = new Set(['BAD_REQUEST', 'VALIDATION', 'FILE_TYPE', 'FILE_SIZE']);
const CODE_BY_STATUS = { 401: 'AUTH-003', 403: 'COMMON-003', 404: 'COMMON-004', 409: 'COMMON-005', 422: 'COMMON-007' };
const err = (status, code, message) => {
  if (FORMAT_CODES.has(code)) return new ApiError(400, 'COMMON-001', message);
  return new ApiError(status, CODE_BY_STATUS[status] ?? code, message);
};
const nextId = () => uuid();

const REQUIRED_DOCS = ['BUSINESS_PLAN', 'INVESTMENT_PLAN'];
const ALLOWED_EXT = ['pdf', 'png', 'jpg', 'jpeg', 'xlsx', 'docx'];
const MAX_BYTES = 10 * 1024 * 1024;

const TERMS = {
  unitPrice: '10000',
  targetQuantity: '10000',
  targetAmount: '100000000',
  minSuccessRate: '1',
  personalLimitRate: '0.3',
  depositRate: '1',
  profitShareRate: '0.4',
  issueFeeRate: '0.02',
  tradeFeeRate: '0.002',
};

const latest = (p) => p.versions[p.versions.length - 1];
const findProject = (id) => {
  const p = db.projects.find((x) => x.projectId === id);
  if (!p) throw err(404, 'NOT_FOUND', '사업을 찾을 수 없습니다.');
  return p;
};
const notReady = (what) => err(404, 'NOT_READY', `${what} 정보가 아직 없습니다. 증권사 처리를 기다리는 중입니다.`);

const holdings = () => ({ A: 2250n, B: 2650n, C: 2650n, D: 2450n });

function distribution(p) {
  const r = p.round;
  if (!r) return null;
  const counted = p.reports.filter((x) => x.status === 'SUBMITTED' || x.status === 'UNDER_REVIEW' || x.status === 'APPROVED').pop();
  const profit = counted ? B(counted.actualRevenue) - B(counted.actualCost) : null;
  const fund = profit == null ? null : profit > 0n ? profit : 0n;
  const investorPlanned = fund == null ? null : (fund * 4n) / 10n;
  const companyPlanned = fund == null ? null : fund - investorPlanned;
  const c = r.confirmed;
  const paid = r.status === 'COMPLETED' && c ? c.investorTotal : '0';
  return {
    roundId: r.roundId,
    recordAt: r.recordAt,
    holderCount: c ? 4 : null,
    plannedAmount: investorPlanned == null ? null : String(investorPlanned),
    investorPlannedAmount: investorPlanned == null ? null : String(investorPlanned),
    companyPlannedAmount: companyPlanned == null ? null : String(companyPlanned),
    confirmedProfit: c ? c.confirmedProfit : null,
    shareRate: c ? '0.4' : null,
    investorConfirmedAmount: c ? c.investorTotal : null,
    companyConfirmedAmount: c ? c.companyAmount : null,
    confirmedAt: c ? c.confirmedAt : null,
    paidAmount: paid,
    paidAt: r.paidAt ?? (r.status === 'COMPLETED' && c ? c.confirmedAt : null),
    unpaidAmount: c ? String(B(c.investorTotal) - B(paid)) : null,
    status: r.status,
    version: r.version ?? 1,
  };
}

function confirmDistribution(p) {
  const rep = p.reports.filter((x) => x.status === 'APPROVED').pop();
  const profit = B(rep.actualRevenue) - B(rep.actualCost);
  const fund = profit > 0n ? profit : 0n;
  const h = holdings();
  let investorTotal = 0n;
  for (const q of Object.values(h)) investorTotal += (fund * 4n * q) / (10n * 10000n);
  p.round.confirmed = {
    confirmedProfit: String(profit),
    investorTotal: String(investorTotal),
    companyAmount: String(fund - investorTotal),
    confirmedAt: now(),
  };
  p.round.status = 'CONFIRMED';
  // 투자자 분배금이 0원이면 지급 요청을 만들지 않고 정상 완료로 처리한다(종료 절차를 막지 않음)
  if (investorTotal === 0n) {
    p.round.status = 'COMPLETED';
    p.paymentRequest = { requestId: null, status: 'NOT_REQUIRED' };
  }
}

function summary(p) {
  const sec = p.security;
  if (!sec) throw notReady('증권');
  const issued = !!p.issuance;
  const closed = p.closure?.status === 'COMPLETED';
  const traded = p.traded;
  return {
    issuedQuantity: issued ? '10000' : '0',
    activeQuantity: issued && !closed ? '10000' : '0',
    burnedQuantity: closed ? '10000' : '0',
    holderCount: issued && !closed ? 4 : 0,
    holdingDistribution: issued && !closed
      ? [{ range: '2,000 ~ 2,999좌', count: 4 }]
      : [],
    tradeCount: traded ? 3 : 0,
    tradeQuantity: traded ? '300' : '0',
    tradeAmount: traded ? '3150000' : '0',
    confirmedTransferCount: traded ? 3 : 0,
    confirmedTransferQuantity: traded ? '300' : '0',
    lifecycleStatus: sec.status,
    reconciliationStatus: closed ? 'APPLIED' : issued ? 'APPLIED' : 'NONE',
    bookQuantity: issued && !closed ? '10000' : '0',
    ledgerQuantity: issued && !closed ? '10000' : '0',
    reconciledAt: closed ? p.closure?.reconciledAt ?? null : p.issuance?.issuedAt ?? null,
    institutionScope: '우리투자증권 (단일 계좌관리기관)',
    tradingStatus: sec.tradingStatus,
  };
}

/* 증권사 웹이 처리하는 단계. 사장님 웹의 입력이 있어야 진행되는 단계는 needs 로 막는다. */
const STEPS = [
  {
    label: '사업 심사 승인 (모의 가치평가)',
    needs: (p) => ['RECEIVED', 'UNDER_REVIEW'].includes(p.review?.status),
    hint: '사장님이 사업 심사를 신청해야 합니다. (보완 요청 중이면 보완 자료를 제출해야 합니다.)',
    run(p) {
      Object.assign(p.review, {
        status: 'APPROVED',
        reason: null,
        valuation: { valuationId: uuid(), estimatedValue: '120000000', status: 'COMPLETED', summary: '모의 평가: 유사 사업 비교 방식' },
        approvedAmount: '100000000',
        decidedAt: now(),
      });
    },
  },
  {
    label: '발행 신청 승인',
    needs: (p) => p.application?.status === 'SUBMITTED',
    hint: '사장님이 발행 신청을 해야 합니다.',
    run(p) {
      p.application.status = 'APPROVED';
      p.application.receivedAt = now();
    },
  },
  {
    label: '투자계약안 제시',
    needs: (p) => p.application?.status === 'APPROVED',
    hint: '발행 신청이 승인되어야 합니다.',
    run(p) {
      p.contract = {
        contractId: uuid(),
        version: 1,
        status: 'PROPOSED',
        consent: null,
        terms: {
          fundingTerms: '모집액 1억 원, 좌당 10,000원, 10,000좌 전량 성립 시에만 발행',
          useTerms: '소상공인용 전력관리기기 외주 생산비 및 초도 양산 비용',
          reportingTerms: '사업 종료 전 1회 실적 보고 및 증빙 제출',
          businessPeriod: '18개월',
          profitShareTerms: '확정 분배 재원의 40%를 투자자에게 귀속. 원금은 보장되지 않음',
          extinctionTerms: '분배·최종 정산 완료 후 전량 소멸',
        },
      };
    },
  },
  {
    label: '계약 체결 확인',
    needs: (p) => !!p.contract?.consent,
    hint: '사장님이 계약 체결에 동의해야 합니다.',
    run(p) {
      p.contract.status = 'ACCEPTED';
      p.contract.concludedAt = now();
    },
  },
  {
    label: '증권·공모 생성 및 청약 개시',
    run(p) {
      p.security = { securityId: p.projectId, name: `${p.name} 투자계약증권`, status: 'PREPARING', tradingStatus: 'NOT_OPEN' };
      p.offering = {
        offeringId: p.projectId,
        offeringStatus: 'OPEN',
        openAt: now(),
        closeAt: plusDays(14),
        terms: { ...TERMS },
        subscription: { validQuantity: '7500', validAmount: '75000000', participantCount: 3, competitionRate: '0.75', achievementRate: '0.75' },
        allocation: null,
      };
    },
  },
  {
    label: '청약 마감 · 모집 판정 · 배정',
    run(p) {
      p.offering.offeringStatus = 'ALLOCATED';
      p.offering.subscription = { validQuantity: '12000', validAmount: '120000000', participantCount: 4, competitionRate: '1.2', achievementRate: '1.2' };
      p.offering.allocation = { status: 'CONFIRMED', validQuantity: '12000', allocatedQuantity: '10000', allocatedAmount: '100000000' };
    },
  },
  {
    label: '납입 정산 · 토큰 발행 · 조달금 지급',
    run(p) {
      const total = B(latest(p).totalCost);
      p.issuance = { manifestQuantity: '10000', registrationStatus: 'APPROVED', bookStatus: 'RECORDED', reconciliationStatus: 'APPLIED', issuanceStatus: 'COMPLETED', issuedAt: now() };
      p.payout = {
        raisedAmount: '100000000',
        issueFee: '2000000',
        plannedAmount: '98000000',
        paidAmount: '98000000',
        paidAt: now(),
        status: 'PAID',
        ownContribution: String(total - 98000000n),
      };
      p.security.status = 'ISSUED';
      p.security.tradingStatus = 'OPEN';
      p.offering.offeringStatus = 'COMPLETED';
      p.rightsEvents = [{ type: 'MINT', quantity: '10000', confirmedAt: now() }];
    },
  },
  {
    label: '유통 거래 · 권리 이전 확정 (3건)',
    run(p) {
      p.traded = true;
      for (const q of ['100', '150', '50']) p.rightsEvents.push({ type: 'TRANSFER', quantity: q, confirmedAt: now() });
    },
  },
  {
    label: '이익 분배 회차 등록',
    run(p) {
      p.round = { roundId: p.projectId, roundNo: 1, periodStart: p.issuance.issuedAt, periodEnd: plusDays(30), recordAt: plusDays(30), status: 'PENDING', version: 1, confirmed: null };
    },
  },
  {
    label: '사업 실적 확정',
    needs: (p) => p.reports.at(-1)?.status === 'SUBMITTED',
    hint: '사장님이 실적을 최종 제출해야 합니다.',
    run(p) {
      const rep = p.reports.at(-1);
      rep.status = 'APPROVED';
      rep.confirmedProfit = String(B(rep.actualRevenue) - B(rep.actualCost));
      rep.reason = null;
    },
  },
  {
    label: '기준일 권리자 · 분배금 확정',
    run: (p) => confirmDistribution(p),
  },
  {
    label: '분배금 모의 지급',
    needs: (p) => !!p.paymentRequest || p.round?.confirmed?.investorTotal === '0',
    hint: '발행인이 분배금 지급을 요청해야 합니다. (확정 분배금이 0원이면 요청 없이 진행됩니다.)',
    run(p) {
      p.round.status = 'COMPLETED';
      if (p.paymentRequest?.status !== 'NOT_REQUIRED') p.round.paidAt = now();
    },
  },
  {
    label: '사업 종료 대기 (거래 중단)',
    run(p) {
      p.security.status = 'CLOSING';
      p.security.tradingStatus = 'CLOSED';
      p.closure = { status: 'PREPARING', extinguishedQuantity: '0', outstandingQuantity: '10000', reconciliationStatus: 'PENDING', reconciledAt: null };
    },
  },
  {
    label: '권리 소멸 · 종료 확정',
    run(p) {
      p.security.status = 'EXTINGUISHED';
      p.closure = { status: 'COMPLETED', extinguishedQuantity: '10000', outstandingQuantity: '0', reconciliationStatus: 'APPLIED', reconciledAt: now() };
    },
  },
];


/* 데모: 샘플 사업(1번)을 "5단계 공모까지 진행된 상태"로 맞춘다 (등록·심사 승인·발행 신청·계약 체결·청약 마감/배정 완료).
   기존 저장 데이터가 아직 시작 전(step 0, 심사 신청 전)일 때만 한 번 적용하고, 그 외 사업은 건드리지 않는다. */
function applyDemoStage5() {
  if (db.demoStage5v2) return;
  const p = db.projects.find((x) => x.projectId === SAMPLE_ID);
  if (!p) return;
  db.demoStage5v2 = true;
  if (p.step !== 0) { save(); return; }
  const v = latest(p);
  const doc = (type, name, size) => ({ documentId: nextId('doc'), fileId: nextId('file'), versionId: v.versionId, documentType: type, fileName: name, size });
  const has = (t) => p.documents.some((d) => d.documentType === t);
  if (!has('BUSINESS_PLAN')) p.documents.push(doc('BUSINESS_PLAN', 'WattON_사업계획서.pdf', 2483712));
  if (!has('INVESTMENT_PLAN')) p.documents.push(doc('INVESTMENT_PLAN', 'WattON_투자계획서.pdf', 1827340));
  const t0 = Date.now() - 20 * 86400000;
  const at = (d) => new Date(t0 + d * 86400000).toISOString();
  p.status = 'SUBMITTED';
  v.submittedAt = v.submittedAt || at(0);
  if (!p.review || p.review.status !== 'RECEIVED') p.review = { reviewId: uuid(), status: 'RECEIVED', submittedAt: at(0) };
  STEPS[0].run(p); p.step = 1; p.review.decidedAt = at(3);
  p.application = { applicationId: uuid(), status: 'SUBMITTED', submittedAt: at(5), receivedAt: null };
  STEPS[1].run(p); p.step = 2; p.application.receivedAt = at(6);
  STEPS[2].run(p); p.step = 3;
  p.contract.consent = { consentId: uuid(), consentedAt: at(8) };
  STEPS[3].run(p); p.step = 4; p.contract.concludedAt = at(9);
  STEPS[4].run(p); p.step = 5; p.offering.openAt = at(10); p.offering.closeAt = at(17);
  STEPS[5].run(p); p.step = 6;
  save();
}


/* 데모: 모든 화면의 데이터를 한 번에 볼 수 있는 "전 과정 완료" 사업을 하나 추가한다.
   등록 → 서류 → 심사 승인 → 발행 신청·계약 → 공모 성립 → 발행·조달금 → 유통 → 실적(반려 후 재제출) → 분배 지급 → 종료 확정.
   한 번만 추가하며, 기존 사업은 건드리지 않는다. */
function applyFullDemo() {
  if (db.fullDemoV1) return;
  db.fullDemoV1 = true;
  const D0 = Date.now() - 590 * 86400000;
  const T = (d) => new Date(D0 + d * 86400000).toISOString();
  const projectId = nextId('project');
  const versionId = nextId('version');
  const start = T(30);
  const end = new Date(new Date(start).setMonth(new Date(start).getMonth() + 18)).toISOString();
  const p = {
    projectId, name: 'WattON Complete 1.0', status: 'SUBMITTED', createdAt: T(0),
    versions: [{
      versionId, version: 1, name: 'WattON Complete 1.0',
      description: '전 과정(등록→심사→발행→유통→분배→종료)을 모두 거친 시연용 사업입니다. 모든 화면에서 완료된 데이터를 확인할 수 있습니다. 소상공인용 전력관리기기 생산·판매 사업.',
      totalCost: '400000000', targetAmount: '100000000', expectedRevenue: '600000000', expectedCost: '400000000',
      startAt: start, endAt: end, fundUsePlan: '외주 생산 및 초도 양산 비용', minSuccessRate: '1', profitShareRate: '0.4', submittedAt: T(3),
    }],
    documents: [], review: { reviewId: projectId, status: 'RECEIVED', submittedAt: T(3) }, application: null, contract: null,
    security: null, offering: null, issuance: null, payout: null, traded: false,
    rightsEvents: [], round: null, reports: [], paymentRequest: null, closure: null, step: 0,
  };
  const doc = (type, name, size) => ({ documentId: nextId('doc'), fileId: nextId('file'), versionId, documentType: type, fileName: name, size });
  p.documents.push(doc('BUSINESS_PLAN', 'WattON_Complete_사업계획서.pdf', 2483712), doc('INVESTMENT_PLAN', 'WattON_Complete_투자계획서.pdf', 1827340), doc('ETC', 'WattON_Complete_시제품성능검증서.pdf', 934120));
  db.projects.push(p);

  const run = (i) => { STEPS[i].run(p); p.step = i + 1; };
  run(0); p.review.decidedAt = T(10);
  p.application = { applicationId: projectId, status: 'SUBMITTED', submittedAt: T(14), receivedAt: null };
  run(1); p.application.receivedAt = T(16);
  run(2); p.contract.contractId = projectId;
  p.contract.consent = { consentId: uuid(), consentedAt: T(20) };
  run(3); p.contract.concludedAt = T(21);
  run(4); p.offering.openAt = T(24); p.offering.closeAt = T(38);
  run(5);
  run(6); p.issuance.issuedAt = T(42); p.payout.paidAt = T(43); p.rightsEvents[0].confirmedAt = T(42);
  run(7); [60, 75, 90].forEach((d, i) => { p.rightsEvents[1 + i].confirmedAt = T(d); });
  run(8); p.round.periodStart = T(42); p.round.periodEnd = T(400); p.round.recordAt = T(410);

  // 실적: 1차 제출이 반려되어 새 버전(v2)으로 재제출·확정
  const rdoc = (type, name) => ({ documentId: nextId('doc'), fileId: nextId('file'), documentType: type, fileName: name, size: 612000 });
  p.reports.push({
    reportId: nextId('report'), version: 1, status: 'REJECTED', actualRevenue: '55000000', actualCost: '40000000',
    progress: '시제품 양산 1차 완료, 전국 120개 매장 납품', documents: [rdoc('SALES_PROOF', '매출증빙_1차.pdf')], submittedAt: T(405),
    reason: '매출 증빙의 금액이 제출 값과 일치하지 않습니다. 증빙을 확인해 새 버전으로 다시 제출해 주세요.', resubmittable: true,
  });
  p.reports.push({
    reportId: nextId('report'), version: 2, status: 'SUBMITTED', actualRevenue: '60000000', actualCost: '40000000',
    progress: '시제품 양산 완료, 전국 120개 매장 납품 및 정산 완료', documents: [rdoc('SALES_PROOF', '매출증빙_2차.pdf'), rdoc('COST_PROOF', '비용증빙_2차.pdf')], submittedAt: T(412),
  });
  run(9);
  run(10); p.round.confirmed.confirmedAt = T(430);
  p.paymentRequest = { requestId: uuid(), status: 'REQUESTED' };
  run(11); p.round.paidAt = T(435);
  run(12);
  run(13); p.closure.reconciledAt = T(540);
  save();
}

export const sim = {
  status() {
    const p = db.projects[0];
    if (!p) return { hasProject: false, total: STEPS.length };
    const s = STEPS[p.step];
    const ready = !!s && (!s.needs || s.needs(p));
    return {
      hasProject: true,
      index: p.step,
      total: STEPS.length,
      done: !s,
      label: s?.label,
      ready,
      hint: s && !ready ? s.hint : null,
      canRejectReport: p.step === 9 && p.reports.at(-1)?.status === 'SUBMITTED',
      canRequestSupplement: p.step === 0 && ['RECEIVED', 'UNDER_REVIEW'].includes(p.review?.status),
    };
  },
  next() {
    const p = db.projects[0];
    const s = p && STEPS[p.step];
    if (!s || (s.needs && !s.needs(p))) return false;
    s.run(p);
    p.step += 1;
    save();
    return true;
  },
  requestSupplement() {
    const p = db.projects[0];
    if (!p || p.step !== 0 || !['RECEIVED', 'UNDER_REVIEW'].includes(p.review?.status)) return false;
    Object.assign(p.review, {
      status: 'SUPPLEMENT_REQUIRED',
      reason: '사업계획서의 자금 사용 내역이 구체적이지 않습니다. 세부 산출 근거가 담긴 자료를 보완해 제출해 주세요.',
      decidedAt: now(),
    });
    p.status = 'SUPPLEMENT_REQUIRED';
    save();
    return true;
  },
  rejectReport() {
    const p = db.projects[0];
    const rep = p?.reports.at(-1);
    if (!rep || rep.status !== 'SUBMITTED') return false;
    rep.status = 'REJECTED';
    rep.reason = '매출 증빙의 금액이 제출 값과 일치하지 않습니다. 증빙을 확인해 새 버전으로 다시 제출해 주세요.';
    rep.resubmittable = true;
    save();
    return true;
  },
};

const page = (items, q) => {
  const size = Math.min(Number(q.size) || 20, 100);
  const pg = Math.max(Number(q.page) || 0, 0);
  return { items: items.slice(pg * size, pg * size + size), page: pg, size, totalCount: items.length };
};

const parseQuery = (path) => {
  const [p, qs = ''] = path.split('?');
  return [p, Object.fromEntries(new URLSearchParams(qs))];
};

const reportView = (r) => ({
  reportId: r.reportId,
  version: r.version,
  status: r.status,
  confirmedProfit: r.confirmedProfit ?? null,
  reason: r.reason ?? null,
  resubmittable: r.status === 'REJECTED' ? !!r.resubmittable : false,
  actualRevenue: r.actualRevenue,
  actualCost: r.actualCost,
  progress: r.progress,
  submittedAt: r.submittedAt ?? null,
  documents: r.documents,
});

const ROUTES = [
  ['POST', /^\/issuer\/auth\/login$/, (m, b) => {
    if (!b?.loginId || !b?.password) throw new ApiError(400, 'COMMON-001', '아이디와 비밀번호를 입력해 주세요.');
    if (b.loginId !== db.user.loginId || b.password !== db.user.password) {
      throw new ApiError(401, 'AUTH-001', '아이디 또는 비밀번호가 올바르지 않습니다.');
    }
    const accessToken = 'demo.' + Math.random().toString(36).slice(2);
    const expiresAt = new Date(Date.now() + 30 * 60000).toISOString();
    db.session = { accessToken, expiresAt };
    save();
    return { accessToken, expiresAt };
  }, true],
  ['POST', /^\/issuer\/auth\/logout$/, () => { db.session = null; save(); return null; }],
  // CEO-029: 토큰의 sub 로 사용자를 다시 조회해 현재 값을 돌려준다
  ['GET', /^\/issuer\/auth\/me$/, () => {
    const u = db.user;
    if (u.status && u.status !== 'ACTIVE') throw new ApiError(403, 'COMMON-003', '이용할 수 없는 계정입니다.');
    return { userId: u.userId ?? 'a3f1c2d4-5e6b-4c7d-8e9f-0a1b2c3d4e5f', role: u.role ?? 'ISSUER', status: u.status ?? 'ACTIVE' };
  }],
  ['GET', /^\/issuer\/me\/company$/, () => db.company],

  ['POST', /^\/issuer\/projects$/, (m, b) => {
    if (db.company.registrationStatus !== 'APPROVED') throw err(403, 'COMPANY_NOT_APPROVED', '승인된 기업만 사업을 등록할 수 있습니다.');
    // 명세 필수: companyId, name, summary, fundingPurpose, businessCost
    for (const k of ['companyId', 'name', 'summary', 'fundingPurpose', 'businessCost']) if (b?.[k] == null || b[k] === '') throw err(400, 'VALIDATION', `필수 값이 비어 있습니다: ${k}`);
    if (b.companyId !== db.company.companyId) throw err(403, 'COMPANY_MISMATCH', '소속 기업의 사업만 등록할 수 있습니다.');
    // 화면에서 함께 받는 공모 조건 입력(명세 외 확장 필드)
    const extra = ['targetAmount', 'expectedRevenue', 'expectedCost', 'startAt', 'endAt', 'minSuccessRate', 'profitShareRate'];
    for (const k of extra) if (b[k] == null || b[k] === '') throw err(400, 'VALIDATION', `필수 값이 비어 있습니다: ${k}`);
    for (const k of ['businessCost', 'targetAmount', 'expectedRevenue', 'expectedCost']) {
      if (!/^\d+$/.test(String(b[k]))) throw err(400, 'VALIDATION', `${k} 는 원 단위 정수여야 합니다.`);
    }
    if (B(b.targetAmount) > B(b.businessCost)) throw err(422, 'VALIDATION', '목표 조달금액은 총사업비를 넘을 수 없습니다.');
    const projectId = nextId('project');
    const versionId = nextId('version');
    const version = {
      versionId, version: 1, name: b.name, description: b.summary, totalCost: String(b.businessCost), fundUsePlan: b.fundingPurpose,
      targetAmount: b.targetAmount, expectedRevenue: b.expectedRevenue, expectedCost: b.expectedCost, startAt: b.startAt, endAt: b.endAt,
      minSuccessRate: b.minSuccessRate, profitShareRate: b.profitShareRate, submittedAt: null,
    };
    db.projects.push({
      projectId, name: b.name, status: 'DRAFT', createdAt: now(),
      versions: [version],
      documents: [], review: null, application: null, contract: null,
      security: null, offering: null, issuance: null, payout: null, traded: false,
      rightsEvents: [], round: null, reports: [], paymentRequest: null, closure: null, step: 0,
    });
    save();
    return { projectId, versionId, status: 'DRAFT' };
  }],
  ['GET', /^\/issuer\/projects(\?.*)?$/, (m, b, q) => {
    let items = db.projects.map((p) => ({
      projectId: p.projectId, name: p.name,
      reviewStatus: p.review?.status ?? 'NONE',
      securityId: p.security?.securityId ?? null,
      lifecycleStatus: p.security?.status ?? null,
    }));
    if (q.status) items = items.filter((x) => x.reviewStatus === q.status);
    return page(items, q);
  }],
  ['GET', /^\/issuer\/projects\/([\w-]+)$/, (m) => {
    const p = findProject(m[1]);
    return {
      project: { projectId: p.projectId, name: p.name, status: p.status, createdAt: p.createdAt },
      submittedVersion: latest(p),
      documents: p.documents,
      security: p.security,
      lifecycleStatus: p.security?.status ?? null,
    };
  }],
  ['POST', /^\/issuer\/projects\/([\w-]+)\/documents$/, (m, b) => {
    const p = findProject(m[1]);
    if (p.status !== 'DRAFT' && p.review?.status !== 'SUPPLEMENT_REQUIRED') throw err(409, 'DOCUMENT_LOCKED', '심사 신청 이후에는 서류를 변경할 수 없습니다. (증권사가 보완을 요청한 경우에만 추가할 수 있습니다.)');
    const f = b?.file;
    if (!f || !b.documentType) throw err(400, 'BAD_REQUEST', '파일과 서류 유형을 선택해 주세요.');
    const ext = f.name.split('.').pop().toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) throw err(422, 'FILE_TYPE', `허용 형식: ${ALLOWED_EXT.join(', ')}`);
    if (f.size > MAX_BYTES) throw err(422, 'FILE_SIZE', '파일은 10MB 이하여야 합니다.');
    const doc = { documentId: nextId('doc'), fileId: nextId('file'), versionId: latest(p).versionId, documentType: b.documentType, fileName: f.name, size: f.size, uploadedAt: now() };
    p.documents.push(doc);
    save();
    return { documentId: doc.documentId, fileId: doc.fileId, versionId: doc.versionId };
  }],
  ['POST', /^\/issuer\/projects\/([\w-]+)\/review-requests$/, (m, b) => {
    const p = findProject(m[1]);
    if (p.review) throw err(409, 'REVIEW_DUPLICATED', '이미 심사를 신청했습니다.');
    if (!Array.isArray(b?.documentIds) || !b.documentIds.length) throw err(400, 'VALIDATION', 'documentIds 는 1건 이상의 배열이어야 합니다.');
    const picked = b.documentIds.map((id) => p.documents.find((d) => d.documentId === id));
    if (picked.some((d) => !d)) throw err(422, 'VALIDATION', '이 사업에 속하지 않은 서류가 포함되어 있습니다.');
    const missing = REQUIRED_DOCS.filter((t) => !picked.some((d) => d.documentType === t));
    if (missing.length) throw err(422, 'REQUIRED_DOCUMENTS', `필수 서류가 없습니다: ${missing.join(', ')}`);
    p.status = 'SUBMITTED';
    latest(p).submittedAt = now();
    p.review = { reviewId: uuid(), status: 'RECEIVED', submittedAt: now() };
    save();
    return { reviewId: p.review.reviewId, status: 'RECEIVED', submittedAt: p.review.submittedAt };
  }],
  ['POST', /^\/issuer\/projects\/([\w-]+)\/review-supplements$/, (m, b) => {
    const p = findProject(m[1]);
    const r = p.review;
    if (!r || r.status !== 'SUPPLEMENT_REQUIRED') throw err(409, 'NOT_SUPPLEMENT', '보완 요청 상태에서만 보완 자료를 제출할 수 있습니다.');
    if (b?.reviewId !== r.reviewId) throw err(400, 'VALIDATION', '심사 번호(reviewId)가 올바르지 않습니다.');
    if (!Array.isArray(b?.documentIds) || !b.documentIds.length) throw err(400, 'VALIDATION', 'documentIds 는 1건 이상의 배열이어야 합니다.');
    const picked = b.documentIds.map((id) => p.documents.find((d) => d.documentId === id));
    if (picked.some((d) => !d)) throw err(422, 'VALIDATION', '이 사업에 속하지 않은 서류가 포함되어 있습니다.');
    // 보완 요청 이후에 새로 첨부한 서류가 1건 이상 있어야 한다
    if (!picked.some((d) => d.uploadedAt && d.uploadedAt > r.decidedAt)) throw err(422, 'NO_NEW_DOCUMENT', '보완 요청 이후에 새로 첨부한 서류가 필요합니다.');
    r.status = 'UNDER_REVIEW';
    r.supplementedAt = now();
    r.reason = null;
    p.status = 'UNDER_REVIEW';
    save();
    return { reviewId: r.reviewId, status: r.status };
  }],
  // CEO-008: 증권사가 기록한 모의 가치평가. 공개 확정된 결과만 내려준다(심사 승인 전에는 빈 목록)
  ['GET', /^\/issuer\/projects\/([\w-]+)\/valuations$/, (m, b, q) => {
    const p = findProject(m[1]);
    const v = p.review?.status === 'APPROVED' ? p.review.valuation : null;
    return page(v ? [v] : [], q);
  }],
  ['GET', /^\/issuer\/projects\/([\w-]+)\/review$/, (m) => {
    const p = findProject(m[1]);
    const r = p.review;
    if (!r) throw err(404, 'NOT_READY', '심사를 신청하지 않았습니다.');
    const open = r.status === 'APPROVED' || r.status === 'REJECTED';
    return {
      reviewId: r.reviewId, status: r.status, reason: r.reason ?? null, decidedAt: r.decidedAt ?? null,
      approvedAmount: open ? r.approvedAmount ?? null : null,
    };
  }],
  ['POST', /^\/issuer\/projects\/([\w-]+)\/issuance-applications$/, (m, b) => {
    const p = findProject(m[1]);
    if (p.review?.status !== 'APPROVED') throw err(409, 'REVIEW_NOT_APPROVED', '승인된 사업만 발행을 신청할 수 있습니다.');
    if (String(b?.reviewId) !== p.review.reviewId) throw err(422, 'VALIDATION', '승인된 심사 번호가 아닙니다.');
    if (!/^[1-9]\d*$/.test(String(b?.desiredQuantity)) || !/^[1-9]\d*$/.test(String(b?.desiredUnitPrice))) throw err(400, 'VALIDATION', '희망 수량과 희망 단가는 양의 정수여야 합니다.');
    if (p.application) throw err(409, 'APPLICATION_DUPLICATED', '이미 발행을 신청했습니다.');
    p.application = { applicationId: uuid(), status: 'SUBMITTED', submittedAt: now(), receivedAt: null, desiredQuantity: String(b.desiredQuantity), desiredUnitPrice: String(b.desiredUnitPrice) };
    save();
    return { applicationId: p.application.applicationId, status: 'SUBMITTED' };
  }],
  ['GET', /^\/issuer\/projects\/([\w-]+)\/issuance-applications$/, (m) => {
    const p = findProject(m[1]);
    if (!p.application) return { issuanceApplication: null };
    const a = p.application;
    return {
      issuanceApplication: {
        applicationId: a.applicationId, status: a.status, submittedAt: a.submittedAt, desiredQuantity: a.desiredQuantity ?? null, desiredUnitPrice: a.desiredUnitPrice ?? null,
        contractAvailable: p.contract?.status === 'PROPOSED' || p.contract?.status === 'ACCEPTED',
        projectDetail: { project: { projectId: p.projectId, name: p.name }, submittedVersion: latest(p), documents: p.documents, security: p.security, lifecycleStatus: p.security?.status ?? null },
        projectReviewDetail: { reviewId: p.review.reviewId, status: p.review.status, projectVersion: latest(p), documents: p.documents },
      },
    };
  }],
  ['GET', /^\/issuer\/issuance-applications\/([\w-]+)\/contract$/, (m) => {
    const p = db.projects.find((x) => x.application?.applicationId === m[1]);
    if (!p) throw err(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
    const c = p.contract;
    if (!c || (c.status !== 'PROPOSED' && c.status !== 'ACCEPTED')) throw err(404, 'CONTRACT_NOT_AVAILABLE', '공개된 계약안이 없습니다.');
    return { contractId: c.contractId, version: c.version, terms: c.terms, status: c.status, acceptedAt: c.consent?.consentedAt ?? null };
  }],
  ['POST', /^\/issuer\/contracts\/([\w-]+)\/consents$/, (m, b) => {
    const p = db.projects.find((x) => x.contract?.contractId === m[1]);
    if (!p) throw err(404, 'NOT_FOUND', '계약을 찾을 수 없습니다.');
    if (b?.version == null || b.version === '') throw err(400, 'VALIDATION', '동의할 계약 버전(version)이 필요합니다.');
    if (String(b.version) !== String(p.contract.version)) throw err(409, 'CONTRACT_VERSION', '계약 버전이 바뀌었습니다. 화면을 새로고침해 최신 계약안을 확인해 주세요.');
    if (p.contract.consent) throw err(409, 'ALREADY_CONSENTED', '이미 동의한 계약입니다.');
    if (p.contract.status !== 'PROPOSED') throw err(409, 'CONTRACT_STATE', '동의할 수 없는 계약 상태입니다.');
    p.contract.consent = { consentId: uuid(), consentedAt: now() };
    save();
    return { contractId: m[1], version: p.contract.version, terms: p.contract.terms, status: 'PROPOSED', acceptedAt: p.contract.consent.consentedAt };
  }],

  ['GET', /^\/issuer\/projects\/([\w-]+)\/offering$/, (m) => {
    const o = findProject(m[1]).offering;
    if (!o) throw notReady('공모');
    return { offeringId: o.offeringId, termsVersion: o.termsVersion ?? '1', terms: o.terms, offeringStatus: o.offeringStatus, openAt: o.openAt, closeAt: o.closeAt };
  }],
  ['GET', /^\/issuer\/offerings\/([\w-]+)\/subscription-summary$/, (m) => {
    const o = findProject(m[1]).offering;
    if (!o) throw notReady('청약');
    return o.subscription;
  }],
  // CEO-013: 시간대별 누적 청약 좌수·금액(개인별 데이터 없음). granularity: HOUR | DAY(기본), from/to 로 구간 지정
  ['GET', /^\/issuer\/offerings\/([\w-]+)\/subscription-trends$/, (m, b, q) => {
    const o = findProject(m[1]).offering;
    if (!o) throw notReady('청약');
    const gran = q.granularity ?? 'DAY';
    if (!['HOUR', 'DAY'].includes(gran)) throw err(400, 'COMMON-001', 'granularity 는 HOUR 또는 DAY 여야 합니다.');
    const from = q.from ? new Date(q.from) : new Date(o.openAt);
    const to = q.to ? new Date(q.to) : new Date(o.closeAt);
    if (isNaN(from) || isNaN(to) || from > to) throw err(400, 'COMMON-001', 'from/to 기간이 올바르지 않습니다.');
    const step = gran === 'HOUR' ? 3600e3 : 86400e3;
    const start = new Date(o.openAt).getTime();
    const end = new Date(o.closeAt).getTime();
    const stop = Math.min(to.getTime(), o.offeringStatus === 'OPEN' ? Math.max(Date.now(), start + step) : end);
    const totalQ = Number(o.subscription?.validQuantity ?? 0);
    const totalA = Number(o.subscription?.validAmount ?? 0);
    const items = [];
    const span = Math.max(end - start, step);
    for (let t = start; t <= stop && items.length < 500; t += step) {
      if (t < from.getTime()) continue;
      const r = Math.min(1, (t - start + step) / span);
      const w = o.offeringStatus === 'OPEN' ? Math.min(1, r) : Math.pow(r, 0.7); // 초반에 몰리는 완만한 곡선
      const f = o.offeringStatus === 'OPEN' ? w : (t + step >= end ? 1 : w);
      items.push({ bucketAt: new Date(t).toISOString(), cumulativeQuantity: String(Math.round(totalQ * f)), cumulativeAmount: String(Math.round(totalA * f)) });
    }
    if (items.length) { const l = items[items.length - 1]; if (o.offeringStatus !== 'OPEN' && stop >= end) { l.cumulativeQuantity = String(totalQ); l.cumulativeAmount = String(totalA); } }
    return page(items, { size: 500, ...q, page: 0 });
  }],
  ['GET', /^\/issuer\/offerings\/([\w-]+)\/allocation-summary$/, (m) => {
    const o = findProject(m[1]).offering;
    if (!o?.allocation) throw notReady('모집 판정');
    return o.allocation;
  }],
  ['GET', /^\/issuer\/projects\/([\w-]+)\/issuance$/, (m) => {
    const p = findProject(m[1]);
    if (!p.issuance) throw notReady('발행');
    const { issuedAt, ...rest } = p.issuance;
    return rest;
  }],
  ['GET', /^\/issuer\/projects\/([\w-]+)\/funding-payout$/, (m) => {
    const p = findProject(m[1]);
    if (!p.payout) throw notReady('조달금 지급');
    return p.payout;
  }],
  ['GET', /^\/issuer\/securities\/([\w-]+)\/summary$/, (m) => summary(findProject(m[1]))],
  // CEO-020: 매매 체결과 실제 권리 이전 확정 수량을 비교. from/to/eventType 으로 구간·유형을 좁힌다
  ['GET', /^\/issuer\/securities\/([\w-]+)\/trading-summary$/, (m, b, q) => {
    const p = findProject(m[1]);
    if (!p.security) throw notReady('증권');
    if (q.eventType && !['MINT', 'TRANSFER', 'BURN'].includes(q.eventType)) throw err(400, 'COMMON-001', 'eventType 은 MINT, TRANSFER, BURN 중 하나여야 합니다.');
    const from = q.from ? new Date(q.from) : null;
    const to = q.to ? new Date(q.to) : null;
    if ((from && isNaN(from)) || (to && isNaN(to)) || (from && to && from > to)) throw err(400, 'COMMON-001', 'from/to 기간이 올바르지 않습니다.');
    // 체결은 유통 거래(권리 이전)만 해당한다. 권리 이전 확정은 확정된 TRANSFER 이력 기준
    const ev = (p.traded ? p.rightsEvents : []).filter((x) => x.type === 'TRANSFER'
      && (!from || new Date(x.confirmedAt) >= from) && (!to || new Date(x.confirmedAt) <= to));
    const include = !q.eventType || q.eventType === 'TRANSFER';
    const sum = ev.reduce((a, x) => a + BigInt(x.quantity), 0n);
    return {
      tradeCount: include ? ev.length : 0,
      tradedQuantity: include ? String(sum) : '0',
      confirmedQuantity: include ? String(sum) : '0',
    };
  }],
  ['GET', /^\/issuer\/securities\/([\w-]+)\/rights-events(\?.*)?$/, (m, b, q) => {
    const p = findProject(m[1]);
    if (!p.security) throw notReady('권리 변동');
    let items = [...p.rightsEvents];
    if (p.closure?.status === 'COMPLETED') items.push({ type: 'BURN', quantity: '10000', confirmedAt: p.closure.reconciledAt });
    if (q.type) items = items.filter((x) => x.type === q.type);
    return page(items, q);
  }],

  ['GET', /^\/issuer\/securities\/([\w-]+)\/reporting-rounds$/, (m) => {
    const r = findProject(m[1]).round;
    return { items: r ? [{ roundId: r.roundId, roundNo: r.roundNo, periodStart: r.periodStart, periodEnd: r.periodEnd, status: r.status }] : [] };
  }],
  ['POST', /^\/issuer\/distribution-rounds\/([\w-]+)\/performance-reports$/, (m, b) => {
    const p = findProject(m[1]);
    if (!p.round) throw err(404, 'NOT_FOUND', '분배 회차가 없습니다.');
    if (p.reports.some((x) => x.status === 'APPROVED')) throw err(409, 'REPORT_CONFIRMED', '확정된 실적은 수정할 수 없습니다.');
    if (p.reports.some((x) => x.status === 'SUBMITTED' || x.status === 'UNDER_REVIEW')) throw err(409, 'REPORT_PENDING', '검토 중인 실적이 있습니다.');
    if (!/^\d+$/.test(String(b?.actualRevenue)) || !/^\d+$/.test(String(b?.actualCost))) throw err(422, 'VALIDATION', '매출과 비용은 원 단위 정수여야 합니다.');
    if (!b?.progress) throw err(422, 'VALIDATION', '사업 진행 현황을 입력해 주세요.');
    const prevDraft = p.reports.find((x) => x.status === 'DRAFT');
    if (prevDraft) p.reports = p.reports.filter((x) => x !== prevDraft);
    const r = { reportId: nextId('report'), version: p.reports.length + 1, status: 'DRAFT', actualRevenue: String(b.actualRevenue), actualCost: String(b.actualCost), progress: b.progress, documents: [], submittedAt: null };
    p.reports.push(r);
    save();
    return { reportId: r.reportId, version: r.version, status: 'DRAFT' };
  }],
  ['POST', /^\/issuer\/performance-reports\/([\w-]+)\/documents$/, (m, b) => {
    const p = db.projects.find((x) => x.reports.some((r) => r.reportId === m[1]));
    const r = p?.reports.find((x) => x.reportId === m[1]);
    if (!r) throw err(404, 'NOT_FOUND', '보고서를 찾을 수 없습니다.');
    if (r.status !== 'DRAFT') throw err(409, 'DOCUMENT_LOCKED', '제출된 보고서에는 증빙을 추가할 수 없습니다.');
    const f = b?.file;
    if (!f || !b.documentType) throw err(400, 'BAD_REQUEST', '파일과 서류 유형을 선택해 주세요.');
    const ext = f.name.split('.').pop().toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) throw err(422, 'FILE_TYPE', `허용 형식: ${ALLOWED_EXT.join(', ')}`);
    if (f.size > MAX_BYTES) throw err(422, 'FILE_SIZE', '파일은 10MB 이하여야 합니다.');
    const doc = { documentId: nextId('doc'), fileId: nextId('file'), documentType: b.documentType, fileName: f.name, size: f.size };
    r.documents.push(doc);
    save();
    return { documentId: doc.documentId, fileId: doc.fileId };
  }],
  ['POST', /^\/issuer\/performance-reports\/([\w-]+)\/submit$/, (m) => {
    const p = db.projects.find((x) => x.reports.some((r) => r.reportId === m[1]));
    const r = p?.reports.find((x) => x.reportId === m[1]);
    if (!r) throw err(404, 'NOT_FOUND', '보고서를 찾을 수 없습니다.');
    if (r.status !== 'DRAFT') throw err(409, 'ALREADY_SUBMITTED', '이미 제출된 보고서입니다.');
    if (!r.documents.length) throw err(422, 'REQUIRED_DOCUMENTS', '증빙을 1건 이상 첨부해 주세요.');
    r.status = 'SUBMITTED';
    r.submittedAt = now();
    save();
    return { reportId: r.reportId, version: r.version, status: 'SUBMITTED', submittedAt: r.submittedAt };
  }],
  ['GET', /^\/issuer\/securities\/([\w-]+)\/performance-reports$/, (m) => ({ items: findProject(m[1]).reports.map(reportView) })],
  ['GET', /^\/issuer\/securities\/([\w-]+)\/distribution-rounds$/, (m) => {
    const d = distribution(findProject(m[1]));
    return { items: d ? [d] : [] };
  }],
  ['POST', /^\/issuer\/distribution-rounds\/([\w-]+)\/payment-requests$/, (m, b) => {
    const p = findProject(m[1]);
    if (p.paymentRequest?.status === 'NOT_REQUIRED') throw err(409, 'ZERO_DISTRIBUTION', '분배금이 0원인 회차는 지급 요청이 필요하지 않습니다. 정상 완료로 처리되었습니다.');
    if (p.paymentRequest) throw err(409, 'DUPLICATE_PAYMENT_REQUEST', '이미 지급을 요청한 분배입니다.');
    if (!p.round || p.round.status !== 'CONFIRMED') throw err(409, 'ROUND_NOT_CONFIRMED', '분배금이 확정된 뒤에 지급을 요청할 수 있습니다.');
    if (b?.expectedVersion == null || b.expectedVersion === '') throw err(400, 'VALIDATION', 'expectedVersion 이 필요합니다.');
    if (Number(b.expectedVersion) !== (p.round.version ?? 1)) throw err(409, 'ROUND_VERSION', '분배 회차 정보가 바뀌었습니다. 화면을 새로고침한 뒤 다시 요청해 주세요.');
    p.paymentRequest = { requestId: uuid(), status: 'REQUESTED' };
    p.round.status = 'PAYING';
    save();
    return distribution(p);
  }],
  ['GET', /^\/issuer\/securities\/([\w-]+)\/closure$/, (m) => {
    const c = findProject(m[1]).closure;
    if (!c) throw notReady('종료');
    return c;
  }],
];

export async function mockHandle(method, rawPath, body, token, idemKey) {
  applyDemoStage5();
  applyFullDemo();
  const [path, query] = parseQuery(rawPath);
  const route = ROUTES.find(([mt, re]) => mt === method && re.test(path));
  if (!route) throw err(404, 'NOT_FOUND', `지원하지 않는 요청입니다: ${method} ${path}`);
  const open = route[3] === true;
  if (!open) {
    const s = db.session;
    if (!s || s.accessToken !== token) throw new ApiError(401, 'AUTH-003', '로그인이 필요합니다.');
    if (new Date(s.expiresAt) < new Date()) throw new ApiError(401, 'AUTH-005', '로그인이 만료되었습니다. 다시 로그인해 주세요.');
  }
  const m = path.match(route[1]);

  // 업무 상태 변경 POST 는 Idempotency-Key 필수(로그인·로그아웃 제외).
  // 같은 주체·경로·키·본문은 이전 결과를 반환하고, 같은 키에 본문이 다르면 409 COMMON-006.
  const needKey = method === 'POST' && !/^\/issuer\/auth\//.test(path);
  const bodyHash = JSON.stringify(body ?? null);
  const idemId = `${db.company.companyId}|${method} ${route[1].source}|${path}|${idemKey}`;
  if (needKey) {
    if (!idemKey) throw new ApiError(400, 'COMMON-001', 'Idempotency-Key 헤더가 필요합니다.');
    db.idem ??= {};
    const rec = db.idem[idemId];
    if (rec) {
      if (rec.hash !== bodyHash) throw new ApiError(409, 'COMMON-006', '같은 요청 번호로 다른 내용이 전송되었습니다.');
      return structuredClone(rec.result);
    }
  }
  const result = structuredClone(route[2](m, body, query)) ?? null;
  if (needKey) {
    db.idem[idemId] = { hash: bodyHash, result, at: Date.now() };
    const keys = Object.keys(db.idem);
    if (keys.length > 200) for (const k of keys.slice(0, keys.length - 200)) delete db.idem[k];
    save();
  }
  return result;
}
