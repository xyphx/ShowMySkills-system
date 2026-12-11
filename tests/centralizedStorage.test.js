import test from 'node:test';
import assert from 'node:assert/strict';
import multer from 'multer';

import User from '../api/src/models/User.js';
import Internship from '../api/src/models/Internship.js';
import Application from '../api/src/models/Application.js';
import VerificationRequest from '../api/src/models/VerificationRequest.js';
import { AdminApplication } from '../api/src/models/AdminApplication.js';
import { storageService } from '../api/src/services/storageService.js';
import {
  uploadAvatar,
  uploadResume,
  uploadCertificate,
  uploadCompanyLogo,
  uploadCompanyBackground,
  uploadChatAttachment,
  uploadInternshipPoster,
  uploadMemory,
  handleSingleUpload,
  validateUploadedFile,
  UPLOAD_RULES,
} from '../api/src/services/uploadService.js';
import { uploadController } from '../api/src/controllers/uploadController.js';
import { mediaController } from '../api/src/controllers/mediaController.js';
import { adminController } from '../api/src/controllers/adminController.js';
import uploadRoutes from '../api/src/routes/uploadRoutes.js';
import mediaRoutes from '../api/src/routes/mediaRoutes.js';
import { validateRoleSettingsPayload } from '../api/src/utils/roleSettingsPolicy.js';
import {
  updateExistingInternship,
  removeInternship,
} from '../api/src/controllers/internshipController.js';

const withStorageEnv = async (fn) => {
  const prev = {
    STORAGE_BASE_URL: process.env.STORAGE_BASE_URL,
    STORAGE_PRODUCT_ID: process.env.STORAGE_PRODUCT_ID,
    STORAGE_PRODUCT_KEY: process.env.STORAGE_PRODUCT_KEY,
    STORAGE_PRODUCT_SECRET: process.env.STORAGE_PRODUCT_SECRET,
  };
  process.env.STORAGE_BASE_URL = 'https://storage.xyphx.test';
  process.env.STORAGE_PRODUCT_ID = 'test_product';
  process.env.STORAGE_PRODUCT_KEY = 'test_key';
  process.env.STORAGE_PRODUCT_SECRET = 'test_secret';
  try {
    await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
};

const createMockRes = () => {
  const state = { statusCode: 200, body: null };
  const res = {
    status(code) {
      state.statusCode = code;
      return res;
    },
    json(data) {
      state.body = data;
      return res;
    },
  };
  return { res, state };
};

// ──── 1. Database Schema Backward Compatibility & fileId Fields ────

test('Schemas: User, Internship, VerificationRequest, AdminApplication define fileId and backgroundImage fields', () => {
  assert.ok(User.schema.paths.profileIconFileId);
  assert.ok(User.schema.paths.resumeFileId);
  assert.ok(User.schema.paths.collegeIdDocumentFileId);
  assert.ok(User.schema.paths['companyProfile.logoFileId']);
  assert.ok(User.schema.paths['companyProfile.backgroundImage']);
  assert.ok(User.schema.paths['companyProfile.backgroundImageFileId']);

  assert.ok(Internship.schema.paths.posterImage);
  assert.ok(Internship.schema.paths.posterImageFileId);
  assert.ok(Internship.schema.paths.companyLogoFileId);

  assert.ok(VerificationRequest.schema.paths.docFileId);
  assert.ok(AdminApplication.schema.paths.photoFileId);
});

// ──── 2. Storage Service Tests ────

test('Storage Service: Successful upload sends required headers and multipart fields', async () => {
  await withStorageEnv(async () => {
    let capturedUrl = null;
    let capturedOptions = null;

    const mockFetch = async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return new Response(
        JSON.stringify({
          fileId: 'file_12345',
          originalName: 'logo.png',
          mimeType: 'image/png',
          sizeBytes: 12,
          url: 'https://storage.xyphx.test/files/file_12345',
        }),
        { status: 201 }
      );
    };

    const result = await storageService.uploadFile(
      {
        buffer: Buffer.from('fake-png-data'),
        originalName: 'logo.png',
        mimeType: 'image/png',
        userId: 'user_abc',
        projectId: 'proj_1',
      },
      { fetchImpl: mockFetch }
    );

    assert.strictEqual(capturedUrl, 'https://storage.xyphx.test/files/upload');
    assert.strictEqual(capturedOptions.method, 'POST');
    assert.strictEqual(capturedOptions.headers['X-Product-ID'], 'test_product');
    assert.strictEqual(capturedOptions.headers['X-Product-Key'], 'test_key');
    assert.strictEqual(capturedOptions.headers['X-Product-Secret'], 'test_secret');
    assert.ok(capturedOptions.body instanceof FormData);
    assert.strictEqual(capturedOptions.body.get('userId'), 'user_abc');
    assert.strictEqual(capturedOptions.body.get('projectId'), 'proj_1');

    assert.strictEqual(result.fileId, 'file_12345');
    assert.strictEqual(result.url, 'https://storage.xyphx.test/files/file_12345');
  });
});

test('Storage Service: Successful deletion sends DELETE with headers and userId body', async () => {
  await withStorageEnv(async () => {
    let capturedUrl = null;
    let capturedOptions = null;

    const mockFetch = async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    };

    const result = await storageService.deleteFile(
      { fileId: 'file_del_1', userId: 'user_abc' },
      { fetchImpl: mockFetch }
    );

    assert.strictEqual(capturedUrl, 'https://storage.xyphx.test/files/file_del_1');
    assert.strictEqual(capturedOptions.method, 'DELETE');
    assert.strictEqual(capturedOptions.headers['X-Product-ID'], 'test_product');
    assert.strictEqual(capturedOptions.headers['X-Product-Key'], 'test_key');
    assert.strictEqual(capturedOptions.headers['X-Product-Secret'], 'test_secret');
    assert.deepStrictEqual(JSON.parse(capturedOptions.body), { userId: 'user_abc' });
    assert.strictEqual(result.success, true);
  });
});

test('Storage Service: Missing configuration throws 500 without leaking secrets', async () => {
  const prev = process.env.STORAGE_PRODUCT_SECRET;
  delete process.env.STORAGE_PRODUCT_SECRET;
  try {
    await assert.rejects(
      () =>
        storageService.uploadFile({
          buffer: Buffer.from('abc'),
          originalName: 'a.png',
          mimeType: 'image/png',
          userId: 'u1',
        }),
      (err) => {
        assert.strictEqual(err.statusCode, 500);
        assert.match(err.message, /STORAGE_PRODUCT_SECRET/);
        return true;
      }
    );
  } finally {
    if (prev !== undefined) process.env.STORAGE_PRODUCT_SECRET = prev;
  }
});

