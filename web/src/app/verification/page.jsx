"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Lock,
  PauseCircle,
  ShieldCheck,
  Upload,
  XCircle,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import { authService, verificationService } from "@/services/apiClient";
import {
  canStudentSubmitVerification,
  getVerificationStatusMeta,
  parseValidGraduationYear,
  validateStudentIdFile,
} from "@/features/verification/verificationUtils.mjs";

const STATUS_BADGE_STYLES = {
  not_submitted: "bg-slate-100 text-slate-700 border-slate-200",
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  on_hold: "bg-orange-50 text-orange-800 border-orange-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function VerificationPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [statusInfo, setStatusInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [institution, setInstitution] = useState("");
  const [department, setDepartment] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState("");
  const [loadingDoc, setLoadingDoc] = useState(false);
  const fileInputRef = useRef(null);

  const loadVerificationState = useCallback(async () => {
    const [currentUser, verStatusRes] = await Promise.all([
      authService.getCurrentUser().catch(() => null),
      verificationService.getMyStatus().catch(() => null),
    ]);

    if (currentUser) {
      setUser(currentUser);
      setInstitution((prev) => prev || currentUser.college || "");
      setDepartment((prev) => prev || currentUser.branch || currentUser.course || "");
      setGraduationYear((prev) =>
        prev || (currentUser.graduationYear ? String(currentUser.graduationYear) : "")
      );
    }

    if (verStatusRes?.success && verStatusRes.data) {
      setStatusInfo(verStatusRes.data);
      const latest = verStatusRes.data.latestRequest;
      if (latest) {
        setInstitution((prev) => prev || latest.institution || "");
        setDepartment((prev) => prev || latest.department || "");
        if (latest.graduationYear) {
          setGraduationYear((prev) => prev || String(latest.graduationYear));
        }
      }
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    loadVerificationState()
      .catch((err) => {
        if (mounted) setError(err?.message || "Failed to load verification details.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [loadVerificationState]);

  useEffect(() => {
    return () => {
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    };
  }, [previewObjectUrl]);

  const status =
    statusInfo?.status ||
    user?.studentVerificationStatus ||
    (user?.collegeIdVerified ? "approved" : "not_submitted");
  const latestRequest = statusInfo?.latestRequest || null;
  const eligibility = statusInfo?.eligibility || user?.studentEligibility || null;
  const canResubmit =
    statusInfo?.canResubmit ?? canStudentSubmitVerification(status, latestRequest);
  const isGradYearLocked = Boolean(user?.graduationYearVerified || user?.collegeIdVerified);
  const statusMeta = getVerificationStatusMeta(status);

  const handleFileSelected = (file) => {
    setError("");
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const validation = validateStudentIdFile(file);
    if (!validation.valid) {
      setError(validation.error);
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleInspectOwnDocument = async (requestId) => {
    if (!requestId || loadingDoc) return;
    setLoadingDoc(true);
    setError("");
    try {
      const blob = await verificationService.fetchDocumentBlob(requestId);
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
      const nextUrl = URL.createObjectURL(blob);
      setPreviewObjectUrl(nextUrl);
    } catch (err) {
      setError(err?.message || "Unable to load your verification document preview.");
    } finally {
      setLoadingDoc(false);
    }
  };

  const handleSubmitVerification = async (event) => {
    event.preventDefault();
    setError("");
    setSuccessMsg("");

    if (!canResubmit) {
      setError("A verification request cannot be modified in its current status.");
      return;
    }

    if (selectedFile) {
      const check = validateStudentIdFile(selectedFile);
      if (!check.valid) {
        setError(check.error);
        return;
      }
    } else if (!latestRequest?.hasDocument && !user?.hasCollegeIdDocument) {
      setError("Please attach a photo or PDF scan of your student ID card.");
      return;
    }

    const parsedYear = parseValidGraduationYear(graduationYear);
    if (graduationYear && parsedYear === null) {
      setError("Enter a valid four-digit graduation year (1900-2200).");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("type", "College ID Document");
      formData.append("institution", institution.trim());
      formData.append("department", department.trim());
      if (!isGradYearLocked && parsedYear !== null) {
        formData.append("graduationYear", String(parsedYear));
      }
      formData.append("notes", notes.trim());
      if (selectedFile) {
        formData.append("file", selectedFile);
      }

      const response = await verificationService.submit(formData);
      if (!response?.success) {
        throw new Error(response?.message || "Verification submission failed.");
      }

      setSelectedFile(null);
      setNotes("");
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
        setPreviewObjectUrl("");
      }
      setSuccessMsg("Your student ID verification request has been submitted for admin review.");
      await loadVerificationState();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("user-updated"));
      }
    } catch (err) {
      setError(err?.message || "Could not submit your verification request.");
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusIcon = () => {
    if (status === "approved") return <CheckCircle2 className="w-5 h-5 text-emerald-600" />;
    if (status === "pending") return <Clock className="w-5 h-5 text-amber-600" />;
    if (status === "on_hold") return <PauseCircle className="w-5 h-5 text-orange-600" />;
    if (status === "rejected") return <XCircle className="w-5 h-5 text-rose-600" />;
    return <ShieldCheck className="w-5 h-5 text-slate-600" />;
  };

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen">
        <DashboardHeader
          title="Verification Centre"
          subtitle="Verify your student identity card to unlock full internship discovery and applications"
        />

        <main className="flex-1 px-4 sm:px-8 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => router.push("/profile")}
                className="text-xs sm:text-sm font-semibold text-[#4B9C93] hover:text-[#3d867e] cursor-pointer"
              >
                ← Back to Profile
              </button>
              <Link
                href="/student/internships"
                className="text-xs sm:text-sm font-semibold text-gray-600 hover:text-gray-900"
              >
                Browse Internships
              </Link>
            </div>

            {error && (
              <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {eligibility?.graduationExpired && (
              <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-900 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 text-amber-700 mt-0.5" />
                <div>
                  <p className="font-bold">Graduation Eligibility Ended</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    {eligibility.blockMessage}
                  </p>
                  <Link
                    href="/help"
                    className="mt-2 inline-block text-xs font-bold text-amber-900 underline"
                  >
                    Contact Support / Request Admin Review
                  </Link>
                </div>
              </div>
            )}

            {loading ? (
              <div className="space-y-4">
                <div className="h-32 bg-white rounded-2xl animate-pulse border border-gray-100" />
                <div className="h-64 bg-white rounded-2xl animate-pulse border border-gray-100" />
              </div>
            ) : !user ? (
              <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-sm text-gray-600">
                Please sign in to submit and track your student verification.
              </div>
            ) : (
              <>
                {/* Current Verification Status Card */}
                <section
                  data-testid="student-verification-status-card"
                  className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-xl bg-slate-50 border border-gray-100 flex items-center justify-center shrink-0">
                        {renderStatusIcon()}
                      </div>
                      <div>
                        <h2 className="text-lg font-bold text-gray-900">
                          Student Identity Status
                        </h2>
                        <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
                          {statusMeta.description}
                        </p>
                      </div>
                    </div>

                    <span
                      data-testid="verification-status-badge"
                      className={`inline-flex items-center w-fit px-3.5 py-1.5 rounded-full text-xs font-bold border ${
                        STATUS_BADGE_STYLES[status] || STATUS_BADGE_STYLES.not_submitted
                      }`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  {latestRequest && (
                    <div className="rounded-xl bg-gray-50 border border-gray-100 p-4 space-y-2 text-xs text-gray-600">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Submitted document:{" "}
                          <strong className="text-gray-900">{latestRequest.docName || "Student ID"}</strong>
                        </span>
                        {latestRequest.hasDocument && (
                          <button
                            type="button"
                            onClick={() => handleInspectOwnDocument(latestRequest.id)}
                            disabled={loadingDoc}
                            className="inline-flex items-center gap-1.5 font-semibold text-[#4B9C93] hover:underline cursor-pointer disabled:opacity-50"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{loadingDoc ? "Loading..." : "Preview submitted ID"}</span>
                          </button>
                        )}
                      </div>

                      {latestRequest.confirmedGraduationYear || user.graduationYear ? (
                        <div className="flex items-center gap-2">
                          <span>
                            Graduation Year:{" "}
                            <strong className="text-gray-900">
                              {latestRequest.confirmedGraduationYear || user.graduationYear}
                            </strong>
                          </span>
                          {isGradYearLocked && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <Lock className="w-3 h-3" /> Admin Verified
                            </span>
                          )}
                        </div>
                      ) : null}

                      {latestRequest.holdReason && (
                        <p className="text-orange-800 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
                          <strong>Hold reason:</strong> {latestRequest.holdReason}
                        </p>
                      )}
                      {latestRequest.rejectionReason && (
                        <p className="text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                          <strong>Feedback / Changes requested:</strong> {latestRequest.rejectionReason}
                        </p>
                      )}
                    </div>
                  )}

                  {previewObjectUrl && (
                    <div className="rounded-xl border border-gray-200 bg-slate-900 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-300">
                        <span className="font-semibold">Submitted Student ID Preview</span>
                        <a
                          href={previewObjectUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#99F6E4] underline"
                        >
                          Open in new tab
                        </a>
                      </div>
                      {latestRequest?.docMimeType === "application/pdf" ? (
                        <iframe
                          src={previewObjectUrl}
                          title="Submitted student ID PDF"
                          className="w-full h-72 rounded-lg bg-white"
                        />
                      ) : (
                        <img
                          src={previewObjectUrl}
                          alt="Submitted student ID card"
                          className="max-h-72 mx-auto rounded-lg object-contain"
                        />
                      )}
                    </div>
                  )}
                </section>

                {/* Submission / Resubmission Form */}
                {canResubmit && (
                  <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
                    <h3 className="text-base font-bold text-gray-900">
                      {latestRequest ? "Resubmit Student ID Verification" : "Submit Student ID Card"}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1 mb-5">
                      Upload a clear photo (JPEG, PNG, WebP) or PDF scan of your official college ID card (max 5 MB). ID documents remain strictly private to you and administrators.
                    </p>

                    <form onSubmit={handleSubmitVerification} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="verify-institution" className="block text-xs font-semibold text-gray-700 mb-1.5">
                            College / University
                          </label>
                          <input
                            id="verify-institution"
                            type="text"
                            maxLength={160}
                            value={institution}
                            onChange={(e) => setInstitution(e.target.value)}
                            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-900 focus:border-[#4B9C93] focus:outline-none"
                            placeholder="e.g. National Institute of Technology"
                          />
                        </div>

                        <div>
                          <label htmlFor="verify-department" className="block text-xs font-semibold text-gray-700 mb-1.5">
                            Department / Branch
                          </label>
                          <input
                            id="verify-department"
                            type="text"
                            maxLength={120}
                            value={department}
                            onChange={(e) => setDepartment(e.target.value)}
                            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-900 focus:border-[#4B9C93] focus:outline-none"
                            placeholder="e.g. Computer Science"
                          />
                        </div>

                        <div>
                          <label htmlFor="verify-grad-year" className="block text-xs font-semibold text-gray-700 mb-1.5">
                            Graduation Year
                          </label>
                          <input
                            id="verify-grad-year"
                            type="number"
                            min="1900"
                            max="2200"
                            disabled={isGradYearLocked}
                            value={graduationYear}
                            onChange={(e) => setGraduationYear(e.target.value)}
                            className={`w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-900 focus:border-[#4B9C93] focus:outline-none ${
                              isGradYearLocked ? "bg-gray-100 text-gray-500 cursor-not-allowed" : ""
                            }`}
                            placeholder="e.g. 2027"
                          />
                          {isGradYearLocked && (
                            <p className="mt-1 text-[11px] text-emerald-700 font-medium">
                              Verified by administrator and locked.
                            </p>
                          )}
                        </div>

                        <div>
                          <label htmlFor="verify-notes" className="block text-xs font-semibold text-gray-700 mb-1.5">
                            Notes for Reviewer (Optional)
                          </label>
                          <input
                            id="verify-notes"
                            type="text"
                            maxLength={400}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-900 focus:border-[#4B9C93] focus:outline-none"
                            placeholder="e.g. Valid through May 2027"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="student-id-upload-input" className="block text-xs font-semibold text-gray-700 mb-1.5">
                          Student ID Card (JPEG, PNG, WebP, or PDF, up to 5 MB)
                        </label>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50/70 p-4">
                          <input
                            ref={fileInputRef}
                            id="student-id-upload-input"
                            data-testid="student-id-upload-input"
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
                            className="sr-only"
                          />
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-white border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-50 cursor-pointer shrink-0 shadow-2xs"
                          >
                            <Upload className="w-4 h-4 text-[#4B9C93]" />
                            <span>{selectedFile ? "Replace ID file" : "Choose ID card file"}</span>
                          </button>
                          <div className="min-w-0 flex-1 text-xs text-gray-600 truncate">
                            {selectedFile ? (
                              <span className="font-semibold text-emerald-700 inline-flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5 shrink-0" />
                                {selectedFile.name}
                              </span>
                            ) : latestRequest?.hasDocument ? (
                              "Leave blank to keep existing uploaded document, or attach a new file."
                            ) : (
                              "No file selected yet."
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end pt-2">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="inline-flex items-center gap-2 rounded-full bg-[#4B9C93] hover:bg-[#3d867e] px-6 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>
                            {submitting
                              ? "Submitting..."
                              : latestRequest
                              ? "Resubmit Verification"
                              : "Submit Verification Request"}
                          </span>
                        </button>
                      </div>
                    </form>
                  </section>
                )}

                {/* Verification Audit Timeline */}
                {Array.isArray(latestRequest?.auditHistory) && latestRequest.auditHistory.length > 0 && (
                  <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
                    <h3 className="text-sm font-bold text-gray-900 mb-3">
                      Verification History
                    </h3>
                    <div className="space-y-2.5">
                      {[...latestRequest.auditHistory].reverse().map((entry, idx) => (
                        <div
                          key={`${entry.action}-${idx}`}
                          className="flex items-start justify-between gap-3 rounded-xl bg-gray-50 border border-gray-100 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-gray-900 capitalize">
                              {String(entry.action || "").replace(/_/g, " ")}
                            </p>
                            {entry.note && <p className="text-gray-600 mt-0.5">{entry.note}</p>}
                          </div>
                          <span className="text-[11px] text-gray-400 whitespace-nowrap">
                            {entry.timestamp ? new Date(entry.timestamp).toLocaleDateString() : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
