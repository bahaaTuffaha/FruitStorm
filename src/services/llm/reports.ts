import type { LLMConfig, Board } from '../../types';
import { DEFAULT_LLM_CONFIG } from '../../types';
import { getClient } from './client';
import type OpenAI from 'openai';
import { REPORT_SYSTEM_PROMPT, FINAL_REPORT_INSTRUCTION, CONDENSED_REPORT_INSTRUCTION } from './prompts';
import { classifyError, getFriendlyMessage } from './errors';

function formatFruitLine(title: string, context: string, prefix = ''): string {
  const body = context ? `${title} — ${context}` : title;
  return `${prefix}${body}`;
}

function buildCondensedReportContext(board: Board): string {
  const lines: string[] = [];
  const phaseCount = board.phases.length;

  lines.push(`OVERALL OBJECTIVE:\n${board.objective || '(no objective set)'}\n`);
  lines.push(`SESSION: ${phaseCount} phase${phaseCount === 1 ? '' : 's'} (condensed history).\n`);

  if (board.focuses && board.focuses.length > 0) {
    lines.push(`ADDITIONAL FOCUSES (treat as constraints):\n${board.focuses.map(f => `- ${f}`).join('\n')}\n`);
  }

  const allMore = new Set<string>();
  const allExclude = new Set<string>();

  board.phases.forEach((phase) => {
    phase.fruits.forEach((fruit) => {
      const label = formatFruitLine(fruit.title, fruit.context);
      if (fruit.status === 'more') allMore.add(label);
      if (fruit.status === 'exclude') allExclude.add(label);
    });
  });

  if (allMore.size > 0) {
    lines.push(`KEY DIRECTIONS (marked "more") — prioritize:\n${Array.from(allMore).join('\n')}`);
  }
  if (allExclude.size > 0) {
    lines.push(`\nEXCLUDED DIRECTIONS — do not recommend:\n${Array.from(allExclude).join('\n')}`);
  }

  const lastPhase = board.phases[phaseCount - 1];
  if (lastPhase) {
    lines.push(`\n--- LATEST PHASE (${phaseCount}) — primary input ---`);
    lastPhase.fruits.forEach((fruit) => {
      const prefix =
        fruit.status === 'more' ? '[MORE] ' : fruit.status === 'exclude' ? '[EXCLUDE] ' : '[NORMAL] ';
      lines.push(formatFruitLine(fruit.title, fruit.context, prefix));
    });
  }

  lines.push(`\nNote: Earlier phases were condensed to fit context limits. Prefer latest-phase marks when they conflict with earlier ones.`);

  return lines.join('\n');
}

function buildFinalReportContext(board: Board): string {
  const lines: string[] = [];
  const phaseCount = board.phases.length;
  const lastPhaseIndex = phaseCount - 1;
  const lastPhase = board.phases[lastPhaseIndex];

  lines.push(`OVERALL OBJECTIVE:\n${board.objective || '(no objective set)'}\n`);
  lines.push(`SESSION: ${phaseCount} phase${phaseCount === 1 ? '' : 's'} completed.\n`);

  if (board.focuses && board.focuses.length > 0) {
    lines.push(`ADDITIONAL FOCUSES (treat as constraints):\n${board.focuses.map(f => `- ${f}`).join('\n')}\n`);
  }

  // Prior phases: compact journey signal so the report can honor consistent themes
  // without dumping every fruit. Final phase remains authoritative.
  if (phaseCount > 1) {
    const priorMore: string[] = [];
    const priorExclude: string[] = [];

    board.phases.slice(0, lastPhaseIndex).forEach((phase, idx) => {
      phase.fruits.forEach((fruit) => {
        const label = formatFruitLine(fruit.title, fruit.context, `P${idx + 1}: `);
        if (fruit.status === 'more') priorMore.push(label);
        if (fruit.status === 'exclude') priorExclude.push(label);
      });
    });

    if (priorMore.length || priorExclude.length) {
      lines.push(`--- JOURNEY HIGHLIGHTS (phases before final; secondary to final phase) ---`);
      if (priorMore.length) {
        lines.push(`Earlier directions marked more:\n${priorMore.join('\n')}`);
      }
      if (priorExclude.length) {
        lines.push(`Earlier directions marked exclude:\n${priorExclude.join('\n')}`);
      }
      lines.push('');
    }
  }

  if (lastPhase) {
    lines.push(`--- FINAL PHASE (Phase ${lastPhaseIndex + 1}) — primary input ---\n`);

    const more = lastPhase.fruits
      .filter((fruit) => fruit.status === 'more')
      .map((fruit) => formatFruitLine(fruit.title, fruit.context, '[MORE] '));
    const exclude = lastPhase.fruits
      .filter((fruit) => fruit.status === 'exclude')
      .map((fruit) => formatFruitLine(fruit.title, fruit.context, '[EXCLUDE] '));
    const normal = lastPhase.fruits
      .filter((fruit) => fruit.status === 'normal')
      .map((fruit) => formatFruitLine(fruit.title, fruit.context, '[NORMAL] '));

    if (more.length) {
      lines.push(`SELECTED TO INCLUDE / DEVELOP (more) — lead with these:\n${more.join('\n')}`);
    }
    if (exclude.length) {
      lines.push(`SELECTED TO EXCLUDE — do not recommend:\n${exclude.join('\n')}`);
    }
    if (normal.length) {
      lines.push(`ACCEPTABLE / NEUTRAL (supporting only):\n${normal.join('\n')}`);
    }

    if (!more.length && !exclude.length && !normal.length) {
      lines.push(`(No fruits in the final phase)`);
    } else if (!more.length) {
      lines.push(`\nNote: No fruits marked "more" in the final phase. Infer the best coherent direction from objective, focuses, and available fruits; state lower confidence.`);
    }
  }

  return lines.join('\n');
}

async function callForReport(
  client: OpenAI,
  model: string,
  userPrompt: string
): Promise<string> {
  const completion = await client.chat.completions.create({
    model: model || DEFAULT_LLM_CONFIG.model,
    messages: [
      { role: 'system', content: REPORT_SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.65,
  });

  let report = completion.choices[0]?.message?.content?.trim() ?? '';

  report = report
    .replace(/^```markdown\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  if (!report || report.length < 40) {
    throw new Error('The model returned an empty or very short report.');
  }
  return report;
}

export async function generateFinalReport(
  config: LLMConfig,
  board: Board
): Promise<string> {
  const client = getClient(config, { dangerouslyAllowBrowser: true });
  const model = config.model || DEFAULT_LLM_CONFIG.model;

  const finalContext = buildFinalReportContext(board);
  const fullPrompt = FINAL_REPORT_INSTRUCTION.replace('{CONTEXT}', finalContext);

  try {
    return await callForReport(client, model, fullPrompt);
  } catch (err: unknown) {
    const classified = classifyError(err, model);

    if (classified.type === 'context') {
      try {
        const condensedContext = buildCondensedReportContext(board);
        const condensedPrompt = CONDENSED_REPORT_INSTRUCTION.replace('{CONTEXT}', condensedContext);

        const report = await callForReport(client, model, condensedPrompt);
        return `> Note: Report generated using a condensed history because the model has limited context.\n\n` + report;
      } catch (fallbackErr: unknown) {
        const fbClass = classifyError(fallbackErr, model);
        throw new Error(`Context limit reached even on condensed version. ${fbClass.message}`);
      }
    }

    throw new Error(getFriendlyMessage(err, model));
  }
}
