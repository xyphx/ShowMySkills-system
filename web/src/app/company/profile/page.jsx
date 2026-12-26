"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Building2,
  MapPin,
  Globe,
  Mail,
  Phone,
  Calendar,
  Users,
  Award,
  ShieldCheck,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Edit3,
  ArrowRight,
  Heart,
  Share2,
  Upload,
  Trash2,
  Check,
  AlertCircle,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import { authService, apiRequest, uploadService, internshipService } from "@/services/apiClient";
import {
  formatLocation,
  formatStipend,
  formatWorkMode,
  normalizeExternalUrl,
  resolveKnownCompanyLogo,
  slugifyCompanyHandle,
} from "@/lib/internshipDeck";

const COMPANY_COMPLETION_CRITERIA = [
  { key: "name", label: "Company Name", weight: 15 },
  { key: "tagline", label: "Tagline / Mission", weight: 10 },
  { key: "location", label: "Location", weight: 10 },
  { key: "website", label: "Website", weight: 10 },
  { key: "email", label: "Recruitment Email", weight: 10 },
  { key: "phone", label: "Contact Phone", weight: 10 },
  { key: "about", label: "About Company", weight: 20 },
  { key: "logo", label: "Logo", weight: 15 },
];

const computeCompanyCompletion = (profile = {}) => {
  const checks = COMPANY_COMPLETION_CRITERIA.map((item) => ({
    ...item,
    complete:
      item.key === "email"
        ? Boolean(String(profile.contactEmail || profile.email || "").trim())
        : Boolean(String(profile[item.key] || "").trim()),
  }));
  const percentage = Math.min(
    100,
    checks.reduce((sum, item) => sum + (item.complete ? item.weight : 0), 0)
  );
  return { checks, percentage, missing: checks.filter((item) => !item.complete) };
};

const isDarkAssetLogo = (src = "") =>
  /\/XyphXlogo\.png(\?.*)?$/i.test(String(src || "").trim());

const EMPLOYEE_RANGES = [
  "1–10",
  "11–50",
  "51–200",
  "201–500",
  "501–1,000",
  "1,001+",
];

const normalizeRange = (val) => {
  if (!val) return "";
  const cleaned = String(val)
    .replace(/ employees?/i, "")
    .replace(/-/g, "–")
    .trim();
  const match = EMPLOYEE_RANGES.find(
    (r) => r === cleaned || r.replace(/,/g, "") === cleaned.replace(/,/g, "")
  );
  return match || "";
};

const initialCompanyData = {
  name: "",
  tagline: "",
  logo: "",
  verified: false,
  establishedYear: "",
  industry: "",
  companySize: "",
  location: "",
  website: "",
  email: "",
  contactEmail: "",
  phone: "",
  about: "",
  stats: [
    { label: "Active Postings", value: "—" },
    { label: "Interns Hired", value: "—" },
    { label: "PPO Conversion", value: "N/A", note: "Not tracked yet" },
    { label: "Rating", value: "N/A", note: "No ratings yet" },
  ],
  techStack: [],
  perks: [],
  activeJobs: [],
  awards: [],
};

