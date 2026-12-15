import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export type StatTone = 'blue' | 'green' | 'amber' | 'violet' | 'red' | 'cyan';

/** Headline figure; the optional icon sits in a tinted badge whose color tells the area apart. */
export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'blue',
  to,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: StatTone;
  /** Opens this section when the card is pressed. */
  to?: string;
}) {
  const className = `bo-stat tone-${tone}${icon ? ' has-icon' : ''}`;
  const content = (
    <>
      {icon && (
        <span className="bo-stat-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="bo-stat-label">{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </>
  );
  return to ? (
    <Link to={to} className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}
