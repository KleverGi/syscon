import type { Order } from '../types';

/** Order and payment states defined by order-service and payment-service. */
export const orderStatusLabels: Record<string, string> = {
  CREATED: 'Creado',
  PAYMENT_PENDING: 'Pago pendiente',
  PAYMENT_REVIEW: 'Pago en verificación',
  PAID: 'Pagado',
  PROCESSING: 'En preparación',
  SHIPPED: 'Enviado',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
  EXPIRED: 'Vencido',
};

/** Store pickup is never prepared nor shipped: once paid it is ready, and picked up with the code. */
export const isPickup = (method?: string | null) => method === 'PICKUP';

const pickupStatusLabels: Record<string, string> = {
  ...orderStatusLabels,
  PAID: 'Listo para recoger',
  DELIVERED: 'Recogido',
};

/** Status names for an order: store pickups read "Listo para recoger" and "Recogido". */
export const orderStatusLabelsFor = (method?: string | null) =>
  isPickup(method) ? pickupStatusLabels : orderStatusLabels;

const pickupHints: Record<string, string> = {
  PAID: 'Tu compra está lista. Acércate a la tienda con tu código de retiro y el DNI de quien recoge.',
  DELIVERED: 'Recogiste tu compra en la tienda. Puedes descargar tus comprobantes aquí.',
};

const customerOrderHints: Record<string, string> = {
  PAYMENT_PENDING:
    'Tu siguiente paso es completar el pago en línea. Tu pedido se confirma en cuanto se aprueba el pago.',
  PAYMENT_REVIEW:
    'Recibimos tu comprobante y apartamos tus productos. Verificaremos el pago y tu compra pasará a ser un pedido.',
  PAID: 'El pago está confirmado. El equipo coordinará la preparación y entrega del pedido.',
  PROCESSING:
    'Tu pedido está en preparación. Puedes consultar la modalidad de entrega registrada abajo.',
  SHIPPED:
    'Tu pedido figura como enviado. Si necesitas información del despacho, consulta con el equipo.',
  DELIVERED:
    'Tu pedido figura como entregado. Puedes revisar los productos y comprobantes o consultar por soporte.',
  EXPIRED:
    'El plazo para pagar venció. Si aún quieres los productos, vuelve a comprarlos desde el catálogo.',
  CANCELLED:
    'El pedido está cancelado. Si realizaste un abono, consulta su situación con el equipo.',
};

export const customerOrderHint = (status: string, method?: string | null) =>
  (isPickup(method) ? pickupHints[status] : undefined) ??
  customerOrderHints[status] ??
  'Consulta el estado informado y contacta al equipo si necesitas ayuda.';

