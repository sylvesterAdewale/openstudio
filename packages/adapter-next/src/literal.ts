import type { AnyNode } from './ast.js';

export class NotLiteral extends Error {}

/**
 * A component's own prop used where a literal would be (`transition={{ delay }}`), with the
 * literal default from the component's signature as its value. The value is "set per use":
 * each instance may pass its own (Phase 2.5, task L.3).
 */
export class PropRef {
  constructor(
    readonly name: string,
    readonly value: unknown,
    /** `-lift`: the prop's value with its sign turned, for a value that goes the other way. */
    readonly negated = false,
  ) {}

  /** How the code writes it: `lift` or `-lift`. */
  get code(): string {
    return this.negated ? `-${this.name}` : this.name;
  }
}

export type LiteralOptions = {
  /** Interprets a call; without it any call is not a literal. */
  call?: (node: AnyNode) => unknown;
  /** The component's props with literal defaults; an identifier naming one is a `PropRef`. */
  props?: ReadonlyMap<string, unknown>;
};

/**
 * Evaluates an expression made only of literals. Anything else is not ours to interpret.
 * Nothing is ever executed: an identifier, call or spread throws `NotLiteral`.
 */
export function literal(node: AnyNode, options: LiteralOptions = {}): unknown {
  const literal_ = (n: AnyNode): unknown => literal(n, options);
  switch (node.type) {
    case 'CallExpression':
      if (options.call) return options.call(node);
      throw new NotLiteral();
    case 'NumericLiteral':
    case 'StringLiteral':
    case 'BooleanLiteral':
      return node.value;
    case 'NullLiteral':
      return null;
    case 'Identifier':
      if (node.name === 'Infinity') return Infinity;
      if (options.props?.has(node.name)) {
        return new PropRef(node.name, options.props.get(node.name));
      }
      throw new NotLiteral();
    case 'UnaryExpression': {
      // `-lift`: a number prop with its sign turned.
      const arg = node.argument;
      if (node.operator === '-' && arg.type === 'Identifier' && options.props?.has(arg.name)) {
        const value = options.props.get(arg.name);
        if (typeof value !== 'number') throw new NotLiteral();
        return new PropRef(arg.name, -value, true);
      }
      const value = literal(node.argument);
      if (node.operator === '-' && typeof value === 'number') return -value;
      throw new NotLiteral();
    }
    case 'TemplateLiteral':
      if (node.expressions.length === 0) return node.quasis[0]!.value.cooked;
      throw new NotLiteral();
    case 'ArrayExpression':
      return node.elements.map((el) => {
        if (!el || el.type === 'SpreadElement') throw new NotLiteral();
        return literal_(el);
      });
    case 'ObjectExpression': {
      const out: Record<string, unknown> = {};
      for (const prop of node.properties) {
        if (prop.type !== 'ObjectProperty' || prop.computed) throw new NotLiteral();
        const key =
          prop.key.type === 'Identifier'
            ? prop.key.name
            : prop.key.type === 'StringLiteral'
              ? prop.key.value
              : undefined;
        if (key === undefined) throw new NotLiteral();
        // `{ delay }` is `{ delay: delay }`.
        out[key] = literal_(prop.value);
      }
      return out;
    }
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'ParenthesizedExpression':
      return literal_(node.expression);
    default:
      throw new NotLiteral();
  }
}
