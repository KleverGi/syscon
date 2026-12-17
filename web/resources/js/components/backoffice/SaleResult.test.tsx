import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { SaleResult } from './SaleResult';
import { savedPrintFormat } from './PrintReceiptDialog';
import type { Invoice, StoreSale } from '../../types';

const sale = {
  id: '11111111-1111-4111-8111-111111111111',
  total: '5.00',
  createdAt: null,
  details: [
    {
      productId: 'p1',
      name: 'Producto de prueba',
      quantity: 1,
      unitPrice: '5.00',
      lineTotal: '5.00',
    },
  ],
  taxes: null,
  payment: { provider: 'CASH' },
} as unknown as StoreSale;

const invoice = {
  id: '22222222-2222-4222-8222-222222222222',
  type: '03',
  serialNumber: 'B001-12',
  status: 'ACCEPTED',
} as unknown as Invoice;

const render = (withInvoice: boolean, noReceipt = false) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <SaleResult
        sale={sale}
        invoice={withInvoice ? invoice : null}
        invoiceError=""
        change={5}
        noReceipt={noReceipt}
        onNew={() => undefined}
      />
    </MemoryRouter>,
  );

describe('SaleResult print window', () => {
  it('opens on its own with A4 and ticket when the sale has a boleta', () => {
    const html = render(true);
    expect(html).toContain('class="print-dialog"');
    expect(html).toContain('Imprimir comprobante');
    expect(html).toContain('B001-12');
    expect(html).toContain('<strong>Ticket</strong>');
    expect(html).toContain('<strong>A4</strong>');
    expect(html).toContain(`/web-api/admin/invoices/${invoice.id}/ticket`);
  });

  it('does not appear for a sale without receipt', () => {
    expect(render(false, true)).not.toContain('print-dialog');
  });

  it('starts with the ticket when nothing was chosen before', () => {
    expect(savedPrintFormat()).toBe('ticket');
  });
});
