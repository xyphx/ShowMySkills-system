"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, GraduationCap, Building2, Megaphone, ShieldCheck } from "lucide-react";
import { authService } from "@/services/apiClient";
import { getUserDashboardPath, getUserRole } from "@/hooks/useAuth";
import { markLoginVerificationReminderPending } from "@/features/verification/verificationUtils.mjs";
import { sanitizeReturnPath } from "@/features/internships/guestDecisions.mjs";
import GoogleContinue from "@/features/auth/GoogleContinue";

const roleConfigs = {
  student: {
    title: "Student  Log In",
    tagline: "Show your skills. Discover your\nopportunities.",
    emailLabel: "Email Address",
    emailPlaceholder: "name@xyphx.com",
    dashboardRoute: "/student/internships",
  },
  company: {
    title: "Company Log In",
    tagline: "Find the talent that brings your\nnext big idea to life.",
    emailLabel: "Office Email Address",
    emailPlaceholder: "company@xyphx.com",
    dashboardRoute: "/company/dashboard",
  },
  ambassador: {
    title: "Campus Ambassador Log In",
    tagline: "Use your existing Student account credentials to access the Campus Ambassador portal.",
    emailLabel: "Email Address",
    emailPlaceholder: "name@xyphx.com",
    dashboardRoute: "/ambassador/launchpad",
  },
  admin: {
    title: "Admin Log In",
    tagline: "Use your existing Student account credentials to access the Admin portal.",
    emailLabel: "Email Address",
    emailPlaceholder: "admin@xyphx.com",
    dashboardRoute: "/admin/dashboard",
  },
};

const roleSelectorItems = [
  ["student", "Student", GraduationCap],
  ["company", "Company", Building2],
  ["ambassador", "Ambassador", Megaphone],
  ["admin", "Admin", ShieldCheck],
];

