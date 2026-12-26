import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

import User from '../api/src/models/User.js';
import { OtpVerification } from '../api/src/models/OtpVerification.js';
import { validateRoleSettingsPayload } from '../api/src/utils/roleSettingsPolicy.js';
import { sanitizeProfileUpdate } from '../api/src/utils/profileUpdateSanitizer.js';
import { validateProfileUpdate } from '../api/src/validators/authValidator.js';
import { userService } from '../api/src/services/userService.js';
import { emailService } from '../api/src/services/emailService.js';
import { digest } from '../api/src/services/sessions.js';

function createResMock() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('Schema: User supports companyProfile.contactEmail and OtpVerification supports email_change', () => {
  const contactEmailPath = User.schema.paths['companyProfile.contactEmail'];
  assert.ok(contactEmailPath, 'companyProfile.contactEmail must exist on User schema');
  assert.strictEqual(contactEmailPath.instance, 'String');

  const otpTypePath = OtpVerification.schema.paths.type;
  assert.ok(otpTypePath.enumValues.includes('email_change'), 'email_change must be a valid OtpVerification type');
});

test('Policy & Sanitizer: allows company contactEmail while blocking direct unverified login email edits', () => {
  const existingCompany = { role: 'company', email: 'login@acme.com' };

  assert.doesNotThrow(() =>
    validateRoleSettingsPayload('company', { contactEmail: 'hr@acme.com' }, existingCompany)
  );
  assert.doesNotThrow(() =>
    validateRoleSettingsPayload('company', { companyProfile: { contactEmail: 'careers@acme.com' } }, existingCompany)
  );
  assert.throws(
    () => validateRoleSettingsPayload('company', { email: 'hijack@acme.com' }, existingCompany),
    /cannot be changed directly/
  );
  assert.throws(
    () => validateRoleSettingsPayload('college', { collegeProfile: { contactEmail: 'bad@college.edu' } }, { role: 'college', email: 'tpo@college.edu' }),
    /cannot be modified via settings/
  );

  const sanitized = sanitizeProfileUpdate({
    companyProfile: { companyName: 'Acme', contactEmail: 'jobs@acme.com', isVerified: true },
  });
  assert.strictEqual(sanitized.companyProfile.contactEmail, 'jobs@acme.com');
  assert.strictEqual(sanitized.companyProfile.isVerified, undefined);
});

test('Validator: validates contactEmail format and allows clearing it', () => {
  let nextCalled = false;
  let res = createResMock();
  validateProfileUpdate({ body: { contactEmail: 'hiring@xyphx.com' } }, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true);

  nextCalled = false;
  res = createResMock();
  validateProfileUpdate({ body: { contactEmail: '' } }, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true);

  nextCalled = false;
  res = createResMock();
  validateProfileUpdate({ body: { contactEmail: 'not-an-email' } }, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, false);
  assert.strictEqual(res.statusCode, 400);

  nextCalled = false;
  res = createResMock();
  validateProfileUpdate({ body: { companyProfile: { contactEmail: 'bad@' } } }, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, false);
  assert.strictEqual(res.statusCode, 400);
});

test('updateProfile: persists normalized companyProfile.contactEmail without touching login email', async (t) => {
  const originalFindById = User.findById;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let capturedSet = null;

  const companyDoc = {
    _id: '64f1a2b3c4d5e6f7a8b9c222',
    role: 'company',
    email: 'owner@acme.com',
    companyProfile: { companyName: 'Acme', contactEmail: '' },
    toObject() {
      return { ...this };
    },
  };

  t.after(() => {
    User.findById = originalFindById;
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  });

  User.findById = () => ({ select: async () => companyDoc });
  User.findByIdAndUpdate = (_id, update) => {
    capturedSet = update.$set;
    return {
      select: async () => ({
        ...companyDoc,
        companyProfile: {
          ...companyDoc.companyProfile,
          contactEmail: update.$set['companyProfile.contactEmail'],
        },
      }),
    };
  };

  const result = await userService.updateProfile(companyDoc._id, {
    contactEmail: '  Hiring@Acme.COM  ',
  });
  assert.strictEqual(capturedSet['companyProfile.contactEmail'], 'hiring@acme.com');
  assert.strictEqual(capturedSet.email, undefined);
  assert.strictEqual(result.companyProfile.contactEmail, 'hiring@acme.com');
});

