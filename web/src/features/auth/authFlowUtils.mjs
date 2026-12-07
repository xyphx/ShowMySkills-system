const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmailInput(email = "") {
  return String(email ?? "").toLowerCase();
}

export function applyTrustedProfileName(currentName = "", trustedName = "") {
  const existing = String(currentName ?? "");
  if (existing.trim()) {
    return existing;
  }
  return String(trustedName ?? "").trim();
}

export function getEmailVerificationPath(email) {
  return `/verify-email?email=${encodeURIComponent(String(email || "").trim())}`;
}

export function getRoleDashboardRoute(role = "student") {
  const normalized = String(role || "student").trim().toLowerCase();
  switch (normalized) {
    case "company":
      return "/company/dashboard";
    case "college":
      return "/college/dashboard";
    case "admin":
      return "/admin/dashboard";
    case "student":
    default:
      return "/student/internships";
  }
}

export function buildGoogleOAuthStartUrl({
  apiBaseUrl,
  role = "student",
  intent = "login",
  origin = "",
}) {
  const normalizedRole = String(role || "student").trim().toLowerCase();
  if (normalizedRole === "admin") {
    throw new Error("Google sign-in is not allowed for Administrator accounts.");
  }
  const cleanBase = String(apiBaseUrl || "").replace(/\/$/, "");
  const params = new URLSearchParams({
    role: normalizedRole,
    intent: intent === "signup" ? "signup" : "login",
  });
  if (origin) {
    params.set("origin", origin);
  }
  return `${cleanBase}/auth/google/start?${params.toString()}`;
}

export function resolveGoogleCallbackParams(searchParams) {
  if (!searchParams) {
    return { googleCode: "", googleError: "" };
  }
  const read = (key) => {
    if (typeof searchParams.get === "function") {
      return searchParams.get(key) || "";
    }
    return searchParams[key] || "";
  };
  return {
    googleCode: String(read("googleCode") || "").trim(),
    googleError: String(read("googleError") || "").trim(),
  };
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
