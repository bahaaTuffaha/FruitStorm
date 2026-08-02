import type { Board } from '../../types';
import { estimateTokenCount } from 'tokenx';

export function estimateContextTokens(board: Board): number {
  // Build a representative context string (close to what we actually send)
  const parts: string[] = [];

  if (board.objective) {
    parts.push(`OVERALL OBJECTIVE: ${board.objective}`);
  }

  if (board.focuses && board.focuses.length > 0) {
    parts.push(`ADDITIONAL FOCUSES: ${board.focuses.join(' | ')}`);
  }

  board.phases.forEach((phase, phaseIndex) => {
    parts.push(`--- PHASE ${phaseIndex + 1} ---`);
    phase.fruits.forEach((fruit) => {
      const label = `${fruit.title}${fruit.context ? ' — ' + fruit.context : ''}`;
      parts.push(`[${fruit.status.toUpperCase()}] ${label}`);
    });
  });

  const contextText = parts.join('\n');

  // Use tokenx for proper estimation
  return estimateTokenCount(contextText) + 380; // + system prompt overhead
}
