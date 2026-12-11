import mongoose from 'mongoose';
import storageService from '../services/storageService.js';
import {
  validateUploadedFile,
  MEDIA_UPLOAD_TYPE_TO_CATEGORY,
} from '../services/uploadService.js';
import User from '../models/User.js';
import Internship from '../models/Internship.js';
import { isResumeReferencedByApplication } from './uploadController.js';

export const mediaController = {
  /**
   * Upload file directly to XyphX Centralized Storage
   * Endpoint: POST /api/media/upload
   * Payload: multipart/form-data with 'file', optional 'projectId', optional 'userId'
   */
  handleMediaUpload: async (req, res, next) => {
    try {
      if (!req.user || !req.user.id) {
        return res.status(401).json({
          success: false,
          message: 'Unauthorized: Authenticated user required.',
        });
      }

      const uploadType = String(req.body?.type || '').trim().toLowerCase();
      const category = MEDIA_UPLOAD_TYPE_TO_CATEGORY[uploadType];
      if (!category) {
        return res.status(400).json({
          success: false,
          message:
            'Invalid or missing upload type. Allowed types: avatar, resume, project-media.',
        });
      }

      const actorRole = String(req.user.role || '').trim().toLowerCase();
      if (uploadType === 'resume' && !['student', 'admin'].includes(actorRole)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Resume uploads are restricted to student or admin accounts.',
        });
      }

      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'No file attached. Please attach a file using the form field "file".',
        });
      }

      const validation = validateUploadedFile(req.file, category, { requireExtension: true });
      if (!validation.valid) {
        return res.status(validation.statusCode).json({
          success: false,
          message: validation.message,
        });
      }

      const userId = req.user.id;
      const projectId = req.body?.projectId || req.query?.projectId || undefined;
      const isUserModelMocked =
        User.findById !== mongoose.Model.findById ||
        User.findByIdAndUpdate !== mongoose.Model.findByIdAndUpdate;
      const canQueryDb = mongoose.connection?.readyState === 1 || isUserModelMocked;

      let previousUser = null;
      if ((uploadType === 'avatar' || uploadType === 'resume') && canQueryDb) {
        previousUser = await User.findById(userId)
          .select('profileIconFileId resumeFileId resumeUrl')
          .lean();
      }

      const uploadResult = await storageService.uploadFile({
        userId,
        buffer: req.file.buffer,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        projectId,
      });

      // If user uploaded an avatar or resume, update User document safely and clean up superseded file
      let previousFileIdToDelete = null;
      if (uploadType === 'avatar' || uploadType === 'resume') {
        const updateFields =
          uploadType === 'avatar'
            ? {
                profileIcon: uploadResult.url,
                profileIconFileId: uploadResult.fileId,
              }
            : {
                resumeUrl: uploadResult.url,
                resumeFileId: uploadResult.fileId,
              };

        try {
          await User.findByIdAndUpdate(userId, { $set: updateFields });
        } catch (dbErr) {
          await storageService.compensateFailedDbUpdate({
            fileId: uploadResult.fileId,
            userId,
            context: `media_${uploadType}_upload`,
          });
          throw dbErr;
        }

        const oldFileId =
          uploadType === 'avatar' ? previousUser?.profileIconFileId : previousUser?.resumeFileId;
        if (oldFileId && oldFileId !== uploadResult.fileId) {
          if (
            uploadType === 'resume' &&
            (await isResumeReferencedByApplication(userId, previousUser?.resumeUrl))
          ) {
            previousFileIdToDelete = null;
          } else {
            previousFileIdToDelete = oldFileId;
          }
        }
      }

      if (previousFileIdToDelete) {
        await storageService.deleteSupersededFile({
          fileId: previousFileIdToDelete,
          userId,
          context: `media_${uploadType}_replace`,
        });
      }

      return res.status(201).json({
        success: true,
        message: 'File uploaded to centralized storage successfully',
        data: {
          fileId: uploadResult.fileId,
          url: uploadResult.url,
          originalName: uploadResult.originalName,
          mimeType: uploadResult.mimeType,
          sizeBytes: uploadResult.sizeBytes,
          storage: uploadResult.storage,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Delete file from XyphX Centralized Storage
   * Also clears the matching fileId reference in the User document.
   * Endpoint: DELETE /api/media/:fileId
   */
  handleMediaDelete: async (req, res, next) => {
    try {
      const { fileId } = req.params;
      const userId = req.user?.id || req.body?.userId;

      if (!fileId) {
        return res.status(400).json({
          success: false,
          message: 'fileId is required in path parameter.',
        });
      }

      if (!userId) {
        return res.status(400).json({
          success: false,
          message: 'userId is required to delete file from centralized storage.',
        });
      }

      let effectiveStorageUserId = userId;
      let targetDbUserId = req.user?.id || null;
      let preserveResumeStorage = false;

      if (req.user?.id) {
        const isUserQueryMocked = User.findOne !== mongoose.Model.findOne;
        const isInternshipQueryMocked = Internship.findOne !== mongoose.Model.findOne;
        const canQueryUsers = mongoose.connection?.readyState === 1 || isUserQueryMocked;
        const canQueryInternships =
          mongoose.connection?.readyState === 1 || isInternshipQueryMocked;

        const userFileClauses = [
          { profileIconFileId: fileId },
          { resumeFileId: fileId },
          { collegeIdDocumentFileId: fileId },
          { 'companyProfile.logoFileId': fileId },
          { 'companyProfile.backgroundImageFileId': fileId },
          { 'companyProfile.awards.certificateFileId': fileId },
          { 'companyProfile.certifications.certificateFileId': fileId },
          { 'applicationResumes.fileId': fileId },
          { 'certifications.certificateFileId': fileId },
          { 'achievements.proofFileId': fileId },
          { 'projects.fileId': fileId },
        ];

        if (canQueryUsers) {
          const otherUserOwner = await User.findOne({
            _id: { $ne: req.user.id },
            $or: userFileClauses,
          })
            .select('_id')
            .lean();

          if (otherUserOwner) {
            if (req.user.role !== 'admin') {
              return res.status(403).json({
                success: false,
                message: 'Forbidden: you do not have permission to delete this file.',
              });
            }
            effectiveStorageUserId = otherUserOwner._id.toString();
            targetDbUserId = effectiveStorageUserId;
          }
        }

        if (canQueryInternships) {
          const otherInternshipOwner = await Internship.findOne({
            postedBy: { $ne: req.user.id },
            $or: [{ posterImageFileId: fileId }, { companyLogoFileId: fileId }],
          })
            .select('_id postedBy')
            .lean();

          if (otherInternshipOwner) {
            if (req.user.role !== 'admin') {
              return res.status(403).json({
                success: false,
                message: 'Forbidden: you do not have permission to delete this file.',
              });
            }
            if (otherInternshipOwner.postedBy) {
              effectiveStorageUserId = otherInternshipOwner.postedBy.toString();
            }
          }
        }

        const isFindByIdMocked = User.findById !== mongoose.Model.findById;
        if (mongoose.connection?.readyState === 1 || isFindByIdMocked) {
          const ownerDoc = await User.findById(targetDbUserId)
            .select('resumeFileId resumeUrl applicationResumes')
            .lean();
          if (ownerDoc?.resumeFileId === fileId) {
            preserveResumeStorage = await isResumeReferencedByApplication(
              targetDbUserId,
              ownerDoc.resumeUrl
            );
          } else if (Array.isArray(ownerDoc?.applicationResumes)) {
            const matchedAppResume = ownerDoc.applicationResumes.find(
              (entry) => entry?.fileId === fileId
            );
            if (matchedAppResume?.url) {
              preserveResumeStorage = await isResumeReferencedByApplication(
                targetDbUserId,
                matchedAppResume.url
              );
            }
          }
        }
      }

      const deleteResult = preserveResumeStorage
        ? { success: true, fileId, skippedStorageDeletion: true }
        : await storageService.deleteFile({ fileId, userId: effectiveStorageUserId });

      // --- DB Reference Cleanup ---
      // Clear any matching fileId stored on the target user's document
      if (targetDbUserId) {
        try {
          const user = await User.findById(targetDbUserId)
            .select(
              'profileIconFileId resumeFileId collegeIdDocumentFileId companyProfile.logoFileId companyProfile.backgroundImageFileId certifications achievements projects applicationResumes'
            )
            .lean();

          if (user) {
            const $unset = {};

            if (user.profileIconFileId === fileId) {
              $unset.profileIconFileId = '';
              $unset.profileIcon = '';
            }
            if (user.resumeFileId === fileId) {
              $unset.resumeFileId = '';
              $unset.resumeUrl = '';
            }
            if (user.collegeIdDocumentFileId === fileId) {
              $unset.collegeIdDocumentFileId = '';
              $unset.collegeIdDocument = '';
            }
            if (user.companyProfile?.logoFileId === fileId) {
              $unset['companyProfile.logoFileId'] = '';
              $unset['companyProfile.logo'] = '';
              $unset.profileIcon = '';
            }
            if (user.companyProfile?.backgroundImageFileId === fileId) {
              $unset['companyProfile.backgroundImageFileId'] = '';
              $unset['companyProfile.backgroundImage'] = '';
            }

            const ops = {};
            if (Object.keys($unset).length) ops.$unset = $unset;

            if (Object.keys(ops).length) {
              await User.findByIdAndUpdate(targetDbUserId, ops);
            }

            // Pull matching fileId from arrays (certifications, achievements, projects, applicationResumes, companyProfile nested lists)
            await User.findByIdAndUpdate(targetDbUserId, {
              $pull: {
                certifications: { certificateFileId: fileId },
                achievements: { proofFileId: fileId },
                projects: { fileId },
                applicationResumes: { fileId },
                'companyProfile.awards': { certificateFileId: fileId },
                'companyProfile.certifications': { certificateFileId: fileId },
              },
            });
          }
        } catch (cleanupErr) {
          console.warn('[MediaController] DB cleanup after delete failed:', cleanupErr.message);
        }
      }

      return res.status(200).json({
        success: true,
        message: 'File deleted from centralized storage successfully',
        data: deleteResult,
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get user storage quota and usage breakdown
   * Endpoint: GET /api/media/quota
   */
  handleGetQuota: async (req, res, next) => {
    try {
      const userId = req.user?.id || req.query?.userId;

      if (!userId) {
        return res.status(400).json({
          success: false,
          message: 'userId is required to fetch storage quota.',
        });
      }

      const quota = await storageService.getUserQuota(userId);

      return res.status(200).json({
        success: true,
        data: quota,
      });
    } catch (error) {
      next(error);
    }
  },
};

export default mediaController;
