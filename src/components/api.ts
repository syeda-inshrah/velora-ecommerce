export class ApiError extends Error {
  constructor(message: string, public status: number, public code = "", public fields: Record<string, string> = {}) {
    super(message);
  }
}

/** JSON request whose failures always carry a message that can be shown as is. */
export async function api<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError("The store can't be reached. Check your connection, then try again.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error?.message ?? "Something failed on our side. Try again in a moment.", res.status, data?.error?.code, data?.error?.fields);
  return data as T;
}
export const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : "Something failed on our side. Try again in a moment.");
