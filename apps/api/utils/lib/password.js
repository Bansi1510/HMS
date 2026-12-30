const crypto = require('crypto');
// scrypt, per-password random salt; format: scrypt$N$salt$hash (base64url)
const N = 16384;
const hash = (pw) => {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 64, { N });
  return `scrypt$${N}$${salt.toString('base64url')}$${h.toString('base64url')}`;
};
const DUMMY = hash('dummy-password-for-timing');
function verify(pw, stored) {
  const [alg, n, salt, h] = (stored || DUMMY).split('$');
  if (alg !== 'scrypt') return false;
  const got = crypto.scryptSync(pw, Buffer.from(salt, 'base64url'), 64, { N: Number(n) });
  const want = Buffer.from(h, 'base64url');
  return got.length === want.length && crypto.timingSafeEqual(got, want) && !!stored; // runs the same work for unknown accounts
}
const strong = (pw) =>
  typeof pw === 'string' &&
  pw.length >= 12 &&
  pw.length <= 128 &&
  /[a-z]/.test(pw) &&
  /[A-Z]/.test(pw) &&
  /\d/.test(pw);
module.exports = { hash, verify, strong };
