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
  const needsMigration = phase.fruits.some((fruit) => {
    const legacy = fruit as LegacyStoredFruit;
    return !fruit.title && 'text' in fruit && !!legacy.text;
  });
  if (!needsMigration) return phase;

  return {
    ...phase,
    fruits: phase.fruits.map((fruit) => {
      const legacy = fruit as LegacyStoredFruit;
      if (!legacy.title && legacy.text) {
        return migrateLegacyFruit(legacy);
      }
      return fruit;
    }),
  };
}
