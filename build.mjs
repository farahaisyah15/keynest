// Copies web/ to dist/ and writes dist/config.js from environment variables.
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
const key = (process.env.SUPABASE_PUBLISHABLE_KEY ?? "").trim();
const min = Number(process.env.KEYNEST_MIN_PASSWORD_LENGTH || 10);

function fail(message) {
  console.error(`Build stopped: ${message}`);
  process.exit(1);
}
if (!/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(url)) fail("SUPABASE_URL must look like https://abcd1234.supabase.co");
// Only a publishable key may reach the browser. This rejects secret and service_role keys.
if (!key.startsWith("sb_publishable_")) fail("SUPABASE_PUBLISHABLE_KEY must start with sb_publishable_");
if (!Number.isInteger(min) || min < 6 || min > 72) fail("KEYNEST_MIN_PASSWORD_LENGTH must be a number from 6 to 72");

rmSync("dist", { recursive: true, force: true });
cpSync("web", "dist", { recursive: true });
writeFileSync("dist/index.html", readFileSync("dist/index.html", "utf8").replace("__SUPABASE_URL__", url));
writeFileSync(
  "dist/config.js",
  `window.KEYNEST_CONFIG = ${JSON.stringify({ supabaseUrl: url, publishableKey: key, minPasswordLength: min })};\n`,
);
console.log("Built dist/");
