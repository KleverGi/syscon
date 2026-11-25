import { useId, useState } from 'react';
import { ratingLabels } from '../../lib/engagement';

const StarShape = ({ fill }: { fill: 'full' | 'half' | 'empty' }) => {
  const id = useId();
  return (
    <svg width="1em" height="1em" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {fill === 'half' && (
        <defs>
          <linearGradient id={id}>
            <stop offset="50%" stopColor="currentColor" />
            <stop offset="50%" stopColor="transparent" />
          </linearGradient>
        </defs>
      )}
      <path
        d="m12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9Z"
        fill={fill === 'full' ? 'currentColor' : fill === 'half' ? `url(#${id})` : 'none'}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/** Read-only stars for a rating, with halves; the text alternative says the exact value. */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  const rounded = Math.round(value * 2) / 2;
  return (
    <span
      className="stars"
      style={{ fontSize: size }}
      role="img"
      aria-label={`${rounded} de 5 estrellas`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <StarShape
          key={star}
          fill={rounded >= star ? 'full' : rounded >= star - 0.5 ? 'half' : 'empty'}
        />
      ))}
    </span>
  );
}

/**
 * Picking 1 to 5 stars: a radio group, so it works with the keyboard (arrow keys) and screen
 * readers; hovering previews the choice.
 */
export function StarInput({
  value,
  onChange,
  name,
}: {
  value: number;
  onChange: (value: number) => void;
  name: string;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="star-input">
      <div
        className="star-input-stars"
        role="radiogroup"
        aria-label="Calificación"
        onMouseLeave={() => setHover(0)}
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <label
            key={star}
            onMouseEnter={() => setHover(star)}
            className={shown >= star ? 'is-on' : undefined}
          >
            <input
              type="radio"
              name={name}
              value={star}
              checked={value === star}
              onChange={() => onChange(star)}
              aria-label={`${star} ${star === 1 ? 'estrella' : 'estrellas'}: ${ratingLabels[star]}`}
            />
            <StarShape fill={shown >= star ? 'full' : 'empty'} />
          </label>
        ))}
      </div>
      <span className="star-input-label" aria-hidden="true">
        {shown ? ratingLabels[shown] : 'Elige de 1 a 5 estrellas'}
      </span>
    </div>
  );
}
