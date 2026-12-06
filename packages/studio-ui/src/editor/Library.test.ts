import { LIBRARY } from '@openstudio/ui';
import { describe, expect, it } from 'vitest';
import { PREVIEWS } from './previews.js';

describe('Library thumbnails', () => {
  it('has a live preview for every library component, and none for anything else', () => {
    expect(Object.keys(PREVIEWS).sort()).toEqual(LIBRARY.map((e) => e.id).sort());
  });
});
