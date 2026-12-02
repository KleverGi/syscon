import type { Delivery, DeliveryMethod, DeliveryOptions, Profile } from '../types';

export const deliveryMethodLabels: Record<DeliveryMethod, string> = {
  PICKUP: 'Retiro en tienda',
  DELIVERY: 'Envío a domicilio',
  AGENCY: 'Envío a provincia por agencia',
};

/** Written by the customer when the agency is not in the list. */
export const OTHER_AGENCY = 'Otra';

export type DeliveryForm = {
  method: DeliveryMethod;
  contactName: string;
  contactPhone: string;
  /** Home address, or the destination branch of the agency. */
  address: string;
  district: string;
  reference: string;
  agency: string;
  /** Name of the agency when "Otra" is chosen. */
  otherAgency: string;
  department: string;
  city: string;
  recipientDocument: string;
};

const squash = (value: string) => value.trim().replace(/\s+/g, ' ');

/** Fields of the "Quién retira" step; the rest of the form is the delivery place. */
export const CONTACT_FIELDS = ['contactName', 'contactPhone', 'recipientDocument'] as const;

/** Splits the delivery errors into the place step and the "Quién retira" step. */
export function splitDeliveryErrors(errors: Partial<Record<keyof DeliveryForm, string>>) {
  const place: typeof errors = {};
  const contact: typeof errors = {};
  for (const [key, message] of Object.entries(errors) as [keyof DeliveryForm, string][]) {
    if ((CONTACT_FIELDS as readonly string[]).includes(key)) contact[key] = message;
    else place[key] = message;
  }
  return { place, contact };
}

/**
 * Starts with pickup in the store. Who picks up is typed by the customer the first time; after a
 * purchase the account keeps it and it comes filled in, still editable.
 */
export function deliveryFromProfile(profile: Partial<Profile> | null): DeliveryForm {
  const saved = profile?.pickupContact;
  return {
    method: 'PICKUP',
    contactName: saved?.contactName ?? '',
    contactPhone: saved?.contactPhone ?? '',
    address: '',
    district: '',
    reference: '',
    agency: '',
    otherAgency: '',
    department: '',
    city: '',
    recipientDocument: saved?.recipientDocument ?? '',
  };
}

/** Agency name sent to the platform ("Otra" becomes what the customer wrote). */
export const agencyName = (form: DeliveryForm) =>
  form.agency === OTHER_AGENCY ? squash(form.otherAgency) : form.agency;

/** Same rules as DeliveryData on the platform. */
export function validateDelivery(
  form: DeliveryForm,
  options: DeliveryOptions | null,
): Partial<Record<keyof DeliveryForm, string>> {
  const errors: Partial<Record<keyof DeliveryForm, string>> = {};
  if (options && deliveryCost(form.method, options) === null)
    errors.method =
      'Esta modalidad no tiene una tarifa disponible. Elige otra opción o consulta con SYSCON.';
  if (form.method === 'DELIVERY' && options && !options.delivery.enabled)
    errors.method = 'El envío a domicilio no está disponible por ahora.';
  if (squash(form.contactName).length < 2) errors.contactName = 'Ingresa quién recibe o retira.';
  if (!/^9\d{8}$/.test(form.contactPhone.replace(/\s+/g, '')))
    errors.contactPhone = 'Ingresa un celular de 9 dígitos que empiece con 9.';
  if (form.method === 'DELIVERY') {
    if (squash(form.address).length < 5) errors.address = 'Ingresa la dirección de entrega.';
    if (squash(form.district).length < 2) errors.district = 'Ingresa el distrito.';
  }
  if (form.method === 'AGENCY') {
    if (options?.agency && !options.agency.enabled)
      errors.method = 'El envío a provincia no está disponible por ahora.';
    if (!form.agency) errors.agency = 'Elige la agencia de transporte.';
    else if (form.agency === OTHER_AGENCY && squash(form.otherAgency).length < 2)
      errors.otherAgency = 'Escribe el nombre de la agencia.';
    if (!form.department) errors.department = 'Elige el departamento de destino.';
    if (squash(form.city).length < 2) errors.city = 'Ingresa la provincia o ciudad de destino.';
    if (squash(form.address).length < 3)
      errors.address = 'Indica la agencia o sucursal de destino donde recogerás.';
  }
  // Who picks up shows this document in the store or at the agency.
  if (!/^[A-Za-z0-9]{8,12}$/.test(form.recipientDocument.replace(/\s+/g, '')))
    errors.recipientDocument =
      form.method === 'PICKUP'
        ? 'Ingresa el DNI de quien retira (8 dígitos) o su carné.'
        : 'Ingresa el DNI de quien recoge (8 dígitos) o su carné.';
  return errors;
}

