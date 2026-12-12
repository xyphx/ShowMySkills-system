import { canResubmitStudentVerification } from './studentVerificationPolicy.js';

const formatDefaultDocumentLabel = (side, mimeType = '') => {
  if (side === 'front') return 'Front';
  if (side === 'back') return 'Back';
  if (side === 'combined' || mimeType === 'application/pdf') return 'Front & Back (PDF)';
  return 'Student ID';
};

/**
 * Strip raw storage URLs and file IDs from VerificationRequest objects
 * before returning them in API responses.
 */
export function sanitizeVerificationRequest(doc, { viewerRole = 'student' } = {}) {
  if (!doc) return null;
  const source = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const id = source._id ? String(source._id) : source.id ? String(source.id) : '';
  const isPrivilegedViewer = viewerRole === 'admin' || viewerRole === 'student';

  const rawDocs = Array.isArray(source.documents) ? source.documents : [];
  const normalizedDocs =
    rawDocs.length > 0
      ? rawDocs.map((entry, index) => {
          const item = typeof entry?.toObject === 'function' ? entry.toObject() : entry || {};
          const mimeType = item.docMimeType || '';
          const side = item.side || (mimeType === 'application/pdf' ? 'combined' : index === 0 ? 'front' : 'back');
          const entryHasDoc = Boolean(item.docFileId || item.docUrl);
          return {
            index,
            side,
            label: item.label || formatDefaultDocumentLabel(side, mimeType),
            docName: item.docName || source.docName || `Student_ID_${index + 1}`,
            docMimeType: mimeType,
            docSizeBytes: Number(item.docSizeBytes || 0),
            hasDocument: entryHasDoc,
            endpoint:
              isPrivilegedViewer && entryHasDoc && id
                ? `/api/verifications/${id}/document?index=${index}`
                : '',
          };
        })
      : source.docFileId || source.docUrl
      ? [
          {
            index: 0,
            side: source.docMimeType === 'application/pdf' ? 'combined' : 'front',
            label: formatDefaultDocumentLabel(
              source.docMimeType === 'application/pdf' ? 'combined' : 'front',
              source.docMimeType || ''
            ),
            docName: source.docName || 'Student_ID_Card',
            docMimeType: source.docMimeType || '',
            docSizeBytes: Number(source.docSizeBytes || 0),
            hasDocument: true,
            endpoint: isPrivilegedViewer && id ? `/api/verifications/${id}/document?index=0` : '',
          },
        ]
      : [];

  const primaryDoc = normalizedDocs[0] || null;
  const hasDocument = Boolean(
    source.docFileId || source.docUrl || normalizedDocs.some((entry) => entry.hasDocument)
  );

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
    docName: source.docName || primaryDoc?.docName || '',
    docMimeType: source.docMimeType || primaryDoc?.docMimeType || '',
    docSizeBytes: Number(source.docSizeBytes || primaryDoc?.docSizeBytes || 0),
    hasDocument,
    documentEndpoint:
      isPrivilegedViewer && hasDocument && id ? `/api/verifications/${id}/document` : '',
    documents: normalizedDocs,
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
