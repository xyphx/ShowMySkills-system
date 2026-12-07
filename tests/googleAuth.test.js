import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import app from '../api/src/app.js';
import { User } from '../api/src/models/User.js';
import { userService } from '../api/src/services/userService.js';
import {
  googleAuthService,
  GOOGLE_OAUTH_COOKIE_NAME,
  resetGoogleJwksCacheForTesting,
  verifyGoogleIdToken,
} from '../api/src/services/googleAuthService.js';
import {
  buildGoogleOAuthStartUrl,
  getRoleDashboardRoute,
  resolveGoogleCallbackParams,
} from '../web/src/features/auth/authFlowUtils.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function withEnv(overrides, fn) {
  const prev = {};
  for (const [k, v] of Object.entries(overrides)) {
    prev[k] = process.env[k];
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
  }
}

function createEphemeralRsaKeys(kid = 'test-google-key-1') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = publicKey.export({ format: 'jwk' });
  jwk.kid = kid;
  jwk.use = 'sig';
  jwk.alg = 'RS256';
  return { privateKey, jwk, jwks: [jwk] };
}

function createSignedIdToken({
  privateKey,
  kid = 'test-google-key-1',
  clientId = 'google-client-id-123.apps.googleusercontent.com',
  issuer = 'https://accounts.google.com',
  sub = 'google-sub-123456',
  email = 'joel.jacob@example.com',
  email_verified = true,
  name = 'Joel Jacob',
  nonce = 'test-nonce-123',
  expiresIn = '5m',
}) {
  const payload = {
    sub,
    email,
    email_verified,
    ...(name !== undefined ? { name } : {}),
    ...(nonce !== undefined ? { nonce } : {}),
  };
  return jwt.sign(payload, privateKey, {
    algorithm: 'RS256',
    keyid: kid,
    issuer,
    audience: clientId,
    expiresIn,
  });
}

function makeMockUserDoc(overrides) {
  const doc = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Test User',
    email: 'user@example.com',
    phone: '',
    authProvider: 'google',
    googleId: null,
    password: null,
    role: 'student',
    roleTag: 'Regular Student',
    emailVerified: true,
    refreshTokens: [],
    ...overrides,
    save: async function () {
      return this;
    },
    toObject: function () {
      return {
        _id: this._id,
        name: this.name,
        email: this.email,
        phone: this.phone,
        authProvider: this.authProvider,
        googleId: this.googleId,
        password: this.password,
        role: this.role,
        roleTag: this.roleTag,
        emailVerified: this.emailVerified,
        companyProfile: this.companyProfile,
        collegeProfile: this.collegeProfile,
        refreshTokens: this.refreshTokens,
      };
    },
  };
  return doc;
}

// ─────────────────────────────────────────────────────────────
// 1. OAuth Config Validation & Secret Safety
// ─────────────────────────────────────────────────────────────

