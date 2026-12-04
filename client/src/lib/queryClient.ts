import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { timeZone } from "./dates";

const tzHeaders = (): Record<string, string> => { const tz = timeZone(); return tz ? { "X-Timezone": tz } : {}; };

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    throw new Error(`${res.status}: ${text}`);
  }
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
): Promise<Response> {
  const res = await fetch(url, {
    method,
    headers: data ? { "Content-Type": "application/json", ...tzHeaders() } : tzHeaders(),
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
  });

  await throwIfResNotOk(res);
  return res;
}

/**
 * GET a JSON resource and throw on an error status. Use this in hand-written
 * query functions: a bare `fetch(...).then(r => r.json())` hands an error body
 * like `{ message }` to code that expects a list, and the screen crashes
 * ("x.map is not a function", "object is not iterable") on any 401/429/500.
 */
export async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "include", headers: tzHeaders() });
  await throwIfResNotOk(res);
  return (await res.json()) as T;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    const res = await fetch(queryKey.join("/") as string, {
      credentials: "include",
      headers: tzHeaders(),
    });

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    return await res.json();
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      // Data written by someone else (a client joining a coach, a coach
      // editing a plan) never shows up under staleTime: Infinity. Thirty
      // seconds keeps navigation instant while letting screens refresh when
      // they're opened again.
      staleTime: 30_000,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
