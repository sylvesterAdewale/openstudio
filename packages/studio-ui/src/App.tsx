import { useEffect } from 'react';
import { Dashboard } from './dashboard/Dashboard.js';
import { Editor } from './editor/Editor.js';
import { useStudio } from './store.js';

export function App() {
  const route = useStudio((s) => s.route);

  useEffect(() => {
    useStudio.getState().init();
    const onKey = (event: KeyboardEvent) => {
      const state = useStudio.getState();
      if (state.route === null) return;
      const typing =
        event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if (typing) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        void (event.shiftKey ? state.redo() : state.undo());
      } else if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        void state.redo();
      } else if (mod && event.key.toLowerCase() === 'd' && state.selection) {
        event.preventDefault();
        void state.run({ kind: 'duplicate' });
      } else if (event.key === 'Escape') {
        void state.select(null);
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && state.selection) {
        event.preventDefault();
        void state.run({ kind: 'remove' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return route === null ? <Dashboard /> : <Editor />;
}
