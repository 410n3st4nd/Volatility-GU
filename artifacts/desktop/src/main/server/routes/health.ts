import { Router } from "express";
import { checkVolatilityStatus } from "../volatility";

const router = Router();

router.get("/health", async (_req, res) => {
  const status = await checkVolatilityStatus();
  res.json({
    status: "ok",
    mode: "desktop",
    volatility: {
      vol2: status.vol2,
      vol3: status.vol3,
      vol2Cmd: status.vol2Cmd,
      vol3Cmd: status.vol3Cmd,
    },
  });
});

export default router;
