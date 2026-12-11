import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../services/api';
import { isSuperadmin } from '../lib/auth';
import { money, useShop } from '../state';
import { useConfirmAdd } from '../components/cart/AddToCartDialog';
import { PageSection } from '../components/layout/PageHero';
import { QuantityStepper } from '../components/shared/QuantityStepper';
import { ProductShowcase } from '../components/product/ProductShowcase';
import { ProductReviews } from '../components/product/ProductReviews';
import { CartIcon, ChevronRightIcon, HeadsetIcon } from '../components/icons';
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
  const [shared, setShared] = useState(false);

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
  // Products from other categories, so the customer keeps browsing past the related ones.
  const others = useMemo(() => {
    if (!data || !catalog.data) return [];
    const shown = new Set([data.id, ...related.map(({ id }) => id)]);
    return catalog.data
      .filter(
        (other) => !shown.has(other.id) && other.stock > 0 && other.category !== data.category,
      )
      .slice(0, 4);
  }, [data, catalog.data, related]);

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
  // Shares the product page (phones open their share sheet; elsewhere the link is copied).
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: data.name, url });
      else {
        await navigator.clipboard.writeText(url);
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      }
    } catch {
      // The customer closed the share sheet: nothing to do.
    }
  };
  const buyNow = () =>
    navigate('/checkout', { state: { buyNow: { product: data, quantity: units } } });

  return (
    <div className="product-view">
      <section className="product-hero">
        <div className="container">
          <div className="product-topbar">
            <nav className="product-trail" aria-label="Ruta de navegación">
              <button
                type="button"
                className="product-back"
                onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/catalogo'))}
              >
                Volver
              </button>
              <span className="product-trail-sep" aria-hidden="true">
                |
              </span>
              <Link to="/categorias">Categorías</Link>
              {data.category && (
                <>
                  <ChevronRightIcon size={14} />
                  <Link to={`/catalogo?categoria=${encodeURIComponent(data.category)}`}>
                    {data.category}
                  </Link>
                </>
              )}
            </nav>
            <button type="button" className="product-share" onClick={share}>
              {shared ? 'Enlace copiado' : 'Compartir'}
            </button>
          </div>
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
      <PageSection id="product-information" title="Características del producto">
        <div className="product-features">
          <section aria-labelledby="features-general">
            <h3 id="features-general">Características generales</h3>
            <table className="product-specifications">
              <tbody>
                <tr>
                  <th scope="row">Marca</th>
                  <td>{data.brand || '—'}</td>
                </tr>
                <tr>
                  <th scope="row">Categoría</th>
                  <td>{data.category || '—'}</td>
                </tr>
                <tr>
                  <th scope="row">Código (SKU)</th>
                  <td>{data.sku}</td>
                </tr>
                <tr>
                  <th scope="row">Condición</th>
                  <td>Nuevo</td>
                </tr>
              </tbody>
            </table>
          </section>
          <section aria-labelledby="features-specs">
            <h3 id="features-specs">Especificaciones</h3>
            {specifications.length > 0 ? (
              <table className="product-specifications">
                <caption className="visually-hidden">
                  Características técnicas de {data.name}
                </caption>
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
            ) : (
              <p className="product-information-empty">
                Las características técnicas todavía no están publicadas.{' '}
                <Link to={inquiryUrl}>Consulta con nuestro equipo antes de comprar.</Link>
              </p>
            )}
          </section>
        </div>
        {data.description?.trim() && specifications.length > 0 && (
          <section className="product-about" aria-labelledby="product-about">
            <h3 id="product-about">Descripción</h3>
            <p>{data.description}</p>
          </section>
        )}
      </PageSection>
      {related.length > 0 && (
        <PageSection title="Productos relacionados">
          <div className="featured-grid">
            {related.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </PageSection>
      )}
      {others.length > 0 && (
        <PageSection title="Otros productos que te pueden interesar">
          <div className="featured-grid">
            {others.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </PageSection>
      )}
      {!plan && <ProductReviews productId={data.id} />}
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
