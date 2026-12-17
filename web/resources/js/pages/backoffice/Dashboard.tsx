import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { StatCard } from '../../components/backoffice/StatCard';
import { PendingTask } from '../../components/backoffice/PendingTask';
import {
  AlertIcon,
  ArrowRightIcon,
  BoltIcon,
  BoxIcon,
  BuildingIcon,
  CashIcon,
  ChartIcon,
  ClockIcon,
  ReceiptIcon,
  TagIcon,
  TruckIcon,
} from '../../components/icons';
import { can, displayName, permissions, roleLabel } from '../../lib/auth';
import { groupProducts } from '../../lib/catalog';
import { api } from '../../services/api';
import { money, useShop } from '../../state';
import { SalesOverview } from '../../components/backoffice/SalesOverview';
import { useData, ErrorBox, Loading } from '../../ui';

const today = new Intl.DateTimeFormat('es-PE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** Greeting by the hour of the day in the browser's time zone. */
const greeting = (hour: number) =>
  hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';

type Shortcut = { to: string; title: string; text: string; icon: ReactElement };

/** The seller's cash register: open or closed, the cash that should be in it and today's sales. */
function CashToday() {
  const { data: cash, loading, error, reload } = useData(api.cashCurrent, [], { refreshEvery: 60 });
  if (loading) return <Loading />;
  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!cash) {
    return (
      <div className="bo-stats">
        <StatCard
          label="Caja"
          icon={<CashIcon />}
          tone="red"
          value="Cerrada"
          hint="Ábrela con tu fondo inicial para empezar a vender."
          to="/admin/caja"
        />
      </div>
    );
  }
  const sales = cash.byMethod.reduce((sum, item) => sum + item.payments, 0);
  const total = cash.byMethod.reduce((sum, item) => sum + Number(item.total), 0);
  const since = cash.openedAt
    ? new Date(cash.openedAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })
    : null;
  return (
    <div className="bo-stats">
      <StatCard
        label="Caja"
        icon={<CashIcon />}
        tone="green"
        value="Abierta"
        hint={since ? `Desde las ${since}` : undefined}
        to="/admin/caja"
      />
      <StatCard
        label="Ventas de la caja"
        icon={<ReceiptIcon />}
        tone="blue"
        value={sales}
        hint={sales === 1 ? '1 cobro registrado' : `${sales} cobros registrados`}
        to="/admin/caja"
      />
      <StatCard
        label="Total cobrado"
        icon={<ChartIcon />}
        tone="violet"
        value={money(total)}
        hint="Efectivo, tarjeta, Yape, Plin y transferencias"
        to="/admin/caja"
      />
      <StatCard
        label="Efectivo esperado"
        icon={<ClockIcon />}
        tone="cyan"
        value={money(Number(cash.expectedCash))}
        hint="Fondo inicial + efectivo cobrado ± movimientos"
        to="/admin/caja"
      />
    </div>
  );
}

