import { Chess, DEFAULT_POSITION } from 'chess.js';
import { LIMITS } from './limits.js';

// Branching PGN: a move tree with alternative lines, Numeric Annotation Glyphs
// ($n and the !, ?, !!, ??, !?, ?! suffixes), and brace or semicolon comments.
// Each node is one move; `children[0]` continues the line and later children
// are alternatives to it. The root is the start position.

export const MAX_NESTING = 64;
export const MAX_TREE_NODES = 4_000;
const NAG_SYMBOL_BY_VALUE: Record<number, string> = {
  1: '!',
  2: '?',
  3: '!!',
  4: '??',
  5: '!?',
  6: '?!',
};
const NAG_VALUE_BY_SYMBOL = Object.fromEntries(
  Object.entries(NAG_SYMBOL_BY_VALUE).map(([value, symbol]) => [symbol, Number(value)]),
) as Record<string, number>;

export interface TreeNode {
  san: string;
  uci: string;
  /** Position after this move. */
  fen: string;
  nags: number[];
  comment?: string;
  children: TreeNode[];
}

export interface VariationTree {
  headers: Record<string, string>;
  startFen: string;
  root: TreeNode;
  result: string;
}

export function nagSymbol(nag: number): string | undefined {
  return NAG_SYMBOL_BY_VALUE[nag];
}

export function nagFromSymbol(symbol: string): number | undefined {
  return NAG_VALUE_BY_SYMBOL[symbol];
}

/** Plays one SAN move; chess.js throws on illegal input, so this returns undefined instead. */
function playSan(chess: Chess, san: string): ReturnType<Chess['move']> | undefined {
  try {
    return chess.move(san, { strict: false });
  } catch {
    return undefined;
  }
}

function rootNode(fen: string): TreeNode {
  return { san: '', uci: '', fen, nags: [], children: [] };
}

// Sticky matching from an index avoids copying the remaining text for every header.
const HEADER = /\[(?<name>\w+)\s+"(?<value>(?:[^"\\]|\\.)*)"\]\s*/y;

