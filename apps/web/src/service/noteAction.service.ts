// Generic "ask for a reason/note, then POST it" call used by NoteAction (cancel invoice, waive fine, reject expense, ...).
import { api } from '../lib/api';

export const noteActionService = {
  post: (path: string, body: Record<string, unknown>) => api(path, { body }),
};
