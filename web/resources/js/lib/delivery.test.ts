import { describe, expect, it } from 'vitest';
import type { DeliveryOptions } from '../types';
import {
  checkoutAttemptKey,
  deliveryCost,
  deliveryFromProfile,
  splitDeliveryErrors,
  deliveryPayload,
  deliveryRows,
  emptyCartWhenPaid,
  forgetCheckoutAttempt,
  takeCartToEmpty,
  validateDelivery,
  type DeliveryForm,
} from './delivery';

const options: DeliveryOptions = {
  pickup: { enabled: true, cost: '0.00', address: 'Av. Principal 100', hours: null },
  delivery: { enabled: true, cost: '15.00', areas: 'Lima Metropolitana' },
};
const pickup: DeliveryForm = {
  method: 'PICKUP',
  contactName: 'Ana Quispe',
  contactPhone: '987654321',
  address: '',
  district: '',
  reference: '',
  agency: '',
  otherAgency: '',
  department: '',
  city: '',
  recipientDocument: '12345678',
};
const home: DeliveryForm = {
  ...pickup,
  method: 'DELIVERY',
  address: 'Jr. Las Flores 245',
  district: 'Miraflores',
};

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
};

describe('delivery', () => {
  it('validates contact data and the address only for home delivery', () => {
    expect(validateDelivery(pickup, options)).toEqual({});
    expect(validateDelivery(home, options)).toEqual({});
    expect(
      validateDelivery({ ...pickup, contactPhone: '12345' }, options).contactPhone,
    ).toBeDefined();
    const missing = validateDelivery({ ...home, address: '', district: ' ' }, options);
    expect(Object.keys(missing).sort()).toEqual(['address', 'district']);
    const disabled = { ...options, delivery: { enabled: false, cost: null, areas: null } };
    expect(validateDelivery(home, disabled).method).toMatch(/no está disponible/);
  });
  it('drops the address when picking up and normalizes values', () => {
    expect(deliveryPayload({ ...pickup, address: 'X 123', contactPhone: '987 654 321' })).toEqual({
      method: 'PICKUP',
      contactName: 'Ana Quispe',
      contactPhone: '987654321',
      address: null,
      district: null,
      reference: null,
      agency: null,
      department: null,
      city: null,
      recipientDocument: '12345678',
    });
    expect(deliveryPayload({ ...home, reference: '  ' }).reference).toBeNull();
  });
  it('uses the cost published by the platform', () => {
    expect(deliveryCost('PICKUP', options)).toBe(0);
    expect(deliveryCost('DELIVERY', options)).toBe(15);
    expect(deliveryCost('DELIVERY', null)).toBeNull();
  });
  it('does not treat an unknown, invalid or disabled delivery rate as free', () => {
    for (const cost of [null, '', ' ', '-1', 'NaN', 'Infinity', 'por cotizar']) {
      const unavailable = { ...options, delivery: { ...options.delivery, cost } };
      expect(deliveryCost('DELIVERY', unavailable)).toBeNull();
      expect(validateDelivery(home, unavailable).method).toBeDefined();
    }
    expect(
      deliveryCost('DELIVERY', { ...options, delivery: { ...options.delivery, cost: '0.00' } }),
    ).toBe(0);
    expect(
      deliveryCost('PICKUP', { ...options, pickup: { ...options.pickup, enabled: false } }),
    ).toBeNull();
  });
  it('fills who picks up only from what the account saved, and describes old orders', () => {
    const typed = deliveryFromProfile({ firstName: 'Ana', lastName: 'Quispe', phone: '987654321' });
    expect([typed.contactName, typed.contactPhone, typed.recipientDocument]).toEqual(['', '', '']);
    expect(
      deliveryFromProfile({
        firstName: 'Rosa',
        pickupContact: {
          contactName: 'Ana Quispe',
          contactPhone: '987654321',
          recipientDocument: '12345678',
        },
      }),
    ).toEqual(pickup);
    const errors = splitDeliveryErrors({ contactName: 'a', recipientDocument: 'b', agency: 'c' });
    expect(Object.keys(errors.contact)).toEqual(['contactName', 'recipientDocument']);
    expect(Object.keys(errors.place)).toEqual(['agency']);
    expect(deliveryRows(null)[0].value).toMatch(/asesor/);
    expect(
      deliveryRows({ ...deliveryPayload(home), cost: '15.00' }).map((row) => row.label),
    ).toEqual(['Entrega', 'Contacto', 'Dirección', 'DNI de quien recoge']);
    expect(deliveryRows({ ...deliveryPayload(pickup), cost: '0.00' }).at(-1)).toEqual({
      label: 'DNI de quien retira',
      value: '12345678',
    });
  });
  it('reuses the idempotency key while the payload is the same', () => {
    const store = memory();
    const first = checkoutAttemptKey({ items: 1 }, store);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(checkoutAttemptKey({ items: 1 }, store)).toBe(first);
    const changed = checkoutAttemptKey({ items: 2 }, store);
    expect(changed).not.toBe(first);
    forgetCheckoutAttempt(store);
    expect(checkoutAttemptKey({ items: 2 }, store)).not.toBe(changed);
  });
});

