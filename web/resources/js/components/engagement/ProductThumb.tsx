import { Link } from 'react-router-dom';
import type { Product, ProductRef } from '../../types';
import { ProductImage } from '../ProductImage';

/** Small photo and name of the product a question or review is about, linking to its page. */
export function ProductThumb({ product }: { product: ProductRef }) {
  // ProductImage only reads the name, photo, category and brand for its fallback.
  const shown = { ...product, category: null, brand: null } as Product;
  return (
    <Link className="engagement-product" to={`/producto/${product.id}`}>
      <span className="engagement-product-image">
        <ProductImage product={shown} badge={false} />
      </span>
      <span>{product.name}</span>
    </Link>
  );
}
