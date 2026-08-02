export function cleanJson(text: string): string {
  let cleaned = text.trim();

  // Remove common markdown fences
  cleaned = cleaned
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  // Try to extract the first JSON object if the model added extra text
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = cleaned.substring(firstBrace, lastBrace + 1).trim();
    // Quick sanity check: does it look like our expected shape?
    if (candidate.includes('"fruits"') || candidate.includes('[')) {
      return candidate;
    }
  }

  return cleaned;
}

export function fallbackParse(text: string, desiredCount: number): string[] {
  const cleaned = cleanJson(text);

  // 1. Try to find any array that looks like it contains strings
  const arrMatch = cleaned.match(/\[([\s\S]*?)\]/);
  if (arrMatch) {
    try {
      const arr = JSON.parse(arrMatch[0]);
      if (Array.isArray(arr)) {
        return arr.map((item) => String(item).trim()).filter(Boolean).slice(0, desiredCount);
      }
    } catch {
      /* ignore */
    }
  }

  // 2. Try to extract from "fruits": ["..", ".."]
  const fruitsMatch = cleaned.match(/"fruits"\s*:\s*\[([\s\S]*?)\]/);
  if (fruitsMatch) {
    try {
      const inner = '[' + fruitsMatch[1] + ']';
      const arr = JSON.parse(inner);
      if (Array.isArray(arr)) {
        return arr.map((item) => String(item).trim()).filter(Boolean).slice(0, desiredCount);
      }
    } catch {}
  }

  // 3. Last resort: split on newlines / bullets / commas and clean quotes
  const parts = cleaned
    .split(/\n|;|,|\•|\-|\r/)
    .map((line) => line.replace(/^["'\s\-\•\*\d+\.\s]+|["'\s]+$/g, '').trim())
    .filter((line) => line.length > 1 && line.length < 60)
    .slice(0, desiredCount);

  return parts.length > 0 ? parts : ['Idea generation failed - try again'];
}
