import { useMemo, useState } from 'react';
import { GitCompareArrows } from 'lucide-react';
import { analyzeDisagreement, type PositionDisagreement } from '../../shared/disagreement';
import { formatScore } from '../../shared/chess';
import type { BenchmarkRow } from '../../shared/types';
import { ChessBoard } from './ChessBoard';

// Board arrows available for overlay: one per engine, in order of engine appearance.
const ARROW_CHANNELS = ['bestMove', 'threatMove', 'refutationMove'] as const;

/**
 * Lists positions where engines chose different moves or scores, and draws up to three engines'
 * choices on the board. Arrows mark the chosen moves; they never imply which engine is correct.
 */
export function DivergencePanel({
  rows,
  thresholdCp = 50,
}: {
  rows: BenchmarkRow[];
  thresholdCp?: number;
}) {
  const positions = useMemo(() => analyzeDisagreement(rows, thresholdCp), [rows, thresholdCp]);
  const [selected, setSelected] = useState<string>();
  const current: PositionDisagreement | undefined =
    positions.find((position) => position.fen === selected) ?? positions[0];
  const divergent = positions.filter((position) => position.divergent);

  if (!positions.length) {
    return <p className="subtle">Run a benchmark with at least two engines to compare choices.</p>;
  }

  const overlay = current?.engines.slice(0, ARROW_CHANNELS.length) ?? [];
  const arrows: Partial<Record<(typeof ARROW_CHANNELS)[number], string | null>> = {};
  overlay.forEach((engine, index) => {
    const channel = ARROW_CHANNELS[index];
    if (channel) arrows[channel] = engine.bestMove;
  });

  return (
    <div className="divergence-panel">
      <p className="subtle">
        {divergent.length} of {positions.length} positions show divergence (move choice or score
        spread at least {thresholdCp} cp, or a mate disagreement).
      </p>
      {current && (
        <div className="divergence-grid">
          <div className="divergence-board">
            <ChessBoard
              key={current.fen}
              fen={current.fen}
              flipped={false}
              onMove={() => undefined}
              showArrow={Boolean(arrows.bestMove)}
              bestMove={arrows.bestMove}
              threatMove={arrows.threatMove}
              showThreat={Boolean(arrows.threatMove)}
              refutationMove={arrows.refutationMove}
              showRefutation={Boolean(arrows.refutationMove)}
            />
            <ul className="divergence-legend" aria-label="Arrow legend">
              {overlay.map((engine, index) => (
                <li key={engine.engineId}>
                  <span className={`legend-dot channel-${index}`} aria-hidden="true" />
                  {engine.engineName}: {engine.bestMove ?? 'no move'} ({formatScore(engine.score)})
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4>
              <GitCompareArrows size={16} /> {current.position}
            </h4>
            <ul className="divergence-candidates">
              {current.candidates.map((candidate) => (
                <li key={candidate.move}>
                  <strong>{candidate.move}</strong> chosen by {candidate.engineIds.join(', ')}
                </li>
              ))}
            </ul>
            <p className="subtle">
              {current.mateConflict
                ? 'Engines disagree about a forced mate.'
                : current.spreadCp === null
                  ? 'No centipawn spread to compare.'
                  : `Centipawn spread: ${current.spreadCp} cp.`}
            </p>
          </div>
        </div>
      )}
      {positions.length > 1 && (
        <label className="divergence-select">
          <span>Position</span>
          <select value={current?.fen} onChange={(event) => setSelected(event.target.value)}>
            {positions.map((position) => (
              <option key={position.fen} value={position.fen}>
                {position.position}
                {position.divergent ? ' (divergent)' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
