export const MAX_STUDENT_ID_BYTES = 5 * 1024 * 1024;
export const ALLOWED_STUDENT_ID_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];
export const ALLOWED_STUDENT_ID_EXTS = [".jpg", ".jpeg", ".png", ".webp", ".pdf"];

export const LOGIN_VERIFICATION_REMINDER_DURATION_MS = 3000;
const LOGIN_REMINDER_STORAGE_KEY = "sms_verification_login_reminder_seen";
const LOGIN_PENDING_TRIGGER_KEY = "sms_verification_login_reminder_pending";

export const VERIFICATION_STATUS_META = {
  not_submitted: {
    label: "Not Submitted",
    tone: "slate",
    description: "Upload your college ID card to unlock full internship access.",
  },
  pending: {
    label: "Pending Review",
    tone: "amber",
    description: "Your student ID verification request is in the review queue.",
  },
  on_hold: {
    label: "On Hold",
    tone: "orange",
    description: "An administrator placed your verification on hold. Review notes and update if needed.",
  },
  approved: {
    label: "Approved",
    tone: "emerald",
    description: "Your student identity is verified.",
  },
  rejected: {
    label: "Rejected / Changes Requested",
    tone: "rose",
    description: "Please review admin feedback and resubmit your verification request.",
  },
};

export function validateStudentIdFile(file) {
  if (!file) {
    return { valid: false, error: "Select a photo or PDF scan of your student ID card." };
  }
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  const hasAllowedExt = ALLOWED_STUDENT_ID_EXTS.some((ext) => name.endsWith(ext));

  if (!ALLOWED_STUDENT_ID_MIMES.includes(type) && !hasAllowedExt) {
    return {
      valid: false,
      error: "Only JPEG, PNG, WebP images or PDF scans are supported.",
    };
  }
  if (type && !ALLOWED_STUDENT_ID_MIMES.includes(type)) {
    return {
      valid: false,
      error: "Unsupported file type. Upload a JPEG, PNG, WebP image or PDF.",
    };
  }
  if (typeof file.size === "number" && file.size > MAX_STUDENT_ID_BYTES) {
    return {
      valid: false,
      error: "Student ID file must be 5 MB or smaller.",
    };
  }
  if (typeof file.size === "number" && file.size <= 0) {
    return {
      valid: false,
      error: "Selected file is empty.",
    };
  }
  return { valid: true, error: "" };
}

export function getVerificationStatusMeta(status) {
  const key = String(status || "not_submitted").toLowerCase();
  return VERIFICATION_STATUS_META[key] || VERIFICATION_STATUS_META.not_submitted;
}

export function canStudentSubmitVerification(status, latestRequest = null) {
  const normalized = String(status || "not_submitted").toLowerCase();
  if (normalized === "approved") return false;
  if (normalized === "pending") return Boolean(latestRequest?.changesRequested);
  return ["not_submitted", "on_hold", "rejected"].includes(normalized);
}

export function parseValidGraduationYear(value) {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1900 || parsed > 2200) return null;
  return parsed;
}

export function markLoginVerificationReminderPending(storage) {
  if (!storage || typeof storage.setItem !== "function") return;
  try {
    storage.removeItem(LOGIN_REMINDER_STORAGE_KEY);
    storage.setItem(LOGIN_PENDING_TRIGGER_KEY, "1");
  } catch {
    // Ignore storage access failures in private/restricted browsers
  }
}

export function consumeLoginVerificationReminder(user, storage) {
  if (!user || String(user.role || "").toLowerCase() !== "student") return false;
  const isVerified = Boolean(user.collegeIdVerified || user.studentVerificationStatus === "approved");
  if (isVerified) return false;
  if (!storage || typeof storage.getItem !== "function") return false;

  try {
    const pending = storage.getItem(LOGIN_PENDING_TRIGGER_KEY) === "1";
    const seen = storage.getItem(LOGIN_REMINDER_STORAGE_KEY) === "1";
    if (!pending && seen) return false;
    storage.removeItem(LOGIN_PENDING_TRIGGER_KEY);
    storage.setItem(LOGIN_REMINDER_STORAGE_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export function clearLoginVerificationReminderState(storage) {
  if (!storage || typeof storage.removeItem !== "function") return;
  try {
    storage.removeItem(LOGIN_PENDING_TRIGGER_KEY);
    storage.removeItem(LOGIN_REMINDER_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function sortVerificationRequestsFifo(requests = []) {
  return [...requests].sort((a, b) => {
    const tA = new Date(a?.createdAt || 0).getTime();
    const tB = new Date(b?.createdAt || 0).getTime();
    if (tA !== tB) return tA - tB;
    return String(a?.id || a?._id || "").localeCompare(String(b?.id || b?._id || ""));
  });
}

export function isDraftDecisionValid(originalItem, draft) {
  if (!originalItem || !draft) return false;

  const targetStatus = draft.status ?? originalItem.status;
  const originalGradYear = parseValidGraduationYear(
    originalItem.graduationYear ?? originalItem.user?.graduationYear
  );
  const rawGradYear = draft.graduationYear !== undefined ? draft.graduationYear : originalGradYear;
  const hasGradYearText = rawGradYear !== undefined && rawGradYear !== null && String(rawGradYear).trim() !== "";
  const parsedGradYear = parseValidGraduationYear(rawGradYear);

  if (hasGradYearText && parsedGradYear === null) {
    return false;
  }

  const isStudent = String(originalItem.role || originalItem.user?.role || "").toLowerCase() === "student";
  if (targetStatus === "approved" && isStudent && parsedGradYear === null) {
    return false;
  }

  const statusChanged = Boolean(draft.status && draft.status !== originalItem.status);
  const gradYearChanged = parsedGradYear !== null && parsedGradYear !== originalGradYear;
  const messageAdded = typeof draft.message === "string" && draft.message.trim().length > 0;
  const reasonAdded =
    (typeof draft.holdReason === "string" && draft.holdReason.trim().length > 0) ||
    (typeof draft.rejectionReason === "string" && draft.rejectionReason.trim().length > 0);

  return statusChanged || gradYearChanged || messageAdded || reasonAdded;
}

export function buildStagedBatchPayload(requests = [], draftsById = {}) {
  const decisions = [];
  for (const item of requests) {
    const id = String(item.id || item._id || "");
    const draft = draftsById[id];
    if (!id || !draft || !isDraftDecisionValid(item, draft)) continue;

    const parsedGradYear = parseValidGraduationYear(
      draft.graduationYear !== undefined
        ? draft.graduationYear
        : item.graduationYear ?? item.user?.graduationYear
    );

    decisions.push({
      id,
      status: draft.status || item.status,
      ...(parsedGradYear !== null ? { graduationYear: parsedGradYear } : {}),
      ...(draft.holdReason ? { holdReason: String(draft.holdReason).trim() } : {}),
      ...(draft.rejectionReason ? { rejectionReason: String(draft.rejectionReason).trim() } : {}),
      ...(draft.message ? { message: String(draft.message).trim() } : {}),
    });
  }
  return decisions;
}
