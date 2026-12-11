import { useState, type ReactNode } from 'react';
import { deliveryCost } from '../../lib/delivery';
import { Link } from 'react-router-dom';
import { catalogParams, productSpecifications } from '../../lib/catalog';
import { isServicePlan } from '../../lib/servicePlans';
import { api } from '../../services/api';
import { money } from '../../state';
import type { Product } from '../../types';
import { useData } from '../../ui';
import { ProductImage } from '../ProductImage';
import { HeadsetIcon, ReceiptIcon, ShieldIcon, StoreIcon, TruckIcon } from '../icons';
import '../../../css/product-showcase.css';

/** Few units left: the customer sees a notice, never the number. */
const FEW_UNITS = 3;
/** Bullets shown before "Ver más". */
const BULLETS = 5;

/** "S/ 197" with the cents raised, as in the large price of the product page. */
function Price({ value, monthly }: { value: number; monthly?: boolean }) {
  const [whole, cents] = money(value).split('.');
  return (
    <p className="showcase-price">
      {whole}
      <sup>{cents ?? '00'}</sup>
      {monthly && <small> /mes</small>}
    </p>
  );
}

/**
 * The top of a product page, as the customer sees it: image, what the product is (with what to
 * know about it), and the buy box with delivery and stock. The store passes its real buttons in `buy`; the backoffice uses
 * the same component as a live preview while editing, so both always look the same.
 */
export function ProductShowcase({
  product,
  options,
  buy,
  moreInfoHref,
  headingLevel = 1,
}: {
  product: Product;
  /** Extra choices under the bullets (for example the lengths of a cable). */
  options?: ReactNode;
  /** Quantity and buttons of the buy box. */
  buy: ReactNode;
  /** Where "Ver características" goes (the full table further down the page). */
  moreInfoHref?: string;
  /** The preview inside the backoffice must not add a second page title. */
  headingLevel?: 1 | 2;
}) {
  const delivery = useData(api.deliveryOptions);
  const [allBullets, setAllBullets] = useState(false);
  const plan = isServicePlan(product);
  const specifications = productSpecifications(product.specifications);
  const bullets = allBullets ? specifications : specifications.slice(0, BULLETS);
  const hidden = specifications.length - BULLETS;
  const description = product.description?.trim();
  const out = product.stock < 1;
  const few = !out && product.stock <= FEW_UNITS;
  const Title = headingLevel === 1 ? 'h1' : 'h2';
  const pickupFree = deliveryCost('PICKUP', delivery.data) === 0;

  return (
    <div className="showcase">
      <div className="showcase-media">
        <ProductImage product={product} loading="eager" />
      </div>

      <div className="showcase-info">
        {product.brand && !plan && (
          <Link
            className="showcase-link showcase-brand-link"
            to={`/catalogo?${catalogParams.brand}=${encodeURIComponent(product.brand)}`}
          >
            Ver más productos marca {product.brand}
          </Link>
        )}
        <p className="showcase-meta">Nuevo{product.category && <span>{product.category}</span>}</p>
        <Title className="showcase-title">{product.name || 'Nombre del producto'}</Title>
        <p className="showcase-brand">
          {[product.brand && `Marca: ${product.brand}`, product.sku && `SKU ${product.sku}`]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {!plan && (out || few) && (
          <span className={`showcase-flag${out ? ' is-out' : ''}`}>
            {out ? 'AGOTADO' : '¡ÚLTIMAS UNIDADES!'}
          </span>
        )}
        <Price value={Number(product.price) || 0} monthly={plan} />
        <p className="showcase-price-note">
          {plan
            ? 'Precio mensual referencial · servicio de Ficon, empresa aliada'
            : 'Precio con IGV · boleta o factura electrónica'}
        </p>
        {options}
        {specifications.length > 0 ? (
          <section className="showcase-facts" aria-label="Lo que tienes que saber de este producto">
            <h3>Lo que tienes que saber de este producto</h3>
            <ul>
              {bullets.map((line, index) => (
                <li key={index}>{line.text}</li>
              ))}
            </ul>
            {hidden > 0 && (
              <button
                type="button"
                className="showcase-link"
                onClick={() => setAllBullets((value) => !value)}
                aria-expanded={allBullets}
              >
                {allBullets ? 'Ver menos' : `Ver ${hidden} más`}
              </button>
            )}
            {moreInfoHref && (
              <a className="showcase-link" href={moreInfoHref}>
                Ver características
              </a>
            )}
          </section>
        ) : (
          description && <p className="showcase-description">{description}</p>
        )}
      </div>

      <div className="showcase-box">
        {plan ? (
          <p className="showcase-delivery">
            <strong>Instalación coordinada</strong> en tu domicilio u oficina, según cobertura.
          </p>
        ) : (
          <div className="showcase-delivery">
            <p>
              <StoreIcon size={16} />
              <span>
                <strong className="is-free">
                  {pickupFree ? 'Retiro gratis' : 'Retiro'} en tienda
                </strong>
                {delivery.data?.pickup.address && <small>{delivery.data.pickup.address}</small>}
              </span>
            </p>
            {delivery.data?.agency?.enabled && (
              <p>
                <TruckIcon size={16} />
                <span>
                  <strong>Envío a provincia</strong>
                  <small>Por agencia; pagas el flete al recoger.</small>
                </span>
              </p>
            )}
          </div>
        )}
        {!plan && (
          <p className={`showcase-stock${out ? ' is-out' : few ? ' is-few' : ''}`}>
            {out ? 'Sin stock por ahora' : few ? '¡Últimas unidades en stock!' : 'Stock disponible'}
          </p>
        )}
        <div className="showcase-buy">{buy}</div>
        <ul className="showcase-seller">
          <li>
            Vendido por <strong>Grupo SYSCON</strong> · Juliaca
          </li>
          <li>
            <ReceiptIcon size={16} /> Boleta o factura electrónica
          </li>
          <li>
            <ShieldIcon size={16} /> Garantía según el producto: consúltanos
          </li>
          <li>
            <HeadsetIcon size={16} /> Asesoría técnica antes y después de comprar
          </li>
        </ul>
      </div>
    </div>
  );
}
