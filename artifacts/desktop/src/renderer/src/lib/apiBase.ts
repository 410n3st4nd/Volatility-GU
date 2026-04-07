let baseUrl = "http://127.0.0.1:3000";
let resolved = false;

export async function resolveApiBase(): Promise<string> {
  if (resolved) return baseUrl;
  const w = window as unknown as { api?: { getServerUrl?: () => Promise<string> } };
  if (w.api?.getServerUrl) {
    baseUrl = await w.api.getServerUrl();
  }
  resolved = true;
  return baseUrl;
}

export function getApiBase(): string {
  return baseUrl;
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const base = await resolveApiBase();
  const url = `${base}${path}`;
  return fetch(url, init);
}