test('Storage Service: Handles API failure, timeout, network unavailable, and invalid response', async () => {
  await withStorageEnv(async () => {
    // Upstream API 500 failure
    await assert.rejects(
      () =>
        storageService.uploadFile(
          { buffer: Buffer.from('x'), originalName: 'a.png', mimeType: 'image/png', userId: 'u1' },
          { fetchImpl: async () => new Response(JSON.stringify({ message: 'Upstream boom' }), { status: 500 }) }
        ),
      (err) => err.statusCode === 502 && /Upstream boom/.test(err.message)
    );

    // Timeout
    await assert.rejects(
      () =>
        storageService.uploadFile(
          { buffer: Buffer.from('x'), originalName: 'a.png', mimeType: 'image/png', userId: 'u1' },
          {
            fetchImpl: async () => {
              const e = new Error('aborted');
              e.name = 'AbortError';
              throw e;
            },
          }
        ),
      (err) => err.statusCode === 504 && /timed out/i.test(err.message)
    );

    // Network unavailable
    await assert.rejects(
      () =>
        storageService.uploadFile(
          { buffer: Buffer.from('x'), originalName: 'a.png', mimeType: 'image/png', userId: 'u1' },
          {
            fetchImpl: async () => {
              throw new TypeError('fetch failed');
            },
          }
        ),
      (err) => err.statusCode === 503 && /unavailable/i.test(err.message)
    );

    // Invalid response missing fileId/url
    await assert.rejects(
      () =>
        storageService.uploadFile(
          { buffer: Buffer.from('x'), originalName: 'a.png', mimeType: 'image/png', userId: 'u1' },
          { fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }) }
        ),
      (err) => err.statusCode === 502 && /Invalid response/i.test(err.message)
    );
  });
});

// ──── 3. Upload Validation Tests ────

test('Upload Validation: Multer uses memoryStorage and category limits are configured', () => {
  assert.strictEqual(uploadAvatar.limits.fileSize, UPLOAD_RULES.avatar.maxSizeBytes);
  assert.strictEqual(uploadCompanyLogo.limits.fileSize, UPLOAD_RULES.companyLogo.maxSizeBytes);
  assert.strictEqual(
    uploadCompanyBackground.limits.fileSize,
    UPLOAD_RULES.companyBackground.maxSizeBytes
  );
  assert.strictEqual(
    uploadInternshipPoster.limits.fileSize,
    UPLOAD_RULES.internshipPoster.maxSizeBytes
  );
  assert.strictEqual(uploadResume.limits.fileSize, UPLOAD_RULES.resume.maxSizeBytes);
  assert.strictEqual(uploadCertificate.limits.fileSize, UPLOAD_RULES.certificate.maxSizeBytes);
  assert.strictEqual(uploadChatAttachment.limits.fileSize, UPLOAD_RULES.chatAttachment.maxSizeBytes);
});

test('Upload Validation: Rejects empty buffer, oversized file, unsupported MIME, mismatched extension, and missing file', () => {
  // Missing file
  const missing = validateUploadedFile(null, 'avatar');
  assert.strictEqual(missing.valid, false);
  assert.strictEqual(missing.statusCode, 400);

  // Empty 0-byte buffer
  const empty = validateUploadedFile(
    { buffer: Buffer.alloc(0), size: 0, mimetype: 'image/png', originalname: 'empty.png' },
    'avatar'
  );
  assert.strictEqual(empty.valid, false);
  assert.match(empty.message, /empty/i);

  // Oversized file
  const oversized = validateUploadedFile(
    {
      buffer: Buffer.alloc(10),
      size: UPLOAD_RULES.avatar.maxSizeBytes + 1,
      mimetype: 'image/png',
      originalname: 'big.png',
    },
    'avatar'
  );
  assert.strictEqual(oversized.valid, false);
  assert.match(oversized.message, /exceeds the allowed limit/i);

  // Unsupported MIME
  const badMime = validateUploadedFile(
    { buffer: Buffer.from('abc'), size: 3, mimetype: 'application/x-msdownload', originalname: 'evil.exe' },
    'internshipPoster'
  );
  assert.strictEqual(badMime.valid, false);
  assert.match(badMime.message, /Unsupported file format/i);

  // Mismatched extension
  const badExt = validateUploadedFile(
    { buffer: Buffer.from('abc'), size: 3, mimetype: 'image/png', originalname: 'spoofed.exe' },
    'companyBackground'
  );
  assert.strictEqual(badExt.valid, false);

  // Valid file
  const valid = validateUploadedFile(
    { buffer: Buffer.from('abc'), size: 3, mimetype: 'image/webp', originalname: 'banner.webp' },
    'companyBackground'
  );
  assert.strictEqual(valid.valid, true);
});

test('Upload Validation: handleSingleUpload maps MulterError LIMIT_FILE_SIZE and LIMIT_UNEXPECTED_FILE to 400', async () => {
  const fakeLimiter = {
    single: () => (req, res, cb) => cb(new multer.MulterError('LIMIT_FILE_SIZE')),
  };
  const { res: res1, state: state1 } = createMockRes();
  handleSingleUpload(fakeLimiter)({}, res1, () => {});
  assert.strictEqual(state1.statusCode, 400);
  assert.match(state1.body.message, /exceeds the allowed limit/i);

  const fakeUnexpected = {
    single: () => (req, res, cb) => cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE')),
  };
  const { res: res2, state: state2 } = createMockRes();
  handleSingleUpload(fakeUnexpected)({}, res2, () => {});
  assert.strictEqual(state2.statusCode, 400);
  assert.match(state2.body.message, /Invalid upload request/i);
});

// ──── 4. Media Controller Authentication, Replacement, Compensation, and Deletion ────

test('Media Controller: Rejects unauthenticated real upload (missing req.user)', async () => {
  const { res, state } = createMockRes();
  await uploadController.handleAvatarUpload(
    {
      file: {
        buffer: Buffer.from('img'),
        size: 3,
        mimetype: 'image/png',
        originalname: 'avatar.png',
      },
      user: null,
    },
    res,
    () => {}
  );
  assert.strictEqual(state.statusCode, 401);
  assert.strictEqual(state.body.success, false);
});

