import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/backoffice/PageHeader';
import { BackToList } from '../../components/backoffice/BackToList';
import { PaymentList } from '../../components/backoffice/PaymentList';
import { PaymentDetails } from '../../components/orders/PaymentDetails';
import { Pagination } from '../../components/shared/Pagination';
import { can, permissions } from '../../lib/auth';
import { shortId } from '../../lib/orders';
import { api } from '../../services/api';
import { useShop } from '../../state';
import type { Payment } from '../../types';
import { useData, Empty, ErrorBox, Loading } from '../../ui';

/** Mercado Pago confirms its payments by itself, so the list opens on the confirmed ones. */
const DEFAULT_STATUS = 'APPROVED';
const paymentTabs = [
  { value: 'APPROVED', label: 'Confirmados' },
  { value: 'REFUND_REQUIRED', label: 'Por devolver' },
  { value: 'REJECTED', label: 'Rechazados' },
  { value: 'PENDING', label: 'En curso' },
  { value: 'CANCELLED', label: 'Anulados' },
];

/** A payment, read-only: Mercado Pago confirms them and counter sales are charged by the seller. */
function PaymentDetail({ id }: { id: string }) {
  const { user } = useShop();
  const { data, loading, error, reload } = useData<Payment>(() => api.payment(id), [id]);

  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox message={error || 'Pago no encontrado.'} retry={reload} />;

  return (
    <div className="bo-detail-grid">
      <section className="bo-card" aria-labelledby="payment-title">
        <h2 id="payment-title">Pago</h2>
        <PaymentDetails payment={data} />
        {/* Yape payments checked by hand before 01/12/2026 keep their screenshot. */}
        {data.hasProof && (
          <a
            className="payment-proof"
            href={api.paymentProofUrl(data.id)}
            target="_blank"
            rel="noreferrer"
            title="Abrir la captura en otra pestaña"
          >
            <img src={api.paymentProofUrl(data.id)} alt="Captura del pago enviada por el cliente" />
            <span>Abrir captura completa</span>
          </a>
        )}
        {can(user, permissions.ordersManage) && (
          <Link className="link-button" to={`/admin/pedidos?id=${data.orderId}`}>
            Ver pedido {shortId(data.orderId)}
          </Link>
        )}
      </section>
      <aside className="bo-card" aria-labelledby="payment-state-title">
        <h2 id="payment-state-title">Estado</h2>
        <p className="muted">
          {data.status === 'APPROVED'
            ? 'Pago confirmado.'
            : data.status === 'PENDING'
              ? 'El cliente está pagando en Mercado Pago. Se confirma solo cuando Mercado Pago lo aprueba; si no paga a tiempo, la compra vence y el pago se anula.'
              : data.status === 'CANCELLED'
                ? 'Este pago se anuló porque su pedido fue cancelado o venció.'
                : data.status === 'REJECTED'
                  ? 'Mercado Pago rechazó este pago. El cliente puede intentar de nuevo con otro medio.'
                  : data.status === 'REFUND_REQUIRED'
                    ? 'Hay un cobro que requiere devolución. Revisa el movimiento en Mercado Pago; este estado no confirma que el dinero se haya devuelto.'
                    : 'Pago registrado antes de que la tienda cobrara solo con Mercado Pago.'}
        </p>
      </aside>
    </div>
  );
}

export function PaymentsAdmin() {
  const methods = useData(api.paymentMethods);
  const [params, setParams] = useSearchParams();
  const id = params.get('id') ?? '';
  const status = params.get('estado') || DEFAULT_STATUS;
  const tabs = paymentTabs;
  const q = params.get('q') ?? '';
  const page = Number(params.get('pagina') || 1);
  const [search, setSearch] = useState(q);
  const { data, loading, refreshing, error, reload } = useData(
    () => api.adminPayments({ status, q, page }),
    [status, q, page],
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
  const pages = data ? Math.max(1, Math.ceil(data.total / data.perPage)) : 1;

  return (
    <>
      <PageHeader
        title="Pagos"
        description="Pagos de la tienda web con Mercado Pago, que se confirman solos, y cobros de las ventas en el local."
      />
      {!id && methods.error ? (
        <ErrorBox
          message={`No se pudieron consultar los medios habilitados: ${methods.error}`}
          retry={methods.reload}
        />
      ) : !id && methods.data ? (
        <details className="bo-disclosure payment-methods">
          <summary>Medios de pago habilitados</summary>
          <p className="notice">
            {methods.data.gateways.includes('MERCADOPAGO')
              ? 'Mercado Pago está habilitado para este entorno; sus pagos se confirman consultando al proveedor.'
              : 'Mercado Pago no está habilitado en este entorno.'}
            {methods.data.gateways.includes('SANDBOX') &&
              ' El simulador de pagos de prueba está habilitado; no realiza cobros reales.'}
          </p>
        </details>
      ) : null}
      {id && (
        <>
          <BackToList
            label="Volver a pagos"
            onBack={() => update({ id: '', pagina: params.get('pagina') ?? '' })}
          />
          <PaymentDetail key={id} id={id} />
        </>
      )}
      {!id && (
        <>
          <section className="bo-card" aria-labelledby="payments-count" aria-busy={refreshing}>
            {refreshing && (
              <p role="status" className="visually-hidden">
                Actualizando pagos…
              </p>
            )}
            <div className="bo-tabs payment-tabs" role="group" aria-label="Estado del pago">
              {tabs.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={status === tab.value}
                  onClick={() => update({ estado: tab.value === DEFAULT_STATUS ? '' : tab.value })}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <label className="field payment-state-select">
              Estado del pago
              <select
                value={status}
                onChange={(event) =>
                  update({
                    estado: event.target.value === DEFAULT_STATUS ? '' : event.target.value,
                  })
                }
              >
                {tabs.map((tab) => (
                  <option key={tab.value} value={tab.value}>
                    {tab.label}
                  </option>
                ))}
              </select>
            </label>
            <form className="bo-filters bo-filters-compact" onSubmit={submitSearch}>
              <label className="field">
                Buscar
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onBlur={() => search.trim() !== q && update({ q: search.trim() })}
                  placeholder="Correo, referencia o ID del pago o pedido"
                  maxLength={120}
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
                  <p id="payments-count" className="catalog-count">
                    {data.total} {data.total === 1 ? 'pago' : 'pagos'}
                  </p>
                  {data.items.length ? (
                    <PaymentList
                      payments={data.items}
                      selectedId={id}
                      onSelect={(payment) => {
                        update({ id: payment.id, pagina: params.get('pagina') ?? '' });
                        window.scrollTo({ top: 0 });
                      }}
                    />
                  ) : (
                    <Empty title="Sin pagos" text="No hay pagos que coincidan con los filtros." />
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
