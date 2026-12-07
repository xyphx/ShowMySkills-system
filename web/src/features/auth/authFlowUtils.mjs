const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmailInput(email = "") {
  return String(email ?? "").toLowerCase();
}

export function deriveNameFromEmail(email = "") {
  const trimmed = String(email || "").trim().toLowerCase();
  if (!trimmed || !trimmed.includes("@")) {
    return "";
  }

  const localPart = trimmed.split("@")[0];
  if (!localPart) {
    return "";
  }

  // Strip subaddress tags like +work before building the readable name
  const baseLocal = localPart.split("+")[0];
  const tokens = baseLocal
    .replace(/[._-]+/g, " ")
    .replace(/\d+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return "";
  }

  return tokens
    .map((token) => token.charAt(0).toUpperCase() + token.slice(1).toLowerCase())
    .join(" ");
}

export function resolveNameAfterEmailVerification(currentName = "", email = "") {
  const existing = String(currentName ?? "");
  if (existing.trim()) {
    return existing;
  }
  return deriveNameFromEmail(email);
}

export function getEmailVerificationPath(email) {
  return `/verify-email?email=${encodeURIComponent(String(email || "").trim())}`;
}

export function extractGoogleSignupProfile(source) {
  if (!source) {
    return { isGoogleSignup: false, name: "", email: "" };
  }

  const read = (key) => {
    if (typeof source.get === "function") {
      return source.get(key) || "";
    }
    return source[key] || "";
  };

  const provider = String(read("provider") || "").trim().toLowerCase();
  const googleFlag = String(read("google") || "").trim().toLowerCase();
  const googleName = String(read("googleName") || "").trim();
  const googleEmail = String(read("googleEmail") || "").trim();
  const explicitGoogle =
    provider === "google" ||
    googleFlag === "1" ||
    googleFlag === "true" ||
    googleFlag === "yes" ||
    Boolean(googleEmail || googleName);

  if (!explicitGoogle) {
    return { isGoogleSignup: false, name: "", email: "" };
  }

  return {
    isGoogleSignup: true,
    name: String(googleName || read("name") || "").trim(),
    email: String(googleEmail || read("email") || "").trim().toLowerCase(),
  };
}

export function formatOptionalStudentPhone(countryCode = "+91", rawPhone = "") {
  const trimmed = String(rawPhone || "").trim();
  if (!trimmed) {
    return { isValid: true, value: "" };
  }

  const compact = trimmed.replace(/[\s()-]/g, "");
  if (compact.startsWith("+")) {
    if (!/^\+\d{7,15}$/.test(compact)) {
      return {
        isValid: false,
        value: "",
        error: "Please enter a valid phone number or leave it blank.",
      };
    }
    return { isValid: true, value: compact };
  }

  const strippedZeros = compact.replace(/^0+/, "");
  if (!/^\d{6,14}$/.test(strippedZeros)) {
    return {
      isValid: false,
      value: "",
      error: "Please enter a valid phone number or leave it blank.",
    };
  }

  const normalizedCode = String(countryCode || "+91").trim() || "+91";
  return { isValid: true, value: `${normalizedCode}${strippedZeros}` };
}

export function buildStudentSignupPayload({
  fullName = "",
  email = "",
  countryCode = "+91",
  phone = "",
  password = "",
  confirmPassword = "",
  authProvider = "local",
  emailVerified = false,
  verificationToken = "",
}) {
  const trimmedName = String(fullName || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const normalizedProvider = authProvider === "google" ? "google" : "local";

  if (!trimmedName) {
    return { isValid: false, error: "Full name is required.", payload: null };
  }

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    return { isValid: false, error: "Please enter a valid email address.", payload: null };
  }

  if (!emailVerified) {
    return {
      isValid: false,
      error: "Please verify your email address before creating your account.",
      payload: null,
    };
  }

  const phoneResult = formatOptionalStudentPhone(countryCode, phone);
  if (!phoneResult.isValid) {
    return { isValid: false, error: phoneResult.error, payload: null };
  }

  if (normalizedProvider !== "google") {
    if (password !== confirmPassword) {
      return { isValid: false, error: "Passwords do not match", payload: null };
    }
    if (!password || String(password).length < 6) {
      return {
        isValid: false,
        error: "Password must be at least 6 characters long",
        payload: null,
      };
    }
  }

  const payload = {
    name: trimmedName,
    email: normalizedEmail,
    role: "student",
    authProvider: normalizedProvider,
    ...(phoneResult.value ? { phone: phoneResult.value } : {}),
    ...(verificationToken ? { verificationToken } : {}),
    ...(normalizedProvider !== "google" ? { password } : {}),
  };

  return { isValid: true, error: "", payload };
}

export const PROFILE_REMINDER_MESSAGE =
  "Complete your profile to help companies learn more about you.";
export const PROFILE_EDIT_ROUTE = "/settings";
export const PROFILE_REMINDER_DISMISS_PREFIX = "sms_profile_reminder_dismissed";

export function getProfileReminderStorageKey(user) {
  const userId = String(user?.id || user?._id || user?.user?.id || user?.user?._id || "").trim();
  return userId ? `${PROFILE_REMINDER_DISMISS_PREFIX}:${userId}` : PROFILE_REMINDER_DISMISS_PREFIX;
}

/**
 * Determines whether to display the non-blocking profile completion reminder.
 * Visible only for authenticated student accounts whose profile is not 100% complete
 * and who have not dismissed the banner during the active session.
 */
export function shouldShowStudentProfileReminder(user, { dismissed = false } = {}) {
  if (!user || dismissed) return false;
  const rawRole = String(user?.role || user?.user?.role || "").trim().toLowerCase();
  if (rawRole !== "student") return false;
  const pct = Number(user?.completionPercentage ?? user?.user?.completionPercentage ?? 0);
  return Number.isNaN(pct) || pct < 100;
}

export function isStudentProfileReminderDismissed(user, storage) {
  const targetStorage =
    storage ?? (typeof window !== "undefined" ? window.sessionStorage : null);
  if (!targetStorage) return false;
  try {
    return targetStorage.getItem(getProfileReminderStorageKey(user)) === "1";
  } catch {
    return false;
  }
}

export function dismissStudentProfileReminder(user, storage) {
  const targetStorage =
    storage ?? (typeof window !== "undefined" ? window.sessionStorage : null);
  if (!targetStorage) return;
  try {
    targetStorage.setItem(getProfileReminderStorageKey(user), "1");
  } catch {}
}

export function clearStudentProfileReminderDismissal(storage) {
  const targetStorage =
    storage ?? (typeof window !== "undefined" ? window.sessionStorage : null);
  if (!targetStorage) return;
  try {
    const keysToRemove = [];
    for (let i = 0; i < targetStorage.length; i += 1) {
      const key = targetStorage.key(i);
      if (key && key.startsWith(PROFILE_REMINDER_DISMISS_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => targetStorage.removeItem(key));
  } catch {}
}
