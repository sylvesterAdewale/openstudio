import { describe, expect, it } from 'vitest';
import { allNodes, describeProps, parseSource, requiredProps, textPropOf } from '../src/index.js';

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

describe('textPropOf: the prop an element takes its whole text from', () => {
  const props = (code: string) => {
    const tree = parseSource('components/X.tsx', code);
    return [...allNodes(tree)].map((n) => [n.name, textPropOf(tree, n)]);
  };

  it('finds the prop, with or without a default, also inside a condition or renamed', () => {
    expect(
      props(`export function X({ title, note = 'Hi', body: text }: P) {
  return <section><h1>{title}</h1>{note && <p>
    {note}
  </p>}<b>{text}</b></section>;
}`),
    ).toEqual([
      ['section', undefined],
      ['h1', 'title'],
      ['p', 'note'],
      ['b', 'body'],
    ]);
  });

  it('leaves out mixed text, code, names that are not props, and names declared again', () => {
    expect(
      props(`const brand = 'Acme';
export function X({ title, label, items }: P) {
  return <ul><li>{title}!</li><li>{title.trim()}</li><li>{brand}</li>
    {items.map((label) => <i>{label}</i>)}</ul>;
}`).map(([, prop]) => prop),
    ).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

describe('requiredProps: what an insert must pass (C.4)', () => {
  it('gives each required prop a placeholder, and leaves optional and defaulted ones out', () => {
    const code = `type Props = { title: string; count: number; open: boolean; tone: 'a' | 'b'; note?: string; size?: number };
export function Card({ title, count, open, tone, size = 2 }: Props) { return <div />; }`;
    expect(requiredProps(code, 'Card')).toEqual([
      { name: 'title', value: 'title' },
      { name: 'count', value: 0 },
      { name: 'open', value: false },
      { name: 'tone', value: 'a' },
    ]);
  });

  it('is blocked by a required prop no literal can stand in for', () => {
    const code = `import type { ReactNode } from 'react';
export function Shell({ children }: { children: ReactNode }) { return <div>{children}</div>; }
export function Button({ onClick }: { onClick: () => void }) { return <button onClick={onClick} />; }`;
    expect(requiredProps(code, 'Shell')).toEqual({ blocked: 'children' });
    expect(requiredProps(code, 'Button')).toEqual({ blocked: 'onClick' });
  });

  it('is empty for a component that takes nothing, or whose props are all optional', () => {
    expect(requiredProps('export function A() { return null; }', 'A')).toEqual([]);
    expect(requiredProps('export const B = (props: { x?: number }) => null;', 'B')).toEqual([]);
  });
});