export function Dashboard() {
  const { user } = useShop();
  // The catalog figures are for whoever manages products or reads reports, not for the counter.
  const catalog = can(user, permissions.catalogWrite) || can(user, permissions.reportsView);
  const seller = Boolean(user?.roles.includes('ROLE_SELLER'));
  const { data, loading, error, reload } = useData(
    () => (catalog ? api.products() : Promise.resolve([])),
    [catalog],
  );
  const outOfStock = data?.filter((product) => product.stock < 1) ?? [];
  const inventory = can(user, permissions.catalogWrite) ? '/admin/existencias' : undefined;
  const now = new Date();
  const date = today.format(now);

  const shortcuts = [
    can(user, permissions.salesCreate) && {
      to: '/admin/venta-directa',
      title: 'Venta directa',
      text: 'Registra una venta en mostrador, revisa el cobro y su comprobante.',
      icon: <BoltIcon />,
    },
    can(user, permissions.invoicesSubmit) && {
      to: '/admin/facturacion',
      title: 'Comprobantes',
      text: 'Selecciona un pedido o consulta su documento. Revisa el resultado de emisión.',
      icon: <ReceiptIcon />,
    },
  ].filter((item): item is Shortcut => Boolean(item));

  // Quick actions in the welcome banner, limited to what this account may do.
  const quick = [
    can(user, permissions.salesCreate) && { to: '/admin/venta-directa', label: 'Nueva venta' },
    can(user, permissions.reportsView) && { to: '/admin/reportes/ventas', label: 'Ver reportes' },
  ].filter((item): item is { to: string; label: string } => Boolean(item));

  return (
    <>
      <section className="bo-welcome" aria-labelledby="bo-welcome-title">
        <div>
          <p className="bo-welcome-date">{date.charAt(0).toUpperCase() + date.slice(1)}</p>
          <h1 id="bo-welcome-title">
            {greeting(now.getHours())}, {user ? displayName(user) : 'equipo'}
          </h1>
          <p>
            {seller
              ? 'Este es tu turno de hoy en la tienda.'
              : 'Este es el resumen de tu negocio hoy.'}
            {user?.roles[0] && <> Ingresaste como {roleLabel(user.roles[0]).toLowerCase()}.</>}
          </p>
        </div>
        <div className="bo-welcome-actions">
          {quick.map((item, index) => (
            <Link
              key={item.to}
              to={item.to}
              className={index === 0 ? 'bo-welcome-primary' : 'bo-welcome-secondary'}
            >
              {item.label}
            </Link>
          ))}
          <Link to="/admin/mi-acceso" className="bo-welcome-secondary">
            Mi acceso
          </Link>
        </div>
      </section>

      {(shortcuts.length > 0 || can(user, permissions.ordersManage)) && (
        <section className="bo-daily-tasks" aria-labelledby="daily-tasks-title">
          <h2 className="bo-section-title" id="daily-tasks-title">
            Atención diaria
          </h2>
          <div className="bo-shortcuts">
            {can(user, permissions.ordersManage) && (
              <>
                <PendingTask
                  title="Productos por entregar"
                  to="/admin/pedidos?vista=oficina&etapa=pendientes"
                  description="Compras pagadas que el cliente recoge en la oficina con su código y DNI."
                  icon={<BoxIcon />}
                  tone="blue"
                  load={() => api.adminOrders({ pickup: 'pending', page: 1 })}
                />
                <PendingTask
                  title="Pedidos por preparar"
                  to="/admin/pedidos?vista=envios&etapa=alistar"
                  description="Envíos a provincia pagados que hay que alistar y despachar por agencia."
                  icon={<TruckIcon />}
                  tone="amber"
                  load={() =>
                    api.adminOrders({ delivery: 'AGENCY', status: 'PAID,PROCESSING', page: 1 })
                  }
                />
              </>
            )}
            {shortcuts.map((item) => (
              <Link key={item.to} to={item.to} className="bo-shortcut tone-violet">
                <span className="bo-shortcut-head">
                  <span className="bo-stat-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <strong>{item.title}</strong>
                </span>
                <span>{item.text}</span>
                <span className="bo-shortcut-go" aria-hidden="true">
                  Abrir <ArrowRightIcon size={14} />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {can(user, permissions.reportsView) && (
        <>
          <h2 className="bo-section-title">Rendimiento de ventas</h2>
          <SalesOverview />
        </>
      )}

      {can(user, permissions.cashManage) && (
        <>
          <h2 className="bo-section-title">Mi caja</h2>
          <CashToday />
        </>
      )}

      {catalog && (
        <div className="bo-catalog-heading">
          <h2 className="bo-section-title">Catálogo</h2>
        </div>
      )}
      {!catalog ? null : loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox message={error} retry={reload} />
      ) : (
        data && (
          <>
            <div className="bo-stats">
              <StatCard
                label="Productos publicados"
                icon={<BoxIcon />}
                tone="blue"
                value={data.length}
                to={inventory}
              />
              <StatCard
                label="Sin stock"
                icon={<AlertIcon />}
                tone={outOfStock.length ? 'red' : 'green'}
                value={outOfStock.length}
                hint={
                  data.length
                    ? `${Math.round((outOfStock.length / data.length) * 100)}% del catálogo`
                    : undefined
                }
                to={inventory && `${inventory}?stock=sin-stock`}
              />
              <StatCard
                label="Categorías"
                icon={<TagIcon />}
                tone="violet"
                value={groupProducts(data, 'category').length}
              />
              <StatCard
                label="Marcas"
                icon={<BuildingIcon />}
                tone="cyan"
                value={groupProducts(data, 'brand').length}
              />
            </div>
            {can(user, permissions.reportsView) && (
              <Link to="/admin/reportes" className="bo-report-link">
                <ChartIcon size={18} /> Ver el resumen completo del catálogo
                <ArrowRightIcon size={16} />
              </Link>
            )}
          </>
        )
      )}
    </>
  );
}
