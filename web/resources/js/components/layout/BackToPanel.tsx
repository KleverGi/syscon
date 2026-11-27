import { Link } from 'react-router-dom';
import { roleLabel } from '../../lib/auth';
import type { User } from '../../types';
import { ArrowLeftIcon, ChartIcon } from '../icons';

/**
 * Staff browsing the store or their own purchases: a coloured band with a large button back to
 * their work panel, so it is never hidden inside the account menu.
 */
export function BackToPanel({ user, text }: { user: User; text?: string }) {
  const role = roleLabel(
    ['ROLE_SUPERADMIN', 'ROLE_ADMIN', 'ROLE_SELLER'].find((item) => user.roles.includes(item)) ??
      'ROLE_ADMIN',
  );
  return (
    <div className="back-to-panel" role="region" aria-label="Acceso del personal">
      <div className="container back-to-panel-inner">
        <span className="back-to-panel-text">
          <ChartIcon size={20} />
          <span>
            <strong>{role}</strong>
            {text ?? 'Estás viendo la tienda como la ven tus clientes.'}
          </span>
        </span>
        <Link to="/admin" className="back-to-panel-button">
          <ArrowLeftIcon size={18} /> Volver a mi panel de trabajo
        </Link>
      </div>
    </div>
  );
}
