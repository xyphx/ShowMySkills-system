import { bookmarkService } from '../services/bookmarkService.js';
import User from '../models/User.js';
import { evaluateStudentEligibility } from '../utils/studentVerificationPolicy.js';

export const bookmarkController = {
  toggleInternship: async (req, res, next) => {
    try {
      if (req.user?.role === 'student') {
        const student = await User.findById(req.user.id).select(
          'role graduationYear graduationYearVerified collegeIdVerified studentVerificationStatus pendingVerificationActionCount collegeIdDocument collegeIdDocumentFileId'
        );
        const eligibility = evaluateStudentEligibility(student);
        if (!eligibility.canSaveInternships) {
          return res.status(403).json({
            success: false,
            code: eligibility.blockCode || 'VERIFICATION_REQUIRED',
            message: eligibility.blockMessage,
            data: { eligibility },
          });
        }
      }
      const result = await bookmarkService.toggleInternship(req.user.id, req.params.id);
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  toggleCandidate: async (req, res, next) => {
    try {
      const result = await bookmarkService.toggleCandidate(req.user.id, req.params.id);
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getMyBookmarks: async (req, res, next) => {
    try {
      const { type } = req.query;
      const bookmarks = await bookmarkService.getMyBookmarks(req.user.id, type);
      res.json({ success: true, data: bookmarks });
    } catch (error) {
      next(error);
    }
  },
};
