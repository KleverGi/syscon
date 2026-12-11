/**
 * Yape through Mercado Pago (Checkout API): the customer types the phone number of their Yape and the
 * 6-digit approval code shown in the Yape app. Mercado Pago's script turns them into a single-use
 * token in the browser; only the token reaches SYSCON, which charges it at once.
 */

export type YapeForm = { phone: string; otp: string };
export type YapeErrors = Partial<Record<keyof YapeForm, string>>;

export const emptyYape: YapeForm = { phone: '', otp: '' };

/** Yape does not take payments above S/ 2000 (the highest limit a customer can set in the app). */
export const YAPE_MAX_AMOUNT = 2000;

export const yapeAllows = (total: number) => total <= YAPE_MAX_AMOUNT;

/** Only digits: "987 654 321" is accepted as typed. */
const digits = (text: string) => text.replace(/\D/g, '');

export function validateYape(form: YapeForm): YapeErrors {
  const errors: YapeErrors = {};
  if (!/^9\d{8}$/.test(digits(form.phone)))
    errors.phone = 'Escribe el celular de tu Yape: 9 dígitos que empiezan con 9.';
  if (!/^\d{6}$/.test(digits(form.otp)))
    errors.otp = 'Escribe el código de aprobación de 6 dígitos de tu app Yape.';
  return errors;
}

const SDK_URL = 'https://sdk.mercadopago.com/js/v2';

/** What the card fields of Mercado Pago (Card Payment Brick) hand over: a token, never the number. */
export type CardFormData = {
  token: string;
  payment_method_id: string;
  issuer_id?: string | number | null;
  installments?: number | string;
  payer?: { email?: string; identification?: { type?: string; number?: string } };
};
export type CardBrickController = {
  unmount: () => void;
  getFormData: () => Promise<CardFormData | undefined>;
  getAdditionalData?: () => Promise<{ lastFourDigits?: string } | undefined>;
};
type MercadoPagoSdk = {
  yape: (options: { otp: string; phoneNumber: string }) => {
    create: () => Promise<{ id?: string } | string>;
  };
  fields: {
    create: (
      field: 'securityCode',
      options?: { placeholder?: string },
    ) => { mount: (containerId: string) => unknown; unmount: () => void };
    createCardToken: (data: { cardId: string }) => Promise<{ id?: string } | undefined>;
  };
  bricks: () => {
    create: (
      brick: 'cardPayment',
      containerId: string,
      settings: Record<string, unknown>,
    ) => Promise<CardBrickController>;
  };
};
export type MercadoPagoConstructor = new (
  publicKey: string,
  options?: { locale?: string },
) => MercadoPagoSdk;
declare global {
  interface Window {
    MercadoPago?: MercadoPagoConstructor;
    /** Device ID that Mercado Pago's security.js leaves for its anti-fraud check. */
    MP_DEVICE_SESSION_ID?: string;
  }
}

const SECURITY_URL = 'https://www.mercadopago.com/v2/security.js';

/**
 * Mercado Pago's anti-fraud script: it identifies the device and leaves its id in
 * window.MP_DEVICE_SESSION_ID. Without that id Mercado Pago rejects many real payments as high risk.
 */
export function loadSecurity(): void {
  if (document.querySelector(`script[src="${SECURITY_URL}"]`)) return;
  const script = document.createElement('script');
  script.src = SECURITY_URL;
  script.async = true;
  script.setAttribute('view', 'checkout');
  document.head.appendChild(script);
}

/** The device id for the charge, if the security script already produced it. */
export const deviceId = (): string | null => {
  const id = window.MP_DEVICE_SESSION_ID;
  return typeof id === 'string' && /^[A-Za-z0-9._:-]{1,255}$/.test(id) ? id : null;
};

let sdk: Promise<MercadoPagoConstructor> | null = null;

/** Mercado Pago's script, loaded once and only when the customer pays with Yape or a card. */
export function loadSdk(): Promise<MercadoPagoConstructor> {
  loadSecurity();
  if (window.MercadoPago) return Promise.resolve(window.MercadoPago);
  sdk ??= new Promise<MercadoPagoConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.onload = () =>
      window.MercadoPago ? resolve(window.MercadoPago) : reject(new Error('sin MercadoPago'));
    script.onerror = () => reject(new Error('no cargó'));
    document.head.appendChild(script);
  }).catch((error) => {
    sdk = null;
    throw error;
  });
  return sdk;
}

/** What Mercado Pago said when it refused to make the token (never the phone or the code). */
export class YapeTokenError extends Error {
  constructor(
    message: string,
    readonly detail: string,
  ) {
    super(message);
  }
}

/** Mercado Pago's own reason, short and without the digits the customer typed. */
function describe(error: unknown): string {
  let text: string;
  try {
    text =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : typeof error === 'string'
          ? error
          : JSON.stringify(error);
  } catch {
    text = String(error);
  }
  return (text || 'sin detalle').replace(/\d{6,}/g, '***').slice(0, 500);
}

/** Waits up to 5 s for the anti-fraud device id, so a fast customer does not pay without it. */
async function waitForDevice(): Promise<void> {
  for (let i = 0; i < 25 && !deviceId(); i++) await new Promise((r) => setTimeout(r, 200));
}

/** The single-use token of this payment. The approval code never leaves for SYSCON. */
export async function yapeToken(publicKey: string, form: YapeForm): Promise<string> {
  let MercadoPago: MercadoPagoConstructor;
  try {
    MercadoPago = await loadSdk();
  } catch {
    throw new Error('No pudimos conectar con Mercado Pago. Revisa tu conexión e intenta de nuevo.');
  }
  await waitForDevice();
  let result: { id?: string } | string;
  try {
    result = await new MercadoPago(publicKey)
      .yape({ otp: digits(form.otp), phoneNumber: digits(form.phone) })
      .create();
  } catch (error) {
    throw new YapeTokenError(
      'Yape no aceptó el celular o el código. Revisa el número y genera un código nuevo en tu app.',
      describe(error),
    );
  }
  const token = typeof result === 'string' ? result : result?.id;
  if (!token)
    throw new YapeTokenError(
      'Mercado Pago no devolvió el pago de Yape. Intenta de nuevo.',
      describe(result),
    );
  return token;
}
