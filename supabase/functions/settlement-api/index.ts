import { createClient } from "@supabase/supabase-js";
import {
  calculateExpenseShares,
  calculateSettlement,
  createExpenseInputSchema,
  uuidV4Schema,
  type ExpenseRecord,
} from "../../../shared/index.ts";

const MAX_BODY_BYTES = 100 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

const DEFAULT_ALLOWED_ORIGINS = [
  "https://blender333ksh.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

function getAllowedOrigins(): Set<string> {
  const raw = Deno.env.get("ALLOWED_ORIGINS");
  if (!raw) return new Set(DEFAULT_ALLOWED_ORIGINS);
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s !== "*")
  );
}

function buildSecurityHeaders(origin: string | null): Headers {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Vary": "Origin",
  });

  if (origin && getAllowedOrigins().has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Max-Age", "600");
  }

  return headers;
}

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  origin: string | null,
  extraHeaders?: Record<string, string>
): Response {
  const headers = buildSecurityHeaders(origin);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = rateLimitStore.get(clientKey);

  if (!entry || now > entry.resetAt) {
    rateLimitStore.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

async function readJsonBodyWithLimit(req: Request): Promise<unknown> {
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw new Error("PAYLOAD_TOO_LARGE");
  }

  const reader = req.body?.getReader();
  if (!reader) return {};

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new Error("PAYLOAD_TOO_LARGE");
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const text = new TextDecoder().decode(merged).trim();
  return text ? JSON.parse(text) : {};
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  if (origin && !getAllowedOrigins().has(origin)) {
    return jsonResponse(403, { error: "ORIGIN_NOT_ALLOWED" }, null);
  }

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: buildSecurityHeaders(origin) });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const rate = checkRateLimit(ip);
  if (!rate.allowed) {
    return jsonResponse(429, { error: "RATE_LIMIT_EXCEEDED" }, origin, {
      "Retry-After": String(rate.retryAfterSec),
    });
  }

  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse(401, { error: "UNAUTHORIZED" }, origin);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse(500, { error: "SERVER_MISCONFIGURED" }, origin);
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      return jsonResponse(401, { error: "INVALID_SESSION" }, origin);
    }

    const url = new URL(req.url);

    if (req.method === "GET") {
      const tripIdParsed = uuidV4Schema.safeParse(url.searchParams.get("tripId"));
      if (!tripIdParsed.success) {
        return jsonResponse(400, { error: "INVALID_TRIP_ID" }, origin);
      }

      const { data: rows, error } = await supabase
        .from("settlement_expenses")
        .select(
          "id, trip_id, title, currency, total_minor, payer_id, settlement_expense_shares(member_id, amount_minor)"
        )
        .eq("trip_id", tripIdParsed.data)
        .order("created_at", { ascending: true });

      if (error) return jsonResponse(403, { error: "FETCH_DENIED" }, origin);

      const records: ExpenseRecord[] = (rows ?? []).map((row) => ({
        id: row.id,
        tripId: row.trip_id,
        title: row.title,
        currency: row.currency,
        totalMinor: Number(row.total_minor),
        payerId: row.payer_id,
        shares: (row.settlement_expense_shares ?? []).map(
          (s: { member_id: string; amount_minor: number }) => ({
            memberId: s.member_id,
            amountMinor: Number(s.amount_minor),
          })
        ),
      }));

      const byCurrency = new Map<string, ExpenseRecord[]>();
      for (const rec of records) {
        const list = byCurrency.get(rec.currency) ?? [];
        list.push(rec);
        byCurrency.set(rec.currency, list);
      }

      const settlements = [...byCurrency.entries()].map(([currency, list]) =>
        calculateSettlement(list, currency as ExpenseRecord["currency"])
      );

      return jsonResponse(200, { expenses: records, settlements }, origin);
    }

    if (req.method === "POST") {
      const rawBody = await readJsonBodyWithLimit(req);
      const parsed = createExpenseInputSchema.safeParse(rawBody);
      if (!parsed.success) {
        return jsonResponse(
          400,
          { error: "VALIDATION_FAILED", issues: parsed.error.issues.map((i) => i.message) },
          origin
        );
      }

      const shares = calculateExpenseShares(parsed.data);

      const { data: expenseId, error: rpcError } = await supabase.rpc(
        "create_settlement_expense_atomic",
        {
          p_trip_id: parsed.data.tripId,
          p_title: parsed.data.title,
          p_currency: parsed.data.currency,
          p_total_minor: parsed.data.totalMinor,
          p_payer_id: parsed.data.payerId,
          p_shares: shares,
        }
      );

      if (rpcError) return jsonResponse(403, { error: "WRITE_REJECTED" }, origin);
      return jsonResponse(201, { id: expenseId, shares }, origin);
    }

    if (req.method === "DELETE") {
      const tripIdParsed = uuidV4Schema.safeParse(url.searchParams.get("tripId"));
      const expenseIdParsed = uuidV4Schema.safeParse(url.searchParams.get("expenseId"));
      if (!tripIdParsed.success || !expenseIdParsed.success) {
        return jsonResponse(400, { error: "INVALID_RESOURCE_ID" }, origin);
      }

      const { data: deleted, error: delError } = await supabase
        .from("settlement_expenses")
        .delete()
        .eq("id", expenseIdParsed.data)
        .eq("trip_id", tripIdParsed.data)
        .select("id");

      if (delError || !deleted || deleted.length === 0) {
        return jsonResponse(404, { error: "NOT_FOUND_OR_FORBIDDEN" }, origin);
      }

      return jsonResponse(200, { deletedId: expenseIdParsed.data }, origin);
    }

    return jsonResponse(405, { error: "METHOD_NOT_ALLOWED" }, origin);
  } catch (err) {
    if (err instanceof Error && err.message === "PAYLOAD_TOO_LARGE") {
      return jsonResponse(413, { error: "PAYLOAD_TOO_LARGE" }, origin);
    }
    if (err instanceof SyntaxError) {
      return jsonResponse(400, { error: "INVALID_JSON" }, origin);
    }
    console.error("[settlement-api] internal error");
    return jsonResponse(500, { error: "INTERNAL_ERROR" }, origin);
  }
});