test('File Replacement: Company background upload replaces old fileId after DB update succeeds', async () => {
  const origFindById = User.findById;
  const origFindByIdAndUpdate = User.findByIdAndUpdate;
  const origUploadFile = storageService.uploadFile;
  const origDeleteSuperseded = storageService.deleteSupersededFile;

  const deletedCalls = [];
  let savedUpdate = null;

  User.findById = async () => ({
    _id: 'user_comp_1',
    companyProfile: {
      backgroundImage: 'https://storage.xyphx.test/files/old_bg',
      backgroundImageFileId: 'old_bg',
    },
  });
  User.findByIdAndUpdate = async (id, update) => {
    savedUpdate = update;
    return { _id: id };
  };
  storageService.uploadFile = async () => ({
    fileId: 'new_bg',
    originalName: 'bg.webp',
    mimeType: 'image/webp',
    sizeBytes: 2048,
    url: 'https://storage.xyphx.test/files/new_bg',
  });
  storageService.deleteSupersededFile = async (args) => {
    deletedCalls.push(args);
    return { deleted: true };
  };

  try {
    const { res, state } = createMockRes();
    await uploadController.handleCompanyBackgroundUpload(
      {
        file: {
          buffer: Buffer.from('webp-bytes'),
          size: 10,
          mimetype: 'image/webp',
          originalname: 'bg.webp',
        },
        user: { id: 'user_comp_1', role: 'company' },
      },
      res,
      (err) => {
        throw err;
      }
    );

    assert.strictEqual(state.statusCode, 201);
    assert.strictEqual(state.body.data.fileId, 'new_bg');
    assert.strictEqual(
      savedUpdate.$set['companyProfile.backgroundImage'],
      'https://storage.xyphx.test/files/new_bg'
    );
    assert.strictEqual(savedUpdate.$set['companyProfile.backgroundImageFileId'], 'new_bg');
    assert.strictEqual(deletedCalls.length, 1);
    assert.strictEqual(deletedCalls[0].fileId, 'old_bg');
    assert.strictEqual(deletedCalls[0].userId, 'user_comp_1');
  } finally {
    User.findById = origFindById;
    User.findByIdAndUpdate = origFindByIdAndUpdate;
    storageService.uploadFile = origUploadFile;
    storageService.deleteSupersededFile = origDeleteSuperseded;
  }
});

test('File Replacement Failure: DB update failure triggers compensating cleanup of NEW fileId', async () => {
  const origFindById = User.findById;
  const origFindByIdAndUpdate = User.findByIdAndUpdate;
  const origUploadFile = storageService.uploadFile;
  const origCompensate = storageService.compensateFailedDbUpdate;
  const origDeleteSuperseded = storageService.deleteSupersededFile;

  const compensated = [];
  const oldDeleted = [];

  User.findById = async () => ({
    _id: 'user_1',
    profileIconFileId: 'old_avatar_id',
  });
  User.findByIdAndUpdate = async () => {
    throw new Error('Mongo write failure');
  };
  storageService.uploadFile = async () => ({
    fileId: 'new_avatar_id',
    originalName: 'new.png',
    mimeType: 'image/png',
    sizeBytes: 100,
    url: 'https://storage.xyphx.test/files/new_avatar_id',
  });
  storageService.compensateFailedDbUpdate = async (args) => {
    compensated.push(args);
    return { cleanedUp: true };
  };
  storageService.deleteSupersededFile = async (args) => {
    oldDeleted.push(args);
  };

  try {
    const { res } = createMockRes();
    let capturedErr = null;
    await uploadController.handleAvatarUpload(
      {
        file: {
          buffer: Buffer.from('png'),
          size: 3,
          mimetype: 'image/png',
          originalname: 'new.png',
        },
        user: { id: 'user_1', role: 'student' },
      },
      res,
      (err) => {
        capturedErr = err;
      }
    );

    assert.ok(capturedErr);
    assert.match(capturedErr.message, /Mongo write failure/);
    assert.strictEqual(compensated.length, 1);
    assert.strictEqual(compensated[0].fileId, 'new_avatar_id');
    assert.strictEqual(oldDeleted.length, 0, 'Old file must NOT be deleted when DB update fails');
  } finally {
    User.findById = origFindById;
    User.findByIdAndUpdate = origFindByIdAndUpdate;
    storageService.uploadFile = origUploadFile;
    storageService.compensateFailedDbUpdate = origCompensate;
    storageService.deleteSupersededFile = origDeleteSuperseded;
  }
});

test('File Replacement: Old file deletion failure retries once and logs reconciliation without failing upload', async () => {
  await withStorageEnv(async () => {
    let deleteAttempts = 0;
    const origConsoleError = console.error;
    const logged = [];
    console.error = (msg) => logged.push(msg);

    try {
      const result = await storageService.deleteSupersededFile(
        { fileId: 'old_123', userId: 'user_1', context: 'avatar_replace' },
        {
          fetchImpl: async () => {
            deleteAttempts++;
            return new Response(JSON.stringify({ message: 'Storage busy' }), { status: 503 });
          },
        }
      );

      assert.strictEqual(deleteAttempts, 2);
      assert.strictEqual(result.deleted, false);
      assert.strictEqual(result.fileId, 'old_123');
      assert.ok(
        logged.some((entry) => String(entry).includes('STORAGE_ORPHANED_FILE_RECONCILIATION_REQUIRED'))
      );
    } finally {
      console.error = origConsoleError;
    }
  });
});

// ──── 5. File Deletion & Legacy Record Handling ────

test('File Deletion: Deletes company background image from storage and clears DB fields', async () => {
  const origFindById = User.findById;
  const origFindByIdAndUpdate = User.findByIdAndUpdate;
  const origDeleteFile = storageService.deleteFile;

  let deletedArgs = null;
  let clearedUpdate = null;

  User.findById = async () => ({
    _id: 'comp_1',
    companyProfile: {
      backgroundImage: 'https://storage.xyphx.test/files/bg_file_99',
      backgroundImageFileId: 'bg_file_99',
    },
  });
  User.findByIdAndUpdate = async (id, update) => {
    clearedUpdate = update;
    return { _id: id };
  };
  storageService.deleteFile = async (args) => {
    deletedArgs = args;
    return { success: true };
  };

  try {
    const { res, state } = createMockRes();
    await uploadController.handleDeleteCompanyBackground(
      { user: { id: 'comp_1', role: 'company' } },
      res,
      (err) => {
        throw err;
      }
    );

    assert.strictEqual(state.statusCode, 200);
    assert.strictEqual(deletedArgs.fileId, 'bg_file_99');
    assert.strictEqual(deletedArgs.userId, 'comp_1');
    assert.strictEqual(clearedUpdate.$set['companyProfile.backgroundImage'], '');
    assert.strictEqual(clearedUpdate.$set['companyProfile.backgroundImageFileId'], '');
  } finally {
    User.findById = origFindById;
    User.findByIdAndUpdate = origFindByIdAndUpdate;
    storageService.deleteFile = origDeleteFile;
  }
});

