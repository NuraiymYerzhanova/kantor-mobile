import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { AuthService } from '../AuthService.ts';
import { bearerToken } from '../AuthGuard.ts';
import { ApiError } from '../errors.ts';
import { LoginLimiter } from '../LoginLimiter.ts';
import { parse } from './validation.ts';

const email = z.string().trim().max(254).pipe(z.email('Enter a valid email address.'));
const registerSchema = z.object({
  email,
  password: z.string().min(10, 'Use at least 10 characters.').max(128),
  displayName: z.string().trim().min(1, 'Enter a name.').max(80),
});
const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password.').max(128) });

export class AuthController {
  private readonly limiter = new LoginLimiter();
  constructor(private readonly auth: AuthService) {}

  register: RequestHandler = async (req, res) => {
    res.status(201).json(await this.auth.register(parse(registerSchema, req.body)));
  };
  login: RequestHandler = async (req, res) => {
    const input = parse(loginSchema, req.body);
    const key = `${req.ip} ${input.email.toLowerCase()}`;
    this.limiter.check(key);
    try {
      const session = await this.auth.login(input);
      this.limiter.succeeded(key);
      res.json(session);
    } catch (error) {
      if (error instanceof ApiError) this.limiter.failed(key);
      throw error;
    }
  };
  logout: RequestHandler = async (req, res) => {
    await this.auth.logout(bearerToken(req)!);
    res.status(204).end();
  };
}
