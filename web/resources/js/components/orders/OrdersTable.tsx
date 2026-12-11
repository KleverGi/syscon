import { Link } from 'react-router-dom';
import { invoiceFileUrl } from '../../lib/billing';
import { BoxIcon } from '../icons';
import { formatOrderDate, orderStatusLabelsFor, shortId } from '../../lib/orders';
import { money } from '../../state';
import type { Order } from '../../types';
import { StatusBadge } from '../shared/StatusBadge';
import '../../../css/account.css';

const units = (order: Order) => order.details.reduce((sum, line) => sum + line.quantity, 0);

/** "Mis compras": each purchase with its code, status and, once issued, its boleta or factura. */
export function OrdersTable({ orders }: { orders: Order[] }) {
  return (
    <div className="table-wrap">
      <table className="portal-table">
        <thead>
          <tr>
            <th>Producto</th>
            <th>Compra</th>
            <th>Fecha</th>
            <th>Ítems</th>
            <th>Monto total</th>
            <th>Estado</th>
            <th>Comprobante</th>
            <th className="num">Acción</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const count = units(order);
            return (
              <tr key={order.id}>
                <td>
                  {order.details[0] && (
                    <Link className="portal-product" to={`/pedido/${order.id}`}>
                      <span className="portal-product-thumb">
                        {order.details[0].image ? (
                          <img src={order.details[0].image} alt="" loading="lazy" />
                        ) : (
                          <BoxIcon size={22} />
                        )}
                      </span>
                      <span>
                        <strong>{order.details[0].name}</strong>
                        {order.details.length > 1 && (
                          <small>
                            y {order.details.length - 1}{' '}
                            {order.details.length === 2 ? 'producto más' : 'productos más'}
                          </small>
                        )}
                      </span>
                    </Link>
                  )}
                </td>
                <td className="portal-code">#{shortId(order.id)}</td>
                <td>
                  {order.createdAt ? (
                    <time dateTime={order.createdAt}>{formatOrderDate(order.createdAt)}</time>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  {count} {count === 1 ? 'unidad' : 'unidades'}
                </td>
                <td>
                  <strong>{money(Number(order.total))}</strong>
                </td>
                <td>
                  <StatusBadge
                    status={order.status}
                    labels={orderStatusLabelsFor(order.delivery?.method)}
                  />
                </td>
                <td>
                  {order.receipt ? (
                    <span className="portal-receipt">
                      <small>{order.receipt.serialNumber}</small>
                      <a
                        href={invoiceFileUrl(order.receipt.id, 'pdf', order.id)}
                        target="_blank"
                        rel="noopener"
                        title="Abrir el comprobante en otra pestaña"
                      >
                        Ver
                      </a>
                      <a
                        href={invoiceFileUrl(order.receipt.id, 'pdf', order.id)}
                        download={`${order.receipt.serialNumber}.pdf`}
                        title="Descargar el comprobante en PDF"
                      >
                        Descargar PDF
                      </a>
                    </span>
                  ) : (
                    <span className="muted">
                      {['CANCELLED', 'EXPIRED'].includes(order.status) ? '—' : 'En emisión'}
                    </span>
                  )}
                </td>
                <td className="num">
                  <Link to={`/pedido/${order.id}`}>Ver detalle</Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
