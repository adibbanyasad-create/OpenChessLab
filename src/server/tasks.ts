import { availableParallelism, arch, platform } from 'node:os';
import { performance } from 'node:perf_hooks';
import { meanScoreCp, scoreDisagreementCp } from '../shared/chess.js';
import { LIMITS } from '../shared/limits.js';
import { assembleReview, type PositionAnalysis } from '../shared/review.js';
import { identifySuite } from '../shared/suites.js';
import type { AnalysisRequest, BenchmarkRequest, ReviewRequest } from '../shared/schemas.js';
import type {
  BenchmarkComparison,
  BenchmarkResult,
  BenchmarkRow,
  GameData,
  JobProgress,
  ReviewResult,
} from '../shared/types.js';
import type { EngineConfig } from './config.js';
import { UciEngine } from './uci.js';
import { APP_VERSION } from './version.js';

type Progress = (progress: JobProgress) => void;

export async function analyzePosition(
  config: EngineConfig,
  request: AnalysisRequest,
  signal: AbortSignal,
  progress: Progress,
) {
  const engine = new UciEngine(config);
  try {
    await engine.start(request, signal);
    return await engine.analyze(request.fen, signal, (lines) => {
      progress({
        completed: 0,
        total: 1,
        message: lines[0]?.depth == null ? 'Searching...' : `Searching depth ${lines[0].depth}...`,
        lines,
      });
    });
  } finally {
    await engine.close();
  }
}

export async function reviewGame(
  config: EngineConfig,
  request: ReviewRequest,
  game: GameData,
  signal: AbortSignal,
  progress: Progress,
): Promise<ReviewResult> {
  const engine = new UciEngine(config);
  const started = performance.now();
  const { depth, threads, hash, multiPv } = request;
  const positions: PositionAnalysis[] = [];
  // Engine warnings (ignored options, unconfirmed depth, missing statistics) are
  // kept with the review so its provenance is as honest as a benchmark's.
  const warnings = new Set<string>();
  try {
    await engine.start(request, signal);
    for (const warning of engine.capabilities().warnings) warnings.add(warning);
    for (const [ply, fen] of game.positions.entries()) {
      signal.throwIfAborted();
      progress({
        completed: ply,
        total: game.positions.length,
        message: `Reviewing position ${ply + 1} of ${game.positions.length}`,
      });
      const analysis = await engine.analyze(fen, signal, undefined, 1_500);
      for (const warning of analysis.warnings) warnings.add(warning);
      positions.push({
        score: analysis.lines[0]!.score,
        depth: analysis.completedDepth,
        depthLimited: analysis.depthLimited,
        bestMove: analysis.bestMove,
        pv: analysis.lines[0]?.pv,
        san: analysis.lines[0]?.san,
      });
    }
    return {
      ...assembleReview(
        game,
        positions,
        config.id,
        { depth, threads, hash, multiPv },
        Math.round(performance.now() - started),
      ),
      warnings: [...warnings].slice(0, LIMITS.maxReportedWarnings),
    };
  } finally {
    await engine.close();
  }
}

export async function runBenchmark(
  configs: EngineConfig[],
  request: BenchmarkRequest,
  signal: AbortSignal,
  progress: Progress,
  id: string,
): Promise<BenchmarkResult> {
  const { depth, threads, hash, multiPv } = request;
  const suite = identifySuite(request.positions);
  const result: BenchmarkResult = {
    id,
    appVersion: APP_VERSION,
    createdAt: new Date().toISOString(),
    settings: { depth, threads, hash, multiPv },
    rows: [],
    ...(suite ? { suite: { id: suite.id, version: suite.version, sha256: suite.sha256 } } : {}),
    environment: {
      platform: platform(),
      arch: arch(),
      cpus: availableParallelism(),
      node: process.version,
    },
  };
  const total = configs.length * request.positions.length;
  // Sequential execution prevents the application from measuring its own CPU contention.
  for (const config of configs) {
    signal.throwIfAborted();
    const engine = new UciEngine(config);
    try {
      await engine.start(request, signal);
      for (const position of request.positions) {
        progress({
          completed: result.rows.length,
          total,
          message: `${config.name} / ${position.name}`,
        });
        const analysis = await engine.analyze(position.fen, signal, undefined, 10_000);
        const line = analysis.lines[0];
        if (!line) {
          throw new Error(`${config.name} returned no principal variation for ${position.name}.`);
        }
        result.rows.push({
          engineId: config.id,
          engineName: analysis.engineName,
          position: position.name,
          fen: analysis.fen,
          depth: analysis.completedDepth,
          requestedDepth: request.depth,
          depthLimited: analysis.depthLimited,
          nodes: line.nodes,
          nps: line.nps,
          engineTimeMs: line.timeMs,
          wallTimeMs: analysis.wallTimeMs,
          score: line.score,
          bestMove: analysis.bestMove,
          effectiveOptions: analysis.effectiveOptions,
          warnings: analysis.warnings,
        });
      }
    } finally {
      await engine.close();
    }
  }
  result.comparisons = benchmarkComparisons(result.rows);
  return result;
}

/** Per-position comparison of engine scores. A row without a finite score counts as missing. */
export function benchmarkComparisons(
  rows: readonly Pick<BenchmarkRow, 'fen' | 'score'>[],
): Record<string, BenchmarkComparison> {
  const byPosition = new Map<string, Pick<BenchmarkRow, 'fen' | 'score'>[]>();
  for (const row of rows) {
    const group = byPosition.get(row.fen) ?? [];
    group.push(row);
    byPosition.set(row.fen, group);
  }
  return Object.fromEntries(
    [...byPosition].map(([fen, group]) => {
      const scores = group.map((row) => row.score);
      const present = scores.filter((score) => Number.isFinite(score.value));
      return [
        fen,
        {
          meanCp: meanScoreCp(present),
          disagreementCp: scoreDisagreementCp(present),
          mateCount: present.filter((score) => score.type === 'mate').length,
          missingScoreCount: scores.length - present.length,
        },
      ];
    }),
  );
}
