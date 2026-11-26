import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAccountPath } from '../../hooks/useAccountPath';
import { cartAvailability } from '../../lib/cart';
import { money, useShop } from '../../state';
import type { Product } from '../../types';
import { ProductImage } from '../ProductImage';
import { CheckIcon, CloseIcon } from '../icons';
import { isServicePlan } from '../../lib/servicePlans';
import { QuickAddButton } from './QuickAddButton';

type Request = { id: number; product: Product; quantity: number; related: Product[] };
type ConfirmAdd = (product: Product, quantity?: number, related?: Product[]) => void;

const Context = createContext<ConfirmAdd | null>(null);

/** Adds a product (with the quantity chosen on its page) and shows what was added. */
export function useConfirmAdd() {
  const value = useContext(Context);
  if (!value) throw new Error('AddToCartProvider missing');
  return value;
}

/**
 * "Agregar al carrito" of the product page: the quantity was already chosen there, so the product
 * goes straight into the cart and a short window confirms it with the next steps and related
 * products, instead of repeating the product's details.
 */
export function AddToCartProvider({ children }: { children: ReactNode }) {
  const { cart, add } = useShop();
  const [request, setRequest] = useState<(Request & { added: number }) | null>(null);
  const confirmAdd: ConfirmAdd = (product, quantity = 1, related = []) => {
    if (isServicePlan(product)) return;
    const { remaining } = cartAvailability(cart, product);
    const units = Math.min(Math.max(1, Math.floor(quantity)), remaining);
    if (units > 0) add(product, units);
    setRequest((current) => ({
      id: (current?.id ?? 0) + 1,
      product,
      quantity,
      related,
      added: Math.max(0, units),
    }));
  };
  return (
    <Context.Provider value={confirmAdd}>
      {children}
      {request && (
        <AddedDialog key={request.id} request={request} onClose={() => setRequest(null)} />
      )}
    </Context.Provider>
  );
}

function AddedDialog({
  request,
  onClose,
}: {
  request: Request & { added: number };
  onClose: () => void;
}) {
  const accountPath = useAccountPath();
  const dialog = useRef<HTMLDialogElement>(null);
  const { product, added, related } = request;
  const suggestions = related.filter((item) => item.stock > 0 && !isServicePlan(item)).slice(0, 3);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="add-dialog"
      aria-labelledby="add-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click on the backdrop (the dialog element itself) closes the window.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="add-dialog-card">
        <header className="add-dialog-head">
          <h2 id="add-dialog-title">
            {added > 0 ? (
              <>
                <CheckIcon size={18} /> Agregado a tu carrito
              </>
            ) : (
              'No se pudo agregar'
            )}
          </h2>
          <button type="button" className="add-dialog-close" onClick={onClose} aria-label="Cerrar">
            <CloseIcon />
          </button>
        </header>

        <div className="add-dialog-product">
          <span className="add-dialog-media">
            <ProductImage product={product} badge={false} />
          </span>
          <div>
            <h3>{product.name}</h3>
            {added > 0 ? (
              <p className="add-dialog-added">
                {added} {added === 1 ? 'unidad' : 'unidades'} ·{' '}
                <strong>{money(Number(product.price) * added)}</strong>
              </p>
            ) : (
              <p className="add-dialog-stock is-out">
                {product.stock < 1
                  ? 'Este producto está agotado por ahora.'
                  : 'Ya tienes en tu carrito todo el stock disponible.'}
              </p>
            )}
          </div>
        </div>

        {suggestions.length > 0 && (
          <section className="add-dialog-related" aria-labelledby="add-dialog-related-title">
            <h3 id="add-dialog-related-title">Productos relacionados</h3>
            <ul>
              {suggestions.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/producto/${item.id}`}
                    className="add-dialog-related-media"
                    onClick={onClose}
                  >
                    <ProductImage product={item} badge={false} />
                  </Link>
                  <Link
                    to={`/producto/${item.id}`}
                    className="add-dialog-related-name"
                    onClick={onClose}
                  >
                    {item.name}
                  </Link>
                  <strong>{money(Number(item.price))}</strong>
                  <QuickAddButton product={item} className="add-dialog-related-add" />
                </li>
              ))}
            </ul>
          </section>
        )}
        <footer className="add-dialog-actions">
          <button type="button" className="is-soft" onClick={onClose}>
            Seguir comprando
          </button>
          <Link to={accountPath('/carrito')} className="is-soft" onClick={onClose}>
            Ver carrito
          </Link>
          <Link to="/checkout" className="is-primary" onClick={onClose} autoFocus>
            Ir a pagar
          </Link>
        </footer>
      </div>
    </dialog>
  );
}
