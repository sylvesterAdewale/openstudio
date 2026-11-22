import { useEffect, useState } from 'react';
import { useStudio } from '../store.js';
import { cx } from '../ui.js';

const CHANGE_MARK = {
  modified: 'M',
  added: 'A',
  deleted: 'D',
  renamed: 'R',
  untracked: 'U',
} as const;

/**
 * "Commit N changes" (decided 2026-11-21): lists the project's uncommitted files and commits
 * the ones left ticked, with the message written here, only when Commit is pressed. It never
 * pushes.
 */
export function CommitButton() {
  const git = useStudio((s) => s.git);
  const [open, setOpen] = useState(false);
  if (!git?.repo) return null;
  const count = git.files.length;

  return (
    <div className="relative">
      <button
        type="button"
        disabled={count === 0}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cx(
          'h-7 rounded-control px-2.5 font-medium',
          count > 0 ? 'bg-accent text-on-accent hover:brightness-105' : 'bg-control text-fg-3',
        )}
      >
        {count === 0 ? 'No changes' : `Commit ${count} change${count === 1 ? '' : 's'}`}
      </button>
      {open && count > 0 && <CommitPanel onClose={() => setOpen(false)} />}
    </div>
  );
}

function CommitPanel({ onClose }: { onClose(): void }) {
  const git = useStudio((s) => s.git);
  const commit = useStudio((s) => s.commit);
  const files = git?.repo ? git.files : [];
  const [chosen, setChosen] = useState(() => new Set(files.map((f) => f.path)));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  // Files that stopped being changed drop out of the choice.
  useEffect(() => {
    setChosen((now) => new Set([...now].filter((p) => files.some((f) => f.path === p))));
  }, [files]);

  const submit = async () => {
    setBusy(true);
    const done = await commit(message, [...chosen]);
    setBusy(false);
    if (done) onClose();
  };

  return (
    <div
      role="dialog"
      aria-label="Commit changes"
      className="absolute right-0 top-9 z-20 flex w-96 flex-col gap-3 rounded-card border border-line bg-panel p-3 shadow-2xl shadow-black/60"
    >
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] tracking-[0.08em] text-fg-2 uppercase">Commit</span>
        {git?.repo && git.branch && <span className="text-fg-3">to {git.branch}</span>}
      </div>
      <ul className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
        {files.map((f) => (
          <li key={f.path}>
            <label className="flex h-7 items-center gap-2 rounded-control px-1.5 hover:bg-control">
              <input
                type="checkbox"
                checked={chosen.has(f.path)}
                onChange={(e) => {
                  const next = new Set(chosen);
                  if (e.target.checked) next.add(f.path);
                  else next.delete(f.path);
                  setChosen(next);
                }}
                className="accent-[var(--color-accent)]"
              />
              <span className="w-3 text-fg-3" title={f.change}>
                {CHANGE_MARK[f.change]}
              </span>
              <span className="min-w-0 flex-1 truncate text-fg" title={f.path}>
                {f.path}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <textarea
        aria-label="Commit message"
        placeholder="Commit message"
        value={message}
        rows={3}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit();
        }}
        className="resize-none rounded-control bg-control p-2 text-fg outline-none select-text placeholder:text-fg-3 focus:outline focus:outline-accent"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-fg-3">Nothing is pushed.</span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onClose}
            className="h-7 rounded-control px-2.5 text-fg-2 hover:bg-control hover:text-fg"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !message.trim() || chosen.size === 0}
            onClick={() => void submit()}
            className="h-7 rounded-control bg-accent px-2.5 font-medium whitespace-nowrap text-on-accent disabled:opacity-40"
          >
            Commit {chosen.size}
          </button>
        </div>
      </div>
    </div>
  );
}
