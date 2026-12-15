import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExportButtons } from '../../components/backoffice/ExportButtons';
import { PageHeader } from '../../components/backoffice/PageHeader';
import { ProductCell } from '../../components/backoffice/ProductCell';
import { StatCard } from '../../components/backoffice/StatCard';
import { StockBadge } from '../../components/product/StockBadge';
import { Pagination } from '../../components/shared/Pagination';
import { matchesQuery, paginate } from '../../lib/catalog';
import { stockTotals } from '../../lib/inventory';
import { api } from '../../services/api';
import { money } from '../../state';
import { useData, ErrorBox, Loading, Empty } from '../../ui';

const PAGE_SIZE = 25;

export function InventoryAdmin() {
  const { data, loading, error, reload } = useData(api.adminProducts);
  const [query, setQuery] = useState('');
  const [params] = useSearchParams();
  // The panel's "Sin stock" card opens this list already filtered.
  const [onlyOut, setOnlyOut] = useState(params.get('stock') === 'sin-stock');
  const [page, setPage] = useState(1);

  const rows = useMemo(
    () =>
      (data ?? [])
        .filter((product) => matchesQuery(product, query) && (!onlyOut || product.stock < 1))
        .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name, 'es')),
    [data, query, onlyOut],
  );
  const totals = stockTotals(data ?? []);
  const current = paginate(rows, page, PAGE_SIZE);

  const stockTable = () => ({
    title: 'Existencias',
    headers: [
      'Código de producto',
      'Producto',
      'Categoría',
      'Marca',
      'Stock físico',
      'Reservado',
      'Disponible',
      'Precio',
      'Valor disponible a precio de venta',
    ],
    textColumns: [0],
    numericColumns: [4, 5, 6, 7, 8],
    images: rows.map((product) => product.imageUrl),
    rows: rows.map((product) => [
      product.sku,
      product.name,
      product.category ?? '',
      product.brand ?? '',
      product.physicalStock,
      product.reservedStock,
      product.stock,
      Number(Number(product.price).toFixed(2)),
      Number((Math.max(0, product.stock) * Number(product.price)).toFixed(2)),
    ]),
  });

  return (
    <>
      <PageHeader
        title="Existencias"
        description="Stock físico, reservado y disponible de todos los productos. Para sumar unidades, edita el stock físico del producto; los retiros por uso interno se registran en su sección."
        actions={
          rows.length > 0 && (
            <ExportButtons basename="existencias-syscon" table={stockTable} formats={['xlsx']} />
          )
        }
      />
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox message={error} retry={reload} />
      ) : (
        <>
          <div className="bo-stats">
            <StatCard label="Productos registrados" value={totals.products} />
            <StatCard label="Unidades disponibles" value={totals.units} />
            <StatCard label="Productos sin stock" value={totals.outOfStock} />
            <StatCard
              label="Valor a precio de venta"
              value={money(totals.saleValue)}
              hint="Unidades × precio actual; no es un costo."
            />
          </div>
          <section className="bo-card" aria-labelledby="stock-count">
            <div className="bo-filters bo-filters-compact">
              <label className="field">
                Buscar
                <input
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Nombre, código, marca o categoría"
                />
              </label>
              <label className="facet-option">
                <input
                  type="checkbox"
                  checked={onlyOut}
                  onChange={(event) => {
                    setOnlyOut(event.target.checked);
                    setPage(1);
                  }}
                />
                <span>Solo sin stock</span>
              </label>
            </div>
            <p id="stock-count" className="catalog-count">
              {rows.length} {rows.length === 1 ? 'producto' : 'productos'}, ordenados de menor a
              mayor stock
            </p>
            {current.items.length ? (
              <div className="table-wrap responsive-table">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Producto</th>
                      <th scope="col">Categoría</th>
                      <th scope="col" className="num">
                        Stock
                      </th>
                      <th scope="col" className="num">
                        Precio
                      </th>
                      <th scope="col" className="num">
                        Valor a precio de venta
                      </th>
                      <th scope="col">
                        <span className="visually-hidden">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.items.map((product) => (
                      <tr key={product.id}>
                        <td data-label="Producto">
                          <ProductCell product={product}>
                            <strong>{product.name}</strong>
                            <small>Código {product.sku}</small>
                          </ProductCell>
                        </td>
                        <td data-label="Categoría">{product.category ?? '—'}</td>
                        <td data-label="Stock" className="num">
                          {product.stock} <StockBadge stock={product.stock} />
                          <small>
                            Físico: {product.physicalStock} · Reservado: {product.reservedStock}
                          </small>
                        </td>
                        <td data-label="Precio" className="num">
                          {money(Number(product.price))}
                        </td>
                        <td data-label="Valor a precio de venta" className="num">
                          {money(Math.max(0, product.stock) * Number(product.price))}
                        </td>
                        <td data-label="Acciones" className="num">
                          <Link
                            className="link-button"
                            to={`/admin/productos?editar=${encodeURIComponent(product.sku)}`}
                          >
                            Editar
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="Sin resultados" text="No hay productos que coincidan con el filtro." />
            )}
            <Pagination page={current.page} pages={current.pages} onChange={setPage} />
          </section>
        </>
      )}
    </>
  );
}
