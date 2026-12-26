import { Redis, RedisOptions } from "ioredis";
import { env } from "./env.js";

export const createRedisConnection = (options?: {
  lazyConnect?: boolean;
}): Redis => {
  if (!env.redisUrl) {
    throw new Error("REDIS_URL environment variable is required");
  }

  const useTls = env.redisUrl.startsWith("rediss://");

  const redisOptions: RedisOptions = {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: options?.lazyConnect ?? false,
  };

  if (useTls) {
    redisOptions.tls = {};
  }

  return new Redis(env.redisUrl, redisOptions);
};
