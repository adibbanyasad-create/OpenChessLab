import { useEffect, useState, type FormEvent } from 'react';
import { Download, GitBranch, Plus, Upload } from 'lucide-react';
import { addMove, mainLine, nagSymbol, nodeAt, serializeVariations } from '../../shared/variations';
import type { TreeNode, VariationTree } from '../../shared/variations';
import { api, downloadFile } from '../api';
import { ChessBoard } from '../components/ChessBoard';

interface BookMove {
  uci: string;
  san: string;
  weight: number;
  share: number;
}

const SAMPLE = '1. e4 e5 (1... c5 2. Nf3 d6 3. d4 cxd4) 2. Nf3 Nc6 $1 {Classical development.} *';

/** Variation study: paste PGN with branches, navigate the tree, add moves, and check the book. */
export function Study() {
  const [pgn, setPgn] = useState(SAMPLE);
  const [tree, setTree] = useState<VariationTree>();
  const [path, setPath] = useState<number[]>([]);
  const [san, setSan] = useState('');
  const [book, setBook] = useState<{ configured: boolean; moves: BookMove[] }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const node: TreeNode | undefined = tree ? nodeAt(tree, path) : undefined;

  useEffect(() => {
    if (!node) return;
    let stale = false;
    api<{ configured: boolean; moves: BookMove[] }>(`/book?fen=${encodeURIComponent(node.fen)}`)
      .then((response) => {
        if (!stale) setBook(response);
      })
      .catch(() => {
        if (!stale) setBook(undefined);
      });
    return () => {
      stale = true;
    };
  }, [node]);

  async function parse(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const parsed = await api<VariationTree>('/variations/parse', {
        method: 'POST',
        body: JSON.stringify({ pgn }),
      });
      setTree(parsed);
      setPath([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not read this PGN.');
    } finally {
      setBusy(false);
    }
  }

  function addSan(event: FormEvent) {
    event.preventDefault();
    if (!tree || !san.trim()) return;
    try {
      const next = addMove(tree, path, san.trim());
      setTree(next.tree);
      setPath(next.path);
      setSan('');
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That move is not legal here.');
    }
  }

  function renderBranch(parent: TreeNode, parentPath: number[], depth: number): React.ReactNode {
    return parent.children.map((child, index) => {
      const childPath = [...parentPath, index];
      const selected = childPath.join('.') === path.join('.');
      const symbols = child.nags.map(nagSymbol).filter(Boolean).join('');
      return (
        <div
          key={childPath.join('.')}
          className="study-branch"
          style={{ marginLeft: depth ? 16 : 0 }}
        >
          <button
            type="button"
            className={`study-move ${selected ? 'active' : ''}`}
            aria-current={selected ? 'step' : undefined}
            onClick={() => setPath(childPath)}
          >
            {child.san}
            {symbols}
          </button>
          {child.comment && <span className="study-comment">{child.comment}</span>}
          {child.children.length > 0 && renderBranch(child, childPath, depth + 1)}
        </div>
      );
    });
  }

  return (
    <div className="study-page">
      <section className="card">
        <div className="card-heading">
          <h3>
            <GitBranch size={18} /> Variation study
          </h3>
          <span className="subtle-tag">Branches, NAGs, and comments</span>
        </div>
        <form onSubmit={parse} className="study-input">
          <label>
            <span>PGN with variations</span>
            <textarea
              rows={6}
              value={pgn}
              onChange={(event) => setPgn(event.target.value)}
              spellCheck={false}
            />
          </label>
          <button className="button primary" type="submit" disabled={busy}>
            <Upload size={16} /> Read PGN
          </button>
        </form>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </section>

      {tree && node && (
        <div className="study-grid">
          <section className="card study-board">
            <ChessBoard
              key={node.fen}
              fen={node.fen}
              flipped={false}
              onMove={() => undefined}
              lastMove={
                node.uci ? { from: node.uci.slice(0, 2), to: node.uci.slice(2, 4) } : undefined
              }
              showArrow={false}
            />
          </section>
          <section className="card">
            <div className="card-heading">
              <h3>Main line</h3>
              <button
                className="button secondary"
                type="button"
                onClick={() =>
                  downloadFile('study.pgn', serializeVariations(tree), 'application/x-chess-pgn')
                }
              >
                <Download size={16} /> Export PGN
              </button>
            </div>
            <p className="study-mainline">
              {mainLine(tree)
                .map((move) => move.san)
                .join(' ') || 'No moves yet.'}
            </p>
            <div className="study-tree" role="tree" aria-label="Variation tree">
              <button
                type="button"
                className={`study-move ${path.length === 0 ? 'active' : ''}`}
                onClick={() => setPath([])}
              >
                Start
              </button>
              {renderBranch(tree.root, [], 0)}
            </div>
            <form onSubmit={addSan} className="study-add">
              <label>
                <span>Add a move from this position</span>
                <input
                  value={san}
                  onChange={(event) => setSan(event.target.value)}
                  placeholder="e.g. Nf3"
                  spellCheck={false}
                />
              </label>
              <button className="button secondary" type="submit">
                <Plus size={16} /> Add
              </button>
            </form>
          </section>
          <section className="card">
            <div className="card-heading">
              <h3>Opening book</h3>
              <span className="subtle-tag">Polyglot</span>
            </div>
            {!book?.configured ? (
              <p className="subtle">
                No opening book is configured. Set POLYGLOT_BOOK on the server to see book moves.
              </p>
            ) : book.moves.length === 0 ? (
              <p className="subtle">This position is not in the book.</p>
            ) : (
              <table className="book-table">
                <thead>
                  <tr>
                    <th>Move</th>
                    <th>Weight</th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {book.moves.map((move) => (
                    <tr key={move.uci}>
                      <td>{move.san}</td>
                      <td>{move.weight}</td>
                      <td>{Math.round(move.share * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
