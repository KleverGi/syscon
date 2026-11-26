import { useEffect } from 'react';
import { ArrowLeftIcon } from '../icons';

/**
 * "← Volver a …" above a detail or a form of the backoffice. While it is shown the page displays
 * only that detail or form (no list below), and the page starts at the top.
 */
export function BackToList({ label, onBack }: { label: string; onBack: () => void }) {
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  return (
    <button type="button" className="bo-back" onClick={onBack}>
      <ArrowLeftIcon size={18} /> {label}
    </button>
  );
}
