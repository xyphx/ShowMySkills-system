import mongoose from 'mongoose';
import User from '../models/User.js';
import Internship from '../models/Internship.js';
import Application from '../models/Application.js';
import VerificationRequest from '../models/VerificationRequest.js';
import { AdminApplication } from '../models/AdminApplication.js';
import SupportTicket from '../models/SupportTicket.js';
import Notification from '../models/Notification.js';
import { storageService } from '../services/storageService.js';
import { emailService } from '../services/emailService.js';
import { classifyRoleChange } from '../emails/roleNormalization.js';

export const adminController = {
  // Platform overview summary statistics
  getOverview: async (req, res, next) => {
    try {
      const currentYear = new Date().getFullYear();

      const [
        totalStudents,
        activeStudents,
        totalCompanies,
        totalColleges,
        totalInternships,
        activeInternships,
        totalApplications,
        pendingVerifications,
        pendingAdminApplications,
        openTickets,
        recentUsers,
      ] = await Promise.all([
        User.countDocuments({ role: 'student' }),
        // Active students: students whose recorded graduationYear indicates they are still studying (>= currentYear).
        // If graduationYear is missing (null, undefined, 0), do not infer.
        User.countDocuments({
          role: 'student',
          graduationYear: { $gte: currentYear },
        }),
        User.countDocuments({ role: 'company' }),
        User.countDocuments({ role: 'college' }),
        Internship.countDocuments(),
        // Open internships: listings currently active and accepting applications
        Internship.countDocuments({ status: 'active' }),
        Application.countDocuments(),
        VerificationRequest.countDocuments({ status: 'pending' }),
        AdminApplication.countDocuments({ status: 'pending' }),
        SupportTicket.countDocuments({
          status: { $in: ['new', 'viewed', 'in_progress', 'waiting_user', 'reopened', 'open'] },
        }),
        User.find({ role: 'student' })
          .select('name email college branch roleTag graduationYear reputationScore profileIcon createdAt')
          .sort({ createdAt: -1 })
          .limit(6),
      ]);

      const metrics = {
        totalStudents,
        activeStudents,
        totalCompanies,
        companies: totalCompanies,
        totalColleges,
        totalInternships,
        activeInternships,
        openInternships: activeInternships,
        totalApplications,
        applications: totalApplications,
        pendingVerifications,
        pendingAdminApplications,
        openTickets,
      };

      res.json({
        success: true,
        data: {
          metrics,
          ...metrics,
          recentUsers,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // List users with search, role filter (all, student, company, admin), roleTag filter, pass-out year filter, status filter, and pagination
  getUsers: async (req, res, next) => {
    try {
      const {
        search,
        roleTag,
        role,
        graduationYear,
        status,
        page = 1,
        limit = 20,
      } = req.query;

      const filter = {};

      // 1. Role filter: when 'all', empty, or omitted, do not restrict role.
      // Colleges are not a selectable directory category; college accounts remain visible in All Users.
      if (role && role.toLowerCase() !== 'all') {
        const normalizedRole = role.toLowerCase().trim();
        const validRoles = ['student', 'company', 'admin'];
        if (validRoles.includes(normalizedRole)) {
          filter.role = normalizedRole;
        }
      }

      // 2. Student community tag filter
      if (roleTag && String(roleTag).toLowerCase() !== 'all') {
        const normalizedTag = String(roleTag).trim().toLowerCase();
        if (normalizedTag === 'student') {
          filter.roleTag = {
            $in: ['Student', null],
          };
        } else if (normalizedTag === 'contributor') {
          filter.roleTag = 'Contributor';
        } else if (normalizedTag === 'promoter') {
          filter.roleTag = 'Promoter';
        } else if (normalizedTag === 'ambassador') {
          filter.roleTag = 'Ambassador';
        } else if (normalizedTag === 'maintainer') {
          filter.roleTag = 'Maintainer';
        } else if (normalizedTag === 'admin') {
          filter.roleTag = 'Admin';
        }
      }

      // 3. Pass-out / graduation year filter. Uses the stored User.graduationYear
      // field, which is included in the safe admin-only directory projection below.
      if (graduationYear && String(graduationYear).toLowerCase() !== 'all') {
        if (
          graduationYear === 'missing' ||
          graduationYear === 'none' ||
          graduationYear === 'unspecified'
        ) {
          filter.graduationYear = { $in: [null, undefined, 0] };
        } else {
          const yearNum = parseInt(graduationYear, 10);
          if (!isNaN(yearNum)) {
            filter.graduationYear = yearNum;
          }
        }
      }

      // 4. Status filter (verified / unverified)
      let statusConditions = null;
      if (status && status !== 'All' && status !== 'all') {
        const normalizedStatus = status.toLowerCase().trim();
        if (normalizedStatus === 'verified') {
          statusConditions = [
            { emailVerified: true },
            { collegeIdVerified: true },
            { 'companyProfile.isVerified': true },
          ];
        } else if (normalizedStatus === 'unverified') {
          filter.emailVerified = false;
        }
      }

      // 5. Multi-field search
      let searchConditions = null;
      if (search && search.trim()) {
        const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escaped, 'i');
        searchConditions = [
          { name: regex },
          { email: regex },
          { phone: regex },
          { college: regex },
          { course: regex },
          { branch: regex },
          { 'companyProfile.companyName': regex },
          { 'companyProfile.industryType': regex },
          { 'collegeProfile.collegeName': regex },
          { headline: regex },
        ];
      }

      // Combine conditions cleanly
      if (statusConditions && searchConditions) {
        filter.$and = [
          { $or: statusConditions },
          { $or: searchConditions },
        ];
      } else if (statusConditions) {
        filter.$or = statusConditions;
      } else if (searchConditions) {
        filter.$or = searchConditions;
      }

      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
      const skip = (pageNum - 1) * limitNum;

      // Safe projection: strictly exclude passwords, tokens, reset OTPs, and refresh token secrets
      const [users, total] = await Promise.all([
        User.find(filter)
          .select('-password -refreshTokens -emailVerificationOtp -emailVerificationOtpExpires -passwordResetOtp -passwordResetOtpExpires')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limitNum),
        User.countDocuments(filter),
      ]);

      res.json({
        success: true,
        data: users,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum) || 1,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // Assign platform community tag to a student
  updateRoleTag: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { roleTag } = req.body;

      const canonicalTags = {
        student: 'Student',
        contributor: 'Contributor',
        promoter: 'Promoter',
        ambassador: 'Ambassador',
        maintainer: 'Maintainer',
        admin: 'Admin',
      };

      const normalizedTag = canonicalTags[String(roleTag || '').trim().toLowerCase()];
      const validTags = ['Student', 'Contributor', 'Promoter', 'Ambassador', 'Maintainer', 'Admin'];

      if (!normalizedTag || !validTags.includes(normalizedTag)) {
        return res.status(400).json({
          success: false,
          message: `Invalid student community tag. Valid tags are: ${validTags.join(', ')}`,
        });
      }

      let previousRoleTag = null;
      if (mongoose.connection.readyState === 1 || User.findById !== mongoose.Model.findById) {
        const existingStudent = await User.findById(id).select('role roleTag');
        if (existingStudent) {
          previousRoleTag = existingStudent.roleTag;
        }
      }

      const user = await User.findOneAndUpdate(
        { _id: id, role: 'student' },
        { $set: { roleTag: normalizedTag } },
        { new: true }
      ).select('-password -refreshTokens -emailVerificationOtp -emailVerificationOtpExpires -passwordResetOtp -passwordResetOtpExpires');

      if (!user) {
        const nonStudent = await User.findById(id).select('role');
        if (nonStudent && nonStudent.role !== 'student') {
          return res.status(400).json({
            success: false,
            message: `Cannot assign student community tag to account with role '${nonStudent.role}'. Community tags apply strictly to students.`,
          });
        }
        return res.status(404).json({ success: false, message: 'Student not found' });
      }

      const roleChange = classifyRoleChange(previousRoleTag, normalizedTag);
      if (roleChange.changed && user.email) {
        if (roleChange.eventType === 'assigned') {
          await emailService.sendRoleAssigned({
            to: user.email,
            name: user.name,
            assignedRole: roleChange.newRole,
          });
        } else {
          await emailService.sendRoleChanged({
            to: user.email,
            name: user.name,
            previousRole: roleChange.previousRole,
            newRole: roleChange.newRole,
          });
        }
      }

      res.json({
        success: true,
        message: `Student community tag updated to ${normalizedTag}`,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  },

  // Moderate internship listing (approve, suspend, feature)
  moderateInternship: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status, isVerified, isFeatured } = req.body;

      const updateData = {};
      if (status) updateData.status = status;
      if (isVerified !== undefined) updateData.isVerified = isVerified;
      if (isFeatured !== undefined) updateData.isFeatured = isFeatured;

      const internship = await Internship.findByIdAndUpdate(
        id,
        { $set: updateData },
        { new: true }
      );

      if (!internship) {
        return res.status(404).json({ success: false, message: 'Internship not found' });
      }

      res.json({
        success: true,
        message: 'Internship moderation settings updated',
        data: internship,
      });
    } catch (error) {
      next(error);
    }
  },

  deleteInternship: async (req, res, next) => {
    try {
      const { id } = req.params;
      const internship = await Internship.findByIdAndDelete(id);
      if (!internship) {
        return res.status(404).json({ success: false, message: 'Internship not found' });
      }
      if (internship.posterImageFileId && (internship.postedBy || req.user?.id)) {
        await storageService.deleteSupersededFile({
          fileId: internship.posterImageFileId,
          userId: internship.postedBy?.toString() || req.user.id,
          context: 'admin_internship_delete_poster_cleanup',
        });
      }
      res.json({
        success: true,
        message: 'Internship posting removed successfully',
      });
    } catch (error) {
      next(error);
    }
  },

  // List verification audit requests
  getVerifications: async (req, res, next) => {
    try {
      const { status, search, type } = req.query;
      const filter = {};

      if (status && status !== 'all') {
        filter.status = status;
      }

      if (type) {
        filter.type = type;
      }

      if (search) {
        const regex = new RegExp(search, 'i');
        filter.$or = [
          { institution: regex },
          { department: regex },
          { docName: regex },
        ];
      }

      const requests = await VerificationRequest.find(filter)
        .populate('user', 'name email role college profileIcon')
        .sort({ createdAt: -1 });

      res.json({
        success: true,
        data: requests,
      });
    } catch (error) {
      next(error);
    }
  },

  // Review & approve/reject verification request
  reviewVerification: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status, rejectionReason } = req.body;

      if (!['approved', 'rejected'].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Status must be either 'approved' or 'rejected'",
        });
      }

      let previousStatus = null;
      if (
        mongoose.connection.readyState === 1 ||
        VerificationRequest.findById !== mongoose.Model.findById
      ) {
        const existingReq = await VerificationRequest.findById(id).select('status');
        if (existingReq) {
          previousStatus = existingReq.status;
        }
      }

      const request = await VerificationRequest.findByIdAndUpdate(
        id,
        {
          $set: {
            status,
            rejectionReason: rejectionReason || '',
            reviewedBy: req.user.id,
            reviewedAt: new Date(),
          },
        },
        { new: true }
      );

      if (!request) {
        return res.status(404).json({ success: false, message: 'Verification request not found' });
      }

      // If approved, update user model verification flags
      if (status === 'approved' && request.user) {
        await User.findByIdAndUpdate(request.user, {
          $set: {
            collegeIdVerified: true,
            collegeIdVerifiedAt: new Date(),
          },
        });
      }

      if (status !== previousStatus && request.user) {
        let studentDoc = null;
        if (mongoose.connection.readyState === 1 || User.findById !== mongoose.Model.findById) {
          try {
            studentDoc = await User.findById(request.user).select('name email');
          } catch (lookupErr) {
            console.warn('Student lookup for verification email skipped:', lookupErr.message);
          }
        }

        if (studentDoc?.email) {
          const idempKey = `student-verification:${request._id || id}:${status}:${previousStatus || 'initial'}`;
          if (status === 'approved') {
            await emailService.sendStudentVerificationApproved({
              to: studentDoc.email,
              studentName: studentDoc.name,
              requestId: request._id || id,
              idempotencyKey: idempKey,
            });
          } else if (status === 'rejected') {
            await emailService.sendStudentVerificationRejected({
              to: studentDoc.email,
              studentName: studentDoc.name,
              rejectionReason: rejectionReason || '',
              requestId: request._id || id,
              idempotencyKey: idempKey,
            });
          }
        }
      }

      res.json({
        success: true,
        message: `Verification request ${status}`,
        data: request,
      });
    } catch (error) {
      next(error);
    }
  },

  // List support tickets with status filter, search, and pagination
  getTickets: async (req, res, next) => {
    try {
      const { status, search, page = 1, limit = 50 } = req.query;
      const filter = {};

      if (status && status !== 'all') {
        const norm = status.toLowerCase().trim();
        if (norm === 'open' || norm === 'pending') {
          // Open queue covers all un-resolved operational states
          filter.status = { $in: ['new', 'viewed', 'in_progress', 'waiting_user', 'reopened', 'open'] };
        } else if (norm === 'resolved') {
          filter.status = { $in: ['resolved', 'closed'] };
        } else {
          filter.status = norm;
        }
      }

      if (search && search.trim()) {
        const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escaped, 'i');
        filter.$or = [
          { name: regex },
          { email: regex },
          { subject: regex },
          { category: regex },
          { message: regex },
        ];
      }

      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));
      const skip = (pageNum - 1) * limitNum;

      const [tickets, total] = await Promise.all([
        SupportTicket.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limitNum),
        SupportTicket.countDocuments(filter),
      ]);

      res.json({
        success: true,
        data: tickets,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum) || 1,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // Get ticket details by ID. Automatically advances 'new' -> 'viewed' for distinct status tracking.
  getTicketById: async (req, res, next) => {
    try {
      const { id } = req.params;
      const ticket = await SupportTicket.findById(id).populate(
        'userId',
        'name email role college profileIcon'
      );

      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Ticket not found' });
      }

      // Automatically transition from 'new' to 'viewed' upon first admin inspection
      if (ticket.status === 'new') {
        ticket.status = 'viewed';
        ticket.statusHistory.push({
          status: 'viewed',
          changedBy: req.user?.name || 'Administrator',
          changedById: req.user?.id || null,
          changedAt: new Date(),
          notes: 'Opened and inspected by admin',
        });
        await ticket.save();
      }

      res.json({
        success: true,
        data: ticket,
      });
    } catch (error) {
      next(error);
    }
  },

  // Update ticket resolution status and optional notes
  updateTicket: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status, response, notes } = req.body;

      const validStatuses = [
        'new',
        'viewed',
        'in_progress',
        'waiting_user',
        'resolved',
        'reopened',
        'open',
        'closed',
      ];

      const ticket = await SupportTicket.findById(id);
      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Support ticket not found' });
      }

      if (status) {
        if (!validStatuses.includes(status)) {
          return res.status(400).json({
            success: false,
            message: `Invalid status. Valid ticket statuses are: ${validStatuses.join(', ')}`,
          });
        }
        ticket.status = status;
        ticket.statusHistory.push({
          status,
          changedBy: req.user?.name || 'Administrator',
          changedById: req.user?.id || null,
          changedAt: new Date(),
          notes: notes || `Status changed to ${status.replace('_', ' ')}`,
        });
      }

      if (response !== undefined) {
        ticket.response = response;
      }

      await ticket.save();

      res.json({
        success: true,
        message: `Ticket updated to ${ticket.status}`,
        data: ticket,
      });
    } catch (error) {
      next(error);
    }
  },

  // Submit an official admin reply, append to ticket conversation, update status, and notify user
  replyTicket: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { message, status } = req.body;

      if (!message || !message.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Reply message cannot be empty',
        });
      }

      const ticket = await SupportTicket.findById(id);
      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Support ticket not found' });
      }

      const trimmedMessage = message.trim();
      const adminName = req.user?.name || 'ShowMySkills Support';

      // 1. Record reply in conversation history
      ticket.replies.push({
        senderRole: 'admin',
        senderName: adminName,
        senderId: req.user?.id || null,
        message: trimmedMessage,
        createdAt: new Date(),
      });

      // Backward compatible response field
      ticket.response = trimmedMessage;

      // 2. Update status (defaults to waiting_user upon reply, unless explicitly specified)
      const targetStatus = status || 'waiting_user';
      ticket.status = targetStatus;
      ticket.statusHistory.push({
        status: targetStatus,
        changedBy: adminName,
        changedById: req.user?.id || null,
        changedAt: new Date(),
        notes: `Admin replied: "${trimmedMessage.slice(0, 60)}${trimmedMessage.length > 60 ? '...' : ''}"`,
      });

      await ticket.save();

      // 3. Locate recipient user and dispatch notification to their notification center
      let recipientUser = null;
      if (ticket.userId) {
        recipientUser = await User.findById(ticket.userId).select('_id email name');
      }
      if (!recipientUser && ticket.email) {
        recipientUser = await User.findOne({ email: ticket.email.toLowerCase().trim() }).select('_id email name');
      }

      if (recipientUser) {
        await Notification.create({
          user: recipientUser._id,
          title: `Support Reply: ${ticket.subject}`,
          desc:
            trimmedMessage.length > 120
              ? `${trimmedMessage.slice(0, 117)}...`
              : trimmedMessage,
          type: 'support_reply',
          time: 'Just now',
          unread: true,
          link: `/help?ticketId=${ticket._id}`,
        });
      }

      res.status(200).json({
        success: true,
        message: 'Reply sent successfully and user notified',
        data: ticket,
        notifiedUser: Boolean(recipientUser),
      });
    } catch (error) {
      next(error);
    }
  },

  // Telemetry and system analytics
  getAnalytics: async (req, res, next) => {
    try {
      const [studentCount, companyCount, activeInternships, totalApplications] = await Promise.all([
        User.countDocuments({ role: 'student' }),
        User.countDocuments({ role: 'company' }),
        Internship.countDocuments({ status: 'active' }),
        Application.countDocuments(),
      ]);

      const [shortlistedCount, interviewCount, acceptedCount, skillsAgg, collegeAgg] = await Promise.all([
        Application.countDocuments({ status: { $in: ['shortlisted', 'Shortlisted'] } }),
        Application.countDocuments({ status: { $in: ['interviewing', 'Interviewing'] } }),
        Application.countDocuments({ status: { $in: ['accepted', 'Offered', 'hired', 'Hired'] } }),
        User.aggregate([
          { $match: { role: 'student', primarySkills: { $exists: true, $ne: [] } } },
          { $unwind: '$primarySkills' },
          { $group: { _id: '$primarySkills', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 5 },
        ]),
        User.aggregate([
          { $match: { role: 'student', college: { $exists: true, $ne: '' } } },
          { $group: { _id: '$college', verifiedStudents: { $sum: 1 }, avgScore: { $avg: '$reputationScore' } } },
          { $sort: { verifiedStudents: -1 } },
          { $limit: 5 },
        ]),
      ]);

      const shortlistRate = totalApplications > 0
        ? `${Math.round((shortlistedCount / totalApplications) * 100)}%`
        : '0%';

      const topSkills = skillsAgg.map((s) => ({
        skill: s._id,
        demand: Math.min(100, Math.round((s.count / (studentCount || 1)) * 100)),
        count: `${s.count} Candidates`,
      }));

      const collegeLeaderboard = collegeAgg.map((c, idx) => ({
        rank: idx + 1,
        name: c._id,
        verifiedStudents: c.verifiedStudents,
        hires: 0,
        score: Math.round(c.avgScore || 0),
      }));

      const funnel = totalApplications > 0
        ? [
            { stage: 'Applications Submitted', count: totalApplications, percent: '100%' },
            { stage: 'Recruiter Shortlisted', count: shortlistedCount, percent: `${Math.round((shortlistedCount / totalApplications) * 100)}%` },
            { stage: 'Interviews Scheduled', count: interviewCount, percent: `${Math.round((interviewCount / totalApplications) * 100)}%` },
            { stage: 'Offers & PPOs Accepted', count: acceptedCount, percent: `${Math.round((acceptedCount / totalApplications) * 100)}%` },
          ]
        : [];

      res.json({
        success: true,
        data: {
          kpi: {
            registeredStudents: studentCount,
            partnerCompanies: companyCount,
            activeInternships,
            totalApplications,
            shortlistRate,
          },
          topSkills,
          funnel,
          collegeLeaderboard,
        },
      });
    } catch (error) {
      next(error);
    }
  },
};
