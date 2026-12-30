const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
if (!SUPABASE_URL) throw new Error("SUPABASE_URL is required");

const rawSecretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
if (!rawSecretKeys) throw new Error("SUPABASE_SECRET_KEYS is required");
const secretKeys = JSON.parse(rawSecretKeys) as Record<string, string>;
const secretKey = secretKeys["default"];
if (!secretKey) throw new Error("The default Supabase secret key is required");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value: string) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}

function pgBytea(hex: string) {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("Invalid token hash");
  return "\\x" + hex.toLowerCase();
}

async function readJson(response: Response) {
  const raw = await response.text();
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return raw; }
}

async function rpc(name: string, body: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: secretKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await readJson(response);
  if (!response.ok) {
    console.error("RPC failed", name, response.status);
    throw new Error("Database operation failed");
  }
  return data;
}

async function authAdmin(path: string, method: string, body?: unknown) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/${path}`, {
    method,
    headers: { apikey: secretKey, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await readJson(response);
  if (!response.ok) {
    console.error("Auth admin request failed", response.status);
    throw new Error("Account operation failed");
  }
  return data as Record<string, unknown> | null;
}

async function redeemActivation(body: Record<string, unknown>) {
  const applicationId = body.application_id;
  const token = typeof body.activation_token === "string" ? body.activation_token : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!isUuid(applicationId) || !/^[0-9a-f]{64}$/i.test(token)) {
    return jsonResponse({ error: "invalid_activation_link" }, 400);
  }
  if (password.length < 8 || password.length > 128) {
    return jsonResponse({ error: "password_must_be_8_to_128_characters" }, 400);
  }

  const claimId = crypto.randomUUID();
  const locked = await rpc("aur_lock_technician_activation", {
    p_application_id: applicationId,
    p_token_hash: pgBytea(await sha256Hex(token)),
    p_claim_id: claimId,
  });
  const claim = Array.isArray(locked) ? locked[0] : locked as Record<string, unknown>;
  if (!claim || !isUuid(claim.application_id) || typeof claim.phone_e164 !== "string") {
    return jsonResponse({ error: "activation_link_invalid_or_expired" }, 400);
  }

  const existingUserId = await rpc("aur_find_auth_user_by_phone", {
    p_phone_e164: claim.phone_e164,
  }) as string | null;

  let authUserId: string;
  if (existingUserId) {
    const roles = await fetch(
      `${SUPABASE_URL}/rest/v1/aur_user_roles?select=role&user_id=eq.${encodeURIComponent(existingUserId)}`,
      { headers: { apikey: secretKey } },
    ).then(readJson) as Array<{ role: string }> | null;
    if (Array.isArray(roles) && roles.some((r) => r.role === "admin" || r.role === "technician")) {
      return jsonResponse({ error: "phone_already_belongs_to_another_technician_or_admin" }, 409);
    }
    await authAdmin(`users/${encodeURIComponent(existingUserId)}`, "PUT", { password });
    authUserId = existingUserId;
  } else {
    const created = await authAdmin("users", "POST", {
      phone: claim.phone_e164,
      password,
      phone_confirm: true,
      user_metadata: { platform: "UR", account_mode: "technician" },
    });
    if (!isUuid(created?.id)) throw new Error("Auth user creation failed");
    authUserId = created.id;
  }

  await rpc("aur_complete_technician_activation", {
    p_application_id: applicationId,
    p_claim_id: claimId,
    p_auth_user_id: authUserId,
  });

  return jsonResponse({ ok: true, activated: true, phone_e164: claim.phone_e164 });
}

async function redeemPasswordReset(body: Record<string, unknown>) {
  const applicationId = body.application_id;
  const token = typeof body.reset_token === "string" ? body.reset_token : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!isUuid(applicationId) || !/^[0-9a-f]{64}$/i.test(token)) {
    return jsonResponse({ error: "invalid_reset_link" }, 400);
  }
  if (password.length < 8 || password.length > 128) {
    return jsonResponse({ error: "password_must_be_8_to_128_characters" }, 400);
  }

  const claimId = crypto.randomUUID();
  const locked = await rpc("aur_lock_technician_password_reset", {
    p_application_id: applicationId,
    p_token_hash: pgBytea(await sha256Hex(token)),
    p_claim_id: claimId,
  });
  const claim = Array.isArray(locked) ? locked[0] : locked as Record<string, unknown>;
  if (!claim || !isUuid(claim.auth_user_id)) {
    return jsonResponse({ error: "reset_link_invalid_or_expired" }, 400);
  }

  await authAdmin(`users/${encodeURIComponent(claim.auth_user_id)}`, "PUT", { password });
  await rpc("aur_complete_technician_password_reset", {
    p_application_id: applicationId,
    p_claim_id: claimId,
    p_auth_user_id: claim.auth_user_id,
  });
  return jsonResponse({ ok: true, password_updated: true });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.action !== "string") return jsonResponse({ error: "Invalid request" }, 400);
    if (body.action === "redeem_activation") return await redeemActivation(body);
    if (body.action === "redeem_password_reset") return await redeemPasswordReset(body);
    return jsonResponse({ error: "Unsupported action" }, 400);
  } catch (error) {
    console.error("technician-account-access failed:", error instanceof Error ? error.message : "unknown error");
    return jsonResponse({ error: "Request could not be completed" }, 500);
  }
});
