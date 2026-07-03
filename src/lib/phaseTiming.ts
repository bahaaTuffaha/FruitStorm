import type { Phase } from '../types';
import { formatDurationMs } from './timing';

export function getPhaseTimingLabel(
  phase: Phase,
  liveElapsedMs?: number
): string | null {
  if (liveElapsedMs != null) {
    return formatDurationMs(liveElapsedMs);
  }

  if (phase.generationDurationMs != null) {
    const base = formatDurationMs(phase.generationDurationMs);
    if (phase.expandDurationMs != null) {
      return `${base} · expand ${formatDurationMs(phase.expandDurationMs)}`;
    }
    return base;
  }

  if (phase.expandDurationMs != null) {
    return `expand ${formatDurationMs(phase.expandDurationMs)}`;
  }

  return null;
}