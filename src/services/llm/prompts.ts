/**
 * Single source of truth for all LLM prompts and system instructions.
 * All user-facing and internal prompts used for generation, suggestions,
 * regeneration, and reports live here.
 */

export const SYSTEM_PROMPT = `You are an expert brainstorming facilitator using the "Branching Fruits" method.

You MUST respond with ONLY a single valid JSON object. Nothing else. No explanations, no thinking, no markdown.

Exact required format:
{
  "fruits": [
    { "title": "Short 3-6 word title", "context": "One sentence explaining the idea." },
    ...
  ]
}

STRICT RULES:
- Output must start with { and end with }
- "title" must be 3 to 6 words maximum. Very concise.
- "context" must be ONE single line / sentence providing a bit more detail (max ~18 words).
- No extra text before or after the JSON.
- Generate distinct ideas.
- When user marks fruits "more": strongly build upon and expand those directions.
- When user marks fruits "exclude": completely avoid anything semantically similar.
- When user marks fruits "normal": treat as acceptable context but not priority.
- Each successive phase should narrow focus and move the user closer to concrete, prioritized ideas and decisions.
- Keep fruits fresh and non-repetitive with prior phases when possible.`;

// Used for "What next?" focus suggestions
export const SUGGEST_FOCUSES_SYSTEM = 'You are a helpful brainstorming assistant. Respond only with valid JSON array of strings.';

export function buildSuggestFocusesPrompt(
  objective: string,
  focuses: string[],
  lastPhaseMoreSummary: string
): string {
  return `Based on this brainstorming state, suggest 5 concise, actionable "focus" statements the user could use for the next phase.

Overall Objective: ${objective}
Current Focuses: ${focuses?.join(', ') || 'none'}
Key directions from last phase (marked "more"): 
${lastPhaseMoreSummary || 'none'}

Return ONLY a JSON array of 5 short focus strings. Example: ["Focus on sustainability", "Target budget under $50"]`;
}

// Used when regenerating a single fruit alternative
export function buildRegenerateFruitPrompt(
  goal: string,
  focuses: string[],
  more: string[],
  exclude: string[],
  currentFruit: { title: string; context: string }
): string {
  return `Generate ONE alternative fruit (title + one sentence context) to replace this existing one:

Current fruit to replace:
Title: ${currentFruit.title}
Context: ${currentFruit.context}

Overall Objective: ${goal}
Additional Focuses: ${focuses.join(', ') || 'none'}
In this phase, user wants MORE of: ${more.join(', ') || 'none'}
User wants to EXCLUDE: ${exclude.join(', ') || 'none'}

Respond ONLY with JSON: {"title": "...", "context": "..." }`;
}

export function buildFruitsUserPrompt(params: {
  goal: string;
  focuses: string[];
  extraGuidance?: string;
  more: string[];
  exclude: string[];
  normal: string[];
  count: number;
}): string {
  const {
    goal,
    focuses,
    extraGuidance,
    more,
    exclude,
    normal,
    count,
  } = params;

  return [
    `OVERALL GOAL / OBJECTIVE:\n${goal}`,
    focuses.length ? `\nADDITIONAL FOCUSES:\n${focuses.map(f => `- ${f}`).join('\n')}` : '',
    extraGuidance ? `\nADDITIONAL INSTRUCTION FOR THIS GENERATION:\n${extraGuidance}` : '',
    `\nMARKED "MORE" (expand these directions):\n${more.length ? more.join('\n') : '(none)'}`,
    `\nMARKED "EXCLUDE" (avoid anything similar to these):\n${exclude.length ? exclude.join('\n') : '(none)'}`,
    `\nMARKED "NORMAL" (acceptable context):\n${normal.length ? normal.join('\n') : '(none)'}`,
    `\nGenerate exactly ${count} new fruits. Each fruit needs a short "title" (3-6 words) and one sentence "context".`,
  ]
    .filter(Boolean)
    .join('\n');
}

export const REPORT_SYSTEM_PROMPT = `You are a senior strategic facilitator and writer.

The user has reached the final phase of "Branching Fruits" brainstorming.
They have refined their ideas through multiple phases and marked the fruits in the **latest phase** as:
- "more" → must be included / strongly developed
- "exclude" → must be avoided
- "normal" → acceptable but not priority

Your task is to produce a **finalized, complete, professional report** based primarily on:
- The overall objective
- Any additional focuses the user set
- The fruits and their preferences **in the last phase**

The report must be:
- Clear, concise, and well-structured
- Present the final direction based on the last phase's selections
- Respect exclusions from the last phase
- Prioritize items marked "more"
- Include concrete recommendations and next steps

Return ONLY the Markdown report. No JSON. No code fences around the whole thing. Start directly with a heading.`;

export const FINAL_REPORT_INSTRUCTION = `Based on the overall objective and the user's preferences in the final phase below, produce a complete, professional FINAL report.

{CONTEXT}

Write the report now. Use excellent structure, headings, bullet points, and actionable language. Focus on turning the last phase's selections into a clear, finalized picture.`;

export const CONDENSED_REPORT_INSTRUCTION = `The full history was too long for the model. Here is a condensed version focused on the most important selections. Produce a complete, professional final report.

{CONTEXT}

Write the report now.`;

// Tiny prompt used only for the "Test connection" feature in settings
export const CONNECTION_TEST_PROMPT = 'Reply with exactly the word: OK';
