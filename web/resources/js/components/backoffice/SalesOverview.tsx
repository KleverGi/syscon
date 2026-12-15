import { useState, type ReactNode } from 'react';
import { SalesAreaChart } from './SalesAreaChart';
import { CartIcon, StoreIcon } from '../icons';
import { defaultPeriod, periodDays } from '../../lib/reports';
import { api } from '../../services/api';
import { money } from '../../state';
import type { SalesSummary } from '../../types';
import { useData, ErrorBox, Loading } from '../../ui';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const longDay = new Intl.DateTimeFormat('es-PE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const shortDay = new Intl.DateTimeFormat('es-PE', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const asDate = (date: string) => new Date(`${date}T12:00:00Z`);

/** Paid sales of today and of the last seven days, split by where they were sold. */
export function SalesOverview() {
  const [periods] = useState(() => {
    const now = new Date();
    return { today: defaultPeriod(now, 1), week: defaultPeriod(now, 7) };
  });
  const { data, loading, error, reload } = useData(() =>
    Promise.all([api.salesSummary(periods.today), api.salesSummary(periods.week)]),
  );
  if (loading) return <Loading />;
  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!data) return null;
  const [today, week] = data;
  return (
    <>
      <div className="bo-sales-grid">
        <ChannelSales
          variant="day"
          title="Ventas de hoy"
          period={longDay.format(asDate(periods.today.from))}
          data={today}
        />
        <ChannelSales
          variant="week"
          title="Ventas de la semana"
          period={`${shortDay.format(asDate(periods.week.from))} – ${shortDay.format(asDate(periods.week.to))}`}
          data={week}
        />
      </div>
      <SalesAreaChart data={week} days={periodDays(periods.week)} />
    </>
  );
}

/** One period: the total of both places and what each one sold, with its share. */
function ChannelSales({
  variant,
  title,
  period,
  data,
}: {
  variant: 'day' | 'week';
  title: string;
  period: string;
  data: SalesSummary;
}) {
  const { WEB: web, STORE: store } = data.sales.byChannel;
  const total = Number(web.total) + Number(store.total);
  const orders = web.orders + store.orders;
  const share = (value: string) => (total > 0 ? Math.round((Number(value) / total) * 100) : 0);
  const rows: { key: string; label: string; icon: ReactNode; total: string; text: string }[] = [
    {
      key: 'web',
      label: 'Tienda web',
      icon: <CartIcon size={18} />,
      total: web.total,
      text: plural(web.orders, 'compra', 'compras'),
    },
    {
      key: 'store',
      label: 'Local',
      icon: <StoreIcon size={18} />,
      total: store.total,
      text: plural(store.orders, 'venta', 'ventas'),
    },
  ];
  return (
    <section className={`bo-sales-card is-${variant}`} aria-label={`${title}, ${period}`}>
      <header className="bo-sales-head">
        <div>
          <h3>{title}</h3>
          <p>{period}</p>
        </div>
        <div className="bo-sales-total">
          <span>Total</span>
          <strong>{money(total)}</strong>
          <small>{plural(orders, 'venta', 'ventas')}</small>
        </div>
      </header>
      <ul className="bo-sales-channels">
        {rows.map((row) => (
          <li key={row.key} className={`is-${row.key}`}>
            <span className="bo-sales-icon" aria-hidden="true">
              {row.icon}
            </span>
            <span className="bo-sales-name">
              <strong>{row.label}</strong>
              <small>{row.text}</small>
            </span>
            <span className="bo-sales-amount">
              <strong>{money(Number(row.total))}</strong>
              <small>{share(row.total)}% del total</small>
            </span>
            <span className="bo-sales-share" aria-hidden="true">
              <span style={{ width: `${share(row.total)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
