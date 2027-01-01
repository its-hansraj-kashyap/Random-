import argon2 from 'argon2';

const ARGON2_OPTIONS = Object.freeze({
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB (OWASP recommended baseline for interactive logins)
  timeCost: 2,
  parallelism: 1,
});

const MAX_PASSWORD_LENGTH = 1024;

/**
 * Hashes a plaintext password using Argon2id.
 */
export async function hashPassword(plaintext) {
  if (typeof plaintext !== 'string' || plaintext.length === 0) {
    throw new Error('Password must be a non-empty string');
  }
  if (plaintext.length > MAX_PASSWORD_LENGTH) {
    throw new Error('Password exceeds maximum supported length');
  }
  return argon2.hash(plaintext, ARGON2_OPTIONS);
}

/**
 * Verifies a plaintext password against an Argon2id hash using constant-time verification.
 */
export async function verifyPassword(hash, plaintext) {
  if (
    typeof hash !== 'string' ||
    typeof plaintext !== 'string' ||
    !hash.startsWith('$argon2id$') ||
    plaintext.length === 0 ||
    plaintext.length > MAX_PASSWORD_LENGTH
  ) {
    return false;
  }
  try {
    return await argon2.verify(hash, plaintext);
  } catch {
    return false;
  }
}
