import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/backoffice/PageHeader';
import { BackToList } from '../../components/backoffice/BackToList';
import { AdminOrderDetail } from '../../components/backoffice/AdminOrderDetail';
import { PickupDesk } from '../../components/backoffice/PickupDesk';
import { Pagination } from '../../components/shared/Pagination';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { BoxIcon, StoreIcon, TruckIcon } from '../../components/icons';
import { invoiceTypeLabel } from '../../lib/billing';
import { deliveryMethodLabels } from '../../lib/delivery';
import {
  formatDateTime,
  orderInboxTabs,
  orderOtherStatuses,
  orderStatusLabels,
  orderStatusLabelsFor,
  paymentStatusLabels,
  shortId,
  statusLabel,
} from '../../lib/orders';
import { api, type OrderFilters } from '../../services/api';
import { money } from '../../state';
import type { AdminOrderSummary } from '../../types';
import { useData, Empty, ErrorBox, Loading } from '../../ui';

/**
 * Sales in general, split by how each one is handed over: shipments by agency, purchases picked
 * up at the office, and sales made at the shop counter. The full order list stays one link away.
 */
type View = 'envios' | 'oficina' | 'local' | 'todos';
const views: View[] = ['envios', 'oficina', 'local', 'todos'];

/** Province shipments: prepare and dispatch, then follow them until delivered. */
const shipmentStages = [
  { key: 'alistar', label: 'Por alistar', status: 'PAID,PROCESSING' },
  { key: 'enviados', label: 'Enviados', status: 'SHIPPED' },
  { key: 'entregados', label: 'Entregados', status: 'DELIVERED' },
] as const;
/** Store pickups: waiting for the customer, past their deadline, already handed over. */
const pickupStages = [
  { key: 'pendientes', label: 'Por recoger' },
  { key: 'vencidos', label: 'Plazo vencido' },
  { key: 'entregados', label: 'Entregados' },
] as const;

