import { useEffect, useState, type MouseEvent } from 'react';
import { isStorePreview, isSuperadmin } from '../../lib/auth';
import type { User } from '../../types';

const EVENT = 'syscon:store-preview';

/** Shows the "staff doesn't buy" notice for a few seconds; `superadmin` picks its title. */
export const notifyPreview = (superadmin = false) =>
  window.dispatchEvent(new CustomEvent(EVENT, { detail: superadmin }));

/**
 * The superadmin and the admin see the store exactly as customers do, buttons included, but
 * don't buy, pay, ask or review: such a click shows the notice instead. Returns true when the
 * click was stopped.
 */
export function stopPreviewPurchase(user: User | null | undefined, event?: MouseEvent) {
  if (!isStorePreview(user ?? null)) return false;
  event?.preventDefault();
  notifyPreview(isSuperadmin(user ?? null));
  return true;
}

/** The notice itself; the store header mounts it once. */
export function PreviewNotice() {
  const [shown, setShown] = useState<false | 'superadmin' | 'admin'>(false);
  useEffect(() => {
    let timer: number | undefined;
    const show = (event: Event) => {
      setShown((event as CustomEvent<boolean>).detail ? 'superadmin' : 'admin');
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
          <strong>
            Vista de {shown === 'superadmin' ? 'superadministrador' : 'administrador'}
          </strong>
          Ves todas las ventanas de la tienda igual que tus clientes, pero desde esta cuenta no se
          compra, no se paga, no se pregunta ni se opina: usa una cuenta de cliente.
        </>
      )}
    </div>
  );
}
