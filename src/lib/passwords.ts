import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";

// Argon2id is the library default. Memory and time match the OWASP guidance.
const ARGON = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

export function passwordRuleError(password: string): string | null {
  if (password.length < 10 || password.length > 128) {
    return "Use 10 to 128 characters.";
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Include at least one letter and one number.";
  }
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  return argonHash(password, ARGON);
}

export async function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  try {
    return await argonVerify(passwordHash, password);
  } catch {
    return false;
  }
}
