import { CatalogToolsNav } from '../../components/backoffice/CatalogToolsNav';
import { useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ClassificationGuide } from '../../components/backoffice/ClassificationGuide';
import { PageHeader } from '../../components/backoffice/PageHeader';
import { ProductImage } from '../../components/ProductImage';
import { StockBadge } from '../../components/product/StockBadge';
import { groupByBrand, groupProducts, type CatalogGroup } from '../../lib/catalog';
import { categoryIcon } from '../../lib/categoryIcon';
import { categoryPhoto } from '../../lib/categoryPhoto';
import { api } from '../../services/api';
import { money } from '../../state';
import type { AdminProduct } from '../../types';
import { useData, ErrorBox, Loading, Empty } from '../../ui';

/** Filter value for products saved without a category. */
const NO_CATEGORY = '__sin-categoria__';

type CategoryCard = { key: string; name: string; products: AdminProduct[]; brands: number };

const card = (key: string, name: string, products: AdminProduct[]): CategoryCard => ({
  key,
  name,
  products,
  brands: new Set(products.map((product) => product.brand ?? '')).size,
});

function categoryCards(products: AdminProduct[], names: string[]): CategoryCard[] {
  const all = [
    ...new Set([...names, ...products.flatMap((p) => (p.category ? [p.category] : []))]),
  ];
  const cards = all
    .map((name) =>
      card(
        name,
        name,
        products.filter((p) => p.category === name),
      ),
    )
    .sort((a, b) => b.products.length - a.products.length || a.name.localeCompare(b.name, 'es'));
  const loose = products.filter((product) => !product.category);
  if (loose.length) cards.push(card(NO_CATEGORY, 'Sin categoría', loose));
  return cards;
}

/** Category photo; without one, a product photo of the category, then its icon. */
function CategoryMedia({ card }: { card: CategoryCard }) {
  const photo =
    categoryPhoto(card.name) ?? card.products.find((product) => product.imageUrl)?.imageUrl;
  return photo ? (
    <img src={photo} alt="" loading="lazy" />
  ) : (
    <img className="bo-category-icon" src={categoryIcon(card.name)} alt="" />
  );
}

