// mock=false 로 바꾸고 apiBase 에 백엔드(issuer 서비스) 주소를 넣으면 실제 API를 호출한다.
// 실제 경로는 apiBase + apiPrefix + 요청 경로 (예: http://localhost:8081/api/v1/issuer/auth/login)
export const CONFIG = {
  mock: true,
  apiBase: 'http://localhost:8081',
  apiPrefix: '/api/v1',
};
