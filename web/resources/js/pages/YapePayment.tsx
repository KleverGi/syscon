import { useEffect } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { YapePay } from '../components/orders/YapePay';
import { api } from '../services/api';
import { money } from '../state';
import { ErrorBox, Loading, useData } from '../ui';

const shortId = (id: string) => id.slice(0, 8).toUpperCase();
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

/**
 * The screen after "Pagar y finalizar" with Yape: only the phone and the approval code, for a
 * purchase still waiting for payment. Once Yape approves it, the purchase page shows the order.
 */
export function YapePayment() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const order = useData(() => api.order(id), [id]);
  const methods = useData(api.paymentMethods);
  const publicKey = methods.data?.gateways.includes('YAPE')
    ? (methods.data.mercadoPagoPublicKey ?? null)
    : null;
  const pending = order.data?.status === 'PAYMENT_PENDING';

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  if (order.loading || methods.loading) return <Loading />;
  if (order.error) return <ErrorBox message={order.error} retry={order.reload} />;
  // Already paid, expired or cancelled, or Yape is not offered: the purchase page explains it.
  if (!order.data || !pending || !publicKey) return <Navigate to={`/pedido/${id}`} replace />;

  return (
    <div className="container yape-page">
      <p className="yape-order">
        Compra #{shortId(id)} · Total <strong>{money(Number(order.data.total))}</strong>
        {order.data.expiresAt && <> · Paga antes de las {time(order.data.expiresAt)}</>}
      </p>
      {order.data.unavailable && order.data.unavailable.length > 0 ? (
        <p className="notice error" role="alert">
          Ya no hay stock suficiente de {order.data.unavailable.join(', ')}. No pagues: actualiza tu
          carrito y vuelve a comprar.
        </p>
      ) : (
        <div className="yape-card">
          <YapePay
            orderId={id}
            publicKey={publicKey}
            onPaid={() => navigate(`/pedido/${id}?nuevo=1`, { replace: true })}
          />
        </div>
      )}
      <Link className="yape-other" to={`/pedido/${id}`}>
        Pagar con otro medio
      </Link>
    </div>
  );
}
