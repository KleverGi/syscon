import { orderFlowFor, orderStatusLabelsFor } from '../../lib/orders';

export function OrderTimeline({ status, method }: { status: string; method?: string | null }) {
  const labels = orderStatusLabelsFor(method);
  const flow = orderFlowFor(method);
  if (status === 'CANCELLED') return <p className="notice error">Este pedido fue cancelado.</p>;
  if (status === 'EXPIRED')
    return (
      <p className="notice error">
        Este pedido venció porque no se pagó a tiempo. Si aún quieres los productos, vuelve a
        comprarlos desde el catálogo.
      </p>
    );
  const reviewing = status === 'PAYMENT_REVIEW';
  const current = reviewing ? 0 : flow.indexOf(status);
  return (
    <ol className="order-timeline" aria-label="Estado del pedido">
      {flow.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'next';
        return (
          <li
            key={step}
            className={`is-${state}`}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span aria-hidden="true" />
            {reviewing && index === 0 ? labels.PAYMENT_REVIEW : labels[step]}
          </li>
        );
      })}
    </ol>
  );
}
