import { useState } from 'react';
import { Swords } from 'lucide-react';
import type { EngineDescriptor, MatchResult } from '../../shared/types';
import { useRemoteJob } from '../useRemoteJob';
import { api } from '../api';

const sprtDecisionText: Record<string, string> = {
  'accept-h1': 'Accepted: the gain is at least the target size.',
  'accept-h0': 'Accepted: no gain at the target size.',
  continue: 'Not decided yet. Play more games.',
};

/** Head-to-head engine match with Elo estimate and optional SPRT stopping rule. */
export function Gauntlet({ engines }: { engines: EngineDescriptor[] }) {
  const [engineA, setEngineA] = useState(engines[0]?.id ?? 'stockfish-lite');
  const [engineB, setEngineB] = useState(engines[1]?.id ?? engines[0]?.id ?? 'stockfish-lite');
  const [games, setGames] = useState('10');
  const [moveTime, setMoveTime] = useState('100');
  const [maxPlies, setMaxPlies] = useState('300');
  const [openings, setOpenings] = useState('');
  const [useBook, setUseBook] = useState(false);
  const [useSprt, setUseSprt] = useState(false);
  const [elo0, setElo0] = useState('0');
  const [elo1, setElo1] = useState('10');
  const [formError, setFormError] = useState('');
  const job = useRemoteJob<MatchResult>();
  const result = job.job?.result;
  const progress = job.job?.progress;

  async function start() {
    setFormError('');
    const openingList = openings
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const payload = {
      engineA,
      engineB,
      games: Number(games),
      moveTimeMs: Number(moveTime),
      maxPlies: Number(maxPlies),
      openings: openingList,
      useBook,
      ...(useSprt ? { sprt: { elo0: Number(elo0), elo1: Number(elo1) } } : {}),
    };
    if (!Number.isInteger(payload.games) || payload.games < 1) {
      setFormError('Games must be a whole number of at least 1.');
      return;
    }
    if (useBook) {
      const book = await api<{ configured: boolean }>(
        `/book?fen=${encodeURIComponent('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')}`,
      ).catch(() => ({ configured: false }));
      if (!book.configured) {
        setFormError('No opening book is configured on the server. Turn off book openings.');
        return;
      }
    }
    await job.run('/matches', payload);
  }

  const score = result?.score;
  const elo = result?.elo;

  return (
    <div className="gauntlet-page">
      <section className="card">
        <div className="card-heading">
          <h3>
            <Swords size={18} /> Engine gauntlet
          </h3>
          <span className="subtle-tag">Alternating colours</span>
        </div>
        <div className="gauntlet-form">
          <label>
            <span>Engine A</span>
            <select value={engineA} onChange={(event) => setEngineA(event.target.value)}>
              {engines.map((engine) => (
                <option key={engine.id} value={engine.id}>
                  {engine.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Engine B</span>
            <select value={engineB} onChange={(event) => setEngineB(event.target.value)}>
              {engines.map((engine) => (
                <option key={engine.id} value={engine.id}>
                  {engine.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Games</span>
            <input
              value={games}
              onChange={(event) => setGames(event.target.value)}
              inputMode="numeric"
            />
          </label>
          <label>
            <span>Move time (ms)</span>
            <input
              value={moveTime}
              onChange={(event) => setMoveTime(event.target.value)}
              inputMode="numeric"
            />
          </label>
          <label>
            <span>Max plies per game</span>
            <input
              value={maxPlies}
              onChange={(event) => setMaxPlies(event.target.value)}
              inputMode="numeric"
            />
          </label>
          <label className="gauntlet-wide">
            <span>Opening FENs (one per line, optional)</span>
            <textarea
              rows={3}
              value={openings}
              onChange={(event) => setOpenings(event.target.value)}
            />
          </label>
          <label className="checkbox-line">
            <input
              type="checkbox"
              checked={useBook}
              onChange={(event) => setUseBook(event.target.checked)}
            />
            <span>Start games from the server&apos;s opening book</span>
          </label>
          <label className="checkbox-line">
            <input
              type="checkbox"
              checked={useSprt}
              onChange={(event) => setUseSprt(event.target.checked)}
            />
            <span>Stop with SPRT</span>
          </label>
          {useSprt && (
            <>
              <label>
                <span>H0 Elo gain</span>
                <input
                  value={elo0}
                  onChange={(event) => setElo0(event.target.value)}
                  inputMode="numeric"
                />
              </label>
              <label>
                <span>H1 Elo gain</span>
                <input
                  value={elo1}
                  onChange={(event) => setElo1(event.target.value)}
                  inputMode="numeric"
                />
              </label>
            </>
          )}
        </div>
        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}
        <div className="gauntlet-actions">
          <button
            className="button primary"
            onClick={start}
            disabled={job.busy || engineA === engineB}
          >
            Start match
          </button>
          {job.busy && (
            <button className="button secondary" onClick={() => void job.cancel()}>
              Stop
            </button>
          )}
          {engineA === engineB && <span className="subtle">Pick two different engines.</span>}
        </div>
        {progress && job.busy && (
          <p className="subtle" role="status">
            {progress.message} ({progress.completed}/{progress.total})
          </p>
        )}
        {job.error && (
          <p className="form-error" role="alert">
            {job.error}
          </p>
        )}
      </section>

      {result && score && (
        <section className="card">
          <div className="card-heading">
            <h3>Result</h3>
            <span className="subtle-tag">
              {score.wins}-{score.draws}-{score.losses} (A wins, draws, losses)
            </span>
          </div>
          <div className="gauntlet-summary">
            <p>
              <strong>Score for A:</strong>{' '}
              {(score.a + score.b > 0 ? (score.a / (score.a + score.b)) * 100 : 0).toFixed(1)}%
            </p>
            <p>
              <strong>Elo (A over B):</strong>{' '}
              {elo?.elo == null
                ? 'Not estimable at 0% or 100%'
                : `${elo.elo > 0 ? '+' : ''}${elo.elo.toFixed(1)}`}
              {elo?.low != null && elo.high != null && (
                <span className="subtle">
                  {' '}
                  (95% interval {elo.low.toFixed(1)} to {elo.high.toFixed(1)})
                </span>
              )}
            </p>
            {result.sprt && (
              <p>
                <strong>SPRT:</strong> {sprtDecisionText[result.sprt.decision]} LLR{' '}
                {result.sprt.llr.toFixed(2)} (bounds {result.sprt.lowerBound.toFixed(2)} to{' '}
                {result.sprt.upperBound.toFixed(2)})
              </p>
            )}
          </div>
          <table className="book-table">
            <thead>
              <tr>
                <th>#</th>
                <th>White</th>
                <th>Black</th>
                <th>Result for A</th>
                <th>Plies</th>
                <th>Book plies</th>
                <th>Ending</th>
              </tr>
            </thead>
            <tbody>
              {result.games.map((game) => (
                <tr key={game.index}>
                  <td>{game.index + 1}</td>
                  <td>{game.whiteEngineId}</td>
                  <td>{game.blackEngineId}</td>
                  <td>{game.outcome === 'a' ? 'Win' : game.outcome === 'b' ? 'Loss' : 'Draw'}</td>
                  <td>{game.plies}</td>
                  <td>{game.bookPlies}</td>
                  <td>{game.termination}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {job.stopped && !job.busy && (
        <p className="subtle" role="status">
          The match was stopped before it finished.
        </p>
      )}
    </div>
  );
}
