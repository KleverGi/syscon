import { formatDateTime } from '../../lib/orders';
import type { OrderPickup } from '../../types';

/** "482 913": two groups read more easily at the store counter. */
const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** Store pickup of a paid purchase: the code to show at the counter, the deadline, or when it was picked up. */
export function PickupCard({ pickup, status }: { pickup: OrderPickup; status: string }) {
  if (status === 'DELIVERED' && pickup.pickedUpAt)
    return (
      <div className="pickup-card is-done" role="status">
        <strong>Recogido</strong>
        <span>Entregado en tienda el {formatDateTime(pickup.pickedUpAt)}.</span>
      </div>
    );
  if (status !== 'PAID' || !pickup.code) return null;
  return (
    <div className={`pickup-card${pickup.overdue ? ' is-overdue' : ''}`}>
      <span className="pickup-card-label">Código de retiro</span>
      <strong className="pickup-card-code" aria-label={`Código ${pickup.code.split('').join(' ')}`}>
        {spaced(pickup.code)}
      </strong>
      <p>
        Muéstralo en la tienda junto con el DNI de quien recoge. No lo compartas: con él se entrega
        tu compra.
      </p>
      {pickup.until && (
        <p className="pickup-card-until">
          {pickup.overdue
            ? `La fecha sugerida para recoger fue el ${formatDateTime(pickup.until)}. Tu compra sigue guardada: recógela cuando puedas con este código.`
            : `Recógela hasta el ${formatDateTime(pickup.until)}`}
        </p>
      )}
    </div>
  );
}
