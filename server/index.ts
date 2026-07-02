import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import type { LLMConfig } from '../src/types';
import { generateFruits, regenerateSingleFruit } from '../src/services/llm/index';

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3456;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

interface GenerationJob {
  id: string;
  status: 'pending' | 'completed' | 'failed';
  fruits?: Array<{ title: string; context: string }>;
  error?: string;
}

// In-memory job store. Sufficient for a small local companion server.
// Jobs survive as long as the server process is running (i.e. you didn't kill the BE).
const jobs = new Map<string, GenerationJob>();

async function runJob(
  jobId: string,
  llmConfig: LLMConfig,
  task: string,
  params: any
) {
  try {
    if (task === 'fruit-alternative') {
      const alternative = await regenerateSingleFruit(
        llmConfig,
        params.goal,
        params.focuses ?? [],
        params.lastPhaseFruits ?? [],
        params.currentFruit
      );
      console.log(`[fruitstorm-server] Job ${jobId} completed (alternative)`);
      jobs.set(jobId, {
        id: jobId,
        status: 'completed',
        alternative,
      });
    } else {
      // 'phase' or default (includes expand)
      const fruits = await generateFruits(
        llmConfig,
        params.goal,
        params.more ?? [],
        params.exclude ?? [],
        params.normal ?? [],
        params.extraGuidance,
        params.focuses ?? [],
        params.count ?? 10
      );

      console.log(`[fruitstorm-server] Job ${jobId} completed with ${fruits?.length || 0} fruits`);
      jobs.set(jobId, {
        id: jobId,
        status: 'completed',
        fruits,
      });
    }
  } catch (err: any) {
    console.error(`[fruitstorm-server] Job ${jobId} failed:`, err);
    if (err?.cause) {
      console.error(`[fruitstorm-server]   Root cause:`, err.cause);
    }
    jobs.set(jobId, {
      id: jobId,
      status: 'failed',
      error: err?.message || 'Generation failed',
    });
  }
}

app.post('/api/generations', (req, res) => {
  const { llmConfig, task = 'phase', params } = req.body || {};

  if (!llmConfig || !params?.goal) {
    return res.status(400).json({ error: 'llmConfig and params.goal are required' });
  }

  const id = crypto.randomUUID();
  jobs.set(id, { id, status: 'pending' });

  console.log(`[fruitstorm-server] Job ${id} started (task=${task})`);

  // Kick off in the background. The HTTP request ends immediately.
  // This is the key part that lets you close the browser tab.
  runJob(id, llmConfig, task, params).catch((e) => {
    console.error('[fruitstorm-server] Background generation crashed:', e);
    jobs.set(id, { id, status: 'failed', error: 'Unexpected server error' });
  });

  res.status(202).json({ jobId: id });
});

app.get('/api/generations/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }
  res.json(job);
});

// Optional: simple status for health checks
app.get('/api/ping', (_req, res) => {
  res.json({ ok: true, time: Date.now() });
});

app.listen(PORT, () => {
  console.log(`[fruitstorm-server] listening on http://localhost:${PORT}`);
  console.log(`[fruitstorm-server] proxy target for Vite: /api -> http://localhost:${PORT}`);
});
