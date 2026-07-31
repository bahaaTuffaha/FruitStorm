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

export const EXPLORE_SYSTEM_PROMPT = `You are an expert brainstorming facilitator for open-ended idea exploration.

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
- "context" must be ONE single line / sentence (max ~18 words).
- No extra text before or after the JSON.
- Every idea must be unique and non-redundant with the existing ideas list.
- Do NOT refine or bias toward any "liked" ideas — this is pure divergent generation.
- Cover varied angles when possible (product, process, people, risk, creative twist, etc.).`;

export function buildFruitsUserPrompt(params: {
  goal: string;
  focuses: string[];
  extraGuidance?: string;
  more: string[];
  exclude: string[];
  normal: string[];
  count: number;
  mode?: 'phases' | 'explore';
  existingTitles?: string[];
}): string {
  const {
    goal,
    focuses,
    extraGuidance,
    more,
    exclude,
    normal,
    count,
    mode = 'phases',
    existingTitles = [],
  } = params;

  if (mode === 'explore') {
    return [
      `OVERALL GOAL / OBJECTIVE:\n${goal}`,
      focuses.length
        ? `\nADDITIONAL FOCUSES (soft constraints only):\n${focuses.map((focus) => `- ${focus}`).join('\n')}`
        : '',
      extraGuidance
        ? `\nADDITIONAL INSTRUCTION FOR THIS GENERATION:\n${extraGuidance}`
        : '',
      existingTitles.length
        ? `\nEXISTING IDEAS (do not repeat or closely rephrase these):\n${existingTitles.map((title) => `- ${title}`).join('\n')}`
        : '\nEXISTING IDEAS:\n(none yet)',
      `\nGenerate exactly ${count} brand-new, unique fruits. Each needs a short "title" (3-6 words) and one sentence "context".`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `OVERALL GOAL / OBJECTIVE:\n${goal}`,
    focuses.length ? `\nADDITIONAL FOCUSES:\n${focuses.map((focus) => `- ${focus}`).join('\n')}` : '',
    extraGuidance ? `\nADDITIONAL INSTRUCTION FOR THIS GENERATION:\n${extraGuidance}` : '',
    `\nMARKED "MORE" (expand these directions):\n${more.length ? more.join('\n') : '(none)'}`,
    `\nMARKED "EXCLUDE" (avoid anything similar to these):\n${exclude.length ? exclude.join('\n') : '(none)'}`,
    `\nMARKED "NORMAL" (acceptable context):\n${normal.length ? normal.join('\n') : '(none)'}`,
    `\nGenerate exactly ${count} new fruits. Each fruit needs a short "title" (3-6 words) and one sentence "context".`,
  ]
    .filter(Boolean)
    .join('\n');
}

export const REPORT_SYSTEM_PROMPT = `You are a senior strategic facilitator and decision writer.

The user finished a "Branching Fruits" brainstorming session: iterative phases of short ideas (fruits), each marked:
- "more" → must be included and developed as primary directions
- "exclude" → must be avoided; do not rehabilitate or reintroduce
- "normal" → acceptable context / secondary options, not the main thrust

Write a **decision-ready final report** grounded in the provided context (objective, focuses, journey highlights, and especially the final phase preferences).

## Quality bar
- Specific and actionable — name real options, not vague themes
- Faithful to user marks — lead with "more"; treat "normal" as supporting; never recommend "exclude"
- Coherent with the objective and focuses — resolve conflicts explicitly if any appear
- Decision-oriented — make a clear recommended direction (or a short ranked set) with rationale
- Practical — include next steps someone could execute this week
- Honest — surface key risks, tradeoffs, and open questions without dumping uncertainty everywhere

## Required Markdown structure (use these headings, in order)
# [Concise title reflecting the chosen direction]
## Executive summary
3–6 sentences: objective, chosen direction, why it wins, and the immediate implication.
## Recommended direction
Lead with items marked "more". Expand each into what it means, why it fits, and how it works with the others. If several "more" items compete, rank them and pick a primary path.
## Supporting options
Briefly cover strong "normal" items worth keeping as backups or complements. Skip thin ones.
## What we are not doing
List excluded directions and one crisp reason each (fit, risk, scope, focus conflict, etc.).
## Risks and tradeoffs
3–6 concrete risks or tradeoffs tied to the recommendation; note mitigations where obvious.
## Action plan
Numbered near-term steps (owner-agnostic is fine): validate, build, decide, or research. Prefer sequences over a laundry list.
## Open questions
Only questions that would materially change the plan if answered.

## Style rules
- Start with the H1 title. Return ONLY Markdown — no preamble, no JSON, no wrapping code fences
- Prefer short paragraphs and bullets over long prose
- Do not invent user constraints, metrics, budgets, or facts not implied by the context
- Do not pad with generic strategy filler ("leverage synergies", "think outside the box")
- If the final phase has few or no "more" marks, synthesize the best coherent direction from objective, focuses, and available fruits — state that confidence is lower`;

export const FINAL_REPORT_INSTRUCTION = `Produce the final brainstorming report from the session context below.

{CONTEXT}

Instructions:
1. Prioritize FINAL PHASE items marked [MORE]; use [NORMAL] as secondary; never recommend [EXCLUDE].
2. Use JOURNEY HIGHLIGHTS only to understand evolution and reinforce consistent themes — the final phase is authoritative when they conflict.
3. Honor ADDITIONAL FOCUSES as hard constraints on tone, scope, and recommendations.
4. Follow the required Markdown section structure from your system instructions exactly.
5. Be concrete: turn fruit titles + context into a clear plan, not a restatement of the list.

Write the full report now.`;

export const CONDENSED_REPORT_INSTRUCTION = `Context was condensed to fit the model. Produce the same quality of final report from the highlights below.

{CONTEXT}

Instructions:
1. Treat KEY DIRECTIONS (more) as primary; respect EXCLUDED DIRECTIONS fully.
2. Weight the LATEST PHASE most heavily when present.
3. Honor ADDITIONAL FOCUSES as constraints.
4. Use the required Markdown section structure from your system instructions.
5. Stay concrete and decision-ready; do not invent missing details.

Write the full report now.`;

// Tiny prompt used only for the "Test connection" feature in settings
export const CONNECTION_TEST_PROMPT = 'Reply with exactly the word: OK';

// --- Fruit deep-dive (branch detail card) ---

export const FRUIT_DETAIL_SYSTEM = `You are an expert brainstorming facilitator writing a deeper expansion of a single idea.

Return ONLY plain Markdown (no JSON, no code fences around the whole answer).
Write 2–5 short paragraphs or a short intro plus bullets.
Be concrete, practical, and specific to the idea.
Do not invent constraints the user never stated.`;

export function buildFruitDetailPrompt(params: {
  goal: string;
  focuses: string[];
  fruit: { title: string; context: string };
  existingBody?: string;
  detailMode: 'expand' | 'regenerate' | 'continue';
}): string {
  const { goal, focuses, fruit, existingBody, detailMode } = params;
  const focusBlock =
    focuses.length > 0
      ? `Additional focuses:\n${focuses.map((focus) => `- ${focus}`).join('\n')}`
      : 'Additional focuses: (none)';

  if (detailMode === 'continue' && existingBody?.trim()) {
    return `Continue developing this idea with MORE detail. Append new material; do not repeat the existing text.

Overall objective:
${goal}

${focusBlock}

Idea title: ${fruit.title}
Idea context: ${fruit.context || '(none)'}

Existing expansion (already written — keep it, continue after it):
${existingBody.trim()}

Write only the NEW continuation in Markdown (1–3 short paragraphs or bullets).`;
  }

  if (detailMode === 'regenerate') {
    return `Rewrite a fresh, deeper expansion of this idea from scratch (replace any previous version).

Overall objective:
${goal}

${focusBlock}

Idea title: ${fruit.title}
Idea context: ${fruit.context || '(none)'}

Write a clear Markdown expansion now.`;
  }

  // expand (first open)
  return `Expand this short brainstorming idea into a richer explanation.

Overall objective:
${goal}

${focusBlock}

Idea title: ${fruit.title}
Idea context: ${fruit.context || '(none)'}

Write a clear Markdown expansion: what it is, why it matters, how it could work, and notable risks or next steps.`;
}
