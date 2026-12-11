import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { InfoRows } from '../components/cart/OrderSummary';
import { PageHero, PageSection } from '../components/layout/PageHero';
import { BILLABLE, OrderDocuments } from '../components/orders/OrderDocuments';
import { OrderLines } from '../components/orders/OrderLines';
import { OrderTimeline } from '../components/orders/OrderTimeline';
import { PickupCard } from '../components/orders/PickupCard';
import { PurchaseDetail } from '../components/orders/PurchaseDetail';
import { PaymentDetails } from '../components/orders/PaymentDetails';
import { ProofForm } from '../components/orders/ProofForm';
import type { ManualMethod } from '../lib/sales';
import { StatusBadge } from '../components/shared/StatusBadge';
import { billingRows } from '../lib/billing';
import { deliveryRows, forgetCheckoutAttempt, takeCartToEmpty } from '../lib/delivery';
import {
  customerOrderHint,
  formatDateTime,
  orderStatusLabelsFor,
  shortId,
  statusLabel,
} from '../lib/orders';
import { api } from '../services/api';
import { REVIEWABLE_STATUSES } from '../lib/engagement';
import { gatewayReturnNotice, onlineGateway, type OnlineGateway } from '../lib/sales';
import { money, useShop } from '../state';
import type { Payment } from '../types';
import { useData, ErrorBox, Loading } from '../ui';

const nextSteps = [
  {
    title: '1. Confirmación del pago',
    text: 'Mercado Pago confirma tu pago con tarjeta o Yape al instante.',
  },
  {
    title: '2. Preparación del pedido',
    text: 'Con el pago confirmado, nuestro equipo alista tu pedido y coordina la entrega.',
  },
  { title: '3. Seguimiento', text: 'Podrás revisar el estado desde Mi cuenta.' },
];

