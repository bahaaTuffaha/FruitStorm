export type FruitStatus = 'normal' | 'more' | 'exclude';

export interface Fruit {
  id: string;
  title: string;      // Short, 3-6 word idea title
  context: string;    // One line of additional context / description
  status: FruitStatus;
  regenJobId?: string; // background job for alternative generation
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
}

export interface Board {
  id: string;
  title: string;
  objective: string; // set from the first prompt or edited
  focuses: string[]; // persistent additional focuses / instructions (shown under objective)
  phases: Phase[];
  createdAt: number;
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

export const FRUIT_STATUSES: FruitStatus[] = ['normal', 'more', 'exclude'];

// --- Background generation API (shared by frontend + server) ---

export type GenerationJobStatus = 'pending' | 'completed' | 'failed' | 'cancelled';
export type GenerationTask = 'phase' | 'fruit-alternative';

export interface PhaseGenerationParams {
  goal: string;
  more?: string[];
  exclude?: string[];
  normal?: string[];
  extraGuidance?: string;
  focuses?: string[];
  count?: number;
}

export interface FruitAlternativeParams {
  goal: string;
  focuses?: string[];
  lastPhaseFruits?: Fruit[];
  currentFruit: { title: string; context: string };
  more?: string[];
  exclude?: string[];
}

export interface GenerationJob {
  id: string;
  status: GenerationJobStatus;
  startedAt?: number;
  durationMs?: number;
  elapsedMs?: number; // present on GET while status is pending
  fruits?: GeneratedFruit[];
  alternative?: GeneratedFruit;
  error?: string;
}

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
