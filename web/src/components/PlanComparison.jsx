"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Sparkles } from "lucide-react";
import { planService, DEFAULT_PLANS } from "@/services/apiClient";
import { useAuth, getUserRole } from "@/hooks/useAuth";

export default function PlanComparison({ role = "student", currentPlan }) {
  const { user } = useAuth();
  const [plans, setPlans] = useState(() => DEFAULT_PLANS[role] || DEFAULT_PLANS.student);
  const [loading, setLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState("");

  const resolvedRole = role || getUserRole(user) || "student";
  const dashboardHref =
    resolvedRole === "company"
      ? "/company/dashboard"
      : resolvedRole === "admin"
      ? "/admin/dashboard"
      : "/student/internships";

  const activePlanKey = String(currentPlan || user?.plan || "free").toLowerCase();

  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    planService
      .getPlans(resolvedRole)
      .then((data) => {
        if (isMounted && Array.isArray(data) && data.length > 0) {
          setPlans(data);
        }
      })
      .catch(() => {
        // Fallback to static defaults already set in initial state
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [resolvedRole]);

  const handleUpgradeClick = (planName) => {
    setToastMessage(
      `${planName} Plan is currently in preview. All ShowMySkills features are 100% free during beta!`
    );
    setTimeout(() => {
      setToastMessage("");
    }, 3500);
  };

  const userInitial = user?.name ? user.name.charAt(0).toUpperCase() : "U";

  return (
    <div className="min-h-screen lg:h-screen lg:max-h-screen bg-[#FAFCFC] text-[#202631] flex flex-col justify-between overflow-x-hidden lg:overflow-hidden selection:bg-[#E6F7F3] selection:text-[#3D867E]">
      {/* ──── Top Navigation Bar matching design reference ──── */}
      <header className="w-full bg-white border-b border-gray-100 py-3.5 px-4 sm:px-8 shrink-0">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          {/* Brand Logo & Name */}
          <Link
            href={dashboardHref}
            className="flex items-center gap-2.5 group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93]"
          >
            <img
              src="/logo.png"
              alt="ShowMySkills Logo"
              className="h-7 sm:h-8 w-auto object-contain transition-transform duration-150 group-hover:scale-105"
            />
            <span className="text-lg sm:text-xl font-bold text-gray-900 tracking-tight">
              ShowMySkills
            </span>
          </Link>

          {/* Right Action & User Avatar */}
          <div className="flex items-center gap-3 sm:gap-4">
            <Link
              href={dashboardHref}
              id="back-to-dashboard-btn"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-gray-600 hover:text-gray-900 transition-colors py-1 px-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to dashboard</span>
            </Link>

            {/* Profile Avatar Indicator */}
            <div
              className="w-8 h-8 rounded-full bg-[#0C4E44] text-white flex items-center justify-center font-bold text-xs select-none shadow-xs"
              title={user?.name || "User Profile"}
            >
              {userInitial}
            </div>
          </div>
        </div>
      </header>

      {/* ──── Toast Notification for Informational Actions ──── */}
      {toastMessage && (
        <div className="fixed top-16 right-4 sm:right-8 z-50 max-w-sm bg-gray-900 text-white text-xs sm:text-sm rounded-2xl p-4 shadow-xl flex items-center gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
          <Sparkles className="w-4 h-4 text-[#4B9C93] shrink-0" />
          <p className="flex-1 leading-snug">{toastMessage}</p>
        </div>
      )}

      {/* ──── Main Content: Sized to comfortably fit in a single screen on desktop ──── */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col justify-center min-h-0">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 items-stretch">
          {plans.map((plan) => {
            const planKey = (plan.planKey || "").toLowerCase();
            const planName = planKey === "pro" ? "Premium" : plan.name;
            const actionLabel = plan.buttonText?.replace(/\bPro\b/gi, "Premium");
            const isCurrentPlan = planKey === activePlanKey;
            const hasPopularInAudience = plans.some((p) => Boolean(p.isPopular));
            const isPopular = Boolean(plan.isPopular) || (!hasPopularInAudience && planKey === "pro");
            const isPlus = planKey === "plus";

            const formattedPrice = plan.price
              ? plan.price.startsWith("₹")
                ? plan.price
                : `₹${plan.price}`
              : "₹___";

            return (
              <div
                key={plan._id || plan.planKey}
                data-testid={`plan-card-${plan.planKey}`}
                className={`relative bg-white rounded-3xl p-6 sm:p-7 flex flex-col justify-between border transition-all duration-200 overflow-hidden ${
                  isCurrentPlan
                    ? "border-[#4B9C93] ring-1 ring-[#4B9C93]/30 shadow-sm"
                    : isPopular
                    ? "border-gray-200 shadow-md hover:shadow-lg"
                    : "border-gray-100 shadow-sm hover:shadow-md"
                }`}
              >
                {/* Refined thin teal accent bar with clean rounded top corners for popular tier */}
                {isPopular && (
                  <div
                    data-testid="pro-top-accent"
                    className="absolute top-0 inset-x-0 h-[3px] bg-[#3D867E]"
                  />
                )}

                <div>
                  {/* Card Header: Plan Name + Badge */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
                      {planName}
                    </h3>
                    {isCurrentPlan ? (
                      <span
                        data-testid="current-plan-badge"
                        className="px-3 py-1 rounded-full text-xs font-semibold bg-[#E6F7F3] text-[#2D7A70] border border-[#4B9C93]/30"
                      >
                        Your current plan
                      </span>
                    ) : plan.badge ? (
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-semibold ${
                          isPopular
                            ? "bg-[#B3EFE6] text-[#0F5A51]"
                            : isPlus
                            ? "bg-[#E6F7F3] text-[#2D7A70]"
                            : "bg-[#EEF2F6] text-[#475569]"
                        }`}
                      >
                        {plan.badge}
                      </span>
                    ) : null}
                  </div>

                  {/* Price Section */}
                  <div className="flex items-baseline gap-1.5 mb-2">
                    <span className="text-3xl sm:text-4xl font-extrabold text-gray-950 tracking-tight">
                      {formattedPrice}
                    </span>
                    {plan.billingPeriod && (
                      <span className="text-xs sm:text-sm font-medium text-gray-500">
                        {plan.billingPeriod}
                      </span>
                    )}
                  </div>

                  {/* Description */}
                  <p className="text-xs sm:text-sm text-gray-600 leading-relaxed min-h-[38px] mb-4">
                    {plan.description}
                  </p>

                  {/* Features List directly beneath description (matching design reference) */}
                  <div className="space-y-2.5">
                    {plan.features?.map((feature, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2.5 text-xs sm:text-sm leading-snug"
                      >
                        {feature.included ? (
                          <CheckCircle2 className="w-4 h-4 text-[#3D867E] shrink-0 mt-0.5" />
                        ) : (
                          <div className="w-4 flex justify-center shrink-0 mt-0.5 text-gray-300 font-bold text-xs select-none">
                            —
                          </div>
                        )}
                        <span
                          className={
                            feature.included
                              ? "text-gray-700 font-medium"
                              : "text-gray-400 font-normal"
                          }
                        >
                          {feature.text}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Card Action Button pinned to bottom */}
                <div className="mt-6 pt-2">
                  {isCurrentPlan ? (
                    <button
                      type="button"
                      disabled
                      id={`current-plan-btn-${plan.planKey}`}
                      className="w-full py-3 px-4 rounded-xl text-center text-xs sm:text-sm font-semibold bg-[#F0F4F8] text-gray-600 cursor-default border border-transparent shadow-2xs select-none"
                    >
                      Current plan
                    </button>
                  ) : isPopular ? (
                    <button
                      type="button"
                      onClick={() => handleUpgradeClick(planName)}
                      id={`upgrade-btn-${plan.planKey}`}
                      className="w-full py-3 px-4 rounded-xl text-center text-xs sm:text-sm font-semibold bg-[#0F5A51] text-white hover:bg-[#0c4841] active:scale-[0.99] transition-all cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5A51]"
                    >
                      {actionLabel || (planKey === "pro" ? "Upgrade to Premium" : `Upgrade to ${planName}`)}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUpgradeClick(planName)}
                      id={`upgrade-btn-${plan.planKey}`}
                      className="w-full py-3 px-4 rounded-xl text-center text-xs sm:text-sm font-semibold bg-[#A3E5D9] text-[#134E48] hover:bg-[#8ee0d2] active:scale-[0.99] transition-all cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93]"
                    >
                      {actionLabel || `Upgrade to ${planName}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* ──── Below Cards: Support Option ──── */}
        <div className="mt-6 sm:mt-8 text-center shrink-0">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900 tracking-tight mb-1">
            More support for your next step
          </h2>
          <p className="text-xs sm:text-sm text-gray-500">
            Have questions about our plans?{" "}
            <Link
              href="/help"
              className="text-[#3D867E] hover:underline font-semibold"
            >
              Contact our support team →
            </Link>
          </p>
        </div>
      </main>

      {/* ──── Footer ──── */}
      <footer className="w-full py-2.5 text-center text-xs text-gray-400 border-t border-gray-100 shrink-0">
        © {new Date().getFullYear()} ShowMySkills. Open platform for student talent & campus recruiting.
      </footer>
    </div>
  );
}
