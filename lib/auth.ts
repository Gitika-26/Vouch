import crypto from "crypto";

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function secret(): string {
  const s =
    process.env.SESSION_SECRET ||
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}

const sign = (payload: string) =>
  crypto.createHmac("sha256", secret()).update(payload).digest("base64url");

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function createToken(handle: string): string {
  const payload = `${handle}.${Date.now() + MAX_AGE_MS}`;
  return `${payload}.${sign(payload)}`;
}

/** Handle of the signed-in user, or null if the request has no valid token. */
export function sessionHandle(req: Request): string | null {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "") || "";
  const [handle, expires, signature] = token.split(".");
  if (!handle || !expires || !signature) return null;
  if (!safeEqual(signature, sign(`${handle}.${expires}`))) return null;
  return Number(expires) > Date.now() ? handle : null;
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  return `scrypt$${salt}$${crypto.scryptSync(pin, salt, 32).toString("hex")}`;
}

/** Accepts both new salted hashes and the old unsalted SHA-256 ones. */
export function verifyPin(pin: string, stored: string): boolean {
  if (stored.startsWith("scrypt$")) {
    const [, salt, hash] = stored.split("$");
    return safeEqual(crypto.scryptSync(pin, salt, 32).toString("hex"), hash);
  }
  return safeEqual(crypto.createHash("sha256").update(pin).digest("hex"), stored);
}
