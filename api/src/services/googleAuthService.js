import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { userService } from './userService.js';

export const GOOGLE_OAUTH_COOKIE_NAME = 'sms_google_oauth';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_JWKS_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

const ALLOWED_GOOGLE_ROLES = ['student', 'company', 'college'];
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const HANDOFF_CODE_TTL_MS = 2 * 60 * 1000; // 2 minutes replay window
const JWKS_DEFAULT_TTL_MS = 60 * 60 * 1000; // 1 hour

const PLACEHOLDER_VALUES = new Set([
  '',
  'your_google_client_id',
  'your_google_client_secret',
  'replace_me',
  'changeme',
  'placeholder',
]);

// Single-use token registry (prevents OAuth state & handoff code replay)
const consumedJtis = new Map();

// Cached Google JWKS keys keyed by URL
let jwksCache = {
  keys: null,
  expiresAt: 0,
};

function createOAuthError(
  message,
  { statusCode = 400, code = 'GOOGLE_OAUTH_ERROR', exposeMessage = true } = {}
) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  err.exposeMessage = exposeMessage;
  return err;
}

function getGoogleOAuthSigningKey() {
  const baseSecret =
    process.env.JWT_SECRET || 'dev_secret_key_showmyskills_2026';
  return crypto
    .createHash('sha256')
    .update(`${baseSecret}::showmyskills_google_oauth_v1`)
    .digest('hex');
}

function normalizeNonPlaceholder(val) {
  const trimmed = typeof val === 'string' ? val.trim() : '';
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) {
    return null;
  }
  return trimmed;
}

function getDefaultFrontendOrigin() {
  const envClientUrl = process.env.CLIENT_URL?.trim();
  if (envClientUrl) {
    try {
      return new URL(envClientUrl).origin;
    } catch {
      // Fall through to safe default
    }
  }
  return process.env.NODE_ENV === 'production'
    ? 'https://showmyskills.xyphx.com'
    : 'http://localhost:3000';
}

export function resolveSafeClientOrigin(requestedOrigin) {
  const fallbackOrigin = getDefaultFrontendOrigin();
  if (!requestedOrigin || typeof requestedOrigin !== 'string') {
    return fallbackOrigin;
  }

  let parsed;
  try {
    parsed = new URL(requestedOrigin.trim());
  } catch {
    return fallbackOrigin;
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return fallbackOrigin;
  }

  const candidateOrigin = parsed.origin;
  const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowlist = new Set([
    fallbackOrigin,
    'https://showmyskills.xyphx.com',
    ...configuredOrigins,
  ]);

  if (process.env.NODE_ENV !== 'production') {
    allowlist.add('http://localhost:3000');
    allowlist.add('http://127.0.0.1:3000');
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return candidateOrigin;
    }
  }

  return allowlist.has(candidateOrigin) ? candidateOrigin : fallbackOrigin;
}

export function getGoogleOAuthConfig() {
  const isProd = process.env.NODE_ENV === 'production';
  const clientId = normalizeNonPlaceholder(process.env.GOOGLE_CLIENT_ID);
  const clientSecret = normalizeNonPlaceholder(process.env.GOOGLE_CLIENT_SECRET);

  if (!clientId || !clientSecret) {
    throw createOAuthError(
      'Google sign-in is not configured in this environment. Please use email and password.',
      { statusCode: 503, code: 'GOOGLE_OAUTH_NOT_CONFIGURED' }
    );
  }

  const configuredRedirect = process.env.GOOGLE_REDIRECT_URI?.trim();
  const defaultApiBase = isProd
    ? 'https://showmyskills.xyphx.com/api'
    : 'http://localhost:5000/api';
  const apiBase = (process.env.API_BASE_URL || defaultApiBase)
    .trim()
    .replace(/\/$/, '');
  const redirectUri =
    configuredRedirect || `${apiBase}/auth/google/callback`;

  let parsedRedirect;
  try {
    parsedRedirect = new URL(redirectUri);
  } catch {
    throw createOAuthError(
      'Google sign-in redirect URI configuration is invalid.',
      { statusCode: 503, code: 'GOOGLE_OAUTH_INVALID_CONFIG' }
    );
  }

  if (!['http:', 'https:'].includes(parsedRedirect.protocol)) {
    throw createOAuthError(
      'Google sign-in redirect URI protocol is invalid.',
      { statusCode: 503, code: 'GOOGLE_OAUTH_INVALID_CONFIG' }
    );
  }

  if (isProd && parsedRedirect.protocol !== 'https:') {
    throw createOAuthError(
      'Google sign-in redirect URI must use HTTPS in production.',
      { statusCode: 503, code: 'GOOGLE_OAUTH_INVALID_CONFIG' }
    );
  }

  return {
    clientId,
    clientSecret,
    redirectUri: parsedRedirect.toString(),
  };
}

