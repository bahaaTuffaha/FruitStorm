import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  FruitAlternativeParams,
  FruitDetailParams,
  GenerationJob,
  GenerationTask,
  LLMConfig,
  PhaseGenerationParams,
} from '../src/types';
import { clampFruitCount } from '../src/types';
import {
  generateFruits,
  generateFruitDetail,
  regenerateSingleFruit,
} from '../src/services/llm/index';
import { getErrorMessage, isAbortError, isCancelledError } from '../src/lib/errors';
import { initDb } from './db';
import { requireAuth, type AuthedRequest } from './auth-middleware';
import { authRouter } from './routes/auth';
import { usersRouter } from './routes/users';
import { boardsRouter } from './routes/boards';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3456;
const HOST = process.env.HOST || '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';
const distPath = path.resolve(__dirname, '../dist');

initDb();

app.use(
  cors({
    origin: true,
    credentials: true,
  }),
);
app.use(express.json({ limit: '4mb' }));

// --- Auth / users / boards ---
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/boards', boardsRouter);

// --- Background generation (auth required) ---
type JobParams =
  | PhaseGenerationParams
  | FruitAlternativeParams
  | FruitDetailParams;

const jobs = new Map<string, GenerationJob>();
const abortControllers = new Map<string, AbortController>();

function isJobCancelled(jobId: string) {
  return jobs.get(jobId)?.status === 'cancelled';
}

function jobDurationMs(job: GenerationJob): number {
  const startedAt = job.startedAt ?? Date.now();
  return Math.max(0, Date.now() - startedAt);
}

function patchJob(jobId: string, patch: Partial<GenerationJob>): GenerationJob {
  const existing = jobs.get(jobId)!;
  const startedAt = existing.startedAt ?? Date.now();
  const durationMs = jobDurationMs(existing);
  const next = { ...existing, ...patch, startedAt, durationMs };
  jobs.set(jobId, next);
  return next;
}

function serializeJob(job: GenerationJob): GenerationJob {
  if (job.status === 'pending' && job.startedAt) {
    return { ...job, elapsedMs: jobDurationMs(job) };
  }
  return job;
}

async function runJob(
  jobId: string,
  llmConfig: LLMConfig,
  task: GenerationTask,
  params: JobParams,
) {
  const controller = new AbortController();
  abortControllers.set(jobId, controller);

  try {
    if (isJobCancelled(jobId)) return;

    if (task === 'fruit-alternative') {
      const altParams = params as FruitAlternativeParams;
      const alternative = await regenerateSingleFruit(
        llmConfig,
        altParams.goal,
        altParams.focuses ?? [],
        altParams.lastPhaseFruits ?? [],
        altParams.currentFruit,
        controller.signal,
      );
      if (isJobCancelled(jobId)) return;
      console.log(`[fruitstorm-server] Job ${jobId} completed (alternative)`);
      patchJob(jobId, { status: 'completed', alternative });
    } else if (task === 'fruit-detail') {
      const detailParams = params as FruitDetailParams;
      const detail = await generateFruitDetail(
        llmConfig,
        detailParams.goal,
        detailParams.focuses ?? [],
        detailParams.fruit,
        detailParams.detailMode,
        detailParams.existingBody,
        controller.signal,
      );
      if (isJobCancelled(jobId)) return;
      console.log(`[fruitstorm-server] Job ${jobId} completed (fruit-detail)`);
      patchJob(jobId, { status: 'completed', detail });
    } else {
      const phaseParams = params as PhaseGenerationParams;
      const fruits = await generateFruits(
        llmConfig,
        phaseParams.goal,
        phaseParams.more ?? [],
        phaseParams.exclude ?? [],
        phaseParams.normal ?? [],
        phaseParams.extraGuidance,
        phaseParams.focuses ?? [],
        clampFruitCount(phaseParams.count),
        controller.signal,
        {
          mode: phaseParams.mode,
          existingTitles: phaseParams.existingTitles,
        },
      );

      if (isJobCancelled(jobId)) return;
      console.log(
        `[fruitstorm-server] Job ${jobId} completed with ${fruits?.length || 0} fruits`,
      );
      patchJob(jobId, { status: 'completed', fruits });
    }
  } catch (err: unknown) {
    if (
      controller.signal.aborted ||
      isAbortError(err) ||
      isCancelledError(err)
    ) {
      console.log(`[fruitstorm-server] Job ${jobId} cancelled`);
      patchJob(jobId, { status: 'cancelled', error: 'Generation cancelled' });
      return;
    }
    console.error(`[fruitstorm-server] Job ${jobId} failed:`, err);
    if (err instanceof Error && err.cause) {
      console.error(`[fruitstorm-server]   Root cause:`, err.cause);
    }
    patchJob(jobId, {
      status: 'failed',
      error: getErrorMessage(err) || 'Generation failed',
    });
  } finally {
    abortControllers.delete(jobId);
  }
}

app.post('/api/generations', requireAuth, (req: AuthedRequest, res) => {
  const { llmConfig, task = 'phase', params } = req.body || {};

  if (!llmConfig || !params?.goal) {
    res.status(400).json({ error: 'llmConfig and params.goal are required' });
    return;
  }
  if (
    task === 'fruit-detail' &&
    !(params as FruitDetailParams).fruit?.title
  ) {
    res.status(400).json({ error: 'params.fruit.title is required for fruit-detail' });
    return;
  }

  const id = crypto.randomUUID();
  jobs.set(id, { id, status: 'pending', startedAt: Date.now() });

  console.log(
    `[fruitstorm-server] Job ${id} started (task=${task}, user=${req.user?.username})`,
  );

  runJob(id, llmConfig, task as GenerationTask, params).catch((e: unknown) => {
    console.error('[fruitstorm-server] Background generation crashed:', e);
    if (jobs.has(id)) {
      patchJob(id, { status: 'failed', error: 'Unexpected server error' });
    }
  });

  res.status(202).json({ jobId: id });
});

app.get('/api/generations/:id', requireAuth, (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'Job not found' });
    return;
  }
  res.json(serializeJob(job));
});

app.delete('/api/generations/:id', requireAuth, (req, res) => {
  const jobId = req.params.id;
  const job = jobs.get(jobId);
  if (!job) {
    res.status(404).json({ error: 'Job not found' });
    return;
  }

  if (job.status === 'pending') {
    jobs.set(jobId, {
      ...job,
      status: 'cancelled',
      error: 'Generation cancelled',
    });
    abortControllers.get(jobId)?.abort();
    console.log(`[fruitstorm-server] Job ${jobId} cancel requested`);
  }

  res.json({ ok: true, status: jobs.get(jobId)?.status ?? 'cancelled' });
});

app.get('/api/ping', (_req, res) => {
  res.json({ ok: true, time: Date.now() });
});

if (isProd && fs.existsSync(distPath)) {
  app.use(express.static(distPath, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
  console.log(`[fruitstorm-server] serving static UI from ${distPath}`);
} else if (isProd) {
  console.warn(
    `[fruitstorm-server] NODE_ENV=production but dist/ not found at ${distPath}. API only.`,
  );
}

app.listen(PORT, HOST, () => {
  console.log(`[fruitstorm-server] listening on http://${HOST}:${PORT}`);
  if (!isProd) {
    console.log(
      `[fruitstorm-server] proxy target for Vite: /api -> http://localhost:${PORT}`,
    );
  }
});
