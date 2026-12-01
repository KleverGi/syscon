import { describe, expect, it } from 'vitest';
import type { Product } from '../types';
import { searchSuggestions, suggestionParts } from './searchSuggestions';

const product = (name: string, category: string | null, brand: string | null): Product => ({
  id: name,
  sku: name,
  name,
  price: 10,
  stock: 1,
  imageUrl: null,
  category,
  brand,
  active: true,
});

const catalog = [
  product('Cámara IP Hikvision 2MP', 'Cámaras de seguridad', 'Hikvision'),
  product('Cámara IP Dahua 4MP', 'Cámaras de seguridad', 'Dahua'),
  product('Cámara domo Hikvision', 'Cámaras de seguridad', 'Hikvision'),
  product('Cable UTP Cat 6 (caja)', 'Cableado', 'Dixon'),
  product('Router inalámbrico TP-Link', 'Redes', 'TP-Link'),
];

describe('searchSuggestions', () => {
  it('needs at least two characters', () => {
    expect(searchSuggestions(catalog, 'c')).toEqual([]);
    expect(searchSuggestions(catalog, '  ')).toEqual([]);
  });

  it('suggests phrases, categories and brands that start with the text, accents ignored', () => {
    const result = searchSuggestions(catalog, 'cam');
    // The category is shared by three products, "Cámara IP" by two.
    expect(result.slice(0, 2)).toEqual(['Cámaras de seguridad', 'Cámara IP']);
    expect(result).toContain('Cámara domo');
    expect(result.every((text) => text.toLowerCase().startsWith('cá'))).toBe(true);
  });

  it('then phrases with a word that starts with the text', () => {
    expect(searchSuggestions(catalog, 'hik')[0]).toBe('Hikvision');
    expect(searchSuggestions(catalog, 'hik')).toContain('Cámara IP Hikvision');
  });

  it('leaves out notes in parentheses, repeats and what was typed exactly', () => {
    const result = searchSuggestions(catalog, 'cable');
    expect(result).toContain('Cable UTP');
    expect(result.some((text) => text.includes('('))).toBe(false);
    expect(searchSuggestions(catalog, 'Redes')).toEqual([]);
    expect(new Set(searchSuggestions(catalog, 'cam')).size).toBe(
      searchSuggestions(catalog, 'cam').length,
    );
  });

  it('does not suggest a phrase that ends in a connector', () => {
    const result = searchSuggestions([product('Cámara 4G con panel solar', null, null)], 'cam');
    expect(result).toEqual(['Cámara 4G', 'Cámara 4G con panel']);
  });

  it('respects the limit', () => {
    expect(searchSuggestions(catalog, 'cam', 2)).toHaveLength(2);
  });
});

describe('suggestionParts', () => {
  it('marks the typed part at the start, keeping the accent of the suggestion', () => {
    expect(suggestionParts('Cámara IP', 'cam')).toEqual([
      { text: 'Cám', typed: true },
      { text: 'ara IP', typed: false },
    ]);
  });

  it('marks the typed part inside a later word', () => {
    expect(suggestionParts('Cámara IP Hikvision', 'hik')).toEqual([
      { text: 'Cámara IP ', typed: false },
      { text: 'Hik', typed: true },
      { text: 'vision', typed: false },
    ]);
  });

  it('shows the whole suggestion in bold when the text is not found', () => {
    expect(suggestionParts('Redes', 'xyz')).toEqual([{ text: 'Redes', typed: false }]);
  });
});
