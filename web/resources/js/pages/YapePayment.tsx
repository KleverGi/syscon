import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { YapePay } from '../components/orders/YapePay';
import { yapeAllows } from '../lib/yape';
import { api } from '../services/api';
import { ErrorBox, Loading, useData } from '../ui';

/**
 * The screen after "Pagar y finalizar" with Yape: only the phone and the approval code, for a
 * purchase still waiting for payment. Once Yape approves it, the purchase page shows the order.
 */
export function YapePayment() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  // Yape rejected the code sent from the checkout: shown above a fresh form.
  const state = useLocation().state as { error?: string; blocked?: boolean } | null;
  const rejected = state?.error ?? '';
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
  if (!order.data || !pending || !publicKey || !yapeAllows(Number(order.data.total)))
    return <Navigate to={`/pedido/${id}`} replace />;

  return (
    <div className="container yape-page">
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
            initialError={rejected}
            initialBlocked={Boolean(state?.blocked)}
            onPaid={() => navigate(`/pedido/${id}?nuevo=1`, { replace: true })}
            onOther={() => navigate(`/pedido/${id}`)}
          />
        </div>
      )}
    </div>
  );
}
