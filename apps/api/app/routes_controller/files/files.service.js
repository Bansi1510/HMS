// Tenant file uploads via Cloudinary: server-signed direct upload into the tenant's own folder, verified registration,
// authenticated (never public) delivery through short-lived signed links.
const cloudinary = require('../../helpers/cloudinary');
const { AppError, unprocessable, notFound } = require('../../../utils/lib/errors');
const { one, run, unique } = require('../../helpers/tenantSql');

const MAX_BYTES = 5 * 1024 * 1024;
const FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];
const folder = (ctx, category) => `hms/${ctx.organizationId}/${category}`;
const signature = (ctx, category) => cloudinary.uploadSignature({ folder: folder(ctx, category), maxBytes: MAX_BYTES });

/** Trust nothing from the client except what Cloudinary's signature vouches for; the file must sit in this tenant's folder. */
async function register(ctx, category, d) {
  if (!cloudinary.isConfigured()) throw new AppError(503, 'FILES_NOT_CONFIGURED', 'File uploads are not configured');
  if (!d.publicId.startsWith(folder(ctx, category) + '/')) throw new AppError(403, 'FORBIDDEN', 'File does not belong to your organization');
  if (!cloudinary.verifyUploadResult(d)) throw new AppError(400, 'BAD_SIGNATURE', 'Upload signature is invalid');
  if (d.bytes > MAX_BYTES) throw unprocessable('File is too large (max 5 MB)');
  const fmt = String(d.format).toLowerCase();
  if (!FORMATS.includes(fmt)) throw unprocessable('Only images and PDF files are accepted');
  const [rows] = await unique(() => run(ctx, `INSERT INTO file_assets (organization_id, category, public_id, resource_type, delivery_type, format, bytes, original_filename, uploaded_by)
    VALUES (:o,:category,:pid,:rt,'authenticated',:fmt,:bytes,:name,:u) RETURNING id`,
  { category, pid: d.publicId, rt: d.resourceType, fmt, bytes: d.bytes, name: (d.originalFilename || '').slice(0, 255) || null, u: ctx.userId }), 'This file is already registered');
  return rows[0].id;
}
async function downloadLink(ctx, fileId) {
  const f = await one(ctx, "SELECT public_id, resource_type, format FROM file_assets WHERE organization_id=:o AND id=:id AND status='active'", { id: fileId });
  if (!f) throw notFound('File not found');
  return cloudinary.signedDownloadUrl({ publicId: f.public_id, resourceType: f.resource_type, format: f.format });
}
module.exports = { signature, register, downloadLink, MAX_BYTES };
