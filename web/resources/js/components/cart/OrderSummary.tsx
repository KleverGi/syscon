import type { ReactNode } from 'react';
import { cartTotal, cartUnits } from '../../lib/cart';
import { money } from '../../state';
import type { CartLine } from '../../types';

/** Label / value rows of the Figma summaries (cart, checkout, confirmation, product specs). */
export function InfoRows({
  rows,
}: {
  rows: { label: ReactNode; value: ReactNode; tone?: 'success' | 'total' }[];
}) {
  return (
    <dl className="info-rows">
      {rows.map((row, index) => (
        <div key={index} className={row.tone ? `is-${row.tone}` : undefined}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Totals shared by the cart and the checkout; the backend confirms the final amount.
 * `shipping`: omitted in the cart, null when no confirmed cost is available, otherwise the cost.
 */
export function OrderSummary({
  lines,
  totalLabel = 'Total',
  shipping,
  children,
}: {
  lines: CartLine[];
  totalLabel?: string;
  shipping?: number | null;
  children?: ReactNode;
}) {
  const units = cartUnits(lines);
  const subtotal = cartTotal(lines);
  const total = subtotal + (shipping ?? 0);
  const shippingLabel =
    shipping === undefined
      ? 'Se elige en el checkout'
      : shipping === null
        ? 'Por confirmar'
        : shipping === 0
          ? 'Gratis'
          : money(shipping);
  return (
    <div className="order-summary">
      <InfoRows
        rows={[
          {
            label: `Subtotal (${units} ${units === 1 ? 'unidad' : 'unidades'})`,
            value: money(subtotal),
          },
          { label: 'Envío', value: shippingLabel },
          {
            label: shipping === undefined ? 'Productos, sin envío' : totalLabel,
            value: shipping === null ? 'Por confirmar' : money(total),
            tone: 'total',
          },
        ]}
      />
      <p className="order-summary-note">
        El precio queda fijo al confirmar tu compra; el stock se asegura cuando pagas.
      </p>
      {children}
    </div>
  );
}
