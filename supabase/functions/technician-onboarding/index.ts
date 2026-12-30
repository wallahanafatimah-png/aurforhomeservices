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
  const bytes = new TextEncoder().encode(value);
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

function pgBytea(hex: string) {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("Invalid token hash");
  return "\\x" + hex.toLowerCase();
}

function newToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

async function readJson(response: Response) {
  const raw = await response.text();
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return raw; }
}

async function rpc(name: string, body: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: secretKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await readJson(response);
  if (!response.ok) {
    console.error("RPC failed", name, response.status, typeof data === "string" ? data : "structured error");
    throw new Error("Database operation failed");
  }
  return data;
}

async function authAdmin(path: string, method: string, body?: unknown) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/${path}`, {
    method,
    headers: {
      apikey: secretKey,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await readJson(response);
  if (!response.ok) {
    console.error("Auth admin request failed", response.status);
    throw new Error("Account operation failed");
  }
  return data as Record<string, unknown> | null;
}

async function storageObject(bucket: string, path: string, method: string, file?: File) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const headers: Record<string, string> = {
    apikey: secretKey,
  };
  if (file) {
    headers["Content-Type"] = file.type;
    headers["x-upsert"] = "false";
  }
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`, {
    method,
    headers,
    body: file,
  });
  const data = await readJson(response);
  if (!response.ok) {
    console.error("Storage operation failed", response.status);
    throw new Error("File upload failed");
  }
  return data;
}

async function checkStartRate(phoneLocal: string, req: Request) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const phoneFingerprint = await sha256Hex(`${phoneLocal}:${secretKey}`);
  const ipFingerprint = await sha256Hex(`${forwarded}:${secretKey}`);
  return await rpc("aur_check_technician_onboarding_start_rate", {
    p_phone_fingerprint: pgBytea(phoneFingerprint),
    p_ip_fingerprint: pgBytea(ipFingerprint),
  }) as boolean;
}

async function handleStart(body: Record<string, unknown>, req: Request) {
  const phoneLocal = typeof body.phone_local === "string" ? body.phone_local.trim() : "";
  if (!/^7[0-9]{9}$/.test(phoneLocal)) return jsonResponse({ error: "invalid_iraqi_mobile_number" }, 400);

  if (!(await checkStartRate(phoneLocal, req))) {
    return jsonResponse({ error: "rate_limited", retry_after_minutes: 10 }, 429);
  }

  const sessionToken = newToken();
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const result = await rpc("aur_technician_onboarding_begin", {
    p_phone_local: phoneLocal,
    p_session_token_hash: pgBytea(await sha256Hex(sessionToken)),
    p_session_expires_at: expiresAt,
  }) as Record<string, unknown>;

  const state = result?.state;
  if (state === "new_application") {
    return jsonResponse({
      ok: true,
      state,
      application_id: result.application_id,
      onboarding_token: sessionToken,
      expires_at: result.expires_at,
    });
  }
  return jsonResponse({ ok: true, ...result });
}

async function withOnboardingSession(body: Record<string, unknown>, action: string) {
  const token = typeof body.onboarding_token === "string" ? body.onboarding_token : "";
  if (!/^[0-9a-f]{64}$/i.test(token)) return jsonResponse({ error: "invalid_onboarding_session" }, 401);
  const tokenHash = pgBytea(await sha256Hex(token));

  if (action === "get") {
    const data = await rpc("aur_technician_onboarding_get", { p_token_hash: tokenHash });
    return jsonResponse({ ok: true, application: data });
  }

  if (action === "save_personal") {
    const data = await rpc("aur_technician_onboarding_update_personal", {
      p_token_hash: tokenHash,
      p_first_name: body.first_name,
      p_father_name: body.father_name,
      p_grandfather_name: body.grandfather_name,
      p_governorate_id: body.governorate_id,
      p_experience_range: body.experience_range,
      p_latitude: body.latitude,
      p_longitude: body.longitude,
    });
    return jsonResponse({ ok: data === true });
  }

  if (action === "set_professions") {
    if (!Array.isArray(body.profession_ids) || body.profession_ids.length < 1 || body.profession_ids.length > 2 ||
        !body.profession_ids.every(isUuid)) {
      return jsonResponse({ error: "select_one_or_two_professions" }, 400);
    }
    const data = await rpc("aur_technician_onboarding_set_professions", {
      p_token_hash: tokenHash,
      p_profession_ids: body.profession_ids,
    });
    return jsonResponse({ ok: data === true });
  }

  if (action === "register_push_device") {
    const data = await rpc("aur_technician_onboarding_register_push_device", {
      p_token_hash: tokenHash,
      p_platform: body.platform,
      p_push_token: body.push_token,
    });
    return jsonResponse({ ok: true, device_id: data });
  }

  if (action === "submit") {
    const data = await rpc("aur_technician_onboarding_submit_with_privacy", {
      p_token_hash: tokenHash,
      p_terms_version: body.terms_version,
      p_warranty_version: body.warranty_version,
      p_privacy_version: body.privacy_version,
    });
    return jsonResponse({ ok: true, application_id: data, status: "submitted" });
  }

  return jsonResponse({ error: "unsupported_onboarding_action" }, 400);
}

