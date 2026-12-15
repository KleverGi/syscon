import { describe, expect, it } from 'vitest';
import {
  accountSummary,
  customerOrderHint,
  allowedTransitions,
  orderFlowFor,
  orderProgress,
  orderStatusLabels,
  orderStatusLabelsFor,
  statusLabel,
  statusTone,
} from './orders';

describe('order states', () => {
  it('explains next steps without presenting unknown or pending states as paid', () => {
    expect(customerOrderHint('PAYMENT_PENDING')).toContain('completar el pago');
    expect(customerOrderHint('PAID')).toContain('pago está confirmado');
    expect(customerOrderHint('EXPIRED')).toContain('plazo para pagar venció');
    expect(customerOrderHint('CANCELLED')).toContain('pedido está cancelado');
    expect(customerOrderHint('NEW_STATE')).toBe(
      'Consulta el estado informado y contacta al equipo si necesitas ayuda.',
    );
  });
  it('mirrors the order-service transitions', () => {
    expect(allowedTransitions('PAYMENT_PENDING')).toEqual(['CANCELLED']);
    expect(allowedTransitions('PAID')).toEqual(['PROCESSING']);
    expect(allowedTransitions('SHIPPED')).toEqual(['DELIVERED']);
    expect(allowedTransitions('DELIVERED')).toEqual([]);
    expect(allowedTransitions('CANCELLED')).toEqual([]);
    expect(allowedTransitions('EXPIRED')).toEqual([]);
  });
  it('takes store pickups from paid straight to picked up, only with the code', () => {
    expect(orderFlowFor('PICKUP')).toEqual(['PAYMENT_PENDING', 'PAID', 'DELIVERED']);
    expect(orderFlowFor('DELIVERY')).toContain('SHIPPED');
    expect(allowedTransitions('PAID', 'PICKUP')).toEqual([]);
    expect(allowedTransitions('PAID', 'AGENCY')).toEqual(['PROCESSING']);
    expect(orderStatusLabelsFor('PICKUP').PAID).toBe('Listo para recoger');
    expect(orderStatusLabelsFor('PICKUP').DELIVERED).toBe('Recogido');
    expect(orderStatusLabelsFor('AGENCY').PAID).toBe('Pagado');
    expect(customerOrderHint('PAID', 'PICKUP')).toContain('código de retiro');
    expect(orderProgress('PAID', 'PICKUP')).toBe(50);
  });
  it('treats expired orders as closed and unpaid', () => {
    expect(statusLabel(orderStatusLabels, 'EXPIRED')).toBe('Vencido');
    expect(statusTone('EXPIRED')).toBe('danger');
    const summary = accountSummary([{ id: '1', status: 'EXPIRED', total: '80.00', details: [] }]);
    expect(summary).toMatchObject({ active: 0, spent: 0, current: null });
  });
  it('labels known states and keeps unknown ones visible', () => {
    expect(statusLabel(orderStatusLabels, 'PAID')).toBe('Pagado');
    expect(statusLabel(orderStatusLabels, 'NUEVO_ESTADO')).toBe('NUEVO_ESTADO');
    expect(statusTone('CANCELLED')).toBe('danger');
    expect(statusTone('PROCESSING')).toBe('info');
  });
});

describe('account dashboard', () => {
  const order = (id: string, status: string, total: number) => ({
    id,
    status,
    total: total.toFixed(2),
    details: [],
  });
  it('counts orders, active ones and confirmed spending', () => {
    const summary = accountSummary([
      order('3', 'PAYMENT_PENDING', 50),
      order('2', 'SHIPPED', 100),
      {
        ...order('4', 'PAID', 20),
        delivery: { method: 'PICKUP' as const, contactName: 'Ana', contactPhone: '987654321' },
      },
      order('1', 'DELIVERED', 30),
      order('0', 'CANCELLED', 999),
    ]);
    expect(summary).toMatchObject({ count: 5, active: 3, readyToPickUp: 1, spent: 150 });
    expect(summary.current?.id).toBe('3');
  });
  it('maps the status to the progress bar', () => {
    expect(orderProgress('PAYMENT_PENDING')).toBe(0);
    expect(orderProgress('SHIPPED')).toBe(75);
    expect(orderProgress('DELIVERED')).toBe(100);
    expect(orderProgress('CANCELLED')).toBe(0);
  });
});

describe('order list date', () => {
  it('shows the day of the order, or a dash without one', async () => {
    const { formatOrderDate } = await import('./orders');
    expect(formatOrderDate(new Date(2026, 10, 25, 10, 30).toISOString())).toMatch(/25.*nov.*2026/);
    expect(formatOrderDate(null)).toBe('—');
  });
});
