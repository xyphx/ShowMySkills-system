"use client";

const DEFAULT_GOOGLE_CLIENT_ID =
  "151749810186-rh96r1afb7q99c4be02uje6hbl7ck79m.apps.googleusercontent.com";

let gsiLoadPromise = null;

export function getGoogleClientId() {
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID;
}

export function loadGoogleIdentityScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google sign-in is only available in the browser."));
  }

  if (window.google?.accounts?.oauth2) {
    return Promise.resolve(window.google);
  }

  if (gsiLoadPromise) {
    return gsiLoadPromise;
  }

  gsiLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(window.google), { once: true });
      existing.addEventListener(
        "error",
        () => {
          gsiLoadPromise = null;
          reject(new Error("Failed to load Google Sign-In script."));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.oauth2) {
        resolve(window.google);
      } else {
        gsiLoadPromise = null;
        reject(new Error("Google Sign-In failed to initialize."));
      }
    };
    script.onerror = () => {
      gsiLoadPromise = null;
      reject(new Error("Unable to reach Google Sign-In. Please check your connection."));
    };
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

export async function requestGoogleAccessToken() {
  const google = await loadGoogleIdentityScript();
  const clientId = getGoogleClientId();

  return new Promise((resolve, reject) => {
    const tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "openid email profile",
      callback: (response) => {
        if (response?.error) {
          reject(
            new Error(
              response.error === "access_denied"
                ? "Google sign-in was cancelled."
                : response.error_description || "Google sign-in failed."
            )
          );
          return;
        }
        if (!response?.access_token) {
          reject(new Error("Google did not return an access token."));
          return;
        }
        resolve(response.access_token);
      },
      error_callback: (err) => {
        const message =
          err?.type === "popup_closed"
            ? "Google sign-in popup was closed."
            : err?.type === "popup_failed_to_open"
              ? "Popup was blocked by the browser. Please allow popups and try again."
              : "Google sign-in could not be completed.";
        reject(new Error(message));
      },
    });

    tokenClient.requestAccessToken({ prompt: "select_account" });
  });
}
