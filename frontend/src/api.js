// Small wrapper around fetch. The session lives in an HttpOnly cookie, so the browser sends it automatically.
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // A 401 on a normal request means the session ran out: let the app send the user back to log in
    const publicPaths = ['/auth/login', '/auth/register', '/auth/me', '/auth/logout'];
    if (res.status === 401 && !publicPaths.includes(path)) window.dispatchEvent(new Event('session-expired'));
    const err = new Error(data?.error?.message || 'Request failed');
    err.status = res.status;
    err.details = data?.error?.details;
    throw err;
  }
  return data;
}

export const money = (n) => `Rs ${Number(n).toLocaleString()}`;
