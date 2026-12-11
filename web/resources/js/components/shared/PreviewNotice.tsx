import { useEffect, useState, type MouseEvent } from 'react';
import { isSuperadmin } from '../../lib/auth';
import type { User } from '../../types';

const EVENT = 'syscon:store-preview';

/** Shows the "superadmin doesn't buy" notice for a few seconds. */
export const notifyPreview = () => window.dispatchEvent(new Event(EVENT));

/**
 * The superadmin sees the store exactly as customers do, buttons included, but doesn't buy:
 * a buying click shows the notice instead. Returns true when the click was stopped.
 */
export function stopPreviewPurchase(user: User | null | undefined, event?: MouseEvent) {
  if (!isSuperadmin(user ?? null)) return false;
  event?.preventDefault();
  notifyPreview();
  return true;
}

/** The notice itself; the store header mounts it once. */
export function PreviewNotice() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let timer: number | undefined;
    const show = () => {
      setShown(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setShown(false), 4000);
    };
    window.addEventListener(EVENT, show);
    return () => {
      window.removeEventListener(EVENT, show);
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div className="preview-notice" role="status" aria-live="polite" hidden={!shown}>
      {shown && (
        <>
          <strong>Vista de superadministrador</strong>
          Ves la tienda igual que tus clientes, pero desde esta cuenta no se compra: usa una cuenta
          de cliente.
        </>
      )}
    </div>
  );
}
