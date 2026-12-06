import type { ApiErrorBody } from "./types";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(
  /\/$/,
  "",
);

export class ApiError extends Error {
  status: number;
  code: string;
  body: ApiErrorBody | null;

  constructor(status: number, message: string, code = "REQUEST_FAILED", body: ApiErrorBody | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${API_URL}/api/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: "{}",
        });

        return response.ok;
      } catch {
        return false;
      }
    })().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

function messageFromBody(body: ApiErrorBody | null, fallback: string): string {
  return (
    body?.error?.message ??
    body?.errors?.[0]?.detail ??
    body?.errors?.[0]?.message ??
    fallback
  );
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");

  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  let response: Response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers,
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "Cannot reach the TeeGrid API", "NETWORK_ERROR");
  }

  if (
    response.status === 401 &&
    retry &&
    !path.startsWith("/api/auth/") &&
    (await refreshSession())
  ) {
    return apiFetch<T>(path, init, false);
  }

  const contentType = response.headers.get("content-type") ?? "";
  const body =
    response.status === 204
      ? null
      : contentType.includes("application/json")
        ? ((await response.json().catch(() => null)) as T | ApiErrorBody | null)
        : await response.text().catch(() => null);

  if (!response.ok) {
    const errorBody =
      body && typeof body === "object" ? (body as ApiErrorBody) : null;

    throw new ApiError(
      response.status,
      messageFromBody(errorBody, response.statusText || "Something went wrong"),
      errorBody?.error?.code ?? "REQUEST_FAILED",
      errorBody,
    );
  }

  return body as T;
}

function withBody(method: string) {
  return <T>(path: string, body?: unknown, init: RequestInit = {}) =>
    apiFetch<T>(path, {
      ...init,
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: withBody("POST"),
  patch: withBody("PATCH"),
  put: withBody("PUT"),
  delete: <T>(path: string) => apiFetch<T>(path, { method: "DELETE" }),
};

export { API_URL };
