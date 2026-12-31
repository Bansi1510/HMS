// Turns a stored ApiFailure back into an Error so shared UI (ErrorState) can show status-aware messages.
import { ApiError } from '../lib/api';
import type { ApiFailure } from '../store/helpers';

export const failureError = (f: ApiFailure | null | undefined): Error | null =>
  f ? new ApiError(f.status, f.code, f.message, f.details) : null;