describe('envío a provincia por agencia', () => {
  const agencyOptions: DeliveryOptions = {
    ...options,
    agency: {
      enabled: true,
      cost: '0.00',
      paysAtDestination: true,
      agencies: ['Shalom', 'Olva Courier'],
      departments: ['Arequipa', 'Puno'],
    },
  };
  const agency: DeliveryForm = {
    ...pickup,
    method: 'AGENCY',
    agency: 'Shalom',
    department: 'Arequipa',
    city: ' Arequipa ',
    address: 'Agencia Shalom Av. Parra',
    recipientDocument: '1234 5678',
  };

  it('charges nothing here: the freight is paid at destination', () => {
    expect(deliveryCost('AGENCY', agencyOptions)).toBe(0);
    expect(deliveryCost('AGENCY', options)).toBeNull();
  });

  it('asks for the agency, the destination and the DNI of who picks it up', () => {
    expect(validateDelivery(agency, agencyOptions)).toEqual({});
    const errors = validateDelivery(
      { ...pickup, method: 'AGENCY', recipientDocument: '' },
      agencyOptions,
    );
    expect(Object.keys(errors).sort()).toEqual(
      ['address', 'agency', 'city', 'department', 'recipientDocument'].sort(),
    );
    // The store also asks for the DNI of who picks up.
    expect(
      validateDelivery({ ...pickup, recipientDocument: '12' }, options).recipientDocument,
    ).toMatch(/quien retira/);
    expect(
      validateDelivery({ ...agency, agency: 'Otra', otherAgency: '' }, agencyOptions).otherAgency,
    ).toBeTruthy();
  });

  it('sends the agency data and "Otra" as the written name', () => {
    expect(
      deliveryPayload({ ...agency, agency: 'Otra', otherAgency: ' Flores  Hnos ' }),
    ).toMatchObject({
      method: 'AGENCY',
      agency: 'Flores Hnos',
      department: 'Arequipa',
      city: 'Arequipa',
      district: null,
      recipientDocument: '12345678',
    });
    expect(deliveryPayload(pickup)).toMatchObject({
      agency: null,
      recipientDocument: '12345678',
      address: null,
    });
  });

  it('shows the agency and destination in the order', () => {
    const rows = deliveryRows({
      method: 'AGENCY',
      contactName: 'Ana',
      contactPhone: '987654321',
      agency: 'Shalom',
      address: 'Agencia Av. Parra',
      city: 'Arequipa',
      department: 'Arequipa',
      recipientDocument: '12345678',
    });
    expect(rows.map((row) => row.label)).toEqual([
      'Entrega',
      'Contacto',
      'Agencia',
      'Destino',
      'DNI de quien recoge',
    ]);
    expect(rows[2].value).toContain('flete pagado en destino');
  });
});

describe('emptyCartWhenPaid / takeCartToEmpty', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
  };

  it('empties the cart once, only for the purchase that was sent to pay', () => {
    const store = memory();
    emptyCartWhenPaid('order-1', store);
    expect(takeCartToEmpty('order-2', store)).toBe(false);
    expect(takeCartToEmpty('order-1', store)).toBe(true);
    expect(takeCartToEmpty('order-1', store)).toBe(false);
  });
});
