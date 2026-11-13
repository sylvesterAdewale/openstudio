# OpenStudio

An open-source, local-first visual editor that runs on top of a real Next.js project.
It writes ordinary React + Tailwind + Motion code straight into your files: no JSON page
format, no proprietary runtime.

> Status: pre-alpha. Phase 0 (foundations) is in progress. Nothing here is usable yet.

## Packages

| Package              | What it holds                                                     |
| -------------------- | ----------------------------------------------------------------- |
| `packages/core`      | Node model, edit ops, animation IR, protocol types, splice writer |
| `packages/studio-ui` | The editor: a React + Vite single-page app                        |

More packages (engine, CLI, Next.js adapter, Tailwind writer) land as their phases start.

## Develop

Requires Node 20.19+ and pnpm 10 (`corepack enable` picks up the pinned version).

```sh
pnpm install
pnpm dev        # studio UI at http://localhost:5173
pnpm test
pnpm typecheck
```
