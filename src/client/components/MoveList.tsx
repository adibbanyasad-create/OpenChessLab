import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Download,
  Eye,
  FileDown,
  GraduationCap,
  List,
  Sparkles,
  Square,
  Target,
} from 'lucide-react';
import type { GameData, GameMove, ReviewResult } from '../../shared/types';
import { reviewShareText } from '../../shared/reviewShare';
import { LabelGlyph } from './LabelGlyph';

export function MoveList({
  game,
  ply,
  setPly,
  review,
  busy,
  progress,
  onReview,
  onExport,
  onExportReview,
  onExportBlunderPgn,
  onExportAnki,
  onStartTraining,
  showRefutation,
  onToggleRefutation,
}: {
  game: GameData;
  ply: number;
  setPly: (ply: number) => void;
  review?: ReviewResult;
  busy: boolean;
  progress?: string;
  onReview: () => void;
  onExport: () => void;
  onExportReview?: () => void;
  onExportBlunderPgn?: () => void;
  onExportAnki?: () => void;
  onStartTraining?: () => void;
  showRefutation?: boolean;
  onToggleRefutation?: () => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const grouped = new Map<number, { w?: GameMove; b?: GameMove }>();
  for (const move of game.moves) {
    const number = Number(move.before.split(' ')[5]);
    const group = grouped.get(number) ?? {};
    group[move.color] = move;
    grouped.set(number, group);
  }

  // One lookup table per review instead of a linear scan per move per render.
  const annotationByPly = useMemo(
    () => new Map((review?.annotations ?? []).map((annotation) => [annotation.ply, annotation])),
    [review],
  );
  const activeAnnotation = annotationByPly.get(ply);
  const blunderCount = useMemo(
    () =>
      (review?.annotations ?? []).filter(
        (a) =>
          !a.uncertain && ['blunder', 'mistake', 'miss'].includes(a.classification) && a.bestMove,
      ).length,
    [review],
  );
  useEffect(() => {
    // Layout reads are deferred to the next frame so they do not force a
    // synchronous reflow in the middle of the board update.
    const frame = requestAnimationFrame(() => {
      const parent = scroll.current;
      const active = parent?.querySelector<HTMLElement>('[aria-current="step"]');
      if (parent && active) {
        const top = active.offsetTop;
        if (
          top < parent.scrollTop ||
          top + active.offsetHeight > parent.scrollTop + parent.clientHeight
        )
          parent.scrollTop = Math.max(0, top - parent.clientHeight / 2);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [ply]);
  return (
    <section className="card notation-card">
      <div className="card-heading">
        <h3>
          <List size={16} />
          Game notation
        </h3>
        <div className="notation-actions">
          {review && onExportBlunderPgn && (
            <button
              className="icon-button small"
              onClick={onExportBlunderPgn}
              aria-label="Export blunder study PGN"
              title="Export blunder study PGN"
            >
              <BookOpen size={15} />
            </button>
          )}
          {review && onExportAnki && (
            <button
              className="icon-button small"
              onClick={onExportAnki}
              aria-label="Export Anki flashcards CSV"
              title="Export Anki flashcards CSV"
            >
              <GraduationCap size={15} />
            </button>
          )}
          {review && onExportReview && (
            <button
              className="icon-button small"
              onClick={onExportReview}
              aria-label="Export review CSV"
              title="Export review CSV"
            >
              <FileDown size={15} />
            </button>
          )}
          <button
            className="icon-button small"
            onClick={onExport}
            aria-label="Export PGN"
            title="Export PGN"
          >
            <Download size={15} />
          </button>
        </div>
      </div>
      <div className="notation-scroll" ref={scroll}>
        {game.moves.length ? (
          [...grouped].map(([number, moves]) => (
            <div className="move-row" key={number}>
              <span className="move-number">{number}.</span>
              {(['w', 'b'] as const).map((color) => {
                const move = moves[color];
                const annotation = move ? annotationByPly.get(move.ply) : undefined;
                return move ? (
                  <button
                    className={`notation-move ${move.ply === ply ? 'current' : ''} ${annotation?.classification ?? ''}`}
                    aria-current={move.ply === ply ? 'step' : undefined}
                    aria-label={`Go to move ${number}${color === 'w' ? '.' : '...'} ${move.san}`}
                    key={color}
                    onClick={() => setPly(move.ply)}
                    title={
                      annotation
                        ? annotation.uncertain
                          ? 'Uncertain estimate: an adjacent evaluation did not confirm its requested depth'
                          : `${annotation.classification}: ${annotation.lossCp} cp estimated loss`
                        : move.san
                    }
                  >
                    <span>{move.san}</span>
                    {annotation && annotation.classification !== 'good' && (
                      <LabelGlyph
                        classification={annotation.classification}
                        uncertain={annotation.uncertain}
                      />
                    )}
                  </button>
                ) : (
                  <span key={color} />
                );
              })}
            </div>
          ))
        ) : (
          <div className="notation-empty">
            An open board. A fresh perspective.
            <br />
            <span>Play a move or import a game to begin.</span>
          </div>
        )}
      </div>
      {activeAnnotation?.refutation && (
        <div className="refutation-banner" role="region" aria-label="Punishment sequence">
          <div className="refutation-header">
            <span className="refutation-badge">
              <AlertTriangle size={13} />
              Why this was a {activeAnnotation.classification}
            </span>
            {onToggleRefutation && (
              <button
                type="button"
                className={`refutation-toggle-btn ${showRefutation ? 'active' : ''}`}
                onClick={onToggleRefutation}
                title="Toggle punishment arrow on board"
              >
                <Eye size={13} />
                {showRefutation ? 'Hide punishment' : 'Show on board'}
              </button>
            )}
          </div>
          <p className="refutation-line">
            Punishment: <strong>{activeAnnotation.refutation.lineSan.join(' ')}</strong>
          </p>
        </div>
      )}
      <div className="review-footer">
        {review?.summary && (
          <div className="review-report">
            <ShareReviewButton review={review} />
            {review.summary.opening ? (
              <p className="review-opening">
                {review.summary.opening.eco ? `${review.summary.opening.eco} ` : ''}
                {review.summary.opening.name}
                <span> · first {review.summary.opening.plies} plies</span>
              </p>
            ) : (
              <p className="review-opening unknown">Opening not in the built-in name table.</p>
            )}
            {(['white', 'black'] as const).map((side) => (
              <div className="review-player" key={side}>
                <strong>
                  {side === 'white' ? 'White' : 'Black'} ·{' '}
                  {review.summary?.[side].accuracy === null
                    ? 'accuracy unavailable'
                    : `${review.summary?.[side].accuracy}% accuracy`}
                </strong>
                <span>
                  {review.summary?.[side].confidentMoves}/{review.summary?.[side].moves} confident ·{' '}
                  {review.summary?.[side].averageLossCp === null
                    ? 'no measured loss'
                    : `${review.summary?.[side].averageLossCp} avg cp loss`}
                </span>
              </div>
            ))}
          </div>
        )}
        {review && (
          <div className="review-summary">
            {(
              [
                'brilliant',
                'great',
                'best',
                'excellent',
                'good',
                'book',
                'inaccuracy',
                'mistake',
                'miss',
                'blunder',
              ] as const
            ).map((kind) => (
              <span className={kind} key={kind}>
                <LabelGlyph classification={kind} size={14} />
                {
                  review.annotations.filter(
                    (annotation) => !annotation.uncertain && annotation.classification === kind,
                  ).length
                }{' '}
                {kind === 'inaccuracy' ? 'inaccuracies' : kind === 'good' ? 'good' : `${kind}s`}
              </span>
            ))}
            {review.annotations.some((annotation) => annotation.uncertain) && (
              <span
                className="uncertain"
                title="Moves whose adjacent evaluations did not confirm the requested depth"
              >
                <LabelGlyph classification="good" uncertain size={14} />~ uncertain estimates
              </span>
            )}
          </div>
        )}
        {busy && (
          <p className="tiny muted review-progress" role="status">
            {progress}
          </p>
        )}
        {blunderCount > 0 && onStartTraining && (
          <button
            type="button"
            className="button secondary training-start-btn"
            onClick={onStartTraining}
            title="Practice finding the best move for each blunder, mistake, or miss in this game"
          >
            <Target size={15} />
            Practice {blunderCount} {blunderCount === 1 ? 'error' : 'errors'}
          </button>
        )}
        <button className="button review-button" disabled={!game.moves.length} onClick={onReview}>
          {busy ? <Square size={13} /> : <Sparkles size={15} />}
          {busy ? 'Stop game review' : review ? 'Review again' : 'Review this game'}
          {!busy && <span>Spot the turning points</span>}
        </button>
      </div>
    </section>
  );
}

function ShareReviewButton({ review }: { review: ReviewResult }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <div className="review-share">
      <button
        type="button"
        className="button secondary small"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(reviewShareText(review));
            setState('copied');
          } catch {
            setState('failed');
          }
        }}
      >
        Copy review summary
      </button>
      <span className="tiny muted" role="status">
        {state === 'copied'
          ? 'Copied as Markdown.'
          : state === 'failed'
            ? 'Clipboard unavailable. Export CSV or JSON instead.'
            : ''}
      </span>
    </div>
  );
}
