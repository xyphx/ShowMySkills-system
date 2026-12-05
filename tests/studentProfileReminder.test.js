import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

import {
  PROFILE_EDIT_ROUTE,
  PROFILE_REMINDER_MESSAGE,
  clearStudentProfileReminderDismissal,
  dismissStudentProfileReminder,
  getProfileReminderStorageKey,
  isStudentProfileReminderDismissed,
  shouldShowStudentProfileReminder,
} from '../web/src/features/auth/authFlowUtils.mjs';
import { buildProfileUpdatePayload } from '../web/src/features/settings/roleSettingsConfig.mjs';
import { User } from '../api/src/models/User.js';
import { userService } from '../api/src/services/userService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bannerPath = path.resolve(__dirname, '../web/src/components/StudentProfileReminderBanner.jsx');
const internshipsPagePath = path.resolve(__dirname, '../web/src/app/internships/page.jsx');
const studentInternshipsPath = path.resolve(__dirname, '../web/src/app/student/internships/page.jsx');
const settingsPagePath = path.resolve(__dirname, '../web/src/app/settings/page.jsx');

const bannerSource = fs.readFileSync(bannerPath, 'utf-8');
const internshipsPageSource = fs.readFileSync(internshipsPagePath, 'utf-8');
const studentInternshipsSource = fs.readFileSync(studentInternshipsPath, 'utf-8');
const settingsPageSource = fs.readFileSync(settingsPagePath, 'utf-8');

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    get length() {
      return map.size;
    },
    key: (idx) => Array.from(map.keys())[idx] ?? null,
  };
}

// ─────────────────────────────────────────────────────────────
// 1. STUDENT-ONLY VISIBILITY
// ─────────────────────────────────────────────────────────────

test('Profile Reminder Visibility: Shows only for authenticated incomplete students and never for company, admin, college, or guests', () => {
  assert.strictEqual(
    shouldShowStudentProfileReminder({ id: 'stu-1', role: 'student', completionPercentage: 0 }),
    true
  );
  assert.strictEqual(
    shouldShowStudentProfileReminder({ id: 'stu-2', role: 'student' }),
    true
  );
  assert.strictEqual(
    shouldShowStudentProfileReminder({ id: 'stu-done', role: 'student', completionPercentage: 100 }),
    false
  );

  // Excluded account roles & guests
  assert.strictEqual(shouldShowStudentProfileReminder(null), false);
  assert.strictEqual(
    shouldShowStudentProfileReminder({ id: 'comp-1', role: 'company', completionPercentage: 0 }),
    false
  );
  assert.strictEqual(
    shouldShowStudentProfileReminder({ id: 'adm-1', role: 'admin', completionPercentage: 0 }),
    false
  );
  assert.strictEqual(
    shouldShowStudentProfileReminder({ id: 'col-1', role: 'college', completionPercentage: 0 }),
    false
  );
});

// ─────────────────────────────────────────────────────────────
// 2. SESSION-ONLY DISMISSAL & SUBSEQUENT SESSION REAPPEARANCE
// ─────────────────────────────────────────────────────────────

test('Profile Reminder Dismissal: Hides reminder for active session without altering profile completion, reappears on new session', () => {
  const storage = createMemoryStorage();
  const student = { id: 'stu-42', role: 'student', completionPercentage: 0 };

  assert.strictEqual(isStudentProfileReminderDismissed(student, storage), false);

  dismissStudentProfileReminder(student, storage);

  assert.strictEqual(isStudentProfileReminderDismissed(student, storage), true);
  assert.strictEqual(
    storage.getItem(getProfileReminderStorageKey(student)),
    '1'
  );
  assert.strictEqual(
    shouldShowStudentProfileReminder(student, { dismissed: true }),
    false
  );
  // Dismissal must NOT mark the student profile complete
  assert.strictEqual(student.completionPercentage, 0);

  // Subsequent session / login clears dismissal flag so reminder can reappear
  clearStudentProfileReminderDismissal(storage);
  assert.strictEqual(isStudentProfileReminderDismissed(student, storage), false);
  assert.strictEqual(shouldShowStudentProfileReminder(student, { dismissed: false }), true);
});

