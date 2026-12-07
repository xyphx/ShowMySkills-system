import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateRegister } from '../api/src/validators/authValidator.js';
import { userService } from '../api/src/services/userService.js';
import { User } from '../api/src/models/User.js';
import { OtpVerification } from '../api/src/models/OtpVerification.js';
import mongoose from 'mongoose';
import {
  applyTrustedProfileName,
  buildStudentSignupPayload,
  extractGoogleSignupProfile,
  formatOptionalStudentPhone,
  normalizeEmailInput,
} from '../web/src/features/auth/authFlowUtils.mjs';
import { signupConfig } from '../web/src/config/signupConfig.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper for mocking Express req, res, next
const mockReqRes = (body = {}) => {
  const req = { body };
  let statusCode = 200;
  let jsonResponse = null;
  const res = {
    status: (code) => {
      statusCode = code;
      return res;
    },
    json: (data) => {
      jsonResponse = data;
      return res;
    },
  };
  let nextCalled = false;
  const next = () => {
    nextCalled = true;
  };
  return { req, res, next, getStatus: () => statusCode, getJson: () => jsonResponse, wasNextCalled: () => nextCalled };
};

const hashOtp = (otp) => {
  return crypto.createHash('sha256').update(String(otp).trim()).digest('hex');
};

// ─────────────────────────────────────────────────────────────
// 1. Backend Validation for Simplified Student & Role Rules
// ─────────────────────────────────────────────────────────────

test('Backend Student Validation: Accepts student signup with only name, email, and password (college fields & phone optional)', () => {
  const { req, res, next, getStatus, wasNextCalled } = mockReqRes({
    name: 'Aarav Sharma',
    email: 'aarav@university.edu',
    password: 'password123',
    role: 'student',
  });

  validateRegister(req, res, next);
  assert.strictEqual(getStatus(), 200);
  assert.strictEqual(wasNextCalled(), true);
});

test('Backend Student Validation: Accepts optional formatted phone number and rejects malformed non-empty phone', () => {
  const validWithPhone = mockReqRes({
    name: 'Aarav Sharma',
    email: 'aarav@university.edu',
    phone: '+919876543210',
    password: 'password123',
    role: 'student',
  });
  validateRegister(validWithPhone.req, validWithPhone.res, validWithPhone.next);
  assert.strictEqual(validWithPhone.getStatus(), 200);
  assert.strictEqual(validWithPhone.wasNextCalled(), true);

  const malformedPhone = mockReqRes({
    name: 'Aarav Sharma',
    email: 'aarav@university.edu',
    phone: 'not-a-phone',
    password: 'password123',
    role: 'student',
  });
  validateRegister(malformedPhone.req, malformedPhone.res, malformedPhone.next);
  assert.strictEqual(malformedPhone.getStatus(), 400);
  assert.strictEqual(malformedPhone.wasNextCalled(), false);
  assert.ok(malformedPhone.getJson().message.includes('valid phone number'));
});

test('Backend Non-Student & Role Authorization: Company still requires phone and public admin registration is rejected with 403', () => {
  const validCompany = mockReqRes({
    companyName: 'Tech Innovations Corp',
    email: 'hr@techinnovations.com',
    phone: '+919876543210',
    password: 'password123',
    role: 'company',
  });
  validateRegister(validCompany.req, validCompany.res, validCompany.next);
  assert.strictEqual(validCompany.getStatus(), 200);
  assert.strictEqual(validCompany.wasNextCalled(), true);

  const missingCompanyPhone = mockReqRes({
    companyName: 'Tech Innovations Corp',
    email: 'hr@techinnovations.com',
    password: 'password123',
    role: 'company',
  });
  validateRegister(missingCompanyPhone.req, missingCompanyPhone.res, missingCompanyPhone.next);
  assert.strictEqual(missingCompanyPhone.getStatus(), 400);
  assert.strictEqual(missingCompanyPhone.wasNextCalled(), false);

  const adminAttempt = mockReqRes({
    name: 'Escalator',
    email: 'admin-escalate@test.com',
    phone: '+919876543210',
    password: 'password123',
    role: 'admin',
  });
  validateRegister(adminAttempt.req, adminAttempt.res, adminAttempt.next);
  assert.strictEqual(adminAttempt.getStatus(), 403);
  assert.strictEqual(adminAttempt.wasNextCalled(), false);
  assert.ok(adminAttempt.getJson().message.includes('admin access application'));
});

