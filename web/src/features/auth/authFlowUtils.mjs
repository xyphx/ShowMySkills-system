const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
