import { Router } from "express";
import { prisma } from "../services/database.js";
import { requireAuth } from "../middleware/auth.js";
import { env } from "../utils/env.js";
import { googleRouter } from "./googleAuthRoutes.js";

export const authRouter = Router();
authRouter.use("/google", googleRouter);
authRouter.post(["/login", "/signup", "/signup/email/start", "/signup/phone/start"], (_request, response) => {
  response.status(410).json({ error: "Update Kirkit and continue with Google." });
});

authRouter.get("/me", requireAuth, (_request, response) => {
  response.json({ user: response.locals.user });
});
authRouter.post("/logout", requireAuth, async (_request, response) => {
  try {
    await prisma.session.deleteMany({
      where: { tokenHash: response.locals.tokenHash },
    });
    response.json({ status: "ok" });
  } catch {
    response
      .status(503)
      .json({ error: "Unable to sign out. Please try again." });
  }
});
// Temporary, owner-scoped read-only export for the offline-first app migration.
// Enable only while users copy their matches; no Neon records are modified.
authRouter.get("/migration/export", requireAuth, async (_request, response) => {
  if (!env.legacyExportEnabled) {
    response.status(404).json({ error: "Legacy match import is currently disabled." });
    return;
  }
  try {
    const ownerId = response.locals.user.id;
    const [teams, matches] = await Promise.all([
      prisma.team.findMany({ where: { ownerId }, orderBy: { id: "asc" }, include: { players: { orderBy: { id: "asc" } } } }),
      prisma.match.findMany({ where: { ownerId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: {
        innings: { orderBy: { inningsNumber: "asc" }, include: { players: { orderBy: { id: "asc" } }, ballEvents: { orderBy: { sequence: "asc" } } } },
        actions: { orderBy: { revision: "asc" } },
      } }),
    ]);
    response.json({ version: 1, teams, matches });
  } catch {
    response.status(503).json({ error: "Unable to export saved matches. Please try again." });
  }
});
