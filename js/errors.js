export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/* 04_ERROR_CODE 기준 기본 안내문. 서버가 detail/title 을 주면 그것을 우선한다. */
const FALLBACK = {
  'COMMON-001': '입력 형식 또는 필수값을 확인해 주세요.',
  'COMMON-003': '이 작업을 수행할 권한이 없습니다.',
  'COMMON-004': '요청한 정보를 찾을 수 없습니다.',
  'COMMON-005': '현재 상태에서는 처리할 수 없습니다. 화면을 새로고침한 뒤 다시 시도해 주세요.',
  'COMMON-006': '같은 요청 번호로 다른 내용이 전송되었습니다. 화면을 새로고침한 뒤 다시 시도해 주세요.',
  'COMMON-007': '업무 조건이 충족되지 않아 처리할 수 없습니다.',
  'COMMON-008': '서버 내부 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
  'COMMON-009': '서비스를 일시적으로 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.',
  'AUTH-001': '아이디 또는 비밀번호가 올바르지 않습니다.',
  'AUTH-002': '이용할 수 없는 계정입니다. 담당자에게 문의해 주세요.',
  'AUTH-003': '로그인이 필요합니다.',
  'AUTH-004': '유효하지 않은 인증 정보입니다. 다시 로그인해 주세요.',
  'AUTH-005': '로그인이 만료되었습니다. 다시 로그인해 주세요.',
};
const BY_STATUS = { 400: 'COMMON-001', 403: 'COMMON-003', 404: 'COMMON-004', 409: 'COMMON-005', 422: 'COMMON-007', 500: 'COMMON-008', 503: 'COMMON-009' };

/* problem+json(type, title, status, detail, instance, code) 와 이전 {error:{code,message}} 형식을 모두 해석한다 */
export function fromResponse(status, json) {
  const code = json?.code ?? json?.error?.code ?? BY_STATUS[status] ?? 'ERROR';
  const message = json?.detail ?? json?.title ?? json?.error?.message ?? FALLBACK[code] ?? '요청을 처리하지 못했습니다.';
  return new ApiError(status, code, message);
}
