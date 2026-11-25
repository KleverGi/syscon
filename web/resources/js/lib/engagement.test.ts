import { describe, expect, it } from 'vitest';
import { dayLabel, formatAverage, groupByDay, sharePercent } from './engagement';
import type { HistoryEntry, Product } from '../types';

const product = (id: string) => ({ id }) as Product;
const entry = (id: string, viewedAt: string): HistoryEntry => ({ viewedAt, product: product(id) });

describe('history days', () => {
  const now = new Date(2026, 10, 25, 15, 0);

  it('names today and yesterday and writes older days in full', () => {
    expect(dayLabel(new Date(2026, 10, 25, 8, 0).toISOString(), now)).toBe('Hoy');
    expect(dayLabel(new Date(2026, 10, 24, 23, 59).toISOString(), now)).toBe('Ayer');
    expect(dayLabel(new Date(2026, 10, 3, 12, 0).toISOString(), now)).toBe('3 de noviembre');
    expect(dayLabel(new Date(2025, 11, 31, 12, 0).toISOString(), now)).toBe(
      '31 de diciembre de 2025',
    );
  });

  it('groups consecutive visits of the same day keeping the order', () => {
    const groups = groupByDay(
      [
        entry('a', new Date(2026, 10, 25, 14, 0).toISOString()),
        entry('b', new Date(2026, 10, 25, 9, 0).toISOString()),
        entry('c', new Date(2026, 10, 24, 9, 0).toISOString()),
      ],
      now,
    );
    expect(groups.map((group) => group.label)).toEqual(['Hoy', 'Ayer']);
    expect(groups[0].entries.map((item) => item.product.id)).toEqual(['a', 'b']);
  });
});

describe('review figures', () => {
  it('formats the average with one decimal', () => {
    expect(formatAverage(4.5)).toBe('4.5');
    expect(formatAverage(5)).toBe('5.0');
  });

  it('turns counts into bar percentages without dividing by zero', () => {
    expect(sharePercent(1, 3)).toBe(33);
    expect(sharePercent(0, 0)).toBe(0);
  });
});
