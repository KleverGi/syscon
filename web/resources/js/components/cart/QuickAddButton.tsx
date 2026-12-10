import { useEffect, useState, type ReactNode } from 'react';
import { cartAvailability } from '../../lib/cart';
import { isSuperadmin } from '../../lib/auth';
import { useShop } from '../../state';
import type { Product } from '../../types';

/**
 * "Agregar" of the product cards: adds one unit straight to the cart, no window in between. The
 * button says "Agregado" for a moment and the header's cart updates; the details and the quantity
 * are in "Ver detalle". When the cart already holds all the stock, it says so instead.
 */
export function QuickAddButton({
  product,
  className,
  icon,
}: {
  product: Product;
  className?: string;
  icon?: ReactNode;
}) {
  const { cart, add, user } = useShop();
  const { remaining } = cartAvailability(cart, product);
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const timer = window.setTimeout(() => setAdded(false), 1800);
    return () => window.clearTimeout(timer);
  }, [added]);
  const out = product.stock < 1;
  const full = !out && remaining < 1;

  if (isSuperadmin(user)) return null; // the superadmin doesn't buy in the store

  return (
    <>
      <button
        type="button"
        className={`${className ?? ''}${added ? ' is-added' : ''}`.trim() || undefined}
        onClick={() => {
          if (remaining < 1) return;
          add(product, 1);
          setAdded(true);
        }}
        disabled={out || (full && !added)}
        aria-label={
          full && !added
            ? `${product.name}: ya tienes en tu carrito todo el stock disponible`
            : `Agregar ${product.name} al carrito`
        }
      >
        {added ? '✓ Agregado' : full ? 'En tu carrito' : <>{icon} Agregar</>}
      </button>
      <span className="visually-hidden" role="status">
        {added ? `${product.name} se agregó a tu carrito.` : ''}
      </span>
    </>
  );
}
