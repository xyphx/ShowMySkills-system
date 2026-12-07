import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import app from '../api/src/app.js';
import { generateOtp } from '../api/src/utils/otp.js';
import { emailService } from '../api/src/services/emailService.js';
import { userService } from '../api/src/services/userService.js';
import { User } from '../api/src/models/User.js';
import { OtpVerification } from '../api/src/models/OtpVerification.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const hashOtp = (otp) =>
  crypto.createHash('sha256').update(String(otp).trim()).digest('hex');

async function withEnv(overrides, fn) {
  const previous = {};
  for (const [key, val] of Object.entries(overrides)) {
    previous[key] = process.env[key];
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
  try {
    return await fn();
  } finally {
    for (const [key, val] of Object.entries(previous)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  }
}

function captureConsole(fn) {
  const origLog = console.log;
  const origError = console.error;
  const origWarn = console.warn;
  const logs = [];
  const errors = [];
  const warns = [];

  console.log = (...args) => logs.push(args.map(String).join(' '));
  console.error = (...args) => errors.push(args.map(String).join(' '));
  console.warn = (...args) => warns.push(args.map(String).join(' '));

  return Promise.resolve()
    .then(fn)
    .finally(() => {
      console.log = origLog;
      console.error = origError;
      console.warn = origWarn;
    })
    .then((result) => ({ result, logs, errors, warns }));
}

function listFilesRecursively(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFilesRecursively(fullPath));
    } else {
      files.push(fullPath);
    }
  }
  return files;
}

// ─────────────────────────────────────────────────────────────
// 1. OTP Generation & Delivery Behavior
// ─────────────────────────────────────────────────────────────

test('OTP generation returns a 6-digit numeric string', () => {
  for (let i = 0; i < 20; i++) {
    const otp = generateOtp();
    assert.match(otp, /^\d{6}$/);
  }
});

test('Dev OTP terminal fallback: logs verification and official admin OTPs locally when Brevo is unconfigured', async () => {
  await withEnv(
    { NODE_ENV: 'development', BREVO_API_KEY: undefined, DEV_OTP_MODE: 'console' },
    async () => {
      const { result: signupRes, logs: signupLogs } = await captureConsole(() =>
        emailService.sendVerificationOtp('dev.student@university.edu', '482910')
      );
      assert.strictEqual(signupRes.success, true);
      assert.strictEqual(signupRes.simulated, true);
      assert.strictEqual(signupRes.deliveryMethod, 'console');
      assert.ok(
        signupLogs.some(
          (line) =>
            line.includes('dev.student@university.edu') && line.includes('482910')
        ),
        'Expected dev terminal log to include both recipient email and OTP'
      );

      const { result: officialRes, logs: officialLogs } = await captureConsole(() =>
        emailService.sendOfficialAdminOtp(
          'admin@showmyskills.com',
          '739204',
          'applicant@example.com'
        )
      );
      assert.strictEqual(officialRes.success, true);
      assert.strictEqual(officialRes.simulated, true);
      assert.ok(
        officialLogs.some(
          (line) =>
            line.includes('applicant@example.com') && line.includes('739204')
        ),
        'Expected dev terminal log to include official admin OTP'
      );
    }
  );
});

test('Production safety: rejects unconfigured email delivery and never logs OTP even if DEV_OTP_MODE=console', async () => {
  await withEnv(
    { NODE_ENV: 'production', BREVO_API_KEY: undefined, DEV_OTP_MODE: 'console' },
    async () => {
      const logs = [];
      const errors = [];
      const origLog = console.log;
      const origError = console.error;
      console.log = (...args) => logs.push(args.map(String).join(' '));
      console.error = (...args) => errors.push(args.map(String).join(' '));

      try {
        await assert.rejects(
          () => emailService.sendVerificationOtp('prod.user@example.com', '918273'),
          (err) =>
            err.statusCode === 503 &&
            err.code === 'EMAIL_SERVICE_UNAVAILABLE' &&
            err.exposeMessage === true
        );
      } finally {
        console.log = origLog;
        console.error = origError;
      }

      const allOutput = [...logs, ...errors].join('\n');
      assert.strictEqual(allOutput.includes('918273'), false);
    }
  );
});

