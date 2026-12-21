import { prisma } from "./database.js";
import { digest } from "../middleware/auth.js";

export async function allowAttempt(key: string, limit: number) {
  const rows = await prisma.$queryRaw<{ hits: number }[]>`
    INSERT INTO "AuthThrottle" ("key", "hits", "expiresAt") VALUES (${digest(key)}, 1, NOW() + INTERVAL '15 minutes')
    ON CONFLICT ("key") DO UPDATE SET
      "hits" = CASE WHEN "AuthThrottle"."expiresAt" <= NOW() THEN 1 ELSE "AuthThrottle"."hits" + 1 END,
      "expiresAt" = CASE WHEN "AuthThrottle"."expiresAt" <= NOW() THEN NOW() + INTERVAL '15 minutes' ELSE "AuthThrottle"."expiresAt" END
    RETURNING "hits"`;
  return rows[0].hits <= limit;
}
