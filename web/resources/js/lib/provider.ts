import { useEffect, useState } from 'react';
import { api } from '../services/api';
import type { Provider } from '../types';

let cached: Promise<Provider | null> | null = null;

/**
 * Legal name, RUC and fiscal address of the store, read once per visit. The legal pages and
 * the Libro de Reclamaciones show them; null while loading or if the shop can't be reached.
 */
export function useProvider(): Provider | null {
  const [provider, setProvider] = useState<Provider | null>(null);
  useEffect(() => {
    let alive = true;
    cached ??= api.provider().catch(() => {
      cached = null; // try again on the next page
      return null;
    });
    void cached.then((value) => alive && setProvider(value));
    return () => {
      alive = false;
    };
  }, []);
  return provider;
}

/** "Razón social · RUC … · Domicilio", leaving out what is not configured yet. */
export function providerLine(provider: Provider | null, fallback: string): string {
  if (!provider) return fallback;
  return [provider.legalName || fallback, provider.ruc && `RUC ${provider.ruc}`, provider.address]
    .filter(Boolean)
    .join(' · ');
}
