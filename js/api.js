import { CONFIG } from './config.js';
import { ApiError, fromResponse } from './errors.js';
import { mockHandle } from './mock.js?v=s29';

const TOKEN_KEY = 'issuer.session';

export const session = {
  get() {
    try { return JSON.parse(sessionStorage.getItem(TOKEN_KEY)); } catch { return null; }
  },
  set(v) { sessionStorage.setItem(TOKEN_KEY, JSON.stringify(v)); },
  clear() { sessionStorage.removeItem(TOKEN_KEY); },
  valid() {
    const s = this.get();
    return !!s && new Date(s.expiresAt) > new Date();
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 업무 상태 변경 POST 는 Idempotency-Key 가 필요하다(로그인·로그아웃 제외). 같은 키 + 같은 본문은 서버가 이전 결과를 돌려준다. */
const needsKey = (method, path) => method === 'POST' && !path.startsWith('/issuer/auth/');

async function request(method, path, { body, form, idempotencyKey } = {}) {
  const token = session.get()?.accessToken;
  const idemKey = needsKey(method, path) ? (idempotencyKey ?? crypto.randomUUID()) : null;
  if (CONFIG.mock) {
    await sleep(120 + Math.random() * 160);
    const payload = form ? { file: { name: form.file.name, size: form.file.size, type: form.file.type }, documentType: form.documentType } : body;
    return mockHandle(method, path, payload, token, idemKey);
  }

  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (idemKey) headers['Idempotency-Key'] = idemKey;
  let payload;
  if (form) {
    payload = new FormData();
    payload.append('file', form.file);
    payload.append('documentType', form.documentType);
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(CONFIG.apiBase + CONFIG.apiPrefix + path, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, 'NETWORK', '서버에 연결할 수 없습니다. 네트워크 상태를 확인해 주세요.');
  }
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw fromResponse(res.status, json);
  // 성공 응답은 본문 그대로(명세) 또는 {data} 래퍼(이전 형식) 모두 허용
  return json && Object.prototype.hasOwnProperty.call(json, 'data') ? json.data ?? null : json ?? null;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body, opts) => request('POST', path, { body, ...opts }),
  upload: (path, file, documentType) => request('POST', path, { form: { file, documentType } }),

  async openFile(fileId, fileName) {
    if (CONFIG.mock) return { demo: true, fileName };
    const token = session.get()?.accessToken;
    const res = await fetch(`${CONFIG.apiBase}${CONFIG.apiPrefix}/files/${fileId}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new ApiError(res.status, 'FILE', '파일을 열 수 없습니다.');
    const type = res.headers.get('content-type') ?? '';
    if (type.includes('json')) {
      const json = await res.json();
      window.open(json.data?.url ?? json.url, '_blank', 'noopener');
    } else {
      window.open(URL.createObjectURL(await res.blob()), '_blank', 'noopener');
    }
    return { demo: false };
  },
};