test('Brevo email delivery: preserves HTTP dispatch and returns clear error without leaking OTP or API key on failure', async (t) => {
  const origFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = origFetch;
  });

  // Successful Brevo delivery in production: must not log OTP
  await withEnv(
    {
      NODE_ENV: 'production',
      BREVO_API_KEY: 'super-secret-brevo-key',
      BREVO_SENDER_NAME: 'ShowMySkills',
      BREVO_SENDER_EMAIL: 'noreply@showmyskills.com',
    },
    async () => {
      let capturedRequest = null;
      globalThis.fetch = async (url, options) => {
        capturedRequest = { url, options };
        return {
          ok: true,
          status: 201,
          json: async () => ({ messageId: 'brevo-msg-123' }),
        };
      };

      const { result, logs, errors } = await captureConsole(() =>
        emailService.sendVerificationOtp('real.user@example.com', '554433')
      );

      assert.deepStrictEqual(result, { messageId: 'brevo-msg-123' });
      assert.strictEqual(capturedRequest.url, 'https://api.brevo.com/v3/smtp/email');
      assert.strictEqual(
        capturedRequest.options.headers['api-key'],
        'super-secret-brevo-key'
      );
      const sentBody = JSON.parse(capturedRequest.options.body);
      assert.strictEqual(sentBody.to[0].email, 'real.user@example.com');
      assert.ok(sentBody.textContent.includes('554433'));

      const combinedLogs = [...logs, ...errors].join('\n');
      assert.strictEqual(combinedLogs.includes('554433'), false);
      assert.strictEqual(combinedLogs.includes('super-secret-brevo-key'), false);
    }
  );

  // Brevo HTTP error response in production: clear error, no leaked OTP/key/provider body
  await withEnv(
    { NODE_ENV: 'production', BREVO_API_KEY: 'super-secret-brevo-key' },
    async () => {
      globalThis.fetch = async () => ({
        ok: false,
        status: 401,
        text: async () => '{"code":"unauthorized","message":"Invalid API key"}',
      });

      const logs = [];
      const errors = [];
      const origLog = console.log;
      const origError = console.error;
      console.log = (...args) => logs.push(args.map(String).join(' '));
      console.error = (...args) => errors.push(args.map(String).join(' '));

      try {
        await assert.rejects(
          () => emailService.sendVerificationOtp('real.user@example.com', '667788'),
          (err) =>
            err.statusCode === 502 &&
            err.code === 'EMAIL_DELIVERY_FAILED' &&
            err.exposeMessage === true &&
            !err.message.includes('super-secret-brevo-key') &&
            !err.message.includes('667788')
        );
      } finally {
        console.log = origLog;
        console.error = origError;
      }

      const combinedLogs = [...logs, ...errors].join('\n');
      assert.strictEqual(combinedLogs.includes('667788'), false);
      assert.strictEqual(combinedLogs.includes('super-secret-brevo-key'), false);
      assert.strictEqual(combinedLogs.includes('Invalid API key'), false);
    }
  );

  // Network transport failure
  await withEnv(
    { NODE_ENV: 'development', BREVO_API_KEY: 'dev-key' },
    async () => {
      globalThis.fetch = async () => {
        throw new Error('connect ECONNREFUSED');
      };

      const origError = console.error;
      console.error = () => {};
      try {
        await assert.rejects(
          () => emailService.sendVerificationOtp('dev.user@example.com', '112233'),
          (err) =>
            err.statusCode === 502 &&
            err.code === 'EMAIL_DELIVERY_FAILED' &&
            err.exposeMessage === true &&
            err.message.includes('Unable to reach email delivery service')
        );
      } finally {
        console.error = origError;
      }
    }
  );
});

