// Plain call (no Redux): direct-to-Cloudinary upload using a server-signed request. Returns the body the API needs to register the file.
export interface UploadSig {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  type: string;
  signature: string;
  uploadUrl: string;
  maxBytes: number;
}
export async function uploadSigned(sig: UploadSig, file: File) {
  if (file.size > sig.maxBytes) throw new Error('File is larger than 5 MB');
  if (!/^(image\/(png|jpe?g|webp)|application\/pdf)$/.test(file.type))
    throw new Error('Only images (PNG, JPG, WebP) and PDF files are accepted');
  const fd = new FormData();
  fd.append('file', file);
  fd.append('api_key', sig.apiKey);
  fd.append('timestamp', String(sig.timestamp));
  fd.append('folder', sig.folder);
  fd.append('type', sig.type);
  fd.append('signature', sig.signature);
  const res = await fetch(sig.uploadUrl, { method: 'POST', body: fd });
  const u = await res.json().catch(() => null);
  if (!res.ok || !u) throw new Error('Upload failed');
  return {
    publicId: u.public_id,
    version: u.version,
    signature: u.signature,
    resourceType: u.resource_type,
    bytes: u.bytes,
    format: u.format,
    originalFilename: u.original_filename,
  };
}
