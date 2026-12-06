import { describe, expect, it } from 'vitest';
import { describeProps } from '../src/index.js';

describe("describeProps: a component's editable props, from its signature", () => {
  it('reads kinds, defaults, doc text and tags from an inline type', () => {
    const code = `export function Badge({ label = 'New', size = 2, glow = true, tone = 'lime' }: {
  /** What the badge says. */
  label?: string;
  /**
   * How big it is.
   * @min 1 @max 4 @step 0.5
   */
  size?: number;
  glow?: boolean;
  /** @label Colour scheme */
  tone?: 'lime' | 'zinc' | undefined;
}) { return <span />; }`;
    expect(describeProps(code, 'Badge')).toEqual([
      {
        kind: 'text',
        name: 'label',
        label: 'Label',
        hint: 'What the badge says.',
        format: 'short',
        default: 'New',
      },
      {
        kind: 'number',
        name: 'size',
        label: 'Size',
        hint: 'How big it is.',
        min: 1,
        max: 4,
        step: 0.5,
        default: 2,
      },
      { kind: 'boolean', name: 'glow', label: 'Glow', default: true },
      {
        kind: 'choice',
        name: 'tone',
        label: 'Colour scheme',
        options: ['lime', 'zinc'],
        default: 'lime',
      },
    ]);
  });

  it('follows a type alias or an interface in the same file, and an arrow component', () => {
    const alias = `type Props = { /** @kind image */ src?: string };
export const Photo = ({ src = '/a.png' }: Props) => <img src={src} />;`;
    expect(describeProps(alias, 'Photo')).toEqual([
      { kind: 'text', name: 'src', label: 'Src', format: 'image', default: '/a.png' },
    ]);
    const iface = `interface Props { fillColour?: string }
export default function Card({ fillColour }: Props) { return <div />; }`;
    expect(describeProps(iface, 'default')).toEqual([
      { kind: 'text', name: 'fillColour', label: 'Fill colour', format: 'short' },
    ]);
  });

  it('leaves out what the panel cannot edit, and computed defaults', () => {
    const code = `import type { ReactNode } from 'react';
export function Box({ children, className, onOpen, at = Date.now() }: {
  children?: ReactNode;
  className?: string;
  onOpen?: () => void;
  at?: number;
}) { return <div />; }`;
    expect(describeProps(code, 'Box')).toEqual([{ kind: 'number', name: 'at', label: 'At' }]);
  });

  it('is empty for a component without destructured props, or a missing export', () => {
    expect(describeProps('export function A(props: { x: number }) { return null; }', 'A')).toEqual(
      [],
    );
    expect(describeProps('export function A() { return null; }', 'B')).toEqual([]);
  });
});
