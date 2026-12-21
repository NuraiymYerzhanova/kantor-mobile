import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { AuthService } from '../AuthService.ts';
import { bearerToken } from '../AuthGuard.ts';
import { parse } from './validation.ts';

const email = z.string().trim().max(254).pipe(z.email('Enter a valid email address.'));
const registerSchema = z.object({
  email,
  password: z.string().min(10, 'Use at least 10 characters.').max(128),
  displayName: z.string().trim().min(1, 'Enter a name.').max(80),
});
const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password.').max(128) });

export class AuthController {
  constructor(private readonly auth: AuthService) {}

  register: RequestHandler = async (req, res) => {
    res.status(201).json(await this.auth.register(parse(registerSchema, req.body)));
  };
  login: RequestHandler = async (req, res) => {
    res.json(await this.auth.login(parse(loginSchema, req.body)));
  };
  logout: RequestHandler = async (req, res) => {
    await this.auth.logout(bearerToken(req)!);
    res.status(204).end();
  };
}