function CategoryProducts({ card, onClose }: { card: CategoryCard; onClose: () => void }) {
  const groups = groupByBrand(card.products);
  return (
    <section className="bo-card" aria-labelledby="category-products-title">
      <div className="checkout-card-head">
        <div>
          <h2 id="category-products-title">{card.name}</h2>
          <p className="muted">
            {card.products.length} {card.products.length === 1 ? 'producto' : 'productos'} en{' '}
            {groups.length} {groups.length === 1 ? 'marca' : 'marcas'}
          </p>
        </div>
        <div className="form-actions">
          {card.key !== NO_CATEGORY && (
            <Link
              className="button button-secondary"
              to={`/catalogo?categoria=${encodeURIComponent(card.name)}`}
            >
              Ver en tienda
            </Link>
          )}
          <button type="button" className="button button-secondary" onClick={onClose}>
            Todas las categorías
          </button>
        </div>
      </div>
      {groups.length ? (
        groups.map((group) => (
          <section
            key={group.brand ?? ''}
            className="bo-brand-group"
            aria-label={`Marca ${group.brand ?? 'sin marca'}`}
          >
            <h3>
              {group.brand ?? 'Sin marca'}
              <small>
                {group.products.length} {group.products.length === 1 ? 'producto' : 'productos'}
              </small>
            </h3>
            <ul className="bo-product-grid">
              {group.products.map((product) => (
                <li key={product.id}>
                  <span className="bo-product-grid-media">
                    <ProductImage product={product} badge={false} />
                  </span>
                  <strong>{product.name}</strong>
                  <small>
                    {product.brand ?? 'Sin marca'} · Código {product.sku}
                    {!product.active && ' · Inactivo'}
                  </small>
                  <span className="bo-product-grid-price">{money(Number(product.price))}</span>
                  <span>
                    {product.stock} disp. <StockBadge stock={product.stock} />
                  </span>
                  <Link
                    className="link-button"
                    to={`/admin/productos?editar=${encodeURIComponent(product.sku)}`}
                  >
                    Editar<span className="visually-hidden"> {product.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <Empty title="Sin productos" text="Esta categoría todavía no tiene productos." />
      )}
    </section>
  );
}

function BrandTable({ groups, all }: { groups: CatalogGroup[]; all: string[] }) {
  const counts = new Map(groups.map((group) => [group.name, group.count]));
  const names = [...new Set([...groups.map((group) => group.name), ...all])];
  return (
    <section className="bo-card" aria-labelledby="marca-title">
      <h2 id="marca-title">Marcas</h2>
      {names.length ? (
        <div className="table-wrap responsive-table">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col" className="num">
                  Productos
                </th>
                <th scope="col">
                  <span className="visually-hidden">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {names.map((name) => (
                <tr key={name}>
                  <td data-label="Nombre">
                    <strong>{name}</strong>
                  </td>
                  <td data-label="Productos" className="num">
                    {counts.get(name) ?? 0}
                  </td>
                  <td data-label="Acciones" className="num">
                    <Link
                      className="link-button"
                      to={`/catalogo?marca=${encodeURIComponent(name)}`}
                    >
                      Ver en tienda
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">Sin registros.</p>
      )}
    </section>
  );
}

export function TaxonomyAdmin() {
  // The administrative list also includes inactive products, which still need organizing.
  const products = useData(api.adminProducts);
  const categories = useData(api.categories);
  const brands = useData(api.brands);
  const [params, setParams] = useSearchParams();
  const selectedKey = params.get('categoria') ?? '';
  const loading = products.loading || categories.loading || brands.loading;
  const error = products.error || categories.error || brands.error;
  const retry = () => {
    products.reload();
    categories.reload();
    brands.reload();
  };
  const detail = useRef<HTMLDivElement>(null);
  const select = (key: string) => setParams(key ? { categoria: key } : {});

  const list = products.data ?? [];
  const cards = categoryCards(list, categories.data ?? []);
  const selected = cards.find((card) => card.key === selectedKey);
  const shown = Boolean(selected);
  // Bring the products into view once the chosen category is rendered.
  useEffect(() => {
    if (shown) detail.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [shown, selectedKey]);

  return (
    <>
      <CatalogToolsNav />
      <PageHeader
        title="Categorías y marcas"
        description="Elige una categoría para ver sus productos con foto, agrupados por marca. Para asignar una categoría o marca nueva, escribe su nombre al guardar el producto."
      />
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox message={error} retry={retry} />
      ) : (
        <>
          <section className="bo-card" aria-labelledby="categoria-title">
            <h2 id="categoria-title">Categorías</h2>
            {cards.length ? (
              <ul className="bo-category-cards">
                {cards.map((card) => (
                  <li key={card.key}>
                    <button
                      type="button"
                      aria-pressed={card.key === selectedKey}
                      onClick={() => select(card.key === selectedKey ? '' : card.key)}
                    >
                      <span className="bo-category-media">
                        <CategoryMedia card={card} />
                      </span>
                      <strong>{card.name}</strong>
                      <small>
                        {card.products.length}{' '}
                        {card.products.length === 1 ? 'producto' : 'productos'} · {card.brands}{' '}
                        {card.brands === 1 ? 'marca' : 'marcas'}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Sin registros.</p>
            )}
          </section>
          <div ref={detail} className="bo-scroll-target">
            {selected && <CategoryProducts card={selected} onClose={() => select('')} />}
          </div>
          <ClassificationGuide />
          <BrandTable groups={groupProducts(list, 'brand')} all={brands.data ?? []} />
        </>
      )}
    </>
  );
}
