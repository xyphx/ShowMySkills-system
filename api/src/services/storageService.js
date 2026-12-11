const DEFAULT_TIMEOUT_MS = 15000;

const createHttpError = (message, statusCode = 500, cause = null) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (cause) err.cause = cause;
  return err;
};

const parseTimeoutMs = () => {
  const parsed = Number(process.env.STORAGE_TIMEOUT_MS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS;
};

const parseResponseBody = async (response) => {
  if (typeof response.text === 'function') {
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return { raw: text };
    }
  }
  if (typeof response.json === 'function') {
    return response.json().catch(() => null);
  }
  return null;
};

const executeFetchWithTimeout = async (url, options, timeoutMs, fetchImpl = globalThis.fetch) => {
  if (typeof fetchImpl !== 'function') {
    throw createHttpError('Fetch API is not available in this runtime', 500);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetchImpl(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
      throw createHttpError('Storage service request timed out', 504, err);
    }
    throw createHttpError('Storage service is currently unavailable', 503, err);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Read and validate XyphX centralized storage configuration from environment.
 * Never hardcodes credentials or falls back to default secrets.
 */
export const getStorageConfig = (overrides = {}) => {
  const baseUrl = (overrides.baseUrl ?? process.env.STORAGE_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const productId = (overrides.productId ?? process.env.STORAGE_PRODUCT_ID ?? '').trim();
  const productKey = (overrides.productKey ?? process.env.STORAGE_PRODUCT_KEY ?? '').trim();
  const productSecret = (overrides.productSecret ?? process.env.STORAGE_PRODUCT_SECRET ?? '').trim();

  const missing = [];
  if (!baseUrl) missing.push('STORAGE_BASE_URL');
  if (!productId) missing.push('STORAGE_PRODUCT_ID');
  if (!productKey) missing.push('STORAGE_PRODUCT_KEY');
  if (!productSecret) missing.push('STORAGE_PRODUCT_SECRET');

  if (missing.length > 0) {
    throw createHttpError(
      `Centralized storage configuration is incomplete. Missing: ${missing.join(', ')}`,
      500
    );
  }

  return {
    baseUrl,
    productId,
    productKey,
    productSecret,
    timeoutMs: overrides.timeoutMs || parseTimeoutMs(),
  };
};

export const isStorageConfigured = () => {
  try {
    getStorageConfig();
    return true;
  } catch {
    return false;
  }
};

/**
 * XyphX Centralized Object Storage Service Integration
 * Target Storage: storage.xyphx.com
 */
export class StorageService {
  constructor(config = {}) {
    this._baseUrl = config.baseUrl;
    this._productId = config.productId;
    this._productKey = config.productKey;
    this._productSecret = config.productSecret;
    this._timeoutMs = config.timeoutMs;
  }

  get baseUrl() {
    return (this._baseUrl || process.env.STORAGE_BASE_URL || 'https://storage.xyphx.com')
      .trim()
      .replace(/\/+$/, '');
  }

  get productId() {
    return (this._productId || process.env.STORAGE_PRODUCT_ID || '').trim();
  }

  get productKey() {
    return (this._productKey || process.env.STORAGE_PRODUCT_KEY || '').trim();
  }

  get productSecret() {
    return (this._productSecret || process.env.STORAGE_PRODUCT_SECRET || '').trim();
  }

  get timeoutMs() {
    return this._timeoutMs || parseTimeoutMs();
  }

  isConfigured() {
    const resolvedBaseUrl = (this._baseUrl ?? process.env.STORAGE_BASE_URL ?? '').trim();
    return Boolean(resolvedBaseUrl && this.productId && this.productKey && this.productSecret);
  }

  getHeaders() {
    return {
      'X-Product-ID': this.productId,
      'X-Product-Key': this.productKey,
      'X-Product-Secret': this.productSecret,
    };
  }

  _requireConfig() {
    return getStorageConfig({
      baseUrl: this._baseUrl ?? process.env.STORAGE_BASE_URL,
      productId: this._productId ?? process.env.STORAGE_PRODUCT_ID,
      productKey: this._productKey ?? process.env.STORAGE_PRODUCT_KEY,
      productSecret: this._productSecret ?? process.env.STORAGE_PRODUCT_SECRET,
      timeoutMs: this.timeoutMs,
    });
  }

  /**
   * Upload file to XyphX centralized storage.
   * Accepts both `originalName` and `fileName` for compatibility across uploadController and mediaController.
   */
  async uploadFile(
    { buffer, originalName, fileName, mimeType = 'application/octet-stream', userId, projectId } = {},
    { fetchImpl = globalThis.fetch } = {}
  ) {
    if (!userId || !String(userId).trim()) {
      throw createHttpError('userId is required for centralized storage upload.', 401);
    }

    if (!buffer || (!Buffer.isBuffer(buffer) && !(buffer instanceof Uint8Array)) || buffer.length === 0) {
      throw createHttpError('File buffer is required for upload.', 400);
    }

    const config = this._requireConfig();
    const resolvedName = originalName || fileName || 'upload';

    const formData = new FormData();
    const blob = new Blob([buffer], { type: mimeType || 'application/octet-stream' });
    formData.append('file', blob, resolvedName);
    formData.append('userId', String(userId).trim());

    if (projectId !== undefined && projectId !== null && String(projectId).trim()) {
      formData.append('projectId', String(projectId).trim());
    }

    const response = await executeFetchWithTimeout(
      `${config.baseUrl}/files/upload`,
      {
        method: 'POST',
        headers: {
          'X-Product-ID': config.productId,
          'X-Product-Key': config.productKey,
          'X-Product-Secret': config.productSecret,
        },
        body: formData,
      },
      config.timeoutMs,
      fetchImpl
    );

    const payload = await parseResponseBody(response);

    if (!response.ok) {
      const upstreamMsg =
        payload?.message || payload?.error || `Storage upload failed with status ${response.status}`;
      const status =
        response.status >= 400 && response.status < 500 && response.status !== 401 && response.status !== 403
          ? response.status
          : 502;
      throw createHttpError(upstreamMsg, status);
    }

    const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
    const fileId = data?.fileId;
    const url = data?.url;

    if (!fileId || typeof fileId !== 'string' || !url || typeof url !== 'string') {
      throw createHttpError('Invalid response from storage service: missing fileId or url', 502);
    }

    return {
      fileId: fileId.trim(),
      originalName: data.originalName || resolvedName,
      mimeType: data.mimeType || mimeType || '',
      sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : buffer.length,
      url: url.trim(),
      storage: data.storage,
    };
  }

  async downloadFile(fileId) {
    if (!this.isConfigured()) throw new Error('Centralized storage is not configured.');
    if (!fileId) throw new Error('fileId is required to download a file.');
    const response = await fetch(`${this.baseUrl}/files/${encodeURIComponent(fileId)}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    if (!response.ok) throw new Error(`Centralized Storage Download Error: status ${response.status}`);
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      mimeType: response.headers.get('content-type') || 'application/octet-stream',
      fileName: response.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/i)?.[1] || 'resume',
    };
  }

  /**
   * Delete file from XyphX centralized storage.
   * Supports both `deleteFile({ fileId, userId }, options)` and `deleteFile(fileId, userId, options)`.
   */
  async deleteFile(arg1, arg2, arg3) {
    let fileId;
    let userId;
    let options = {};

    if (arg1 && typeof arg1 === 'object') {
      fileId = arg1.fileId;
      userId = arg1.userId;
      options = arg2 || {};
    } else {
      fileId = arg1;
      userId = arg2;
      options = arg3 || {};
    }

    if (!fileId || typeof fileId !== 'string' || !fileId.trim()) {
      throw createHttpError('fileId is required to delete file.', 400);
    }

    if (!userId || !String(userId).trim()) {
      throw createHttpError('Authenticated user ID is required for storage deletion', 401);
    }

    const config = this._requireConfig();
    const fetchImpl = options.fetchImpl || globalThis.fetch;
    const normalizedFileId = fileId.trim();

    const response = await executeFetchWithTimeout(
      `${config.baseUrl}/files/${encodeURIComponent(normalizedFileId)}`,
      {
        method: 'DELETE',
        headers: {
          'X-Product-ID': config.productId,
          'X-Product-Key': config.productKey,
          'X-Product-Secret': config.productSecret,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ userId: String(userId).trim() }),
      },
      config.timeoutMs,
      fetchImpl
    );

    const payload = await parseResponseBody(response);

    if (!response.ok) {
      const upstreamMsg =
        payload?.message || payload?.error || `Storage deletion failed with status ${response.status}`;
      const status = response.status === 404 ? 404 : response.status === 403 ? 403 : 502;
      throw createHttpError(upstreamMsg, status);
    }

    return {
      success: true,
      fileId: normalizedFileId,
      ...(payload && typeof payload === 'object' ? payload : {}),
    };
  }

  /**
   * Fetch user storage quota and current usage breakdown.
   */
  async getUserQuota(userId, { fetchImpl = globalThis.fetch } = {}) {
    if (!userId || !String(userId).trim()) {
      throw createHttpError('userId is required to fetch storage quota.', 400);
    }

    const config = this._requireConfig();
    const response = await executeFetchWithTimeout(
      `${config.baseUrl}/storage/usage?userId=${encodeURIComponent(String(userId).trim())}`,
      {
        method: 'GET',
        headers: {
          'X-Product-ID': config.productId,
          'X-Product-Key': config.productKey,
          'X-Product-Secret': config.productSecret,
        },
      },
      config.timeoutMs,
      fetchImpl
    );

    const payload = await parseResponseBody(response);
    if (!response.ok) {
      const errorMsg =
        payload?.message || payload?.error || `Failed to fetch quota with status ${response.status}`;
      throw createHttpError(errorMsg, 502);
    }

    return payload;
  }

  /**
   * Best-effort deletion of a superseded file after DB update succeeds.
   * Retries once on transient errors and logs structured reconciliation details if deletion still fails.
   */
  async deleteSupersededFile(
    { fileId, userId, context = 'unknown' },
    { fetchImpl = globalThis.fetch } = {}
  ) {
    if (!fileId || typeof fileId !== 'string' || !fileId.trim()) {
      return { deleted: false, skipped: true, reason: 'missing_file_id' };
    }

    let lastError = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await this.deleteFile({ fileId, userId }, { fetchImpl });
        return { deleted: true, fileId: fileId.trim(), attempt };
      } catch (err) {
        lastError = err;
        if (err?.statusCode === 404) {
          return { deleted: false, notFound: true, fileId: fileId.trim() };
        }
        if (err?.statusCode && err.statusCode < 500) {
          break;
        }
      }
    }

    console.error(
      JSON.stringify({
        event: 'STORAGE_ORPHANED_FILE_RECONCILIATION_REQUIRED',
        context,
        fileId: fileId.trim(),
        userId: String(userId),
        error: lastError?.message || 'Unknown deletion error',
        timestamp: new Date().toISOString(),
      })
    );

    return {
      deleted: false,
      error: lastError?.message || 'Unknown deletion error',
      fileId: fileId.trim(),
    };
  }

  /**
   * Compensating cleanup: delete a newly uploaded file if the subsequent DB update fails.
   */
  async compensateFailedDbUpdate(
    { fileId, userId, context = 'unknown' },
    { fetchImpl = globalThis.fetch } = {}
  ) {
    if (!fileId || typeof fileId !== 'string' || !fileId.trim()) {
      return { cleanedUp: false, skipped: true };
    }

    try {
      await this.deleteFile({ fileId, userId }, { fetchImpl });
      return { cleanedUp: true, fileId: fileId.trim() };
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'STORAGE_COMPENSATION_CLEANUP_FAILED',
          context,
          fileId: fileId.trim(),
          userId: String(userId),
          error: err?.message || 'Unknown cleanup error',
          timestamp: new Date().toISOString(),
        })
      );
      return { cleanedUp: false, error: err?.message, fileId: fileId.trim() };
    }
  }
}

export const storageService = new StorageService();
export const uploadFile = (...args) => storageService.uploadFile(...args);
export const deleteFile = (...args) => storageService.deleteFile(...args);
export const deleteSupersededFile = (...args) => storageService.deleteSupersededFile(...args);
export const compensateFailedDbUpdate = (...args) => storageService.compensateFailedDbUpdate(...args);

export default storageService;
