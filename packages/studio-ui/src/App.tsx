import { Dashboard } from './dashboard/Dashboard.js';
import { Editor } from './editor/Editor.js';
import { useStudio } from './store.js';

export function App() {
  const route = useStudio((s) => s.route);
  return route === null ? <Dashboard /> : <Editor />;
}
