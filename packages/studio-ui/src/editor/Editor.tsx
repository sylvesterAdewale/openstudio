import { Canvas } from './Canvas.js';
import { Inspector } from './Inspector.js';
import { LeftPanel } from './LeftPanel.js';
import { Timeline } from './Timeline.js';
import { TopBar } from './TopBar.js';

/**
 * The editor, as the design mockup lays it out (decided 2026-11-21): a top bar, then three
 * floating panels (Layers and Pages, the canvas, the inspector) and the Timeline below.
 */
export function Editor() {
  return (
    <div className="grid h-full grid-rows-[60px_minmax(0,1fr)_auto] bg-app">
      <TopBar />
      <div className="grid min-h-0 grid-cols-[236px_minmax(0,1fr)_284px] gap-2.5 px-3 pt-1.5">
        <LeftPanel />
        <Canvas />
        <Inspector />
      </div>
      <Timeline />
    </div>
  );
}
