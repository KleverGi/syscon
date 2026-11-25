import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from './services/api';
import { addToCart, cartUnits, mergeCarts, setCartQuantity, syncCart } from './lib/cart';
import type { CartLine, Product, User } from './types';

type State = {
  user: User | null;
  loadingUser: boolean;
  reloadUser: () => Promise<void>;
  logout: () => Promise<void>;
  cart: CartLine[];
  add: (product: Product, quantity?: number) => void;
  setQuantity: (id: string, quantity: number) => void;
  clear: () => void;
  refreshProducts: (products: Product[]) => void;
  count: number;
};
const Context = createContext<State | null>(null);
/**
 * Each account keeps its own cart in this browser; a visitor without a session has the guest
 * cart. Signing out shows an empty cart, so the next person never sees someone else's products.
 */
const key = 'syscon.cart.v1';
const storageKey = (owner: string | null) => (owner ? `${key}.${owner}` : key);
function readCart(owner: string | null = null): CartLine[] {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(owner)) ?? '[]');
    return Array.isArray(value)
      ? value.filter(
          (line) => line?.product?.id && Number.isInteger(line.quantity) && line.quantity > 0,
        )
      : [];
  } catch {
    return [];
  }
}
export function StateProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  // The cart and whose it is change together, so it is never saved under the wrong account.
  const [stored, setStored] = useState<{ owner: string | null; lines: CartLine[] }>(() => ({
    owner: null,
    lines: readCart(),
  }));
  const cart = stored.lines;
  const setCart = (update: (lines: CartLine[]) => CartLine[]) =>
    setStored((current) => ({ ...current, lines: update(current.lines) }));
  const reloadUser = async () => {
    try {
      setUser(await api.me());
    } catch {
      setUser(null);
    } finally {
      setLoadingUser(false);
    }
  };
  useEffect(() => {
    void reloadUser();
  }, []);
  useEffect(() => {
    localStorage.setItem(storageKey(stored.owner), JSON.stringify(stored.lines));
  }, [stored]);
  // Signing in: the account's saved cart plus what was added as a visitor. Signing out: empty.
  const owner = user?.id ?? null;
  useEffect(() => {
    if (loadingUser) return;
    setStored((current) => {
      if (current.owner === owner) return current;
      if (!owner) return { owner: null, lines: [] };
      const guest = current.owner === null ? current.lines : [];
      if (guest.length) localStorage.removeItem(storageKey(null));
      return { owner, lines: mergeCarts(readCart(owner), guest) };
    });
  }, [owner, loadingUser]);
  const add = (product: Product, quantity = 1) =>
    setCart((current) => addToCart(current, product, quantity));
  const setQuantity = (id: string, quantity: number) =>
    setCart((current) => setCartQuantity(current, id, quantity));
  const clear = () => setCart(() => []);
  const refreshProducts = (products: Product[]) =>
    setCart((current) => syncCart(current, products));
  const logout = async () => {
    await api.logout();
    setUser(null);
  };
  const value = useMemo(
    () => ({
      user,
      loadingUser,
      reloadUser,
      logout,
      cart,
      add,
      setQuantity,
      clear,
      refreshProducts,
      count: cartUnits(cart),
    }),
    [user, loadingUser, cart],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useShop() {
  const value = useContext(Context);
  if (!value) throw new Error('StateProvider missing');
  return value;
}
export const money = (amount: number) =>
  new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(amount);