// ─────────────────────────────────────────────────────────────
// 3. NON-BLOCKING LANDING PAGE INTEGRATION & NAVIGATION
// ─────────────────────────────────────────────────────────────

test('Landing Page & Navigation: Student landing page renders dismissible non-blocking banner linking to existing /settings flow', () => {
  assert.strictEqual(PROFILE_EDIT_ROUTE, '/settings');
  assert.ok(PROFILE_REMINDER_MESSAGE.includes('Complete your profile'));

  assert.ok(studentInternshipsSource.includes('@/app/internships/page'));
  assert.ok(internshipsPageSource.includes('StudentProfileReminderBanner'));

  assert.ok(bannerSource.includes('id="student-profile-reminder-banner"'));
  assert.ok(bannerSource.includes('id="complete-profile-btn"'));
  assert.ok(bannerSource.includes('id="dismiss-profile-reminder-btn"'));
  assert.ok(bannerSource.includes('Complete profile'));
  assert.ok(bannerSource.includes('href={PROFILE_EDIT_ROUTE}'));
  assert.ok(!bannerSource.includes('fixed inset-0'), 'Banner must remain non-blocking (no modal overlay)');
});

// ─────────────────────────────────────────────────────────────
// 4. EXISTING PROFILE EDITING FLOW & API SAVE BEHAVIOR
// ─────────────────────────────────────────────────────────────

test('Profile Editing & Save: Allows optional student fields without enforcing new required fields and saves via existing API flow', async (t) => {
  // Payload works cleanly even when optional academic/career fields are left blank or filled
  const partialPayload = buildProfileUpdatePayload('student', {
    name: 'Tara Joshi',
    college: 'NIT Calicut',
    department: '',
    gradYear: '2027',
    headline: '',
    phone: '',
    bio: '',
    resumeUrl: '',
    github: '',
    linkedin: '',
  });
  assert.strictEqual(partialPayload.name, 'Tara Joshi');
  assert.strictEqual(partialPayload.college, 'NIT Calicut');
  assert.strictEqual(partialPayload.graduationYear, 2027);

  // Existing /settings page provides feedback for both success and error states on PUT /auth/me
  assert.ok(settingsPageSource.includes('apiRequest("/auth/me", "PUT", payload)'));
  assert.ok(settingsPageSource.includes('Profile settings updated successfully!'));
  assert.ok(settingsPageSource.includes('Failed to update profile settings.'));
  assert.ok(settingsPageSource.includes('Graduation Year'));

  // Server updateProfile persists optional partial updates via existing API without requiring extra fields
  const origFindById = User.findById;
  const origFindByIdAndUpdate = User.findByIdAndUpdate;
  let capturedSet = null;

  User.findById = async () => ({
    _id: 'stu-edit-1',
    role: 'student',
    name: 'Tara Joshi',
    email: 'tara@nitc.ac.in',
  });
  User.findByIdAndUpdate = (id, update) => {
    capturedSet = update.$set;
    return {
      select: async () => ({
        _id: id,
        role: 'student',
        email: 'tara@nitc.ac.in',
        ...update.$set,
      }),
    };
  };

  t.after(() => {
    User.findById = origFindById;
    User.findByIdAndUpdate = origFindByIdAndUpdate;
    // Keep mongoose state untouched
    assert.ok(mongoose);
  });

  const updated = await userService.updateProfile(
    'stu-edit-1',
    partialPayload,
    { actorRole: 'student' }
  );

  assert.strictEqual(capturedSet.college, 'NIT Calicut');
  assert.strictEqual(capturedSet.graduationYear, 2027);
  assert.strictEqual(updated.college, 'NIT Calicut');
  assert.strictEqual(updated.graduationYear, 2027);
});
