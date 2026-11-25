import { orderFlow, orderStatusLabels } from '../../lib/orders';

export function OrderTimeline({ status }: { status: string }) {
  if (status === 'CANCELLED') return <p className="notice error">Este pedido fue cancelado.</p>;
  if (status === 'EXPIRED')
    return (
      <p className="notice error">
        Este pedido venció porque no se pagó a tiempo. Si aún quieres los productos, vuelve a
        comprarlos desde el catálogo.
      </p>
    );
  const reviewing = status === 'PAYMENT_REVIEW';
  const current = reviewing ? 0 : orderFlow.indexOf(status);
  return (
    <ol className="order-timeline" aria-label="Estado del pedido">
      {orderFlow.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'next';
        return (
          <li
            key={step}
            className={`is-${state}`}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span aria-hidden="true" />
            {reviewing && index === 0 ? orderStatusLabels.PAYMENT_REVIEW : orderStatusLabels[step]}
          </li>
        );
      })}
    </ol>
  );
}
