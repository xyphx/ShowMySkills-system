import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import User from '../api/src/models/User.js';
import Internship from '../api/src/models/Internship.js';
import Application from '../api/src/models/Application.js';
import { applicationController } from '../api/src/controllers/applicationController.js';
import {
  getMyDefaultApplicationQuestions,
  updateMyDefaultApplicationQuestions,
  createNewInternship,
  updateExistingInternship,
} from '../api/src/controllers/internshipController.js';
import { uploadController } from '../api/src/controllers/uploadController.js';
import {
  createInternship,
  updateCompanyDefaultQuestions,
} from '../api/src/services/internshipService.js';
import {
  MAX_RESUME_BYTES as SERVER_MAX_RESUME_BYTES,
  normalizeAndValidateQuestions,
  validateAndSnapshotSubmission,
  validateResumeUploadMetadata,
} from '../api/src/utils/applicationQuestions.js';
import {
  MAX_RESUME_BYTES,
  applyReplacementResumeToBasicDetails,
  getCompanyLogoAltText,
  prefillBasicDetailsFromUser,
  getAvailableStudentResumes,
  getApplicationSteps,
  resolveCompanyLogoUrl,
  resolveInitialPortalResume,
  shouldShowCompanyLogo,
  validateBasicDetailsStep,
  validateCompanyQuestionsStep,
  validateResumeFile,
  reorderQuestionItem,
  buildApplyPayload,
} from '../web/src/features/applications/applicationQuestionsHelper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const portalPath = path.resolve(__dirname, '../web/src/components/StudentApplicationPortal.jsx');
const resumeManagerPath = path.resolve(__dirname, '../web/src/components/ResumeManager.jsx');
const detailClientPath = path.resolve(__dirname, '../web/src/app/internships/[id]/InternshipDetailClient.jsx');
const uploadServicePath = path.resolve(__dirname, '../api/src/services/uploadService.js');
const uploadRoutesPath = path.resolve(__dirname, '../api/src/routes/uploadRoutes.js');
const portalSource = fs.readFileSync(portalPath, 'utf-8');
const resumeManagerSource = fs.readFileSync(resumeManagerPath, 'utf-8');
const detailClientSource = fs.readFileSync(detailClientPath, 'utf-8');
const uploadServiceSource = fs.readFileSync(uploadServicePath, 'utf-8');
const uploadRoutesSource = fs.readFileSync(uploadRoutesPath, 'utf-8');