export function isGoogleOAuthConfigured() {
  try {
    getGoogleOAuthConfig();
    return { configured: true };
  } catch (err) {
    return {
      configured: false,
      code: err.code || 'GOOGLE_OAUTH_NOT_CONFIGURED',
      message: err.message,
    };
  }
}

export function parseCookies(cookieHeader = '') {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return cookies;
  }

  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const name = pair.slice(0, idx).trim();
    const rawVal = pair.slice(idx + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(rawVal);
    } catch {
      cookies[name] = rawVal;
    }
  }
  return cookies;
}

function consumeSingleUseJti(jti, ttlMs) {
  const now = Date.now();
  for (const [key, expiresAt] of consumedJtis.entries()) {
    if (expiresAt <= now) {
      consumedJtis.delete(key);
    }
  }

  if (!jti || consumedJtis.has(jti)) {
    return false;
  }

  consumedJtis.set(jti, now + ttlMs);
  return true;
}

function timingSafeEqualStr(a, b) {
  const strA = String(a ?? '');
  const strB = String(b ?? '');
  const bufA = Buffer.from(strA, 'utf8');
  const bufB = Buffer.from(strB, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

async function fetchGoogleJwks({ forceRefresh = false, fetchImpl = globalThis.fetch } = {}) {
  const now = Date.now();
  if (!forceRefresh && jwksCache.keys && jwksCache.expiresAt > now) {
    return jwksCache.keys;
  }

  const res = await fetchImpl(GOOGLE_JWKS_ENDPOINT, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!res || !res.ok) {
    throw createOAuthError('Unable to verify Google security keys. Please try again.', {
      statusCode: 502,
      code: 'GOOGLE_JWKS_FETCH_FAILED',
    });
  }

  const data = await res.json();
  if (!data || !Array.isArray(data.keys) || data.keys.length === 0) {
    throw createOAuthError('Invalid security key response from Google.', {
      statusCode: 502,
      code: 'GOOGLE_JWKS_INVALID',
    });
  }

  let ttlMs = JWKS_DEFAULT_TTL_MS;
  const cacheControl =
    typeof res.headers?.get === 'function' ? res.headers.get('cache-control') : '';
  const maxAgeMatch = String(cacheControl || '').match(/max-age=(\d+)/i);
  if (maxAgeMatch) {
    const seconds = Number(maxAgeMatch[1]);
    if (Number.isFinite(seconds) && seconds > 0) {
      ttlMs = seconds * 1000;
    }
  }

  jwksCache = {
    keys: data.keys,
    expiresAt: now + ttlMs,
  };

  return data.keys;
}

export function resetGoogleJwksCacheForTesting() {
  jwksCache = { keys: null, expiresAt: 0 };
  consumedJtis.clear();
}

export async function verifyGoogleIdToken(
  idToken,
  { clientId, expectedNonce = null, fetchImpl = globalThis.fetch, jwksOverride = null } = {}
) {
  if (!idToken || typeof idToken !== 'string') {
    throw createOAuthError('Missing Google identity token.', {
      statusCode: 401,
      code: 'GOOGLE_ID_TOKEN_MISSING',
    });
  }

  const decodedComplete = jwt.decode(idToken, { complete: true });
  if (!decodedComplete || !decodedComplete.header || !decodedComplete.payload) {
    throw createOAuthError('Malformed Google identity token.', {
      statusCode: 401,
      code: 'GOOGLE_ID_TOKEN_INVALID',
    });
  }

  const { alg, kid } = decodedComplete.header;
  if (alg !== 'RS256' || !kid) {
    throw createOAuthError('Unsupported Google identity token algorithm or key.', {
      statusCode: 401,
      code: 'GOOGLE_ID_TOKEN_INVALID',
    });
  }

  const keys = jwksOverride || (await fetchGoogleJwks({ fetchImpl }));
  let jwk = keys.find((k) => k.kid === kid && k.kty === 'RSA');

  if (!jwk && !jwksOverride) {
    const refreshedKeys = await fetchGoogleJwks({ forceRefresh: true, fetchImpl });
    jwk = refreshedKeys.find((k) => k.kid === kid && k.kty === 'RSA');
  }

  if (!jwk) {
    throw createOAuthError('Unable to match Google signing key.', {
      statusCode: 401,
      code: 'GOOGLE_KEY_NOT_FOUND',
    });
  }

  let publicKey;
  try {
    publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  } catch {
    throw createOAuthError('Invalid Google public signing key.', {
      statusCode: 401,
      code: 'GOOGLE_KEY_INVALID',
    });
  }

  let payload;
  try {
    payload = jwt.verify(idToken, publicKey, {
      algorithms: ['RS256'],
      issuer: GOOGLE_ISSUERS,
      audience: clientId,
    });
  } catch (err) {
    throw createOAuthError('Google identity token verification failed or expired.', {
      statusCode: 401,
      code: 'GOOGLE_ID_TOKEN_VERIFICATION_FAILED',
    });
  }

  if (expectedNonce) {
    if (!payload.nonce || !timingSafeEqualStr(payload.nonce, expectedNonce)) {
      throw createOAuthError('Google sign-in nonce mismatch.', {
        statusCode: 401,
        code: 'GOOGLE_NONCE_MISMATCH',
      });
    }
  }

  if (!payload.sub || typeof payload.sub !== 'string') {
    throw createOAuthError('Google identity token is missing subject identifier.', {
      statusCode: 401,
      code: 'GOOGLE_SUB_MISSING',
    });
  }

  if (
    payload.email_verified !== true ||
    typeof payload.email !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email.trim())
  ) {
    throw createOAuthError('Your Google account does not have a verified email address.', {
      statusCode: 401,
      code: 'GOOGLE_EMAIL_NOT_VERIFIED',
    });
  }

  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: true,
    name: typeof payload.name === 'string' ? payload.name.trim() : '',
    givenName: typeof payload.given_name === 'string' ? payload.given_name.trim() : '',
    familyName: typeof payload.family_name === 'string' ? payload.family_name.trim() : '',
  };
}

