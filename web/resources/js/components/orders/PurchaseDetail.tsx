import { useState } from 'react';
import { Link } from 'react-router-dom';
import yapeLogo from '../../../images/payments/yape.jpg';
import mercadoPagoLogo from '../../../images/payments/mercadopago.svg';
import plinLogo from '../../../images/payments/plin.png';
import { company } from '../layout/Header';
import { ArrowLeftIcon, BoxIcon, CashIcon, CardIcon, ChevronRightIcon } from '../icons';
import { BILLABLE, OrderDocuments } from './OrderDocuments';
import { PickupCard } from './PickupCard';
import { deliveryMethodLabels } from '../../lib/delivery';
import { isPickup, shortId } from '../../lib/orders';
import { paymentMethodLabel } from '../../lib/sales';
import { money } from '../../state';
import type { Order, OrderPaidWith } from '../../types';

const day = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long' }).format(new Date(value))
    : '';

/** Headline of the purchase, in the customer's words: tone, short status and what it means. */
function headline(order: Order): { tone: 'ok' | 'wait' | 'off'; label: string; title: string } {
  const pickup = isPickup(order.delivery?.method);
  switch (order.status) {
    case 'PAID':
      return pickup
        ? { tone: 'ok', label: 'Lista para recoger', title: 'Tu compra te espera en la tienda' }
        : { tone: 'wait', label: 'Pago confirmado', title: 'Pronto prepararemos tu pedido' };
    case 'PROCESSING':
      return { tone: 'wait', label: 'En preparación', title: 'Estamos preparando tu pedido' };
    case 'SHIPPED':
      return order.delivery?.method === 'AGENCY'
        ? {
            tone: 'wait',
            label: 'Enviado',
            title: `Tu pedido va a la agencia ${order.delivery.agency ?? ''}`.trim(),
          }
        : { tone: 'wait', label: 'En camino', title: 'Tu pedido está en camino' };
    case 'DELIVERED':
      return pickup
        ? {
            tone: 'ok',
            label: 'Recogido',
            title: `Recogiste tu compra el ${day(order.pickup?.pickedUpAt)}`,
          }
        : { tone: 'ok', label: 'Entregado', title: 'Tu pedido fue entregado' };
    case 'CANCELLED':
      return { tone: 'off', label: 'Compra cancelada', title: 'Esta compra fue cancelada' };
    case 'EXPIRED':
      return { tone: 'off', label: 'Compra vencida', title: 'El plazo para pagar venció' };
    default:
      return { tone: 'wait', label: 'En proceso', title: 'Estamos revisando tu compra' };
  }
}

/** Logo (or icon) and name of how the purchase was paid. */
function paidWith(payment: OrderPaidWith) {
  const method = payment.provider === 'MANUAL' ? (payment.method ?? 'YAPE') : payment.provider;
  if (method === 'YAPE') return { logo: yapeLogo, name: 'Yape' };
  if (method === 'PLIN') return { logo: plinLogo, name: 'Plin' };
  if (method === 'MERCADOPAGO') return { logo: mercadoPagoLogo, name: 'Mercado Pago' };
  return { logo: null, name: paymentMethodLabel(method) };
}

function PaymentLogo({ payment }: { payment: OrderPaidWith }) {
  const { logo, name } = paidWith(payment);
  return (
    <span className="purchase-logo" aria-hidden="true">
      {logo ? (
        <img src={logo} alt="" />
      ) : name === 'Efectivo' ? (
        <CashIcon size={22} />
      ) : (
        <CardIcon size={22} />
      )}
    </span>
  );
}

function Thumb({ src }: { src?: string | null }) {
  return (
    <span className="purchase-thumb">
      {src ? <img src={src} alt="" loading="lazy" /> : <BoxIcon size={26} />}
    </span>
  );
}

