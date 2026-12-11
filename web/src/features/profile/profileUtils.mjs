const hasText = (value) => typeof value === "string" && value.trim().length > 0;
const hasNamedItem = (items, field) =>
  Array.isArray(items) && items.some((item) => item && typeof item === "object" && hasText(item[field]));

export function formatProfileData(user) {
  if (!user) return null;
  return {
    name: user.name || "Student Candidate",
    email: user.email || "",
    role: user.roleTag || user.tag || "Student",
    isVerified: Boolean(user.emailVerified || user.collegeIdVerified || user.verified),
    headline: user.headline || user.title || "Student Developer",
    college: user.college || "",
    location: user.location || "",
    openToWorkMessage: user.openToWorkMessage || "Open to internships and full-time opportunities",
    profileIcon: user.profileIcon || user.avatarUrl || null,
    resumeUrl: user.resumeUrl || "",
    primarySkills: Array.isArray(user.primarySkills) && user.primarySkills.length
      ? user.primarySkills
      : Array.isArray(user.skills)
      ? user.skills.map((skill) => (typeof skill === "string" ? skill : skill?.name)).filter(Boolean)
      : [],
    completionPercentage: user.completionPercentage ?? 0,
    reputationScore: user.reputationScore ?? 0,
    reputationMax: 100,
    topPercentile: user.topPercentile || "Student Engineer",
    metrics: user.metrics || [],
    aboutText: user.bio || user.aboutText || "",
    skillsList: Array.isArray(user.skills) && user.skills.length
      ? user.skills.map((skill) => (typeof skill === "string" ? { name: skill, level: "advanced" } : skill)).filter((skill) => skill?.name)
      : [],
    projectsList: Array.isArray(user.projects) ? user.projects : [],
  };
}

/** Keep this list aligned with the student criteria in calculateProfileCompletion. */
export function getMissingStudentProfileFields(profile = {}) {
  const missing = [];
  const requireField = (isComplete, label) => {
    if (!isComplete) missing.push(label);
  };

  requireField(hasText(profile.name), "Full name");
  requireField(hasText(profile.headline), "Professional headline");
  requireField(hasText(profile.bio), "About you");
  requireField(hasText(profile.location), "Location");
  requireField(hasText(profile.profileIcon), "Profile photo");
  requireField(hasText(profile.college), "College or university");
  requireField(hasText(profile.course), "Course");
  requireField(hasText(profile.branch), "Branch");
  requireField(Number(profile.graduationYear) > 0, "Graduation year");
  requireField(
    hasNamedItem(profile.skills, "name") ||
      (Array.isArray(profile.primarySkills) && profile.primarySkills.some(hasText)),
    "At least one skill"
  );
  requireField(hasNamedItem(profile.projects, "title"), "At least one project");
  requireField(hasText(profile.resumeUrl), "Resume");
  requireField(
    hasText(profile.portfolioUrl) || hasText(profile.githubUrl) || hasText(profile.linkedinUrl),
    "Portfolio, GitHub, or LinkedIn link"
  );
  requireField(
    hasNamedItem(profile.certifications, "name") || hasNamedItem(profile.achievements, "achievement"),
    "Certification or achievement"
  );

  return missing;
}

export function triggerCompletionAction(onComplete) {
  if (typeof onComplete === "function") onComplete();
}

export function getCompletionBannerState(percentage, missingFields = []) {
  const parsedPercentage = typeof percentage === "string"
    ? Number(percentage.trim().replace(/%$/, ""))
    : Number(percentage);
  const safePercentage = Number.isFinite(parsedPercentage)
    ? Math.max(0, Math.min(100, parsedPercentage))
    : 0;
  return {
    percentage: safePercentage,
    visible: safePercentage < 100,
  };
}

export const DEFAULT_PHONE_COUNTRY_CODE = "+91";

export const PHONE_COUNTRY_CODES = [
  { code: "+91", label: "+91 (India)" },
  { code: "+1", label: "+1 (US/Canada)" },
  { code: "+44", label: "+44 (UK)" },
  { code: "+61", label: "+61 (Australia)" },
  { code: "+65", label: "+65 (Singapore)" },
  { code: "+971", label: "+971 (UAE)" },
  { code: "+49", label: "+49 (Germany)" },
  { code: "+33", label: "+33 (France)" },
  { code: "+81", label: "+81 (Japan)" },
  { code: "+86", label: "+86 (China)" },
  { code: "+966", label: "+966 (Saudi Arabia)" },
  { code: "+60", label: "+60 (Malaysia)" },
  { code: "+62", label: "+62 (Indonesia)" },
  { code: "+92", label: "+92 (Pakistan)" },
  { code: "+880", label: "+880 (Bangladesh)" },
];

const SORTED_COUNTRY_CODES = [...PHONE_COUNTRY_CODES]
  .map((item) => item.code)
  .sort((a, b) => b.length - a.length);

export function parseProfilePhone(rawPhone) {
  const trimmed = typeof rawPhone === "string" ? rawPhone.trim() : "";
  if (!trimmed) {
    return {
      countryCode: DEFAULT_PHONE_COUNTRY_CODE,
      phoneNumber: "",
    };
  }

  if (trimmed.startsWith("+")) {
    const matchedCode = SORTED_COUNTRY_CODES.find((code) => trimmed.startsWith(code));
    if (matchedCode) {
      return {
        countryCode: matchedCode,
        phoneNumber: trimmed.slice(matchedCode.length).trim(),
      };
    }

    const spacedMatch = trimmed.match(/^(\+\d{1,4})[\s-]+(.+)$/);
    if (spacedMatch) {
      return {
        countryCode: spacedMatch[1],
        phoneNumber: spacedMatch[2].trim(),
      };
    }
  }

  return {
    countryCode: DEFAULT_PHONE_COUNTRY_CODE,
    phoneNumber: trimmed,
  };
}

export function validateAndFormatProfilePhone(countryCode, rawPhoneNumber) {
  const phoneNumber = typeof rawPhoneNumber === "string" ? rawPhoneNumber.trim() : "";
  const code = typeof countryCode === "string" ? countryCode.trim() : "";

  if (!phoneNumber) {
    return { isValid: true, value: "", error: "" };
  }

  if (!code) {
    return {
      isValid: false,
      value: "",
      error: "Select a country calling code for your phone number.",
    };
  }

  if (!/^\+\d{1,4}$/.test(code)) {
    return {
      isValid: false,
      value: "",
      error: "Select a valid country calling code.",
    };
  }

  if (!/^[\d().\s-]+$/.test(phoneNumber)) {
    return {
      isValid: false,
      value: "",
      error: "Enter digits, spaces, or dashes without repeating the country code.",
    };
  }

  const formatted = `${code} ${phoneNumber}`.trim();
  const totalDigits = formatted.replace(/\D/g, "").length;
  const localDigits = phoneNumber.replace(/\D/g, "").length;
  if (localDigits < 4 || totalDigits < 7 || totalDigits > 15) {
    return {
      isValid: false,
      value: "",
      error: "Enter a valid phone number (7 to 15 digits including country code).",
    };
  }

  return {
    isValid: true,
    value: formatted,
    error: "",
  };
}
