import type { LLMConfig, Board } from '../../types';
import { DEFAULT_LLM_CONFIG } from '../../types';
import { getClient } from './client';
import type OpenAI from 'openai';
import { REPORT_SYSTEM_PROMPT, FINAL_REPORT_INSTRUCTION, CONDENSED_REPORT_INSTRUCTION } from './prompts';
import { classifyError, getFriendlyMessage } from './errors';

function buildCondensedReportContext(board: Board): string {
  const lines: string[] = [];

  lines.push(`OVERALL OBJECTIVE:\n${board.objective || '(no objective set)'}\n`);

  if (board.focuses && board.focuses.length > 0) {
    lines.push(`ADDITIONAL FOCUSES:\n${board.focuses.map(f => `- ${f}`).join('\n')}\n`);
  }

  const allMore = new Set<string>();
  const allExclude = new Set<string>();

  board.phases.forEach(phase => {
    phase.fruits.forEach(f => {
      const label = `${f.title}${f.context ? ' — ' + f.context : ''}`;
      if (f.status === 'more') allMore.add(label);
      if (f.status === 'exclude') allExclude.add(label);
    });
  });

  if (allMore.size > 0) {
    lines.push(`\nKEY DIRECTIONS (marked "more"):\n${Array.from(allMore).join('\n')}`);
  }
  if (allExclude.size > 0) {
    lines.push(`\nEXCLUDED DIRECTIONS:\n${Array.from(allExclude).join('\n')}`);
  }

  const lastPhase = board.phases[board.phases.length - 1];
  if (lastPhase) {
    lines.push(`\n--- LATEST PHASE (${board.phases.length}) ---`);
    lastPhase.fruits.forEach(f => {
      const prefix = f.status === 'more' ? '[MORE] ' : f.status === 'exclude' ? '[EXCLUDE] ' : '';
      const line = `${f.title}${f.context ? ' — ' + f.context : ''}`;
      lines.push(`${prefix}${line}`);
    });
  }

  lines.push(`\nNote: Earlier phases were condensed to fit context limits.`);

  return lines.join('\n');
}

function buildFinalReportContext(board: Board): string {
  const lines: string[] = [];

  lines.push(`OVERALL OBJECTIVE:\n${board.objective || '(no objective set)'}\n`);

  if (board.focuses && board.focuses.length > 0) {
    lines.push(`ADDITIONAL FOCUSES:\n${board.focuses.map(f => `- ${f}`).join('\n')}\n`);
  }

  const lastPhaseIndex = board.phases.length - 1;
  const lastPhase = board.phases[lastPhaseIndex];

  if (lastPhase) {
    lines.push(`--- FINAL PHASE (Phase ${lastPhaseIndex + 1}) ---\n`);

    const more = lastPhase.fruits.filter(f => f.status === 'more')
      .map(f => `${f.title}${f.context ? ' — ' + f.context : ''}`);
    const exclude = lastPhase.fruits.filter(f => f.status === 'exclude')
      .map(f => `${f.title}${f.context ? ' — ' + f.context : ''}`);
    const normal = lastPhase.fruits.filter(f => f.status === 'normal')
      .map(f => `${f.title}${f.context ? ' — ' + f.context : ''}`);

    if (more.length) {
      lines.push(`SELECTED TO INCLUDE / DEVELOP (more):\n${more.join('\n')}`);
    }
    if (exclude.length) {
      lines.push(`SELECTED TO EXCLUDE:\n${exclude.join('\n')}`);
    }
    if (normal.length) {
      lines.push(`ACCEPTABLE / NEUTRAL:\n${normal.join('\n')}`);
    }

    if (!more.length && !exclude.length && !normal.length) {
      lines.push(`(No specific preferences marked in this phase)`);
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