test('File Deletion: Missing file reference returns 404 and legacy URL-only record clears DB without calling storage delete', async () => {
  const origFindById = User.findById;
  const origFindByIdAndUpdate = User.findByIdAndUpdate;
  const origDeleteFile = storageService.deleteFile;

  let storageDeleteCalled = false;
  storageService.deleteFile = async () => {
    storageDeleteCalled = true;
    return { success: true };
  };

  try {
    // Missing file reference -> 404
    User.findById = async () => ({
      _id: 'u_empty',
      profileIcon: null,
      profileIconFileId: null,
    });
    const { res: res404, state: state404 } = createMockRes();
    await uploadController.handleDeleteAvatar(
      { user: { id: 'u_empty', role: 'student' } },
      res404,
      () => {}
    );
    assert.strictEqual(state404.statusCode, 404);
    assert.strictEqual(storageDeleteCalled, false);

    // Legacy URL-only record (no fileId) -> clears DB safely without guessing fileId
    let cleared = null;
    User.findById = async () => ({
      _id: 'u_legacy',
      profileIcon: 'http://localhost:5000/uploads/avatars/old.png',
      profileIconFileId: null,
    });
    User.findByIdAndUpdate = async (id, update) => {
      cleared = update;
      return { _id: id };
    };
    const { res: resLegacy, state: stateLegacy } = createMockRes();
    await uploadController.handleDeleteAvatar(
      { user: { id: 'u_legacy', role: 'student' } },
      resLegacy,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateLegacy.statusCode, 200);
    assert.strictEqual(stateLegacy.body.data.legacyRecordCleared, true);
    assert.strictEqual(storageDeleteCalled, false);
    assert.strictEqual(cleared.$set.profileIcon, null);
  } finally {
    User.findById = origFindById;
    User.findByIdAndUpdate = origFindByIdAndUpdate;
    storageService.deleteFile = origDeleteFile;
  }
});

test('File Deletion: Prevents deleting another user file via /files/:fileId and storage deletion failure preserves DB', async () => {
  const origUserFindOne = User.findOne;
  const origInternshipFindOne = Internship.findOne;
  const origUserFindById = User.findById;
  const origUserUpdate = User.findByIdAndUpdate;
  const origDeleteFile = storageService.deleteFile;

  try {
    // Unauthorized deletion of another user's file
    User.findOne = async () => ({
      _id: 'other_user_999',
      profileIconFileId: 'file_belongs_to_other',
    });
    Internship.findOne = async () => null;

    const { res: res403, state: state403 } = createMockRes();
    await uploadController.handleDeleteFileById(
      {
        params: { fileId: 'file_belongs_to_other' },
        user: { id: 'attacker_user_1', role: 'student' },
      },
      res403,
      () => {}
    );
    assert.strictEqual(state403.statusCode, 403);

    // Storage deletion failure must NOT clear DB reference
    let dbCleared = false;
    User.findById = async () => ({
      _id: 'u_1',
      resumeUrl: 'https://storage.xyphx.test/files/res_1',
      resumeFileId: 'res_1',
    });
    User.findByIdAndUpdate = async () => {
      dbCleared = true;
    };
    storageService.deleteFile = async () => {
      const e = new Error('Storage down');
      e.statusCode = 503;
      throw e;
    };

    const { res: resErr } = createMockRes();
    let capturedErr = null;
    await uploadController.handleDeleteResume(
      { user: { id: 'u_1', role: 'student' } },
      resErr,
      (err) => {
        capturedErr = err;
      }
    );
    assert.ok(capturedErr);
    assert.strictEqual(capturedErr.statusCode, 503);
    assert.strictEqual(dbCleared, false);
  } finally {
    User.findOne = origUserFindOne;
    Internship.findOne = origInternshipFindOne;
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserUpdate;
    storageService.deleteFile = origDeleteFile;
  }
});

// ──── 6. Internship Poster Upload, Replacement, and Deletion ────

