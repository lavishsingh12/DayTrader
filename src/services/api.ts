export class ApiUnavailableError extends Error {
  constructor(message = "Backend not connected. Add the FastAPI URL in Settings to continue.") {
    super(message);
    this.name = "ApiUnavailableError";
  }
}

export const DEFAULT_API_BASE_URL = "http://localhost:8000";

let sessionBaseUrl = "";

export const getApiBaseUrl = () => {
  if (sessionBaseUrl) return sessionBaseUrl;
  const configured = import.meta.env["VITE_API_BASE_URL"];
  if (configured === "off" || configured === "demo") return "";
  return configured?.replace(/\/$/, "") ?? DEFAULT_API_BASE_URL;
};

export const isApiConfigured = () => getApiBaseUrl().length > 0;

export function configureApiBaseUrl(value: string) {
  sessionBaseUrl = value.trim().replace(/\/$/, "");
  if (typeof window !== "undefined") window.dispatchEvent(new Event("daytrader-api-config"));
}

// 30s default: the free Railway backend sleeps when idle and can take
// several seconds to wake on the first request; 8s gave up and showed demo.
export async function apiRequest<T>(path: string, init?: RequestInit, timeoutMs = 30000): Promise<T> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) throw new ApiUnavailableError();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiUnavailableError(`DayTrader backend unreachable at ${baseUrl}.`);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { detail?: { error?: string } | string };
      detail = typeof body.detail === "string" ? body.detail : (body.detail?.error ?? "");
    } catch {
      /* non-JSON error body */
    }
    throw new Error(detail || `The DayTrader service returned ${response.status}. Please try again.`);
  }

  return (await response.json()) as T;
}

/**
 * Backend-first with labelled demo fallback: try the FastAPI backend; on any
 * failure (unreachable, structured demo_fallback error, timeout) return the
 * demo result, whose envelope source is "demo" so the UI labels it as demo.
 * Validation errors from the demo fallback still propagate.
 */
export async function withDemoFallback<T>(
  backend: () => Promise<T>,
  demo: () => Promise<T>,
): Promise<T> {
  if (!isApiConfigured()) return demo();
  try {
    return await backend();
  } catch {
    return demo();
  }
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, { method: "POST", body: JSON.stringify(body) });
}