import type { AdminProduct } from '../types';
import type { Cell, ExportTable } from './spreadsheet';
import { cleanProduct, validateProduct, type ProductInput } from './products';
import { suggestSku } from './sku';

/**
 * Column order of the product CSV. The first seven match the supplier feed accepted by
 * supplier-service; `active` is optional and defaults to published.
 */
export const productCsvColumns = [
  'sku',
  'name',
  'price',
  'stock',
  'imageUrl',
  'brand',
  'category',
  'active',
  'description',
  'specifications',
] as const;
type Column = (typeof productCsvColumns)[number];
// The code (sku) may be left empty: it is generated from the category and brand.
const required: Column[] = ['name', 'price', 'stock'];
/** Spanish headers accepted as well. */
const aliases: Record<string, Column> = {
  codigo: 'sku',
  código: 'sku',
  'codigo de producto': 'sku',
  'código de producto': 'sku',
};
const columnFor = (name: string) =>
  aliases[name.toLowerCase()] ??
  productCsvColumns.find((item) => item.toLowerCase() === name.toLowerCase());

export const MAX_IMPORT_ROWS = 500;

export type ImportRow = {
  /** Line number in the file, counting the header as line 1. */
  line: number;
  input: ProductInput;
  errors: string[];
  action: 'create' | 'update';
  /** The file had no code for this row: one was generated. */
  generatedSku?: boolean;
};

export type ImportPreview = { fileErrors: string[]; rows: ImportRow[] };

/** Accepts 1234.5 and 1234,50 (decimal comma); rejects thousands separators. */
function parseNumber(value: string) {
  const text = value.trim();
  if (!/^-?\d+([.,]\d+)?$/.test(text)) return Number.NaN;
  return Number(text.replace(',', '.'));
}

function parseActive(value: string | undefined) {
  const text = (value ?? '').trim().toLowerCase();
  if (!text || ['true', '1', 'si', 'sí', 'yes'].includes(text)) return true;
  if (['false', '0', 'no'].includes(text)) return false;
  return null;
}

const fieldLabels: Record<string, string> = {
  sku: 'Código de producto',
  name: 'Nombre',
  price: 'Precio',
  stock: 'Stock',
  imageUrl: 'Imagen',
  category: 'Categoría',
  brand: 'Marca',
  description: 'Descripción',
  specifications: 'Características técnicas',
};

/**
 * Checks every row of a product sheet (Excel or CSV, already read as text cells) before
 * anything is sent to the backend.
 */
