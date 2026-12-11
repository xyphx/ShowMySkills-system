import mongoose from 'mongoose';
import Internship from '../models/Internship.js';
import InternshipAction from '../models/InternshipAction.js';
import User from '../models/User.js';
import {
  PENDING_DISCOVERY_ACTION_LIMIT,
  buildVerificationReminderMessage,
  evaluateStudentEligibility,
} from '../utils/studentVerificationPolicy.js';

const STUDENT_ELIGIBILITY_SELECT =
  'role graduationYear graduationYearVerified collegeIdVerified studentVerificationStatus pendingVerificationActionCount collegeIdDocument collegeIdDocumentFileId';

export const updateInternshipAction = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { action } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid internship ID',
      });
    }

    const normalizedAction = action === 'skipped' ? 'rejected' : action;

    if (!['accepted', 'rejected', 'saved', 'unsaved'].includes(normalizedAction)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid action',
      });
    }

    const [internship, student, decisionCount] = await Promise.all([
      Internship.findOne({
        _id: id,
        status: 'active',
      }),
      User.findById(req.user.id).select(STUDENT_ELIGIBILITY_SELECT),
      InternshipAction.countDocuments({
        user: req.user.id,
        decision: { $in: ['accepted', 'rejected'] },
      }),
    ]);

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student account not found',
      });
    }

    if (!internship) {
      return res.status(404).json({
        success: false,
        message: 'Active internship not found',
      });
    }

    const eligibility = evaluateStudentEligibility(student, {
      pendingActionCount: decisionCount,
    });

    if (eligibility.graduationExpired) {
      return res.status(403).json({
        success: false,
        code: 'GRADUATION_EXPIRED',
        message: eligibility.blockMessage,
        data: { eligibility },
      });
    }

    const isDecisionAction = normalizedAction === 'accepted' || normalizedAction === 'rejected';
    const isSaveAction = normalizedAction === 'saved';

    if (isSaveAction && !eligibility.canSaveInternships) {
      return res.status(403).json({
        success: false,
        code: 'VERIFICATION_REQUIRED',
        message: eligibility.blockMessage,
        data: { eligibility },
      });
    }

    let nextEligibility = eligibility;

    if (isDecisionAction && !eligibility.isVerified) {
      if (eligibility.verificationStatus !== 'pending') {
        return res.status(403).json({
          success: false,
          code: 'VERIFICATION_REQUIRED',
          message: eligibility.blockMessage,
          data: { eligibility },
        });
      }

      if (decisionCount >= PENDING_DISCOVERY_ACTION_LIMIT || !eligibility.canSwipeDiscover) {
        const maxedEligibility = evaluateStudentEligibility(student, {
          pendingActionCount: Math.max(decisionCount, PENDING_DISCOVERY_ACTION_LIMIT),
        });
        return res.status(403).json({
          success: false,
          code: 'PENDING_ACTION_LIMIT_REACHED',
          message: buildVerificationReminderMessage('PENDING_ACTION_LIMIT_REACHED', 'pending'),
          data: { eligibility: maxedEligibility },
        });
      }

      // Sync historical decision floor if needed, then claim 1 action slot atomically
      if (decisionCount > Number(student.pendingVerificationActionCount || 0)) {
        await User.findByIdAndUpdate(req.user.id, {
          $max: { pendingVerificationActionCount: decisionCount },
        });
      }

      const claimedUser = await User.findOneAndUpdate(
        {
          _id: req.user.id,
          pendingVerificationActionCount: { $lt: PENDING_DISCOVERY_ACTION_LIMIT },
        },
        { $inc: { pendingVerificationActionCount: 1 } },
        { new: true }
      ).select(STUDENT_ELIGIBILITY_SELECT);

      if (!claimedUser) {
        const maxedEligibility = evaluateStudentEligibility(student, {
          pendingActionCount: PENDING_DISCOVERY_ACTION_LIMIT,
        });
        return res.status(403).json({
          success: false,
          code: 'PENDING_ACTION_LIMIT_REACHED',
          message: buildVerificationReminderMessage('PENDING_ACTION_LIMIT_REACHED', 'pending'),
          data: { eligibility: maxedEligibility },
        });
      }

      nextEligibility = evaluateStudentEligibility(claimedUser, {
        pendingActionCount: Math.max(
          decisionCount + 1,
          Number(claimedUser.pendingVerificationActionCount || 0)
        ),
      });
    }

    const update = isDecisionAction
      ? { decision: normalizedAction }
      : { saved: normalizedAction === 'saved' };

    const result = await InternshipAction.findOneAndUpdate(
      { user: req.user.id, internship: id },
      {
        $set: update,
        $setOnInsert: { user: req.user.id, internship: id },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.json({
      success: true,
      message: 'Internship action updated',
      data: result,
      eligibility: nextEligibility,
    });
  } catch (error) {
    return next(error);
  }
};

export const getMyInternshipActions = async (req, res, next) => {
  try {
    const [actions, student] = await Promise.all([
      InternshipAction.find({
        user: req.user.id,
      })
        .populate('internship')
        .sort({ updatedAt: -1 }),
      User.findById(req.user.id).select(STUDENT_ELIGIBILITY_SELECT),
    ]);

    const decisionCount = actions.filter(
      (entry) => entry?.decision === 'accepted' || entry?.decision === 'rejected'
    ).length;

    const eligibility = student
      ? evaluateStudentEligibility(student, { pendingActionCount: decisionCount })
      : null;

    return res.json({
      success: true,
      data: actions,
      eligibility,
    });
  } catch (error) {
    return next(error);
  }
};