test('Google OAuth Config: Reports missing credentials cleanly, rejects HTTP redirects in prod, and never exposes secrets', async () => {
  await withEnv(
    {
      NODE_ENV: 'development',
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
    },
    async () => {
      const status = googleAuthService.getConfigStatus();
      assert.strictEqual(status.configured, false);
      assert.strictEqual(status.code, 'GOOGLE_OAUTH_NOT_CONFIGURED');

      assert.throws(
        () => googleAuthService.startOAuthFlow({ role: 'student', intent: 'login' }),
        (err) => err.statusCode === 503 && err.code === 'GOOGLE_OAUTH_NOT_CONFIGURED'
      );

      // HTTP /api/auth/google/status returns 503 with clear error
      const server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/auth/google/status`);
        const body = await res.json();
        assert.strictEqual(res.status, 503);
        assert.strictEqual(body.success, false);
        assert.strictEqual(body.data.configured, false);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    }
  );

  // Rejects placeholder values and non-HTTPS redirect URIs in production
  await withEnv(
    {
      NODE_ENV: 'production',
      GOOGLE_CLIENT_ID: 'real-client-id.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'super-secret-value-never-leak',
      GOOGLE_REDIRECT_URI: 'http://showmyskills.xyphx.com/api/auth/google/callback',
    },
    () => {
      const status = googleAuthService.getConfigStatus();
      assert.strictEqual(status.configured, false);
      assert.strictEqual(status.code, 'GOOGLE_OAUTH_INVALID_CONFIG');
      assert.strictEqual(
        status.message.includes('super-secret-value-never-leak'),
        false
      );
    }
  );
});

// ─────────────────────────────────────────────────────────────
// 2. Google ID Token Cryptographic Verification
// ─────────────────────────────────────────────────────────────

test('Google ID Token Verification: Enforces RS256 signature, issuer, audience, expiry, nonce, sub, and email_verified', async () => {
  resetGoogleJwksCacheForTesting();
  const { privateKey, jwks } = createEphemeralRsaKeys('kid-valid');
  const clientId = 'client-id-abc.apps.googleusercontent.com';

  // Valid token
  const validToken = createSignedIdToken({
    privateKey,
    kid: 'kid-valid',
    clientId,
    nonce: 'nonce-xyz',
    name: 'Tara Joshi',
    email: 'Tara.Joshi@gmail.com',
    email_verified: true,
  });

  const verified = await verifyGoogleIdToken(validToken, {
    clientId,
    expectedNonce: 'nonce-xyz',
    jwksOverride: jwks,
  });
  assert.strictEqual(verified.sub, 'google-sub-123456');
  assert.strictEqual(verified.email, 'tara.joshi@gmail.com');
  assert.strictEqual(verified.emailVerified, true);
  assert.strictEqual(verified.name, 'Tara Joshi');

  // Wrong issuer
  await assert.rejects(
    () =>
      verifyGoogleIdToken(
        createSignedIdToken({ privateKey, kid: 'kid-valid', clientId, issuer: 'https://evil.example.com', nonce: 'nonce-xyz' }),
        { clientId, expectedNonce: 'nonce-xyz', jwksOverride: jwks }
      ),
    (err) => err.statusCode === 401 && err.code === 'GOOGLE_ID_TOKEN_VERIFICATION_FAILED'
  );

  // Wrong audience
  await assert.rejects(
    () =>
      verifyGoogleIdToken(
        createSignedIdToken({ privateKey, kid: 'kid-valid', clientId: 'attacker-client-id', nonce: 'nonce-xyz' }),
        { clientId, expectedNonce: 'nonce-xyz', jwksOverride: jwks }
      ),
    (err) => err.statusCode === 401 && err.code === 'GOOGLE_ID_TOKEN_VERIFICATION_FAILED'
  );

  // Expired token
  await assert.rejects(
    () =>
      verifyGoogleIdToken(
        createSignedIdToken({ privateKey, kid: 'kid-valid', clientId, nonce: 'nonce-xyz', expiresIn: '-10s' }),
        { clientId, expectedNonce: 'nonce-xyz', jwksOverride: jwks }
      ),
    (err) => err.statusCode === 401 && err.code === 'GOOGLE_ID_TOKEN_VERIFICATION_FAILED'
  );

  // Nonce mismatch
  await assert.rejects(
    () =>
      verifyGoogleIdToken(
        createSignedIdToken({ privateKey, kid: 'kid-valid', clientId, nonce: 'wrong-nonce' }),
        { clientId, expectedNonce: 'nonce-xyz', jwksOverride: jwks }
      ),
    (err) => err.statusCode === 401 && err.code === 'GOOGLE_NONCE_MISMATCH'
  );

  // Unverified email claim rejected
  await assert.rejects(
    () =>
      verifyGoogleIdToken(
        createSignedIdToken({ privateKey, kid: 'kid-valid', clientId, nonce: 'nonce-xyz', email_verified: false }),
        { clientId, expectedNonce: 'nonce-xyz', jwksOverride: jwks }
      ),
    (err) => err.statusCode === 401 && err.code === 'GOOGLE_EMAIL_NOT_VERIFIED'
  );

  // Invalid signature (signed with wrong private key for valid kid)
  const { privateKey: wrongPrivateKey } = createEphemeralRsaKeys('kid-valid');
  await assert.rejects(
    () =>
      verifyGoogleIdToken(
        createSignedIdToken({ privateKey: wrongPrivateKey, kid: 'kid-valid', clientId, nonce: 'nonce-xyz' }),
        { clientId, expectedNonce: 'nonce-xyz', jwksOverride: jwks }
      ),
    (err) => err.statusCode === 401 && err.code === 'GOOGLE_ID_TOKEN_VERIFICATION_FAILED'
  );
});

// ─────────────────────────────────────────────────────────────
// 3. New & Returning Accounts, Local Protection & Admin Rules
// ─────────────────────────────────────────────────────────────

test('Google Account Rules: Creates new passwordless Google student/company, matches returning Google users, blocks local takeover & admin', async (t) => {
  const origFindOne = User.findOne;
  const origFindById = User.findById;
  const origCreate = User.create;
  const origReadyState = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');

  t.after(() => {
    User.findOne = origFindOne;
    User.findById = origFindById;
    User.create = origCreate;
    if (origReadyState) {
      Object.defineProperty(mongoose.connection, 'readyState', origReadyState);
    }
  });

  Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

  // 1) New Google student creation: password=null, phone='', verified email, trusted name
  let createdPayloads = [];
  User.findOne = async () => null;
  User.create = async (payload) => {
    createdPayloads.push(payload);
    return makeMockUserDoc({ ...payload, _id: new mongoose.Types.ObjectId() });
  };

  const newStudent = await userService.authenticateWithGoogleProfile({
    googleSub: 'sub-student-1',
    email: 'new.student@gmail.com',
    emailVerified: true,
    name: 'Aarav Mehta',
    role: 'student',
  });

  assert.strictEqual(newStudent.role, 'student');
  assert.strictEqual(newStudent.authProvider, 'google');
  assert.strictEqual(newStudent.email, 'new.student@gmail.com');
  assert.strictEqual(newStudent.name, 'Aarav Mehta');
  assert.strictEqual(newStudent.phone, '');
  assert.strictEqual(newStudent.emailVerified, true);
  assert.strictEqual(newStudent.password, undefined);
  assert.ok(newStudent.accessToken);
  assert.ok(newStudent.refreshToken);
  assert.strictEqual(createdPayloads[0].password, null);
  assert.strictEqual(createdPayloads[0].googleId, 'sub-student-1');

  // New Google student when profile name omitted: never derives name from email
  await userService.authenticateWithGoogleProfile({
    googleSub: 'sub-student-noname',
    email: 'joel.jacob@gmail.com',
    emailVerified: true,
    name: '',
    role: 'student',
  });
  assert.strictEqual(createdPayloads[1].name, 'New Student');
  assert.strictEqual(createdPayloads[1].name.toLowerCase().includes('joel'), false);

  // 2) New Google company preserves companyProfile & role rules
  const newCompany = await userService.authenticateWithGoogleProfile({
    googleSub: 'sub-company-1',
    email: 'talent@novacorp.com',
    emailVerified: true,
    name: 'NovaCorp Tech',
    role: 'company',
  });
  assert.strictEqual(newCompany.role, 'company');
  assert.strictEqual(newCompany.companyProfile.companyName, 'NovaCorp Tech');
  assert.ok(newCompany.accessToken);

  // 3) Returning Google user matches cleanly and enforces ROLE_MISMATCH across tabs
  const returningGoogleStudent = makeMockUserDoc({
    email: 'returning@gmail.com',
    name: 'Returning Student',
    authProvider: 'google',
    googleId: 'sub-returning-1',
    role: 'student',
  });
  User.findOne = async (query) => {
    if (query.googleId === 'sub-returning-1' || query.email === 'returning@gmail.com') {
      return returningGoogleStudent;
    }
    return null;
  };

  const loginOk = await userService.authenticateWithGoogleProfile({
    googleSub: 'sub-returning-1',
    email: 'returning@gmail.com',
    emailVerified: true,
    role: 'student',
  });
  assert.strictEqual(loginOk.email, 'returning@gmail.com');
  assert.ok(loginOk.accessToken);

  await assert.rejects(
    () =>
      userService.authenticateWithGoogleProfile({
        googleSub: 'sub-returning-1',
        email: 'returning@gmail.com',
        emailVerified: true,
        role: 'company',
      }),
    (err) => err.statusCode === 403 && err.code === 'ROLE_MISMATCH'
  );

  // 4) Existing unverified local account MUST NOT be silently linked or taken over
  const unverifiedLocalUser = makeMockUserDoc({
    email: 'victim@university.edu',
    authProvider: 'local',
    googleId: null,
    password: 'hashed-password',
    emailVerified: false,
    role: 'student',
  });
  User.findOne = async (query) =>
    query.email === 'victim@university.edu' ? unverifiedLocalUser : null;

  await assert.rejects(
    () =>
      userService.authenticateWithGoogleProfile({
        googleSub: 'sub-attacker-999',
        email: 'victim@university.edu',
        emailVerified: true,
        role: 'student',
      }),
    (err) => err.statusCode === 409 && err.code === 'LOCAL_ACCOUNT_EXISTS'
  );
  assert.strictEqual(unverifiedLocalUser.authProvider, 'local');
  assert.strictEqual(unverifiedLocalUser.googleId, null);

  // Existing verified local account MUST NOT be silently overwritten either
  const verifiedLocalUser = makeMockUserDoc({
    email: 'local.verified@university.edu',
    authProvider: 'local',
    googleId: null,
    password: 'hashed-password',
    emailVerified: true,
    role: 'student',
  });
  User.findOne = async (query) =>
    query.email === 'local.verified@university.edu' ? verifiedLocalUser : null;

  await assert.rejects(
    () =>
      userService.authenticateWithGoogleProfile({
        googleSub: 'sub-other-1',
        email: 'local.verified@university.edu',
        emailVerified: true,
        role: 'student',
      }),
    (err) => err.statusCode === 409 && err.code === 'LOCAL_ACCOUNT_EXISTS'
  );

  // 5) Admin restriction: never grants or creates an admin account
  await assert.rejects(
    () =>
      userService.authenticateWithGoogleProfile({
        googleSub: 'sub-admin-try',
        email: 'rogue@example.com',
        emailVerified: true,
        role: 'admin',
      }),
    (err) => err.statusCode === 403 && err.code === 'GOOGLE_ADMIN_FORBIDDEN'
  );

  const existingAdmin = makeMockUserDoc({
    email: 'boss@showmyskills.com',
    role: 'admin',
    authProvider: 'google',
    googleId: 'sub-admin-existing',
  });
  User.findOne = async (query) =>
    query.email === 'boss@showmyskills.com' || query.googleId === 'sub-admin-existing'
      ? existingAdmin
      : null;

  await assert.rejects(
    () =>
      userService.authenticateWithGoogleProfile({
        googleSub: 'sub-admin-existing',
        email: 'boss@showmyskills.com',
        emailVerified: true,
        role: 'student',
      }),
    (err) => err.statusCode === 403 && err.code === 'GOOGLE_ADMIN_FORBIDDEN'
  );
});

// ─────────────────────────────────────────────────────────────
// 4. Full End-to-End OAuth PKCE Start -> Callback -> Single-Use Exchange
// ─────────────────────────────────────────────────────────────

test('Google OAuth HTTP Flow: Handles state/PKCE/cookie protection, callback exchange, single-use replay guard, and admin block', async (t) => {
  resetGoogleJwksCacheForTesting();
  const { privateKey, jwks } = createEphemeralRsaKeys('kid-e2e');
  const clientId = 'e2e-client.apps.googleusercontent.com';
  const clientSecret = 'e2e-secret-should-stay-server-side';

  const origFindOne = User.findOne;
  const origFindById = User.findById;
  const origCreate = User.create;
  const origFetch = globalThis.fetch;
  const origReadyState = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');

  t.after(() => {
    User.findOne = origFindOne;
    User.findById = origFindById;
    User.create = origCreate;
    globalThis.fetch = origFetch;
    if (origReadyState) {
      Object.defineProperty(mongoose.connection, 'readyState', origReadyState);
    }
  });

  Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

  await withEnv(
    {
      NODE_ENV: 'development',
      GOOGLE_CLIENT_ID: clientId,
      GOOGLE_CLIENT_SECRET: clientSecret,
      GOOGLE_REDIRECT_URI: 'http://localhost:5000/api/auth/google/callback',
      CLIENT_URL: 'http://localhost:3000',
      ALLOWED_ORIGINS: 'http://localhost:3000,http://127.0.0.1:3000',
    },
    async () => {
      const mockDbUser = makeMockUserDoc({
        _id: new mongoose.Types.ObjectId('64f1a2b3c4d5e6f7a8b9c222'),
        name: 'Google Student E2E',
        email: 'e2e.student@gmail.com',
        authProvider: 'google',
        googleId: 'sub-e2e-1',
        role: 'student',
      });
      User.findOne = async () => null;
      User.create = async () => mockDbUser;
      User.findById = async (id) =>
        id?.toString() === mockDbUser._id.toString() ? mockDbUser : null;

      // 1) Admin rejected on /start
      const server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();

      try {
        const adminStartRes = await origFetch(
          `http://127.0.0.1:${port}/api/auth/google/start?role=admin`,
          { redirect: 'manual' }
        );
        assert.strictEqual(adminStartRes.status, 403);

        // 2) Student start rejects untrusted external origin and uses safe CLIENT_URL fallback
        const startRes = await origFetch(
          `http://127.0.0.1:${port}/api/auth/google/start?role=student&intent=signup&origin=https://evil.attacker.com`,
          { redirect: 'manual' }
        );
        assert.strictEqual(startRes.status, 302);
        const location = startRes.headers.get('location');
        assert.ok(location.startsWith('https://accounts.google.com/o/oauth2/v2/auth?'));
        assert.strictEqual(location.includes(clientSecret), false);

        const authUrl = new URL(location);
        const stateToken = authUrl.searchParams.get('state');
        const nonce = authUrl.searchParams.get('nonce');
        assert.strictEqual(authUrl.searchParams.get('code_challenge_method'), 'S256');
        assert.ok(authUrl.searchParams.get('code_challenge'));
        assert.ok(nonce);
        assert.ok(stateToken);

        const setCookie = startRes.headers.get('set-cookie') || '';
        assert.ok(setCookie.includes(`${GOOGLE_OAUTH_COOKIE_NAME}=`));
        assert.ok(setCookie.includes('HttpOnly'));
        const cookieHeader = setCookie.split(';')[0];

        // 3) Callback without cookie fails security check cleanly
        const csrfAttemptRes = await origFetch(
          `http://127.0.0.1:${port}/api/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(stateToken)}`,
          { redirect: 'manual' }
        );
        assert.strictEqual(csrfAttemptRes.status, 302);
        const csrfRedirect = new URL(csrfAttemptRes.headers.get('location'));
        assert.strictEqual(csrfRedirect.origin, 'http://localhost:3000'); // untrusted origin rejected!
        assert.strictEqual(csrfRedirect.pathname, '/signup');
        assert.ok(csrfRedirect.searchParams.get('googleError'));

        // 4) Valid callback with cookie + mocked Google token/JWKS fetch issues handoff code
        globalThis.fetch = async (url) => {
          if (String(url) === 'https://oauth2.googleapis.com/token') {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                id_token: createSignedIdToken({
                  privateKey,
                  kid: 'kid-e2e',
                  clientId,
                  sub: 'sub-e2e-1',
                  email: 'e2e.student@gmail.com',
                  name: 'Google Student E2E',
                  nonce,
                  email_verified: true,
                }),
              }),
            };
          }
          if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') {
            return {
              ok: true,
              status: 200,
              headers: { get: () => 'max-age=3600' },
              json: async () => ({ keys: jwks }),
            };
          }
          throw new Error(`Unexpected fetch URL: ${url}`);
        };

        const callbackRes = await origFetch(
          `http://127.0.0.1:${port}/api/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(stateToken)}`,
          {
            redirect: 'manual',
            headers: { Cookie: cookieHeader },
          }
        );
        assert.strictEqual(callbackRes.status, 302);
        const successRedirect = new URL(callbackRes.headers.get('location'));
        assert.strictEqual(successRedirect.origin, 'http://localhost:3000');
        assert.strictEqual(successRedirect.pathname, '/signup');
        assert.strictEqual(successRedirect.searchParams.get('role'), 'student');
        const googleCode = successRedirect.searchParams.get('googleCode');
        assert.ok(googleCode, 'Expected one-time handoff code');

        // Replaying same callback state fails cleanly
        const replayCallbackRes = await origFetch(
          `http://127.0.0.1:${port}/api/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(stateToken)}`,
          {
            redirect: 'manual',
            headers: { Cookie: cookieHeader },
          }
        );
        const replayRedirect = new URL(replayCallbackRes.headers.get('location'));
        assert.ok(replayRedirect.searchParams.get('googleError').includes('already been processed'));

        // 5) Exchange handoff code -> receives ShowMySkills access & refresh tokens
        const exchangeRes = await origFetch(
          `http://127.0.0.1:${port}/api/auth/google/exchange`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: googleCode }),
          }
        );
        const exchangeJson = await exchangeRes.json();
        assert.strictEqual(exchangeRes.status, 200);
        assert.strictEqual(exchangeJson.success, true);
        assert.strictEqual(exchangeJson.data.email, 'e2e.student@gmail.com');
        assert.strictEqual(exchangeJson.data.role, 'student');
        assert.ok(exchangeJson.data.accessToken);
        assert.ok(exchangeJson.data.refreshToken);

        // Single-use handoff code cannot be exchanged twice
        const replayExchangeRes = await origFetch(
          `http://127.0.0.1:${port}/api/auth/google/exchange`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: googleCode }),
          }
        );
        assert.strictEqual(replayExchangeRes.status, 401);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    }
  );
});

