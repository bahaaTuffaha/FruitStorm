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
