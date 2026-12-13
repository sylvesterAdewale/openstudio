import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { ClientMessageSchema, PRESETS_FILE, type ServerMessage } from '@openstudio/core';
import { watch } from 'chokidar';
import { WebSocketServer, type WebSocket } from 'ws';
import { gitCommit, gitStatus } from './git.js';
import { freePort, proxyRequest, proxyUpgrade, type Target } from './proxy.js';
import { isSourceFile, Project } from './project.js';
import { formatNew } from './style.js';

const HOST = '127.0.0.1';
const BASE = '/__openstudio';

export type EngineOptions = {
  /** Project root: the folder with the app's package.json. */
  root: string;
  port?: number;
  /** Built studio UI to serve. Without it the studio path explains how to build it. */
  studioDir?: string;
  /** Where the app's dev-server output goes. Defaults to this process's stdio. */
  stdio?: 'inherit' | 'ignore';
};

export type Engine = {
  /** Open this in a browser: it carries the session token. */
  url: string;
  origin: string;
  token: string;
  appPort: number;
  project: Project;
  stop(): Promise<void>;
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

/**
 * Starts the app's dev server and the engine in front of it. One origin serves both: the
 * studio under `/__openstudio/`, everything else proxied to the app, so the studio can read
 * the app frames' DOM directly.
 */
export async function startEngine(options: EngineOptions): Promise<Engine> {
  const root = path.resolve(options.root);
  const port = options.port ?? 4400;
  const token = randomBytes(24).toString('base64url');
  const project = new Project(root);
  await project.scan();
  // Loads the project's formatter and its plugins now, so the first edit does not wait for them.
  void formatNew(root, 'app/page.tsx', 'export {};\n');

  const appPort = await freePort(HOST);
  const target: Target = { host: HOST, port: appPort };
  const app = startNextDev(root, appPort, options.stdio ?? 'inherit');
  const exited = new Promise<never>((_, reject) => {
    app.once('exit', (code) => reject(new Error(`next dev exited early (code ${code})`)));
    app.once('error', reject);
  });
  exited.catch(() => {});

  const authorised = (candidate: string | null | undefined) => {
    if (!candidate) return false;
    const a = Buffer.from(candidate);
    const b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
  };

  const sockets = new Set<WebSocket>();
  const broadcast = (message: ServerMessage) => {
    const text = JSON.stringify(message);
    for (const socket of sockets) if (socket.readyState === socket.OPEN) socket.send(text);
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${HOST}:${port}`);
    if (url.pathname === BASE || url.pathname.startsWith(`${BASE}/`)) {
      if (url.pathname.startsWith(`${BASE}/api/`)) {
        const given = url.searchParams.get('token') ?? req.headers['x-openstudio-token'];
        if (!authorised(Array.isArray(given) ? given[0] : given))
          return send(res, 401, { error: 'Bad token' });
        return void api(url, res, project).catch((error) =>
          send(res, 500, { error: String(error) }),
        );
      }
      if (url.pathname === `${BASE}/preview/motion.js`) return servePreviewMotion(root, res);
      return serveStudio(url.pathname, res, options.studioDir);
    }
    proxyRequest(req, res, target);
  });

  // Ops run one at a time: each is computed against the file the previous one wrote.
  let queue: Promise<unknown> = Promise.resolve();
  const wss = new WebSocketServer({ noServer: true });
  wss.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('message', (data) => {
      let raw: unknown;
      try {
        raw = JSON.parse(String(data));
      } catch {
        return;
      }
      const parsed = ClientMessageSchema.safeParse(raw);
      if (!parsed.success) {
        const id =
          typeof (raw as { id?: unknown })?.id === 'string' ? (raw as { id: string }).id : '';
        socket.send(
          JSON.stringify({
            type: 'rejected',
            id,
            reason: 'unsupported',
            message: `Malformed message: ${parsed.error.issues[0]?.message ?? 'invalid'}`,
          } satisfies ServerMessage),
        );
        return;
      }
      const message = parsed.data;
      queue = queue
        .then(() =>
          message.type === 'op'
            ? project.applyOp(message.id, message.op)
            : message.type === 'savePreset'
              ? project.savePreset(message.id, message.name, message.animation)
              : message.type === 'setReducedMotion'
                ? project.setReducedMotion(message.id, message.on)
                : message.type === 'commit'
                  ? gitCommit(root, message.message, message.files).then((result): ServerMessage =>
                      result.ok
                        ? { type: 'committed', id: message.id, hash: result.hash }
                        : {
                            type: 'rejected',
                            id: message.id,
                            reason: 'unsupported',
                            message: result.error,
                          },
                    )
                  : message.type === 'undo'
                    ? project.undo(message.id)
                    : project.redo(message.id),
        )
        .then((reply) => socket.send(JSON.stringify(reply)))
        .catch((error) =>
          socket.send(
            JSON.stringify({
              type: 'rejected',
              id: message.id,
              reason: 'unsupported',
              message: `Engine error: ${error instanceof Error ? error.message : String(error)}`,
            } satisfies ServerMessage),
          ),
        );
    });
  });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', `http://${HOST}:${port}`);
    if (url.pathname !== `${BASE}/ws`) return proxyUpgrade(req, socket, head, target);
    if (!authorised(url.searchParams.get('token'))) {
      socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const watcher = watch(root, {
    ignoreInitial: true,
    ignored: (file, stats) => {
      const rel = path.relative(root, file).replaceAll('\\', '/');
      if (rel === '') return false;
      const parts = rel.split('/');
      if (parts.some((p) => p === 'node_modules' || p.startsWith('.'))) return true;
      return stats?.isFile() ? !isSourceFile(rel) && rel !== PRESETS_FILE : false;
    },
  });
  const onChange = (file: string) => {
    const rel = path.relative(root, file).replaceAll('\\', '/');
    if (rel === PRESETS_FILE) return broadcast({ type: 'presetsChanged' });
    void project
      .onDiskChange(rel)
      .then((change) => change && broadcast({ type: 'fileChanged', ...change }))
      .catch(() => {});
  };
  watcher.on('change', onChange).on('add', onChange).on('unlink', onChange);

  const stop = async () => {
    await watcher.close();
    for (const socket of sockets) socket.terminate();
    wss.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections();
    await killTree(app);
  };

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, HOST, resolve);
    });
    await Promise.race([waitForApp(target), exited]);
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  }

  const origin = `http://${HOST}:${port}`;
  return { url: `${origin}${BASE}/?token=${token}`, origin, token, appPort, project, stop };
}