export function deliveryPayload(form: DeliveryForm): Delivery {
  const home = form.method === 'DELIVERY';
  const agency = form.method === 'AGENCY';
  return {
    method: form.method,
    contactName: squash(form.contactName),
    contactPhone: form.contactPhone.replace(/\s+/g, ''),
    address: home || agency ? squash(form.address) : null,
    district: home ? squash(form.district) : null,
    reference: home || agency ? squash(form.reference) || null : null,
    agency: agency ? agencyName(form) : null,
    department: agency ? form.department : null,
    city: agency ? squash(form.city) : null,
    recipientDocument: form.recipientDocument.replace(/\s+/g, '').toUpperCase() || null,
  };
}

/** Cost the platform will charge for the chosen method, or null while the options load. */
export function deliveryCost(method: DeliveryMethod, options: DeliveryOptions | null) {
  if (!options) return null;
  // The freight of an agency shipment is paid at destination: nothing is charged here.
  if (method === 'AGENCY') return options.agency?.enabled ? 0 : null;
  const option = method === 'DELIVERY' ? options.delivery : options.pickup;
  if (!option.enabled || option.cost == null || option.cost.trim() === '') return null;
  const cost = Number(option.cost);
  return Number.isFinite(cost) && cost >= 0 ? cost : null;
}

/** Rows shown in the order detail; older orders say the delivery was not recorded. */
export function deliveryRows(delivery: Delivery | null | undefined) {
  if (!delivery) return [{ label: 'Entrega', value: 'Coordinación con un asesor' }];
  const rows = [
    { label: 'Entrega', value: deliveryMethodLabels[delivery.method] },
    { label: 'Contacto', value: delivery.contactName + ' · ' + delivery.contactPhone },
  ];
  if (delivery.method === 'DELIVERY')
    rows.push({
      label: 'Dirección',
      value: [delivery.address, delivery.district].filter(Boolean).join(', '),
    });
  if (delivery.method === 'AGENCY') {
    rows.push({ label: 'Agencia', value: `${delivery.agency ?? '—'} · flete pagado en destino` });
    rows.push({
      label: 'Destino',
      value: [delivery.address, delivery.city, delivery.department].filter(Boolean).join(', '),
    });
  }
  if (delivery.recipientDocument)
    rows.push({
      label: delivery.method === 'PICKUP' ? 'DNI de quien retira' : 'DNI de quien recoge',
      value: delivery.recipientDocument,
    });
  if (delivery.reference) rows.push({ label: 'Referencia', value: delivery.reference });
  return rows;
}

type KeyStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const KEY_STORAGE = 'syscon.checkout.attempt';

const newKey = () => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
};

const sessionStore = (): KeyStore | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/**
 * Idempotency key for one purchase attempt. Retrying the same payload (double click, network
 * error, page reload) reuses the key, so the platform returns the order already created instead
 * of reserving stock twice; any change in the payload starts a new attempt.
 */
export function checkoutAttemptKey(payload: unknown, store: KeyStore | null = sessionStore()) {
  const fingerprint = JSON.stringify(payload);
  try {
    const saved = JSON.parse(store?.getItem(KEY_STORAGE) ?? 'null') as {
      fingerprint: string;
      key: string;
    } | null;
    if (saved?.fingerprint === fingerprint && saved.key) return saved.key;
  } catch {
    // Unreadable storage only means the attempt starts with a new key.
  }
  const key = newKey();
  try {
    store?.setItem(KEY_STORAGE, JSON.stringify({ fingerprint, key }));
  } catch {
    // Without storage the key still covers retries within this page.
  }
  return key;
}

/** Called once the order exists: the next purchase must not reuse this key. */
export function forgetCheckoutAttempt(store: KeyStore | null = sessionStore()) {
  try {
    store?.removeItem(KEY_STORAGE);
  } catch {
    // Nothing to clean up.
  }
}

const PAID_CART_STORAGE = 'syscon.checkout.cart-after-pay';

/**
 * The cart stays as it is until the purchase is paid: if the customer comes back from Mercado Pago
 * without paying, the checkout still has everything. This remembers which purchase empties it.
 */
export function emptyCartWhenPaid(orderId: string, store: KeyStore | null = sessionStore()) {
  try {
    store?.setItem(PAID_CART_STORAGE, orderId);
  } catch {
    // Without storage the cart simply stays; the customer can empty it.
  }
}

/** True once, for the purchase that was waiting to empty the cart. */
export function takeCartToEmpty(orderId: string, store: KeyStore | null = sessionStore()) {
  try {
    if (store?.getItem(PAID_CART_STORAGE) !== orderId) return false;
    store.removeItem(PAID_CART_STORAGE);
    return true;
  } catch {
    return false;
  }
}
