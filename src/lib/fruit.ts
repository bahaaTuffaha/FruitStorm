import type { Fruit, FruitStatus, Phase } from '../types';

/** Stored fruit shape before title/context migration */
export interface LegacyStoredFruit {
  id: string;
  title?: string;
  text?: string;
  context?: string;
  status?: FruitStatus;
  regenJobId?: string;
}

export function fruitDisplayTitle(
  fruit: Pick<Fruit, 'title'> & { text?: string },
  fallback = 'Untitled idea'
): string {
  return fruit.title || fruit.text || fallback;
}

export function migrateLegacyFruit(raw: LegacyStoredFruit): Fruit {
  return {
    id: raw.id,
    title: raw.title || raw.text || 'Idea',
    context: raw.context || '',
    status: raw.status ?? 'normal',
    regenJobId: raw.regenJobId,
  };
}

export function normalizePhaseFruits(phase: Phase): Phase {
  const needsMigration = phase.fruits.some(
    (f) => !f.title && 'text' in f && !!(f as LegacyStoredFruit).text
  );
  if (!needsMigration) return phase;

  return {
    ...phase,
    fruits: phase.fruits.map((f) => {
      const legacy = f as LegacyStoredFruit;
      if (!legacy.title && legacy.text) {
        return migrateLegacyFruit(legacy);
      }
      return f;
    }),
  };
}