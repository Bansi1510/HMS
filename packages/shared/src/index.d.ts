export const HOSTEL_TYPES: readonly ['boys', 'girls', 'coed'];
export function isRegistered(key: string): boolean;
export function listRegistered(): string[];
export function registerModule(code: string, actions: string[]): void;
