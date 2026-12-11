import type {
  ClientMessage,
  InstanceProps,
  Preset,
  ProjectComponent,
  Route,
  ServerMessage,
} from '@openstudio/core';
import type { GitStatus, OutlineFile, SourceExcerpt } from '@openstudio/engine';
import type { InstanceIndex } from '@openstudio/next';

/** The studio's link to the engine: read-only queries over HTTP, edits over a WebSocket. */

const BASE = '/__openstudio';
/** The engine puts a random session token in the studio URL; every request carries it. */
const token = new URLSearchParams(location.search).get('token');
export const hasToken = token !== null;

async function get<T>(endpoint: string, params: Record<string, string> = {}): Promise<T> {
  const query = new URLSearchParams({ ...params, token: token ?? '' });
  const res = await fetch(`${BASE}/api/${endpoint}?${query}`);
  if (!res.ok) throw new Error(`${endpoint}: ${res.status}`);
  return (await res.json()) as T;
}

export const api = {
  routes: () => get<Route[]>('routes'),
  outline: (route: string) => get<OutlineFile[]>('outline', { route }),
  file: (fileId: string) => get<OutlineFile>('file', { fileId }),
  instances: () => get<InstanceIndex>('instances'),
  source: (id: string) => get<SourceExcerpt>('source', { id }),
  presets: () => get<{ presets: Preset[]; problems: string[] }>('presets'),
  project: () => get<{ name: string }>('project'),
  git: () => get<GitStatus>('git'),
  /** The project's own components, for the Insert menu (task C.4). */
  components: () => get<ProjectComponent[]>('components'),
  /** The Props panel's data for a component instance (task L.6). */
  props: (id: string) => get<InstanceProps>('props', { id }),
  reducedMotion: () => get<{ layout: string | null; on: boolean }>('reduced-motion'),
};

export type Reply = Extract<ServerMessage, { type: 'applied' | 'rejected' | 'committed' }>;
export type FileChanged = Extract<ServerMessage, { type: 'fileChanged' }>;
type Request = ClientMessage extends infer M
  ? M extends { id: string }
    ? Omit<M, 'id'>
    : never
  : never;

export type Connection = { send(request: Request): Promise<Reply>; close(): void };

export function connect(handlers: {
  onOpen(): void;
  onClose(): void;
  onFileChanged(event: FileChanged): void;
  onPresetsChanged(): void;
}): Connection {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = new WebSocket(`${scheme}://${location.host}${BASE}/ws?token=${token ?? ''}`);
  const waiting = new Map<string, (reply: Reply) => void>();
  let next = 0;

  socket.addEventListener('open', handlers.onOpen);
  socket.addEventListener('close', () => {
    for (const [id, resolve] of waiting) {
      resolve({
        type: 'rejected',
        id,
        reason: 'unsupported',
        message: 'Lost connection to the engine',
      });
    }
    waiting.clear();
    handlers.onClose();
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data)) as ServerMessage;
    if (message.type === 'fileChanged') return handlers.onFileChanged(message);
    if (message.type === 'presetsChanged') return handlers.onPresetsChanged();
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });

  return {
    send(request) {
      const id = String(++next);
      if (socket.readyState !== WebSocket.OPEN) {
        return Promise.resolve({
          type: 'rejected',
          id,
          reason: 'unsupported',
          message: 'Not connected to the engine',
        });
      }
      return new Promise((resolve) => {
        waiting.set(id, resolve);
        socket.send(JSON.stringify({ ...request, id }));
      });
    },
    close: () => socket.close(),
  };
}
