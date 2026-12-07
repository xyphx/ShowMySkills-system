"use client";

import { useEffect, useRef } from "react";
import { authService } from "@/services/apiClient";
import {
  getRoleDashboardRoute,
  resolveGoogleCallbackParams,
} from "@/features/auth/authFlowUtils.mjs";

/**
 * Shared hook to finalize Google OAuth handoff on /login and /signup
 * after the Express callback redirects back with ?googleCode= or ?googleError=.
 */
export function useGoogleAuthCallback({
  searchParams,
  router,
  activeRole,
  basePath,
  setError,
  setGoogleLoading,
}) {
  const handledCodeRef = useRef("");
  const handledErrorRef = useRef("");

  useEffect(() => {
    const { googleCode, googleError } = resolveGoogleCallbackParams(searchParams);

    if (googleError && handledErrorRef.current !== googleError) {
      handledErrorRef.current = googleError;
      setError(googleError);
      router.replace(`${basePath}?role=${encodeURIComponent(activeRole)}`);
      return;
    }

    if (!googleCode || handledCodeRef.current === googleCode) {
      return;
    }

    handledCodeRef.current = googleCode;
    let isCancelled = false;
    setGoogleLoading(true);
    setError("");

    authService
      .exchangeGoogleCode(googleCode)
      .then((res) => {
        if (isCancelled) return;
        const resolvedRole = res?.data?.role || res?.data?.user?.role || activeRole;
        if (String(resolvedRole).toLowerCase() === "admin") {
          throw new Error("Google sign-in is not allowed for Administrator accounts.");
        }
        router.replace(getRoleDashboardRoute(resolvedRole));
      })
      .catch((err) => {
        if (isCancelled) return;
        setGoogleLoading(false);
        setError(
          err?.message || "Unable to complete Google sign-in. Please try again."
        );
        router.replace(`${basePath}?role=${encodeURIComponent(activeRole)}`);
      });

    return () => {
      isCancelled = true;
    };
  }, [searchParams, router, activeRole, basePath, setError, setGoogleLoading]);
}