const createMockResponse = () => {
  const res = {
    statusCode: 200,
    body: null,
  };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

// ─────────────────────────────────────────────────────────────
// 1. PREFILLING BASIC DETAILS & APPLICATION-ONLY EDITS
// ─────────────────────────────────────────────────────────────

test('Basic Details: prefills from student profile and edits apply only to application without modifying User profile', async (t) => {
  const studentProfile = {
    _id: 'stu-1',
    role: 'student',
    name: 'Saved Student Name',
    college: 'Saved State University',
    email: 'saved@uni.edu',
    resumeUrl: 'https://cdn.example.com/resumes/saved-cv.pdf',
    applicationResumes: [],
    reputationScore: 91,
    skills: [{ name: 'React' }, { name: 'Node.js' }],
  };

  // Client prefill check
  const prefilled = prefillBasicDetailsFromUser(studentProfile);
  assert.equal(prefilled.name, 'Saved Student Name');
  assert.equal(prefilled.college, 'Saved State University');
  assert.equal(prefilled.email, 'saved@uni.edu');
  assert.equal(prefilled.resumeUrl, 'https://cdn.example.com/resumes/saved-cv.pdf');

  // Step 1 validation check
  assert.equal(validateBasicDetailsStep(prefilled).isValid, true);
  assert.equal(
    validateBasicDetailsStep({ ...prefilled, college: '' }).isValid,
    false
  );

  // Server application submit with edited basicDetails must NOT mutate User
  const origInternshipFindById = Internship.findById;
  const origInternshipFindByIdAndUpdate = Internship.findByIdAndUpdate;
  const origUserFindById = User.findById;
  const origUserFindByIdAndUpdate = User.findByIdAndUpdate;
  const origAppFindOne = Application.findOne;
  const origAppCreate = Application.create;

  let userMutated = false;
  let createdApp = null;

  Internship.findById = async () => ({
    _id: 'int-1',
    role: 'Frontend Intern',
    company: 'Acme Labs',
    postedBy: 'comp-1',
    status: 'active',
    applicationQuestions: [],
  });
  Internship.findByIdAndUpdate = async () => ({});
  User.findById = async () => studentProfile;
  User.findByIdAndUpdate = async () => {
    userMutated = true;
    return studentProfile;
  };
  Application.findOne = async () => null;
  Application.create = async (payload) => {
    createdApp = payload;
    return { _id: 'app-1', ...payload };
  };

  t.after(() => {
    Internship.findById = origInternshipFindById;
    Internship.findByIdAndUpdate = origInternshipFindByIdAndUpdate;
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserFindByIdAndUpdate;
    Application.findOne = origAppFindOne;
    Application.create = origAppCreate;
  });

  const res = createMockResponse();
  await applicationController.apply(
    {
      user: { id: 'stu-1', role: 'student' },
      body: {
        internshipId: 'int-1',
        basicDetails: {
          name: 'Custom Application Name',
          college: 'Updated Campus Name',
          email: 'custom-contact@uni.edu',
          resumeUrl: 'https://cdn.example.com/resumes/saved-cv.pdf',
          resumeName: 'saved-cv.pdf',
        },
        answers: [],
      },
    },
    res,
    (err) => {
      throw err;
    }
  );

  assert.equal(res.statusCode, 201);
  assert.equal(userMutated, false, 'Student profile must NEVER be modified on application');
  assert.equal(studentProfile.name, 'Saved Student Name');
  assert.equal(studentProfile.college, 'Saved State University');
  assert.equal(createdApp.basicDetails.name, 'Custom Application Name');
  assert.equal(createdApp.basicDetails.college, 'Updated Campus Name');
  assert.equal(createdApp.basicDetails.email, 'custom-contact@uni.edu');
});

// ─────────────────────────────────────────────────────────────
// 2. RESUME SELECTION, SCOPED UPLOAD, & OWNERSHIP AUTHORIZATION
// ─────────────────────────────────────────────────────────────

test('Resumes: supports application-scoped upload without overwriting profile resume and enforces server ownership', async (t) => {
  const userWithResumes = {
    _id: 'stu-2',
    role: 'student',
    name: 'Mia Patel',
    college: 'NIT Calicut',
    email: 'mia@nitc.ac.in',
    resumeUrl: '/uploads/resumes/profile-main.pdf',
    resumeFileId: 'fid-profile',
    applicationResumes: [
      {
        url: '/uploads/resumes/tailored-fe.pdf',
        originalName: 'Tailored Frontend CV.pdf',
      },
    ],
  };

  const choices = getAvailableStudentResumes(userWithResumes);
  assert.equal(choices.length, 2);
  assert.equal(choices[0].source, 'Saved Profile Resume');
  assert.equal(choices[1].name, 'Tailored Frontend CV.pdf');

  // Verify uploadController with scope='application' appends to applicationResumes without modifying resumeUrl
  const origUserFindById = User.findById;
  const origUserFindByIdAndUpdate = User.findByIdAndUpdate;
  let capturedUpdateOp = null;

  User.findById = () => ({
    select: () => ({
      lean: async () => {
        throw new Error('Should not inspect/delete profile resumeFileId during application-scoped upload');
      },
    }),
  });
  User.findByIdAndUpdate = async (id, op) => {
    capturedUpdateOp = op;
    return userWithResumes;
  };

  t.after(() => {
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserFindByIdAndUpdate;
  });

  const resUpload = createMockResponse();
  await uploadController.handleResumeUpload(
    {
      user: { id: 'stu-2', role: 'student' },
      query: { scope: 'application' },
      body: {},
      file: {
        filename: 'role-specific-123.pdf',
        originalname: 'Role Specific.pdf',
        mimetype: 'application/pdf',
        size: 51200,
      },
      protocol: 'http',
      get: () => 'localhost:5000',
    },
    resUpload,
    (err) => {
      throw err;
    }
  );

  assert.equal(resUpload.statusCode, 201);
  assert(capturedUpdateOp.$push?.applicationResumes, 'Must record uploaded resume in applicationResumes');
  assert.equal(capturedUpdateOp.$set, undefined, 'Must not overwrite profile resumeUrl');

  // Server ownership check on apply: reject resume belonging to another user
  const origIntFindById = Internship.findById;
  const origAppFindOne = Application.findOne;
  Internship.findById = async () => ({
    _id: 'int-1',
    role: 'Backend Intern',
    company: 'Corp',
    status: 'active',
    applicationQuestions: [],
  });
  User.findById = async () => userWithResumes;
  Application.findOne = async () => null;

  t.after(() => {
    Internship.findById = origIntFindById;
    Application.findOne = origAppFindOne;
  });

  const resForbiddenResume = createMockResponse();
  await applicationController.apply(
    {
      user: { id: 'stu-2', role: 'student' },
      body: {
        internshipId: 'int-1',
        basicDetails: {
          name: 'Mia Patel',
          college: 'NIT Calicut',
          email: 'mia@nitc.ac.in',
          resumeUrl: '/uploads/resumes/someone-elses-resume.pdf',
        },
        answers: [],
      },
    },
    resForbiddenResume,
    (err) => {
      throw err;
    }
  );
  assert.equal(resForbiddenResume.statusCode, 403);
});

// ─────────────────────────────────────────────────────────────
// 3. COMPANY DEFAULTS & POSTING OVERRIDES
// ─────────────────────────────────────────────────────────────

test('Company Questions: validates defaults, inherits onto new postings, supports posting overrides, and preserves existing postings', async (t) => {
  const defaultQuestions = [
    { id: 'q1', prompt: 'Why do you want to join our team?', type: 'long_text', required: true },
    { id: 'q2', prompt: 'Are you available for 6 months?', type: 'yes_no', required: true },
    {
      id: 'q3',
      prompt: 'Preferred focus area',
      type: 'multiple_choice',
      required: false,
      options: ['Frontend', 'Backend', 'Full Stack'],
    },
  ];

  // Reordering helper check
  const reordered = reorderQuestionItem(defaultQuestions, 0, 2);
  assert.equal(reordered[2].id, 'q1');

  // Reject invalid multiple choice with fewer than 2 options
  assert.throws(
    () =>
      normalizeAndValidateQuestions([
        { id: 'bad', prompt: 'Pick one', type: 'multiple_choice', options: ['Only One'] },
      ]),
    (err) => err.statusCode === 400
  );

  const origUserFindById = User.findById;
  const origUserFindByIdAndUpdate = User.findByIdAndUpdate;
  const origInternshipCreate = Internship.create;
  const origInternshipUpdateMany = Internship.updateMany;

  let storedCompanyDefaults = [];
  let updateManyCalled = false;

  User.findById = (id) => {
    const doc =
      id === 'comp-1'
        ? {
            _id: 'comp-1',
            role: 'company',
            companyProfile: { defaultApplicationQuestions: storedCompanyDefaults },
          }
        : null;
    const promise = Promise.resolve(doc);
    promise.select = async () => doc;
    return promise;
  };
  User.findByIdAndUpdate = (id, update) => {
    storedCompanyDefaults = update.$set['companyProfile.defaultApplicationQuestions'];
    return {
      select: async () => ({
        _id: id,
        companyProfile: { defaultApplicationQuestions: storedCompanyDefaults },
      }),
    };
  };
  Internship.updateMany = async () => {
    updateManyCalled = true;
    return {};
  };

  let createdPosting = null;
  Internship.create = async (payload) => {
    createdPosting = { _id: 'int-new', ...payload };
    return createdPosting;
  };

  t.after(() => {
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserFindByIdAndUpdate;
    Internship.create = origInternshipCreate;
    Internship.updateMany = origInternshipUpdateMany;
  });

  // 1. Update company default questions
  const savedDefaults = await updateCompanyDefaultQuestions('comp-1', defaultQuestions);
  assert.equal(savedDefaults.length, 3);
  assert.equal(updateManyCalled, false, 'Updating company defaults must NEVER bulk-mutate existing postings');

  // 2. Creating a new posting without explicit applicationQuestions inherits company defaults
  const inheritedPosting = await createInternship(
    {
      role: 'Platform Engineering Intern',
      company: 'Acme',
      mode: 'remote',
      duration: '3 Months',
      skills: ['TypeScript'],
    },
    'comp-1'
  );
  assert.equal(inheritedPosting.usesCompanyDefaultQuestions, true);
  assert.equal(inheritedPosting.applicationQuestions.length, 3);
  assert.equal(inheritedPosting.applicationQuestions[0].prompt, defaultQuestions[0].prompt);

  // 3. Creating a posting with explicit overrides stores posting-specific questions
  const customPosting = await createInternship(
    {
      role: 'Design Intern',
      company: 'Acme',
      mode: 'remote',
      duration: '2 Months',
      skills: ['Figma'],
      applicationQuestions: [
        { id: 'custom-1', prompt: 'Share your portfolio URL', type: 'short_text', required: true },
      ],
    },
    'comp-1'
  );
  assert.equal(customPosting.usesCompanyDefaultQuestions, false);
  assert.equal(customPosting.applicationQuestions.length, 1);
  assert.equal(customPosting.applicationQuestions[0].id, 'custom-1');
});

// ─────────────────────────────────────────────────────────────
// 4. REQUIRED QUESTION VALIDATION & IMMUTABLE SNAPSHOTS
// ─────────────────────────────────────────────────────────────

test('Validation & Snapshots: validates required answers and preserves application snapshot when posting changes later', async (t) => {
  const postingQuestions = [
    { id: 'q-short', prompt: 'Current GPA', type: 'short_text', required: true, options: [], order: 0 },
    { id: 'q-yn', prompt: 'Relocate if needed?', type: 'yes_no', required: true, options: [], order: 1 },
    {
      id: 'q-mc',
      prompt: 'Track preference',
      type: 'multiple_choice',
      required: true,
      options: ['Web', 'Mobile'],
      order: 2,
    },
    { id: 'q-opt', prompt: 'Anything else?', type: 'long_text', required: false, options: [], order: 3 },
  ];

  // Frontend Step 2 validator catches missing required answers
  const step2Invalid = validateCompanyQuestionsStep(postingQuestions, {
    'q-short': '8.9',
    'q-yn': 'yes',
    // missing q-mc
  });
  assert.equal(step2Invalid.isValid, false);
  assert(step2Invalid.errors['q-mc']);

  const payloadBuilt = buildApplyPayload({
    internshipId: 'int-snap',
    basicDetails: {
      name: 'Riya Verma',
      college: 'IIT Madras',
      email: 'riya@iitm.ac.in',
      resumeUrl: '/uploads/resumes/riya.pdf',
    },
    questions: postingQuestions,
    answersMap: {
      'q-short': '8.9',
      'q-yn': 'yes',
      'q-mc': 'Web',
    },
  });
  assert.equal(payloadBuilt.answers.length, 3);

  // Server validator rejects invalid questionId & invalid option
  assert.throws(
    () =>
      validateAndSnapshotSubmission(postingQuestions, [
        { questionId: 'unknown-q', answer: 'hack' },
      ]),
    (err) => err.statusCode === 400
  );
  assert.throws(
    () =>
      validateAndSnapshotSubmission(postingQuestions, [
        { questionId: 'q-short', answer: '8.9' },
        { questionId: 'q-yn', answer: 'yes' },
        { questionId: 'q-mc', answer: 'Nonexistent Choice' },
      ]),
    (err) => err.statusCode === 400
  );

  // Full apply controller persists snapshot; subsequent edits to postingQuestions do not mutate saved application
  const livePosting = {
    _id: 'int-snap',
    role: 'Web Intern',
    company: 'TechNova',
    postedBy: 'comp-9',
    status: 'active',
    applicationQuestions: postingQuestions,
  };

  const origIntFindById = Internship.findById;
  const origIntFindByIdAndUpdate = Internship.findByIdAndUpdate;
  const origUserFindById = User.findById;
  const origAppFindOne = Application.findOne;
  const origAppCreate = Application.create;

  let savedAppRecord = null;

  Internship.findById = async () => livePosting;
  Internship.findByIdAndUpdate = async () => ({});
  User.findById = async () => ({
    _id: 'stu-snap',
    role: 'student',
    name: 'Riya Verma',
    college: 'IIT Madras',
    email: 'riya@iitm.ac.in',
    resumeUrl: '/uploads/resumes/riya.pdf',
  });
  Application.findOne = async () => null;
  Application.create = async (doc) => {
    savedAppRecord = JSON.parse(JSON.stringify(doc));
    return { _id: 'app-snap', ...savedAppRecord };
  };

  t.after(() => {
    Internship.findById = origIntFindById;
    Internship.findByIdAndUpdate = origIntFindByIdAndUpdate;
    User.findById = origUserFindById;
    Application.findOne = origAppFindOne;
    Application.create = origAppCreate;
  });

  const res = createMockResponse();
  await applicationController.apply(
    {
      user: { id: 'stu-snap', role: 'student' },
      body: payloadBuilt,
    },
    res,
    (err) => {
      throw err;
    }
  );
  assert.equal(res.statusCode, 201);
  assert.equal(savedAppRecord.questionSnapshots.length, 4);
  assert.equal(savedAppRecord.answers.length, 3);

  // Mutate live posting questions later
  livePosting.applicationQuestions[0].prompt = 'MUTATED QUESTION TEXT';
  livePosting.applicationQuestions.push({
    id: 'q-extra',
    prompt: 'Added later',
    type: 'short_text',
    required: true,
  });

  // Snapshot remains identical to submission time
  assert.equal(savedAppRecord.questionSnapshots.length, 4);
  assert.equal(savedAppRecord.questionSnapshots[0].prompt, 'Current GPA');
});

// ─────────────────────────────────────────────────────────────
// 5. AUTHORIZATION, ELIGIBILITY, & LEGACY COMPATIBILITY
// ─────────────────────────────────────────────────────────────

test('Authorization & Compatibility: enforces company ownership, student-only apply, active posting status, and legacy compatibility', async (t) => {
  // 1. Non-company rejected from company default questions endpoints
  const resDefaultGet = createMockResponse();
  await getMyDefaultApplicationQuestions(
    { user: { id: 'stu-1', role: 'student' } },
    resDefaultGet,
    () => {}
  );
  assert.equal(resDefaultGet.statusCode, 403);

  const resDefaultPut = createMockResponse();
  await updateMyDefaultApplicationQuestions(
    { user: { id: 'admin-1', role: 'admin' }, body: { questions: [] } },
    resDefaultPut,
    () => {}
  );
  assert.equal(resDefaultPut.statusCode, 403);

  // 2. Non-company rejected from creating posting
  const resCreatePost = createMockResponse();
  await createNewInternship(
    { user: { id: 'stu-1', role: 'student' }, body: { role: 'Intern' } },
    resCreatePost,
    () => {}
  );
  assert.equal(resCreatePost.statusCode, 403);

  // 3. Company cannot edit another company's posting questions
  const origIntFindById = Internship.findById;
  Internship.findById = () => ({
    lean: async () => ({
      _id: '507f1f77bcf86cd799439011',
      postedBy: 'comp-owner-1',
      status: 'active',
    }),
  });
  t.after(() => {
    Internship.findById = origIntFindById;
  });

  const resEditOther = createMockResponse();
  await updateExistingInternship(
    {
      params: { id: '507f1f77bcf86cd799439011' },
      user: { id: 'comp-attacker-2', role: 'company' },
      body: { applicationQuestions: [] },
    },
    resEditOther,
    () => {}
  );
  assert.equal(resEditOther.statusCode, 403);

  // 4. Non-student cannot submit internship application
  const resCompanyApply = createMockResponse();
  await applicationController.apply(
    { user: { id: 'comp-1', role: 'company' }, body: { internshipId: 'int-1' } },
    resCompanyApply,
    () => {}
  );
  assert.equal(resCompanyApply.statusCode, 403);

  // 5. Closed posting rejects new applications + legacy payload still works on active posting
  const origUserFindById = User.findById;
  const origAppFindOne = Application.findOne;
  const origAppCreate = Application.create;
  const origIntUpdate = Internship.findByIdAndUpdate;

  let postingStatus = 'closed';
  Internship.findById = async () => ({
    _id: 'int-legacy',
    role: 'QA Intern',
    company: 'Legacy Corp',
    postedBy: 'comp-1',
    status: postingStatus,
    applicationQuestions: [],
  });
  Internship.findByIdAndUpdate = async () => ({});
  User.findById = async () => ({
    _id: 'stu-legacy',
    role: 'student',
    name: 'Legacy Student',
    email: 'legacy@uni.edu',
    college: 'Old College',
    resumeUrl: '',
  });
  Application.findOne = async () => null;
  Application.create = async (doc) => ({ _id: 'app-legacy', ...doc });

  t.after(() => {
    User.findById = origUserFindById;
    Application.findOne = origAppFindOne;
    Application.create = origAppCreate;
    Internship.findByIdAndUpdate = origIntUpdate;
  });

  const resClosed = createMockResponse();
  await applicationController.apply(
    { user: { id: 'stu-legacy', role: 'student' }, body: { internshipId: 'int-legacy' } },
    resClosed,
    (err) => {
      throw err;
    }
  );
  assert.equal(resClosed.statusCode, 400);

  // Reopen & test legacy { internshipId, notes } compatibility
  postingStatus = 'active';
  const resLegacy = createMockResponse();
  await applicationController.apply(
    {
      user: { id: 'stu-legacy', role: 'student' },
      body: { internshipId: 'int-legacy', notes: 'Legacy cover note' },
    },
    resLegacy,
    (err) => {
      throw err;
    }
  );
  assert.equal(resLegacy.statusCode, 201);
  assert.equal(resLegacy.body.data.notes, 'Legacy cover note');
  assert.equal(resLegacy.body.data.basicDetails.name, 'Legacy Student');
});

test('UI Portal Integration: InternshipDetailClient replaces confirmation popup with adaptive StudentApplicationPortal and keeps Submit Application as the single apply CTA', () => {
  assert(detailClientSource.includes('StudentApplicationPortal'));
  assert(!detailClientSource.includes('Apply Notes Modal'));
  assert(!detailClientSource.includes('Apply Now'));
  assert(!detailClientSource.includes('Apply on Portal'));
  assert(detailClientSource.includes('Submit Application'));
  const applyModalTriggerCount = (detailClientSource.match(/onClick=\{\(\) => setShowApplyModal\(true\)\}/g) || []).length;
  assert.equal(applyModalTriggerCount, 1);
  assert(detailClientSource.includes('flex-col sm:flex-row sm:items-start justify-between'));
  assert(detailClientSource.includes('flex flex-col sm:items-end gap-2 shrink-0'));
  assert(detailClientSource.includes('Applied {applicationStatus'));
  assert(detailClientSource.includes('Application Active'));
  assert(portalSource.includes('getApplicationSteps'));
  assert(portalSource.includes('Basic Details'));
  assert(portalSource.includes('Company Questions'));
  assert(portalSource.includes('href="/student/applications"'));
  const stepsWithQuestions = getApplicationSteps([{ id: 'q1', prompt: 'Why?', type: 'short_text' }]);
  assert(stepsWithQuestions.some((s) => s.title === 'Review & Submit'));
});

// ─────────────────────────────────────────────────────────────
// 6. PDF-ONLY + 5 MB RESUME RULES, LEGACY SAFETY & SHARED VALIDATION
// ─────────────────────────────────────────────────────────────

test('Resume Upload Rules: enforces PDF-only (extension + MIME) and 5 MB max in client & server without deleting/replacing on failure', async (t) => {
  assert.equal(MAX_RESUME_BYTES, 5 * 1024 * 1024);
  assert.equal(SERVER_MAX_RESUME_BYTES, 5 * 1024 * 1024);

  // Client validation: accept valid PDF under 5 MB
  assert.equal(
    validateResumeFile({
      name: 'my_resume.pdf',
      type: 'application/pdf',
      size: 2 * 1024 * 1024,
    }).isValid,
    true
  );

  // Client validation: reject DOCX even if small, and reject spoofed MIME or extension
  assert.equal(
    validateResumeFile({
      name: 'resume.docx',
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      size: 1024,
    }).isValid,
    false
  );
  assert.equal(
    validateResumeFile({
      name: 'fake.pdf',
      type: 'image/png',
      size: 1024,
    }).isValid,
    false
  );
  assert.equal(
    validateResumeFile({
      name: 'renamed.txt',
      type: 'application/pdf',
      size: 1024,
    }).isValid,
    false
  );

  // Client validation: reject > 5 MB
  assert.equal(
    validateResumeFile({
      name: 'huge.pdf',
      type: 'application/pdf',
      size: 5 * 1024 * 1024 + 1,
    }).isValid,
    false
  );

  // Both profile upload (ResumeManager) and application portal share validateResumeFile, accept=".pdf,application/pdf", and "Max 5 MB" label
  assert(resumeManagerSource.includes('validateResumeFile'));
  assert(resumeManagerSource.includes('accept=".pdf,application/pdf"'));
  assert(resumeManagerSource.includes('PDF only • Max 5 MB'));
  assert(portalSource.includes('validateResumeFile'));
  assert(portalSource.includes('accept=".pdf,application/pdf"'));
  assert(portalSource.includes('PDF only • Max 5 MB'));

  // Server multer config & route middleware enforce PDF + 5MB
  assert(uploadServiceSource.includes('MAX_RESUME_BYTES'));
  assert(uploadServiceSource.includes('validateResumeUploadMetadata'));
  assert(uploadRoutesSource.includes('LIMIT_FILE_SIZE'));

  // Server metadata validator rejects wrong extension, wrong MIME, and oversized files
  assert.equal(
    validateResumeUploadMetadata({
      originalname: 'cv.docx',
      mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      size: 5000,
    }).isValid,
    false
  );
  assert.equal(
    validateResumeUploadMetadata({
      originalname: 'spoof.pdf',
      mimetype: 'text/plain',
      size: 5000,
    }).isValid,
    false
  );
  assert.equal(
    validateResumeUploadMetadata({
      originalname: 'big.pdf',
      mimetype: 'application/pdf',
      size: 5 * 1024 * 1024 + 100,
    }).isValid,
    false
  );

  // When server upload fails validation, existing User resumeUrl/resumeFileId is NEVER deleted or mutated
  const origUserFindById = User.findById;
  const origUserFindByIdAndUpdate = User.findByIdAndUpdate;
  let userInspectedForDelete = false;
  let userUpdated = false;

  User.findById = () => {
    userInspectedForDelete = true;
    return { select: () => ({ lean: async () => ({ resumeFileId: 'existing-fid' }) }) };
  };
  User.findByIdAndUpdate = async () => {
    userUpdated = true;
    return {};
  };

  t.after(() => {
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserFindByIdAndUpdate;
  });

  const resWrongMime = createMockResponse();
  await uploadController.handleResumeUpload(
    {
      user: { id: 'stu-keep', role: 'student' },
      query: { scope: 'profile' },
      file: {
        filename: 'spoof.pdf',
        originalname: 'spoof.pdf',
        mimetype: 'application/msword',
        size: 12000,
      },
    },
    resWrongMime,
    (err) => {
      throw err;
    }
  );
  assert.equal(resWrongMime.statusCode, 400);
  assert.equal(userInspectedForDelete, false);
  assert.equal(userUpdated, false);

  const resTooBig = createMockResponse();
  await uploadController.handleResumeUpload(
    {
      user: { id: 'stu-keep', role: 'student' },
      query: { scope: 'application' },
      file: {
        filename: 'large.pdf',
        originalname: 'large.pdf',
        mimetype: 'application/pdf',
        size: 6 * 1024 * 1024,
      },
    },
    resTooBig,
    (err) => {
      throw err;
    }
  );
  assert.equal(resTooBig.statusCode, 400);
  assert.equal(userInspectedForDelete, false);
  assert.equal(userUpdated, false);
});

test('Legacy Non-PDF & Unified Resume Display: preserves legacy files visibly without allowing selection and avoids duplicate Submitting resume box', async (t) => {
  const userWithLegacy = {
    _id: 'stu-legacy-doc',
    role: 'student',
    name: 'Devika Nair',
    college: 'CUSAT',
    email: 'devika@cusat.ac.in',
    resumeUrl: '/uploads/resumes/legacy-resume.docx',
    applicationResumes: [
      {
        url: '/uploads/resumes/old-notes.doc',
        originalName: 'Old Resume.doc',
      },
      {
        url: '/uploads/resumes/updated-cv.pdf',
        originalName: 'Updated CV.pdf',
      },
    ],
  };

  // Legacy non-PDF profile resume must NOT be preselected for new applications
  const prefilled = prefillBasicDetailsFromUser(userWithLegacy);
  assert.equal(prefilled.resumeUrl, '');

  // All resumes remain visible (not deleted), but non-PDFs are marked unselectable
  const available = getAvailableStudentResumes(userWithLegacy);
  assert.equal(available.length, 3);
  const docxEntry = available.find((r) => r.url.endsWith('.docx'));
  const docEntry = available.find((r) => r.url.endsWith('.doc'));
  const pdfEntry = available.find((r) => r.url.endsWith('.pdf'));
  assert.equal(docxEntry.isSelectable, false);
  assert.equal(docxEntry.isLegacyNonPdf, true);
  assert.equal(docEntry.isSelectable, false);
  assert.equal(pdfEntry.isSelectable, true);

  // Client validator blocks submitting a non-PDF URL
  const legacyStepCheck = validateBasicDetailsStep({
    name: 'Devika Nair',
    college: 'CUSAT',
    email: 'devika@cusat.ac.in',
    resumeUrl: '/uploads/resumes/legacy-resume.docx',
  });
  assert.equal(legacyStepCheck.isValid, false);
  assert(legacyStepCheck.errors.resumeUrl);

  // Server apply also blocks selecting a legacy non-PDF file without touching User.resumeUrl
  const origIntFindById = Internship.findById;
  const origUserFindById = User.findById;
  const origAppFindOne = Application.findOne;
  Internship.findById = async () => ({
    _id: 'int-pdf',
    role: 'Backend Intern',
    company: 'Corp',
    status: 'active',
    applicationQuestions: [],
  });
  User.findById = async () => userWithLegacy;
  Application.findOne = async () => null;
  t.after(() => {
    Internship.findById = origIntFindById;
    User.findById = origUserFindById;
    Application.findOne = origAppFindOne;
  });

  const resLegacyApply = createMockResponse();
  await applicationController.apply(
    {
      user: { id: 'stu-legacy-doc', role: 'student' },
      body: {
        internshipId: 'int-pdf',
        basicDetails: {
          name: 'Devika Nair',
          college: 'CUSAT',
          email: 'devika@cusat.ac.in',
          resumeUrl: '/uploads/resumes/legacy-resume.docx',
        },
        answers: [],
      },
    },
    resLegacyApply,
    (err) => {
      throw err;
    }
  );
  assert.equal(resLegacyApply.statusCode, 400);

  // Profile PDF resume default selection & single replacement behavior (no duplicate list)
  const pdfProfileUser = {
    _id: 'stu-pdf-profile',
    name: 'Ananya Rao',
    college: 'NITK',
    email: 'ananya@nitk.edu.in',
    resumeUrl: '/uploads/resumes/profile-cv.pdf',
  };
  const initialResolution = resolveInitialPortalResume(pdfProfileUser);
  assert.equal(initialResolution.activeResume.url, '/uploads/resumes/profile-cv.pdf');
  assert.equal(initialResolution.activeResume.source, 'Saved Profile Resume');
  assert.equal(initialResolution.legacyProfileResume, null);

  const initialBasic = prefillBasicDetailsFromUser(pdfProfileUser);
  const replacedBasic = applyReplacementResumeToBasicDetails(initialBasic, {
    url: '/uploads/resumes/role-replacement.pdf',
    originalName: 'Role Replacement.pdf',
  });
  assert.equal(replacedBasic.resumeUrl, '/uploads/resumes/role-replacement.pdf');
  assert.equal(replacedBasic.resumeName, 'Role Replacement.pdf');
  assert.equal(replacedBasic.resumeSource, 'Uploaded for This Application');
  assert.equal(pdfProfileUser.resumeUrl, '/uploads/resumes/profile-cv.pdf');

  // Single unified resume display in portal: no duplicate list, no "Submitting resume:" box, removed helper copy
  assert(!portalSource.includes('availableResumes'));
  assert(!portalSource.includes('Submitting resume:'));
  assert(!portalSource.includes('Choose which single PDF resume to send'));
  assert(portalSource.includes('Replace / Upload PDF'));
  assert(
    portalSource.includes(
      'This replacement is for this application only; your profile resume will remain unchanged.'
    )
  );
  assert(portalSource.includes('Legacy Non-PDF'));
});

// ─────────────────────────────────────────────────────────────
// 7. HIDE QUESTIONS STEP WHEN UNNECESSARY, REVIEW LINKS & PRIVACY
// ─────────────────────────────────────────────────────────────

test('Adaptive Steps, Review Links & Privacy Copy: omits Company Questions when posting has 0 questions, links policy pages, and renders clickable review links', () => {
  const twoSteps = getApplicationSteps([]);
  assert.deepEqual(
    twoSteps.map((s) => s.title),
    ['Basic Details', 'Review & Submit']
  );
  assert.equal(twoSteps[1].stepNumber, 2);

  const threeSteps = getApplicationSteps([
    { id: 'q1', prompt: 'Why us?', type: 'short_text', required: true },
  ]);
  assert.deepEqual(
    threeSteps.map((s) => s.title),
    ['Basic Details', 'Company Questions', 'Review & Submit']
  );
  assert.equal(threeSteps[2].stepNumber, 3);

  // Basic Details removes redundant Profile Links heading and subtext while retaining fields
  assert(!portalSource.includes('Profile Links <span'));
  assert(!portalSource.includes('Profile Links (Optional)'));
  assert(!portalSource.includes('Include relevant links for this application.'));
  assert(portalSource.includes('apply-basic-github'));
  assert(portalSource.includes('apply-basic-linkedin'));
  assert(portalSource.includes('apply-basic-portfolio'));

  // UI hides empty questions step, review section ("Company Questions (0)" / empty-state removed), and skips straight to Review
  assert(portalSource.includes('hasQuestions ? "questions" : "review"'));
  assert(portalSource.includes('{hasQuestions && ('));
  assert(!portalSource.includes('No screening questions required.'));
  assert(!portalSource.includes('No Role-Specific Screening Questions'));

  // Review & Submit has clickable resume View link, safe external attributes on profile links, required consent, and Privacy Policy / Terms links
  assert(portalSource.includes('href={basicDetails.resumeUrl}'));
  assert(portalSource.includes('href={basicDetails.githubUrl.trim()}'));
  assert(portalSource.includes('href={basicDetails.linkedinUrl.trim()}'));
  assert(portalSource.includes('href={basicDetails.portfolioUrl.trim()}'));
  assert(portalSource.includes('rel="noopener noreferrer"'));
  assert(portalSource.includes('disabled={submitting || !explicitConfirm}'));
  assert(
    portalSource.includes(
      'Your application will be handled by the recruiter under their privacy terms and by ShowMySkills under our'
    )
  );
  assert(portalSource.includes('href="/privacy"'));
  assert(portalSource.includes('href="/terms"'));
  assert(portalSource.includes('underline'));
});

// ─────────────────────────────────────────────────────────────
// 8. OPTIONAL PROFILE LINKS (GITHUB, LINKEDIN, PORTFOLIO)
// ─────────────────────────────────────────────────────────────

test('Optional Profile Links: prefills from profile, validates URLs, omits blanks, avoids mutating User profile, and saves submitted links', async (t) => {
  const studentProfile = {
    _id: 'stu-links',
    role: 'student',
    name: 'Karan Mehta',
    college: 'IIIT Hyderabad',
    email: 'karan@iiit.ac.in',
    resumeUrl: '/uploads/resumes/karan.pdf',
    githubUrl: 'https://github.com/karan-saved',
    linkedinUrl: 'https://linkedin.com/in/karan-saved',
    portfolioUrl: 'https://karan.dev',
  };

  // Prefill from saved profile
  const prefilled = prefillBasicDetailsFromUser(studentProfile);
  assert.equal(prefilled.githubUrl, 'https://github.com/karan-saved');
  assert.equal(prefilled.linkedinUrl, 'https://linkedin.com/in/karan-saved');
  assert.equal(prefilled.portfolioUrl, 'https://karan.dev');

  // Client validation accepts blanks or valid http/https URLs, rejects malformed URLs
  assert.equal(
    validateBasicDetailsStep({
      ...prefilled,
      githubUrl: '   ',
      linkedinUrl: '',
      portfolioUrl: '',
    }).isValid,
    true
  );
  const badGithub = validateBasicDetailsStep({
    ...prefilled,
    githubUrl: 'not-a-valid-url',
  });
  assert.equal(badGithub.isValid, false);
  assert(badGithub.errors.githubUrl);

  const badPortfolio = validateBasicDetailsStep({
    ...prefilled,
    portfolioUrl: 'javascript:alert(1)',
  });
  assert.equal(badPortfolio.isValid, false);
  assert(badPortfolio.errors.portfolioUrl);

  // buildApplyPayload omits blank links cleanly and retains edited non-empty links
  const builtWithEdits = buildApplyPayload({
    internshipId: 'int-links',
    basicDetails: {
      ...prefilled,
      githubUrl: 'https://github.com/karan-app-specific',
      linkedinUrl: '   ',
      portfolioUrl: 'https://portfolio.karan.dev',
    },
  });
  assert.equal(builtWithEdits.basicDetails.githubUrl, 'https://github.com/karan-app-specific');
  assert.equal(Object.hasOwn(builtWithEdits.basicDetails, 'linkedinUrl'), false);
  assert.equal(builtWithEdits.basicDetails.portfolioUrl, 'https://portfolio.karan.dev');

  // Server validation & persistence without mutating studentProfile
  const origIntFindById = Internship.findById;
  const origIntUpdate = Internship.findByIdAndUpdate;
  const origUserFindById = User.findById;
  const origUserUpdate = User.findByIdAndUpdate;
  const origAppFindOne = Application.findOne;
  const origAppCreate = Application.create;

  let userMutated = false;
  let createdRecord = null;
  Internship.findById = async () => ({
    _id: 'int-links',
    role: 'Full Stack Intern',
    company: 'Acme',
    postedBy: 'comp-1',
    status: 'active',
    applicationQuestions: [],
  });
  Internship.findByIdAndUpdate = async () => ({});
  User.findById = async () => studentProfile;
  User.findByIdAndUpdate = async () => {
    userMutated = true;
    return studentProfile;
  };
  Application.findOne = async () => null;
  Application.create = async (doc) => {
    createdRecord = doc;
    return { _id: 'app-links', ...doc };
  };

  t.after(() => {
    Internship.findById = origIntFindById;
    Internship.findByIdAndUpdate = origIntUpdate;
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserUpdate;
    Application.findOne = origAppFindOne;
    Application.create = origAppCreate;
  });

  // Invalid URL submitted directly to server is rejected with 400
  const resInvalidLink = createMockResponse();
  await applicationController.apply(
    {
      user: { id: 'stu-links', role: 'student' },
      body: {
        internshipId: 'int-links',
        basicDetails: {
          name: 'Karan Mehta',
          college: 'IIIT Hyderabad',
          email: 'karan@iiit.ac.in',
          resumeUrl: '/uploads/resumes/karan.pdf',
          linkedinUrl: 'linkedin.com/missing-scheme',
        },
        answers: [],
      },
    },
    resInvalidLink,
    (err) => {
      throw err;
    }
  );
  assert.equal(resInvalidLink.statusCode, 400);

  // Valid submission stores edited non-empty links, omits blanks, and never mutates User profile
  const resValid = createMockResponse();
  await applicationController.apply(
    {
      user: { id: 'stu-links', role: 'student' },
      body: builtWithEdits,
    },
    resValid,
    (err) => {
      throw err;
    }
  );
  assert.equal(resValid.statusCode, 201);
  assert.equal(userMutated, false);
  assert.equal(studentProfile.githubUrl, 'https://github.com/karan-saved');
  assert.equal(studentProfile.linkedinUrl, 'https://linkedin.com/in/karan-saved');
  assert.equal(createdRecord.basicDetails.githubUrl, 'https://github.com/karan-app-specific');
  assert.equal(Object.hasOwn(createdRecord.basicDetails, 'linkedinUrl'), false);
  assert.equal(createdRecord.basicDetails.portfolioUrl, 'https://portfolio.karan.dev');
});

// ─────────────────────────────────────────────────────────────
// 9. COMPANY LOGO IN PORTAL HEADER
// ─────────────────────────────────────────────────────────────

test('Company Logo in Portal Header: shows valid logo beside company name, omits placeholder when missing/invalid, and hides on load error', () => {
  // Valid URLs (direct internship.companyLogo, relative upload path, and populated company profile)
  const validDirect = resolveCompanyLogoUrl({
    company: 'Acme Labs',
    companyLogo: 'https://cdn.example.com/logos/acme.png',
  });
  assert.equal(validDirect, 'https://cdn.example.com/logos/acme.png');
  assert.equal(shouldShowCompanyLogo(validDirect, false), true);

  const validRelative = resolveCompanyLogoUrl({
    company: 'Beta Systems',
    companyLogo: '/uploads/company-logos/beta.png',
  });
  assert.equal(validRelative, '/uploads/company-logos/beta.png');

  const validPopulatedCompany = resolveCompanyLogoUrl({
    company: 'Gamma AI',
    postedBy: { companyProfile: { logo: 'https://cdn.example.com/gamma.svg' } },
  });
  assert.equal(validPopulatedCompany, 'https://cdn.example.com/gamma.svg');

  // Missing or invalid logo URLs return null and suppress logo rendering (no placeholder box)
  assert.equal(resolveCompanyLogoUrl({ company: 'No Logo Co' }), null);
  assert.equal(resolveCompanyLogoUrl({ company: 'Empty Co', companyLogo: '   ' }), null);
  assert.equal(resolveCompanyLogoUrl({ company: 'Null Str Co', companyLogo: 'null' }), null);
  assert.equal(resolveCompanyLogoUrl({ company: 'Undef Co', companyLogo: 'undefined' }), null);
  assert.equal(resolveCompanyLogoUrl({ company: 'Bad Scheme', companyLogo: 'javascript:alert(1)' }), null);
  assert.equal(resolveCompanyLogoUrl({ company: 'Rel Protocol', companyLogo: '//evil.com/logo.png' }), null);
  assert.equal(shouldShowCompanyLogo(null, false), false);

  // Image load failure hides the logo cleanly
  assert.equal(shouldShowCompanyLogo(validDirect, true), false);

  // Alt text is descriptive
  assert.equal(getCompanyLogoAltText('Acme Labs'), 'Acme Labs logo');
  assert.equal(getCompanyLogoAltText(''), 'Company logo');

  // Portal header wires up logo conditional rendering, error handling, and avoids CompanyLogo initials placeholder
  assert(portalSource.includes('showCompanyLogo && ('));
  assert(portalSource.includes('onError={() => setCompanyLogoError(true)}'));
  assert(portalSource.includes('getCompanyLogoAltText(internship?.company)'));
  assert(!portalSource.includes('@/components/CompanyLogo'));
  assert(!portalSource.includes('<CompanyLogo'));
});
