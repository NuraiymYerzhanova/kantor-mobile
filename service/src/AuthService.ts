import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { Database, Queryable } from './Database.ts';
import { ApiError } from './errors.ts';

export interface User { id: string; email: string; displayName: string }
export interface Session { token: string; expiresAt: string; user: User }

const SESSION_DAYS = 7;
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
// Checked when the email is unknown, so both failures take about the same time.
const unusedHash = hash(randomBytes(16).toString('hex'));

export class AuthService {
  constructor(private readonly db: Database) {}

  async register(input: { email: string; password: string; displayName: string }): Promise<Session> {
    const passwordHash = await hash(input.password); // Argon2id by default
    try {
      return await this.db.transaction(async (tx) => {
        const [user] = await tx.query(
          `INSERT INTO users (email, password_hash, display_name) VALUES ($1, $2, $3)
           RETURNING id, email, display_name`,
          [input.email, passwordHash, input.displayName]);
        await tx.query(`INSERT INTO wallets (user_id, currency_code) VALUES ($1, 'PLN')`, [user!.id]);
        return this.createSession(tx, toUser(user!));
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ApiError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
      }
      throw error;
    }
  }

  async login(input: { email: string; password: string }): Promise<Session> {
    const [row] = await this.db.query('SELECT * FROM users WHERE lower(email) = lower($1)', [input.email]);
    const correct = await verify(row?.password_hash ?? (await unusedHash), input.password);
    if (!row || !correct) throw new ApiError(401, 'UNAUTHORISED', 'The email or password is wrong.');
    return this.createSession(this.db, toUser(row));
  }

  async logout(token: string): Promise<void> {
    await this.db.query('UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
      [tokenHash(token)]);
  }

  /** Returns the owner of a valid session, or null. */
  async authenticate(token: string): Promise<User | null> {
    const [row] = await this.db.query(
      `SELECT u.id, u.email, u.display_name FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`, [tokenHash(token)]);
    return row ? toUser(row) : null;
  }

  private async createSession(db: Queryable, user: User): Promise<Session> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
    // Only the hash is stored: a copy of the database does not give usable tokens.
    await db.query('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, tokenHash(token), expiresAt]);
    return { token, expiresAt, user };
  }
}

const toUser = (row: Record<string, any>): User =>
  ({ id: row.id, email: row.email, displayName: row.display_name });
