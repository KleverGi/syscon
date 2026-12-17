import { normalizeDocument, validateBilling, type BillingForm } from './billing';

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

/** Receipt chosen at the counter: one tap, the rest comes from the document typed (if any). */
export type CounterReceipt = 'BOLETA' | 'FACTURA' | 'NONE';

export type CounterBilling = {
  receipt: CounterReceipt;
  /** DNI, carné, pasaporte or RUC, as typed; empty for a boleta to "clientes varios". */
  document: string;
  name: string;
  address: string;
};

/**
 * The billing of a counter sale from a single document field. A boleta without document goes to
 * "clientes varios" (only below S/ 700); 8 digits are a DNI, 11 a RUC (factura), other numbers a
 * carné de extranjería and letters a passport. Same rules as the checkout through validateBilling.
 */
export function counterBilling(
  input: CounterBilling,
  total: number,
): { form: BillingForm | null; errors: Partial<Record<'document' | 'name', string>> } {
  if (input.receipt === 'NONE') return { form: null, errors: {} };
  const document = normalizeDocument(input.document);
  const factura = input.receipt === 'FACTURA';
  if (!factura && /^\d{11}$/.test(document))
    return { form: null, errors: { document: 'Con RUC se emite factura: elige Factura.' } };
  const documentType: BillingForm['documentType'] = factura
    ? '6'
    : !document
      ? '0'
      : /^\d{8}$/.test(document)
        ? '1'
        : /^\d+$/.test(document)
          ? '4'
          : '7';
  const form: BillingForm = {
    type: factura ? '01' : '03',
    documentType,
    documentNumber: document,
    name: input.name,
    address: input.address,
  };
  const found = validateBilling(form, total);
  const errors: Partial<Record<'document' | 'name', string>> = {};
  if (found.documentType)
    errors.document =
      documentType === '0' ? 'Desde S/ 700 ingresa el DNI del cliente.' : found.documentType;
  else if (found.documentNumber)
    errors.document = factura && !document ? 'Ingresa el RUC de la empresa.' : found.documentNumber;
  if (found.name) errors.name = found.name;
  return { form, errors };
}
