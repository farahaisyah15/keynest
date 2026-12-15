// KeyNest: changes the password of ONE allowed account.
// Order of checks: origin -> signed-in user -> admin ID -> password rules -> update.
// Never log the request body, the password or any token.
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const env = (name: string) => Deno.env.get(name)?.trim() ?? "";

const ADMIN_USER_ID = env("KEYNEST_ADMIN_USER_ID").toLowerCase();
const ALLOWED_ORIGINS = env("KEYNEST_ALLOWED_ORIGINS")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, "").toLowerCase())
  .filter(Boolean);
const MIN_LENGTH = Number(env("KEYNEST_MIN_PASSWORD_LENGTH")) || 10;
const MAX_BYTES = 72; // Supabase Auth (bcrypt) limit

// SUPABASE_URL and SUPABASE_SECRET_KEYS are provided by Supabase automatically.
function createAdminClient() {
  const secretKey = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default;
  if (!secretKey) return null;
  return createClient(env("SUPABASE_URL"), secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin") ?? "";
  const originAllowed = ALLOWED_ORIGINS.includes(origin);
  const headers: Record<string, string> = {
    "Vary": "Origin",
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
  };
  if (originAllowed) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] =
      "authorization, apikey, content-type, x-client-info, x-supabase-api-version";
  }
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers });

  if (req.method === "OPTIONS") {
    return new Response(null, { status: originAllowed ? 204 : 403, headers });
  }
  // CORS only restrains browsers. The token and admin checks below are the real protection.
  if (origin && !originAllowed) return reply(403, { error: "This website is not allowed to call KeyNest." });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed." });

  const admin = createAdminClient();
  if (!admin || !ADMIN_USER_ID) {
    console.error("Missing KEYNEST_ADMIN_USER_ID secret or the 'default' secret API key.");
    return reply(500, { error: "KeyNest is not configured on the server. Check the function secrets." });
  }

  // 1. Who is calling? getUser asks the Auth server, so expired or signed-out sessions fail.
  const token = req.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "Please sign in first." });
  const { data, error: userError } = await admin.auth.getUser(token);
  if (userError || !data.user) {
    return reply(401, { error: "Your session is no longer valid. Please sign in again." });
  }

  // 2. Is it the one allowed account?
  if (data.user.id.toLowerCase() !== ADMIN_USER_ID) {
    return reply(403, { error: "This account is not allowed to change passwords in KeyNest." });
  }

  // 3. Validate again on the server. The browser's checks can be bypassed.
  let password: unknown;
  try {
    password = (await req.json())?.password;
  } catch {
    return reply(400, { error: "Invalid request." });
  }
  if (typeof password !== "string" || [...password].length < MIN_LENGTH) {
    return reply(400, { error: `Password must be at least ${MIN_LENGTH} characters.` });
  }
  if (new TextEncoder().encode(password).length > MAX_BYTES) {
    return reply(400, { error: `Password is too long (maximum ${MAX_BYTES} bytes).` });
  }

  // 4. Update. The ID comes from the verified token, never from the request body.
  const { error } = await admin.auth.admin.updateUserById(data.user.id, { password });
  if (error) {
    console.error("Password update failed:", error.status, error.code);
    if (error.code === "weak_password") return reply(400, { error: error.message });
    return reply(502, { error: "Supabase could not update the password. Please try again." });
  }
  return reply(200, { ok: true });
});
