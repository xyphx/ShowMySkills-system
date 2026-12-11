import { canResubmitStudentVerification } from './studentVerificationPolicy.js';

/**
 * Strip raw storage URLs and file IDs from VerificationRequest objects
 * before returning them in API responses.
 */
export function sanitizeVerificationRequest(doc, { viewerRole = 'student' } = {}) {
  if (!doc) return null;
  const source = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const id = source._id ? String(source._id) : source.id ? String(source.id) : '';
  const hasDocument = Boolean(source.docFileId || source.docUrl);

  const sanitizedUser =
    source.user && typeof source.user === 'object'
      ? {
          _id: source.user._id ? String(source.user._id) : undefined,
          id: source.user._id ? String(source.user._id) : source.user.id,
          name: source.user.name || '',
          email: source.user.email || '',
          role: source.user.role || source.role || 'student',
          college: source.user.college || '',
          course: source.user.course || '',
          branch: source.user.branch || '',
          headline: source.user.headline || '',
          location: source.user.location || '',
          profileIcon: source.user.profileIcon || null,
          graduationYear: source.user.graduationYear ?? null,
          graduationYearVerified: Boolean(source.user.graduationYearVerified),
          collegeId: source.user.collegeId || '',
          collegeIdVerified: Boolean(source.user.collegeIdVerified),
          studentVerificationStatus: source.user.studentVerificationStatus || 'not_submitted',
        }
      : source.user;

  const isPrivilegedViewer = viewerRole === 'admin' || viewerRole === 'student';

  return {
    _id: id,
    id,
    user: sanitizedUser,
    role: source.role,
    type: source.type,
    institution: source.institution || '',
    department: source.department || '',
    studentSuppliedGraduationYear:
      source.studentSuppliedGraduationYear ??
      (source.user && typeof source.user === 'object' ? source.user.graduationYear ?? null : null),
    graduationYear:
      source.graduationYear ??
      source.confirmedGraduationYear ??
      (source.user && typeof source.user === 'object' ? source.user.graduationYear ?? null : null),
    confirmedGraduationYear: source.confirmedGraduationYear ?? null,
    docName: source.docName || '',
    docMimeType: source.docMimeType || '',
    docSizeBytes: Number(source.docSizeBytes || 0),
    hasDocument,
    documentEndpoint: isPrivilegedViewer && hasDocument && id ? `/api/verifications/${id}/document` : '',
    notes: source.notes || '',
    status: source.status || 'pending',
    holdReason: source.holdReason || '',
    rejectionReason: source.rejectionReason || '',
    changesRequested: Boolean(source.changesRequested),
    canResubmit: canResubmitStudentVerification(source.status, source),
    reviewedBy: source.reviewedBy || null,
    reviewedAt: source.reviewedAt || null,
    auditHistory: Array.isArray(source.auditHistory) ? source.auditHistory : [],
    createdAt: source.createdAt || null,
    updatedAt: source.updatedAt || null,
  };
}
