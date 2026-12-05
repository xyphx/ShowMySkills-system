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
  return {
    name: (profileState.name || "").trim(),
    headline: profileState.headline || "",
    college: profileState.college || "",
    department: profileState.department || "",
    ...(profileState.gradYear !== undefined
      ? {
          graduationYear: String(profileState.gradYear || "").trim()
            ? Number(profileState.gradYear)
            : null,
        }
      : {}),
    phone: profileState.phone || "",
    bio: profileState.bio || "",
    resumeUrl: profileState.resumeUrl || "",
    github: profileState.github || "",
    linkedin: profileState.linkedin || "",
  };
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
