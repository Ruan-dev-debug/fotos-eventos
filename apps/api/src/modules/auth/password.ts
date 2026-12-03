import bcrypt from "bcryptjs";

const ROUNDS = 10;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/** Hash falso usado para gastar o mesmo tempo quando o e-mail não existe. */
export const DUMMY_HASH = bcrypt.hashSync("senha-que-nunca-sera-usada", ROUNDS);
