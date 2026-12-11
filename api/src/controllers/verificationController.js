import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import VerificationRequest from '../models/VerificationRequest.js';
import User from '../models/User.js';
import { storageService } from '../services/storageService.js';
import { validateUploadedFile } from '../services/uploadService.js';
import {
  canResubmitStudentVerification,
  evaluateStudentEligibility,
  normalizeStudentVerificationStatus,
  parseGraduationYear,
} from '../utils/studentVerificationPolicy.js';
import { sanitizeVerificationRequest } from '../utils/verificationSerializer.js';

const LEGACY_COLLEGE_ID_ROOT = path.resolve(process.cwd(), 'uploads', 'college-ids');

const resolveLegacyDocumentPath = (rawDocUrl) => {
  if (!rawDocUrl || typeof rawDocUrl !== 'string') return null;
  const trimmed = rawDocUrl.trim();
  const normalized = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized.startsWith('uploads/college-ids/')) return null;

  const candidate = path.resolve(process.cwd(), normalized);
  if (!candidate.startsWith(`${LEGACY_COLLEGE_ID_ROOT}${path.sep}`)) return null;
  return candidate;
};

const safeDownloadFileName = (rawName = 'student-id') =>
  String(rawName || 'student-id')
    .replace(/["\\\r\n]/g, '_')
    .trim() || 'student-id';

export const verificationController = {
  // Student/company submits or resubmits verification request
  submit: async (req, res, next) => {
    let uploadedFile = null;
    const userId = req.user?.id;

    try {
      const { type, institution, department, notes, graduationYear } = req.body || {};

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      const requestType = type || 'College ID Document';
      const existingLatest = await VerificationRequest.findOne({
        user: userId,
        type: requestType,
      }).sort({ createdAt: -1 });

      const currentStatus =
        user.role === 'student'
          ? normalizeStudentVerificationStatus(user, existingLatest)
          : existingLatest?.status || 'not_submitted';

      if (user.role === 'student' && !canResubmitStudentVerification(currentStatus, existingLatest)) {
        const message =
          currentStatus === 'approved'
            ? 'Your student identity is already verified.'
            : 'A verification request is already pending review. You can resubmit if an administrator places it on hold or requests changes.';
        return res.status(409).json({ success: false, message });
      }

      if (graduationYear !== undefined && graduationYear !== null && String(graduationYear).trim() !== '') {
        const parsedInputYear = parseGraduationYear(graduationYear);
        if (parsedInputYear === null) {
          return res.status(400).json({
            success: false,
            message: 'Enter a valid four-digit graduation year.',
          });
        }
        if (user.graduationYearVerified && Number(user.graduationYear) !== parsedInputYear) {
          return res.status(403).json({
            success: false,
            message: 'Verified graduation year cannot be changed.',
          });
        }
      }

      const suppliedYear = parseGraduationYear(graduationYear) ?? parseGraduationYear(user.graduationYear);

      if (req.file) {
        const validation = validateUploadedFile(req.file, 'studentIdDocument', {
          requireExtension: true,
        });
        if (!validation.valid) {
          return res.status(validation.statusCode || 400).json({
            success: false,
            message: validation.message,
          });
        }

        uploadedFile = await storageService.uploadFile({
          buffer: req.file.buffer,
          originalName: req.file.originalname || `student-id-${Date.now()}`,
          mimeType: req.file.mimetype,
          userId: String(userId),
        });
      }

      const retainedFileId = existingLatest?.docFileId || user.collegeIdDocumentFileId || '';
      const docFileId = uploadedFile?.fileId || retainedFileId;
      const docName =
        uploadedFile?.originalName ||
        req.body?.docName ||
        existingLatest?.docName ||
        'Student_ID_Card';
      const docMimeType = uploadedFile?.mimeType || existingLatest?.docMimeType || '';
      const docSizeBytes = uploadedFile?.sizeBytes || existingLatest?.docSizeBytes || 0;
      const storageProvider = uploadedFile?.fileId
        ? 'centralized'
        : existingLatest?.storageProvider || (docFileId ? 'centralized' : '');

      if (requestType === 'College ID Document' && !docFileId && !existingLatest?.docUrl) {
        return res.status(400).json({
          success: false,
          message: 'Please attach a photo or PDF scan of your student ID card.',
        });
      }

      const isResubmission = Boolean(existingLatest);
      const nextNotes = typeof notes === 'string' ? notes.trim() : '';

      const request = await VerificationRequest.create({
        user: userId,
        role: user.role,
        type: requestType,
        institution: (typeof institution === 'string' && institution.trim()) || user.college || '',
        department: (typeof department === 'string' && department.trim()) || user.branch || '',
        studentSuppliedGraduationYear: suppliedYear,
        graduationYear: suppliedYear,
        docName,
        docMimeType,
        docSizeBytes,
        docUrl: '',
        docFileId,
        storageProvider,
        notes: nextNotes,
        status: 'pending',
        changesRequested: false,
        auditHistory: [
          {
            action: isResubmission ? 'resubmitted' : 'submitted',
            actor: userId,
            actorRole: user.role,
            previousStatus: currentStatus,
            nextStatus: 'pending',
            graduationYear: suppliedYear,
            note: nextNotes || (isResubmission ? 'Student resubmitted verification request' : 'Student submitted verification request'),
            timestamp: new Date(),
          },
        ],
      });

      if (user.role === 'student') {
        const userUpdates = {
          studentVerificationStatus: 'pending',
          collegeIdVerified: false,
        };
        if (uploadedFile?.fileId) {
          userUpdates.collegeIdDocumentFileId = uploadedFile.fileId;
          userUpdates.collegeIdDocument = null;
        }
        if (institution && typeof institution === 'string' && institution.trim()) {
          userUpdates.college = institution.trim();
        }
        if (department && typeof department === 'string' && department.trim()) {
          userUpdates.branch = department.trim();
        }
        if (!user.graduationYearVerified && suppliedYear !== null) {
          userUpdates.graduationYear = suppliedYear;
        }
        await User.findByIdAndUpdate(userId, { $set: userUpdates });
      }

      return res.status(201).json({
        success: true,
        message: 'Verification request submitted for admin review.',
        data: sanitizeVerificationRequest(request, { viewerRole: user.role }),
      });
    } catch (error) {
      if (uploadedFile?.fileId) {
        await storageService.compensateFailedDbUpdate({
          fileId: uploadedFile.fileId,
          userId: String(userId || ''),
          context: 'verification_submit',
        });
      }
      return next(error);
    }
  },

  // Get current user's verification status, latest request, and eligibility summary
  getMyStatus: async (req, res, next) => {
    try {
      const userId = req.user.id;
      const [user, requests] = await Promise.all([
        User.findById(userId),
        VerificationRequest.find({ user: userId }).sort({ createdAt: -1 }),
      ]);

      const latestCollegeIdRequest =
        requests.find((r) => r.type === 'College ID Document') || requests[0] || null;
      const status = normalizeStudentVerificationStatus(user, latestCollegeIdRequest);
      const canResubmit = canResubmitStudentVerification(status, latestCollegeIdRequest);
      const eligibility = evaluateStudentEligibility(user, {
        latestRequest: latestCollegeIdRequest,
      });

      const collegeIdDisplayStatus =
        status === 'approved'
          ? 'Completed'
          : status === 'pending'
          ? 'In Review'
          : status === 'on_hold'
          ? 'On Hold'
          : status === 'rejected'
          ? 'Rejected'
          : 'Pending';

      const items = [
        {
          title: 'Email Verification',
          description: 'Verify your university or personal email address using OTP.',
          status: user?.emailVerified ? 'Completed' : 'Pending',
        },
        {
          title: 'Phone Verification',
          description: 'Verify your phone number.',
          status: user?.phone ? 'Completed' : 'Pending',
        },
        {
          title: 'College ID Verification',
          description: 'Upload your student ID card or official university enrollment document.',
          status: collegeIdDisplayStatus,
        },
      ];

      return res.json({
        success: true,
        data: {
          status,
          canResubmit,
          eligibility,
          latestRequest: latestCollegeIdRequest
            ? sanitizeVerificationRequest(latestCollegeIdRequest, { viewerRole: user?.role })
            : null,
          items,
          requests: requests.map((item) =>
            sanitizeVerificationRequest(item, { viewerRole: user?.role })
          ),
        },
      });
    } catch (error) {
      return next(error);
    }
  },

  // Stream private verification document only to the owner student or an authorized admin
  getDocument: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: 'Invalid verification ID' });
      }

      const request = await VerificationRequest.findById(id).select(
        'user docFileId docUrl docName docMimeType'
      );
      if (!request) {
        return res.status(404).json({ success: false, message: 'Verification request not found' });
      }

      const actorRole = String(req.user?.role || '').trim().toLowerCase();
      const isOwner = String(request.user) === String(req.user?.id);
      const isAdmin = actorRole === 'admin';

      if (!isOwner && !isAdmin) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only the document owner or an administrator may access ID documents.',
        });
      }

      if (request.docFileId) {
        const downloaded = await storageService.downloadFile(request.docFileId);
        const filename = safeDownloadFileName(request.docName || downloaded.fileName);
        res.setHeader('Content-Type', request.docMimeType || downloaded.mimeType || 'application/octet-stream');
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).send(downloaded.buffer);
      }

      const legacyPath = resolveLegacyDocumentPath(request.docUrl);
      if (legacyPath) {
        const buffer = await fs.readFile(legacyPath);
        const ext = path.extname(legacyPath).toLowerCase();
        const fallbackMime =
          ext === '.pdf'
            ? 'application/pdf'
            : ext === '.png'
            ? 'image/png'
            : ext === '.webp'
            ? 'image/webp'
            : 'image/jpeg';
        const filename = safeDownloadFileName(request.docName || path.basename(legacyPath));
        res.setHeader('Content-Type', request.docMimeType || fallbackMime);
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).send(buffer);
      }

      return res.status(404).json({
        success: false,
        message: 'Verification document file is not available in private storage.',
      });
    } catch (error) {
      return next(error);
    }
  },

  // Retention-only permanent cleanup by admin; removes ID storage file only if unreferenced elsewhere
  permanentDelete: async (req, res, next) => {
    try {
      if (String(req.user?.role || '').toLowerCase() !== 'admin') {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Admin privileges required for retention deletion.',
        });
      }

      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: 'Invalid verification ID' });
      }

      const request = await VerificationRequest.findById(id);
      if (!request) {
        return res.status(404).json({ success: false, message: 'Verification request not found' });
      }

      if (!['rejected', 'approved'].includes(request.status)) {
        return res.status(409).json({
          success: false,
          message: 'Active or held verification requests cannot be permanently deleted.',
        });
      }

      const fileId = request.docFileId;
      const ownerId = request.user ? String(request.user) : '';
      await VerificationRequest.deleteOne({ _id: request._id });

      let fileDeleted = false;
      if (fileId && storageService.isConfigured()) {
        const [otherRequestRef, userRef] = await Promise.all([
          VerificationRequest.exists({ docFileId: fileId }),
          ownerId ? User.exists({ _id: ownerId, collegeIdDocumentFileId: fileId }) : null,
        ]);

        if (!otherRequestRef) {
          if (userRef) {
            await User.findByIdAndUpdate(ownerId, {
              $set: { collegeIdDocumentFileId: null, collegeIdDocument: null },
            });
          }
          await storageService.deleteSupersededFile({
            fileId,
            userId: ownerId || String(req.user.id),
            context: 'verification_retention_delete',
          });
          fileDeleted = true;
        }
      }

      return res.json({
        success: true,
        message: 'Verification record deleted under retention policy.',
        data: { deletedId: id, fileDeleted },
      });
    } catch (error) {
      return next(error);
    }
  },
};
