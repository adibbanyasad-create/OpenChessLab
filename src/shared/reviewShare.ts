import type { ReviewResult } from './types.js';

const LABELS = [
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
] as const;

/**
 * Builds a plain-Markdown summary of a game review for pasting into a forum, chat,
 * or issue. It reports only measured values: missing accuracy or loss is written as
 * "unavailable", never as zero, and every label is a heuristic, which the text says.
 */
export function reviewShareText(review: ReviewResult, title = 'Game review'): string {
  const summary = review.summary;
  if (!summary) return `${title}: no review summary is available yet.`;

  const lines: string[] = [`**${title}** (OpenChessLab, ${review.engineId})`, ''];
  lines.push(
    summary.opening
      ? `Opening: ${summary.opening.eco ? `${summary.opening.eco} ` : ''}${summary.opening.name} (first ${summary.opening.plies} plies)`
      : 'Opening: not in the built-in name table',
  );
  lines.push('');

  for (const side of [summary.white, summary.black]) {
    const name = side.color === 'w' ? 'White' : 'Black';
    const accuracy = side.accuracy === null ? 'accuracy unavailable' : `${side.accuracy}% accuracy`;
    const loss =
      side.averageLossCp === null ? 'no measured loss' : `${side.averageLossCp} avg cp loss`;
    lines.push(
      `- ${name}: ${accuracy}, ${loss}, ${side.confidentMoves}/${side.moves} moves confident`,
    );
  }
  lines.push('');

  const counts = LABELS.map((kind) => {
    const count = review.annotations.filter(
      (annotation) => !annotation.uncertain && annotation.classification === kind,
    ).length;
    return count > 0 ? `${count} ${kind}` : null;
  }).filter((part): part is string => part !== null);
  lines.push(`Labels: ${counts.length ? counts.join(', ') : 'none'}`);

  const uncertain = review.annotations.filter((annotation) => annotation.uncertain).length;
  if (uncertain > 0) lines.push(`Uncertain estimates (not counted): ${uncertain}`);

  lines.push(
    '',
    'Labels are depth-dependent heuristics from one engine, not a rating or an accuracy claim.',
  );
  return lines.join('\n');
}
