import { CatalogToolsNav } from '../../components/backoffice/CatalogToolsNav';
import { Fragment, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/backoffice/PageHeader';
import { ProductCell } from '../../components/backoffice/ProductCell';
import { ProductForm } from '../../components/backoffice/ProductForm';
import { BackToList } from '../../components/backoffice/BackToList';
import { StockBadge } from '../../components/product/StockBadge';
import { Pagination } from '../../components/shared/Pagination';
import { groupProducts, matchesQuery, paginate, sortByBrand } from '../../lib/catalog';
import { emptyProduct, toProductInput } from '../../lib/products';
import { api } from '../../services/api';
import { money } from '../../state';
import { useData, ErrorBox, Loading, Empty } from '../../ui';

const PAGE_SIZE = 20;
const stockFilters = [
  { value: '', label: 'Todo el stock' },
  { value: 'con-stock', label: 'Con stock' },
  { value: 'sin-stock', label: 'Sin stock' },
];

export function ProductsAdmin() {
  const { data, loading, refreshing, error, reload } = useData(api.adminProducts, [], {
    keepPreviousData: true,
  });
  const [params, setParams] = useSearchParams();
  const [message, setMessage] = useState('');
  const query = params.get('q') ?? '';
  const category = params.get('categoria') ?? '';
  const stock = params.get('stock') ?? '';
  const editingSku = params.get('editar');
  const creating = params.get('nuevo') === '1';

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) =>
      value ? next.set(key, value) : next.delete(key),
    );
    if (!('pagina' in changes)) next.delete('pagina');
    setParams(next);
  };

  const products = data ?? [];
  const categories = groupProducts(products, 'category').map((group) => group.name);
  const brands = groupProducts(products, 'brand').map((group) => group.name);
  // Products of the same brand are listed together, one after the other.
  const filtered = useMemo(
    () =>
      sortByBrand(
        (data ?? []).filter(
          (product) =>
            matchesQuery(product, query) &&
            (!category || product.category === category) &&
            (stock !== 'con-stock' || product.stock > 0) &&
            (stock !== 'sin-stock' || product.stock < 1),
        ),
      ),
    [data, query, category, stock],
  );
  const { items, page, pages } = paginate(filtered, Number(params.get('pagina') || 1), PAGE_SIZE);
  const brandTotals = new Map<string | null, number>();
  filtered.forEach((product) =>
    brandTotals.set(product.brand, (brandTotals.get(product.brand) ?? 0) + 1),
  );
  /** A brand heading goes before the first product of each brand on the page. */
  const startsBrand = (index: number) =>
    index === 0 || items[index - 1].brand !== items[index].brand;
  const brandLabel = (brand: string | null) => {
    const total = brandTotals.get(brand) ?? 0;
    return `${brand ?? 'Sin marca'} · ${total} ${total === 1 ? 'producto' : 'productos'}`;
  };
  const editing = editingSku ? products.find((product) => product.sku === editingSku) : undefined;
  const formOpen = creating || Boolean(editing);

  const closeForm = () => update({ editar: '', nuevo: '' });
  const saved = (text: string) => {
    setMessage(text);
    closeForm();
    reload();
  };

  return (
    <>
      <CatalogToolsNav />
      <PageHeader
        title="Productos"
        description="Administra productos activos e inactivos. El stock se descuenta al confirmarse cada pago."
        actions={
          !formOpen && (
            <button
              type="button"
              className="button button-primary"
              onClick={() => update({ nuevo: '1', editar: '' })}
            >
              Nuevo producto
            </button>
          )
        }
      />
      {message && (
        <p className="notice success" role="status">
          {message}
        </p>
      )}
      {formOpen && (
        <>
          {/* Editing shows only the editor; the arrow goes back to the list. */}
          <BackToList label="Volver a productos" onBack={closeForm} />
          <ProductForm
            key={editing?.id ?? 'new'}
            initial={editing ? toProductInput(editing) : emptyProduct}
            editing={Boolean(editing)}
            categories={categories}
            brands={brands}
            existingSkus={products.map((product) => product.sku)}
            onSaved={saved}
            onCancel={closeForm}
          />
        </>
      )}
      {refreshing && (
        <p role="status" className="visually-hidden">
          Actualizando productos…
        </p>
      )}
      {formOpen ? null : loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox message={error} retry={reload} />
      ) : (
        <section className="bo-card" aria-labelledby="products-count">
          <div className="bo-filters">
            <label className="field">
              Buscar
              <input
                type="search"
                value={query}
                onChange={(event) => update({ q: event.target.value })}
                placeholder="Nombre, código, marca o categoría"
              />
            </label>
            <label className="field">
              Categoría
              <select
                value={category}
                onChange={(event) => update({ categoria: event.target.value })}
              >
                <option value="">Todas</option>
                {categories.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Stock
              <select value={stock} onChange={(event) => update({ stock: event.target.value })}>
                {stockFilters.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p id="products-count" className="catalog-count">
            {filtered.length} {filtered.length === 1 ? 'producto' : 'productos'}
          </p>
          {items.length ? (
            <>
              <ul className="products-admin-cards">
                {items.map((product, index) => (
                  <Fragment key={product.id}>
                    {startsBrand(index) && (
                      <li className="bo-brand-heading">{brandLabel(product.brand)}</li>
                    )}
                    <li>
                      <ProductCell product={product}>
                        <strong>{product.name}</strong>
                        <small>
                          Código {product.sku} · {product.active ? 'Publicado' : 'Inactivo'}
                        </small>
                      </ProductCell>
                      <span>
                        {product.category ?? 'Sin categoría'} · {product.brand ?? 'Sin marca'}
                      </span>
                      <strong>{money(Number(product.price))}</strong>
                      <span>
                        Disponible: {product.stock} <StockBadge stock={product.stock} />
                      </span>
                      <small>
                        Físico: {product.physicalStock} · Reservado: {product.reservedStock}
                      </small>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => {
                          update({ editar: product.sku, nuevo: '' });
                          window.scrollTo({ top: 0 });
                        }}
                      >
                        Editar<span className="visually-hidden"> {product.name}</span>
                      </button>
                    </li>
                  </Fragment>
                ))}
              </ul>
              <div className="table-wrap products-admin-table">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Producto</th>
                      <th scope="col">Categoría</th>
                      <th scope="col">Marca</th>
                      <th scope="col" className="num">
                        Precio
                      </th>
                      <th scope="col" className="num">
                        Disponible
                      </th>
                      <th scope="col">
                        <span className="visually-hidden">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((product, index) => (
                      <Fragment key={product.id}>
                        {startsBrand(index) && (
                          <tr className="bo-brand-row">
                            <th scope="colgroup" colSpan={6}>
                              {brandLabel(product.brand)}
                            </th>
                          </tr>
                        )}
                        <tr>
                          <td>
                            <ProductCell product={product}>
                              <strong>{product.name}</strong>
                              <small>
                                Código {product.sku} · {product.active ? 'Publicado' : 'Inactivo'}
                              </small>
                            </ProductCell>
                          </td>
                          <td>{product.category ?? '—'}</td>
                          <td>{product.brand ?? '—'}</td>
                          <td className="num">{money(Number(product.price))}</td>
                          <td className="num">
                            {product.stock} <StockBadge stock={product.stock} />
                            <small>
                              Físico: {product.physicalStock} · Reservado: {product.reservedStock}
                            </small>
                          </td>
                          <td className="num">
                            <button
                              type="button"
                              className="link-button"
                              onClick={() => {
                                update({ editar: product.sku, nuevo: '' });
                                window.scrollTo({ top: 0 });
                              }}
                            >
                              Editar<span className="visually-hidden"> {product.name}</span>
                            </button>
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <Empty title="Sin productos" text="No hay productos que coincidan con los filtros." />
          )}
          <Pagination
            page={page}
            pages={pages}
            onChange={(target) => update({ pagina: String(target) })}
          />
        </section>
      )}
    </>
  );
}
