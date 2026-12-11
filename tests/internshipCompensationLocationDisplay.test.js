import test from 'node:test';
import assert from 'node:assert/strict';
import { validateInternshipPayload } from '../api/src/validators/internshipValidator.js';
import Internship from '../api/src/models/Internship.js';
import {
  formatStipend,
  formatWorkMode,
  formatLocation,
  getPayPeriodSuffix,
  mapInternship,
  getInternshipStaticParams,
  STATIC_INTERNSHIP_IDS,
} from '../web/src/lib/internshipDeck.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Helper to run validateInternshipPayload
const runValidation = (body, method = 'POST') => {
  let statusCode = null;
  let jsonResponse = null;
  let nextCalled = false;

  const req = { body, method };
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

  validateInternshipPayload(req, res, () => {
    nextCalled = true;
  });

  return { nextCalled, statusCode, jsonResponse, body: req.body };
};

// ──── 1. Work Mode & Location Tests ────

test('Work Mode formatting: formats remote, hybrid, onsite correctly', () => {
  assert.strictEqual(formatWorkMode('remote'), 'Remote');
  assert.strictEqual(formatWorkMode('hybrid'), 'Hybrid');
  assert.strictEqual(formatWorkMode('onsite'), 'On-site');
  assert.strictEqual(formatWorkMode(''), 'On-site');
  assert.strictEqual(formatWorkMode(null), 'On-site');
});

test('Location formatting: hides location for remote mode to prevent duplicate "Remote"', () => {
  assert.strictEqual(formatLocation('Remote', 'remote'), null);
  assert.strictEqual(formatLocation('Bengaluru', 'remote'), null);
  assert.strictEqual(formatLocation('', 'remote'), null);
});

test('Location formatting: omits missing or placeholder locations for onsite/hybrid', () => {
  assert.strictEqual(formatLocation('', 'onsite'), null);
  assert.strictEqual(formatLocation('   ', 'onsite'), null);
  assert.strictEqual(formatLocation('Location not specified', 'onsite'), null);
  assert.strictEqual(formatLocation('Not Specified', 'onsite'), null);
  assert.strictEqual(formatLocation('N/A', 'onsite'), null);
  assert.strictEqual(formatLocation('None', 'onsite'), null);
  assert.strictEqual(formatLocation('-', 'onsite'), null);
  assert.strictEqual(formatLocation('Remote', 'onsite'), null);
});

test('Location formatting: returns valid trimmed locations for onsite/hybrid', () => {
  assert.strictEqual(formatLocation('  Bengaluru, Karnataka  ', 'onsite'), 'Bengaluru, Karnataka');
  assert.strictEqual(formatLocation('Mumbai, India', 'hybrid'), 'Mumbai, India');
  assert.strictEqual(formatLocation('Cyber City, Gurugram', 'onsite'), 'Cyber City, Gurugram');
});

// ──── 2. Compensation Formatting Tests ────

test('Stipend formatting: distinguishes Paid vs Unpaid vs Skill-based', () => {
  assert.strictEqual(formatStipend({ compensationType: 'unpaid' }), 'Unpaid');
  assert.strictEqual(formatStipend({ stipendText: 'Unpaid' }), 'Unpaid');
  assert.strictEqual(formatStipend({ stipend: 'Unpaid' }), 'Unpaid');
  assert.strictEqual(formatStipend({ compensationType: 'skill-based' }), 'Skill-based');
  assert.strictEqual(formatStipend({ stipendText: 'Skill-based' }), 'Skill-based');
});

test('Stipend formatting: formats fixed stipend without duplicate range', () => {
  // Numeric fixed mode
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMode: 'fixed', stipendMin: 10000, stipendMax: 10000 }),
    '₹10,000 / month'
  );

  // Numeric range mode where min equals max
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMode: 'range', stipendMin: 10000, stipendMax: 10000 }),
    '₹10,000 / month'
  );

  // Legacy string containing duplicate range
  assert.strictEqual(
    formatStipend({ stipendText: '₹10,000 - ₹10,000 / month' }),
    '₹10,000 / month'
  );
  assert.strictEqual(
    formatStipend({ stipend: '10,000–10,000' }),
    '₹10,000 / month'
  );
});

test('Stipend formatting: Indian currency comma formatting (en-IN)', () => {
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMode: 'fixed', stipendMin: 100000 }),
    '₹1,00,000 / month'
  );
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMode: 'range', stipendMin: 15000, stipendMax: 25000 }),
    '₹15,000–₹25,000 / month'
  );
});

