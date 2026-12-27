import { redis } from "@/lib/redis";

/*
 * What buddies write (vouches, dares) lives in its own keys, so the owner's
 * autosave of `vouch:data:*` can never overwrite it.
 */
export async function readSocial(handle: string, data: any) {
  // One-time migration of vouches and dares saved inside the old data blob.
  for (const log of data?.logs || []) {
    if (log.vouched && log.vouchedBy) {
      await redis.hsetnx(`vouch:vouches:${handle}`, log.id, log.vouchedBy);
    }
  }
  if (data?.activeDare) {
    await redis.set(`vouch:dare:${handle}`, data.activeDare, { nx: true });
  }

  const [vouches, activeDare, proofs] = await Promise.all([
    redis.hgetall<Record<string, string>>(`vouch:vouches:${handle}`),
    redis.get(`vouch:dare:${handle}`),
    redis.hgetall<Record<string, { status: string; reason: string }>>(`vouch:proofs:${handle}`),
  ]);

  const logs = (data?.logs || []).map((log: any) => ({
    ...log,
    vouched: Boolean(vouches?.[log.id]),
    vouchedBy: vouches?.[log.id],
  }));
  return { logs, activeDare: activeDare || null, proofs: proofs || {} };
}

/* Buddies: a two-way connection that exists only after a request is accepted. */
export const areBuddies = async (a: string, b: string) =>
  Boolean(await redis.hget(`vouch:buddies:${a}`, b));

export async function listConnections(handle: string) {
  const [buddies, requests] = await Promise.all([
    redis.hgetall<Record<string, string>>(`vouch:buddies:${handle}`),
    redis.hgetall<Record<string, string>>(`vouch:requests:${handle}`),
  ]);
  const list = (h: Record<string, string> | null) =>
    Object.entries(h || {}).map(([handle, name]) => ({ handle, name: String(name) }));
  return { buddies: list(buddies), requests: list(requests) };
}

export async function connect(a: string, aName: string, b: string, bName: string) {
  await Promise.all([
    redis.hset(`vouch:buddies:${a}`, { [b]: bName }),
    redis.hset(`vouch:buddies:${b}`, { [a]: aName }),
    redis.hdel(`vouch:requests:${a}`, b),
    redis.hdel(`vouch:requests:${b}`, a),
  ]);
}