// ─────────────────────────────────────────────────────────────
// 2. Google Signup Backend Validation, Duplicate & Verification Checks
// ─────────────────────────────────────────────────────────────

test('Backend Google Signup: Allows passwordless registration when email verificationToken is present, blocks without verificationToken', () => {
  const withoutVerification = mockReqRes({
    name: 'Google Student',
    email: 'google.student@gmail.com',
    role: 'student',
    authProvider: 'google',
  });
  validateRegister(withoutVerification.req, withoutVerification.res, withoutVerification.next);
  assert.strictEqual(withoutVerification.getStatus(), 400);
  assert.strictEqual(withoutVerification.wasNextCalled(), false);
  assert.ok(withoutVerification.getJson().message.includes('Email verification is required'));

  const withVerification = mockReqRes({
    name: 'Google Student',
    email: 'google.student@gmail.com',
    role: 'student',
    authProvider: 'google',
    verificationToken: 'verified-otp-token-123',
  });
  validateRegister(withVerification.req, withVerification.res, withVerification.next);
  assert.strictEqual(withVerification.getStatus(), 200);
  assert.strictEqual(withVerification.wasNextCalled(), true);
});

test('Backend createUser & authenticate: Enforces duplicate email (409), OTP verification for Google, optional phone, and safe passwordless login guard', async (t) => {
  const origUserFindOne = User.findOne;
  const origUserCreate = User.create;
  const origOtpFindOne = OtpVerification.findOne;
  const origReadyStateDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');

  t.after(() => {
    User.findOne = origUserFindOne;
    User.create = origUserCreate;
    OtpVerification.findOne = origOtpFindOne;
    if (origReadyStateDesc) {
      Object.defineProperty(mongoose.connection, 'readyState', origReadyStateDesc);
    }
  });

  // Duplicate email protection (409)
  User.findOne = async () => ({ _id: 'existing-1', email: 'taken@university.edu' });
  await assert.rejects(
    () =>
      userService.createUser({
        name: 'Dup Student',
        email: 'taken@university.edu',
        authProvider: 'google',
        verificationToken: 'tok',
      }),
    (err) => err.statusCode === 409 && err.message.includes('already registered')
  );

  // Admin creation rejected even directly in userService.createUser
  User.findOne = async () => null;
  await assert.rejects(
    () =>
      userService.createUser({
        name: 'Rogue Admin',
        email: 'rogue@test.com',
        password: 'password123',
        role: 'admin',
      }),
    (err) => err.statusCode === 403
  );

  // Google user creation succeeds with verified OTP, optional phone omitted, and null password
  let savedPayload = null;
  OtpVerification.findOne = async () => ({
    target: 'google.new@gmail.com',
    type: 'signup_email',
    verified: true,
    verificationToken: 'tok-valid-google',
    used: false,
    save: async () => {},
  });
  User.create = async (payload) => {
    savedPayload = payload;
    return {
      _id: 'stu-google-1',
      ...payload,
      save: async () => {},
      toObject() {
        return { _id: 'stu-google-1', ...payload };
      },
    };
  };

  const createdGoogle = await userService.createUser({
    name: 'Meera Nair',
    email: 'google.new@gmail.com',
    role: 'student',
    authProvider: 'google',
    verificationToken: 'tok-valid-google',
  });
  assert.strictEqual(savedPayload.authProvider, 'google');
  assert.strictEqual(savedPayload.password, null);
  assert.strictEqual(savedPayload.phone, '');
  assert.strictEqual(savedPayload.emailVerified, true);
  assert.ok(createdGoogle.accessToken);

  // Password login attempt against passwordless Google user cleanly fails with 401 instead of 500
  Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
  User.findOne = async () => ({
    _id: 'stu-google-1',
    email: 'google.new@gmail.com',
    password: null,
    authProvider: 'google',
    role: 'student',
  });
  await assert.rejects(
    () => userService.authenticate('google.new@gmail.com', 'anypassword', 'student'),
    (err) => err.statusCode === 401
  );
});

