export type FruitStatus = 'normal' | 'more' | 'exclude';

/** Canvas position for node-style layout (content coordinates). */
export interface PhasePosition {
  x: number;
  y: number;
}

/** How fruit-detail generation should behave. */
export type FruitDetailMode = 'expand' | 'regenerate' | 'continue';

/** Longer write-up branched from a fruit (draggable detail card). */
export interface FruitExpansion {
  /** Detailed body text (multiple paragraphs). */
  body: string;
  /** Canvas position of the detail card (content coordinates). */
  position?: PhasePosition;
  jobId?: string;
  isPending?: boolean;
  /** Which detail job is running (needed to merge continue results after reload). */
  pendingMode?: FruitDetailMode;
  generationError?: string;
  generationDurationMs?: number;
}

export interface Fruit {
  id: string;
  title: string;      // Short, 3-6 word idea title
  context: string;    // One line of additional context / description
  status: FruitStatus;
  regenJobId?: string; // background job for alternative generation
  /** Optional deep-dive card branched from this fruit. */
  expansion?: FruitExpansion;
}

export interface GeneratedFruit {
  title: string;
  context: string;
}

export interface Phase {
  id: string;
  fruits: Fruit[];
  isPending?: boolean;
  generationError?: string;
  jobId?: string; // server-backed background generation job for new phase
  expandJobId?: string; // server-backed job for expanding the current phase
  generationDurationMs?: number; // persisted LLM time for this phase (from backend)
  expandDurationMs?: number; // persisted LLM time for last expand on this phase
  /** Free-form canvas position; connectors re-link when moved. */
  position?: PhasePosition;
}

/** Default horizontal spacing for auto-laid-out phase nodes. */
export const PHASE_NODE_WIDTH = 300;
export const PHASE_NODE_GAP = 88;
export const PHASE_NODE_DEFAULT_Y = 24;

/**
 * Board brainstorm mode:
 * - `phases` — guided funnel; more/exclude steer the next phase (classic Fruitstorm).
 * - `explore` — open idea pool; generate unique ideas only; marks are personal notes.
 */
export type BoardMode = 'phases' | 'explore';

export interface Board {
  id: string;
  title: string;
  objective: string; // set from the first prompt or edited
  focuses: string[]; // persistent additional focuses / instructions (shown under objective)
  phases: Phase[];
  createdAt: number;
  /** Defaults to `phases` for boards created before modes existed. */
  mode?: BoardMode;
}

export type UserRole = 'admin' | 'user';

export interface UserPublic {
  id: string;
  username: string;
  role: UserRole;
  createdAt: number;
  updatedAt: number;
}

export interface LLMConfig {
  baseURL: string;
  apiKey: string;
  model: string;
}

export const DEFAULT_LLM_CONFIG: LLMConfig = {
  baseURL: 'http://localhost:11434/v1',
  apiKey: '',
  model: 'llama3.2',
};

/** How many fruits to request for a new phase (Start / Next Phase / retry). */
export const DEFAULT_FRUIT_COUNT = 10;
export const MIN_FRUIT_COUNT = 1;
export const MAX_FRUIT_COUNT = 30;

/** Expand-current-branch adds a smaller fixed batch. */
export const EXPAND_FRUIT_COUNT = 6;

export function clampFruitCount(count: number | undefined | null): number {
  const n =
    typeof count === 'number' && Number.isFinite(count)
      ? Math.round(count)
      : DEFAULT_FRUIT_COUNT;
  return Math.min(MAX_FRUIT_COUNT, Math.max(MIN_FRUIT_COUNT, n));
}

export const FRUIT_STATUSES: FruitStatus[] = ['normal', 'more', 'exclude'];

// --- Background generation API (shared by frontend + server) ---

export type GenerationJobStatus = 'pending' | 'completed' | 'failed' | 'cancelled';
export type GenerationTask = 'phase' | 'fruit-alternative' | 'fruit-detail';

export interface PhaseGenerationParams {
  goal: string;
  more?: string[];
  exclude?: string[];
  normal?: string[];
  extraGuidance?: string;
  focuses?: string[];
  count?: number;
  /** When `explore`, ignore preference steering and force unique ideas. */
  mode?: BoardMode;
  /** Titles already on the board (explore mode dedupe). */
  existingTitles?: string[];
}

export interface FruitAlternativeParams {
  goal: string;
  focuses?: string[];
  lastPhaseFruits?: Fruit[];
  currentFruit: { title: string; context: string };
  more?: string[];
  exclude?: string[];
}

export interface FruitDetailParams {
  goal: string;
  focuses?: string[];
  fruit: { title: string; context: string };
  /** Prior detail body (used for continue / regenerate context). */
  existingBody?: string;
  detailMode: FruitDetailMode;
}

export interface GenerationJob {
  id: string;
  status: GenerationJobStatus;
  startedAt?: number;
  durationMs?: number;
  elapsedMs?: number; // present on GET while status is pending
  fruits?: GeneratedFruit[];
  alternative?: GeneratedFruit;
  /** Long-form fruit expansion text. */
  detail?: string;
  error?: string;
}

/** Default size of a fruit detail card on the canvas. */
export const FRUIT_DETAIL_WIDTH = 440;
export const FRUIT_DETAIL_GAP = 56;

export interface CreateGenerationResponse {
  jobId: string;
}

export function isGenerationJob(value: unknown): value is GenerationJob {
  return (
    isRecord(value) &&
    typeof value.status === 'string' &&
    ['pending', 'completed', 'failed', 'cancelled'].includes(value.status)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
