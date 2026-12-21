import type { Request, RequestHandler } from 'express';
import type { AuthService, User } from './AuthService.ts';
import { ApiError } from './errors.ts';

const users = new WeakMap<Request, User>();

export const bearerToken = (req: Request) => /^Bearer (\S+)$/.exec(req.get('authorization') ?? '')?.[1];

/** Stops every request that has no valid session, whatever the app shows on the screen. */
export function authGuard(auth: AuthService): RequestHandler {
  return async (req, _res, next) => {
    const token = bearerToken(req);
    const user = token ? await auth.authenticate(token) : null;
    if (!user) throw new ApiError(401, 'UNAUTHORISED', 'Please sign in.');
    users.set(req, user);
    next();
  };
}

/** The signed-in user. The ID always comes from the session, never from the request. */
export function requireUser(req: Request): User {
  const user = users.get(req);
  if (!user) throw new ApiError(401, 'UNAUTHORISED', 'Please sign in.');
  return user;
}