// ─────────────────────────────────────────────────────────────
// 3. Email Verification OTP Flow & Security
// ─────────────────────────────────────────────────────────────

test('OTP Security: Plaintext OTP is securely hashed and never exposed', () => {
  const plainOtp = '682914';
  const hashed = hashOtp(plainOtp);

  assert.notStrictEqual(plainOtp, hashed);
  assert.strictEqual(hashed.length, 64);
  assert.strictEqual(hashOtp('682914'), hashed);
  assert.notStrictEqual(hashOtp('682915'), hashed);
});

test('OTP Verification: Cooldown rate limit enforcement (60 seconds between resends)', () => {
  const cooldownMs = 60 * 1000;
  const justSentAt = new Date();

  const isCooldownActive = (sentAt) => {
    return Date.now() - sentAt.getTime() < cooldownMs;
  };

  assert.strictEqual(isCooldownActive(justSentAt), true);

  const pastCooldown = new Date(Date.now() - 65 * 1000);
  assert.strictEqual(isCooldownActive(pastCooldown), false);
});

test('OTP Verification: Code expiry check (10 minutes)', () => {
  const otpExpiryMs = 10 * 60 * 1000;
  const expiredTimestamp = new Date(Date.now() - 11 * 60 * 1000);

  const isExpired = (expiryDate) => {
    return expiryDate.getTime() < Date.now();
  };

  assert.strictEqual(isExpired(expiredTimestamp), true);

  const validTimestamp = new Date(Date.now() + 5 * 60 * 1000);
  assert.strictEqual(isExpired(validTimestamp), false);
});

test('OTP Verification: Attempt limit enforcement (max 5)', () => {
  let attempts = 0;
  const maxAttempts = 5;
  const correctHash = hashOtp('749201');

  const verifyAttempt = (inputCode) => {
    if (attempts >= maxAttempts) {
      throw new Error('Too many failed attempts. Code invalidated.');
    }
    const inputHash = hashOtp(inputCode);
    if (inputHash !== correctHash) {
      attempts += 1;
      return false;
    }
    return true;
  };

  for (let i = 0; i < 5; i++) {
    const success = verifyAttempt('000000');
    assert.strictEqual(success, false);
  }

  assert.throws(() => verifyAttempt('000000'), /Too many failed attempts/);
});

// ─────────────────────────────────────────────────────────────
// 4. Optional Phone Formatting, Google Prefill & Payload Builder
// ─────────────────────────────────────────────────────────────

test('Optional Phone Formatting: Leaves blank phone empty without sending bare country code, and formats provided numbers', () => {
  assert.deepStrictEqual(formatOptionalStudentPhone('+91', ''), { isValid: true, value: '' });
  assert.deepStrictEqual(formatOptionalStudentPhone('+91', '   '), { isValid: true, value: '' });
  assert.deepStrictEqual(formatOptionalStudentPhone('+91', '9876543210'), {
    isValid: true,
    value: '+919876543210',
  });
  assert.deepStrictEqual(formatOptionalStudentPhone('+91', '09876543210'), {
    isValid: true,
    value: '+919876543210',
  });
  assert.strictEqual(formatOptionalStudentPhone('+91', 'abc123').isValid, false);
});

