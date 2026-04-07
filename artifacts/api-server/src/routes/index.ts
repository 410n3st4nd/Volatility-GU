import { Router, type IRouter } from "express";
import healthRouter from "./health";
import sessionsRouter from "./sessions";
import pluginsRouter from "./plugins";

const router: IRouter = Router();

router.use(healthRouter);
router.use(sessionsRouter);
router.use(pluginsRouter);

export default router;
