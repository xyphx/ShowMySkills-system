/**
 * Role-specific configuration and payload builders for /settings.
 * Used by the Settings UI and verified directly by automated tests.
 */

export const SETTINGS_TAB_DEFS = [
  { id: "profile", label: "Profile Info" },
  { id: "security", label: "Account & Security" },
  { id: "notifications", label: "Notifications" },
  { id: "privacy", label: "Privacy" },
];

export const STUDENT_EXPERIENCE_LEVELS = [
  "Fresher",
  "Freelancer",
  "Personal Projects",
  "Internship Experience",
  "Entry-level",
  "Experienced",
];

export function parseCommaSeparatedInterests(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item || "").trim())
      .filter(Boolean);
  }
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function formatInterestsInput(interests) {
  return parseCommaSeparatedInterests(interests).join(", ");
}

const ROLE_CONFIGS = {
  admin: {
    role: "admin",
    headerSubtitle: "Manage your administrator profile, security controls, and platform alerts",
    profileBadgeLabel: "Platform Administrator",
    securitySubtitle: "Update your password to keep your administrator account secure",
    visibleTabs: ["profile", "security", "notifications"],
    notificationOptions: [
      {
        key: "securityAlerts",
        title: "Security & Account Alerts",
        desc: "Alerts for sign-ins, password updates, and 2FA or active-session changes.",
      },
      {
        key: "adminAccessRequests",
        title: "Admin Access Requests",
        desc: "Notifications when new administrator access applications await review.",
      },
      {
        key: "verificationReviews",
        title: "Verification Reviews",
        desc: "Updates when student or institution credentials enter the verification queue.",
      },
      {
        key: "supportTickets",
        title: "Support Tickets",
        desc: "Alerts when new support tickets are submitted or reopened.",
      },
    ],
  },
  company: {
    role: "company",
    headerSubtitle: "Manage your company details, security controls, and recruiting alerts",
    profileBadgeLabel: "Company Partner",
    securitySubtitle: "Update your password to keep your company account secure",
    visibleTabs: ["profile", "security", "notifications"],
    notificationOptions: [
      {
        key: "applicationUpdates",
        title: "Applicant Submissions",
        desc: "Get notified when students apply to your posted internships.",
      },
      {
        key: "recruiterMessages",
        title: "Candidate Messages",
        desc: "Receive immediate notification when applicants or students reply in Chats.",
      },
      {
        key: "securityAlerts",
        title: "Security & Account Alerts",
        desc: "Alerts for sign-ins, password updates, and 2FA or active-session events.",
      },
      {
        key: "marketingEmails",
        title: "Platform Announcements",
        desc: "Updates about hiring tools and campus recruiting events.",
      },
    ],
  },
  college: {
    role: "college",
    headerSubtitle: "Manage your institution details, security controls, and placement alerts",
    profileBadgeLabel: "Institution Representative",
    securitySubtitle: "Update your password to keep your institution account secure",
    visibleTabs: ["profile", "security", "notifications"],
    notificationOptions: [
      {
        key: "applicationUpdates",
        title: "Placement & Internship Updates",
        desc: "Get notified about student placement drives and internship opportunities.",
      },
      {
        key: "verificationReviews",
        title: "Institution Verification Updates",
        desc: "Updates on campus accreditation and student credential reviews.",
      },
      {
        key: "securityAlerts",
        title: "Security & Account Alerts",
        desc: "Alerts for sign-ins, password updates, and 2FA or active-session events.",
      },
      {
        key: "marketingEmails",
        title: "Platform Announcements",
        desc: "Updates about campus partnerships and ecosystem initiatives.",
      },
    ],
  },
  student: {
    role: "student",
    headerSubtitle: "Manage your student profile preferences, security, and notification alerts",
    profileBadgeLabel: "Student Account",
    securitySubtitle: "Update your password to keep your student account secure",
    visibleTabs: ["profile", "security", "notifications", "privacy"],
    notificationOptions: [
      {
        key: "applicationUpdates",
        title: "Application Status Alerts",
        desc: "Get notified when an employer reviews, shortlists, or schedules an interview.",
      },
      {
        key: "recruiterMessages",
        title: "Direct Chat Messages",
        desc: "Receive immediate notification when recruiters or peers message you.",
      },
      {
        key: "weeklyInternshipsDigest",
        title: "Weekly Internships Digest",
        desc: "A curated weekly email of top internships matching your verified skills.",
      },
      {
        key: "marketingEmails",
        title: "Platform Announcements",
        desc: "Updates about new platform features, hackathons, and webinars.",
      },
    ],
  },
};

export function normalizeSettingsRole(role) {
  const normalized = String(role || "").trim().toLowerCase();
  return ROLE_CONFIGS[normalized] ? normalized : "student";
}

export function getSettingsConfigForRole(role) {
  const normalized = normalizeSettingsRole(role);
  const config = ROLE_CONFIGS[normalized];
  return {
    ...config,
    tabs: SETTINGS_TAB_DEFS.filter((t) => config.visibleTabs.includes(t.id)),
  };
}

