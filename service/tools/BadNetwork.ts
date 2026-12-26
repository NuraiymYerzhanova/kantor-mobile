import { createServer, request as forward, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Mode = 'normal' | 'slow' | 'offline' | 'lose-request' | 'lose-reply' | 'reject';
export const MODES: Record<Mode, string> = {
  normal: 'everything passes',
  slow: 'answers take 3 s for a read and 8 s for a change',
  offline: 'nothing passes until you choose another mode',
  'lose-request': 'the next change is lost BEFORE it reaches the service, then normal',
  'lose-reply': 'the next change reaches the service, its answer is lost, then normal',
  reject: 'the next read gets an error 503, then normal',
};

/**
 * Stands between the app and the service and damages the connection on purpose.
 * A lost message is never answered, so the app has to discover it with its own timeout.
 */
export class BadNetwork {
  mode: Mode = 'normal';
  readonly log: string[] = [];
  private readonly server: Server;
  constructor(private readonly servicePort: number, private readonly speed = 1) {
    this.server = createServer((req, res) => void this.pass(req, res));
  }

  listen(port: number, host?: string): Promise<number> {
    return new Promise((done, fail) => {
      this.server.once('error', fail);
      this.server.listen(port, host, () => done((this.server.address() as AddressInfo).port));
    });
  }
  close(): void { this.server.close(); this.server.closeAllConnections(); }

  private async pass(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const change = req.method === 'POST' && /\/(fundings|trades)$/.test(req.url!);
    const health = req.url!.endsWith('/health');
    const body: Buffer[] = [];
    try { for await (const part of req) body.push(part as Buffer); } catch { return; }
    const mode = this.mode;
    const note = (text: string) => { if (!health) this.log.push(`${req.method} ${req.url} ${text}`); };

    if (mode === 'offline') { note('blocked'); req.socket.destroy(); return; }
    if (mode === 'lose-request' && change) { this.mode = 'normal'; note('LOST before the service'); return; }
    if (mode === 'reject' && req.method === 'GET' && !health) {
      this.mode = 'normal'; note('answered with 503');
      res.writeHead(503, { 'access-control-allow-origin': req.headers.origin ?? '*' }).end(); return;
    }
    const loseReply = mode === 'lose-reply' && change;
    if (loseReply) this.mode = 'normal';
    // A browser asks permission (OPTIONS) before each request to another port. A phone does not,
    // so that extra message is not delayed: the browser version then waits as long as a phone.
    const preflight = req.method === 'OPTIONS';
    const delay = mode === 'slow' && !health && !preflight ? (change ? 8000 : 3000) / this.speed : 0;

    const outgoing = forward({ port: this.servicePort, host: '127.0.0.1', method: req.method, path: req.url, headers: req.headers }, (answer) => {
      const parts: Buffer[] = [];
      answer.on('data', (part) => parts.push(part));
      answer.on('end', () => setTimeout(() => {
        if (loseReply) { note(`-> ${answer.statusCode}, but the REPLY WAS LOST`); return; }
        note(`-> ${answer.statusCode}${delay ? ' (slow)' : ''}`);
        res.writeHead(answer.statusCode!, answer.headers).end(Buffer.concat(parts));
      }, delay));
    });
    outgoing.on('error', () => req.socket.destroy());
    outgoing.end(Buffer.concat(body));
  }
}