function parseHeaders(pgn: string): { headers: Record<string, string>; body: string } {
  const text = pgn.replace(/^\uFEFF/, '');
  // Map plus Object.fromEntries keeps a header named __proto__ as ordinary data.
  const headers = new Map<string, string>();
  let position = text.length - text.trimStart().length;
  for (;;) {
    HEADER.lastIndex = position;
    const match = HEADER.exec(text);
    if (!match) break;
    const name = match.groups?.name ?? '';
    const value = (match.groups?.value ?? '').replace(/\\(["\\])/g, '$1');
    headers.set(name, value);
    position = HEADER.lastIndex;
  }
  return { headers: Object.fromEntries(headers), body: text.slice(position) };
}

const TOKEN =
  /\s+|(?<open>\()|(?<close>\))|\$(?<nag>\d{1,3})|(?<movenumber>\d{1,6})\.+|(?<termination>1-0|0-1|1\/2-1\/2|\*)|(?<san>[^\s{}()$;]+)/y;

export function parseVariations(pgn: string): VariationTree {
  if (new TextEncoder().encode(pgn).length > LIMITS.pgnBytes)
    throw new Error('PGN exceeds the 256 KB limit.');
  const { headers, body } = parseHeaders(pgn);
  const startFen = headers.FEN ?? DEFAULT_POSITION;
  try {
    new Chess(startFen);
  } catch {
    throw new Error('The FEN header is not a valid position.');
  }
  const root = rootNode(startFen);
  let result = '*';
  let nodes = 0;
  // `current` receives the next move. `lastMove` is the move just read (its
  // comments and NAGs attach to it), and `lastParent` is the node that move was
  // added to, so a following '(' starts an alternative to that move.
  let current: TreeNode = root;
  let lastMove: TreeNode | null = null;
  let lastParent: TreeNode = root;
  const stack: { current: TreeNode; lastMove: TreeNode | null; lastParent: TreeNode }[] = [];

  let position = 0;
  while (position < body.length) {
    // Brace and semicolon comments are read by index search, which is linear by construction.
    if (body[position] === '{' || body[position] === ';') {
      const isBrace = body[position] === '{';
      const end = isBrace ? body.indexOf('}', position + 1) : body.indexOf('\n', position + 1);
      if (isBrace && end < 0) throw new Error('Unable to read this PGN movetext.');
      const stop = end < 0 ? body.length : end;
      const text = body.slice(position + 1, stop).trim();
      position = isBrace ? stop + 1 : stop;
      const target = (lastMove ?? current) as TreeNode;
      if (text) target.comment = target.comment ? `${target.comment} ${text}` : text;
      continue;
    }
    TOKEN.lastIndex = position;
    const match = TOKEN.exec(body);
    if (!match) throw new Error('Unable to read this PGN movetext.');
    position = TOKEN.lastIndex;
    const groups = match.groups ?? {};
    const target = (lastMove ?? current) as TreeNode;
    if (groups.open !== undefined) {
      if (!lastMove) throw new Error('A variation must follow a move.');
      if (stack.length >= MAX_NESTING) throw new Error('Variations are nested too deeply.');
      stack.push({ current, lastMove, lastParent });
      current = lastParent;
      lastMove = null;
    } else if (groups.close !== undefined) {
      const frame = stack.pop();
      if (!frame) throw new Error('Unbalanced variation parentheses.');
      ({ current, lastMove, lastParent } = frame);
    } else if (groups.nag !== undefined) {
      const value = Number(groups.nag);
      if (value > 255) throw new Error('NAG values must be between 0 and 255.');
      target.nags.push(value);
    } else if (groups.termination !== undefined) {
      result = groups.termination;
    } else if (groups.san !== undefined) {
      const token = groups.san;
      // Strip annotation suffixes with a linear scan; a suffix regex can backtrack quadratically.
      let end = token.length;
      while (end > 0 && (token[end - 1] === '!' || token[end - 1] === '?')) end--;
      const cleanSan = token.slice(0, end);
      const suffix = token.slice(end);
      const line = new Chess(current.fen);
      const made = playSan(line, cleanSan);
      if (!made) throw new Error(`Move "${token}" is not legal in this position.`);
      nodes++;
      if (nodes > MAX_TREE_NODES) throw new Error('The game tree is too large.');
      const node: TreeNode = {
        san: made.san,
        uci: made.from + made.to + (made.promotion ?? ''),
        fen: line.fen(),
        nags: [],
        children: [],
      };
      for (const symbol of suffix.match(/!!|\?\?|!\?|\?!|!|\?/g) ?? []) {
        node.nags.push(nagFromSymbol(symbol)!);
      }
      lastParent = current;
      current.children.push(node);
      lastMove = node;
      current = node;
    }
    // Move numbers ("12...") carry no information beyond the position they follow.
  }
  if (stack.length) throw new Error('Unbalanced variation parentheses.');
  return {
    headers: { ...headers, Result: headers.Result ?? result },
    startFen,
    root,
    result,
  };
}

function emitMove(
  node: TreeNode,
  turn: 'w' | 'b',
  fullmove: number,
  forceNumber: boolean,
  out: string[],
): void {
  if (turn === 'w') out.push(`${fullmove}.`);
  else if (forceNumber) out.push(`${fullmove}...`);
  out.push(node.san);
  for (const nag of node.nags) out.push(`$${nag}`);
  if (node.comment) out.push(`{${node.comment.replace(/[{}]/g, '')}}`);
}

function emitSequence(
  node: TreeNode,
  turn: 'w' | 'b',
  fullmove: number,
  forceNumber: boolean,
  out: string[],
): void {
  const [main, ...alternatives] = node.children;
  if (!main) return;
  emitMove(main, turn, fullmove, forceNumber, out);
  const nextTurn = turn === 'w' ? 'b' : 'w';
  const nextFullmove = turn === 'b' ? fullmove + 1 : fullmove;
  for (const alternative of alternatives) {
    out.push('(');
    emitMove(alternative, turn, fullmove, true, out);
    emitSequence(alternative, nextTurn, nextFullmove, false, out);
    out.push(')');
  }
  emitSequence(main, nextTurn, nextFullmove, alternatives.length > 0 || Boolean(main.comment), out);
}

export function serializeVariations(tree: VariationTree): string {
  const fields = tree.startFen.split(' ');
  const turn = fields[1] === 'b' ? 'b' : 'w';
  const fullmove = Number(fields[5]) || 1;
  const headers = { ...tree.headers, Result: tree.result };
  const headerLines = Object.entries(headers).map(
    ([key, value]) => `[${key} "${value.replace(/["\\]/g, '\\$&')}"]`,
  );
  const tokens: string[] = [];
  if (tree.root.comment) tokens.push(`{${tree.root.comment.replace(/[{}]/g, '')}}`);
  // A game that starts with Black needs an explicit "N..." before the first move.
  emitSequence(tree.root, turn, fullmove, Boolean(tree.root.comment) || turn === 'b', tokens);
  tokens.push(tree.result);
  // Wrap movetext at 80 columns to match common PGN tooling. Parentheses hug the
  // move they enclose, as in standard PGN output.
  const lines: string[] = [];
  let line = '';
  let previous = '';
  for (const token of tokens) {
    const hug = token === ')' || previous === '(';
    if (!line) {
      line = token;
    } else if (!hug && line.length + token.length + 1 > 80) {
      lines.push(line);
      line = token;
    } else {
      line += hug ? token : ` ${token}`;
    }
    previous = token;
  }
  if (line) lines.push(line);
  return `${headerLines.join('\n')}\n\n${lines.join('\n')}\n`;
}

/** Follows first children from the root: the line shown by default. */
export function mainLine(tree: VariationTree): TreeNode[] {
  const line: TreeNode[] = [];
  let node = tree.root;
  while (node.children[0]) {
    node = node.children[0];
    line.push(node);
  }
  return line;
}

export function countNodes(node: TreeNode): number {
  let total = 0;
  const stack = [node];
  while (stack.length) {
    const next = stack.pop()!;
    total++;
    stack.push(...next.children);
  }
  return total - 1;
}

/** Resolves a path of child indices from the root to a node. */
export function nodeAt(tree: VariationTree, path: number[]): TreeNode | undefined {
  let node: TreeNode | undefined = tree.root;
  for (const index of path) {
    node = node?.children[index];
  }
  return node;
}

/**
 * Adds a legal move as a child of the node at `path`, returning the child index.
 * An existing identical child is reused, so repeated input never duplicates a line.
 */
export function addMove(
  tree: VariationTree,
  path: number[],
  san: string,
): { tree: VariationTree; path: number[] } {
  const parentNode = nodeAt(tree, path);
  if (!parentNode) throw new Error('The selected position is not in this tree.');
  const chess = new Chess(parentNode.fen);
  const made = playSan(chess, san);
  if (!made) throw new Error(`Move "${san}" is not legal in this position.`);
  const existing = parentNode.children.findIndex((child) => child.san === made.san);
  if (existing >= 0) return { tree, path: [...path, existing] };
  if (countNodes(tree.root) >= MAX_TREE_NODES) throw new Error('The game tree is too large.');
  parentNode.children.push({
    san: made.san,
    uci: made.from + made.to + (made.promotion ?? ''),
    fen: chess.fen(),
    nags: [],
    children: [],
  });
  return { tree, path: [...path, parentNode.children.length - 1] };
}