function startNextDev(root: string, port: number, stdio: 'inherit' | 'ignore'): ChildProcess {
  let bin: string;
  try {
    bin = createRequire(path.join(root, 'package.json')).resolve('next/dist/bin/next');
  } catch {
    throw new Error(`Could not find Next.js in ${root}. Run this inside a Next.js project.`);
  }
  return spawn(process.execPath, [bin, 'dev', '-p', String(port), '-H', HOST], {
    cwd: root,
    env: { ...process.env, OPENSTUDIO: '1' },
    stdio,
  });
}

async function waitForApp(target: Target): Promise<void> {
  for (let attempt = 0; attempt < 240; attempt++) {
    try {
      await fetch(`http://${target.host}:${target.port}/`, { signal: AbortSignal.timeout(5000) });
      return; // any HTTP answer means the server is up
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw new Error('The app dev server did not start within 60 seconds');
}

/** `next dev` starts children of its own; killing only the parent leaves them on the port. */
function killTree(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.pid === undefined) return resolve();
    child.once('exit', () => resolve());
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
    setTimeout(resolve, 5000).unref();
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function api(url: URL, res: ServerResponse, project: Project): Promise<void> {
  switch (url.pathname.slice(`${BASE}/api/`.length)) {
    case 'routes':
      return send(res, 200, project.routes());
    case 'outline': {
      const outline = await project.outline(url.searchParams.get('route') ?? '/');
      return outline ? send(res, 200, outline) : send(res, 404, { error: 'No such route' });
    }
    case 'source': {
      const source = await project.sourceOf(url.searchParams.get('id') ?? '');
      return source ? send(res, 200, source) : send(res, 404, { error: 'No such node' });
    }
    case 'file': {
      const file = await project.outlineFile(url.searchParams.get('fileId') ?? '');
      return file ? send(res, 200, file) : send(res, 404, { error: 'No such file' });
    }
    case 'props': {
      const props = await project.propsOf(url.searchParams.get('id') ?? '');
      return props ? send(res, 200, props) : send(res, 404, { error: 'Not a component instance' });
    }
    case 'components':
      return send(res, 200, await project.projectComponents());
    case 'instances':
      return send(res, 200, project.instanceIndex());
    case 'presets':
      return send(res, 200, await project.presets());
    case 'project':
      return send(res, 200, { name: path.basename(project.root) });
    case 'git':
      return send(res, 200, await gitStatus(project.root));
    case 'reduced-motion':
      return send(res, 200, await project.reducedMotion());
    default:
      return send(res, 404, { error: 'Unknown endpoint' });
  }
}

/**
 * The project's own Motion build, for live preview inside the app frames. Using the
 * project's copy means the preview runs the same code the page will.
 */
function servePreviewMotion(root: string, res: ServerResponse): void {
  let file: string | undefined;
  try {
    const manifest = createRequire(path.join(root, 'package.json')).resolve('motion/package.json');
    file = path.join(path.dirname(manifest), 'dist', 'motion.js');
  } catch {
    file = undefined;
  }
  if (!file || !existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/javascript; charset=utf-8' });
    res.end(
      '// OpenStudio: "motion" is not installed in this project, so effects cannot be previewed.',
    );
    return;
  }
  res.writeHead(200, {
    'content-type': 'text/javascript; charset=utf-8',
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(res);
}

function serveStudio(pathname: string, res: ServerResponse, studioDir: string | undefined): void {
  if (!studioDir || !existsSync(path.join(studioDir, 'index.html'))) {
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('OpenStudio: the studio UI is not built. Run `pnpm build` in the OpenStudio repo.');
    return;
  }
  const relative = decodeURIComponent(pathname.slice(BASE.length)).replace(/^\/+/, '');
  let file = path.resolve(studioDir, relative);
  // Never serve anything outside the studio folder; unknown paths get the app shell.
  const inside = file === studioDir || file.startsWith(studioDir + path.sep);
  if (!inside || !existsSync(file) || !statSync(file).isFile())
    file = path.join(studioDir, 'index.html');
  res.writeHead(200, {
    'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(res);
}

export type { IncomingMessage };
