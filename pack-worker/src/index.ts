/**
 * Drawslip Organizer Pack fulfillment Worker.
 *
 * POST /webhook  — Dodo payment.succeeded (Standard Webhooks signature)
 * GET  /check?payment_id=pay_xxx — frontend unlock probe
 * GET  /health
 *
 * Unlock proof = verified webhook wrote payment_id into KV.
 * Browser return_url alone is never enough.
 */

export interface Env {
  PACK_KV: KVNamespace;
  DODO_PAYMENTS_WEBHOOK_KEY: string;
  PACK_PRODUCT_IDS: string;
  ALLOWED_ORIGINS: string;
}

type Json = Record<string, unknown>;

function json(data: Json, status = 200, extraHeaders: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function corsHeaders(origin: string | null, allowed: string): HeadersInit {
  const list = allowed.split(",").map((s) => s.trim()).filter(Boolean);
  const ok = origin && list.includes(origin) ? origin : list[0] || "*";
  return {
    "access-control-allow-origin": ok,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

function productIds(env: Env): Set<string> {
  return new Set(
    String(env.PACK_PRODUCT_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

/** Decode Standard Webhooks secret: whsec_<base64> or raw base64. */
function decodeWebhookSecret(secret: string): Uint8Array {
  const raw = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  const bin = atob(raw);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Standard Webhooks verify:
 * HMAC-SHA256(key=secret, msg=`${id}.${timestamp}.${body}`) → base64, compared to v1,<sig>
 */
async function verifyStandardWebhook(
  secret: string,
  rawBody: string,
  headers: Headers
): Promise<void> {
  const id = headers.get("webhook-id") || "";
  const ts = headers.get("webhook-timestamp") || "";
  const sigHeader = headers.get("webhook-signature") || "";
  if (!id || !ts || !sigHeader) throw new Error("missing webhook headers");

  const now = Math.floor(Date.now() / 1000);
  const timestamp = Number.parseInt(ts, 10);
  if (!Number.isFinite(timestamp)) throw new Error("bad timestamp");
  if (Math.abs(now - timestamp) > 300) throw new Error("timestamp out of tolerance");

  const key = await crypto.subtle.importKey(
    "raw",
    decodeWebhookSecret(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const toSign = new TextEncoder().encode(`${id}.${ts}.${rawBody}`);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, toSign));

  const candidates = sigHeader.split(" ").map((part) => {
    const [ver, b64] = part.split(",", 2);
    return { ver, bytes: b64 ? b64ToBytes(b64) : new Uint8Array() };
  });

  const ok = candidates.some((c) => c.ver === "v1" && timingSafeEqual(mac, c.bytes));
  if (!ok) throw new Error("no matching signature");
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

function collectProductIds(data: Record<string, unknown>): string[] {
  const ids: string[] = [];
  const push = (x: unknown) => {
    if (typeof x === "string" && x) ids.push(x);
  };

  push(data.product_id);

  const cart = data.product_cart;
  if (Array.isArray(cart)) {
    for (const item of cart) {
      const row = asRecord(item);
      if (row) push(row.product_id);
    }
  }

  const items = data.items;
  if (Array.isArray(items)) {
    for (const item of items) {
      const row = asRecord(item);
      if (row) {
        push(row.product_id);
        const product = asRecord(row.product);
        if (product) push(product.product_id);
      }
    }
  }

  return ids;
}

async function handleWebhook(request: Request, env: Env): Promise<Response> {
  if (!env.DODO_PAYMENTS_WEBHOOK_KEY) {
    return json({ error: "webhook key not configured" }, 500);
  }

  const rawBody = await request.text();
  try {
    await verifyStandardWebhook(env.DODO_PAYMENTS_WEBHOOK_KEY, rawBody, request.headers);
  } catch {
    return json({ error: "invalid signature" }, 401);
  }

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  const webhookId = request.headers.get("webhook-id") || "";
  if (webhookId) {
    const seenKey = `wh:${webhookId}`;
    const seen = await env.PACK_KV.get(seenKey);
    if (seen) return json({ received: true, duplicate: true });
    await env.PACK_KV.put(seenKey, "1", { expirationTtl: 60 * 60 * 24 * 30 });
  }

  const type = String(event.type || "");
  if (type === "payment.succeeded") {
    const data = asRecord(event.data) || {};
    const paymentId = typeof data.payment_id === "string" ? data.payment_id : "";
    if (!paymentId) return json({ received: true, skipped: "no payment_id" });

    const allowed = productIds(env);
    const bought = collectProductIds(data);
    // Subscription payments carry no product IDs. They belong to other products on this Dodo account.
    const match = allowed.size === 0 || bought.some((id) => allowed.has(id));

    if (!match) {
      return json({ received: true, skipped: "product_mismatch", products: bought });
    }

    const record = {
      unlocked: true,
      payment_id: paymentId,
      products: bought,
      at: new Date().toISOString(),
      webhook_id: webhookId || null,
    };
    await env.PACK_KV.put(`pay:${paymentId}`, JSON.stringify(record));
    return json({ received: true, unlocked: paymentId });
  }

  return json({ received: true, ignored: type || "unknown" });
}

async function handleCheck(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  const url = new URL(request.url);
  const paymentId = (url.searchParams.get("payment_id") || "").trim();
  if (!paymentId || !/^pay_[A-Za-z0-9_-]+$/.test(paymentId)) {
    return json({ unlocked: false, error: "bad payment_id" }, 400, cors);
  }

  const raw = await env.PACK_KV.get(`pay:${paymentId}`);
  if (!raw) return json({ unlocked: false }, 200, cors);

  try {
    const parsed = JSON.parse(raw) as { unlocked?: boolean };
    return json({ unlocked: Boolean(parsed.unlocked), payment_id: paymentId }, 200, cors);
  } catch {
    return json({ unlocked: true, payment_id: paymentId }, 200, cors);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const cors = corsHeaders(origin, env.ALLOWED_ORIGINS || "");

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "drawslip-pack" }, 200, cors);
    }

    if (url.pathname === "/webhook" && request.method === "POST") {
      // No CORS needed for Dodo → Worker.
      return handleWebhook(request, env);
    }

    if (url.pathname === "/check" && request.method === "GET") {
      return handleCheck(request, env, cors);
    }

    return json({ error: "not found" }, 404, cors);
  },
} satisfies ExportedHandler<Env>;