export function previewProductImport(
  table: string[][],
  publishedSkus: Iterable<string>,
): ImportPreview {
  if (!table.length) return { fileErrors: ['El archivo está vacío.'], rows: [] };
  const header = table[0].map((name) => name.trim());
  const index = new Map<string, number>();
  header.forEach((name, position) => {
    const column = columnFor(name);
    if (column) index.set(column, position);
  });
  const missing = required.filter((column) => !index.has(column));
  if (missing.length)
    return {
      fileErrors: [`Faltan columnas obligatorias: ${missing.join(', ')}.`],
      rows: [],
    };
  const fileErrors: string[] = [];
  // "foto" holds the picture embedded by the Excel export; the importer reads imageUrl instead.
  const unknown = header.filter(
    (name) => name && name.toLowerCase() !== 'foto' && !columnFor(name),
  );
  if (unknown.length)
    fileErrors.push(`Se ignorarán las columnas desconocidas: ${unknown.join(', ')}.`);
  const body = table.slice(1);
  if (body.length > MAX_IMPORT_ROWS)
    return {
      fileErrors: [
        `El archivo tiene ${body.length} filas; el máximo por importación es ${MAX_IMPORT_ROWS}.`,
      ],
      rows: [],
    };

  const published = new Set(publishedSkus);
  const seen = new Map<string, number>();
  // Generated codes must not take one that is in use or written further down the file.
  const taken = new Set(published);
  const cell = (row: string[], column: Column) => {
    const position = index.get(column);
    return position === undefined ? '' : (row[position] ?? '');
  };
  body.forEach((row) => {
    const sku = cell(row, 'sku').trim();
    if (sku) taken.add(sku);
  });
  const rows = body.map((row, offset): ImportRow => {
    const line = offset + 2;
    const typedSku = cell(row, 'sku').trim();
    const generatedSku = typedSku
      ? null
      : suggestSku(cell(row, 'category'), cell(row, 'name'), taken);
    if (generatedSku) taken.add(generatedSku);
    const active = parseActive(cell(row, 'active'));
    const input = cleanProduct({
      sku: generatedSku ?? typedSku,
      name: cell(row, 'name'),
      price: parseNumber(cell(row, 'price')),
      stock: parseNumber(cell(row, 'stock')),
      imageUrl: cell(row, 'imageUrl'),
      category: cell(row, 'category'),
      brand: cell(row, 'brand'),
      active: active ?? true,
      ...(index.has('description') ? { description: cell(row, 'description').trim() || null } : {}),
      ...(index.has('specifications')
        ? { specifications: cell(row, 'specifications').trim() || null }
        : {}),
    });
    const errors = Object.entries(validateProduct(input)).map(
      ([field, message]) => `${fieldLabels[field] ?? field}: ${message}`,
    );
    if (active === null) errors.push('Activo: usa true/false, sí/no o 1/0.');
    if (input.sku) {
      const first = seen.get(input.sku);
      if (first)
        errors.push(`Código repetido en el archivo (primera aparición en la línea ${first}).`);
      else seen.set(input.sku, line);
    }
    return {
      line,
      input,
      errors,
      action: published.has(input.sku) ? 'update' : 'create',
      ...(generatedSku ? { generatedSku: true } : {}),
    };
  });
  if (!rows.length) fileErrors.push('El archivo solo contiene la cabecera.');
  return { fileErrors, rows };
}

/** Every product in the importer's columns, so an exported Excel file can be imported back. */
export function productsTable(products: AdminProduct[]): ExportTable {
  return {
    title: 'Catálogo de productos',
    headers: [...productCsvColumns],
    textColumns: [0],
    images: products.map((product) => product.imageUrl),
    rows: products.map((product): Cell[] => [
      product.sku,
      product.name,
      Number(Number(product.price).toFixed(2)),
      product.physicalStock,
      product.imageUrl ?? '',
      product.brand ?? '',
      product.category ?? '',
      product.active,
      product.description ?? '',
      product.specifications ?? '',
    ]),
  };
}

/** Readable catalog for PDF: the long text columns are left out. */
export function productsReport(products: AdminProduct[]): ExportTable {
  return {
    title: 'Catálogo de productos',
    headers: [
      'Código de producto',
      'Producto',
      'Categoría',
      'Marca',
      'Precio',
      'Stock físico',
      'Publicado',
    ],
    numericColumns: [4, 5],
    images: products.map((product) => product.imageUrl),
    rows: products.map((product) => [
      product.sku,
      product.name,
      product.category ?? '',
      product.brand ?? '',
      Number(product.price).toFixed(2),
      product.physicalStock,
      product.active,
    ]),
  };
}

/** Empty import sheet with one example row; offered only as Excel. */
export const productTemplate = (): ExportTable => ({
  title: 'Plantilla de productos',
  headers: [...productCsvColumns],
  textColumns: [0],
  rows: [
    [
      'CAM-FHI-001',
      'Cámara IP Full HD para interiores',
      199,
      10,
      '',
      'Demo Vistra',
      'Cámaras IP',
      true,
      '',
      '',
    ],
    [
      '',
      'Router Wi-Fi 6 AX1500 (código vacío: se genera solo)',
      249.9,
      5,
      '',
      'TP-Link',
      'Routers',
      true,
      '',
      '',
    ],
  ],
});
