import bcrypt from "bcryptjs";

/**
 * Cost factor for bcrypt. 12 keeps a single hash near ~250ms on current
 * server hardware — slow enough to blunt offline cracking, fast enough that
 * sign-in stays responsive.
 */
const SALT_ROUNDS = 12;

/** Hashes a plaintext password for storage. */
export async function hashPassword(plaintext: string): Promise<string> {
  return bcrypt.hash(plaintext, SALT_ROUNDS);
}

/**
 * Verifies a plaintext password against a stored hash.
 *
 * When `hash` is null — an OAuth-only account with no password set — this
 * still runs a bcrypt comparison against a dummy hash before returning false,
 * so response time does not reveal whether the account exists.
 */
export async function verifyPassword(
  plaintext: string,
  hash: string | null,
): Promise<boolean> {
  if (hash === null) {
    await bcrypt.compare(plaintext, DUMMY_HASH);
    return false;
  }
  return bcrypt.compare(plaintext, hash);
}

/**
 * A real cost-12 bcrypt hash of a fixed placeholder string. It must be a valid
 * hash: bcrypt short-circuits on malformed input, which would reintroduce the
 * timing difference this exists to hide.
 */
const DUMMY_HASH =
  "$2b$12$8quGiitGIAHFCaiDx87z9.iQjaongc/vuwngSoKTUbqmKhb6wLB4e";