test('Internship Poster: Upload with internshipId, replacement, and deletion enforce ownership', async () => {
  const origFindById = Internship.findById;
  const origFindByIdAndUpdate = Internship.findByIdAndUpdate;
  const origFindByIdAndDelete = Internship.findByIdAndDelete;
  const origUploadFile = storageService.uploadFile;
  const origDeleteFile = storageService.deleteFile;
  const origDeleteSuperseded = storageService.deleteSupersededFile;

  const validIntId = '64f1a2b3c4d5e6f7a8b9c222';
  const supersededCalls = [];

  try {
    // 1. Upload & replace on owned internship
    Internship.findById = async () => ({
      _id: validIntId,
      postedBy: 'company_owner_1',
      posterImage: 'https://storage.xyphx.test/files/old_poster',
      posterImageFileId: 'old_poster',
      lean: async () => ({
        _id: validIntId,
        postedBy: 'company_owner_1',
        posterImage: 'https://storage.xyphx.test/files/old_poster',
        posterImageFileId: 'old_poster',
      }),
    });
    Internship.findByIdAndUpdate = async (id, update) => ({
      _id: id,
      ...update.$set,
    });
    storageService.uploadFile = async () => ({
      fileId: 'new_poster',
      originalName: 'poster.png',
      mimeType: 'image/png',
      sizeBytes: 512,
      url: 'https://storage.xyphx.test/files/new_poster',
    });
    storageService.deleteSupersededFile = async (args) => {
      supersededCalls.push(args);
      return { deleted: true };
    };

    const { res: resUp, state: stateUp } = createMockRes();
    await uploadController.handleInternshipPosterUpload(
      {
        file: {
          buffer: Buffer.from('png'),
          size: 3,
          mimetype: 'image/png',
          originalname: 'poster.png',
        },
        body: { internshipId: validIntId },
        user: { id: 'company_owner_1', role: 'company' },
      },
      resUp,
      (err) => {
        throw err;
      }
    );

    assert.strictEqual(stateUp.statusCode, 201);
    assert.strictEqual(stateUp.body.data.fileId, 'new_poster');
    assert.strictEqual(supersededCalls.length, 1);
    assert.strictEqual(supersededCalls[0].fileId, 'old_poster');

    // 2. Unauthorized user cannot delete poster
    const { res: resForbidden, state: stateForbidden } = createMockRes();
    await uploadController.handleDeleteInternshipPoster(
      {
        params: { internshipId: validIntId },
        user: { id: 'other_company', role: 'company' },
      },
      resForbidden,
      () => {}
    );
    assert.strictEqual(stateForbidden.statusCode, 403);

    // 3. Owner deletes poster
    let deletedFileId = null;
    storageService.deleteFile = async ({ fileId }) => {
      deletedFileId = fileId;
      return { success: true };
    };
    const { res: resDel, state: stateDel } = createMockRes();
    await uploadController.handleDeleteInternshipPoster(
      {
        params: { internshipId: validIntId },
        user: { id: 'company_owner_1', role: 'company' },
      },
      resDel,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateDel.statusCode, 200);
    assert.strictEqual(deletedFileId, 'old_poster');

    // 4. Deleting closed internship cleans up posterImageFileId
    Internship.findById = () => ({
      lean: async () => ({
        _id: validIntId,
        postedBy: 'company_owner_1',
        status: 'closed',
        posterImageFileId: 'poster_on_closed',
      }),
    });
    Internship.findByIdAndDelete = async () => ({ _id: validIntId });
    const { res: resIntDel, state: stateIntDel } = createMockRes();
    await removeInternship(
      {
        params: { id: validIntId },
        user: { id: 'company_owner_1', role: 'company' },
      },
      resIntDel,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateIntDel.statusCode, 200);
    assert.ok(supersededCalls.some((c) => c.fileId === 'poster_on_closed'));

    // 5. Updating internship with cleared poster cleans up old posterImageFileId
    Internship.findById = () => ({
      lean: async () => ({
        _id: validIntId,
        postedBy: 'company_owner_1',
        status: 'active',
        posterImage: 'https://storage.xyphx.test/files/poster_old_upd',
        posterImageFileId: 'poster_old_upd',
      }),
    });
    const { res: resIntUpd, state: stateIntUpd } = createMockRes();
    await updateExistingInternship(
      {
        params: { id: validIntId },
        body: { posterImage: '' },
        user: { id: 'company_owner_1', role: 'company' },
      },
      resIntUpd,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateIntUpd.statusCode, 200);
    assert.ok(supersededCalls.some((c) => c.fileId === 'poster_old_upd'));
  } finally {
    Internship.findById = origFindById;
    Internship.findByIdAndUpdate = origFindByIdAndUpdate;
    Internship.findByIdAndDelete = origFindByIdAndDelete;
    storageService.uploadFile = origUploadFile;
    storageService.deleteFile = origDeleteFile;
    storageService.deleteSupersededFile = origDeleteSuperseded;
  }
});

test('PR #89 safety: profile resume replacement/deletion preserves storage file referenced by Application', async () => {
  const origUserFindById = User.findById;
  const origUserFindByIdAndUpdate = User.findByIdAndUpdate;
  const origAppExists = Application.exists;
  const origUploadFile = storageService.uploadFile;
  const origDeleteFile = storageService.deleteFile;
  const origDeleteSuperseded = storageService.deleteSupersededFile;

  const supersededCalls = [];
  const deleteCalls = [];

  User.findById = () => ({
    select: () => ({
      lean: async () => ({
        _id: 'stu_app_ref_1',
        resumeUrl: 'https://storage.xyphx.test/files/res_submitted',
        resumeFileId: 'res_submitted',
      }),
    }),
  });
  User.findByIdAndUpdate = () => ({
    select: async () => ({}),
  });
  Application.exists = async () => ({ _id: 'app_snap_1' });
  storageService.uploadFile = async () => ({
    fileId: 'res_new_2',
    url: 'https://storage.xyphx.test/files/res_new_2',
    originalName: 'cv2.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 256,
  });
  storageService.deleteFile = async (args) => {
    deleteCalls.push(args);
    return { success: true };
  };
  storageService.deleteSupersededFile = async (args) => {
    supersededCalls.push(args);
    return { deleted: true };
  };

  try {
    const { res: resReplace, state: stateReplace } = createMockRes();
    await uploadController.handleResumeUpload(
      {
        user: { id: 'stu_app_ref_1', role: 'student' },
        body: {},
        file: {
          originalname: 'cv2.pdf',
          mimetype: 'application/pdf',
          size: 256,
          buffer: Buffer.from('%PDF-1.4'),
        },
      },
      resReplace,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateReplace.statusCode, 201);
    assert.strictEqual(supersededCalls.length, 0);

    User.findById = async () => ({
      _id: 'stu_app_ref_1',
      resumeUrl: 'https://storage.xyphx.test/files/res_submitted',
      resumeFileId: 'res_submitted',
    });
    User.findByIdAndUpdate = async () => ({});

    const { res: resDel, state: stateDel } = createMockRes();
    await uploadController.handleDeleteResume(
      { user: { id: 'stu_app_ref_1', role: 'student' } },
      resDel,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateDel.statusCode, 200);
    assert.strictEqual(deleteCalls.length, 0);
  } finally {
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserFindByIdAndUpdate;
    Application.exists = origAppExists;
    storageService.uploadFile = origUploadFile;
    storageService.deleteFile = origDeleteFile;
    storageService.deleteSupersededFile = origDeleteSuperseded;
  }
});

