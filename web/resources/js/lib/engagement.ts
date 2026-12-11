import type { HistoryEntry, QuestionStatus } from '../types';

/** How each question state reads to its author ("Mis preguntas"). */
export const questionStatusLabels: Record<QuestionStatus, string> = {
  PENDING: 'Esperando respuesta',
  ANSWERED: 'Respondida',
  HIDDEN: 'No publicada',
};

/** Staff wording of the same states. */
export const questionAdminLabels: Record<QuestionStatus, string> = {
  PENDING: 'Pendiente',
  ANSWERED: 'Respondida',
  HIDDEN: 'Oculta',
};

/** Word shown next to the stars a customer picks. */
export const ratingLabels: Record<number, string> = {
  1: 'Muy malo',
  2: 'Malo',
  3: 'Regular',
  4: 'Bueno',
  5: 'Excelente',
};

/** Order states whose products the customer can review (the platform checks the same). */
export const REVIEWABLE_STATUSES = ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'];

export const MAX_QUESTION = 500;
export const MAX_COMMENT = 1000;

/** "4.5": one decimal, with the decimal point Peru uses (like the store prices). */
export const formatAverage = (average: number) =>
  average.toLocaleString('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/** "Hoy", "Ayer" or the long date, as the history groups the visits. */
export function dayLabel(value: string, now = new Date()) {
  const date = new Date(value);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(date) === dayKey(now)) return 'Hoy';
  if (dayKey(date) === dayKey(yesterday)) return 'Ayer';
  return new Intl.DateTimeFormat('es-PE', {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(date);
}

/** History entries (already newest first) grouped by the day they were seen. */
export function groupByDay(entries: HistoryEntry[], now = new Date()) {
  const groups: { label: string; entries: HistoryEntry[] }[] = [];
  for (const entry of entries) {
    const label = dayLabel(entry.viewedAt, now);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.entries.push(entry);
    else groups.push({ label, entries: [entry] });
  }
  return groups;
}

/** Share of reviews with a number of stars, as a whole percentage for the bar. */
export const sharePercent = (part: number, total: number) =>
  total ? Math.round((part / total) * 100) : 0;

/** "Hace 3 semanas": how long ago a review was written, as the product page shows it. */
export function timeAgo(value: string, now = new Date()) {
  const days = Math.floor((now.getTime() - new Date(value).getTime()) / 86_400_000);
  const plural = (n: number, one: string, many: string) => `Hace ${n} ${n === 1 ? one : many}`;
  if (days < 1) return 'Hoy';
  if (days < 7) return plural(days, 'día', 'días');
  if (days < 30) return plural(Math.floor(days / 7), 'semana', 'semanas');
  if (days < 365) return plural(Math.floor(days / 30), 'mes', 'meses');
  return plural(Math.floor(days / 365), 'año', 'años');
}
