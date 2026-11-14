# OpenStudio

An open-source, local-first visual editor that runs on top of a real Next.js project.
It writes ordinary React + Tailwind + Motion code straight into your files: no JSON page
format, no proprietary runtime.

> Status: pre-alpha, Phase 1 in progress. It runs on the example app; there is no installer yet.

## Packages

| Package              | What it holds                                                     |
| -------------------- | ----------------------------------------------------------------- |
| `packages/core`      | Node model, edit ops, animation IR, protocol types, splice writer |
| `packages/studio-ui` | The editor: a React + Vite single-page app                        |

More packages (engine, CLI, Next.js adapter, Tailwind writer) land as their phases start.

## Try it

Requires Node 20.19+ and pnpm 10 (`corepack enable` picks up the pinned version).

```sh
pnpm install
pnpm dev
```

`pnpm dev` builds everything, starts the example app in `examples/fixture-next` and the
studio in front of it, and opens the studio in your browser. The link it prints carries a
session token; the studio only works when opened through that link.

Edits you make in the studio are written to the files in `examples/fixture-next`. Use
`git diff` to see them and `git checkout examples` to throw them away.

To run it on another Next.js App Router project, wire the loader the way
`examples/fixture-next/next.config.mjs` does, then:

```sh
node /path/to/openstudio/packages/cli/dist/index.js dev --root /path/to/your/app
```

## Develop

```sh
pnpm dev:ui        # studio UI alone on Vite, no engine: for styling work only
pnpm test          # unit tests
pnpm typecheck
pnpm test:engine   # end to end in a browser: op -> file -> hot reload -> page
pnpm test:studio   # drives the real studio UI in a browser
```
