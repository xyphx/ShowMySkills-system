import { Router } from 'express';
import { planController } from '../controllers/planController.js';

const router = Router();

/**
 * @openapi
 * /api/plans:
 *   get:
 *     summary: Retrieve subscription plans
 *     description: Retrieve all active comparison plans filtered by account role (student or company).
 *     tags:
 *       - Plans
 *     parameters:
 *       - in: query
 *         name: role
 *         schema:
 *           type: string
 *           enum: [student, company]
 *         description: Role to filter plans by
 *     responses:
 *       200:
 *         description: List of subscription plans
 */
router.get('/', planController.getPlans);

export default router;
