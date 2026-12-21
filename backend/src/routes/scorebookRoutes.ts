import { Router } from "express";
import { publicationSchema } from "../utils/publicationSchema.js";
import { publishScorebook, PublicationConflict, readMyProfile } from "../services/publicationService.js";
import { PublicationError } from "../services/publishedStats.js";

import { approvalRouter } from "./profileApprovalRoutes.js";
export const scorebookRouter = Router();
scorebookRouter.use("/profile/approvals",approvalRouter);
scorebookRouter.put("/matches", async (request, response) => {
  const parsed = publicationSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "The scorebook has an invalid format." });
    return;
  }
  try { response.json(await publishScorebook(response.locals.user.id, parsed.data)); }
  catch (error) {
    if (error instanceof PublicationError) response.status(400).json({ error: error.message });
    else if (error instanceof PublicationConflict) response.status(409).json({ error: error.message });
    else response.status(503).json({ error: "Unable to publish the scorebook. Check configuration and try again." });
  }
});
scorebookRouter.get("/profile", async (_request, response) => {
  try { response.json(await readMyProfile(response.locals.user.id)); }
  catch { response.status(503).json({ error: "Unable to load your player profile." }); }
});
scorebookRouter.use("/profile/phone", (_request, response) => {
  response.status(410).json({ error: "Update Kirkit to request profile approval with your verified account." });
});