// ─────────────────────────────────────────────────────────────
// 5. Frontend Role-Aware Routing & Security Contract
// ─────────────────────────────────────────────────────────────

test('Frontend Google Auth Contract: Enforces role-aware routing, blocks admin, and keeps secrets out of browser bundle', () => {
  assert.strictEqual(getRoleDashboardRoute('student'), '/student/internships');
  assert.strictEqual(getRoleDashboardRoute('company'), '/company/dashboard');
  assert.strictEqual(getRoleDashboardRoute('college'), '/college/dashboard');

  assert.throws(
    () => buildGoogleOAuthStartUrl({ apiBaseUrl: 'http://localhost:5000/api', role: 'admin' }),
    /not allowed for Administrator/
  );

  const studentUrl = buildGoogleOAuthStartUrl({
    apiBaseUrl: 'http://localhost:5000/api',
    role: 'student',
    intent: 'signup',
    origin: 'http://localhost:3000',
  });
  assert.ok(studentUrl.includes('/auth/google/start?'));
  assert.ok(studentUrl.includes('role=student'));
  assert.ok(studentUrl.includes('intent=signup'));

  assert.deepStrictEqual(
    resolveGoogleCallbackParams(new URLSearchParams('role=company&googleCode=abc123')),
    { googleCode: 'abc123', googleError: '' }
  );

  const webSrcDir = path.resolve(__dirname, '../web/src');
  const loginPage = fs.readFileSync(path.join(webSrcDir, 'app/(auth)/login/page.jsx'), 'utf8');
  const signupPage = fs.readFileSync(path.join(webSrcDir, 'app/(auth)/signup/page.jsx'), 'utf8');
  const apiClient = fs.readFileSync(path.join(webSrcDir, 'services/apiClient.js'), 'utf8');

  assert.ok(loginPage.includes('startGoogleAuth'));
  assert.ok(loginPage.includes('useGoogleAuthCallback'));
  assert.ok(signupPage.includes('startGoogleAuth'));
  assert.ok(signupPage.includes('useGoogleAuthCallback'));
  assert.ok(apiClient.includes('exchangeGoogleCode'));

  // Never expose client secrets in browser source files
  assert.strictEqual(loginPage.includes('GOOGLE_CLIENT_SECRET'), false);
  assert.strictEqual(signupPage.includes('GOOGLE_CLIENT_SECRET'), false);
  assert.strictEqual(apiClient.includes('GOOGLE_CLIENT_SECRET'), false);
});
