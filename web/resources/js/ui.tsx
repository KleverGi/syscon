import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { money, useShop } from './state';
import { QuickAddButton } from './components/cart/QuickAddButton';
import type { Product } from './types';
import cartAddIcon from '../images/home/cart-add.svg';
import { ProductImage } from './components/ProductImage';
import { Footer } from './components/layout/Footer';
import { Header } from './components/layout/Header';
import { PageMain } from './components/layout/PageMain';
import { isSuperadmin } from './lib/auth';
import { isServicePlan, planInquiryUrl, planPriceSuffix } from './lib/servicePlans';

export function useData<T>(
  load: () => Promise<T>,
  deps: unknown[] = [],
  options: {
    keepPreviousData?: boolean;
    /**
     * Seconds between quiet refreshes while the tab is visible (also when the tab comes back):
     * new data replaces the old without "Cargando…", and a failed refresh keeps what is shown.
     */
    refreshEvery?: number;
  } = {},
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    load()
      .then((value) => {
        if (live) setData(value);
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [...deps, retry]);
  const refreshEvery = options.refreshEvery ?? 0;
  useEffect(() => {
    if (!refreshEvery) return;
    let live = true;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      load()
        .then((value) => {
          if (live) setData(value);
        })
        .catch(() => undefined);
    };
    const timer = window.setInterval(refresh, refreshEvery * 1000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
    // The same inputs as the main load: a new filter or page restarts the refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, refreshEvery]);
  return {
    data,
    error,
    loading: loading && (!options.keepPreviousData || data === null),
    refreshing: loading && Boolean(options.keepPreviousData) && data !== null,
    reload: () => setRetry((n) => n + 1),
  };
}
export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="notice error" role="alert">
      {message}{' '}
      {retry && (
        <button type="button" className="link-button" onClick={retry}>
          Reintentar
        </button>
      )}
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <span>Cargando…</span>
      <div className="loading-skeleton" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
export function Empty({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-mark">◇</div>
      <h2>{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  );
}
/**
 * Product card from the Figma home: image with availability, category, name, price and the
 * "Ver producto" / "Agregar" actions. `compact` is the smaller variant of the catalog grid.
 */
export function ProductCard({ product, compact = false }: { product: Product; compact?: boolean }) {
  const available = product.stock > 0;
  const details = [product.brand, `SKU ${product.sku}`].filter(Boolean).join(' · ');
  const url = `/producto/${product.id}`;
  return (
    <article className={`card-product${compact ? ' is-compact' : ''}`}>
      <Link to={url} className="card-product-media" tabIndex={-1} aria-hidden="true">
        <ProductImage product={product} />
        {!available && <span className="card-product-stock out">AGOTADO</span>}
      </Link>
      {product.category && <span className="card-product-category">{product.category}</span>}
      <Link className="card-product-title" to={url}>
        {product.name}
      </Link>
      <span className="card-product-meta">{details}</span>
      <strong className="card-product-price">
        {money(Number(product.price))}
        {planPriceSuffix(product) && <small>{planPriceSuffix(product)}</small>}
      </strong>
      <div className="card-product-actions">
        <Link className="card-product-view" to={url}>
          {compact ? 'Ver' : 'Ver producto'}
        </Link>
        {isServicePlan(product) ? (
          <Link className="card-product-add" to={planInquiryUrl(product)}>
            Consultar
          </Link>
        ) : (
          <QuickAddButton
            product={product}
            className="card-product-add"
            icon={<img src={cartAddIcon} alt="" />}
          />
        )}
      </div>
    </article>
  );
}
export function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <Header />
      <PageMain className="store-main">{children}</PageMain>
      <Footer />
    </>
  );
}
/** Signed-in pages; `shopping` ones (cart, checkout, purchases) send the superadmin to the panel. */
export function RequireAuth({ children, shopping }: { children: ReactNode; shopping?: boolean }) {
  const { user, loadingUser } = useShop();
  const location = useLocation();
  if (loadingUser)
    return (
      <div className="container page">
        <Loading />
      </div>
    );
  if (shopping && isSuperadmin(user)) return <Navigate to="/admin" replace />;
  return user ? (
    children
  ) : (
    // `fromState` keeps what the page was opened with (e.g. the "Comprar ahora" product), so
    // signing in or signing up continues the same purchase instead of falling back to the cart.
    <Navigate
      to="/ingresar"
      replace
      state={{ from: location.pathname + location.search, fromState: location.state }}
    />
  );
}
