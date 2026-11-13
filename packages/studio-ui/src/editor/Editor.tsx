import { Canvas } from './Canvas.js';
import { Inspector } from './Inspector.js';
import { LeftPanel } from './LeftPanel.js';
import { TopBar } from './TopBar.js';

/** Toolbar on top; pages and layers on the left; canvas in the middle; properties on the right. */
export function Editor() {
  return (
    <div className="grid h-full grid-rows-[44px_1fr] bg-panel">
      <TopBar />
      <div className="grid min-h-0 grid-cols-[248px_1fr_264px]">
        <LeftPanel />
        <Canvas />
        <Inspector />
      </div>
    </div>
  );
}
