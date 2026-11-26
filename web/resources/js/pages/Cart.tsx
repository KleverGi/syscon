import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CartLineItem } from '../components/cart/CartLineItem';
import { OrderSummary } from '../components/cart/OrderSummary';
import { PageHero, PageSection } from '../components/layout/PageHero';
import { useCartReview } from '../hooks/useCartReview';
import { useShop } from '../state';
import { Empty } from '../ui';
import type { CartLine } from '../types';
import { AccountLayout } from '../components/account/AccountLayout';
import { useAccountPath } from '../hooks/useAccountPath';

const hero = (
  <PageHero
    eyebrow="TU COMPRA"
    title="Carrito de compras"
    text="Revisa tus productos antes de continuar al pago."
  />
);

export function AccountCart() {
  return (
    <AccountLayout title="Mi carrito">
      <div className="portal-cart">
        <Cart account />
      </div>
    </AccountLayout>
  );
}

export function Cart({ account = false }: { account?: boolean }) {
  const accountPath = useAccountPath();
  const { cart, setQuantity, add, clear, user } = useShop();
  const { issues, checking, error } = useCartReview();
  const [confirmClear, setConfirmClear] = useState(false);
  // Products taken out during this visit stay listed (greyed) in their place to be put back.
  const [removed, setRemoved] = useState<CartLine[]>([]);
  const [order, setOrder] = useState<string[]>(() => cart.map((line) => line.product.id));
  useEffect(() => {
    setOrder((current) => {
      const added = cart.map((line) => line.product.id).filter((id) => !current.includes(id));
      return added.length ? [...current, ...added] : current;
    });
  }, [cart]);
  const shown = order
    .map((id) => {
      const line = cart.find((item) => item.product.id === id);
      if (line) return { line, removed: false };
      const gone = removed.find((item) => item.product.id === id);
      return gone ? { line: gone, removed: true } : null;
    })
    .filter((item): item is { line: CartLine; removed: boolean } => item !== null);
  const remove = (line: CartLine) => {
    setRemoved((current) => [
      ...current.filter((item) => item.product.id !== line.product.id),
      line,
    ]);
    setQuantity(line.product.id, 0);
  };
  const restore = (line: CartLine) => {
    setRemoved((current) => current.filter((item) => item.product.id !== line.product.id));
    add(line.product, line.quantity);
  };
  const emptyAll = () => {
    clear();
    setRemoved([]);
    setOrder([]);
    setConfirmClear(false);
  };
  const heading = account ? (
    <header className="portal-card portal-cart-heading">
      <h1>Mi carrito</h1>
      <p>Revisa tus productos antes de continuar al pago.</p>
    </header>
  ) : (
    hero
  );

  if (!shown.length)
    return (
      <>
        {heading}
        <PageSection>
          <Empty
            title="Tu carrito está vacío"
            text="Explora el catálogo y agrega los productos que necesitas."
            action={
              <Link className="button button-primary" to={accountPath('/catalogo')}>
                Ir al catálogo
              </Link>
            }
          />
        </PageSection>
      </>
    );

  return (
    <>
      {heading}
      <PageSection
        title="Productos en tu carrito"
        action={
          confirmClear ? (
            <div className="cart-clear-confirm" role="group" aria-label="Confirmar vaciado">
              <span>¿Vaciar el carrito?</span>
              <button type="button" className="link-button" onClick={emptyAll}>
                Sí, vaciar
              </button>
              <button type="button" className="link-button" onClick={() => setConfirmClear(false)}>
                Cancelar
              </button>
            </div>
          ) : cart.length ? (
            <button type="button" className="link-button" onClick={() => setConfirmClear(true)}>
              Vaciar carrito
            </button>
          ) : null
        }
      >
        <div className="cart-layout">
          <div className="cart-main">
            {error && (
              <p className="notice" role="status">
                No se pudo verificar la disponibilidad actual: {error} Se validará nuevamente al
                crear el pedido.
              </p>
            )}
            <ul className="cart-lines">
              {shown.map(({ line, removed: isRemoved }) => (
                <CartLineItem
                  key={line.product.id}
                  line={line}
                  removed={isRemoved}
                  issue={isRemoved ? undefined : issues.get(line.product.id)}
                  onQuantity={(quantity) => setQuantity(line.product.id, quantity)}
                  onRemove={() => remove(line)}
                  onRestore={() => restore(line)}
                />
              ))}
            </ul>
            <Link className="arrow-link cart-continue" to={accountPath('/catalogo')}>
              ← Seguir comprando
            </Link>
          </div>
          <aside className="cart-aside" aria-labelledby="cart-summary-title">
            <h2 id="cart-summary-title">Resumen de compra</h2>
            <OrderSummary lines={cart}>
              {!user && (
                <p className="flow-note">
                  Para confirmar el pedido necesitas iniciar sesión o crear una cuenta. Tu carrito
                  se conservará.
                </p>
              )}
              {issues.size > 0 && (
                <p className="notice error" role="alert">
                  Revisa los productos marcados antes de continuar.
                </p>
              )}
              {!cart.length ? (
                <button type="button" className="flow-button" disabled>
                  Agrega un producto para continuar
                </button>
              ) : checking ? (
                <button type="button" className="flow-button" disabled>
                  Verificando disponibilidad…
                </button>
              ) : issues.size > 0 ? (
                <button type="button" className="flow-button" disabled>
                  Continuar al checkout
                </button>
              ) : (
                <Link className="flow-button" to="/checkout">
                  {user ? 'Continuar al checkout' : 'Iniciar sesión para continuar'}
                </Link>
              )}
            </OrderSummary>
          </aside>
        </div>
      </PageSection>
    </>
  );
}