async function exchangeCodeWithGoogle({ code, codeVerifier, config, fetchImpl = globalThis.fetch }) {
  const params = new URLSearchParams({
    code: String(code),
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: codeVerifier,
  });

  let response;
  try {
    response = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: params.toString(),
    });
  } catch {
    throw createOAuthError('Unable to reach Google authentication servers. Please try again.', {
      statusCode: 502,
      code: 'GOOGLE_TOKEN_NETWORK_ERROR',
    });
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || !data?.id_token) {
    throw createOAuthError('Google authentication could not be completed. Please try again.', {
      statusCode: 401,
      code: 'GOOGLE_TOKEN_EXCHANGE_FAILED',
    });
  }

  return data;
}

export const googleAuthService = {
  getConfigStatus: () => isGoogleOAuthConfigured(),

  startOAuthFlow: ({ role = 'student', intent = 'login', clientOrigin = null } = {}) => {
    const normalizedRole = String(role || 'student').trim().toLowerCase();
    if (normalizedRole === 'admin') {
      throw createOAuthError(
        'Google sign-in is not allowed for Administrator accounts. Please sign in with your admin email and password.',
        { statusCode: 403, code: 'GOOGLE_ADMIN_FORBIDDEN' }
      );
    }

    if (!ALLOWED_GOOGLE_ROLES.includes(normalizedRole)) {
      throw createOAuthError('Unsupported account role for Google sign-in.', {
        statusCode: 400,
        code: 'UNSUPPORTED_ROLE',
      });
    }

    const config = getGoogleOAuthConfig();
    const normalizedIntent = intent === 'signup' ? 'signup' : 'login';
    const safeOrigin = resolveSafeClientOrigin(clientOrigin);

    const jti = crypto.randomBytes(32).toString('hex');
    const nonce = crypto.randomBytes(24).toString('base64url');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');

    const signingKey = getGoogleOAuthSigningKey();

    const stateToken = jwt.sign(
      {
        typ: 'google_state',
        jti,
        nonce,
        role: normalizedRole,
        intent: normalizedIntent,
        returnOrigin: safeOrigin,
      },
      signingKey,
      { expiresIn: '10m' }
    );

    const cookieToken = jwt.sign(
      {
        typ: 'google_cookie',
        jti,
        codeVerifier,
      },
      signingKey,
      { expiresIn: '10m' }
    );

    const authParams = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: stateToken,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });

    return {
      authUrl: `${GOOGLE_AUTH_ENDPOINT}?${authParams.toString()}`,
      cookieToken,
      role: normalizedRole,
      intent: normalizedIntent,
      returnOrigin: safeOrigin,
    };
  },

  handleCallback: async ({
    query = {},
    cookieHeader = '',
    fetchImpl = globalThis.fetch,
    jwksOverride = null,
  } = {}) => {
    const signingKey = getGoogleOAuthSigningKey();
    const cookies = parseCookies(cookieHeader);
    const cookieToken = cookies[GOOGLE_OAUTH_COOKIE_NAME];

    let fallbackOrigin = resolveSafeClientOrigin(null);
    let fallbackPath = '/login';
    let fallbackRole = 'student';

    const buildErrorRedirect = (message, roleOverride = null) => {
      const targetRole = ALLOWED_GOOGLE_ROLES.includes(roleOverride || fallbackRole)
        ? roleOverride || fallbackRole
        : 'student';
      const url = new URL(`${fallbackOrigin}${fallbackPath}`);
      url.searchParams.set('role', targetRole);
      url.searchParams.set('googleError', message);
      return url.toString();
    };

    let statePayload = null;
    if (query.state && typeof query.state === 'string') {
      try {
        const verifiedState = jwt.verify(query.state, signingKey);
        if (verifiedState?.typ === 'google_state') {
          statePayload = verifiedState;
          fallbackOrigin = resolveSafeClientOrigin(verifiedState.returnOrigin);
          fallbackPath = verifiedState.intent === 'signup' ? '/signup' : '/login';
          if (ALLOWED_GOOGLE_ROLES.includes(verifiedState.role)) {
            fallbackRole = verifiedState.role;
          }
        }
      } catch {
        statePayload = null;
      }
    }

    if (query.error) {
      const msg =
        query.error === 'access_denied'
          ? 'Google sign-in was cancelled.'
          : 'Google sign-in could not be completed. Please try again.';
      return { redirectUrl: buildErrorRedirect(msg) };
    }

    if (!statePayload || !cookieToken) {
      return {
        redirectUrl: buildErrorRedirect(
          'Google sign-in session expired or failed security verification. Please try again.'
        ),
      };
    }

    let cookiePayload = null;
    try {
      const verifiedCookie = jwt.verify(cookieToken, signingKey);
      if (verifiedCookie?.typ === 'google_cookie') {
        cookiePayload = verifiedCookie;
      }
    } catch {
      cookiePayload = null;
    }

    if (
      !cookiePayload ||
      !timingSafeEqualStr(statePayload.jti, cookiePayload.jti) ||
      !cookiePayload.codeVerifier
    ) {
      return {
        redirectUrl: buildErrorRedirect(
          'Google sign-in security verification failed. Please try again.'
        ),
      };
    }

    if (!consumeSingleUseJti(`state:${statePayload.jti}`, OAUTH_STATE_TTL_MS)) {
      return {
        redirectUrl: buildErrorRedirect(
          'This Google sign-in attempt has already been processed. Please try again.'
        ),
      };
    }

    if (!query.code || typeof query.code !== 'string') {
      return {
        redirectUrl: buildErrorRedirect(
          'Missing authorization code from Google. Please try again.'
        ),
      };
    }

    try {
      const config = getGoogleOAuthConfig();
      const tokenData = await exchangeCodeWithGoogle({
        code: query.code,
        codeVerifier: cookiePayload.codeVerifier,
        config,
        fetchImpl,
      });

      const verifiedProfile = await verifyGoogleIdToken(tokenData.id_token, {
        clientId: config.clientId,
        expectedNonce: statePayload.nonce,
        fetchImpl,
        jwksOverride,
      });

      const authenticatedUser = await userService.authenticateWithGoogleProfile({
        googleSub: verifiedProfile.sub,
        email: verifiedProfile.email,
        emailVerified: verifiedProfile.emailVerified,
        name: verifiedProfile.name,
        role: statePayload.role,
        issueTokens: false,
      });

      const handoffJti = crypto.randomBytes(16).toString('hex');
      const handoffCode = jwt.sign(
        {
          typ: 'google_handoff',
          sub: authenticatedUser.id,
          role: authenticatedUser.role,
          jti: handoffJti,
        },
        signingKey,
        { expiresIn: '60s' }
      );

      const url = new URL(`${fallbackOrigin}${fallbackPath}`);
      url.searchParams.set('role', authenticatedUser.role);
      url.searchParams.set('googleCode', handoffCode);
      return { redirectUrl: url.toString() };
    } catch (err) {
      const safeMsg = err?.exposeMessage
        ? err.message
        : 'Unable to complete Google sign-in. Please try again.';
      return {
        redirectUrl: buildErrorRedirect(safeMsg),
      };
    }
  },

  exchangeHandoffCode: async (code) => {
    if (!code || typeof code !== 'string') {
      throw createOAuthError('Google sign-in exchange code is required.', {
        statusCode: 400,
        code: 'GOOGLE_CODE_MISSING',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(code.trim(), getGoogleOAuthSigningKey());
    } catch {
      throw createOAuthError('Google sign-in session expired. Please try again.', {
        statusCode: 401,
        code: 'GOOGLE_HANDOFF_EXPIRED',
      });
    }

    if (decoded?.typ !== 'google_handoff' || !decoded?.sub || !decoded?.jti) {
      throw createOAuthError('Invalid Google sign-in exchange code.', {
        statusCode: 401,
        code: 'GOOGLE_HANDOFF_INVALID',
      });
    }

    if (!consumeSingleUseJti(`handoff:${decoded.jti}`, HANDOFF_CODE_TTL_MS)) {
      throw createOAuthError('This Google sign-in session has already been used. Please sign in again.', {
        statusCode: 401,
        code: 'GOOGLE_HANDOFF_REPLAYED',
      });
    }

    return userService.issueSessionForGoogleUserId(decoded.sub);
  },
};
