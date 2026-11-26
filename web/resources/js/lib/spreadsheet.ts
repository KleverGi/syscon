/**
 * Excel (.xlsx) and PDF files for the back office. The libraries are loaded on demand so
 * they only weigh on the pages, and the moment, that actually export or import.
 */

export type Cell = string | number | boolean | null | undefined;

export type ExportTable = {
  /** Shown as the PDF heading and used as the Excel sheet name. */
  title: string;
  headers: string[];
  rows: Cell[][];
  /** Zero-based columns written as text in Excel, so codes like 00123 keep their zeros. */
  textColumns?: number[];
  /** Zero-based columns aligned right in the PDF. */
  numericColumns?: number[];
  /**
   * Photo URL of each row. When present, a "foto" column is added at the end (Excel) or at
   * the start (PDF) with the picture; rows whose photo cannot be read stay blank.
   */
  images?: (string | null | undefined)[];
};

export type ExportFormat = 'xlsx' | 'pdf';

export const exportFormats: { value: ExportFormat; label: string }[] = [
  { value: 'xlsx', label: 'Excel' },
  { value: 'pdf', label: 'PDF' },
];

function save(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

type Picture = { data: string; width: number; height: number };

/**
 * Platform photos (images/ and storage/ folders on another origin) are read through the
 * back-office gateway, because the browser cannot read cross-origin pixels; any other URL
 * is tried directly and skipped when its host does not allow it.
 */
export function imageSource(url: string, origin = window.location.origin) {
  try {
    const parsed = new URL(url, origin);
    if (!/^https?:$/.test(parsed.protocol)) return null;
    if (parsed.origin !== origin && /^\/(images|storage)\//.test(parsed.pathname))
      return `/web-api/admin/product-image?path=${encodeURIComponent(parsed.pathname)}`;
    return parsed.href;
  } catch {
    return null;
  }
}

/** Downloads a photo and turns it into a small JPEG (also works for webp and svg). */
async function loadPicture(url: string): Promise<Picture | null> {
  const source = imageSource(url);
  if (!source) return null;
  try {
    const response = await fetch(source, { credentials: 'same-origin' });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) return null;
    const objectUrl = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      const width = image.naturalWidth || 200;
      const height = image.naturalHeight || 200;
      const scale = Math.min(1, 200 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return {
        data: canvas.toDataURL('image/jpeg', 0.85),
        width: canvas.width,
        height: canvas.height,
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

/** Loads every photo, six at a time, downloading repeated URLs only once. */
async function loadPictures(urls: (string | null | undefined)[]) {
  const unique = [...new Set(urls.filter((url): url is string => Boolean(url)))];
  const results = new Map<string, Picture | null>();
  let next = 0;
  const worker = async () => {
    while (next < unique.length) {
      const url = unique[next++];
      results.set(url, await loadPicture(url));
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return urls.map((url) => (url ? (results.get(url) ?? null) : null));
}

/** Size that fits a picture inside a square box, keeping its proportions. */
function fit(picture: Picture, box: number) {
  const scale = box / Math.max(picture.width, picture.height);
  return { width: picture.width * scale, height: picture.height * scale };
}

/** Excel limits sheet names to 31 characters and forbids a few symbols. */
const sheetName = (title: string) => title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Hoja1';

type Workbook = import('exceljs').Workbook;

/** Adds one formatted sheet: blue header, frozen first row, filter and column widths. */
function addSheet(workbook: Workbook, table: ExportTable, filter = true) {
  const sheet = workbook.addWorksheet(sheetName(table.title), {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.addRow(table.headers);
  table.rows.forEach((row) => sheet.addRow(row.map((value) => value ?? '')));
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
  table.headers.forEach((name, index) => {
    const column = sheet.getColumn(index + 1);
    const longest = Math.max(
      name.length,
      ...table.rows.map((row) => String(row[index] ?? '').split('\n')[0].length),
    );
    column.width = Math.min(70, Math.max(10, longest + 2));
    if (table.textColumns?.includes(index)) column.numFmt = '@';
  });
  if (filter)
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: table.headers.length },
    };
  return sheet;
}

/**
 * Downloads an .xlsx whose first sheet is `table` (the one the importer reads);
 * `extraSheets` follow it, e.g. a guide.
 */
export async function downloadExcel(
  filename: string,
  table: ExportTable,
  extraSheets: ExportTable[] = [],
) {
  const [{ default: ExcelJS }, pictures] = await Promise.all([
    import('exceljs'),
    table.images ? loadPictures(table.images) : Promise.resolve(null),
  ]);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SYSCON';
  const sheet = addSheet(workbook, table);
  if (pictures) {
    const column = table.headers.length;
    sheet.getRow(1).getCell(column + 1).value = 'foto';
    sheet.getColumn(column + 1).width = 12;
    pictures.forEach((picture, index) => {
      if (!picture) return;
      sheet.getRow(index + 2).height = 60;
      const id = workbook.addImage({ base64: picture.data, extension: 'jpeg' });
      sheet.addImage(id, {
        tl: { col: column + 0.1, row: index + 1 + 0.1 },
        ext: fit(picture, 72),
        editAs: 'oneCell',
      });
    });
  }
  extraSheets.forEach((extra) => addSheet(workbook, extra, false));
  const buffer = await workbook.xlsx.writeBuffer();
  save(
    filename,
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );
}

const pdfText = (value: Cell) =>
  typeof value === 'boolean' ? (value ? 'Sí' : 'No') : String(value ?? '');

export async function downloadPdf(filename: string, table: ExportTable) {
  const [{ jsPDF }, { autoTable }, pictures] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    table.images ? loadPictures(table.images) : Promise.resolve(null),
  ]);
  const shift = pictures ? 1 : 0;
  const wide = table.headers.length + shift > 5;
  const doc = new jsPDF({ orientation: wide ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.text(table.title, 40, 40);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(
    `SYSCON · generado el ${new Date().toLocaleString('es-PE')} · ${table.rows.length} filas`,
    40,
    56,
  );
  const columnStyles: Record<
    number,
    { halign?: 'right'; cellWidth?: number; minCellHeight?: number }
  > = Object.fromEntries(
    (table.numericColumns ?? []).map((index) => [index + shift, { halign: 'right' as const }]),
  );
  if (pictures) columnStyles[0] = { cellWidth: 52, minCellHeight: 48 };
  autoTable(doc, {
    startY: 68,
    head: [pictures ? ['Foto', ...table.headers] : table.headers],
    body: table.rows.map((row) => (pictures ? ['', ...row.map(pdfText)] : row.map(pdfText))),
    styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak', valign: 'middle' },
    headStyles: { fillColor: [31, 78, 121] },
    columnStyles,
    didDrawCell: (data) => {
      if (!pictures || data.section !== 'body' || data.column.index !== 0) return;
      const picture = pictures[data.row.index];
      if (!picture) return;
      const size = fit(picture, Math.min(data.cell.width, data.cell.height) - 6);
      doc.addImage(
        picture.data,
        'JPEG',
        data.cell.x + (data.cell.width - size.width) / 2,
        data.cell.y + (data.cell.height - size.height) / 2,
        size.width,
        size.height,
      );
    },
    didDrawPage: () => {
      doc.setFontSize(8);
      doc.setTextColor(120);
      doc.text(
        `Página ${doc.getNumberOfPages()}`,
        doc.internal.pageSize.getWidth() - 80,
        doc.internal.pageSize.getHeight() - 20,
      );
    },
  });
  save(filename, doc.output('blob'));
}

/** Downloads the table in the chosen format; `basename` has no extension. */
export const downloadTable = (format: ExportFormat, basename: string, table: ExportTable) =>
  format === 'pdf'
    ? downloadPdf(`${basename}.pdf`, table)
    : downloadExcel(`${basename}.xlsx`, table);

/** Plain text of an ExcelJS cell value (rich text, formulas, links and dates included). */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value !== 'object') return String(value);
  const object = value as Record<string, unknown>;
  if (Array.isArray(object.richText))
    return (object.richText as { text: string }[]).map((part) => part.text).join('');
  if ('result' in object) return cellText(object.result);
  if ('text' in object) return cellText(object.text);
  return '';
}

/** Reads the first sheet of an .xlsx file as rows of text, skipping blank rows. */
export async function readExcel(file: Blob): Promise<string[][]> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const rows: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = Array.isArray(row.values) ? row.values.slice(1) : [];
    const cells = Array.from({ length: values.length }, (_, index) => cellText(values[index]));
    if (cells.some((cell) => cell.trim())) rows.push(cells);
  });
  return rows;
}
