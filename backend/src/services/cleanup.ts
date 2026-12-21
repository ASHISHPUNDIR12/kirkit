import { prisma } from "./database.js";
import { logger } from "../utils/logger.js";

const DEFAULT_INTERVAL_MS = 15 * 60_000;
const APPROVAL_RETENTION_MS = 30 * 24 * 60 * 60_000;

export async function runExpiredRowCleanup(now = new Date()) {
  const retentionCutoff = new Date(now.getTime() - APPROVAL_RETENTION_MS);
  const [sessions, throttles, googleLogins, expiredApprovals, deletedApprovals] =
    await Promise.all([
      prisma.session.deleteMany({ where: { expiresAt: { lte: now } } }),
      prisma.authThrottle.deleteMany({ where: { expiresAt: { lte: now } } }),
      prisma.googleLogin.deleteMany({ where: { expiresAt: { lte: now } } }),
      prisma.profileApproval.updateMany({
        where: { status: "PENDING", expiresAt: { lte: now } },
        data: { status: "EXPIRED" },
      }),
      prisma.profileApproval.deleteMany({
        where: {
          status: { in: ["EXPIRED", "CANCELLED", "REJECTED"] },
          expiresAt: { lte: retentionCutoff },
        },
      }),
    ]);

  const counts = {
    sessions: sessions.count,
    throttles: throttles.count,
    googleLogins: googleLogins.count,
    expiredApprovals: expiredApprovals.count,
    deletedApprovals: deletedApprovals.count,
  };
  if (Object.values(counts).some((count) => count > 0)) {
    logger.info("cleanup.completed", counts);
  }
  return counts;
}

export function startPeriodicCleanup(intervalMs = DEFAULT_INTERVAL_MS) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await runExpiredRowCleanup();
    } catch (error) {
      logger.warn("cleanup.failed", {
        error: error instanceof Error ? error.message : "unknown",
      });
    } finally {
      running = false;
    }
  };
  const initial = setTimeout(() => void run(), 30_000);
  initial.unref();
  const timer = setInterval(() => void run(), intervalMs);
  timer.unref();
  return () => {
    clearTimeout(initial);
    clearInterval(timer);
  };
}