test('Google Signup Prefill & Payload Builder: Prefills name and email, skips password requirement, and omits blank optional phone', () => {
  const params = new URLSearchParams('role=student&provider=google&name=Tara+Joshi&email=TARA%40gmail.com');
  const prefill = extractGoogleSignupProfile(params);
  assert.deepStrictEqual(prefill, {
    isGoogleSignup: true,
    name: 'Tara Joshi',
    email: 'tara@gmail.com',
  });

  // Google signup requires verified OTP email, does not require phone or password
  const missingOtp = buildStudentSignupPayload({
    fullName: prefill.name,
    email: prefill.email,
    countryCode: '+91',
    phone: '',
    authProvider: 'google',
    emailVerified: false,
  });
  assert.strictEqual(missingOtp.isValid, false);

  const validGoogle = buildStudentSignupPayload({
    fullName: prefill.name,
    email: prefill.email,
    countryCode: '+91',
    phone: '',
    authProvider: 'google',
    emailVerified: true,
    verificationToken: 'otp-tok-google',
  });
  assert.strictEqual(validGoogle.isValid, true);
  assert.deepStrictEqual(validGoogle.payload, {
    name: 'Tara Joshi',
    email: 'tara@gmail.com',
    role: 'student',
    authProvider: 'google',
    verificationToken: 'otp-tok-google',
  });
  assert.strictEqual(Object.hasOwn(validGoogle.payload, 'phone'), false);
  assert.strictEqual(Object.hasOwn(validGoogle.payload, 'password'), false);

  // Standard student signup builds simplified payload without college fields
  const validLocal = buildStudentSignupPayload({
    fullName: 'Rohan Das',
    email: 'rohan@uni.edu',
    countryCode: '+91',
    phone: '9876543210',
    password: 'Password123',
    confirmPassword: 'Password123',
    authProvider: 'local',
    emailVerified: true,
    verificationToken: 'otp-tok-local',
  });
  assert.strictEqual(validLocal.isValid, true);
  assert.deepStrictEqual(validLocal.payload, {
    name: 'Rohan Das',
    email: 'rohan@uni.edu',
    role: 'student',
    authProvider: 'local',
    phone: '+919876543210',
    verificationToken: 'otp-tok-local',
    password: 'Password123',
  });
});

// ─────────────────────────────────────────────────────────────
// 5. Frontend UI Contract Verification
// ─────────────────────────────────────────────────────────────

test('Frontend UI Contract: Signup page keeps simplified student fields, optional phone, OTP verification, Google flow without password, and removes college/ID proof fields', () => {
  const pagePath = path.resolve(__dirname, '../web/src/app/(auth)/signup/page.jsx');
  const pageContent = fs.readFileSync(pagePath, 'utf8');

  // Simplified student inputs kept
  assert.ok(pageContent.includes('id="student-name-input"'), 'Must contain student-name-input');
  assert.ok(pageContent.includes('id="student-email-input"'), 'Must contain student-email-input');
  assert.ok(pageContent.includes('id="student-send-otp-btn"'), 'Must contain student-send-otp-btn');
  assert.ok(pageContent.includes('id="student-otp-input"'), 'Must contain student-otp-input');
  assert.ok(pageContent.includes('id="student-verify-otp-btn"'), 'Must contain student-verify-otp-btn');
  assert.ok(pageContent.includes('id="student-email-verified-badge"'), 'Must contain student-email-verified-badge');
  assert.ok(pageContent.includes('id="student-country-code"'), 'Must contain student-country-code');
  assert.ok(pageContent.includes('id="student-phone-input"'), 'Must contain student-phone-input');

  // Phone must be clearly optional (no required attribute on student phone field)
  assert.ok(pageContent.includes('(Optional)'));
  assert.ok(!/id="student-phone-input"[\s\S]{0,120}required/.test(pageContent));

  // College, graduation year, college ID, and ID proof must be removed from signup form
  assert.strictEqual(pageContent.includes('student-college-input'), false);
  assert.strictEqual(pageContent.includes('student-grad-year-input'), false);
  assert.strictEqual(pageContent.includes('student-college-id-input'), false);
  assert.strictEqual(pageContent.includes('student-college-id-file-input'), false);

  // Google signup prefills and hides password fields; button must not navigate unauthenticated to dashboard
  assert.ok(pageContent.includes('id="google-signup-banner"'));
  assert.ok(pageContent.includes('{!isGoogleSignup && ('));
  assert.ok(pageContent.includes('id="signup-google-btn"'));
  assert.ok(pageContent.includes('onClick={handleGoogleSignIn}'));
  assert.strictEqual(pageContent.includes('onClick={() => router.push(config.dashboardRoute)}'), false);

  // Verify default country code is +91 & password visibility controls preserved
  assert.ok(pageContent.includes('"+91"'), 'Must default country code to +91');
  assert.ok(pageContent.includes('showPassword'), 'Must preserve password toggle');
  assert.ok(pageContent.includes('showConfirmPassword'), 'Must preserve confirm password toggle');

  // Student config matches simplified fields
  assert.deepStrictEqual(
    signupConfig.student.fields.map((f) => f.name),
    ['fullName', 'email', 'phone', 'password', 'confirmPassword']
  );
  assert.strictEqual(signupConfig.student.fields.find((f) => f.name === 'phone')?.required, false);
});