export function buildProfileUpdatePayload(role, profileState = {}) {
  const normalized = normalizeSettingsRole(role);

  if (normalized === "admin") {
    return {
      name: (profileState.name || "").trim(),
    };
  }

  if (normalized === "company") {
    const companyName = (profileState.companyName || profileState.name || "").trim();
    return {
      name: companyName,
      phone: profileState.phone || "",
      location: profileState.location || "",
      companyProfile: {
        companyName,
        tagline: profileState.tagline || "",
        industryType: profileState.industryType || "",
        companySize: profileState.companySize || "",
        website: profileState.website || "",
        linkedin: profileState.companyLinkedin || "",
        aboutCompany: profileState.aboutCompany || "",
      },
    };
  }

  if (normalized === "college") {
    const collegeName = (profileState.collegeName || profileState.name || "").trim();
    return {
      name: collegeName,
      headline: profileState.headline || "",
      phone: profileState.phone || "",
      location: profileState.location || "",
      collegeProfile: {
        collegeName,
        collegeType: profileState.collegeType || "",
        website: profileState.collegeWebsite || "",
        linkedin: profileState.collegeLinkedin || "",
        aboutCollege: profileState.aboutCollege || "",
      },
    };
  }

  // Student
  const cleanTags = (tags) =>
    Array.isArray(tags)
      ? tags.map((tag) => String(tag || "").trim()).filter(Boolean)
      : String(tags || "")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean);

  const studentPayload = {
    name: (profileState.name || "").trim(),
    headline: profileState.headline || "",
    college: profileState.college || "",
    course: profileState.course ?? "",
    branch: profileState.branch ?? (profileState.department || ""),
    department: profileState.department ?? (profileState.branch || profileState.course || ""),
    location: profileState.location || "",
    experienceLevel: profileState.experienceLevel || "",
    openToWorkMessage: profileState.openToWorkMessage || "",
    phone: profileState.phone || "",
    bio: profileState.bio || "",
    resumeUrl: profileState.resumeUrl || "",
    portfolioUrl: profileState.portfolioUrl || "",
    githubUrl: (profileState.githubUrl ?? profileState.github) || "",
    linkedinUrl: (profileState.linkedinUrl ?? profileState.linkedin) || "",
    github: (profileState.github ?? profileState.githubUrl) || "",
    linkedin: (profileState.linkedin ?? profileState.linkedinUrl) || "",
  };

  if (profileState.interests !== undefined) {
    studentPayload.interests = parseCommaSeparatedInterests(profileState.interests);
  }

  const gradYearLocked = Boolean(profileState.graduationYearLocked);
  const rawGradYear = profileState.graduationYear ?? profileState.gradYear;
  const trimmedGradYear =
    rawGradYear !== undefined && rawGradYear !== null ? String(rawGradYear).trim() : "";
  if (!gradYearLocked && trimmedGradYear !== "") {
    studentPayload.graduationYear = Number(trimmedGradYear);
  }

  if (Array.isArray(profileState.skills)) {
    studentPayload.skills = profileState.skills
      .filter((s) => s && String(s.name || "").trim())
      .map((s) => ({
        name: String(s.name).trim(),
        level: s.level || "intermediate",
      }));
  }

  if (Array.isArray(profileState.projects)) {
    studentPayload.projects = profileState.projects
      .filter((p) => p && String(p.title || "").trim())
      .map((p) => ({
        ...(p.id ? { id: String(p.id).trim() } : {}),
        title: String(p.title).trim(),
        description: String(p.description || "").trim(),
        tags: cleanTags(p.tags),
        repoUrl: String(p.repoUrl || "").trim(),
        liveUrl: String(p.liveUrl || "").trim(),
        verified: Boolean(p.verified),
      }));
  }

  if (Array.isArray(profileState.certifications)) {
    studentPayload.certifications = profileState.certifications
      .filter((c) => c && String(c.name || "").trim())
      .map((c) => ({
        name: String(c.name).trim(),
        issuingOrganization: String(c.issuingOrganization || "").trim(),
        validationDate: c.validationDate || null,
      }));
  }

  if (Array.isArray(profileState.achievements)) {
    studentPayload.achievements = profileState.achievements
      .filter((a) => a && String(a.achievement || "").trim())
      .map((a) => ({
        achievement: String(a.achievement).trim(),
        year: a.year ? Number(a.year) : null,
      }));
  }

  return studentPayload;
}

export function buildNotificationUpdatePayload(role, notifsState = {}) {
  const { notificationOptions } = getSettingsConfigForRole(role);
  const allowedKeys = notificationOptions.map((item) => item.key);
  const filtered = {};
  for (const key of allowedKeys) {
    filtered[key] = Boolean(notifsState[key]);
  }
  return {
    notificationPreferences: filtered,
  };
}
