import type { FruitExpansion, PhasePosition } from '../types';
import {
  FRUIT_DETAIL_GAP,
  FRUIT_DETAIL_WIDTH,
  PHASE_NODE_WIDTH,
} from '../types';

/** Rough vertical offset of a fruit inside a phase column (header + index). */
const PHASE_HEADER_OFFSET = 64;
const FRUIT_ROW_HEIGHT = 78;

/**
 * Default canvas position for a new detail card:
 * to the right of its parent phase, aligned near the fruit row.
 */
export function defaultFruitDetailPosition(
  phasePosition: PhasePosition | undefined,
  fruitIndex: number,
): PhasePosition {
  const baseX = phasePosition?.x ?? 0;
  const baseY = phasePosition?.y ?? 0;
  return {
    x: baseX + PHASE_NODE_WIDTH + FRUIT_DETAIL_GAP,
    y: baseY + PHASE_HEADER_OFFSET + fruitIndex * FRUIT_ROW_HEIGHT,
  };
}

/** Explore-grid default: place the card to the right of the idea pool. */
export function defaultExploreDetailPosition(fruitIndex: number): PhasePosition {
  return {
    x: 40 + FRUIT_DETAIL_WIDTH + FRUIT_DETAIL_GAP,
    y: 40 + fruitIndex * 100,
  };
}

export function resolveExpansionPosition(
  expansion: FruitExpansion | undefined,
  fallback: PhasePosition,
): PhasePosition {
  if (expansion?.position) return expansion.position;
  return fallback;
}