test('requestEmailChange & confirmEmailChange: full OTP flow rotates authVersion and mints fresh tokens', async (t) => {
  const originalFindById = User.findById;
  const originalExists = User.exists;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  const originalUpdateOne = User.updateOne;
  const originalOtpFindOne = OtpVerification.findOne;
  const originalOtpFindOneAndUpdate = OtpVerification.findOneAndUpdate;
  const originalOtpUpdateOne = OtpVerification.updateOne;
  const originalSendEmailChangeOtp = emailService.sendEmailChangeOtp;

  const userId = new mongoose.Types.ObjectId('64f1a2b3c4d5e6f7a8b9c333');
  const password = 'CurrentPassword123!';
  const passwordHash = await bcrypt.hash(password, 10);

  let storedUser = {
    _id: userId,
    name: 'Acme Corp',
    email: 'old@acme.com',
    password: passwordHash,
    role: 'company',
    roles: ['company'],
    accountType: 'company',
    accountStatus: 'active',
    emailVerified: true,
    authVersion: 2,
    refreshTokens: [{ _id: new mongoose.Types.ObjectId(), token: 'old-hash', activeRole: 'company', expiresAt: new Date(Date.now() + 86400000) }],
    companyProfile: { companyName: 'Acme Corp', contactEmail: 'hr@acme.com' },
  };
  let storedOtp = null;
  let capturedOtpPlain = null;
  let updatedSelectStr = '';
  let sessionPushQuery = null;

  t.after(() => {
    User.findById = originalFindById;
    User.exists = originalExists;
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
    User.updateOne = originalUpdateOne;
    OtpVerification.findOne = originalOtpFindOne;
    OtpVerification.findOneAndUpdate = originalOtpFindOneAndUpdate;
    OtpVerification.updateOne = originalOtpUpdateOne;
    emailService.sendEmailChangeOtp = originalSendEmailChangeOtp;
  });

  User.findById = () => ({ select: async () => ({ ...storedUser }) });
  User.exists = async (query) => (query.email === 'taken@acme.com' ? { _id: 'other' } : null);
  User.findByIdAndUpdate = (_id, update) => ({
    select: async (fields) => {
      updatedSelectStr = fields;
      storedUser = {
        ...storedUser,
        ...update.$set,
        authVersion: storedUser.authVersion + (update.$inc?.authVersion || 0),
      };
      return { ...storedUser };
    },
  });
  User.updateOne = async (query, update) => {
    sessionPushQuery = query;
    const pushed = update.$push?.refreshTokens?.$each || [];
    storedUser.refreshTokens = [...storedUser.refreshTokens, ...pushed];
    return { modifiedCount: 1 };
  };

  OtpVerification.findOne = async () => storedOtp;
  OtpVerification.findOneAndUpdate = async (filter, update) => {
    if (filter._id) {
      if (!storedOtp || storedOtp.used) return null;
      storedOtp = { ...storedOtp, ...update.$set };
      return storedOtp;
    }
    storedOtp = {
      _id: new mongoose.Types.ObjectId(),
      target: filter.target,
      type: filter.type,
      ...update,
      updatedAt: new Date(),
    };
    return storedOtp;
  };
  OtpVerification.updateOne = async (_filter, update) => {
    if (storedOtp && update.$set) storedOtp = { ...storedOtp, ...update.$set };
    return { modifiedCount: 1 };
  };
  emailService.sendEmailChangeOtp = async ({ to, otp }) => {
    capturedOtpPlain = otp;
    assert.strictEqual(to, 'new@acme.com');
    return { success: true, simulated: true };
  };

  // Wrong password rejected
  await assert.rejects(
    () => userService.requestEmailChange(userId, { newEmail: 'new@acme.com', currentPassword: 'wrong' }),
    (err) => err.statusCode === 401
  );

  // Duplicate email rejected
  await assert.rejects(
    () => userService.requestEmailChange(userId, { newEmail: 'taken@acme.com', currentPassword: password }),
    (err) => err.statusCode === 409
  );

  // Valid request dispatches OTP scoped to userId:newEmail
  const reqRes = await userService.requestEmailChange(userId, {
    newEmail: '  New@Acme.com ',
    currentPassword: password,
  });
  assert.strictEqual(reqRes.success, true);
  assert.strictEqual(reqRes.pendingEmail, 'new@acme.com');
  assert.match(capturedOtpPlain, /^\d{6}$/);
  assert.strictEqual(storedOtp.otpHash, digest(capturedOtpPlain));
  assert.strictEqual(storedOtp.target, `${String(userId).toLowerCase()}:new@acme.com`);

  // Wrong OTP rejected
  storedOtp.save = async function () { return this; };
  await assert.rejects(
    () => userService.confirmEmailChange(userId, { newEmail: 'new@acme.com', otp: '000000' === capturedOtpPlain ? '111111' : '000000' }, { activeRole: 'company' }),
    (err) => err.statusCode === 400
  );

  // Valid OTP updates email, increments authVersion, and selects authVersion for new token pair
  const confirmRes = await userService.confirmEmailChange(
    userId,
    { newEmail: 'new@acme.com', otp: capturedOtpPlain },
    { activeRole: 'company' }
  );
  assert.strictEqual(confirmRes.success, true);
  assert.strictEqual(confirmRes.data.email, 'new@acme.com');
  assert.ok(confirmRes.data.accessToken);
  assert.ok(confirmRes.data.refreshToken);
  assert.strictEqual(confirmRes.data.authVersion, undefined, 'authVersion must be stripped from client response');
  assert.ok(updatedSelectStr.includes('authVersion'), 'confirmEmailChange must select authVersion before generateTokenPair');
  assert.strictEqual(sessionPushQuery.authVersion, 3, 'New session must match incremented authVersion');
  assert.strictEqual(storedOtp.used, true);
});

test('Company Profile Page JSX: removes Verified Enterprise Partner, dummy metrics, and wires real APIs + separate emails', () => {
  const pagePath = path.resolve(process.cwd(), 'web/src/app/company/profile/page.jsx');
  const source = fs.readFileSync(pagePath, 'utf8');

  assert.ok(!source.includes('Verified Enterprise Partner'), 'Verified Enterprise Partner badge must be removed');
  assert.ok(!source.includes('5.0 / 5.0'), 'Dummy 5.0 / 5.0 rating must be removed');
  assert.ok(!source.includes('0% Rate'), 'Dummy 0% Rate PPO conversion must be removed');
  assert.ok(source.includes('status=active'), 'Must fetch real active postings');
  assert.ok(source.includes('/applications/company-applications'), 'Must fetch real company applications for hired count');
  assert.ok(source.includes('contactEmail'), 'Must support separate contactEmail');
  assert.ok(source.includes('authService.requestEmailChange'), 'Must call requestEmailChange for login email updates');
  assert.ok(source.includes('authService.confirmEmailChange'), 'Must call confirmEmailChange for login email updates');
  assert.ok(!source.includes('await apiRequest("/auth/me", "PUT", payload);\n    } catch {}'), 'Must not silently swallow PUT /auth/me errors');
});
