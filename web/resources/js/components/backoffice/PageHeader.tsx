import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftIcon } from '../icons';

/** Title of a backoffice page, with a back arrow to the previous screen (or the panel). */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  const navigate = useNavigate();
  // Opened from a link or a new tab there is nothing to go back to: the arrow leads to the panel.
  const back = () => {
    const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (index > 0) navigate(-1);
    else navigate('/admin');
  };
  return (
    <header className="bo-page-header">
      <button
        type="button"
        className="bo-page-back"
        onClick={back}
        title="Volver"
        aria-label="Volver"
      >
        <ArrowLeftIcon size={20} />
      </button>
      <div className="bo-page-title">
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="bo-page-actions">{actions}</div>}
    </header>
  );
}
