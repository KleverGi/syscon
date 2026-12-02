import { describe, expect, it } from 'vitest';
import { cardLabel, type CardData } from './CardScreen';

const card = (paymentMethodId: string, lastFour: string | null): CardData => ({
  token: 'tok',
  paymentMethodId,
  issuerId: null,
  installments: 1,
  identificationType: null,
  identificationNumber: null,
  lastFour,
});

describe('cardLabel', () => {
  it('shows the brand and the last four digits only', () => {
    expect(cardLabel(card('visa', '1234'))).toBe('Visa •••• 1234');
    expect(cardLabel(card('debmaster', '9876'))).toBe('Master •••• 9876');
    expect(cardLabel(card('amex', null))).toBe('Amex');
  });
});
