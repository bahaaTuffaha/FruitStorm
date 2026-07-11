import type { Board, Fruit, GeneratedFruit, LLMConfig } from '../../types';
import { clampFruitCount, DEFAULT_LLM_CONFIG } from '../../types';
import { CancelledGenerationError, isAbortError } from '../../lib/errors';
import { getClient } from './client';
import { SYSTEM_PROMPT, SUGGEST_FOCUSES_SYSTEM, buildSuggestFocusesPrompt, buildRegenerateFruitPrompt, buildFruitsUserPrompt } from './prompts';
import { cleanJson, fallbackParse } from './parsers';
import { getFriendlyMessage } from './errors';

type RawLlmFruit =
  | string
  | {
      title?: string;
      text?: string;
      context?: string;
      description?: string;
    };

function parseRawFruit(item: RawLlmFruit): GeneratedFruit | null {
  if (typeof item === 'string') {
    const title = item.trim();
    return title ? { title: title.slice(0, 60), context: '' } : null;
  }
  const title = (item.title || item.text || '').toString().trim();
  const context = (item.context || item.description || '').toString().trim();
  return title ? { title, context } : null;
}

export async function generateFruits(
  config: LLMConfig,
  goal: string,
  more: string[],
  exclude: string[],
  normal: string[],
  extraGuidance: string | undefined,
  focuses: string[],
  count: number,
  signal?: AbortSignal
): Promise<GeneratedFruit[]> {
  const client = getClient(config, { dangerouslyAllowBrowser: true });
  const fruitCount = clampFruitCount(count);

  const userContent = buildFruitsUserPrompt({
    goal,
    focuses,
    extraGuidance,
    more,
    exclude,
    normal,
    count: fruitCount,
  });

  try {
    const completion = await client.chat.completions.create(
      {
        model: config.model || DEFAULT_LLM_CONFIG.model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userContent },
        ],
        temperature: 0.82,
      },
      { signal }
    );

    const raw = completion.choices[0]?.message?.content ?? '';
    const cleaned = cleanJson(raw);

    let rawFruits: RawLlmFruit[] = [];

    try {
      const parsed: unknown = JSON.parse(cleaned);
      if (Array.isArray(parsed)) {
        rawFruits = parsed as RawLlmFruit[];
      } else if (
        typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray((parsed as { fruits?: unknown }).fruits)
      ) {
        rawFruits = (parsed as { fruits: RawLlmFruit[] }).fruits;
      }
    } catch {
      /* recovery below */
    }

    if (rawFruits.length === 0) {
      const fruitsArrayMatch = cleaned.match(/"fruits"\s*:\s*(\[[\s\S]*?\])/);
      if (fruitsArrayMatch) {
        try {
          const arr: unknown = JSON.parse(fruitsArrayMatch[1]);
          if (Array.isArray(arr)) rawFruits = arr as RawLlmFruit[];
        } catch {
          /* ignore */
        }
      }
    }

    let fruits: GeneratedFruit[] = rawFruits
      .map(parseRawFruit)
      .filter((f): f is GeneratedFruit => f !== null);

    fruits = fruits
      .map((f) => ({
        title: f.title.split(/\s+/).slice(0, 6).join(' '),
        context: f.context,
      }))
      .slice(0, fruitCount);

    if (fruits.length === 0) {
      const fallbackStrings = fallbackParse(raw, fruitCount);
      fruits = fallbackStrings.map((t) => ({ title: t, context: '' }));
    }

    return fruits;
  } catch (err: unknown) {
    if (isAbortError(err) || signal?.aborted) {
      throw new CancelledGenerationError(err);
    }
    const friendly = getFriendlyMessage(err, config.model);
    throw new Error(friendly, { cause: err });
  }
}

export async function suggestNextFocuses(
  config: LLMConfig,
  board: Board
): Promise<string[]> {
  const client = getClient(config, { dangerouslyAllowBrowser: true });
  const model = config.model || DEFAULT_LLM_CONFIG.model;

  const lastPhase = board.phases[board.phases.length - 1];
  const lastPhaseSummary = lastPhase
    ? lastPhase.fruits
        .filter((f) => f.status === 'more')
        .map((f) => `${f.title}${f.context ? ' — ' + f.context : ''}`)
        .join('\n')
    : '';

  const prompt = buildSuggestFocusesPrompt(
    board.objective,
    board.focuses || [],
    lastPhaseSummary
  );

  try {
    const completion = await client.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: SUGGEST_FOCUSES_SYSTEM },
        { role: 'user', content: prompt },
      ],
      temperature: 0.8,
    });

    const content = completion.choices[0]?.message?.content || '[]';
    const cleaned = cleanJson(content);
    const parsed: unknown = JSON.parse(cleaned);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 5)
      : [];
  } catch {
    return [
      'Focus on the strongest "more" ideas from the last phase',
      'Consider practical next steps',
    ];
  }
}

export async function regenerateSingleFruit(
  config: LLMConfig,
  goal: string,
  focuses: string[],
  lastPhaseFruits: Fruit[],
  currentFruit: { title: string; context: string },
  signal?: AbortSignal
): Promise<GeneratedFruit> {
  const client = getClient(config, { dangerouslyAllowBrowser: true });
  const model = config.model || DEFAULT_LLM_CONFIG.model;

  const more = lastPhaseFruits
    .filter((f) => f.status === 'more')
    .map((f) => f.title);
  const exclude = lastPhaseFruits
    .filter((f) => f.status === 'exclude')
    .map((f) => f.title);

  const prompt = buildRegenerateFruitPrompt(goal, focuses, more, exclude, currentFruit);

  try {
    const completion = await client.chat.completions.create(
      {
        model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.85,
      },
      { signal }
    );

    const content = completion.choices[0]?.message?.content || '{}';
    const cleaned = cleanJson(content);
    const parsed = JSON.parse(cleaned) as { title?: string; context?: string };
    return {
      title: parsed.title || 'Alternative idea',
      context: parsed.context || 'A different angle on the topic.',
    };
  } catch (err: unknown) {
    if (isAbortError(err) || signal?.aborted) {
      throw new CancelledGenerationError(err);
    }
    return { title: 'Alternative idea', context: 'Consider a different direction.' };
  }
}