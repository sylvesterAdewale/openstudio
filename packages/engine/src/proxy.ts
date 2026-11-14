import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';

export type Target = { host: string; port: number };

/**
 * Forwards a request to the app's dev server untouched. Headers are passed through as they
 * are, including `Host`, so the app sees the studio's origin and treats its own assets and
 * HMR requests as same-origin.
 */
export function proxyRequest(req: IncomingMessage, res: ServerResponse, target: Target): void {
  const upstream = http.request(
    { ...target, method: req.method, path: req.url, headers: req.headers },
    (response) => {
      res.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
    res.end('OpenStudio: the app dev server is not responding.');
  });
  req.pipe(upstream);
}

/** Forwards a WebSocket upgrade (HMR) by replaying the handshake and piping both ways. */
export function proxyUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer, target: Target) {
  const upstream = net.connect(target.port, target.host, () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    }
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (head.length > 0) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
  socket.on('close', () => upstream.destroy());
}

/** Asks the OS for a port nobody is using. */
export function freePort(host = '127.0.0.1'): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, host, () => {
      const address = probe.address();
      probe.close(() =>
        typeof address === 'object' && address
          ? resolve(address.port)
          : reject(new Error('no port')),
      );
    });
  });
}