function maybeQueueStudentVerificationReminder(userData) {
  if (!userData || getUserRole(userData) !== "student") return;
  const verificationStatus = userData.studentVerificationStatus;
  const isApprovedStudent =
    verificationStatus === "approved" ||
    (!verificationStatus && Boolean(userData.collegeIdVerified));
  if (!isApprovedStudent) {
    markLoginVerificationReminderPending(
      typeof sessionStorage !== "undefined" ? sessionStorage : null
    );
  }
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialRole = searchParams.get("role") || "student";
  
  const [activeRole, setActiveRole] = useState(
    Object.hasOwn(roleConfigs, initialRole) ? initialRole : "student"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isHydrated, setIsHydrated] = useState(false);
  const [isCompactRoleSelector, setIsCompactRoleSelector] = useState(false);
  const [hoveredRole, setHoveredRole] = useState(null);
  const [focusedRole, setFocusedRole] = useState(null);
  const submittingRef = useRef(false);
  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);
  const roleSwitcherRef = useRef(null);
  const measureRowRef = useRef(null);
  const roleTabRefs = useRef([]);
  const lastPointerTypeRef = useRef("mouse");

  useEffect(() => {
    setIsHydrated(true);
    // Preserve values typed or autofilled while SSR HTML was hydrating
    const preHydrationEmail = emailInputRef.current?.value;
    const preHydrationPassword = passwordInputRef.current?.value;
    if (preHydrationEmail) {
      setEmail((prev) => prev || preHydrationEmail);
    }
    if (preHydrationPassword) {
      setPassword((prev) => prev || preHydrationPassword);
    }
  }, []);

  useEffect(() => {
    const element = roleSwitcherRef.current;
    const measureRow = measureRowRef.current;
    if (!element || !measureRow) return;

    let frameId = null;
    const updateLayout = () => {
      const availableWidth = element.clientWidth;
      const requiredWidth = Math.max(
        measureRow.scrollWidth,
        Math.ceil(measureRow.getBoundingClientRect().width)
      );
      if (availableWidth > 0 && requiredWidth > 0) {
        const compact = requiredWidth > availableWidth;
        setIsCompactRoleSelector(compact);
        if (!compact) {
          setHoveredRole(null);
          setFocusedRole(null);
        }
      }
    };

    const scheduleUpdate = () => {
      updateLayout();
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        window.cancelAnimationFrame(frameId);
        frameId = window.requestAnimationFrame(updateLayout);
      }
    };

    scheduleUpdate();
    window.addEventListener("resize", scheduleUpdate);

    let observer;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(scheduleUpdate);
      observer.observe(element);
      observer.observe(measureRow);
    }

    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(scheduleUpdate).catch(() => {});
    }

    return () => {
      window.removeEventListener("resize", scheduleUpdate);
      if (observer) observer.disconnect();
      if (frameId !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, []);

  const config = roleConfigs[activeRole];
  const expandedCompactRole = hoveredRole || focusedRole || activeRole;

  const handleRoleChange = (role) => {
    setActiveRole(role);
    setError("");
    setFocusedRole((prev) => (prev === role ? prev : null));
    if (lastPointerTypeRef.current === "touch") {
      setHoveredRole(null);
    }
  };

  const handleRoleKeyDown = (e, index) => {
    const count = roleSelectorItems.length;
    let nextIndex = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIndex = (index + 1) % count;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIndex = (index - 1 + count) % count;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = count - 1;
    }
    if (nextIndex !== null) {
      e.preventDefault();
      lastPointerTypeRef.current = "keyboard";
      const [nextRole] = roleSelectorItems[nextIndex];
      setFocusedRole(nextRole);
      roleTabRefs.current[nextIndex]?.focus();
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (submittingRef.current || loading) return;
    submittingRef.current = true;

    setError("");
    setLoading(true);

    const normalizedEmail = (email || emailInputRef.current?.value || "").trim().toLowerCase();
    const submittedPassword = password || passwordInputRef.current?.value || "";

    try {
      const res = await authService.login(normalizedEmail, submittedPassword, activeRole);
      maybeQueueStudentVerificationReminder(res?.data);
      const targetRoute = getUserDashboardPath(res?.data) || config.dashboardRoute;
      const safeReturnTo = sanitizeReturnPath(searchParams.get("returnTo"));
      const apply = searchParams.get("apply");
      router.push(activeRole === "student" && ["admin","ambassador"].includes(apply) ? "/signup?role=" + apply : (safeReturnTo || targetRoute));
    } catch (err) {
      // Keep browser/network details out of the user-facing form. They are
      // still useful to developers while diagnosing a failed request.
      console.error("Login request failed:", err);

      const status = err?.status || err?.data?.statusCode;
      const rawMsg = err?.data?.message || err?.message || "";
      const lowerMsg = String(rawMsg).toLowerCase();

      if (
        status === 403 ||
        err?.data?.code === "ROLE_MISMATCH" ||
        lowerMsg.includes("not registered as") ||
        lowerMsg.includes("account type")
      ) {
        setError(rawMsg || "This account is not registered for this account type. Choose the correct account type.");
      } else if (
        status === 401 ||
        status === 400 ||
        lowerMsg.includes("invalid") ||
        lowerMsg.includes("incorrect") ||
        lowerMsg.includes("password") ||
        lowerMsg.includes("credential")
      ) {
        setError("Email or password is incorrect.");
      } else if (
        status === 429 ||
        lowerMsg.includes("too many") ||
        lowerMsg.includes("rate limit")
      ) {
        setError("Too many login attempts. Please try again in a moment.");
      } else {
        // Friendly message for server, connection, database, or socket problems
        setError("We couldn’t sign you in right now. Please try again in a moment.");
      }
      submittingRef.current = false;
      setLoading(false);
    }
  };


  return (
    <div className="w-full max-w-[1240px] bg-[#4B9C93] relative flex flex-col lg:flex-row items-center justify-between gap-8 lg:gap-12">
      {/* ──── Left Side: Illustration Only (hidden on mobile, larger on laptop/desktop) ──── */}
      <div className="hidden lg:flex lg:w-[480px] xl:w-[540px] items-center justify-center z-10 py-1">
        <img
          src="/auth-illustration.png"
          alt="ShowMySkills portfolio and career growth illustration"
          className="w-full max-w-[480px] xl:max-w-[540px] h-auto max-h-[520px] xl:max-h-[560px] object-contain"
        />
      </div>

      {/* ──── Right Side: Floating White Form Card ──── */}
      <div className="w-full lg:w-[620px] sm:min-h-[540px] lg:min-h-[560px] rounded-[28px] sm:rounded-[36px] bg-white shadow-[16px_20px_50px_rgba(0,0,0,0.18)] px-5 py-3.5 sm:p-7 lg:px-9 lg:py-7 relative flex flex-col z-20">
        {/* Top Header Row with Role Switcher */}
        <div
          ref={roleSwitcherRef}
          className="relative mb-2.5 sm:mb-3 flex w-full flex-col items-center sm:items-start gap-1.5"
        >
          {/* Off-flow width probe matching full-label pill dimensions */}
          <div
            ref={measureRowRef}
            aria-hidden="true"
            className="pointer-events-none invisible absolute left-0 top-0 inline-flex items-center gap-1 bg-gray-100/80 p-1 rounded-full text-xs font-semibold whitespace-nowrap"
          >
            {roleSelectorItems.map(([roleKey, label]) => (
              <span
                key={roleKey}
                className="inline-flex items-center justify-center px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-full whitespace-nowrap"
              >
                {label}
              </span>
            ))}
          </div>

          {/* One row of role labels whenever they fit; expanding active/hovered/focused compact icons otherwise */}
          <div
            role="tablist"
            aria-label="Select account role"
            onPointerLeave={(e) => {
              if (e.pointerType !== "touch") setHoveredRole(null);
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) {
                setFocusedRole(null);
              }
            }}
            className={
              isCompactRoleSelector
                ? "flex items-center gap-1 w-full bg-gray-100/80 p-1 rounded-full text-xs font-semibold"
                : "inline-flex items-center gap-1 max-w-full bg-gray-100/80 p-1 rounded-full text-xs font-semibold"
            }
          >
            {roleSelectorItems.map(([roleKey, label, Icon], index) => {
              const isSelected = activeRole === roleKey;
              const isExpanded = isCompactRoleSelector && expandedCompactRole === roleKey;

              return (
                <button
                  key={roleKey}
                  ref={(el) => {
                    roleTabRefs.current[index] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={label}
                  title={label}
                  onPointerDown={(e) => {
                    lastPointerTypeRef.current = e.pointerType || "mouse";
                  }}
                  onPointerEnter={(e) => {
                    if (isCompactRoleSelector && e.pointerType !== "touch") {
                      lastPointerTypeRef.current = e.pointerType || "mouse";
                      setHoveredRole(roleKey);
                    }
                  }}
                  onFocus={() => {
                    if (isCompactRoleSelector && lastPointerTypeRef.current !== "touch") {
                      setFocusedRole(roleKey);
                    }
                  }}
                  onKeyDown={(e) => handleRoleKeyDown(e, index)}
                  onClick={() => handleRoleChange(roleKey)}
                  className={
                    isCompactRoleSelector
                      ? `relative h-[36px] shrink-0 basis-[38px] inline-flex items-center justify-center rounded-full text-center whitespace-nowrap overflow-hidden transition-[flex-grow,background-color,color,box-shadow] duration-200 ease-in-out cursor-pointer ${
                          isExpanded ? "grow px-2.5" : "grow-0 px-1"
                        } ${
                          isSelected
                            ? "bg-[#4B9C93] text-white shadow-xs font-bold"
                            : isExpanded
                            ? "bg-white text-gray-900 shadow-xs ring-1 ring-[#4B9C93]/35 font-semibold"
                            : "text-gray-600 hover:text-gray-900"
                        }`
                      : `relative inline-flex items-center justify-center px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-full text-center whitespace-nowrap transition-all cursor-pointer ${
                          isSelected
                            ? "bg-[#4B9C93] text-white shadow-xs font-bold"
                            : "text-gray-600 hover:text-gray-900"
                        }`
                  }
                >
                  {isCompactRoleSelector ? (
                    <>
                      <Icon
                        className={`w-4 h-4 shrink-0 transition-opacity duration-150 ${
                          isExpanded
                            ? "opacity-0 scale-75 absolute pointer-events-none"
                            : "opacity-100 scale-100"
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        aria-hidden={!isExpanded}
                        className={`whitespace-nowrap text-xs transition-opacity duration-200 ${
                          isExpanded
                            ? "opacity-100 delay-75"
                            : "opacity-0 w-0 overflow-hidden pointer-events-none"
                        }`}
                      >
                        {label}
                      </span>
                    </>
                  ) : (
                    <span className="whitespace-nowrap">{label}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Card Title & Subtitle */}
        <div className="text-center mb-2.5 sm:mb-4">
          <h2 className="text-2xl sm:text-[32px] font-bold text-gray-900 leading-tight">
            Log In
          </h2>
          <p className="text-xs sm:text-base text-[#4A5565]/80 font-medium mt-0.5 sm:mt-1">
            Welcome back to ShowMySkills
          </p>
        </div>



        {/* Form Inputs Grid */}
        <form onSubmit={handleLogin} className="space-y-2.5 sm:space-y-4">

          {/* Field 2: Email */}
          <div className="space-y-1 sm:space-y-1.5">
            <label className="block text-xs sm:text-sm font-semibold text-[#1F2937]">
              {config.emailLabel}
            </label>
            <div className="flex items-center h-[42px] sm:h-[44px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
              <svg className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M14.6672 4.66704L8.67268 8.48465C8.46926 8.60278 8.23821 8.66501 8.00296 8.66501C7.76772 8.66501 7.53666 8.60278 7.33324 8.48465L1.33276 4.66704M14.6672 4.66704V4.00044C14.6672 3.26413 14.0702 2.66724 13.3337 2.66724H2.6662C1.92977 2.66724 1.33276 3.26413 1.33276 4.00044V4.66704M14.6672 4.66704V11.9996C14.6672 12.7359 14.0702 13.3328 13.3337 13.3328H2.6662C1.92977 13.3328 1.33276 12.7359 1.33276 11.9996V4.66704" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <input
                ref={emailInputRef}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={config.emailPlaceholder}
                className="w-full bg-transparent pl-2.5 text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
              />
            </div>
          </div>

          {/* Field 3: Password */}
          <div className="space-y-1 sm:space-y-1.5">
            <label className="block text-xs sm:text-sm font-semibold text-[#1F2937]">
              Password
            </label>
            <div className="flex items-center h-[42px] sm:h-[44px] px-3.5 rounded-lg border border-[#DADADA] bg-[#F9FAFB] focus-within:border-[#4B9C93] focus-within:bg-white transition-all">
              <svg className="w-4 h-4 text-[#4A5565] shrink-0 opacity-80" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M4.66667 7.33324V4.66636C4.66667 3.78224 5.01786 2.93432 5.64298 2.30915C6.2681 1.68398 7.11595 1.33276 8 1.33276C8.88406 1.33276 9.7319 1.68398 10.357 2.30915C10.9821 2.93432 11.3333 3.78224 11.3333 4.66636V7.33324M4.66667 7.33324H3.33333C2.59695 7.33324 2 7.93025 2 8.66668V13.3337C2 14.0702 2.59695 14.6672 3.33333 14.6672H12.6667C13.403 14.6672 14 14.0702 14 13.3337V8.66668C14 7.93025 13.403 7.33324 12.6667 7.33324H11.3333M4.66667 7.33324H11.3333" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <input
                ref={passwordInputRef}
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-transparent pl-2.5 pr-2 text-sm text-[#1F2937] placeholder:text-[#4A5565]/80 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                title={showPassword ? "Hide password" : "Show password"}
                className="p-1 rounded-md text-[#4A5565] hover:text-[#1F2937] focus:outline-none focus:ring-1 focus:ring-[#4B9C93] shrink-0 transition-colors cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {/* Forgot Password Link */}
            <div className="flex justify-end pt-0.5 sm:pt-1">
              <Link
                href="/forgot-password"
                className="text-xs sm:text-sm font-medium text-[#A10C00] hover:underline cursor-pointer"
              >
                Forgot Password?
              </Link>
            </div>
          </div>

          {error && <p className="text-xs text-red-500 font-medium">{error}</p>}

          {/* Submit Log In Button */}
          <div className="pt-1 sm:pt-2">
            <button
              type={isHydrated ? "submit" : "button"}
              disabled={loading || !isHydrated}
              id="login-submit-btn"
              className="w-full h-[44px] sm:h-[46px] rounded-xl bg-[#009689] hover:bg-[#007e73] active:scale-[0.99] text-white font-bold text-base shadow-sm transition-all cursor-pointer flex items-center justify-center disabled:opacity-70"
            >
              {loading ? "Logging In..." : "Log In"}
            </button>
          </div>
        </form>

        {/* Google SSO across all portals */}
        <div className="sm:min-h-[96px] flex flex-col justify-center">
          <div className="relative my-2.5 sm:my-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#D1D5DC]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-[#6A7282] font-normal">
                Or continue with
              </span>
            </div>
          </div>

          <GoogleContinue
            key={activeRole}
            role={activeRole}
            disabled={loading}
            onAuthenticated={(user) => {
              const safeReturnTo = sanitizeReturnPath(searchParams.get("returnTo"));
              router.push(safeReturnTo || getUserDashboardPath(user) || config.dashboardRoute);
            }}
          />
        </div>

        {/* Bottom Toggle Link to Signup / Role Application */}
        <div className="text-center mt-auto pt-2.5 sm:pt-4 space-y-0.5 sm:space-y-1">
          {["student", "company"].includes(activeRole) ? (
            <>
              <p className="text-xs text-[#6A7282]">
                New to ShowMySkills? Create your {activeRole === "company" ? "Company" : "Student"} account in seconds.
              </p>
              <Link
                href={`/signup?role=${activeRole}`}
                className="inline-block text-sm text-[#009689] hover:underline"
              >
                Don’t have an account? <span className="font-bold">Sign Up</span>
              </Link>
            </>
          ) : (
            <Link
              href="/student/roles"
              className="inline-block text-sm font-semibold text-[#009689] hover:underline"
            >
              {activeRole === "admin" ? "Apply for Admin Access" : "Apply for Campus Ambassador Access"}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="text-[#4B9C93] font-bold p-8">Loading...</div>}>
      <LoginFormContent />
    </Suspense>
  );
}
