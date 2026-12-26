import express, { type ErrorRequestHandler } from 'express';
import { AccountService } from './AccountService.ts';
import { AuthService } from './AuthService.ts';
import { authGuard } from './AuthGuard.ts';
import type { Database } from './Database.ts';
import { ApiError } from './errors.ts';
import type { NbpClient } from './NbpClient.ts';
import { OperationService } from './OperationService.ts';
import { RateService } from './RateService.ts';
import { AccountController } from './controllers/AccountController.ts';
import { AuthController } from './controllers/AuthController.ts';
import { OperationController } from './controllers/OperationController.ts';
import { RateController } from './controllers/RateController.ts';

export function createApp(options: { db: Database; nbp: NbpClient; allowLocalBrowser?: boolean }) {
  const authService = new AuthService(options.db);
  const rateService = new RateService(options.db, options.nbp);
  const auth = new AuthController(authService);
  const rates = new RateController(rateService);
  const accounts = new AccountController(new AccountService(options.db));
  const operations = new OperationController(new OperationService(options.db));

  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  if (options.allowLocalBrowser) app.use(localBrowser);
  app.use(express.json({ limit: '10kb' }));

  const api = express.Router();
  // The app keeps its own dated copies. A hidden HTTP cache could show old data as new.
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.get('/health', (_req, res) => { res.json({ status: 'ok' }); });
  api.post('/auth/register', auth.register);
  api.post('/auth/login', auth.login);
  api.use(authGuard(authService)); // every route below needs a session
  api.post('/auth/logout', auth.logout);
  api.get('/rates', rates.current);
  api.get('/rates/:code/history', rates.history);
  api.get('/wallets', accounts.wallets);
  api.get('/transactions', accounts.transactions);
  api.post('/fundings', operations.fund);
  api.post('/trades', operations.trade);
  api.get('/operations/:operationId', operations.outcome);

  app.use('/api/v1', api);
  app.use(() => { throw new ApiError(404, 'NOT_FOUND', 'This address does not exist.'); });
  app.use(sendError);
  return { app, rateService };
}

/** Lets the browser version of the app call the service during local development. */
const localBrowser: express.RequestHandler = (req, res, next) => {
  const origin = req.get('origin');
  if (origin && /^http:\/\/localhost(:\d+)?$/.test(origin)) {
    res.set({
      'Access-Control-Allow-Origin': origin, Vary: 'Origin',
      'Access-Control-Allow-Headers': 'authorization, content-type',
    });
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  }
  next();
};

const sendError: ErrorRequestHandler = (error, _req, res, _next) => {
  let known = error;
  if (!(error instanceof ApiError)) {
    const status = (error as { status?: number }).status;
    if (status && status >= 400 && status < 500) {
      known = new ApiError(400, 'VALIDATION_ERROR', 'The request could not be read.');
    } else {
      console.error(error); // details stay on the server
      known = new ApiError(500, 'SERVER_ERROR', 'Something went wrong on the server.');
    }
  }
  res.status(known.status).json({ error: { code: known.code, message: known.message } });
};