test('Stipend formatting: Pay periods (monthly, daily, hourly, total)', () => {
  // Monthly (default)
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMin: 20000, payPeriod: 'monthly' }),
    '₹20,000 / month'
  );
  // Daily
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMin: 500, payPeriod: 'daily' }),
    '₹500 / day'
  );
  // Hourly
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMin: 250, payPeriod: 'hourly' }),
    '₹250 / hour'
  );
  // Total
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMin: 50000, payPeriod: 'total' }),
    '₹50,000 total'
  );

  // Ranges with pay periods
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMin: 400, stipendMax: 800, payPeriod: 'daily' }),
    '₹400–₹800 / day'
  );
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMin: 150, stipendMax: 300, payPeriod: 'hourly' }),
    '₹150–₹300 / hour'
  );
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMin: 30000, stipendMax: 60000, payPeriod: 'total' }),
    '₹30,000–₹60,000 total'
  );
});

test('Stipend formatting: older paid postings without payPeriod default to monthly', () => {
  assert.strictEqual(
    formatStipend({ compensationType: 'paid', stipendMin: 12000 }),
    '₹12,000 / month'
  );
  assert.strictEqual(
    formatStipend({ stipendMin: 12000 }),
    '₹12,000 / month'
  );
});

test('Stipend formatting: handles invalid or blank compensation values gracefully', () => {
  assert.strictEqual(formatStipend(null), 'Unpaid');
  assert.strictEqual(formatStipend({}), 'Unpaid');
  assert.strictEqual(formatStipend({ stipendText: '₹0' }), 'Unpaid');
  assert.strictEqual(formatStipend({ stipendText: 'undefined' }), 'Unpaid');
  assert.strictEqual(formatStipend({ stipendText: 'NaN' }), 'Unpaid');
});

// ──── 3. Backend Validator Pay Period Tests ────

test('Backend Validator: defaults payPeriod to monthly for paid internships', () => {
  const result = runValidation({
    role: 'Frontend Developer',
    department: 'Engineering',
    track: 'Development',
    duration: '3 Months',
    skills: ['React'],
    compensationType: 'paid',
    stipendMin: 15000,
    stipendMax: 20000,
  });
  assert.strictEqual(result.nextCalled, true);
  assert.strictEqual(result.body.payPeriod, 'monthly');
  assert.strictEqual(result.body.stipendText, '₹15,000–₹20,000 / month');
});

test('Backend Validator: accepts valid payPeriod options (daily, hourly, total)', () => {
  const daily = runValidation({
    role: 'Data Annotator',
    department: 'AI & Data',
    track: 'Development',
    duration: '1 Month',
    skills: ['Python'],
    compensationType: 'paid',
    payPeriod: 'daily',
    stipendMode: 'fixed',
    stipendMin: 800,
  });
  assert.strictEqual(daily.nextCalled, true);
  assert.strictEqual(daily.body.payPeriod, 'daily');
  assert.strictEqual(daily.body.stipendText, '₹800 / day');

  const hourly = runValidation({
    role: 'Tutor',
    department: 'Engineering',
    track: 'Development',
    duration: '2 Months',
    skills: ['Math'],
    compensationType: 'paid',
    payPeriod: 'hourly',
    stipendMode: 'fixed',
    stipendMin: 300,
  });
  assert.strictEqual(hourly.nextCalled, true);
  assert.strictEqual(hourly.body.payPeriod, 'hourly');
  assert.strictEqual(hourly.body.stipendText, '₹300 / hour');

  const total = runValidation({
    role: 'Project Intern',
    department: 'Engineering',
    track: 'Development',
    duration: '6 Months',
    skills: ['Node.js'],
    compensationType: 'paid',
    payPeriod: 'total',
    stipendMode: 'fixed',
    stipendMin: 50000,
  });
  assert.strictEqual(total.nextCalled, true);
  assert.strictEqual(total.body.payPeriod, 'total');
  assert.strictEqual(total.body.stipendText, '₹50,000 total');
});

test('Backend Validator: collapses duplicate range in stipendText', () => {
  const result = runValidation({
    role: 'QA Intern',
    department: 'Engineering',
    track: 'Development',
    duration: '3 Months',
    skills: ['Cypress'],
    compensationType: 'paid',
    stipendMode: 'range',
    stipendMin: 12000,
    stipendMax: 12000,
  });
  assert.strictEqual(result.nextCalled, true);
  assert.strictEqual(result.body.stipendText, '₹12,000 / month');
});

test('Backend Validator: rejects invalid payPeriod value', () => {
  const result = runValidation({
    role: 'DevOps Intern',
    department: 'Engineering',
    track: 'Development',
    duration: '3 Months',
    skills: ['Docker'],
    compensationType: 'paid',
    payPeriod: 'yearly',
    stipendMin: 10000,
    stipendMax: 15000,
  });
  assert.strictEqual(result.nextCalled, false);
  assert.strictEqual(result.statusCode, 400);
  assert.match(result.jsonResponse.message, /Pay period must be monthly, daily, hourly, or total/);
});

