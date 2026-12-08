import { Router } from "express";
import { getAuth } from "@clerk/express";
import { isAdministrator, requireAdministrator, requireUser } from "../middlewares/auth";

const router = Router();

router.get("/admin/access", requireUser, async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Autenticação necessária" });
    return;
  }

  res.json({ isAdministrator: await isAdministrator(userId) });
});

router.get("/admin/maintenance", requireAdministrator, (_req, res) => {
  res.json({
    service: "Sr.Marechal",
    status: "online",
    uptimeSeconds: Math.floor(process.uptime()),
    checkedAt: new Date().toISOString(),
  });
});

export default router;
