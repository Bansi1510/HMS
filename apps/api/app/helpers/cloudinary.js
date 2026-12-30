// Cloudinary helpers (no SDK). Files are uploaded by the browser directly to Cloudinary using a server-signed request,
// stored as type=authenticated (not publicly reachable) and only ever viewed through short-lived signed download URLs.
const crypto = require('crypto');
const config = require('../../config');
const { AppError } = require('../../utils/lib/errors');

const isConfigured = () =>
  !!(config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret);
const need = () => {
  if (!isConfigured())
    throw new AppError(503, 'FILES_NOT_CONFIGURED', 'File uploads are not configured');
};
const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');

/** Cloudinary API signature: params sorted by key, `k=v` joined by `&`, secret appended, SHA-1 hex. */
function signParams(params, secret = config.cloudinary.apiSecret) {
  const str = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return sha1(str + secret);
}
/** Parameters the browser needs to upload ONE file into the tenant's own folder. */
function uploadSignature({ folder, maxBytes }) {
  need();
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { folder, timestamp, type: 'authenticated' };
  return {
    cloudName: config.cloudinary.cloudName,
    apiKey: config.cloudinary.apiKey,
    ...params,
    signature: signParams(params),
    maxBytes,
    uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloudinary.cloudName}/auto/upload`,
  };
}
/** Verify the signature Cloudinary returns with an upload result: sha1("public_id=…&version=…" + secret). */
function verifyUploadResult(
  { publicId, version, signature },
  secret = config.cloudinary.apiSecret,
) {
  if (!secret || !signature) return false;
  const expected = Buffer.from(sha1(`public_id=${publicId}&version=${version}${secret}`));
  const got = Buffer.from(String(signature));
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}
/** Short-lived (default 5 min) signed download URL for an authenticated asset. */
function signedDownloadUrl({ publicId, resourceType = 'image', format, ttlSeconds = 300 }) {
  need();
  const params = {
    expires_at: Math.floor(Date.now() / 1000) + ttlSeconds,
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000),
    type: 'authenticated',
    ...(format ? { format } : {}),
  };
  const qs = new URLSearchParams({
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
    api_key: config.cloudinary.apiKey,
    signature: signParams(params),
  });
  return {
    url: `https://api.cloudinary.com/v1_1/${config.cloudinary.cloudName}/${resourceType}/download?${qs}`,
    expiresInSeconds: ttlSeconds,
  };
}
module.exports = {
  isConfigured,
  signParams,
  uploadSignature,
  verifyUploadResult,
  signedDownloadUrl,
};
