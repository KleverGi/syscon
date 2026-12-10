import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../services/api';
import { isSuperadmin } from '../lib/auth';
import { money, useShop } from '../state';
import { useConfirmAdd } from '../components/cart/AddToCartDialog';
import { InfoRows } from '../components/cart/OrderSummary';
import { PageSection } from '../components/layout/PageHero';
import { QuantityStepper } from '../components/shared/QuantityStepper';
import { ProductShowcase } from '../components/product/ProductShowcase';
import { ProductComparison } from '../components/product/ProductComparison';
import { ProductQuestions } from '../components/product/ProductQuestions';
import { ProductReviews } from '../components/product/ProductReviews';
import { CartIcon, HeadsetIcon } from '../components/icons';
import {
  lengthVariants,
  relatedProducts,
  productSpecifications,
  productInquiryUrl,
} from '../lib/catalog';
import { isServicePlan, planInquiryUrl } from '../lib/servicePlans';
import { useData, Loading, Empty, ProductCard } from '../ui';
import '../../css/storefront.css';

export function ProductPage() {
  const { id = '' } = useParams();
  const { data, loading, error, reload } = useData(() => api.product(id), [id]);
  const catalog = useData(api.storeProducts);
  const { cart, user } = useShop();
  const navigate = useNavigate();
  const confirmAdd = useConfirmAdd();
  const [quantity, setQuantity] = useState(1);
  const buyRef = useRef<HTMLDivElement>(null);
  const [showQuickBuy, setShowQuickBuy] = useState(false);

  useEffect(() => {
    setQuantity(1);
  }, [id]);

  // "Historial": a signed-in visitor's view is remembered in their account. It is a
  // convenience, so a failure is not shown.
  const viewedId = user && data?.active ? data.id : null;
  useEffect(() => {
    if (viewedId) api.recordView(viewedId).catch(() => undefined);
  }, [viewedId]);

  const related = useMemo(
    () => (data && catalog.data ? relatedProducts(data, catalog.data) : []),
    [data, catalog.data],
  );

  const lengths = useMemo(
    () => (data && catalog.data ? lengthVariants(data, catalog.data) : []),
    [data, catalog.data],
  );
  const metersLabel = (meters: number) =>
    `${meters.toLocaleString('es-PE')} ${meters === 1 ? 'metro' : 'metros'}`;

  useEffect(() => {
    const target = buyRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setShowQuickBuy(!entry.isIntersecting), {
      threshold: 0.15,
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [data?.id]);

  if (loading)
    return (
      <div className="container page">
        <Loading />
      </div>
    );
  if (error || !data || !data.active)
    return (
      <div className="container page">
        <Empty
          title="No pudimos mostrar este producto"
          text={error || 'El producto no existe o ya no está publicado.'}
          action={
            <div className="empty-actions">
              <button type="button" className="button button-secondary" onClick={reload}>
                Reintentar
              </button>
              <Link className="button button-primary" to="/catalogo">
                Ir al catálogo
              </Link>
            </div>
          }
        />
      </div>
    );

  // Out of stock: the product left the store; a saved link explains it instead of offering it.
  if (data.stock < 1)
    return (
      <div className="container page">
        <Empty
          title="Producto no disponible por ahora"
          text={`${data.name} se agotó. Volverá a mostrarse cuando tengamos stock.`}
          action={
            <div className="empty-actions">
              <Link className="button button-secondary" to={productInquiryUrl(data)}>
                Consultar disponibilidad
              </Link>
              <Link className="button button-primary" to="/catalogo">
                Ver productos disponibles
              </Link>
            </div>
          }
        />
      </div>
    );

  const inCart = cart.find((line) => line.product.id === data.id)?.quantity ?? 0;
  const remaining = Math.max(0, data.stock - inCart);
  const units = Math.min(quantity, Math.max(1, remaining));
  const specifications = productSpecifications(data.specifications);
  const plan = isServicePlan(data);
  const inquiryUrl = plan ? planInquiryUrl(data) : productInquiryUrl(data);
  const addToCart = () => {
    confirmAdd(data, units, related);
    setQuantity(1);
  };
  // Straight to payment with the chosen quantity; checkout asks to sign in first if needed.
  // Pays only this product and quantity; whatever is in the cart stays there for later.
  const buyNow = () =>
    navigate('/checkout', { state: { buyNow: { product: data, quantity: units } } });

  return (
    <div className="product-view">
      <section className="product-hero">
        <div className="container">
          <nav className="breadcrumb" aria-label="Ruta de navegación">
            <Link to="/">Inicio</Link> <span aria-hidden="true">/</span>{' '}
            <Link to="/catalogo">Productos</Link>
            {data.category && (
              <>
                {' '}
                <span aria-hidden="true">/</span>{' '}
                <Link to={`/catalogo?categoria=${encodeURIComponent(data.category)}`}>
                  {data.category}
                </Link>
              </>
            )}{' '}
            <span aria-hidden="true">/</span> <span aria-current="page">{data.name}</span>
          </nav>
          <ProductShowcase
            product={data}
            moreInfoHref="#product-information"
            options={
              <>
                {lengths.length > 0 && (
                  <fieldset className="product-lengths">
                    <legend>
                      ¿Cuántos metros necesitas?{' '}
                      <strong>
                        {metersLabel(
                          lengths.find(({ product }) => product.id === data.id)?.meters ?? 0,
                        )}
                      </strong>
                    </legend>
                    <div className="product-lengths-options">
                      {lengths.map(({ product, meters }) => (
                        <Link
                          key={product.id}
                          to={`/producto/${product.id}`}
                          replace
                          className={`product-length${product.id === data.id ? ' is-current' : ''}${
                            product.stock < 1 ? ' is-out' : ''
                          }`}
                          aria-current={product.id === data.id ? 'true' : undefined}
                          aria-label={`${metersLabel(meters)}, ${money(Number(product.price))}${
                            product.stock < 1 ? ', agotado' : ''
                          }`}
                        >
                          <strong>{meters.toLocaleString('es-PE')} m</strong>
                          <small>{money(Number(product.price))}</small>
                        </Link>
                      ))}
                    </div>
                    <Link className="product-lengths-other" to={inquiryUrl}>
                      ¿Necesitas otra medida? Cotízala con un asesor
                    </Link>
                  </fieldset>
                )}
              </>
            }
            buy={
              <>
                <div className="product-buy" ref={buyRef}>
                  {plan ? (
                    <Link className="flow-button" to={inquiryUrl}>
                      Consultar cobertura
                    </Link>
                  ) : isSuperadmin(user) ? (
                    <p className="notice">
                      Vista de superadministrador: desde esta cuenta no se compra en la tienda.
                    </p>
                  ) : remaining > 0 ? (
                    <>
                      <QuantityStepper
                        label="Cantidad"
                        value={units}
                        max={remaining}
                        onChange={setQuantity}
                      />
                      <div className="product-buy-actions">
                        <button type="button" className="flow-button" onClick={buyNow}>
                          Comprar ahora
                        </button>
                        <button type="button" className="flow-button is-soft" onClick={addToCart}>
                          <CartIcon /> Agregar al carrito
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="notice">
                        {data.stock < 1
                          ? 'Este producto está agotado por ahora.'
                          : 'Alcanzaste la cantidad máxima disponible para este producto.'}
                      </p>
                      {inCart > 0 && (
                        <Link className="flow-button" to="/checkout">
                          Ir a pagar
                        </Link>
                      )}
                    </>
                  )}
                </div>
                {inCart > 0 && (
                  <p className="product-in-cart">
                    Tienes {inCart} {inCart === 1 ? 'unidad' : 'unidades'} en tu carrito.
                  </p>
                )}
                {!plan && (
                  <Link className="product-info-link product-consult" to={inquiryUrl}>
                    <HeadsetIcon size={16} /> Consultar este producto
                  </Link>
                )}
              </>
            }
          />
        </div>
      </section>
      <PageSection id="product-information" title="Información del producto">
        {specifications.length > 0 && (
          <section aria-label="Características técnicas">
            <h3>Características técnicas</h3>
            <table className="product-specifications">
              <caption className="visually-hidden">Características técnicas de {data.name}</caption>
              <tbody>
                {specifications.map(({ label, value, text }, index) =>
                  label ? (
                    <tr key={index}>
                      <th scope="row">{label}</th>
                      <td>{value}</td>
                    </tr>
                  ) : (
                    <tr key={index}>
                      <td colSpan={2}>{text}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </section>
        )}
        {!specifications.length && (
          <p className="product-information-empty">
            Las características técnicas todavía no están publicadas.{' '}
            <Link to={inquiryUrl}>Consulta con nuestro equipo antes de comprar.</Link>
          </p>
        )}
        <InfoRows
          rows={[
            { label: 'Marca', value: data.brand || '—' },
            { label: 'Categoría', value: data.category || '—' },
            { label: 'SKU', value: data.sku },
          ]}
        />
        <p className="flow-note">
          El precio queda fijo al confirmar tu compra; el stock se asegura cuando pagas.
        </p>
      </PageSection>
      {!plan && (
        <>
          <ProductReviews productId={data.id} />
          <ProductQuestions productId={data.id} />
        </>
      )}
      {related.length > 0 && (
        <PageSection title={data.category ? `Más en ${data.category}` : `Más de ${data.brand}`}>
          <ProductComparison product={data} alternatives={related} />
          <div className="featured-grid">
            {related.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </PageSection>
      )}
      {showQuickBuy && !plan && remaining > 0 && !isSuperadmin(user) && (
        <aside className="product-quick-buy" aria-label="Compra rápida">
          <span>
            <small>Precio por unidad</small>
            <strong>{money(Number(data.price))}</strong>
          </span>
          <button type="button" className="flow-button is-soft" onClick={addToCart}>
            <CartIcon /> Agregar
          </button>
          <button type="button" className="flow-button" onClick={buyNow}>
            Comprar ahora
          </button>
        </aside>
      )}
    </div>
  );
}