export default function CompanyProfilePage() {
  const [company, setCompany] = useState(initialCompanyData);
  const [companyUsername, setCompanyUsername] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [isEditing, setIsEditing] = useState(false);
  const [editSuccess, setEditSuccess] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [formData, setFormData] = useState({
    name: company.name,
    tagline: company.tagline,
    logo: company.logo,
    establishedYear: company.establishedYear,
    companySize: company.companySize,
    location: company.location,
    website: company.website,
    contactEmail: company.contactEmail,
    phone: company.phone,
    about: company.about,
  });

  const [emailChangeOpen, setEmailChangeOpen] = useState(false);
  const [emailChangeStep, setEmailChangeStep] = useState("request"); // "request" | "verify"
  const [newLoginEmail, setNewLoginEmail] = useState("");
  const [currentPasswordForEmail, setCurrentPasswordForEmail] = useState("");
  const [emailChangeOtp, setEmailChangeOtp] = useState("");
  const [emailChangePending, setEmailChangePending] = useState(false);
  const [emailChangeError, setEmailChangeError] = useState("");
  const [emailChangeSuccess, setEmailChangeSuccess] = useState("");

  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState("");
  const [logoSuccess, setLogoSuccess] = useState("");
  const fileInputRef = useRef(null);

  const [employeeCountType, setEmployeeCountType] = useState("range");
  const [selectedRange, setSelectedRange] = useState("");
  const [exactCount, setExactCount] = useState("");
  const [companySizeError, setCompanySizeError] = useState("");
  const [yearError, setYearError] = useState("");

  useEffect(() => {
    let isMounted = true;
    authService.getCurrentUser(null).then(async (user) => {
      if (!isMounted || !user) return;
      const userId = user._id || user.id;
      const logo = user.companyProfile?.logo || user.profileIcon || "";
      const name = user.companyProfile?.companyName || user.name || "";
      const resolvedLogo = resolveKnownCompanyLogo(logo, name, user.username);
      const tagline = user.companyProfile?.tagline || user.headline || "";
      const email = user.email || "";
      const contactEmail = user.companyProfile?.contactEmail || "";
      const location = user.location || "";
      const website = user.companyProfile?.website || user.website || "";
      const about = user.companyProfile?.aboutCompany || user.bio || "";
      const phone = user.phone || "";
      const handle = user.username || slugifyCompanyHandle(name);
      setCompanyUsername(handle);
      const establishedYear =
        user.companyProfile?.establishedYear !== undefined &&
        user.companyProfile.establishedYear !== null
          ? String(user.companyProfile.establishedYear)
          : "";
      const companySize = user.companyProfile?.companySize || "";
      const verified =
        user.companyProfile?.isVerified !== undefined
          ? user.companyProfile.isVerified
          : false;

      const matchedRange = normalizeRange(companySize);
      if (matchedRange) {
        setEmployeeCountType("range");
        setSelectedRange(matchedRange);
        setExactCount("");
      } else if (companySize && /^\d+$/.test(companySize.replace(/ employees?/i, "").trim())) {
        setEmployeeCountType("exact");
        setSelectedRange("");
        setExactCount(companySize.replace(/ employees?/i, "").trim());
      }

      setCompany((prev) => ({
        ...prev,
        name: name || prev.name,
        tagline: tagline || prev.tagline,
        logo: resolvedLogo !== undefined ? resolvedLogo : prev.logo,
        verified: verified ?? prev.verified,
        email: email || prev.email,
        contactEmail,
        location: location || prev.location,
        website: website || prev.website,
        about: about || prev.about,
        phone: phone || prev.phone,
        establishedYear: establishedYear,
        companySize: companySize,
      }));
      setFormData((prev) => ({
        ...prev,
        name: name || prev.name,
        tagline: tagline || prev.tagline,
        logo: resolvedLogo !== undefined ? resolvedLogo : prev.logo,
        contactEmail,
        location: location || prev.location,
        website: website || prev.website,
        about: about || prev.about,
        phone: phone || prev.phone,
        establishedYear: establishedYear,
        companySize: companySize,
      }));

      // Fetch real company metrics (active postings & hired interns)
      let activePostingsValue = "—";
      let hiredValue = "—";
      let activeJobs = [];

      if (userId) {
        try {
          const internshipsRes = await apiRequest(
            `/internships?postedBy=${encodeURIComponent(userId)}&status=active&limit=50`,
            "GET"
          );
          const list = Array.isArray(internshipsRes?.data) ? internshipsRes.data : [];
          const totalActive =
            typeof internshipsRes?.pagination?.total === "number"
              ? internshipsRes.pagination.total
              : list.length;
          activePostingsValue = `${totalActive} ${totalActive === 1 ? "Role" : "Roles"}`;
          activeJobs = list.map((job) => ({
            id: String(job._id || job.id),
            title: job.role || job.title || "Internship Role",
            type: job.employmentType || job.jobType || "Internship",
            location: formatLocation(job.location, job.mode) || formatWorkMode(job.mode),
            duration: job.duration || "Flexible",
            stipend: formatStipend(job),
            applicants: Number(job.applicantsCount || 0),
          }));
        } catch {
          activePostingsValue = "—";
        }
      }

      try {
        const appsRes = await apiRequest("/applications/company-applications", "GET");
        const apps = Array.isArray(appsRes?.data) ? appsRes.data : [];
        const hiredCount = apps.filter((app) =>
          ["hired", "accepted"].includes(String(app?.status || "").toLowerCase())
        ).length;
        hiredValue = `${hiredCount} ${hiredCount === 1 ? "Candidate" : "Candidates"}`;
      } catch {
        hiredValue = "—";
      }

      if (!isMounted) return;
      setCompany((prev) => ({
        ...prev,
        activeJobs,
        stats: [
          { label: "Active Postings", value: activePostingsValue },
          { label: "Interns Hired", value: hiredValue },
          { label: "PPO Conversion", value: "N/A", note: "Not tracked yet" },
          { label: "Rating", value: "N/A", note: "No ratings yet" },
        ],
      }));
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const resetEmployeeCountInputs = (targetSize) => {
    const sizeStr = targetSize || "";
    const matched = normalizeRange(sizeStr);
    if (matched) {
      setEmployeeCountType("range");
      setSelectedRange(matched);
      setExactCount("");
    } else if (sizeStr && /^\d+$/.test(sizeStr.replace(/ employees?/i, "").trim())) {
      setEmployeeCountType("exact");
      setSelectedRange("");
      setExactCount(sizeStr.replace(/ employees?/i, "").trim());
    } else {
      setEmployeeCountType("range");
      setSelectedRange("");
      setExactCount("");
    }
  };

  const resetEmailChangeState = () => {
    setEmailChangeOpen(false);
    setEmailChangeStep("request");
    setNewLoginEmail("");
    setCurrentPasswordForEmail("");
    setEmailChangeOtp("");
    setEmailChangePending(false);
    setEmailChangeError("");
    setEmailChangeSuccess("");
  };

  const handleToggleEdit = () => {
    if (isEditing) {
      handleCancelEdit();
    } else {
      resetEmployeeCountInputs(company.companySize);
      setFormData({
        name: company.name,
        tagline: company.tagline,
        logo: company.logo,
        location: company.location,
        website: company.website,
        contactEmail: company.contactEmail || "",
        phone: company.phone,
        about: company.about,
        establishedYear: company.establishedYear || "",
        companySize: company.companySize || "",
      });
      setSaveError("");
      setLogoError("");
      setLogoSuccess("");
      setSaveError("");
      setYearError("");
      setCompanySizeError("");
      resetEmailChangeState();
      setIsEditing(true);
    }
  };

  const handleCancelEdit = () => {
    resetEmployeeCountInputs(company.companySize);
    setFormData({
      name: company.name,
      tagline: company.tagline,
      logo: company.logo,
      location: company.location,
      website: company.website,
      contactEmail: company.contactEmail || "",
      phone: company.phone,
      about: company.about,
      establishedYear: company.establishedYear || "",
      companySize: company.companySize || "",
    });
    setSaveError("");
    setLogoError("");
    setLogoSuccess("");
    setSaveError("");
    setYearError("");
    setCompanySizeError("");
    resetEmailChangeState();
    setIsEditing(false);
  };

  const handleRequestEmailChange = async () => {
    const trimmedEmail = newLoginEmail.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailChangeError("Please enter a valid new login email address.");
      return;
    }
    if (!currentPasswordForEmail) {
      setEmailChangeError("Please enter your current password to confirm this change.");
      return;
    }

    setEmailChangeError("");
    setEmailChangeSuccess("");
    setEmailChangePending(true);
    try {
      const res = await authService.requestEmailChange({
        newEmail: trimmedEmail,
        currentPassword: currentPasswordForEmail,
      });
      setNewLoginEmail(res?.pendingEmail || trimmedEmail.toLowerCase());
      setEmailChangeStep("verify");
      setEmailChangeSuccess(res?.message || `Verification code sent to ${trimmedEmail}.`);
    } catch (err) {
      setEmailChangeError(err?.message || "Failed to send verification code.");
    } finally {
      setEmailChangePending(false);
    }
  };

  const handleConfirmEmailChange = async () => {
    const trimmedOtp = emailChangeOtp.trim();
    if (!/^\d{6}$/.test(trimmedOtp)) {
      setEmailChangeError("Please enter the 6-digit verification code.");
      return;
    }

    setEmailChangeError("");
    setEmailChangeSuccess("");
    setEmailChangePending(true);
    try {
      const res = await authService.confirmEmailChange({
        newEmail: newLoginEmail.trim(),
        otp: trimmedOtp,
      });
      const updatedEmail = res?.data?.email || newLoginEmail.trim().toLowerCase();
      setCompany((prev) => ({ ...prev, email: updatedEmail }));
      setEmailChangeStep("request");
      setEmailChangeOpen(false);
      setNewLoginEmail("");
      setCurrentPasswordForEmail("");
      setEmailChangeOtp("");
      setEmailChangeSuccess(`Login email updated to ${updatedEmail}.`);
      setTimeout(() => setEmailChangeSuccess(""), 5000);
    } catch (err) {
      setEmailChangeError(err?.message || "Failed to verify code.");
    } finally {
      setEmailChangePending(false);
    }
  };

  const handleLogoFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/svg+xml"];
    if (!allowedTypes.includes(file.type)) {
      setLogoError("Invalid file format. Only JPEG, PNG, WebP, and SVG images are allowed.");
      setLogoSuccess("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setLogoError("File size exceeds 5MB limit.");
      setLogoSuccess("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setLogoError("");
    setLogoUploading(true);
    try {
      const res = await uploadService.uploadCompanyLogo(file);
      const url = res?.data?.url || res?.url;
      if (url) {
        setFormData((prev) => ({ ...prev, logo: url }));
        setLogoSuccess("Logo uploaded successfully");
        setTimeout(() => setLogoSuccess(""), 3000);
      } else {
        throw new Error("Upload did not return a valid URL");
      }
    } catch (err) {
      setLogoError(err?.message || "Failed to upload company logo");
    } finally {
      setLogoUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveLogo = () => {
    setFormData((prev) => ({ ...prev, logo: "" }));
    setLogoError("");
    setLogoSuccess("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSave = async (e) => {
    e.preventDefault();

    // Validate Establishment Year (optional; if entered, must be valid 4-digit year)
    if (formData.establishedYear) {
      const yr = Number(formData.establishedYear);
      const currentYear = new Date().getFullYear();
      if (!Number.isInteger(yr) || yr < 1800 || yr > currentYear) {
        setYearError(`Please enter a valid 4-digit year between 1800 and ${currentYear}.`);
        return;
      }
    }

    // Validate Exact employee count (optional; if entered, must be whole number > 0)
    if (employeeCountType === "exact" && exactCount) {
      const num = Number(exactCount);
      if (!Number.isInteger(num) || num <= 0) {
        setCompanySizeError("Exact employee count must be a whole number greater than zero.");
        return;
      }
    }

    // Determine final companySize value
    let finalCompanySize = "";
    if (employeeCountType === "range") {
      finalCompanySize = selectedRange;
    } else if (employeeCountType === "exact" && exactCount) {
      finalCompanySize = String(Number(exactCount));
    }

    const trimmedName = String(formData.name || "").trim();
    const trimmedTagline = String(formData.tagline || "").trim();
    const trimmedLocation = String(formData.location || "").trim();
    const trimmedWebsite = normalizeExternalUrl(formData.website);
    const trimmedPhone = String(formData.phone || "").trim();
    const trimmedAbout = String(formData.about || "").trim();
    const trimmedLogo = String(formData.logo || "").trim();

    const trimmedContactEmail = String(formData.contactEmail || "").trim().toLowerCase();
    const parsedYear = formData.establishedYear ? Number(formData.establishedYear) : null;
    const payload = {
      name: trimmedName,
      headline: trimmedTagline,
      location: trimmedLocation,
      phone: trimmedPhone,
      bio: trimmedAbout,
      logo: trimmedLogo,
      contactEmail: trimmedContactEmail,
      establishedYear: parsedYear,
      companySize: finalCompanySize,
      companyProfile: {
        companyName: trimmedName,
        tagline: trimmedTagline,
        website: trimmedWebsite,
        aboutCompany: trimmedAbout,
        logo: trimmedLogo,
        contactEmail: trimmedContactEmail,
        establishedYear: parsedYear,
        companySize: finalCompanySize,
      },
    };

    setSaveError("");
    setSaving(true);
    try {
      const res = await apiRequest("/auth/me", "PUT", payload);
      const savedUser = res?.data;
      const savedCompanyProfile = savedUser?.companyProfile || {};
      const nextState = {
        name: savedCompanyProfile.companyName || savedUser?.name || trimmedName,
        tagline: savedCompanyProfile.tagline || savedUser?.headline || trimmedTagline,
        logo:
          savedCompanyProfile.logo !== undefined
            ? savedCompanyProfile.logo
            : savedUser?.profileIcon ?? trimmedLogo,
        location: savedUser?.location ?? trimmedLocation,
        website: savedCompanyProfile.website ?? trimmedWebsite,
        contactEmail:
          savedCompanyProfile.contactEmail !== undefined
            ? savedCompanyProfile.contactEmail
            : trimmedContactEmail,
        phone: savedUser?.phone ?? trimmedPhone,
        about: savedCompanyProfile.aboutCompany || savedUser?.bio || trimmedAbout,
        establishedYear:
          savedCompanyProfile.establishedYear != null
            ? String(savedCompanyProfile.establishedYear)
            : "",
        companySize: savedCompanyProfile.companySize || "",
      };

      setCompany((prev) => ({
        ...prev,
        ...nextState,
        email: savedUser?.email || prev.email,
      }));
      setFormData((prev) => ({
        ...prev,
        ...nextState,
      }));
      if (savedUser?.username) {
        setCompanyUsername(savedUser.username);
      } else if (nextState.name) {
        setCompanyUsername((prev) => prev || slugifyCompanyHandle(nextState.name));
      }

      if (typeof window !== "undefined" && savedUser) {
        const safeUser = { ...savedUser };
        delete safeUser.accessToken;
        delete safeUser.refreshToken;
        delete safeUser.token;
        localStorage.setItem("user", JSON.stringify(safeUser));
        window.dispatchEvent(new Event("user-updated"));
      }

      setIsEditing(false);
      setEditSuccess(true);
      setTimeout(() => setEditSuccess(false), 3000);
    } catch (err) {
      setSaveError(err?.message || "Failed to save company profile. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const publicHandle = companyUsername || slugifyCompanyHandle(company.name);
  const publicProfilePath = publicHandle
    ? `/company/@${encodeURIComponent(publicHandle)}`
    : "/company/profile";
  const websiteHref = normalizeExternalUrl(company.website);
  const completion = computeCompanyCompletion(isEditing ? formData : company);
  const activeLogoSrc = isEditing ? formData.logo : company.logo;
  const logoUsesDarkBg = isDarkAssetLogo(activeLogoSrc);

  const handleCopyPublicLink = () => {
    if (typeof window === "undefined" || !publicHandle) return;
    const url = `${window.location.origin}${publicProfilePath}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen relative min-w-0 overflow-x-hidden">
        <DashboardHeader
          title="Company Profile"
          subtitle="Manage your public organization persona, culture showcase, and internship offerings"
        />

        <main className="flex-1 p-4 sm:p-8 max-w-6xl mx-auto w-full space-y-6">
          {/* Banner Header Card */}
          <div className="relative rounded-3xl overflow-hidden bg-white border border-gray-100 shadow-sm">
            {/* Gradient Top Banner */}
            <div className="min-h-[12rem] sm:min-h-[13.5rem] bg-gradient-to-br from-[#4B9C93] via-[#3d867e] to-[#255e57] relative p-6 flex flex-col justify-between overflow-hidden">
              {/* Subtle decorative shapes */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden">
                <div className="absolute -top-16 -right-16 w-64 h-64 rounded-full bg-white/5 blur-2xl" />
                <div className="absolute bottom-0 right-1/4 w-80 h-80 rounded-full bg-teal-200/5 blur-3xl" />
                <svg
                  className="absolute inset-0 w-full h-full opacity-[0.06]"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <defs>
                    <pattern id="banner-dots" width="28" height="28" patternUnits="userSpaceOnUse">
                      <circle cx="2" cy="2" r="1.5" fill="#FFFFFF" />
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#banner-dots)" />
                </svg>
              </div>

              {/* Banner Top Row */}
              <div className="relative z-10 flex items-center justify-end gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {publicHandle && !isEditing && (
                    <>
                      <button
                        type="button"
                        onClick={handleCopyPublicLink}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md text-white text-xs sm:text-sm font-semibold border border-white/25 transition-all cursor-pointer"
                        title="Copy public company profile link"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-300" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Share2 className="w-4 h-4" />
                            <span className="hidden sm:inline">Share</span>
                          </>
                        )}
                      </button>
                      <Link
                        href={publicProfilePath}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md text-white text-xs sm:text-sm font-semibold border border-white/25 transition-all"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span className="hidden sm:inline">Public Profile</span>
                      </Link>
                    </>
                  )}
                  <button
                    onClick={handleToggleEdit}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-gray-800 text-xs sm:text-sm font-semibold shadow-sm hover:bg-gray-50 transition-all cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4 text-[#4B9C93]" />
                    <span>{isEditing ? "Cancel Editing" : "Edit Profile"}</span>
                  </button>
                </div>
              </div>

              {/* Company Name & Tagline inside Green Banner */}
              <div className="relative z-10 pt-4 pb-14 sm:pb-2 sm:pl-[148px] text-center sm:text-left space-y-1">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                  <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                    {company.name}
                  </h1>
                  {company.verified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-md text-white text-xs font-bold border border-white/30">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                      Verified
                    </span>
                  )}
                </div>
                {company.tagline && (
                  <p className="text-xs sm:text-sm text-teal-50/90 max-w-2xl font-medium leading-relaxed">
                    {company.tagline}
                  </p>
                )}
              </div>
            </div>

            {/* Profile Bar */}
            <div className="px-6 pb-6 pt-0 relative flex flex-col sm:flex-row sm:items-end justify-between gap-6 -mt-16 sm:-mt-14">
              <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 text-center sm:text-left flex-1 min-w-0">
                {/* Logo Box */}
                <div
                  className={`w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-white p-2 shadow-lg border flex items-center justify-center shrink-0 relative transition-all ${
                    isEditing
                      ? "border-[#4B9C93] ring-2 ring-[#4B9C93]/30 cursor-pointer group"
                      : "border-gray-100"
                  }`}
                  {...(isEditing
                    ? {
                        role: "button",
                        tabIndex: 0,
                        "aria-label": (isEditing ? formData.logo : company.logo)
                          ? "Change company logo"
                          : "Upload company logo",
                        onClick: () => !logoUploading && fileInputRef.current?.click(),
                        onKeyDown: (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            if (!logoUploading) fileInputRef.current?.click();
                          }
                        },
                      }
                    : {})}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/svg+xml"
                    onChange={handleLogoFileChange}
                    className="hidden"
                    disabled={!isEditing || logoUploading}
                    aria-hidden="true"
                  />

                  {/* Remove logo button while editing */}
                  {isEditing && formData.logo && !logoUploading && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveLogo();
                      }}
                      className="absolute -top-1.5 -right-1.5 p-1.5 rounded-full bg-white border border-rose-200 text-rose-500 hover:bg-rose-50 hover:text-rose-600 shadow-sm z-10 cursor-pointer transition-all"
                      title="Remove logo"
                      aria-label="Remove logo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {activeLogoSrc ? (
                    <div
                      className={`w-full h-full rounded-2xl overflow-hidden border border-gray-100 flex items-center justify-center relative ${
                        logoUsesDarkBg ? "bg-black" : "bg-white"
                      }`}
                    >
                      <img
                        src={activeLogoSrc}
                        alt={`${(isEditing ? formData.name : company.name) || "Company"} logo`}
                        className={`w-full h-full object-contain ${
                          logoUsesDarkBg ? "p-2" : "p-1"
                        }`}
                      />
                      {isEditing && (
                        <div className="absolute inset-0 bg-black/40 backdrop-blur-[1px] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex flex-col items-center justify-center text-white p-1 text-center">
                          <Upload className="w-5 h-5 mb-1" />
                          <span className="text-[10px] font-bold">Change Logo</span>
                        </div>
                      )}
                      {isEditing && logoUploading && (
                        <div className="absolute inset-0 bg-white/85 backdrop-blur-[1px] flex flex-col items-center justify-center text-[#4B9C93] p-1 text-center">
                          <div className="w-5 h-5 border-2 border-[#4B9C93]/30 border-t-[#4B9C93] rounded-full animate-spin mb-1" />
                          <span className="text-[10px] font-bold">Uploading...</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="w-full h-full rounded-2xl bg-gradient-to-tr from-[#E6F7F3] to-teal-50 border border-[#4B9C93]/20 flex flex-col items-center justify-center text-[#4B9C93] relative overflow-hidden">
                      {isEditing ? (
                        <>
                          {logoUploading ? (
                            <div className="flex flex-col items-center justify-center text-[#4B9C93]">
                              <div className="w-5 h-5 border-2 border-[#4B9C93]/30 border-t-[#4B9C93] rounded-full animate-spin mb-1" />
                              <span className="text-[10px] font-bold">Uploading...</span>
                            </div>
                          ) : (
                            <>
                              <div className="w-8 h-8 rounded-full bg-[#4B9C93]/15 flex items-center justify-center mb-1 group-hover:bg-[#4B9C93] group-hover:text-white transition-colors">
                                <Upload className="w-4 h-4" />
                              </div>
                              <span className="text-[10px] font-bold tracking-wider uppercase text-[#4B9C93]">
                                Upload Logo
                              </span>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          <Building2 className="w-12 h-12" />
                          <span className="text-[10px] font-bold tracking-wider mt-1 uppercase text-[#4B9C93]/90">
                            Partner
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Company detail items in the white section */}
                <div className="pt-2 sm:pt-0 pb-1">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-5 gap-y-2 text-xs font-medium text-gray-500">
                    {company.location ? (
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#4B9C93]" />
                        <span>{company.location}</span>
                      </span>
                    ) : null}
                    {company.companySize ? (
                      <span className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#4B9C93]" />
                        <span>
                          {company.companySize.toLowerCase().includes("employee")
                            ? company.companySize
                            : /^\d+$/.test(company.companySize.trim())
                            ? `${company.companySize.trim()} employees`
                            : `${company.companySize} employees`}
                        </span>
                      </span>
                    ) : null}
                    {company.establishedYear ? (
                      <span className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#4B9C93]" />
                        <span>Est. {company.establishedYear}</span>
                      </span>
                    ) : null}
                    {websiteHref ? (
                      <a
                        href={websiteHref}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1.5 text-[#4B9C93] hover:underline"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>{company.website.replace(/^https?:\/\//i, "")}</span>
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              {!isEditing && (
                <div className="flex items-center justify-center gap-3 shrink-0">
                  <Link
                    href="/company/applications"
                    className="px-5 py-2.5 rounded-2xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs sm:text-sm font-bold shadow-sm transition-all"
                  >
                    View All Candidates
                  </Link>
                </div>
              )}
            </div>

            {/* Quick Metrics Bar */}
            {!isEditing && (
              <div className="border-t border-gray-100 bg-gray-50/70 grid grid-cols-2 sm:grid-cols-4 divide-x divide-gray-100 py-3.5 px-6">
                {company.stats.map((st, i) => (
                  <div key={i} className="text-center py-1">
                    <p className="text-base sm:text-lg font-extrabold text-gray-900">{st.value}</p>
                    <p className="text-xs text-gray-500 font-medium">{st.label}</p>
                    {st.note && (
                      <p className="text-[10px] text-gray-400 font-normal mt-0.5">{st.note}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Company Profile Completion Progress Card */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-100 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
                  <span>Company Profile Completion</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                      completion.percentage === 100
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-teal-50 text-[#2b8a78] border border-teal-200"
                    }`}
                  >
                    {completion.percentage}% Complete
                  </span>
                </h2>
                <p className="text-xs text-gray-500">
                  {completion.percentage === 100
                    ? "All required profile fields are complete and visible to students."
                    : `Complete ${completion.missing.length} remaining field${completion.missing.length === 1 ? "" : "s"} to reach 100%.`}
                </p>
              </div>
              {completion.percentage < 100 && !isEditing && (
                <button
                  type="button"
                  onClick={handleToggleEdit}
                  className="px-3.5 py-1.5 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Complete Profile
                </button>
              )}
            </div>

            <div className="w-full h-2.5 rounded-full bg-gray-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  completion.percentage === 100 ? "bg-emerald-500" : "bg-[#4B9C93]"
                }`}
                style={{ width: `${completion.percentage}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {completion.checks.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (!item.complete && !isEditing) handleToggleEdit();
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                    item.complete
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 cursor-pointer"
                  }`}
                >
                  {item.complete ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {editSuccess && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Company profile details updated successfully!
            </div>
          )}

          {saveError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          {/* Edit Form Modal/Drawer if editing */}
          {isEditing && (
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#4B9C93]/30 shadow-md">
              <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-[#4B9C93]" />
                Update Organization Profile
              </h3>

              {saveError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                  <span>{saveError}</span>
                </div>
              )}

              {logoError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                  <span>{logoError}</span>
                </div>
              )}

              <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-gray-700">Company Name</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#4B9C93]"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-gray-700">Tagline / Mission</label>
                  <input
                    type="text"
                    value={formData.tagline}
                    onChange={(e) => setFormData({ ...formData, tagline: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#4B9C93]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700">Location</label>
                  <input
                    type="text"
                    value={formData.location}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#4B9C93]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700">Website</label>
                  <input
                    type="url"
                    value={formData.website}
                    onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#4B9C93]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700">
                    Establishment Year <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="number"
                    min="1800"
                    max={new Date().getFullYear()}
                    placeholder="e.g. 2018"
                    value={formData.establishedYear || ""}
                    onChange={(e) => {
                      setYearError("");
                      setFormData({ ...formData, establishedYear: e.target.value });
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#4B9C93]"
                  />
                  {yearError && (
                    <p className="text-xs text-rose-600 font-medium mt-1">{yearError}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700">
                    Contact / Recruitment Email <span className="text-gray-400 font-normal">(Public)</span>
                  </label>
                  <input
                    type="email"
                    placeholder={company.email || "recruitment@company.com"}
                    value={formData.contactEmail}
                    onChange={(e) => setFormData({ ...formData, contactEmail: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#4B9C93]"
                  />
                  <p className="text-[11px] text-gray-400">
                    Shown on your public profile. Leave blank to fall back to your login email.
                  </p>
                </div>
                <div className="space-y-2 sm:col-span-2 rounded-2xl border border-gray-200 bg-gray-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-gray-700">Account Login Email</p>
                      <p className="text-xs text-gray-500">{company.email || "Not set"}</p>
                    </div>
                    {!emailChangeOpen && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmailChangeOpen(true);
                          setEmailChangeStep("request");
                          setEmailChangeError("");
                          setEmailChangeSuccess("");
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[#4B9C93]/40 bg-white text-[#4B9C93] hover:bg-[#E6F7F3] text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Change Login Email
                      </button>
                    )}
                  </div>

                  {emailChangeSuccess && (
                    <p className="text-xs text-emerald-700 font-medium">{emailChangeSuccess}</p>
                  )}
                  {emailChangeError && (
                    <p className="text-xs text-rose-600 font-medium">{emailChangeError}</p>
                  )}

                  {emailChangeOpen && emailChangeStep === "request" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <input
                        type="email"
                        placeholder="New login email"
                        value={newLoginEmail}
                        onChange={(e) => setNewLoginEmail(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-sm focus:outline-none focus:border-[#4B9C93]"
                      />
                      <input
                        type="password"
                        placeholder="Current password"
                        value={currentPasswordForEmail}
                        onChange={(e) => setCurrentPasswordForEmail(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-sm focus:outline-none focus:border-[#4B9C93]"
                      />
                      <div className="sm:col-span-2 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={resetEmailChangeState}
                          disabled={emailChangePending}
                          className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleRequestEmailChange}
                          disabled={emailChangePending}
                          className="px-4 py-1.5 rounded-lg bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {emailChangePending ? "Sending..." : "Send Verification Code"}
                        </button>
                      </div>
                    </div>
                  )}

                  {emailChangeOpen && emailChangeStep === "verify" && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="Enter 6-digit code"
                        value={emailChangeOtp}
                        onChange={(e) => setEmailChangeOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        className="flex-1 px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-sm tracking-widest focus:outline-none focus:border-[#4B9C93]"
                      />
                      <div className="flex gap-2 justify-end">
                        <button
                          type="button"
                          onClick={resetEmailChangeState}
                          disabled={emailChangePending}
                          className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmEmailChange}
                          disabled={emailChangePending}
                          className="px-4 py-1.5 rounded-lg bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {emailChangePending ? "Verifying..." : "Confirm Email Change"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-gray-700">Contact Phone</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#4B9C93]"
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <label className="text-xs font-semibold text-gray-700">
                    Employee Count <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>

                  <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-gray-700">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="employeeCountType"
                        value="range"
                        checked={employeeCountType === "range"}
                        onChange={() => {
                          setEmployeeCountType("range");
                          setExactCount("");
                          setCompanySizeError("");
                          setFormData((prev) => ({ ...prev, companySize: selectedRange }));
                        }}
                        className="w-4 h-4 text-[#4B9C93] focus:ring-[#4B9C93] accent-[#4B9C93]"
                      />
                      <span>Choose a range</span>
                    </label>

                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="employeeCountType"
                        value="exact"
                        checked={employeeCountType === "exact"}
                        onChange={() => {
                          setEmployeeCountType("exact");
                          setSelectedRange("");
                          setCompanySizeError("");
                          setFormData((prev) => ({ ...prev, companySize: exactCount }));
                        }}
                        className="w-4 h-4 text-[#4B9C93] focus:ring-[#4B9C93] accent-[#4B9C93]"
                      />
                      <span>Enter exact count</span>
                    </label>

                    {(selectedRange || exactCount) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRange("");
                          setExactCount("");
                          setCompanySizeError("");
                          setFormData((prev) => ({ ...prev, companySize: "" }));
                        }}
                        className="text-[11px] text-gray-500 hover:text-gray-800 underline cursor-pointer ml-auto"
                      >
                        Clear employee count
                      </button>
                    )}
                  </div>

                  {employeeCountType === "range" ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-1">
                      {EMPLOYEE_RANGES.map((range) => (
                        <button
                          key={range}
                          type="button"
                          onClick={() => {
                            const nextVal = selectedRange === range ? "" : range;
                            setSelectedRange(nextVal);
                            setCompanySizeError("");
                            setFormData((prev) => ({ ...prev, companySize: nextVal }));
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer text-center ${
                            selectedRange === range
                              ? "bg-[#E6F7F3] border-[#4B9C93] text-[#0D9488] shadow-xs"
                              : "bg-white border-gray-200 text-gray-700 hover:bg-gray-50"
                          }`}
                        >
                          {range}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="pt-1">
                      <input
                        type="number"
                        min="1"
                        step="1"
                        placeholder="e.g. 42"
                        value={exactCount}
                        onChange={(e) => {
                          const val = e.target.value;
                          setExactCount(val);
                          if (val === "") {
                            setCompanySizeError("");
                            setFormData((prev) => ({ ...prev, companySize: "" }));
                          } else {
                            const num = Number(val);
                            if (!Number.isInteger(num) || num <= 0) {
                              setCompanySizeError("Exact employee count must be a whole number greater than zero.");
                            } else {
                              setCompanySizeError("");
                              setFormData((prev) => ({ ...prev, companySize: String(num) }));
                            }
                          }
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#4B9C93]"
                      />
                      {companySizeError && (
                        <p className="text-xs text-rose-600 font-medium mt-1">{companySizeError}</p>
                      )}
                    </div>
                  )}
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-gray-700">About Company</label>
                  <textarea
                    rows={4}
                    value={formData.about}
                    onChange={(e) => setFormData({ ...formData, about: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#4B9C93]"
                  />
                </div>
                <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || logoUploading}
                    className="px-6 py-2 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] disabled:opacity-60 text-white text-xs font-bold shadow-sm cursor-pointer"
                  >
                    {saving ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Navigation Tabs */}
          <div className="flex items-center gap-2 border-b border-gray-200 overflow-x-auto pb-1">
            {[
              { id: "overview", label: "Overview & Culture" },
              { id: "postings", label: `Active Openings (${company.activeJobs.length})` },
              { id: "perks", label: "Perks & Mentorship" },
              { id: "awards", label: "Certifications & Awards" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-[#4B9C93] text-white shadow-xs"
                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab 1: Overview */}
          {activeTab === "overview" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-sm space-y-4">
                  <h3 className="text-lg font-bold text-gray-900">About Our Company</h3>
                  {company.about ? (
                    <p className="text-gray-600 text-sm leading-relaxed whitespace-pre-line">
                      {company.about}
                    </p>
                  ) : (
                    <p className="text-xs text-gray-400">
                      No company description added yet. Click &quot;Edit Profile&quot; to share your story with candidates.
                    </p>
                  )}
                </div>

                <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-sm space-y-4">
                  <h3 className="text-lg font-bold text-gray-900">Primary Technology Stack</h3>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {company.techStack.length === 0 ? (
                      <p className="text-xs text-gray-400">No technology stack specified yet.</p>
                    ) : (
                      company.techStack.map((tech, idx) => (
                        <span
                          key={idx}
                          className="px-3.5 py-1.5 rounded-xl bg-[#E6F7F3] text-[#0D9488] font-bold text-xs border border-[#0D9488]/20"
                        >
                          {tech}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-6">
                <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-4">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-gray-400">
                    Contact & Hiring Team
                  </h3>
                  <div className="space-y-3 text-xs sm:text-sm text-gray-700">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Mail className="w-4 h-4 text-[#4B9C93] shrink-0" />
                      {company.contactEmail || company.email ? (
                        <a href={`mailto:${company.contactEmail || company.email}`} className="hover:underline truncate">
                          {company.contactEmail || company.email}
                        </a>
                      ) : (
                        <span className="text-gray-400">Contact via portal</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Phone className="w-4 h-4 text-[#4B9C93] shrink-0" />
                      <span className="truncate">{company.phone || "Not specified"}</span>
                    </div>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Globe className="w-4 h-4 text-[#4B9C93] shrink-0" />
                      {websiteHref ? (
                        <a
                          href={websiteHref}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline truncate text-[#4B9C93]"
                        >
                          {company.website}
                        </a>
                      ) : (
                        <span className="text-gray-400">No website provided</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-gradient-to-br from-[#E6F7F3] to-teal-50 rounded-3xl p-6 border border-[#4B9C93]/20 space-y-3">
                  <div className="w-9 h-9 rounded-xl bg-[#4B9C93] text-white flex items-center justify-center">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-gray-900 text-sm">Need Help Hiring?</h4>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Our campus relations team can connect your job postings directly with top engineering colleges across India.
                  </p>
                  <Link
                    href="/help"
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#4B9C93] hover:underline"
                  >
                    Contact Partner Support <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Postings */}
          {activeTab === "postings" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-gray-900">Current Open Internships</h3>
                <Link
                  href="/company/dashboard"
                  className="px-4 py-2 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-bold transition-all"
                >
                  Post Another Role
                </Link>
              </div>

              {company.activeJobs.length === 0 ? (
                <div className="py-12 bg-white rounded-3xl border border-gray-100 text-center text-xs text-gray-400">
                  No active job openings posted yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {company.activeJobs.map((job) => (
                    <div
                      key={job.id}
                      className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm flex flex-col justify-between hover:border-[#4B9C93]/40 transition-all"
                    >
                      <div className="space-y-2">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E6F7F3] text-[#0D9488]">
                          {job.type}
                        </span>
                        <h4 className="font-extrabold text-base text-gray-900">{job.title}</h4>
                        <p className="text-xs text-gray-500">{job.location} · {job.duration}</p>
                        <p className="text-xs font-bold text-[#4B9C93] pt-1">{job.stipend}</p>
                      </div>

                      <div className="mt-5 pt-4 border-t border-gray-100 flex items-center justify-between">
                        <span className="text-xs text-gray-500 font-medium">
                          <strong className="text-gray-900">{job.applicants}</strong> applicants
                        </span>
                        <Link
                          href={`/company/applications?role=${encodeURIComponent(job.title)}`}
                          className="text-xs font-bold text-[#4B9C93] hover:underline flex items-center gap-1"
                        >
                          Manage <ArrowRight className="w-3 h-3" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Perks */}
          {activeTab === "perks" && (
            <div>
              {company.perks.length === 0 ? (
                <div className="py-12 bg-white rounded-3xl border border-gray-100 text-center text-xs text-gray-400">
                  No company perks or benefits listed yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {company.perks.map((perk, i) => (
                    <div
                      key={i}
                      className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-2.5"
                    >
                      <div className="w-10 h-10 rounded-2xl bg-[#E6F7F3] text-[#0D9488] flex items-center justify-center font-bold">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <h4 className="font-bold text-gray-900 text-sm">{perk.title}</h4>
                      <p className="text-xs text-gray-600 leading-relaxed">{perk.desc}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Awards */}
          {activeTab === "awards" && (
            <div>
              {company.awards.length === 0 ? (
                <div className="py-12 bg-white rounded-3xl border border-gray-100 text-center text-xs text-gray-400">
                  No institutional awards or certifications added yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {company.awards.map((award, i) => (
                    <div
                      key={i}
                      className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm space-y-2.5"
                    >
                      <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                        <Award className="w-5 h-5" />
                      </div>
                      <h4 className="font-bold text-gray-900 text-sm">{award.name}</h4>
                      <p className="text-xs text-gray-500">Issued by {award.issuer} ({award.year})</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