test('PR #89 safety: uploadRoutes enforce role guards on company and student media endpoints', async () => {
  const getRouteGuard = (routePath, method) => {
    const layer = uploadRoutes.stack.find(
      (entry) => entry.route && entry.route.path === routePath && entry.route.methods[method]
    );
    assert.ok(layer, `Expected route ${method.toUpperCase()} ${routePath} to exist`);
    return layer.route.stack[0].handle;
  };

  const runGuard = async (guard, role) => {
    let nextCalled = false;
    const { res, state } = createMockRes();
    await guard({ user: { id: 'u_role_test', role } }, res, () => {
      nextCalled = true;
    });
    return { nextCalled, state };
  };

  for (const [routePath, method] of [
    ['/logo', 'post'],
    ['/logo', 'delete'],
    ['/company-background', 'post'],
    ['/company-background', 'delete'],
    ['/internship-poster', 'post'],
    ['/internship-poster/:internshipId', 'delete'],
  ]) {
    const guard = getRouteGuard(routePath, method);
    const denied = await runGuard(guard, 'student');
    assert.strictEqual(denied.nextCalled, false, `student should be blocked from ${method} ${routePath}`);
    assert.strictEqual(denied.state.statusCode, 403);

    const allowed = await runGuard(guard, 'company');
    assert.strictEqual(allowed.nextCalled, true, `company should be allowed on ${method} ${routePath}`);
  }

  for (const method of ['post', 'delete']) {
    const guard = getRouteGuard('/resume', method);
    const denied = await runGuard(guard, 'company');
    assert.strictEqual(denied.nextCalled, false, `company should be blocked from ${method} /resume`);
    assert.strictEqual(denied.state.statusCode, 403);

    const allowed = await runGuard(guard, 'student');
    assert.strictEqual(allowed.nextCalled, true, `student should be allowed on ${method} /resume`);
  }
});

