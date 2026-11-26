import type { ReactNode } from 'react';
import type { Product } from '../../types';
import { ProductImage } from '../ProductImage';

type Pictured = Pick<Product, 'name' | 'imageUrl' | 'category' | 'brand'>;

/** Product photo (or its category icon) next to the name and details in back-office lists. */
export function ProductCell({ product, children }: { product: Pictured; children: ReactNode }) {
  return (
    <div className="bo-product-cell">
      <span className="bo-product-thumb">
        {/* ProductImage only reads the name, photo, category and brand. */}
        <ProductImage product={product as Product} badge={false} />
      </span>
      <div>{children}</div>
    </div>
  );
}