export function OrderPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const isNew = params.get('nuevo') === '1';
  const fromGateway = params.get('pago') === 'retorno';
  const { data, error, loading, reload } = useData(() => api.order(id), [id]);
  // Not paid yet: a purchase to pay (while loading, a just-created one counts as unpaid).
  const unpaid = data ? data.status === 'PAYMENT_PENDING' : isNew;
  // The method picked at checkout preselects the proof form.
  const chosenMethod = (location.state as { method?: ManualMethod } | null)?.method;
  // The payment opened at checkout, if any, to show its details.
  const [payment] = useState<Payment | null>(
    (location.state as { payment?: Payment | null } | null)?.payment ?? null,
  );
  const [payError, setPayError] = useState('');
  const [busy, setBusy] = useState(false);
  const methods = useData(api.paymentMethods);
  const [returned, setReturned] = useState<ReturnType<typeof gatewayReturnNotice> | null>(null);
  const { clear } = useShop();
  // Paid after Mercado Pago's page: now the cart of that purchase is emptied.
  useEffect(() => {
    if (data && data.status !== 'PAYMENT_PENDING' && takeCartToEmpty(id)) {
      clear();
      forgetCheckoutAttempt();
    }
  }, [data, id, clear]);

  // Back from the gateway: success is shown only once the backend reports the order as paid.
  useEffect(() => {
    if (!fromGateway) return;
    let live = true;
    (async () => {
      let status: string | null = null;
      for (let i = 0; i < 6 && live; i++) {
        status = (await api.order(id).catch(() => null))?.status ?? null;
        if (status && status !== 'PAYMENT_PENDING') break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      if (live) {
        setReturned(gatewayReturnNotice(status));
        reload();
      }
    })();
    return () => {
      live = false;
    };
  }, [fromGateway, id]);

  const gateway = onlineGateway(methods.data?.gateways);
  const yapeKey = methods.data?.gateways.includes('YAPE')
    ? (methods.data.mercadoPagoPublicKey ?? null)
    : null;

  const payOnline = async (provider: OnlineGateway) => {
    setBusy(true);
    setPayError('');
    try {
      const attempt = await api.createPayment(id, provider);
      if (!attempt.paymentUrl) throw new Error('La pasarela no devolvió la página de pago.');
      window.location.assign(attempt.paymentUrl);
    } catch (e) {
      setPayError((e as Error).message);
      setBusy(false);
    }
  };

  // Not paid (and not still confirming a return from Mercado Pago): there is no "purchase to pay"
  // page; the checkout, with the cart and the summary, is where the customer pays.
  if (data?.status === 'PAYMENT_PENDING' && (!fromGateway || returned))
    return <Navigate to="/checkout" replace />;

  // Paid, delivered, cancelled or expired: the purchase detail ("Ver detalle" of Mis compras).
  if (
    data &&
    !['PAYMENT_PENDING', 'PAYMENT_REVIEW'].includes(data.status) &&
    (!fromGateway || returned)
  )
    return (
      <PurchaseDetail
        order={data}
        notice={returned?.text ?? (isNew ? '¡Listo! Tu pago fue aprobado.' : undefined)}
      />
    );

  return (
    <>
      {/* Until the payment is confirmed this is a purchase to pay, not an order yet. */}
      {unpaid ? (
        <PageHero
          large={isNew}
          eyebrow="COMPRA POR PAGAR"
          title="Completa tu pago"
          text="Tu compra se convierte en pedido cuando se confirma el pago. Los productos no quedan reservados: se asignan a quien paga primero."
        >
          <p className="page-hero-order">Compra #{shortId(id)}</p>
        </PageHero>
      ) : data?.status === 'PAYMENT_REVIEW' ? (
        <PageHero
          eyebrow="PAGO EN VERIFICACIÓN"
          title="Estamos verificando tu pago"
          text="Tus productos están apartados. Cuando confirmemos el pago, tu compra pasará a ser un pedido."
        >
          <p className="page-hero-order">Compra #{shortId(id)}</p>
        </PageHero>
      ) : (
        <PageHero
          eyebrow="MI PEDIDO"
          title={`Pedido ${shortId(id)}`}
          text="Estado, productos y pago de tu pedido."
        />
      )}
      {loading ? (
        <PageSection>
          <Loading />
        </PageSection>
      ) : error ? (
        <PageSection>
          <ErrorBox message={error} retry={reload} />
        </PageSection>
      ) : (
        data && (
          <>
            <PageSection title="Resumen de la compra">
              <p className="notice" role="status">
                {customerOrderHint(data.status, data.delivery?.method)}
              </p>
              <OrderTimeline status={data.status} method={data.delivery?.method} />
              {data.pickup && <PickupCard pickup={data.pickup} status={data.status} />}
              <div className="order-info">
                <InfoRows
                  rows={[
                    {
                      label: 'Estado',
                      value: (
                        <StatusBadge
                          status={data.status}
                          labels={orderStatusLabelsFor(data.delivery?.method)}
                        />
                      ),
                    },
                    { label: 'Total', value: money(Number(data.total)) },
                    ...deliveryRows(data.delivery),
                    ...billingRows(data.billing),
                  ]}
                />
              </div>
              <h3 className="flow-subtitle">Productos</h3>
              <OrderLines order={data} />
            </PageSection>
            {BILLABLE.includes(data.status) && (
              <PageSection title="Comprobantes">
                <OrderDocuments orderId={data.id} />
              </PageSection>
            )}
            {REVIEWABLE_STATUSES.includes(data.status) && (
              <PageSection title="Opina sobre tus productos">
                <p className="flow-note">
                  {data.details.length === 1
                    ? `¿Qué te pareció ${data.details[0].name}? Tu opinión ayuda a otros clientes a elegir.`
                    : 'Califica los productos de esta compra. Tu opinión ayuda a otros clientes a elegir.'}
                </p>
                <Link className="flow-button" to="/cuenta/opiniones">
                  Opinar sobre {data.details.length === 1 ? 'el producto' : 'los productos'}
                </Link>
              </PageSection>
            )}
            <PageSection title={isNew ? '¿Qué sigue ahora?' : 'Pago'} soft>
              {isNew && (
                <ol className="flow-steps">
                  {nextSteps.map((step) => (
                    <li key={step.title}>
                      <strong>{step.title}</strong>
                      {step.text}
                    </li>
                  ))}
                </ol>
              )}
              {returned && (
                <p
                  className={`notice ${returned.tone === 'success' ? 'success' : ''}`}
                  role="status"
                >
                  {returned.text}
                </p>
              )}
              {fromGateway && !returned && <p className="flow-note">Confirmando tu pago…</p>}
              {payment && !data.manualPayment && <PaymentDetails payment={payment} />}
              {data.status === 'PAYMENT_PENDING' ? (
                <>
                  {/* Warn before the customer pays for something someone else already bought. */}
                  {data.unavailable && data.unavailable.length > 0 && (
                    <p className="notice error" role="alert">
                      No pagues todavía: ya no hay stock suficiente de {data.unavailable.join(', ')}
                      . Actualiza tu carrito y vuelve a comprar.
                    </p>
                  )}
                  {data.manualPayment ? (
                    <>
                      {data.manualPayment.reviewNote && (
                        <p className="notice error" role="alert">
                          No pudimos verificar tu pago: {data.manualPayment.reviewNote}. Revisa los
                          datos y envía tu comprobante otra vez.
                        </p>
                      )}
                      {data.manualPayment.instructions ? (
                        <div className="payment-instructions">
                          <strong>Cómo pagar</strong>
                          <p>{data.manualPayment.instructions}</p>
                        </div>
                      ) : (
                        <p className="flow-note">
                          <Link to="/contacto">Escríbenos</Link> para recibir los datos de pago por
                          Yape.
                        </p>
                      )}
                      <p className="flow-note">
                        Paga el total de <strong>{money(Number(data.manualPayment.amount))}</strong>{' '}
                        y envía tu comprobante.
                        {data.expiresAt &&
                          ` Si no lo envías antes del ${formatDateTime(data.expiresAt)}, la compra vence.`}
                      </p>
                      {!data.unavailable?.length && (
                        <ProofForm
                          payment={data.manualPayment}
                          onSent={reload}
                          initialMethod={chosenMethod}
                        />
                      )}
                    </>
                  ) : (
                    <p className="flow-note">
                      {gateway
                        ? 'Paga en línea para confirmar tu pedido.'
                        : 'El pago en línea no está disponible en este momento; intenta en unos minutos.'}
                      {
                        ' Los productos no quedan reservados: se descuentan del stock cuando se confirma tu pago, así que paga cuanto antes.'
                      }
                      {data.expiresAt &&
                        ` Si no pagas antes del ${formatDateTime(data.expiresAt)}, el pedido vence.`}
                    </p>
                  )}
                  {payError && <ErrorBox message={payError} />}
                  {gateway && !data.unavailable?.length && (
                    <button
                      type="button"
                      className={`flow-button${data.manualPayment || yapeKey ? ' is-secondary' : ''}`}
                      disabled={busy}
                      onClick={() => payOnline(gateway.provider)}
                    >
                      {busy
                        ? 'Redirigiendo…'
                        : data.manualPayment
                          ? 'Prefiero pagar con Mercado Pago'
                          : yapeKey && gateway.provider === 'MERCADOPAGO'
                            ? 'Pagar con tarjeta (Mercado Pago)'
                            : gateway.label}
                    </button>
                  )}
                </>
              ) : data.status === 'PAYMENT_REVIEW' && data.manualPayment ? (
                <>
                  <p className="notice" role="status">
                    Recibimos tu comprobante y apartamos tus productos. Estamos verificando tu pago;
                    cuando lo confirmemos, tu compra pasará a ser un pedido y te avisaremos por
                    correo.
                  </p>
                  <PaymentDetails payment={data.manualPayment} />
                </>
              ) : (
                !payment && (
                  <p className="flow-note">
                    Estado del pedido:{' '}
                    <strong>
                      {statusLabel(orderStatusLabelsFor(data.delivery?.method), data.status)}
                    </strong>
                    .
                  </p>
                )
              )}
              <Link className="flow-button is-secondary" to="/cuenta/pedidos">
                Ver mis compras
              </Link>
              <Link
                className="link-button"
                to={`/cuenta/soporte?${new URLSearchParams({ pedido: data.id })}#formulario`}
              >
                Consultar sobre este pedido
              </Link>
            </PageSection>
          </>
        )
      )}
    </>
  );
}
