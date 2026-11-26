import { useEffect, useMemo } from 'react';
import { reviewCart, syncCart } from '../lib/cart';
import type { CartLine } from '../types';
import { api } from '../services/api';
import { useShop } from '../state';
import { useData } from '../ui';

/**
 * Loads the current catalog, refreshes the cart snapshots and reports blocking issues. With
 * `lines` (a "buy now" purchase) it checks those instead and returns them with current prices.
 */
export function useCartReview(lines?: CartLine[]) {
  const { cart, refreshProducts } = useShop();
  const { data, loading, error, reload } = useData(api.products);
  useEffect(() => {
    if (data && !lines) refreshProducts(data);
    // Only when new catalog data arrives; refreshProducts is a new function each render.
  }, [data]);
  const reviewed = useMemo(
    () => (lines && data ? syncCart(lines, data) : (lines ?? cart)),
    [lines, cart, data],
  );
  const issues = useMemo(() => reviewCart(reviewed, data), [reviewed, data]);
  return { lines: reviewed, issues, checking: loading, error, reload };
}
