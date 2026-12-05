// Set to the verified HTTPS Worker origin before publishing.
const productionOrigin = '';
export const API_BASE = location.hostname === '127.0.0.1' || location.hostname === 'localhost'
  ? 'http://127.0.0.1:8787'
  : productionOrigin;