test('PR #89 safety: deleteUserMedia clears DB on storage 404 but preserves DB on storage 503', async () => {
  const origFindById = User.findById;
  const origFindByIdAndUpdate = User.findByIdAndUpdate;
  const origDeleteFile = storageService.deleteFile;

  let dbClearedCount = 0;
  User.findById = async () => ({
    _id: 'stu_del_404',
    profileIcon: 'https://storage.xyphx.test/files/av_old',
    profileIconFileId: 'av_old',
  });
  User.findByIdAndUpdate = async () => {
    dbClearedCount += 1;
    return {};
  };

  try {
    // 1. Storage 503 should propagate error without clearing DB
    storageService.deleteFile = async () => {
      const err = new Error('Storage temporarily unavailable');
      err.statusCode = 503;
      throw err;
    };
    let nextErr503 = null;
    const { res: res503 } = createMockRes();
    await uploadController.handleDeleteAvatar(
      { user: { id: 'stu_del_404', role: 'student' } },
      res503,
      (err) => {
        nextErr503 = err;
      }
    );
    assert.strictEqual(nextErr503?.statusCode, 503);
    assert.strictEqual(dbClearedCount, 0);

    // 2. Storage 404 is treated as idempotent and clears stale DB reference
    storageService.deleteFile = async () => {
      const err = new Error('Not Found');
      err.statusCode = 404;
      throw err;
    };
    const { res: res404, state: state404 } = createMockRes();
    await uploadController.handleDeleteAvatar(
      { user: { id: 'stu_del_404', role: 'student' } },
      res404,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(state404.statusCode, 200);
    assert.strictEqual(dbClearedCount, 1);
  } finally {
    User.findById = origFindById;
    User.findByIdAndUpdate = origFindByIdAndUpdate;
    storageService.deleteFile = origDeleteFile;
  }
});

test('PR #89 safety: adminController.deleteInternship cleans up posterImageFileId', async () => {
  const origFindByIdAndDelete = Internship.findByIdAndDelete;
  const origDeleteSuperseded = storageService.deleteSupersededFile;

  const cleanupCalls = [];
  Internship.findByIdAndDelete = async () => ({
    _id: 'int_admin_del_1',
    postedBy: 'company_owner_admin_del',
    posterImageFileId: 'poster_admin_del_1',
  });
  storageService.deleteSupersededFile = async (args) => {
    cleanupCalls.push(args);
    return { deleted: true };
  };

  try {
    const { res, state } = createMockRes();
    await adminController.deleteInternship(
      { params: { id: 'int_admin_del_1' }, user: { id: 'admin_1', role: 'admin' } },
      res,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(state.statusCode, 200);
    assert.strictEqual(cleanupCalls.length, 1);
    assert.strictEqual(cleanupCalls[0].fileId, 'poster_admin_del_1');
    assert.strictEqual(cleanupCalls[0].userId, 'company_owner_admin_del');
  } finally {
    Internship.findByIdAndDelete = origFindByIdAndDelete;
    storageService.deleteSupersededFile = origDeleteSuperseded;
  }
});

test('PR #89 safety: mediaController validates avatar/resume uploads and blocks cross-user delete with 403', async () => {
  const origUserFindOne = User.findOne;
  const origUserFindById = User.findById;
  const origInternshipFindOne = Internship.findOne;
  const origUploadFile = storageService.uploadFile;
  const origDeleteFile = storageService.deleteFile;

  let uploadCalled = false;
  let deleteCalled = false;
  storageService.uploadFile = async () => {
    uploadCalled = true;
    return { fileId: 'f_bad', url: 'https://storage.xyphx.test/files/f_bad' };
  };
  storageService.deleteFile = async () => {
    deleteCalled = true;
    return { success: true };
  };
  User.findOne = () => ({
    select: () => ({
      lean: async () => ({ _id: 'other_user_owner' }),
    }),
  });
  Internship.findOne = () => ({
    select: () => ({
      lean: async () => null,
    }),
  });
  User.findById = () => ({
    select: () => ({
      lean: async () => null,
    }),
  });

  try {
    // 1. Invalid MIME for avatar on /api/media/upload rejected before hitting storage
    const { res: resInvalid, state: stateInvalid } = createMockRes();
    await mediaController.handleMediaUpload(
      {
        user: { id: 'stu_media_1', role: 'student' },
        body: { type: 'avatar' },
        file: {
          originalname: 'script.sh',
          mimetype: 'application/x-sh',
          size: 12,
          buffer: Buffer.from('#!/bin/sh'),
        },
      },
      resInvalid,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateInvalid.statusCode, 400);
    assert.strictEqual(uploadCalled, false);

    // 2. Deleting another user's fileId returns 403
    const { res: resForbidden, state: stateForbidden } = createMockRes();
    await mediaController.handleMediaDelete(
      {
        params: { fileId: 'other_users_file_id' },
        user: { id: 'attacker_1', role: 'student' },
        body: {},
      },
      resForbidden,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateForbidden.statusCode, 403);
    assert.strictEqual(deleteCalled, false);
  } finally {
    User.findOne = origUserFindOne;
    User.findById = origUserFindById;
    Internship.findOne = origInternshipFindOne;
    storageService.uploadFile = origUploadFile;
    storageService.deleteFile = origDeleteFile;
  }
});

test('PR #89 safety: roleSettingsPolicy allows companyProfile.backgroundImage updates for company accounts', () => {
  assert.doesNotThrow(() => {
    validateRoleSettingsPayload('company', {
      companyProfile: { backgroundImage: 'https://storage.xyphx.test/files/bg_1' },
    });
  });
  assert.doesNotThrow(() => {
    validateRoleSettingsPayload('company', {
      backgroundImage: '',
    });
  });
});

test('PR #89 blocking security fix (C1): updateExistingInternship & removeInternship block unauthenticated, student, and college callers while preserving company owner and admin', async () => {
  const origFindById = Internship.findById;
  const origFindByIdAndUpdate = Internship.findByIdAndUpdate;
  const origFindByIdAndDelete = Internship.findByIdAndDelete;
  const origDeleteSuperseded = storageService.deleteSupersededFile;

  const validIntId = '64f1a2b3c4d5e6f7a8b9c333';
  const companyOwnerId = '64f1a2b3c4d5e6f7a8b9c444';

  let dbUpdateCalls = 0;
  let dbDeleteCalls = 0;
  const storageDeleteCalls = [];

  Internship.findById = () => ({
    lean: async () => ({
      _id: validIntId,
      postedBy: companyOwnerId,
      status: 'closed',
      posterImage: 'https://storage.xyphx.test/files/poster_c1',
      posterImageFileId: 'poster_c1',
    }),
  });
  Internship.findByIdAndUpdate = async (id, update) => {
    dbUpdateCalls += 1;
    return { _id: id, ...update.$set, postedBy: companyOwnerId };
  };
  Internship.findByIdAndDelete = async (id) => {
    dbDeleteCalls += 1;
    return { _id: id, postedBy: companyOwnerId };
  };
  storageService.deleteSupersededFile = async (args) => {
    storageDeleteCalls.push(args);
    return { deleted: true };
  };

  try {
    // 1. Unauthenticated caller gets 401
    for (const [label, fn] of [
      ['updateExistingInternship', updateExistingInternship],
      ['removeInternship', removeInternship],
    ]) {
      const { res, state } = createMockRes();
      await fn(
        { params: { id: validIntId }, body: { posterImage: '' }, user: null },
        res,
        (err) => {
          throw err;
        }
      );
      assert.strictEqual(state.statusCode, 401, `${label} should return 401 when unauthenticated`);
    }

    // 2. Student and college callers get 403 and NEVER mutate DB or call storage deletion
    for (const role of ['student', 'college']) {
      const { res: resUpd, state: stateUpd } = createMockRes();
      await updateExistingInternship(
        {
          params: { id: validIntId },
          body: { posterImage: '' },
          user: { id: `other_${role}_1`, role },
        },
        resUpd,
        (err) => {
          throw err;
        }
      );
      assert.strictEqual(stateUpd.statusCode, 403, `${role} must receive 403 on updateExistingInternship`);

      const { res: resDel, state: stateDel } = createMockRes();
      await removeInternship(
        {
          params: { id: validIntId },
          user: { id: `other_${role}_1`, role },
        },
        resDel,
        (err) => {
          throw err;
        }
      );
      assert.strictEqual(stateDel.statusCode, 403, `${role} must receive 403 on removeInternship`);
    }

    assert.strictEqual(dbUpdateCalls, 0);
    assert.strictEqual(dbDeleteCalls, 0);
    assert.strictEqual(storageDeleteCalls.length, 0);

    // 3. Legitimate company owner can update and delete
    const { res: resOwnerUpd, state: stateOwnerUpd } = createMockRes();
    await updateExistingInternship(
      {
        params: { id: validIntId },
        body: { posterImage: '' },
        user: { id: companyOwnerId, role: 'company' },
      },
      resOwnerUpd,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateOwnerUpd.statusCode, 200);
    assert.strictEqual(dbUpdateCalls, 1);
    assert.strictEqual(storageDeleteCalls.length, 1);
    assert.strictEqual(storageDeleteCalls[0].userId, companyOwnerId);

    const { res: resOwnerDel, state: stateOwnerDel } = createMockRes();
    await removeInternship(
      {
        params: { id: validIntId },
        user: { id: companyOwnerId, role: 'company' },
      },
      resOwnerDel,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateOwnerDel.statusCode, 200);
    assert.strictEqual(dbDeleteCalls, 1);
    assert.strictEqual(storageDeleteCalls.length, 2);

    // 4. Admin retains cross-posting management and deletion capability
    const { res: resAdminUpd, state: stateAdminUpd } = createMockRes();
    await updateExistingInternship(
      {
        params: { id: validIntId },
        body: { status: 'closed' },
        user: { id: 'admin_mod_1', role: 'admin' },
      },
      resAdminUpd,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateAdminUpd.statusCode, 200);

    const { res: resAdminDel, state: stateAdminDel } = createMockRes();
    await removeInternship(
      {
        params: { id: validIntId },
        user: { id: 'admin_mod_1', role: 'admin' },
      },
      resAdminDel,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateAdminDel.statusCode, 200);
    assert.strictEqual(storageDeleteCalls[2].userId, companyOwnerId);
  } finally {
    Internship.findById = origFindById;
    Internship.findByIdAndUpdate = origFindByIdAndUpdate;
    Internship.findByIdAndDelete = origFindByIdAndDelete;
    storageService.deleteSupersededFile = origDeleteSuperseded;
  }
});

test('PR #89 blocking security fix (H1): /api/media/upload enforces allowlisted types, MIME/ext/size validation, Multer 400 mapping, and resume role guard', async () => {
  const origUserFindById = User.findById;
  const origUserFindByIdAndUpdate = User.findByIdAndUpdate;
  const origUploadFile = storageService.uploadFile;
  const origDeleteSuperseded = storageService.deleteSupersededFile;

  let uploadCount = 0;
  let updatedFields = null;
  storageService.uploadFile = async ({ fileName, mimeType, buffer }) => {
    uploadCount += 1;
    return {
      fileId: `media_${uploadCount}`,
      url: `https://storage.xyphx.test/files/${fileName}`,
      originalName: fileName,
      mimeType,
      sizeBytes: buffer.length,
    };
  };
  storageService.deleteSupersededFile = async () => ({ deleted: true });
  User.findById = () => ({
    select: () => ({
      lean: async () => ({
        _id: 'stu_media_ok',
        profileIconFileId: null,
        resumeFileId: null,
        resumeUrl: '',
      }),
    }),
  });
  User.findByIdAndUpdate = async (_id, update) => {
    updatedFields = update;
    return {};
  };

  try {
    // 1. uploadMemory & mediaRoutes enforce 10MB limit, fileFilter, and MulterError -> 400 middleware
    assert.strictEqual(uploadMemory.limits.fileSize, UPLOAD_RULES.projectMedia.maxSizeBytes);
    assert.strictEqual(uploadMemory.limits.files, 1);

    const uploadRouteLayer = mediaRoutes.stack.find(
      (entry) => entry.route && entry.route.path === '/upload' && entry.route.methods.post
    );
    assert.ok(uploadRouteLayer, 'Expected POST /api/media/upload route');
    assert.strictEqual(uploadRouteLayer.route.stack.length, 2);

    // Ensure uploadMemory fileFilter rejects HTML/SVG/JS before controller
    for (const dangerous of [
      { mimetype: 'text/html', originalname: 'xss.html' },
      { mimetype: 'image/svg+xml', originalname: 'xss.svg' },
      { mimetype: 'application/javascript', originalname: 'evil.js' },
      { mimetype: 'application/x-msdownload', originalname: 'evil.exe' },
    ]) {
      let filterErr = null;
      uploadMemory.fileFilter({}, dangerous, (err) => {
        filterErr = err;
      });
      assert.strictEqual(filterErr?.statusCode, 400);
    }

    // 2. Unauthenticated caller gets 401
    const { res: resUnauth, state: stateUnauth } = createMockRes();
    await mediaController.handleMediaUpload(
      {
        user: null,
        body: { type: 'avatar' },
        file: {
          originalname: 'pic.png',
          mimetype: 'image/png',
          size: 3,
          buffer: Buffer.from('png'),
        },
      },
      resUnauth,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateUnauth.statusCode, 401);

    // 3. Missing or unsupported upload types rejected with 400
    for (const badType of [undefined, '', 'arbitrary', 'script', 'company-logo']) {
      const { res, state } = createMockRes();
      await mediaController.handleMediaUpload(
        {
          user: { id: 'stu_media_ok', role: 'student' },
          body: badType === undefined ? {} : { type: badType },
          file: {
            originalname: 'pic.png',
            mimetype: 'image/png',
            size: 3,
            buffer: Buffer.from('png'),
          },
        },
        res,
        (err) => {
          throw err;
        }
      );
      assert.strictEqual(state.statusCode, 400);
    }

    // 4. Dangerous MIME/extension payloads & missing extension rejected on project-media
    for (const badFile of [
      { originalname: 'phish.html', mimetype: 'text/html', size: 10, buffer: Buffer.from('<html/>') },
      { originalname: 'xss.svg', mimetype: 'image/svg+xml', size: 10, buffer: Buffer.from('<svg/>') },
      { originalname: 'bad.js', mimetype: 'application/javascript', size: 10, buffer: Buffer.from('alert(1)') },
      { originalname: 'bin.exe', mimetype: 'application/x-msdownload', size: 10, buffer: Buffer.from('MZ') },
      { originalname: '', mimetype: 'image/png', size: 3, buffer: Buffer.from('png') },
      {
        originalname: 'huge.pdf',
        mimetype: 'application/pdf',
        size: UPLOAD_RULES.projectMedia.maxSizeBytes + 1,
        buffer: Buffer.from('%PDF'),
      },
    ]) {
      const { res, state } = createMockRes();
      await mediaController.handleMediaUpload(
        {
          user: { id: 'stu_media_ok', role: 'student' },
          body: { type: 'project-media' },
          file: badFile,
        },
        res,
        (err) => {
          throw err;
        }
      );
      assert.strictEqual(state.statusCode, 400);
    }

    // 5. Non-student/non-admin roles cannot upload type=resume via /api/media/upload
    for (const forbiddenRole of ['company', 'college']) {
      const { res, state } = createMockRes();
      await mediaController.handleMediaUpload(
        {
          user: { id: `${forbiddenRole}_1`, role: forbiddenRole },
          body: { type: 'resume' },
          file: {
            originalname: 'cv.pdf',
            mimetype: 'application/pdf',
            size: 10,
            buffer: Buffer.from('%PDF-1.4'),
          },
        },
        res,
        (err) => {
          throw err;
        }
      );
      assert.strictEqual(state.statusCode, 403);
    }

    assert.strictEqual(uploadCount, 0, 'Rejected requests must never hit storageService.uploadFile');

    // 6. Legitimate avatar, resume (student & admin), and project-media uploads succeed
    const { res: resAvatar, state: stateAvatar } = createMockRes();
    await mediaController.handleMediaUpload(
      {
        user: { id: 'stu_media_ok', role: 'student' },
        body: { type: 'avatar' },
        file: {
          originalname: 'avatar.webp',
          mimetype: 'image/webp',
          size: 8,
          buffer: Buffer.from('RIFFWEBP'),
        },
      },
      resAvatar,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateAvatar.statusCode, 201);
    assert.strictEqual(updatedFields.$set.profileIconFileId, 'media_1');

    for (const allowedRole of ['student', 'admin']) {
      const { res: resRes, state: stateRes } = createMockRes();
      await mediaController.handleMediaUpload(
        {
          user: { id: 'stu_media_ok', role: allowedRole },
          body: { type: 'resume' },
          file: {
            originalname: 'resume.pdf',
            mimetype: 'application/pdf',
            size: 9,
            buffer: Buffer.from('%PDF-1.7'),
          },
        },
        resRes,
        (err) => {
          throw err;
        }
      );
      assert.strictEqual(stateRes.statusCode, 201);
    }

    const { res: resProj, state: stateProj } = createMockRes();
    await mediaController.handleMediaUpload(
      {
        user: { id: 'stu_media_ok', role: 'student' },
        body: { type: 'project-media', projectId: 'proj_1' },
        file: {
          originalname: 'demo.png',
          mimetype: 'image/png',
          size: 4,
          buffer: Buffer.from('PNG!'),
        },
      },
      resProj,
      (err) => {
        throw err;
      }
    );
    assert.strictEqual(stateProj.statusCode, 201);
    assert.strictEqual(uploadCount, 4);
  } finally {
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserFindByIdAndUpdate;
    storageService.uploadFile = origUploadFile;
    storageService.deleteSupersededFile = origDeleteSuperseded;
  }
});
