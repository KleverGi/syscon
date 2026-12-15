import { useState, type FormEvent } from 'react';
import { InfoRows } from '../cart/OrderSummary';
import { OrderLines } from '../orders/OrderLines';
import { formatDateTime, shortId } from '../../lib/orders';
import { api } from '../../services/api';
import { money } from '../../state';
import type { AdminOrder } from '../../types';
import { ErrorBox } from '../../ui';

/**
 * Store counter: the customer shows their 6-digit pickup code and the DNI of who picks up. The
 * seller finds the purchase, checks the DNI against the one registered and hands it over; the
 * platform accepts the delivery only with the right code.
 */
export function PickupDesk({ onDelivered }: { onDelivered: () => void }) {
  const [code, setCode] = useState('');
  const [order, setOrder] = useState<AdminOrder | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const reset = () => {
    setOrder(null);
    setChecked(false);
    setError('');
  };

  const find = async (event: FormEvent) => {
    event.preventDefault();
    reset();
    setDone('');
    if (!/^\d{6}$/.test(code)) {
      setError('El código de retiro tiene 6 dígitos.');
      return;
    }
    setBusy(true);
    try {
      setOrder(await api.pickupLookup(code));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const deliver = async () => {
    if (!order) return;
    setBusy(true);
    setError('');
    try {
      await api.pickUp(order.id, code);
      setDone(
        `Compra #${shortId(order.id)} entregada a ${order.delivery?.contactName ?? 'el cliente'}.`,
      );
      setCode('');
      reset();
      onDelivered();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const delivery = order?.delivery;
  return (
    <section className="bo-card pickup-desk" aria-labelledby="pickup-desk-title">
      <h2 id="pickup-desk-title">Entregar en oficina</h2>
      <p className="muted">
        Pide al cliente su código de retiro (lo ve en Mis compras) y el DNI de quien recoge.
      </p>
      <form className="pickup-desk-form" onSubmit={find}>
        <label className="field">
          Código de retiro
          <input
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            pattern="\d{6}"
            placeholder="000000"
            value={code}
            onChange={(event) => {
              setCode(event.target.value.replace(/\D/g, '').slice(0, 6));
              if (order) reset();
            }}
          />
        </label>
        <button type="submit" className="button button-primary" disabled={busy}>
          {busy && !order ? 'Buscando…' : 'Buscar compra'}
        </button>
      </form>
      {done && (
        <p className="notice success" role="status">
          {done}
        </p>
      )}
      {error && <ErrorBox message={error} />}
      {order && delivery && (
        <div className="pickup-desk-order">
          <h3 className="flow-subtitle">Compra #{shortId(order.id)}</h3>
          <InfoRows
            rows={[
              { label: 'Recoge', value: delivery.contactName ?? '—' },
              {
                label: 'DNI de quien recoge',
                value: (
                  <strong className="pickup-desk-dni">{delivery.recipientDocument ?? '—'}</strong>
                ),
              },
              { label: 'Celular', value: delivery.contactPhone ?? '—' },
              {
                label: 'Comprador',
                value: order.customer
                  ? [order.customer.name, order.customer.email].filter(Boolean).join(' · ')
                  : '—',
              },
              { label: 'Compra', value: formatDateTime(order.createdAt ?? null) },
              ...(order.pickup?.until
                ? [
                    {
                      label: 'Recoger hasta',
                      value: `${formatDateTime(order.pickup.until)}${order.pickup.overdue ? ' · plazo vencido, sigue guardada' : ''}`,
                    },
                  ]
                : []),
              { label: 'Total', value: money(Number(order.total)), tone: 'total' as const },
            ]}
          />
          <OrderLines order={order} />
          <label className="pickup-desk-check">
            <input
              type="checkbox"
              checked={checked}
              onChange={(event) => setChecked(event.target.checked)}
            />
            Verifiqué que el DNI físico coincide con {delivery.recipientDocument ?? 'el registrado'}
          </label>
          <button
            type="button"
            className="button button-primary"
            disabled={!checked || busy}
            onClick={deliver}
          >
            {busy ? 'Entregando…' : 'Entregar compra'}
          </button>
        </div>
      )}
    </section>
  );
}
