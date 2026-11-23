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
  const reduced = req.method === 'GET' && REDUCED_PARAM.test(req.url ?? '');
  // To add a script to the page, the page must come back uncompressed.
  const headers = reduced ? { ...req.headers, 'accept-encoding': 'identity' } : req.headers;
  const upstream = http.request(
    { ...target, method: req.method, path: req.url, headers },
    (response) => {
      const html = /text\/html/.test(String(response.headers['content-type'] ?? ''));
      if (!reduced || !html) {
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(res);
        return;
      }
      const chunks: Buffer[] = [];
      response.on('data', (c: Buffer) => chunks.push(c));
      response.on('end', () => {
        const page = injectReducedMotion(Buffer.concat(chunks).toString('utf8'));
        const {
          'content-length': _length,
          'content-encoding': _encoding,
          ...rest
        } = response.headers;
        res.writeHead(response.statusCode ?? 200, rest);
        res.end(page);
      });
    },
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
    res.end('OpenStudio: the app dev server is not responding.');
  });
  req.pipe(upstream);
}

/**
 * The studio's "Reduced motion" preview (task 2.23): a frame loads its page with this query
 * parameter, and the proxy adds a script to that page, before any of the app's own, that
 * makes `prefers-reduced-motion` match. The app and its Motion then behave exactly as for a
 * visitor who asked their system for less motion. Dev only: it exists in the proxy alone.
 */
const REDUCED_PARAM = /[?&]__openstudio_reduced=1(&|$)/;
const REDUCED_SCRIPT =
  '<script>(()=>{const m=window.matchMedia.bind(window);' +
  'window.matchMedia=(q)=>/prefers-reduced-motion(?!\\s*:\\s*no-preference)/.test(q)' +
  '?{matches:true,media:q,onchange:null,addListener(){},removeListener(){},' +
  'addEventListener(){},removeEventListener(){},dispatchEvent(){return false}}:m(q);})();</script>';

export function injectReducedMotion(page: string): string {
  const head = /<head[^>]*>/i.exec(page);
  if (!head) return REDUCED_SCRIPT + page;
  const at = head.index + head[0].length;
  return page.slice(0, at) + REDUCED_SCRIPT + page.slice(at);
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
