import { Link, Navigate } from 'react-router-dom';
import { AccountLayout } from '../components/account/AccountLayout';
import {
  ArrowRightIcon,
  BoxIcon,
  HeadsetIcon,
  ReceiptIcon,
  TagIcon,
  TruckIcon,
} from '../components/icons';
import { OrderTimeline } from '../components/orders/OrderTimeline';
import { OrdersTable } from '../components/orders/OrdersTable';
import { StatusBadge } from '../components/shared/StatusBadge';
import { canUseBackoffice, displayName } from '../lib/auth';
import { accountSummary, orderStatusLabelsFor, shortId } from '../lib/orders';
import { deliveryMethodLabels } from '../lib/delivery';
import { paymentMethodLabel } from '../lib/sales';
import { api } from '../services/api';
import { money, useShop } from '../state';
import type { Order } from '../types';
import { useData, ErrorBox, Loading, Empty } from '../ui';
import '../../css/account.css';

const units = (order: Order) => order.details.reduce((sum, line) => sum + line.quantity, 0);

/** "Mi cuenta": customers go straight to their orders; staff see the summary of their purchases. */
export function Account() {
  const { user } = useShop();
  return user && !canUseBackoffice(user) ? (
    <Navigate to="/cuenta/pedidos" replace />
  ) : (
    <AccountSummary />
  );
}

function AccountSummary() {
  const { user } = useShop();
  const orders = useData(api.orders);
  const summary = accountSummary(orders.data ?? []);
  const current = summary.current;
  const firstName = user?.firstName?.trim() || (user ? displayName(user) : '');

  return (
    <AccountLayout title="Resumen">
      <section className="portal-welcome" aria-labelledby="portal-welcome-title">
        <div>
          <h1 id="portal-welcome-title">¡Hola de nuevo, {firstName}!</h1>
          <p>
            Gestiona tus pedidos activos, revisa tus compras y sigue el estado de cada entrega desde
            un solo lugar.
          </p>
          {summary.readyToPickUp > 0 && (
            <p className="portal-callout">
              <ReceiptIcon size={18} />
              <span>
                Tienes <strong>{summary.readyToPickUp}</strong>{' '}
                {summary.readyToPickUp === 1 ? 'compra lista' : 'compras listas'} para recoger en
                nuestra oficina.
              </span>
            </p>
          )}
        </div>
      </section>

      {!orders.loading && !orders.error && summary.count > 0 && (
        <ul className="portal-kpis">
          <li>
            <span>
              <span className="portal-kpi-label">Pedidos realizados</span>
              <strong>{summary.count}</strong>
              <small>Historial acumulado</small>
            </span>
            <i className="is-blue">
              <BoxIcon size={20} />
            </i>
          </li>
          <li>
            <span>
              <span className="portal-kpi-label">
                En proceso <em>ACTIVOS</em>
              </span>
              <strong className="is-teal">{summary.active}</strong>
              <small>Pedidos sin entregar</small>
            </span>
            <i className="is-sky">
              <TruckIcon size={20} />
            </i>
          </li>
          <li>
            <span>
              <span className="portal-kpi-label">Compras totales</span>
              <strong>{money(summary.spent)}</strong>
              <small>Pedidos con pago confirmado</small>
            </span>
            <i className="is-green">
              <ReceiptIcon size={20} />
            </i>
          </li>
          <li>
            <span>
              <span className="portal-kpi-label">Por recoger</span>
              <strong>{summary.readyToPickUp}</strong>
              <small>Listas en nuestra oficina</small>
            </span>
            <i className="is-red">
              <TagIcon size={20} />
            </i>
          </li>
        </ul>
      )}

      {orders.loading ? (
        <Loading />
      ) : orders.error ? (
        <ErrorBox message={orders.error} retry={orders.reload} />
      ) : !orders.data?.length ? (
        <section className="portal-card">
          <Empty
            title="Aún no tienes pedidos"
            text="Cuando completes una compra aparecerá aquí."
            action={
              <Link className="button button-primary" to="/catalogo">
                Explorar productos
              </Link>
            }
          />
        </section>
      ) : (
        <>
          {current && (
            <section className="portal-card portal-current" aria-labelledby="portal-current-title">
              <div className="portal-card-head">
                <div>
                  <h2 id="portal-current-title">Tu pedido más reciente en curso</h2>
                  <p>
                    Pedido #{shortId(current.id)} •{' '}
                    {current.delivery
                      ? deliveryMethodLabels[current.delivery.method]
                      : 'Entrega coordinada con un asesor SYSCON'}
                  </p>
                </div>
                <StatusBadge
                  status={current.status}
                  labels={orderStatusLabelsFor(current.delivery?.method)}
                />
              </div>
              <dl className="portal-order-facts">
                <div>
                  <dt>Código de orden</dt>
                  <dd className="portal-code">#{shortId(current.id)}</dd>
                </div>
                <div>
                  <dt>Monto total</dt>
                  <dd className="is-money">{money(Number(current.total))}</dd>
                </div>
                <div>
                  <dt>Método de pago</dt>
                  <dd>
                    {current.paymentMethods?.length
                      ? current.paymentMethods.map(paymentMethodLabel).join(', ')
                      : 'Por confirmar'}
                  </dd>
                </div>
                <div>
                  <dt>Unidades</dt>
                  <dd>{units(current)}</dd>
                </div>
              </dl>
              <p className="portal-items-title">
                ÍTEMS INCLUIDOS ({current.details.length}{' '}
                {current.details.length === 1 ? 'ÍTEM' : 'ÍTEMS'}, {units(current)} UNIDADES)
              </p>
              <ul className="portal-items">
                {current.details.map((line) => (
                  <li key={line.productId}>
                    <strong>{line.name}</strong>
                    Cant: {line.quantity} • {money(Number(line.unitPrice) * line.quantity)} • SKU:{' '}
                    {line.sku}
                  </li>
                ))}
              </ul>
              <OrderTimeline status={current.status} method={current.delivery?.method} />
              <div className="portal-actions">
                <Link className="portal-btn is-soft" to="/cuenta/soporte">
                  <HeadsetIcon size={16} /> Consultar a soporte
                </Link>
                <Link className="portal-btn" to={`/pedido/${current.id}`}>
                  Ver detalle completo <ArrowRightIcon size={16} />
                </Link>
              </div>
            </section>
          )}
          <section className="portal-card" aria-labelledby="portal-history-title">
            <div className="portal-card-head">
              <div>
                <h2 id="portal-history-title">Historial de pedidos recientes</h2>
                <p>Consulta el estado de tus adquisiciones</p>
              </div>
              <Link className="portal-link" to="/cuenta/pedidos">
                Ver todos ({orders.data.length}) ›
              </Link>
            </div>
            <OrdersTable orders={orders.data.slice(0, 5)} />
          </section>
        </>
      )}
    </AccountLayout>
  );
}
