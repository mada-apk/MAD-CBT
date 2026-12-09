let inMemoryToken = '';
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string) {
  inMemoryToken = token;
}

export function getAuthToken(): string {
  return inMemoryToken;
}

export function clearAuthToken() {
  inMemoryToken = '';
}

export function registerUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

function handleUnauthorizedIfAuthenticated(status: number, hadToken: boolean) {
  if (status === 401 && hadToken) {
    inMemoryToken = '';
    if (unauthorizedHandler) {
      unauthorizedHandler();
    }
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  const hadToken = Boolean(inMemoryToken);
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    handleUnauthorizedIfAuthenticated(res.status, hadToken);
    const errMsg = (data as { error?: string })?.error || `Permintaan gagal (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function downloadAuthenticatedFile(url: string, filename: string): Promise<void> {
  const headers = new Headers();
  const hadToken = Boolean(inMemoryToken);
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    handleUnauthorizedIfAuthenticated(res.status, hadToken);
    throw new Error('Gagal mengunduh berkas.');
  }
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objUrl);
}

export async function downloadAuthenticatedCsv(url: string, filename: string): Promise<void> {
  return downloadAuthenticatedFile(url, filename);
}

export function typesetMath(element: HTMLElement | null) {
  if (!element) return;
  const mj = (window as unknown as { MathJax?: { typesetPromise?: (els: HTMLElement[]) => Promise<void> } }).MathJax;
  if (mj && typeof mj.typesetPromise === 'function') {
    mj.typesetPromise([element]).catch(() => {});
  }
}
