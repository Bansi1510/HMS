// Plain API calls for the hostel's own subscription (plan, invoices, payments). No Redux in here.
import { api } from '../lib/api';

export const subscriptionService = {
  current: () => api<any>('/subscription'),
  plans: () => api<any[]>('/subscription/plans'),
  checkout: (planCode: string, billingCycle: string) =>
    api<any>('/subscription/checkout', { body: { planCode, billingCycle } }),
  action: (p: string) => api(`/subscription/${p}`, { method: 'POST', body: {} }),
  invoices: () => api<any[]>('/subscription/invoices'),
  invoice: (id: string) => api<any>(`/subscription/invoices/${id}`),
  payments: () => api<any[]>('/subscription/payments'),
  history: () => api<any[]>('/subscription/history'),
  payRazorpay: (id: string) => api<any>(`/subscription/invoices/${id}/pay/razorpay`, { body: {} }),
  payManual: (id: string, body: Record<string, unknown>) =>
    api(`/subscription/invoices/${id}/pay/manual`, { body }),
  /** Signed upload of a payment proof; resolves to the stored file id (undefined when uploads are not configured). */
  async uploadProof(file: File | null): Promise<string | undefined> {
    let sig: any;
    try {
      sig = await api<any>('/subscription/proof/signature', { body: {} });
    } catch (e: any) {
      if (e?.status === 503) return undefined;
      throw e;
    } // uploads not configured
    if (!file) throw new Error('Attach a screenshot or PDF of the payment');
    if (file.size > sig.maxBytes) throw new Error('File is larger than 5 MB');
    const fd = new FormData();
    fd.append('file', file);
    fd.append('api_key', sig.apiKey);
    fd.append('timestamp', String(sig.timestamp));
    fd.append('folder', sig.folder);
    fd.append('type', sig.type);
    fd.append('signature', sig.signature);
    const res = await fetch(sig.uploadUrl, { method: 'POST', body: fd });
    const u = await res.json();
    if (!res.ok) throw new Error('Upload failed');
    const r = await api<{ fileId: string }>('/subscription/proof', {
      body: {
        publicId: u.public_id,
        version: u.version,
        signature: u.signature,
        resourceType: u.resource_type,
        bytes: u.bytes,
        format: u.format,
        originalFilename: u.original_filename,
      },
    });
    return r.fileId;
  },
};