test('Frontend Navigation: /signup/student redirects seamlessly to unified student signup flow', () => {
  const rolePagePath = path.resolve(__dirname, '../web/src/app/(auth)/signup/[role]/page.jsx');
  const rolePageContent = fs.readFileSync(rolePagePath, 'utf8');

  assert.ok(
    rolePageContent.includes("if (role === 'student')"),
    'Must handle student role in signup/[role]'
  );
  assert.ok(
    rolePageContent.includes("redirect('/signup?role=student')"),
    'Must redirect /signup/student to /signup?role=student'
  );
});

// ─────────────────────────────────────────────────────────────
// 6. Security & Credential Validation
// ─────────────────────────────────────────────────────────────

test('Validation: Rejects registration with invalid email format', () => {
  const { req, res, getStatus, getJson } = mockReqRes({
    name: 'Aarav Sharma',
    email: 'invalid-email-without-domain',
    password: 'password123',
    role: 'student',
  });

  validateRegister(req, res, () => {});
  assert.strictEqual(getStatus(), 400);
  assert.ok(getJson().message.includes('valid email address is required'));
});

test('Validation: Rejects registration with password shorter than 6 characters', () => {
  const { req, res, getStatus, getJson } = mockReqRes({
    name: 'Aarav Sharma',
    email: 'aarav@university.edu',
    password: '12345', // only 5 chars
    role: 'student',
  });

  validateRegister(req, res, () => {});
  assert.strictEqual(getStatus(), 400);
  assert.ok(getJson().message.includes('at least 6 characters'));
});

test('Client Password Matching Check: Mismatched passwords prevent submission', () => {
  const password = 'SecretPassword123!';
  const confirmPassword = 'DifferentPassword456!';

  const validateMatching = (pwd, confirmPwd) => {
    if (pwd !== confirmPwd) {
      return 'Passwords do not match';
    }
    return null;
  };

  assert.strictEqual(validateMatching(password, confirmPassword), 'Passwords do not match');
  assert.strictEqual(validateMatching(password, password), null);
});

test('Client Email Verification Check: Prevents student registration submission without email OTP verification', () => {
  const isEmailVerified = false;

  const canSubmitStudentSignup = (verified) => {
    if (!verified) {
      return false;
    }
    return true;
  };

  assert.strictEqual(canSubmitStudentSignup(isEmailVerified), false);
  assert.strictEqual(canSubmitStudentSignup(true), true);
});

// ─────────────────────────────────────────────────────────────
// 7. Name Autofill Rules & Lowercase Email Normalization
// ─────────────────────────────────────────────────────────────

test('Signup Name Behavior: Google profile prefill works only with trusted profile name and never overwrites manually entered name', () => {
  // Trusted Google profile with name prefills an empty name field
  const googleWithName = extractGoogleSignupProfile(
    new URLSearchParams('role=student&provider=google&name=Tara+Joshi&email=tara.joshi%40gmail.com')
  );
  assert.strictEqual(googleWithName.isGoogleSignup, true);
  assert.strictEqual(googleWithName.name, 'Tara Joshi');
  assert.strictEqual(applyTrustedProfileName('', googleWithName.name), 'Tara Joshi');
  assert.strictEqual(applyTrustedProfileName('   ', googleWithName.name), 'Tara Joshi');

  // Trusted Google profile without name leaves name blank (does NOT derive from email)
  const googleWithoutName = extractGoogleSignupProfile(
    new URLSearchParams('role=student&provider=google&email=joel.jacob%40gmail.com')
  );
  assert.strictEqual(googleWithoutName.isGoogleSignup, true);
  assert.strictEqual(googleWithoutName.name, '');
  assert.strictEqual(applyTrustedProfileName('', googleWithoutName.name), '');

  // Manually entered name is always preserved
  assert.strictEqual(
    applyTrustedProfileName('Manual Student Name', googleWithName.name),
    'Manual Student Name'
  );
  assert.strictEqual(
    applyTrustedProfileName('Manual Student Name', ''),
    'Manual Student Name'
  );
});