/** "Ver detalle" of a purchase, laid out like Mercado Libre: status and actions on the left, the operation on the right. */
export function PurchaseDetail({ order, notice }: { order: Order; notice?: string }) {
  const [copied, setCopied] = useState(false);
  const head = headline(order);
  const first = order.details[0];
  const payment = order.paidWith ?? null;
  const deliveryCost = Number(order.total) - Number(order.subtotal ?? order.total);
  const pickup = isPickup(order.delivery?.method);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shortId(order.id));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="purchase container">
      <Link className="purchase-back" to="/cuenta/pedidos">
        <ArrowLeftIcon size={16} /> Mis compras
      </Link>
      {notice && (
        <p className="notice success" role="status">
          {notice}
        </p>
      )}
      <div className="purchase-grid">
        <div className="purchase-main">
          <section className="purchase-status" aria-labelledby="purchase-title">
            <div>
              <p className={`purchase-state is-${head.tone}`}>{head.label}</p>
              <h1 id="purchase-title">{head.title}</h1>
              {order.status === 'PAID' && pickup && (
                <p>
                  Recógela en nuestra tienda de {company.city.replace(/, Perú$/, '')} con tu código
                  y el DNI de quien recoge
                  {order.delivery?.contactName ? ` (${order.delivery.contactName})` : ''}.
                </p>
              )}
              {order.delivery?.method === 'AGENCY' && order.delivery.tracking && (
                <p className="purchase-tracking">
                  Número de guía o clave de envío: <strong>{order.delivery.tracking}</strong>.
                  {order.status === 'SHIPPED' &&
                    ` Recógelo en ${order.delivery.agency ?? 'la agencia'} de ${order.delivery.city ?? 'destino'} con el DNI de ${order.delivery.contactName || 'quien recoge'}; el flete se paga allí.`}
                </p>
              )}
              {['CANCELLED', 'EXPIRED'].includes(order.status) && !payment && (
                <p>No se hizo ningún cobro por esta compra.</p>
              )}
              {['CANCELLED', 'EXPIRED'].includes(order.status) && payment && (
                <p>Si se realizó un cobro, coordinaremos su devolución contigo.</p>
              )}
            </div>
            {first && <Thumb src={first.image} />}
          </section>
          {order.pickup && <PickupCard pickup={order.pickup} status={order.status} />}
          <div className="purchase-actions">
            {first && (
              <Link className="button button-primary" to={`/producto/${first.productId}`}>
                {['CANCELLED', 'EXPIRED'].includes(order.status)
                  ? 'Volver a comprar'
                  : 'Ver producto'}
              </Link>
            )}
          </div>

          <section className="purchase-card" aria-labelledby="purchase-lines">
            <h2 id="purchase-lines">Detalle de la compra</h2>
            <ul>
              {order.details.map((line) => (
                <li key={line.productId}>
                  <Link to={`/producto/${line.productId}`}>
                    <Thumb src={line.image} />
                    <span>
                      <strong>{line.name}</strong>
                      <small>
                        {line.quantity} u. | {money(Number(line.unitPrice))} c/u
                      </small>
                    </span>
                    <ChevronRightIcon size={18} />
                  </Link>
                </li>
              ))}
              {payment && (
                <li>
                  <div>
                    <PaymentLogo payment={payment} />
                    <span>
                      <strong>{money(Number(payment.amount))}</strong>
                      <small>
                        {paidWith(payment).name}
                        {payment.paidAt && ` - ${day(payment.paidAt)}`}
                      </small>
                    </span>
                  </div>
                </li>
              )}
            </ul>
          </section>

          {BILLABLE.includes(order.status) && (
            <section className="purchase-card" aria-labelledby="purchase-docs">
              <h2 id="purchase-docs">Comprobantes</h2>
              <div className="purchase-card-body">
                <OrderDocuments orderId={order.id} />
              </div>
            </section>
          )}
        </div>

        <aside className="purchase-aside" aria-labelledby="purchase-operation">
          <h2 id="purchase-operation">Detalle de la operación</h2>
          <p className="purchase-meta">
            {day(order.createdAt)} <span aria-hidden="true">|</span>{' '}
            <button type="button" className="purchase-id" onClick={copy} title="Copiar número">
              #{shortId(order.id)}
            </button>
            {copied && <small role="status"> Copiado</small>}
          </p>
          <dl className="purchase-sum">
            {order.details.map((line) => (
              <div key={line.productId}>
                <dt>
                  <span className="purchase-name">{line.name}</span>
                  <small>
                    {line.quantity} {line.quantity === 1 ? 'unidad' : 'unidades'}
                  </small>
                </dt>
                <dd>{money(Number(line.lineTotal ?? Number(line.unitPrice) * line.quantity))}</dd>
              </div>
            ))}
            <div>
              <dt>{order.delivery ? deliveryMethodLabels[order.delivery.method] : 'Entrega'}</dt>
              <dd className={deliveryCost > 0 ? undefined : 'is-free'}>
                {deliveryCost > 0 ? money(deliveryCost) : 'Gratis'}
              </dd>
            </div>
            <div className="purchase-total">
              <dt>{payment ? 'Total pagado' : 'Total'}</dt>
              <dd>{money(Number(order.total))}</dd>
            </div>
          </dl>
          {payment && (
            <div className="purchase-paid">
              <PaymentLogo payment={payment} />
              <div>
                <strong>{money(Number(payment.amount))}</strong>
                <span>{paidWith(payment).name}</span>
                {payment.reference && <small># {payment.reference.replace(/^MP-/, '')}</small>}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
