"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, GraduationCap, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import {
  PROFILE_EDIT_ROUTE,
  PROFILE_REMINDER_MESSAGE,
  dismissStudentProfileReminder,
  isStudentProfileReminderDismissed,
  shouldShowStudentProfileReminder,
} from "@/features/auth/authFlowUtils.mjs";

export default function StudentProfileReminderBanner() {
  const { user, authResolved, hasSession } = useAuth();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!user) return;
    setDismissed(isStudentProfileReminderDismissed(user));
  }, [user]);

  if (!hasSession || !authResolved || !shouldShowStudentProfileReminder(user, { dismissed })) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    dismissStudentProfileReminder(user);
  };

  return (
    <section
      id="student-profile-reminder-banner"
      role="region"
      aria-label="Profile completion reminder"
      className="w-full max-w-3xl mx-auto mb-3 bg-white border border-[#4B9C93]/35 rounded-2xl px-4 py-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0"
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-[#E6F7F3] text-[#2B8A7E] flex items-center justify-center shrink-0">
          <GraduationCap className="w-4.5 h-4.5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-semibold text-gray-900 leading-snug">
            {PROFILE_REMINDER_MESSAGE}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Add your college details, graduation year, resume, and links whenever you are ready.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <Link
          id="complete-profile-btn"
          href={PROFILE_EDIT_ROUTE}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-xs font-bold transition-colors shadow-2xs whitespace-nowrap"
        >
          <span>Complete profile</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
        <button
          id="dismiss-profile-reminder-btn"
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss profile reminder"
          title="Dismiss"
          className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
