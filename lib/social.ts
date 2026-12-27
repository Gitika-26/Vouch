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

  const [vouches, activeDare] = await Promise.all([
    redis.hgetall<Record<string, string>>(`vouch:vouches:${handle}`),
    redis.get(`vouch:dare:${handle}`),
  ]);

  const logs = (data?.logs || []).map((log: any) => ({
    ...log,
    vouched: Boolean(vouches?.[log.id]),
    vouchedBy: vouches?.[log.id],
  }));
  return { logs, activeDare: activeDare || null };
}