test('Backend Validator: sets payPeriod to null for unpaid, skill-based, and flexible', () => {
  const unpaid = runValidation({
    role: 'Volunteer Intern',
    department: 'Marketing',
    track: 'Development',
    duration: '2 Months',
    skills: ['Social Media'],
    compensationType: 'unpaid',
    payPeriod: 'monthly',
  });
  assert.strictEqual(unpaid.nextCalled, true);
  assert.strictEqual(unpaid.body.payPeriod, null);
  assert.strictEqual(unpaid.body.stipendText, 'Unpaid');

  const skillBased = runValidation({
    role: 'Student Researcher',
    department: 'Engineering',
    track: 'Development',
    duration: '2 Months',
    skills: ['Research'],
    compensationType: 'skill-based',
    payPeriod: 'daily',
  });
  assert.strictEqual(skillBased.nextCalled, true);
  assert.strictEqual(skillBased.body.payPeriod, null);
  assert.strictEqual(skillBased.body.stipendText, 'Skill-based');
});

// ──── 4. Mongoose Schema Pay Period Test ────

test('Mongoose Schema: payPeriod field exists with allowed enum values', () => {
  const schema = Internship.schema.paths;
  assert.ok(schema.payPeriod, 'payPeriod path must exist in Internship schema');
  assert.deepStrictEqual(schema.payPeriod.enumValues, ['monthly', 'daily', 'hourly', 'total', null]);
});

// ──── 5. Student Deck Map Internship Tests ────

test('Deck mapInternship: correctly sets workMode and location without Remote redundancy', () => {
  const remoteItem = {
    _id: 'intern-1',
    role: 'Frontend Engineer',
    company: 'Tech Corp',
    mode: 'remote',
    location: 'Remote',
    compensationType: 'paid',
    stipendMin: 20000,
    stipendMax: 20000,
  };
  const mappedRemote = mapInternship(remoteItem);
  assert.strictEqual(mappedRemote.workMode, 'Remote');
  assert.strictEqual(mappedRemote.location, '');
  assert.strictEqual(mappedRemote.stipend, '₹20,000 / month');

  const onsiteItem = {
    _id: 'intern-2',
    role: 'Backend Engineer',
    company: 'Acme Inc',
    mode: 'onsite',
    location: 'Bengaluru, India',
    compensationType: 'paid',
    payPeriod: 'total',
    stipendMin: 75000,
    stipendMode: 'fixed',
  };
  const mappedOnsite = mapInternship(onsiteItem);
  assert.strictEqual(mappedOnsite.workMode, 'On-site');
  assert.strictEqual(mappedOnsite.location, 'Bengaluru, India');
  assert.strictEqual(mappedOnsite.stipend, '₹75,000 total');
});

// ──── 6. Static Params & Discovery Actions Restoration Tests ────

test('Dynamic Routes: getInternshipStaticParams returns diverse intended IDs for export', async () => {
  const params = await getInternshipStaticParams();
  assert.ok(Array.isArray(params));
  assert.ok(params.length > 5, 'Must not be hardcoded to just one ID');
  const ids = params.map((p) => p.id);
  assert.ok(ids.includes('preview'), 'Must include preview');
  assert.ok(ids.includes('xyphxInternship'), 'Must include corporate seed internships');
  assert.ok(ids.includes('int1'), 'Must include int1');
  assert.ok(ids.includes('67bb8e7d206f4a38b9c1d010'), 'Must include known sample ObjectId');
});

test('Discovery Card Actions: Restored to Skip, Save, and Accept', () => {
  const pageFile = fs.readFileSync(path.resolve(__dirname, '../web/src/app/internships/page.jsx'), 'utf-8');
  assert.ok(pageFile.includes('id="action-skip"'), 'Skip button must exist');
  assert.ok(pageFile.includes('id="action-save"'), 'Save button must exist');
  assert.ok(pageFile.includes('id="action-accept"'), 'Accept button must exist');
  assert.ok(/>\s*Accept\s*</.test(pageFile), 'Accept label must be displayed');
  assert.ok(!pageFile.includes('id="action-apply"'), 'Apply button must not replace Accept action');
  assert.ok(pageFile.includes('right: "accepted"'), 'Right swipe must record accepted action');
  assert.ok(pageFile.includes('left: "rejected"'), 'Left swipe must record rejected action');
});

test('Internship Card: ACCEPT stamp restored, card opens details on click, separate Apply button removed', () => {
  const cardFile = fs.readFileSync(path.resolve(__dirname, '../web/src/features/internships/InternshipCard.jsx'), 'utf-8');
  assert.ok(cardFile.includes('ACCEPT'), 'Accept stamp must be restored');
  assert.ok(!cardFile.includes('APPLY\n        </motion.div>'), 'Apply stamp must be removed');
  assert.ok(cardFile.includes('onTap={isTopCard ? handleOpenDetails : undefined}'), 'Card must open details on tap/click');
  assert.ok(cardFile.includes('/internships/details?id='), 'Details navigation must support postings added after a static build');
  assert.ok(cardFile.includes('tabIndex={isTopCard ? 0 : -1}'), 'Card must be keyboard accessible');
  assert.ok(!cardFile.includes('title="View posting details and apply"'), 'Separate Apply button must be removed from footer');
});
