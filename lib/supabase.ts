// Server-side Supabase PostgREST client helper.
// Never import this module in client components.

interface SupabaseConfig {
  url: string;
  anonKey?: string;
  serviceRoleKey?: string;
}

function getSupabaseConfig(): SupabaseConfig | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim() || undefined;
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim() || undefined;

  if (!url || url.includes("your-project-id")) return null;
  if (!serviceRoleKey && (!anonKey || anonKey.includes("your-supabase-anon-key"))) return null;

  return {
    url,
    anonKey: anonKey && !anonKey.includes("your-supabase-anon-key") ? anonKey : undefined,
    serviceRoleKey:
      serviceRoleKey && !serviceRoleKey.includes("your-supabase-service-role-key")
        ? serviceRoleKey
        : undefined,
  };
}

export function isSupabaseReadConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return Boolean(cfg?.url && (cfg.serviceRoleKey || cfg.anonKey));
}

export function isSupabaseWriteConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return Boolean(cfg?.url && cfg.serviceRoleKey);
}

export interface SupabaseResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
}

export async function supabaseRest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    prefer?: string;
    requireWriteKey?: boolean;
  } = {}
): Promise<SupabaseResponse<T>> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    return { ok: false, status: 503, data: null, error: "Supabase is not configured" };
  }

  const key = options.requireWriteKey ? cfg.serviceRoleKey : cfg.serviceRoleKey || cfg.anonKey;
  if (!key) {
    return {
      ok: false,
      status: 503,
      data: null,
      error: "Supabase service-role key is not configured for server writes",
    };
  }

  const headers: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };

  if (options.prefer) {
    headers["Prefer"] = options.prefer;
  }

  try {
    const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!res.ok) {
      const errMsg =
        typeof parsed === "object" && parsed !== null && "message" in parsed
          ? String((parsed as { message: unknown }).message)
          : `Supabase REST error (${res.status})`;
      return { ok: false, status: res.status, data: null, error: errMsg };
    }

    return { ok: true, status: res.status, data: parsed as T, error: null };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      data: null,
      error: err instanceof Error ? err.message : "Failed to reach Supabase",
    };
  }
}
