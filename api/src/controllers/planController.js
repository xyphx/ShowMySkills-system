import mongoose from 'mongoose';
import { Plan, DEFAULT_PLANS } from '../models/Plan.js';

/**
 * Helper to ensure default plans exist in the database.
 */
async function ensureDefaultPlans() {
  if (mongoose.connection.readyState !== 1) return;
  try {
    const count = await Plan.countDocuments();
    if (count === 0) {
      const allDefaults = [
        ...DEFAULT_PLANS.student,
        ...DEFAULT_PLANS.company,
      ];
      await Plan.insertMany(allDefaults);
    }
  } catch (error) {
    // If DB is offline or mock mode, continue gracefully
  }
}

export const planController = {
  /**
   * Public / Authenticated read endpoint
   * GET /api/plans?role=student|company
   */
  getPlans: async (req, res) => {
    try {
      const { role } = req.query;
      const validRoles = ['student', 'company'];

      if (mongoose.connection.readyState !== 1) {
        return res.status(200).json({
          success: true,
          data: Plan.getDefaultPlans(role),
        });
      }

      await ensureDefaultPlans();

      const query = {};
      if (role && validRoles.includes(role.toLowerCase())) {
        query.role = role.toLowerCase();
      }

      let plans = await Plan.find(query).sort({ sortOrder: 1, createdAt: 1 }).lean();

      // If DB returned no plans (e.g. disconnected), fallback to static defaults
      if (!plans || plans.length === 0) {
        plans = Plan.getDefaultPlans(role);
      }

      return res.status(200).json({
        success: true,
        data: plans,
      });
    } catch (error) {
      // Safe fallback on database error
      const fallback = Plan.getDefaultPlans(req.query?.role);
      return res.status(200).json({
        success: true,
        data: fallback,
      });
    }
  },

  /**
   * Admin-only fetch all plans
   * GET /api/admin/plans
   */
  getAllAdminPlans: async (req, res) => {
    try {
      if (mongoose.connection.readyState !== 1) {
        return res.status(200).json({
          success: true,
          data: Plan.getDefaultPlans(),
        });
      }

      await ensureDefaultPlans();
      let plans = await Plan.find().sort({ role: 1, sortOrder: 1 }).lean();

      if (!plans || plans.length === 0) {
        plans = Plan.getDefaultPlans();
      }

      return res.status(200).json({
        success: true,
        data: plans,
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Failed to retrieve plans',
        error: error.message,
      });
    }
  },

  /**
   * Admin-only update endpoint
   * PUT /api/admin/plans/:id
   */
  updatePlan: async (req, res) => {
    try {
      const { id } = req.params;
      const {
        role,
        name,
        badge,
        price,
        billingPeriod,
        description,
        features,
        isPopular,
        buttonText,
        sortOrder,
      } = req.body;

      // Validation
      const updates = {};

      if (name !== undefined) {
        if (typeof name !== 'string' || !name.trim()) {
          return res.status(400).json({
            success: false,
            message: 'Plan name is required and cannot be empty.',
          });
        }
        updates.name = name.trim();
      }

      if (badge !== undefined && typeof badge === 'string') {
        updates.badge = badge.trim();
      }

      if (price !== undefined) {
        const cleanPrice = String(price).replace(/^[₹$\s]+/, '').trim();
        if (cleanPrice !== '___' && cleanPrice !== '' && cleanPrice.toLowerCase() !== 'free') {
          const num = Number(cleanPrice);
          if (isNaN(num)) {
            return res.status(400).json({
              success: false,
              message: 'Invalid price: price must be a valid non-negative number or placeholder (___).',
            });
          }
          if (num < 0) {
            return res.status(400).json({
              success: false,
              message: 'Invalid price: price cannot be negative.',
            });
          }
          updates.price = String(num);
        } else if (cleanPrice === '___') {
          updates.price = '___';
        } else {
          updates.price = '0';
        }
      }

      if (billingPeriod !== undefined && typeof billingPeriod === 'string') {
        updates.billingPeriod = billingPeriod.trim();
      }

      if (description !== undefined && typeof description === 'string') {
        updates.description = description.trim();
      }

      if (buttonText !== undefined && typeof buttonText === 'string') {
        updates.buttonText = buttonText.trim();
      }

      if (typeof isPopular === 'boolean') {
        updates.isPopular = isPopular;
      }

      if (typeof sortOrder === 'number') {
        updates.sortOrder = sortOrder;
      }

      if (features !== undefined) {
        if (!Array.isArray(features)) {
          return res.status(400).json({
            success: false,
            message: 'Features must be an array of feature objects.',
          });
        }
        for (let i = 0; i < features.length; i++) {
          const f = features[i];
          if (!f || typeof f.text !== 'string' || !f.text.trim()) {
            return res.status(400).json({
              success: false,
              message: `Feature row ${i + 1} must have non-empty text.`,
            });
          }
        }
        updates.features = features.map((f) => ({
          text: f.text.trim(),
          included: Boolean(f.included),
          placeholder: Boolean(f.placeholder),
        }));
      }

      const targetRole = role || req.query?.role;

      if (mongoose.connection.readyState !== 1) {
        return res.status(200).json({
          success: true,
          message: 'Plan successfully updated (offline/mock mode)',
          data: { _id: id, role: targetRole || 'student', ...updates, updatedAt: new Date().toISOString() },
        });
      }

      let plan = null;
      // 1. If id is 24-character ObjectId
      if (id.match(/^[0-9a-fA-F]{24}$/)) {
        plan = await Plan.findByIdAndUpdate(id, updates, { new: true, runValidators: true });
      }

      // 2. If id is formatted as role-planKey (e.g. student-free or company-plus)
      if (!plan && id.includes('-')) {
        const [r, k] = id.split('-');
        if (['student', 'company'].includes(r) && ['free', 'plus', 'pro'].includes(k)) {
          plan = await Plan.findOneAndUpdate(
            { role: r, planKey: k },
            updates,
            { new: true, runValidators: true }
          );
        }
      }

      // 3. Match by id or targetRole + planKey
      if (!plan && targetRole) {
        plan = await Plan.findOneAndUpdate(
          { $or: [{ _id: id }, { role: targetRole, planKey: id }] },
          updates,
          { new: true, runValidators: true }
        );
      }

      // 4. Fallback match
      if (!plan) {
        plan = await Plan.findOneAndUpdate(
          { $or: [{ _id: id }, { planKey: id }] },
          updates,
          { new: true, runValidators: true }
        );
      }

      if (!plan) {
        return res.status(404).json({
          success: false,
          message: `Plan with identifier '${id}' not found.`,
        });
      }

      // Enforce at most one popular plan per audience:
      // When a plan is marked isPopular: true, clear isPopular on all other plans with the same role.
      if (updates.isPopular === true && plan.role) {
        await Plan.updateMany(
          { role: plan.role, _id: { $ne: plan._id } },
          { $set: { isPopular: false } }
        );
      }

      return res.status(200).json({
        success: true,
        message: 'Plan successfully updated',
        data: plan,
      });
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: 'Failed to update plan',
        error: error.message,
      });
    }
  },

  /**
   * Admin-only reset endpoint
   * POST /api/admin/plans/reset
   */
  resetPlans: async (req, res) => {
    try {
      if (mongoose.connection.readyState !== 1) {
        return res.status(200).json({
          success: true,
          message: 'Plans successfully reset to default configuration (offline/mock mode)',
          data: Plan.getDefaultPlans(),
        });
      }

      await Plan.deleteMany({});
      const allDefaults = [
        ...DEFAULT_PLANS.student,
        ...DEFAULT_PLANS.company,
      ];
      const inserted = await Plan.insertMany(allDefaults);

      return res.status(200).json({
        success: true,
        message: 'Plans successfully reset to default configuration',
        data: inserted,
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Failed to reset plans',
        error: error.message,
      });
    }
  },
};
