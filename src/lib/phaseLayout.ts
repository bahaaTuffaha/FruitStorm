import type { Phase, PhasePosition } from '../types';
import {
  PHASE_NODE_DEFAULT_Y,
  PHASE_NODE_GAP,
  PHASE_NODE_WIDTH,
} from '../types';

/** Default position for a phase index in a horizontal chain. */
export function defaultPhasePosition(index: number): PhasePosition {
  return {
    x: index * (PHASE_NODE_WIDTH + PHASE_NODE_GAP),
    y: PHASE_NODE_DEFAULT_Y,
  };
}

/**
 * Resolve a phase's canvas position: stored value, or chained from
 * previous phase, or pure index layout.
 */
export function resolvePhasePosition(
  phases: Phase[],
  index: number,
): PhasePosition {
  const phase = phases[index];
  if (phase?.position) return phase.position;

  if (index <= 0) return defaultPhasePosition(0);

  const prev = phases[index - 1];
  const prevPos = prev?.position ?? resolvePhasePosition(phases, index - 1);
  return {
    x: prevPos.x + PHASE_NODE_WIDTH + PHASE_NODE_GAP,
    y: prevPos.y,
  };
}

/** Place a new phase to the right of the current last phase. */
export function nextPhasePosition(phases: Phase[]): PhasePosition {
  if (phases.length === 0) return defaultPhasePosition(0);
  const lastIndex = phases.length - 1;
  const lastPos = resolvePhasePosition(phases, lastIndex);
  return {
    x: lastPos.x + PHASE_NODE_WIDTH + PHASE_NODE_GAP,
    y: lastPos.y,
  };
}
