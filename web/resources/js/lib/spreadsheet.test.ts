import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { previewProductImport, productTemplate } from './productCsv';
import { cellText, imageSource, readExcel } from './spreadsheet';

describe('excel import', () => {
  it('reads the template written as .xlsx back into a valid import row', async () => {
    const template = productTemplate();
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Plantilla');
    sheet.addRow([...template.headers, 'foto']);
    template.rows.forEach((row) => sheet.addRow(row));
    sheet.addRow([]);
    const buffer = await workbook.xlsx.writeBuffer();
    const table = await readExcel(new Blob([buffer]));
    expect(table).toHaveLength(3);
    const { fileErrors, rows } = previewProductImport(table, []);
    expect(fileErrors).toEqual([]);
    expect(rows[0]).toMatchObject({ action: 'create', errors: [] });
    expect(rows[0].input).toMatchObject({
      sku: 'CAM-FHI-001',
      price: 199,
      stock: 10,
      active: true,
    });
  });
  it('turns rich text, formulas and links into plain text', () => {
    expect(cellText({ richText: [{ text: 'Ro' }, { text: 'uter' }] })).toBe('Router');
    expect(cellText({ formula: 'A1*2', result: 20 })).toBe('20');
    expect(cellText({ text: 'foto', hyperlink: 'https://x.test' })).toBe('foto');
    expect(cellText(null)).toBe('');
  });
});

describe('export photos', () => {
  it('reads platform photos through the gateway and leaves other hosts as they are', () => {
    const origin = 'http://127.0.0.1:8001';
    expect(imageSource('http://127.0.0.1:8000/images/products/a.webp', origin)).toBe(
      '/web-api/admin/product-image?path=%2Fimages%2Fproducts%2Fa.webp',
    );
    expect(imageSource('https://cdn.test/a.png', origin)).toBe('https://cdn.test/a.png');
    expect(imageSource('javascript:alert(1)', origin)).toBeNull();
  });
});

describe('template codes', () => {
  it('generates the code of the template row left empty', async () => {
    const template = productTemplate();
    const table = [
      template.headers,
      ...template.rows.map((row) => row.map((c) => String(c ?? ''))),
    ];
    const { rows } = previewProductImport(table, []);
    expect(rows[1]).toMatchObject({ generatedSku: true, errors: [] });
    expect(rows[1].input.sku).toBe('RTR-WF6-001');
  });
});
