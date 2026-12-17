import { describe, expect, it } from 'vitest';
import {
  counterBilling,
  billingForCustomer,
  cashChange,
  gatewayReturnNotice,
  lastPayMethod,
  rememberPayMethod,
  onlineGateway,
  paymentError,
  paymentMethodLabel,
} from './sales';

describe('direct sale payment', () => {
  it('requires the operation number except for cash', () => {
    expect(paymentError({ method: 'YAPE', reference: ' ', received: '' }, 20)).toMatch(/operación/);
    expect(paymentError({ method: 'CARD', reference: 'V-123', received: '' }, 20)).toBeNull();
    expect(paymentError({ method: 'CASH', reference: '', received: '' }, 20)).toBeNull();
  });
  it('checks the cash received and computes the change in cents', () => {
    expect(paymentError({ method: 'CASH', reference: '', received: '15' }, 20.3)).toMatch(
      /no cubre/,
    );
    expect(paymentError({ method: 'CASH', reference: '', received: '20.301' }, 20.3)).toMatch(
      /2 decimales/,
    );
    expect(paymentError({ method: 'CASH', reference: '', received: '20.30' }, 20.3)).toBeNull();
    expect(cashChange('50', 20.3)).toBe(29.7);
    expect(cashChange('0.3', 0.1 + 0.2)).toBe(0);
    expect(cashChange('10', 20.3)).toBe(0);
  });
  it('labels counter and web payment methods', () => {
    expect(paymentMethodLabel('YAPE')).toBe('Yape');
    expect(paymentMethodLabel('MANUAL')).toBe('Yape (con comprobante)');
  });
  it('prefills billing from a registered customer', () => {
    expect(
      billingForCustomer({ name: 'Luz Paz', documentType: 'DNI', documentNumber: '87654321' }),
    ).toMatchObject({
      type: '03',
      documentType: '1',
      documentNumber: '87654321',
      name: 'Luz Paz',
    });
    expect(
      billingForCustomer({ name: 'Luz', documentType: 'RUC', documentNumber: '20123456786' }),
    ).toMatchObject({
      type: '01',
      documentType: '6',
      name: '',
    });
  });
});

describe('gateway return', () => {
  it('only confirms when the backend reports the order as paid', () => {
    expect(gatewayReturnNotice('PAID').tone).toBe('success');
    expect(gatewayReturnNotice('PAYMENT_PENDING').tone).toBe('info');
    expect(gatewayReturnNotice('EXPIRED').tone).toBe('info');
    expect(gatewayReturnNotice('CANCELLED').tone).toBe('info');
    expect(gatewayReturnNotice(null).text).toMatch(/intentar de nuevo/);
    expect(paymentMethodLabel('SANDBOX')).toMatch(/prueba/);
    expect(paymentMethodLabel('MERCADOPAGO')).toBe('Mercado Pago');
  });

  it('offers Mercado Pago before the test gateway', () => {
    expect(onlineGateway(['SANDBOX', 'MERCADOPAGO'])?.provider).toBe('MERCADOPAGO');
    expect(onlineGateway(['SANDBOX'])?.label).toMatch(/prueba/);
    expect(onlineGateway([])).toBeNull();
    expect(onlineGateway(undefined)).toBeNull();
  });
});

describe('lastPayMethod / rememberPayMethod', () => {
  it('marks nothing until the account buys, then the method of its last purchase', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
    expect(lastPayMethod('user-1', store)).toBeNull();
    rememberPayMethod('user-1', 'YAPE_MP', store);
    rememberPayMethod('user-2', 'GATEWAY', store);
    expect(lastPayMethod('user-1', store)).toBe('YAPE_MP');
    expect(lastPayMethod('user-2', store)).toBe('GATEWAY');
    expect(lastPayMethod(undefined, store)).toBeNull();
  });
});

describe('counterBilling', () => {
  const base = { receipt: 'BOLETA' as const, document: '', name: '', address: '' };

  it('issues a boleta to "clientes varios" when no document is typed', () => {
    const { form, errors } = counterBilling(base, 5);
    expect(errors).toEqual({});
    expect(form).toMatchObject({ type: '03', documentType: '0' });
  });

  it('asks for the DNI from S/ 700', () => {
    expect(counterBilling(base, 700).errors.document).toMatch(/DNI/);
  });

  it('reads 8 digits as a DNI and needs the name', () => {
    const { form, errors } = counterBilling({ ...base, document: '73811845' }, 5);
    expect(form?.documentType).toBe('1');
    expect(errors.name).toBeTruthy();
    expect(counterBilling({ ...base, document: '73811845', name: 'Ana Pérez' }, 5).errors).toEqual(
      {},
    );
  });

  it('sends a RUC to factura', () => {
    expect(counterBilling({ ...base, document: '20123456789' }, 5).errors.document).toMatch(
      /Factura/,
    );
    const factura = counterBilling({ receipt: 'FACTURA', document: '', name: '', address: '' }, 5);
    expect(factura.errors.document).toMatch(/RUC/);
    expect(factura.form?.documentType).toBe('6');
  });

  it('has no billing without receipt', () => {
    expect(counterBilling({ ...base, receipt: 'NONE' }, 5)).toEqual({ form: null, errors: {} });
  });
});