export function OrdersAdmin() {
  const [params, setParams] = useSearchParams();
  const id = params.get('id') ?? '';
  const requestedView = params.get('vista') as View | null;
  // A link with only a status opens the full list.
  const view: View =
    requestedView && views.includes(requestedView)
      ? requestedView
      : params.get('estado')
        ? 'todos'
        : 'envios';
  const stage = params.get('etapa') ?? '';
  const status = params.get('estado') ?? '';
  const q = params.get('q') ?? '';
  const from = params.get('desde') ?? '';
  const to = params.get('hasta') ?? '';
  const page = Number(params.get('pagina') || 1);
  const [search, setSearch] = useState(q);

  const shipment = shipmentStages.find((item) => item.key === stage) ?? shipmentStages[0];
  const pickupStage = pickupStages.find((item) => item.key === stage) ?? pickupStages[0];
  const filters: OrderFilters =
    view === 'envios'
      ? { delivery: 'AGENCY', status: shipment.status }
      : view === 'oficina'
        ? pickupStage.key === 'entregados'
          ? { delivery: 'PICKUP', status: 'DELIVERED' }
          : { pickup: pickupStage.key === 'vencidos' ? 'overdue' : 'pending' }
        : view === 'local'
          ? { channel: 'STORE' }
          : // "Todos": every approved operation; unpaid ones are under "Otras operaciones en la web".
            { status: status || orderInboxTabs.filter(Boolean).join(',') };

  const { data, loading, error, reload } = useData(
    () => api.adminOrders({ ...filters, q, from, to, page }),
    [view, stage, status, q, from, to, page],
    // New purchases and payments confirmed meanwhile show up without reloading.
    { keepPreviousData: true, refreshEvery: 30 },
  );

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) =>
      value ? next.set(key, value) : next.delete(key),
    );
    if (!('pagina' in changes)) next.delete('pagina');
    setParams(next);
  };
  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    update({ q: search.trim() });
  };
  const open = (order: AdminOrderSummary) => {
    update({ id: order.id, pagina: params.get('pagina') ?? '' });
    window.scrollTo({ top: 0 });
  };
  const counts = data?.counts ?? {};
  const all = orderInboxTabs.reduce((sum, tab) => sum + (tab ? (counts[tab] ?? 0) : 0), 0);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.perPage)) : 1;

  const jobs: {
    view: View;
    icon: ReactNode;
    title: string;
    text: string;
    count?: number;
    unit: string;
  }[] = [
    {
      view: 'envios',
      icon: <TruckIcon size={22} />,
      title: 'Envíos',
      text: 'Compras pagadas que hay que alistar y despachar por agencia.',
      count: data?.agencyToPrepare,
      unit: 'por alistar',
    },
    {
      view: 'oficina',
      icon: <BoxIcon size={22} />,
      title: 'Recojo en oficina',
      text: 'Entrega la compra al cliente con su código de retiro y DNI.',
      count: data?.pickupPending,
      unit: 'por recoger',
    },
    {
      view: 'local',
      icon: <StoreIcon size={22} />,
      title: 'Venta en local',
      text: 'Ventas hechas en el mostrador, con su cobro y comprobante.',
      count: data?.storeSalesToday,
      unit: 'hoy',
    },
  ];

  const stages =
    view === 'envios'
      ? shipmentStages.map((item) => ({ key: item.key, label: item.label }))
      : view === 'oficina'
        ? pickupStages.map((item) => ({ key: item.key, label: item.label }))
        : [];
  const currentStage = view === 'envios' ? shipment.key : pickupStage.key;

  return (
    <>
      <PageHeader
        title="Pedidos"
        description="Todos los pedidos según cómo se entregan: envíos por agencia, compras que se recogen en la oficina y ventas en el local. Abre uno para ver su pago, comprobante e historial."
        actions={
          <Link className="button button-primary" to="/admin/venta-directa">
            Nueva venta en local
          </Link>
        }
      />
      {id && (
        <>
          <BackToList
            label="Volver a ventas"
            onBack={() => update({ id: '', pagina: params.get('pagina') ?? '' })}
          />
          <AdminOrderDetail key={id} id={id} onChanged={reload} />
        </>
      )}
      {!id && (
        <>
          <div className="orders-jobs" role="group" aria-label="Tipo de venta">
            {jobs.map((job) => (
              <button
                key={job.view}
                type="button"
                className={`orders-job is-${job.view}`}
                aria-pressed={view === job.view}
                onClick={() => update({ vista: job.view, etapa: '', estado: '' })}
              >
                <i aria-hidden="true">{job.icon}</i>
                <span>
                  <strong>{job.title}</strong>
                  <small>{job.text}</small>
                </span>
                {job.count !== undefined && (
                  <b className={job.count ? 'has-work' : undefined}>
                    {job.count}
                    <small>{job.unit}</small>
                  </b>
                )}
              </button>
            ))}
          </div>

          <p className="orders-all-link">
            {view === 'todos' ? (
              <>
                Viendo todas las operaciones: compras de la web, envíos y ventas en el local.{' '}
                <button
                  type="button"
                  className="link-button"
                  onClick={() => update({ vista: 'envios', estado: '' })}
                >
                  Volver a las ventas
                </button>
              </>
            ) : (
              <button
                type="button"
                className="link-button"
                onClick={() => update({ vista: 'todos', etapa: '' })}
              >
                Ver todas las operaciones por estado
              </button>
            )}
          </p>

          {view === 'oficina' && <PickupDesk onDelivered={reload} />}

          <section className="bo-card" aria-labelledby="orders-count">
            {view === 'todos' ? (
              <div className="bo-tabs" role="group" aria-label="Estado del pedido">
                {orderInboxTabs.map((tab) => (
                  <button
                    key={tab || 'all'}
                    type="button"
                    aria-pressed={status === tab}
                    onClick={() => update({ estado: tab })}
                  >
                    {tab ? statusLabel(orderStatusLabels, tab) : 'Todos'}
                    {data && <small>{tab ? (counts[tab] ?? 0) : all}</small>}
                  </button>
                ))}
                <label
                  className={`orders-other${orderOtherStatuses.includes(status) ? ' is-active' : ''}`}
                >
                  <span className="visually-hidden">Otras operaciones en la web</span>
                  <select
                    value={orderOtherStatuses.includes(status) ? status : ''}
                    onChange={(event) => update({ estado: event.target.value })}
                  >
                    <option value="">Otras operaciones en la web</option>
                    {orderOtherStatuses.map((other) => (
                      <option key={other} value={other}>
                        {statusLabel(orderStatusLabels, other)}
                        {data ? ` (${counts[other] ?? 0})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : view === 'local' ? null : (
              <div className="bo-tabs" role="group" aria-label="Etapa">
                {stages.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={currentStage === item.key}
                    className={
                      item.key === 'vencidos' && data?.pickupOverdue ? 'is-alert' : undefined
                    }
                    onClick={() => update({ etapa: item.key })}
                  >
                    {item.label}
                    {item.key === 'vencidos' && data && <small>{data.pickupOverdue ?? 0}</small>}
                  </button>
                ))}
              </div>
            )}
            <form className="bo-filters bo-filters-dates" onSubmit={submitSearch}>
              <label className="field">
                Buscar
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onBlur={() => search.trim() !== q && update({ q: search.trim() })}
                  placeholder="Correo, nombre, DNI/RUC o ID del pedido"
                  maxLength={120}
                />
              </label>
              <label className="field">
                Desde
                <input
                  type="date"
                  value={from}
                  max={to || undefined}
                  onChange={(event) => update({ desde: event.target.value })}
                />
              </label>
              <label className="field">
                Hasta
                <input
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(event) => update({ hasta: event.target.value })}
                />
              </label>
            </form>
            {loading ? (
              <Loading />
            ) : error ? (
              <ErrorBox message={error} retry={reload} />
            ) : (
              data && (
                <>
                  <p id="orders-count" className="catalog-count">
                    {data.total} {data.total === 1 ? 'venta' : 'ventas'}
                  </p>
                  {data.items.length ? (
                    <OrdersTable view={view} items={data.items} activeId={id} onOpen={open} />
                  ) : (
                    <Empty
                      title={
                        view === 'envios' && shipment.key === 'alistar'
                          ? 'No hay envíos por alistar'
                          : view === 'oficina' && pickupStage.key === 'pendientes'
                            ? 'No hay compras por recoger'
                            : view === 'local'
                              ? 'Sin ventas en el local'
                              : 'Sin ventas'
                      }
                      text="No hay ventas que coincidan con los filtros."
                    />
                  )}
                  <Pagination
                    page={data.page}
                    pages={pages}
                    onChange={(target) => update({ pagina: String(target) })}
                  />
                </>
              )
            )}
          </section>
        </>
      )}
    </>
  );
}

/** One table for the three views; the delivery column shows what each job needs. */
function OrdersTable({
  view,
  items,
  activeId,
  onOpen,
}: {
  view: View;
  items: AdminOrderSummary[];
  activeId: string;
  onOpen: (order: AdminOrderSummary) => void;
}) {
  const deliveryHeading =
    view === 'envios' ? 'Destino' : view === 'oficina' ? 'Código de retiro' : 'Entrega';
  return (
    <div className="table-wrap responsive-table">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Venta</th>
            <th scope="col">Cliente</th>
            <th scope="col">{deliveryHeading}</th>
            <th scope="col" className="num">
              Total
            </th>
            <th scope="col">Estado</th>
            {view === 'todos' && <th scope="col">Pago</th>}
            <th scope="col">Comprobante</th>
            <th scope="col">
              <span className="visually-hidden">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((order) => {
            const toPrepare =
              order.deliveryMethod === 'AGENCY' &&
              (order.status === 'PAID' || order.status === 'PROCESSING');
            return (
              <tr key={order.id} className={order.id === activeId ? 'bo-row-active' : undefined}>
                <td data-label="Venta">
                  <strong>#{shortId(order.id)}</strong>
                  <small>{formatDateTime(order.createdAt)}</small>
                </td>
                <td data-label="Cliente">
                  <strong>{order.billing?.name ?? order.customer.name ?? '—'}</strong>
                  <small>
                    {order.billing
                      ? `${invoiceTypeLabel(order.billing.type)} · ${order.billing.documentNumber}`
                      : order.customer.email}
                  </small>
                </td>
                <td data-label={deliveryHeading}>
                  {order.destination ? (
                    <>
                      <strong>
                        {[order.destination.city, order.destination.department]
                          .filter(Boolean)
                          .join(', ') || '—'}
                      </strong>
                      <small>
                        {[order.destination.agency, order.destination.contactName]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                      {order.tracking && <small>Guía {order.tracking}</small>}
                    </>
                  ) : order.deliveryMethod === 'PICKUP' && order.pickupUntil ? (
                    <>
                      {order.pickupCode ? (
                        <span className="orders-pickup-code" title="Código de retiro">
                          {order.pickupCode}
                        </span>
                      ) : (
                        <strong>Recojo en oficina</strong>
                      )}
                      <small className={order.pickupOverdue ? 'is-alert' : undefined}>
                        {order.status === 'PAID'
                          ? `${order.pickupOverdue ? 'Plazo vencido el ' : 'Recoger hasta '}${formatDateTime(order.pickupUntil)}`
                          : ''}
                      </small>
                    </>
                  ) : order.channel === 'STORE' ? (
                    'Venta en local'
                  ) : order.deliveryMethod ? (
                    deliveryMethodLabels[order.deliveryMethod]
                  ) : (
                    '—'
                  )}
                </td>
                <td data-label="Total" className="num">
                  {money(Number(order.total))}
                </td>
                <td data-label="Estado">
                  <StatusBadge
                    status={order.status}
                    labels={orderStatusLabelsFor(order.deliveryMethod)}
                  />
                  {order.expiresAt && <small>Vence {formatDateTime(order.expiresAt)}</small>}
                </td>
                {view === 'todos' && (
                  <td data-label="Pago">
                    {order.payment ? (
                      <StatusBadge status={order.payment.status} labels={paymentStatusLabels} />
                    ) : (
                      <span className="muted">Sin solicitar</span>
                    )}
                  </td>
                )}
                <td data-label="Comprobante">{order.invoice?.serialNumber ?? '—'}</td>
                <td data-label="Acciones" className="num">
                  <button
                    type="button"
                    className={toPrepare ? 'button button-primary orders-prepare' : 'link-button'}
                    onClick={() => onOpen(order)}
                  >
                    {toPrepare ? 'Alistar' : 'Ver'}
                    <span className="visually-hidden"> pedido {shortId(order.id)}</span>
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
