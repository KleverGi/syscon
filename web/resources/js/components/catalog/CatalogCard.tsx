import { Link, useNavigate } from 'react-router-dom';
import cartIcon from '../../../images/catalog/cart.svg';
import { stopPreviewPurchase } from '../shared/PreviewNotice';
import { money, useShop } from '../../state';
import { QuickAddButton } from '../cart/QuickAddButton';
import type { Product } from '../../types';
import { ProductImage } from '../ProductImage';
import { isServicePlan, planInquiryUrl, planPriceSuffix } from '../../lib/servicePlans';
import '../../../css/products.css';

/** Product card of Figma "Client / Productos" (3-column catalog grid). */
export function CatalogCard({ product }: { product: Product }) {
  const url = `/producto/${product.id}`;
  const out = product.stock < 1;
  const origin = [product.category, product.brand].filter(Boolean).join(' / ');
  const navigate = useNavigate();
  const { user } = useShop();
  const plan = isServicePlan(product);
  // Like "Comprar ahora" of the product page: straight to payment with one unit; whatever is in
  // the cart stays there. Plans are quoted, so they keep the detail.
  const canBuy = !plan;
  return (
    <article className={`catalog-card${out ? ' is-out' : ''}`}>
      <Link to={url} className="catalog-card-media" tabIndex={-1} aria-hidden="true">
        <ProductImage product={product} />
      </Link>
      <div className="catalog-card-meta">
        <span>{origin}</span>
        <code>SKU: {product.sku}</code>
      </div>
      <Link className="catalog-card-title" to={url}>
        {product.name}
      </Link>
      <div className="catalog-card-foot">
        <p className={`catalog-card-stock${out ? ' is-out' : ''}`}>
          <i aria-hidden="true" />{' '}
          {isServicePlan(product) ? 'Según cobertura' : out ? 'Agotado' : 'Disponible'}
        </p>
        <strong className="catalog-card-price">
          {money(Number(product.price))}
          {planPriceSuffix(product) && <small>{planPriceSuffix(product)}</small>}
        </strong>
        <div className="catalog-card-actions">
          {canBuy ? (
            <button
              type="button"
              className="catalog-card-buy"
              disabled={out}
              aria-label={`Comprar ahora ${product.name}`}
              onClick={() =>
                stopPreviewPurchase(user) ||
                navigate('/checkout', { state: { buyNow: { product, quantity: 1 } } })
              }
            >
              Comprar ahora
            </button>
          ) : (
            <Link className="catalog-card-view" to={url}>
              Ver detalle
            </Link>
          )}
          {plan ? (
            <Link className="catalog-card-add" to={planInquiryUrl(product)}>
              Consultar
            </Link>
          ) : (
            <QuickAddButton
              product={product}
              className="catalog-card-add"
              icon={<img src={cartIcon} alt="" />}
            />
          )}
        </div>
      </div>
    </article>
  );
}
