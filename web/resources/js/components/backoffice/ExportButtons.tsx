import { useState } from 'react';
import {
  downloadTable,
  exportFormats,
  type ExportFormat,
  type ExportTable,
} from '../../lib/spreadsheet';

/**
 * Lets the administrator choose the export format (Excel or PDF) before downloading.
 * `table` is built only when a button is pressed, so it always reflects the current filters;
 * it receives the chosen format, for pages whose PDF shows fewer columns than the Excel file.
 */
export function ExportButtons({
  basename,
  table,
  label = 'Exportar',
  primary = false,
  disabled = false,
}: {
  basename: string;
  table: (format: ExportFormat) => ExportTable;
  label?: string;
  primary?: boolean;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState('');

  const run = async (format: ExportFormat) => {
    setBusy(format);
    setError('');
    try {
      await downloadTable(format, basename, table(format));
    } catch (e) {
      setError(`No se pudo generar el archivo: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="bo-export" role="group" aria-label={`${label} en Excel o PDF`}>
      {exportFormats.map((format, index) => (
        <button
          key={format.value}
          type="button"
          className={`button ${primary && index === 0 ? 'button-primary' : 'button-secondary'}`}
          disabled={disabled || busy !== null}
          onClick={() => run(format.value)}
        >
          {busy === format.value ? 'Generando…' : `${label} ${format.label}`}
        </button>
      ))}
      {error && (
        <small className="field-error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
