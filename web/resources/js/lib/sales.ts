/** Payment methods accepted at the counter (SaleController::METHODS). */
export const paymentMethods = [
  { value: 'CASH', label: 'Efectivo' },
  { value: 'CARD', label: 'Tarjeta' },
  { value: 'YAPE', label: 'Yape' },
  { value: 'PLIN', label: 'Plin' },
  { value: 'TRANSFER', label: 'Transferencia' },
] as const;

export type PaymentMethod = (typeof paymentMethods)[number]['value'];

export const paymentMethodLabel = (method: string) =>
  paymentMethods.find((item) => item.value === method)?.label ??
  (
    {
      MANUAL: 'Yape (con comprobante)',
      SANDBOX: 'Pasarela en línea (prueba)',
      MERCADOPAGO: 'Mercado Pago',
    } as Record<string, string>
  )[method] ??
  method;

export type OnlineGateway = 'MERCADOPAGO' | 'SANDBOX';

/**
 * Paid by the customer of the online store outside it, then checked by SYSCON with the proof: only
 * Yape (Plin and transfers were removed from the online store; the counter still takes them).
 */
export const manualMethods = [{ value: 'YAPE', label: 'Yape' }] as const;
export type ManualMethod = (typeof manualMethods)[number]['value'];

/** Online gateway the order page offers: the real one when enabled, otherwise the test one. */
export function onlineGateway(
  gateways: string[] | undefined,
): { provider: OnlineGateway; label: string } | null {
  if (gateways?.includes('MERCADOPAGO'))
    return { provider: 'MERCADOPAGO', label: 'Pagar con Mercado Pago' };
  if (gateways?.includes('SANDBOX'))
    return { provider: 'SANDBOX', label: 'Pagar en línea (pasarela de prueba)' };
  return null;
}

/** Message after returning from the gateway, decided by the order state the backend reports. */
export function gatewayReturnNotice(orderStatus: string | null): {
  tone: 'success' | 'info';
  text: string;
} {
  if (orderStatus && ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'].includes(orderStatus))
    return { tone: 'success', text: 'Pago confirmado. Ya estamos preparando tu pedido.' };
  if (orderStatus === 'CANCELLED' || orderStatus === 'EXPIRED')
    return {
      tone: 'info',
      text: 'Este pedido ya no está vigente. Si se realizó un cobro, contacta al equipo para revisarlo antes de volver a pagar.',
    };
  return {
    tone: 'info',
    text: 'Aún no tenemos la confirmación del pago. Si la pasarela lo rechazó, puedes intentar de nuevo; si lo aprobó, se reflejará en unos instantes.',
  };
}

export type SalePayment = {
  method: PaymentMethod;
  reference: string;
  received: string;
  /** The seller checked that the money arrived; without it the sale is not charged. */
  confirmed?: boolean;
};

/** What the seller confirms before charging, for each way of paying at the counter. */
export const paymentConfirmations: Record<PaymentMethod, string> = {
  CASH: 'Recibí el efectivo completo.',
  CARD: 'El POS aprobó el pago y entregué el voucher.',
  YAPE: 'Verifiqué en la app que el Yape llegó a la cuenta de la tienda.',
  PLIN: 'Verifiqué en la app que el Plin llegó a la cuenta de la tienda.',
  TRANSFER: 'Verifiqué que la transferencia ya está abonada en la cuenta.',
};

/** Same rule as the platform: every method except cash needs the operation reference. */
export function paymentError(payment: SalePayment, total: number): string | null {
  if (payment.method !== 'CASH')
    return payment.reference.trim() ? null : 'Ingresa el número de operación del pago.';
  if (payment.received.trim() === '') return null;
  const received = Number(payment.received);
  if (!/^\d+(\.\d{1,2})?$/.test(payment.received.trim()))
    return 'El monto recibido tiene hasta 2 decimales.';
  return received + 0.000001 < total ? 'El monto recibido no cubre el total.' : null;
}

/** Change to give back for a cash payment, in cents to avoid floating point drift. */
export function cashChange(received: string, total: number): number {
  const cents = Math.round(Number(received) * 100) - Math.round(total * 100);
  return cents > 0 ? cents / 100 : 0;
}

/** Billing defaults for a registered customer: boleta in their name, or factura if RUC. */
export function billingForCustomer(customer: {
  name: string | null;
  documentType: string | null;
  documentNumber: string | null;
}) {
  const codes: Record<string, '1' | '4' | '6' | '7'> = {
    DNI: '1',
    CE: '4',
    RUC: '6',
    PASAPORTE: '7',
  };
  const documentType = codes[customer.documentType ?? ''] ?? '1';
  return {
    type: documentType === '6' ? ('01' as const) : ('03' as const),
    documentType,
    documentNumber: customer.documentNumber ?? '',
    name: documentType === '6' ? '' : (customer.name ?? ''),
    address: '',
  };
}

const LAST_PAY_STORAGE = 'syscon.checkout.last-pay';

type PayStore = Pick<Storage, 'getItem' | 'setItem'>;
const localStore = (): PayStore | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const readPayMethods = (store: PayStore | null): Record<string, string> => {
  try {
    return (JSON.parse(store?.getItem(LAST_PAY_STORAGE) ?? '{}') as Record<string, string>) ?? {};
  } catch {
    return {};
  }
};

/**
 * The payment method of the account's last purchase, so the next checkout starts with it marked.
 * Nothing is marked for an account that has not bought yet.
 */
export function lastPayMethod(
  userId: string | undefined,
  store: PayStore | null = localStore(),
): string | null {
  return userId ? (readPayMethods(store)[userId] ?? null) : null;
}

export function rememberPayMethod(
  userId: string | undefined,
  method: string,
  store: PayStore | null = localStore(),
) {
  if (!userId) return;
  try {
    store?.setItem(
      LAST_PAY_STORAGE,
      JSON.stringify({ ...readPayMethods(store), [userId]: method }),
    );
  } catch {
    // Without storage the next checkout simply starts with nothing marked.
  }
}