function matchesImageSignature(bytes: Uint8Array, mime: string) {
  if (mime === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === "image/png") {
    const signature = [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a];
    return bytes.length >= signature.length && signature.every((value,index) => bytes[index] === value);
  }
  if (mime === "image/webp") {
    return bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0,4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8,12)) === "WEBP";
  }
  return false;
}

async function sha256HexBytes(bytes: Uint8Array) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

async function handleUpload(req: Request, form: FormData) {
  const token = String(form.get("onboarding_token") ?? "");
  if (!/^[0-9a-f]{64}$/i.test(token)) return jsonResponse({ error: "invalid_onboarding_session" }, 401);
  const assetType = String(form.get("asset_type") ?? "");
  const displayOrder = Number(form.get("display_order") ?? "0");
  const file = form.get("file");
  if (!(file instanceof File)) return jsonResponse({ error: "file_required" }, 400);
  if (file.size < 1 || file.size > 5 * 1024 * 1024) return jsonResponse({ error: "file_size_limit_5mb" }, 413);

  const extByMime: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  const extension = extByMime[file.type];
  if (!extension) return jsonResponse({ error: "unsupported_image_type" }, 415);

  const fileBytes = new Uint8Array(await file.arrayBuffer());
  if (!matchesImageSignature(fileBytes, file.type)) {
    return jsonResponse({ error: "image_content_signature_mismatch" }, 415);
  }
  const fileSha256 = await sha256HexBytes(fileBytes);

  const tokenHash = pgBytea(await sha256Hex(token));
  const reserved = await rpc("aur_technician_onboarding_reserve_asset", {
    p_token_hash: tokenHash,
    p_asset_type: assetType,
    p_file_extension: extension,
  }) as { bucket: string; object_path: string };

  if (!reserved?.bucket || !reserved?.object_path) throw new Error("Asset reservation failed");

  await storageObject(reserved.bucket, reserved.object_path, "POST", file);

  try {
    const assetId = await rpc("aur_technician_onboarding_register_asset", {
      p_token_hash: tokenHash,
      p_asset_type: assetType,
      p_object_path: reserved.object_path,
      p_sha256_hex: fileSha256,
      p_display_order: displayOrder,
    });
    return jsonResponse({
      ok: true,
      asset_id: assetId,
      bucket: reserved.bucket,
      object_path: reserved.object_path,
    });
  } catch (error) {
    try { await storageObject(reserved.bucket, reserved.object_path, "DELETE"); } catch { /* best-effort cleanup */ }
    throw error;
  }
}

async function handleRedeemActivation(body: Record<string, unknown>) {
  const applicationId = body.application_id;
  const token = typeof body.activation_token === "string" ? body.activation_token : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!isUuid(applicationId) || !/^[0-9a-f]{64}$/i.test(token)) {
    return jsonResponse({ error: "invalid_activation_link" }, 400);
  }
  if (password.length < 6 || password.length > 128) {
    return jsonResponse({ error: "password_must_be_6_to_128_characters" }, 400);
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
    const roles = await fetch(`${SUPABASE_URL}/rest/v1/aur_user_roles?select=role&user_id=eq.${encodeURIComponent(existingUserId)}`, {
      headers: { apikey: secretKey },
    }).then(readJson) as Array<{ role: string }> | null;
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

async function handleRedeemPasswordReset(body: Record<string, unknown>) {
  const applicationId = body.application_id;
  const token = typeof body.reset_token === "string" ? body.reset_token : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!isUuid(applicationId) || !/^[0-9a-f]{64}$/i.test(token)) {
    return jsonResponse({ error: "invalid_reset_link" }, 400);
  }
  if (password.length < 6 || password.length > 128) {
    return jsonResponse({ error: "password_must_be_6_to_128_characters" }, 400);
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
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      if (form.get("action") !== "upload_asset") return jsonResponse({ error: "Unsupported multipart action" }, 400);
      return await handleUpload(req, form);
    }

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.action !== "string") return jsonResponse({ error: "Invalid request" }, 400);

    if (body.action === "start") return await handleStart(body, req);
    if (body.action === "redeem_activation") return await handleRedeemActivation(body);
    if (body.action === "redeem_password_reset") return await handleRedeemPasswordReset(body);

    return await withOnboardingSession(body, body.action);
  } catch (error) {
    console.error("technician-onboarding failed:", error instanceof Error ? error.message : "unknown error");
    return jsonResponse({ error: "Request could not be completed" }, 500);
  }
});