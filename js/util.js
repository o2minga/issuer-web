export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const group = (s) => {
  if (s == null || s === '') return '-';
  const str = String(s);
  const neg = str.startsWith('-');
  const digits = neg ? str.slice(1) : str;
  const [int, frac] = digits.split('.');
  return (neg ? '-' : '') + int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? '.' + frac : '');
};

export const won = (s) => (s == null ? '-' : group(s) + '원');
export const qty = (s) => (s == null ? '-' : group(s) + '좌');

export const dt = (iso) =>
  iso
    ? new Date(iso).toLocaleString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '-';

export const day = (iso) =>
  iso ? new Date(iso).toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' }) : '-';

export const isDigits = (s) => /^\d+$/.test(s);

// 비율은 0~1 문자열로 주고받고 화면은 %로 보여 준다. 부동소수점을 거치지 않도록 문자열로만 이동한다.
export const rateToPct = (r) => {
  if (r == null) return '-';
  const [i, f = ''] = String(r).split('.');
  const frac = f.padEnd(2, '0');
  let int = (i + frac.slice(0, 2)).replace(/^0+(?=\d)/, '');
  const rest = frac.slice(2).replace(/0+$/, '');
  return (rest ? int + '.' + rest : int) + '%';
};

export const pctToRate = (p) => {
  const [i, f = ''] = String(p).trim().split('.');
  const s = i.padStart(3, '0');
  const int = s.slice(0, -2).replace(/^0+(?=\d)/, '');
  const frac = (s.slice(-2) + f).replace(/0+$/, '');
  return frac ? int + '.' + frac : int;
};

export const isPct = (p) => /^\d{1,3}(\.\d{1,4})?$/.test(p) && Number(p) <= 100;

export const toIsoKst = (dateStr, end = false) => `${dateStr}T${end ? '23:59:59' : '00:00:00'}+09:00`;