/** Tabs of the backoffice orders inbox, in working order; '' lists every state. */
export const orderInboxTabs = ['', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'];
/** Web purchases that never got paid or are still being checked: in "Otras operaciones en la web". */
export const orderOtherStatuses = ['PAYMENT_PENDING', 'PAYMENT_REVIEW', 'CANCELLED', 'EXPIRED'];

/** Forward path of OrderService::transition; CANCELLED and EXPIRED only happen before payment. */
export const orderFlow = ['PAYMENT_PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'];
const pickupFlow = ['PAYMENT_PENDING', 'PAID', 'DELIVERED'];
export const orderFlowFor = (method?: string | null) => (isPickup(method) ? pickupFlow : orderFlow);

const nextStatus: Record<string, string> = {
  PAID: 'PROCESSING',
  PROCESSING: 'SHIPPED',
  SHIPPED: 'DELIVERED',
};

/** Transitions an operator can request through PATCH /orders/{id}/status/{status}. */
export function allowedTransitions(status: string, method?: string | null): string[] {
  // A store pickup is handed over with the customer's code (Entregar en tienda), not by status.
  const options = nextStatus[status] && !isPickup(method) ? [nextStatus[status]] : [];
  if (status === 'CREATED' || status === 'PAYMENT_PENDING' || status === 'PAYMENT_REVIEW')
    options.push('CANCELLED');
  return options;
}

export const paymentStatusLabels: Record<string, string> = {
  PENDING: 'Pendiente de confirmación',
  IN_REVIEW: 'En verificación',
  APPROVED: 'Aprobado',
  CANCELLED: 'Anulado',
  REJECTED: 'Rechazado',
  REFUND_REQUIRED: 'Devolución pendiente',
};

/** Entries of the order history (order_events). */
export const orderEventLabels: Record<string, string> = {
  CREATED: 'Pedido registrado',
  STORE_SALE: 'Venta directa registrada',
  NO_RECEIPT: 'Venta sin comprobante: se puede emitir desde Comprobantes si el cliente lo pide',
  PAYMENT_REQUESTED: 'Pago solicitado',
  PAYMENT_SUBMITTED: 'Comprobante enviado',
  PAYMENT_CONFIRMED: 'Pago confirmado',
  STATUS_CHANGED: 'Cambio de estado',
  PICKED_UP: 'Recogido en tienda (código verificado)',
  EXPIRED: 'Plazo de pago vencido',
  INVOICE_ACCEPTED: 'Comprobante aceptado por SUNAT',
  INVOICE_AUTO_FAILED:
    'No se pudo emitir el comprobante automáticamente: emitirlo desde Comprobantes',
  CREDIT_NOTE_ACCEPTED: 'Nota de crédito aceptada',
  DEBIT_NOTE_ACCEPTED: 'Nota de débito aceptada',
  NOTIFICATION_RESENT: 'Correo reenviado',
  PAYMENT_REJECTED: 'Pago rechazado',
  PAYMENT_REFUND_REQUIRED: 'Pago recibido tras cancelar: requiere devolución',
  PAYMENT_DUPLICATE_REFUND_REQUIRED: 'Cobro duplicado: requiere devolución',
  INVOICE_VOIDED: 'Comprobante anulado',
};

/** Customer emails sent for an order. */
export const notificationLabels: Record<string, string> = {
  ORDER_CREATED: 'Pedido recibido',
  PAYMENT_CONFIRMED: 'Pago confirmado',
  INVOICE_AVAILABLE: 'Comprobante disponible',
  ORDER_SHIPPED: 'Pedido enviado (con número de guía)',
  PICKUP_REMINDER: 'Recordatorio de retiro',
  ORDER_DELIVERED: 'Pedido entregado',
};

export const notificationStatusLabels: Record<string, string> = {
  PENDING: 'Pendiente',
  SENDING: 'Enviando',
  SENT: 'Enviado',
  FAILED: 'Falló',
};

export const statusLabel = (labels: Record<string, string>, status: string) =>
  labels[status] ?? status;

export function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' {
  if (['PAID', 'DELIVERED', 'APPROVED', 'ACCEPTED', 'SUCCEEDED', 'ACTIVE'].includes(status))
    return 'success';
  if (['CANCELLED', 'EXPIRED', 'REJECTED', 'FAILED', 'SUSPENDED'].includes(status)) return 'danger';
  if (['PAYMENT_PENDING', 'PENDING', 'DRAFT', 'RUNNING'].includes(status)) return 'warning';
  return 'info';
}

export const shortId = (id: string) => id.slice(0, 8).toUpperCase();

/** Share of the forward path already covered, for the "último pedido" progress bar. */
export const orderProgress = (status: string, method?: string | null) => {
  const flow = orderFlowFor(method);
  const step = flow.indexOf(status);
  return step < 0 ? 0 : Math.round((step / (flow.length - 1)) * 100);
};

const closed = ['DELIVERED', 'CANCELLED', 'EXPIRED'];
/** Figures of the customer dashboard, computed from GET /orders (newest first). */
export function accountSummary(orders: Order[]) {
  const active = orders.filter((order) => !closed.includes(order.status));
  return {
    count: orders.length,
    active: active.length,
    // Paid purchases waiting at the office for the customer.
    readyToPickUp: orders.filter(
      (order) => order.status === 'PAID' && order.delivery?.method === 'PICKUP',
    ).length,
    // Only confirmed purchases count towards the spent amount.
    spent: orders
      .filter(
        (order) => !['CANCELLED', 'EXPIRED', 'CREATED', 'PAYMENT_PENDING'].includes(order.status),
      )
      .reduce((sum, order) => sum + Number(order.total), 0),
    current: active[0] ?? null,
  };
}

/** ScrapingJob states set by supplier-service. */
export const supplierJobLabels: Record<string, string> = {
  RUNNING: 'En ejecución',
  SUCCEEDED: 'Completado',
  FAILED: 'Fallido',
};

/** Day of an order in the "Mis pedidos" list, e.g. "25 nov 2026". */
export const formatOrderDate = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric' }).format(
        new Date(value),
      )
    : '—';

export const formatDateTime = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short' }).format(
        new Date(value),
      )
    : '—';