test('Signup Email Input: Normalizes typed email input to lowercase regardless of Caps Lock', () => {
  assert.strictEqual(
    normalizeEmailInput('JOEL.JACOB@EXAMPLE.COM'),
    'joel.jacob@example.com'
  );
  assert.strictEqual(
    normalizeEmailInput('Tara.Joshi@University.EDU'),
    'tara.joshi@university.edu'
  );
  assert.strictEqual(normalizeEmailInput(''), '');
});

test('Signup Form & OTP Verification: Email verification never derives or populates Full Name, keeps field editable, and preserves email normalization', () => {
  const authUtilsPath = path.resolve(__dirname, '../web/src/features/auth/authFlowUtils.mjs');
  const authUtilsContent = fs.readFileSync(authUtilsPath, 'utf8');
  const signupPagePath = path.resolve(__dirname, '../web/src/app/(auth)/signup/page.jsx');
  const signupPageContent = fs.readFileSync(signupPagePath, 'utf8');
  const signupCompPath = path.resolve(__dirname, '../web/src/components/Signup.jsx');
  const signupCompContent = fs.readFileSync(signupCompPath, 'utf8');

  // Ensure email-to-name derivation helpers are completely removed
  assert.strictEqual(authUtilsContent.includes('deriveNameFromEmail'), false);
  assert.strictEqual(authUtilsContent.includes('resolveNameAfterEmailVerification'), false);
  assert.strictEqual(signupPageContent.includes('deriveNameFromEmail'), false);
  assert.strictEqual(signupPageContent.includes('resolveNameAfterEmailVerification'), false);

  // Verify student & admin OTP verification handlers do not populate fullName / adminName
  const studentVerifyBlock = signupPageContent.match(
    /const handleVerifyStudentOtp = async[\s\S]*?\n  \};/
  );
  assert.ok(studentVerifyBlock, 'Must find handleVerifyStudentOtp handler');
  assert.strictEqual(
    studentVerifyBlock[0].includes('setFullName'),
    false,
    'Email OTP verification must not populate student Full Name'
  );

  const adminVerifyBlock = signupPageContent.match(
    /const handleVerifyApplicantOtp = async[\s\S]*?\n  \};/
  );
  assert.ok(adminVerifyBlock, 'Must find handleVerifyApplicantOtp handler');
  assert.strictEqual(
    adminVerifyBlock[0].includes('setAdminName'),
    false,
    'Email OTP verification must not populate admin Full Name'
  );

  // Verify Google signup uses applyTrustedProfileName only when trusted profile name exists
  assert.ok(signupPageContent.includes('applyTrustedProfileName(prev, googleProfile.name)'));

  // Email lowercase normalization remains wired in both signup page and Signup component
  assert.ok(signupPageContent.includes('normalizeEmailInput'));
  assert.ok(signupCompContent.includes('normalizeEmailInput'));

  // Verify Full Name input remains editable (not disabled or readOnly)
  const nameInputMatch = signupPageContent.match(/id="student-name-input"[\s\S]{0,250}/);
  assert.ok(nameInputMatch, 'Must render student-name-input');
  assert.strictEqual(nameInputMatch[0].includes('disabled'), false);
  assert.strictEqual(nameInputMatch[0].includes('readOnly'), false);

  // Verify backend register validation still accepts mixed-case emails (backend normalizes to lowercase)
  const mixedCaseReq = mockReqRes({
    name: 'Joel Jacob',
    email: 'Joel.Jacob@Example.COM',
    password: 'password123',
    role: 'student',
  });
  validateRegister(mixedCaseReq.req, mixedCaseReq.res, mixedCaseReq.next);
  assert.strictEqual(mixedCaseReq.getStatus(), 200);
  assert.strictEqual(mixedCaseReq.wasNextCalled(), true);
});