test('userService.sendSignupOtp logs OTP in dev, stores hashed OTP, and surfaces delivery failures via HTTP', async (t) => {
  const origUserFindOne = User.findOne;
  const origOtpFindOne = OtpVerification.findOne;
  const origOtpFindOneAndUpdate = OtpVerification.findOneAndUpdate;
  const origFetch = globalThis.fetch;

  t.after(() => {
    User.findOne = origUserFindOne;
    OtpVerification.findOne = origOtpFindOne;
    OtpVerification.findOneAndUpdate = origOtpFindOneAndUpdate;
    globalThis.fetch = origFetch;
  });

  // 1) Dev mode: logs plaintext OTP to terminal and saves only SHA-256 hash
  await withEnv(
    { NODE_ENV: 'development', BREVO_API_KEY: undefined, DEV_OTP_MODE: 'console' },
    async () => {
      User.findOne = async () => null;
      OtpVerification.findOne = async () => null;
      let savedUpdate = null;
      OtpVerification.findOneAndUpdate = async (_query, update) => {
        savedUpdate = update;
        return update;
      };

      const { result, logs } = await captureConsole(() =>
        userService.sendSignupOtp('student.dev@university.edu')
      );

      assert.strictEqual(result.success, true);
      assert.strictEqual(Object.hasOwn(result, 'otp'), false);
      assert.ok(savedUpdate?.otpHash);

      const otpLog = logs.find((line) =>
        line.includes('Verification OTP for student.dev@university.edu:')
      );
      assert.ok(otpLog, 'Expected terminal log with verification OTP');
      const match = otpLog.match(/(\d{6})$/);
      assert.ok(match, 'Expected 6-digit OTP at end of terminal log');
      assert.strictEqual(hashOtp(match[1]), savedUpdate.otpHash);
    }
  );

  // 2) Delivery failure over HTTP /api/auth/send-otp returns clear error & avoids cooldown lock
  await withEnv(
    { NODE_ENV: 'production', BREVO_API_KEY: undefined, DEV_OTP_MODE: 'console' },
    async () => {
      User.findOne = async () => null;
      OtpVerification.findOne = async () => null;
      let upsertCalled = false;
      OtpVerification.findOneAndUpdate = async () => {
        upsertCalled = true;
      };

      const server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();

      try {
        const response = await origFetch(
          `http://127.0.0.1:${port}/api/auth/send-otp`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'prod.fail@university.edu' }),
          }
        );
        const body = await response.json();

        assert.strictEqual(response.status, 503);
        assert.strictEqual(body.success, false);
        assert.strictEqual(body.code, 'EMAIL_SERVICE_UNAVAILABLE');
        assert.ok(body.message.includes('Email delivery service is not configured'));
        assert.strictEqual(body.stack, undefined);
        assert.strictEqual(upsertCalled, false);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    }
  );
});

// ─────────────────────────────────────────────────────────────
// 2. Next.js metadata & viewport exports
// ─────────────────────────────────────────────────────────────

test('Next.js metadata exports never include themeColor; root layout moves themeColor to viewport export', () => {
  const appDir = path.resolve(__dirname, '../web/src/app');
  const appFiles = listFilesRecursively(appDir).filter((file) =>
    /\.(js|jsx|ts|tsx)$/.test(file)
  );

  assert.ok(appFiles.length > 0, 'Expected Next.js app route files to exist');

  for (const filePath of appFiles) {
    const content = fs.readFileSync(filePath, 'utf8');
    const metadataMatch = content.match(
      /export\s+const\s+metadata\s*=\s*\{[\s\S]*?\n\};/
    );
    if (metadataMatch) {
      assert.strictEqual(
        metadataMatch[0].includes('themeColor'),
        false,
        `Found unsupported themeColor inside metadata export in ${path.relative(
          appDir,
          filePath
        )}`
      );
    }
  }

  const rootLayoutPath = path.join(appDir, 'layout.jsx');
  const rootLayoutContent = fs.readFileSync(rootLayoutPath, 'utf8');

  assert.match(
    rootLayoutContent,
    /export\s+const\s+viewport\s*=\s*\{[\s\S]*?themeColor:\s*["']#4B9C93["'][\s\S]*?\};/
  );
  assert.ok(
    rootLayoutContent.includes(
      'title: "ShowMySkills | Showcase Your Talent & Build Your Portfolio"'
    )
  );
  assert.ok(
    rootLayoutContent.includes(
      'description: "ShowMySkills empowers creators, coders, designers, and doers to showcase their skills, build portfolios, rank among the best, and get noticed by peers and professionals."'
    )
  );
  assert.ok(rootLayoutContent.includes('manifest: "/manifest.json"'));
  assert.ok(rootLayoutContent.includes('appleWebApp:'));
  assert.ok(rootLayoutContent.includes('icons:'));

  // Verify existing route metadata files remain intact
  const routeMetadataChecks = [
    {
      rel: 'company/plans/page.jsx',
      title: 'Company Recruitment Plans | ShowMySkills',
    },
    {
      rel: 'student/plans/page.jsx',
      title: 'Student Membership Plans | ShowMySkills',
    },
    {
      rel: 'student/upgrade/page.jsx',
      title: 'Upgrade Plans | ShowMySkills',
    },
  ];

  for (const check of routeMetadataChecks) {
    const content = fs.readFileSync(path.join(appDir, check.rel), 'utf8');
    assert.ok(content.includes(check.title), `Expected ${check.rel} metadata title intact`);
  }
});
