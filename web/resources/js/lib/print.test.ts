import { describe, expect, it } from 'vitest';
import { savePrintFormat, savedPrintFormat } from './print';

const memory = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
};

describe('print format of the counter', () => {
  it('starts with the ticket and remembers the last choice', () => {
    const store = memory();
    expect(savedPrintFormat(store)).toBe('ticket');
    savePrintFormat('pdf', store);
    expect(savedPrintFormat(store)).toBe('pdf');
    savePrintFormat('none', store);
    expect(savedPrintFormat(store)).toBe('none');
  });

  it('falls back to the ticket without storage or with an unknown value', () => {
    expect(savedPrintFormat(null)).toBe('ticket');
    const store = memory();
    store.setItem('syscon.printFormat', 'x');
    expect(savedPrintFormat(store)).toBe('ticket');
  });
});
