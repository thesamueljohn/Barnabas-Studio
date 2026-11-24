/** Team passcode → signed, expiring, httpOnly cookie. Web Crypto only, so it runs on any host. */
export const SESSION_COOKIE = "tbc_publish";
export const SESSION_SECONDS = 8 * 60 * 60;

const enc = new TextEncoder();

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** The signing secret is derived from the passcode and API key, so changing either signs everyone out. */
const secretOf = (passcode: string, apiKey: string) => `${passcode}|${apiKey}`;

export async function signSession(passcode: string, apiKey: string, now = Date.now()): Promise<string> {
  const exp = String(Math.floor(now / 1000) + SESSION_SECONDS);
  return `${exp}.${await hmac(secretOf(passcode, apiKey), exp)}`;
}

export async function verifySession(token: string | undefined, passcode: string, apiKey: string, now = Date.now()): Promise<boolean> {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) * 1000 < now) return false;
  return safeEqual(sig, await hmac(secretOf(passcode, apiKey), exp));
}

/** Best-effort throttle for passcode guesses (per server instance). */
const attempts = new Map<string, { count: number; resetAt: number }>();
export function allowAttempt(key: string, now = Date.now(), limit = 8, windowMs = 10 * 60_000): boolean {
  const cur = attempts.get(key);
  if (!cur || cur.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  cur.count += 1;
  return cur.count <= limit;
}
export function resetAttempts() {
  attempts.clear();
}
