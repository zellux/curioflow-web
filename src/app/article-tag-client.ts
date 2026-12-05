export type TagLink = { id: string; name: string };
export type TagSummary = TagLink & { itemCount: number };

export function tagPageHref(id?: string, search?: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search ?? {})) if (value) params.set(key, value);
  const path = id ? `/tags/${encodeURIComponent(id)}` : "/tags";
  return params.size ? `${path}?${params}` : path;
}

export class ArticleTagRequestError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

export async function articleTagRequest<T>(endpoint: string, init?: RequestInit): Promise<T> {
  const response = await fetch(endpoint, { cache: "no-store", ...init });
  const body = await response.json().catch(() => ({})) as { message?: string; error?: string; code?: string };
  if (!response.ok) throw new ArticleTagRequestError(body.message ?? body.error ?? "Unable to save tags.", body.code);
  return body as T;
}

export function tagRequest(method: string, key: string, body?: object) {
  return { method, headers: { "Content-Type": "application/json", "Idempotency-Key": key }, body: body && JSON.stringify(body) };
}

export function newTagRequestKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, "0")).join("");
}
