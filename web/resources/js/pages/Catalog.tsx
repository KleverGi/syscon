import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import filterIcon from '../../images/catalog/filter.svg';
import { CatalogCard } from '../components/catalog/CatalogCard';
import { CatalogSidebar } from '../components/catalog/CatalogSidebar';
import {
  sortOptions,
  catalogParams,
  catalogSearchQuery,
  filterProducts,
  groupProducts,
  pageNumbers,
  paginate,
  readFilters,
  relatedSearches,
  type CatalogFilters,
} from '../lib/catalog';
import { groupCategories } from '../lib/categoryMenu';
import { api } from '../services/api';
import { useData, ErrorBox, Empty } from '../ui';
import '../../css/products.css';
import '../../css/storefront.css';

/** Products per page; the sort follows the URL (default: recommended). */
const PAGE_SIZE = 12;

type Chip = { keys: string[]; label: string; value: string };

function appliedFilters(filters: CatalogFilters): Chip[] {
  const price =
    filters.minPrice !== null || filters.maxPrice !== null
      ? `${filters.minPrice !== null ? `S/ ${filters.minPrice}` : 'S/ 0'} - ${
          filters.maxPrice !== null ? `S/ ${filters.maxPrice}` : 'máx.'
        }`
      : '';
  const chips: (Chip | false | '')[] = [
    filters.query && { keys: [catalogParams.query], label: 'Búsqueda', value: filters.query },
    filters.category && {
      keys: [catalogParams.category],
      label: 'Categoría',
      value: filters.category,
    },
    filters.brand && { keys: [catalogParams.brand], label: 'Marca', value: filters.brand },
    filters.model && { keys: [catalogParams.model], label: 'Modelo', value: filters.model },
    price && {
      keys: [catalogParams.minPrice, catalogParams.maxPrice],
      label: 'Precio',
      value: price,
    },
    filters.onlyAvailable && {
      keys: [catalogParams.onlyAvailable],
      label: 'Disponibilidad',
      value: 'Disponibles',
    },
  ];
  return chips.filter((chip): chip is Chip => Boolean(chip));
}

function CatalogLoading({ size }: { size: number }) {
  return (
    <div className="catalog-body catalog-loading" role="status" aria-label="Cargando catálogo">
      <span className="visually-hidden">Cargando productos…</span>
      <div className="side-card catalog-loading-side" aria-hidden="true">
        {Array.from({ length: 14 }, (_, index) => (
          <div className="catalog-placeholder" key={index} />
        ))}
      </div>
      <div className="catalog-main" aria-hidden="true">
        <div className="catalog-bar catalog-loading-bar" />
        <div className="catalog-cards">
          {Array.from({ length: size }, (_, index) => (
            <div className="catalog-card catalog-loading-card" key={index}>
              <div className="catalog-card-media" />
              <div className="catalog-placeholder" />
              <div className="catalog-placeholder" />
              <div className="catalog-placeholder" />
              <div className="catalog-placeholder" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Figma "Client / Productos": compact header with search, filter sidebar and 3-column grid. */
export function Catalog() {
  const { data, loading, error, reload } = useData(api.storeProducts);
  const [params, setParams] = useSearchParams();
  const size = PAGE_SIZE;
  const paramsKey = params.toString();
  const filters = useMemo(() => readFilters(new URLSearchParams(paramsKey)), [paramsKey]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // The mobile filter panel covers the page: freeze the page behind it and close it with Escape.
  useEffect(() => {
    if (!filtersOpen) return;
    const close = (event: KeyboardEvent) => event.key === 'Escape' && setFiltersOpen(false);
    const mobile = window.matchMedia('(max-width: 860px)');
    const resize = () => {
      if (!mobile.matches) setFiltersOpen(false);
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', close);
    mobile.addEventListener('change', resize);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', close);
      mobile.removeEventListener('change', resize);
    };
  }, [filtersOpen]);

  const facets = useMemo(() => {
    const products = data ?? [];
    const prices = products.map((product) => Number(product.price));
    return {
      results: filterProducts(products, filters),
      categories: groupProducts(filterProducts(products, { ...filters, category: '' }), 'category'),
      brands: groupProducts(filterProducts(products, { ...filters, brand: '' }), 'brand'),
      models: groupProducts(filterProducts(products, { ...filters, model: '' }), 'model'),
      bounds: [
        Math.floor(prices.length ? Math.min(...prices) : 0),
        Math.ceil(prices.length ? Math.max(...prices) : 0),
      ] as [number, number],
    };
  }, [data, filters]);
  const { items, page, pages } = paginate(
    facets.results,
    Number(params.get(catalogParams.page) || 1),
    size,
  );

  const update = (changes: Record<string, string>, replace = false) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) =>
      value ? next.set(key, value) : next.delete(key),
    );
    next.delete(catalogParams.page);
    setParams(next, { replace });
  };
  const goToPage = (target: number) => {
    const next = new URLSearchParams(params);
    next.set(catalogParams.page, String(target));
    setParams(next);
    window.scrollTo({ top: 0 });
  };
  const chips = appliedFilters(filters);
  const heading = filters.query
    ? `Resultados para “${filters.query}”`
    : filters.category || (filters.brand ? `Marca ${filters.brand}` : 'Catálogo general');
  const related = useMemo(() => relatedSearches(data ?? [], filters.query), [data, filters.query]);
  // A category chosen from the "Categorías" menu gets its own page (marketplace style): title
  // and chosen filters in the side column, sort above a 4-column grid. "Catálogo general" and
  // searches keep the general layout.
  const categoryView =
    Boolean(filters.category) && !filters.query && params.get(catalogParams.view) !== 'general';
  const clear = () => {
    const next = new URLSearchParams();
    if (filters.sort !== 'relevancia') next.set(catalogParams.sort, filters.sort);
    // A category chosen from the "Categorías" menu is the page itself: clearing keeps it.
    if (categoryView) next.set(catalogParams.category, filters.category);
    setParams(next);
  };
  const family = categoryView ? groupCategories([filters.category])[0]?.name : '';
  const removable = chips.filter((chip) => !chip.keys.includes(catalogParams.category));
  const sortControl = (
    <label className="catalog-sort-line">
      Ordenar por
      <select
        value={filters.sort}
        onChange={(event) =>
          update({
            [catalogParams.sort]: event.target.value === 'relevancia' ? '' : event.target.value,
          })
        }
      >
        {sortOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
  const intro = categoryView ? (
    <div className="side-intro">
      {family && family !== 'Otras categorías' && <p className="side-intro-family">{family}</p>}
      <h1>
        {filters.category}
        {filters.brand && ` ${filters.brand}`}
      </h1>
      {removable.length > 0 && (
        <ul className="side-chips" aria-label="Filtros elegidos">
          {removable.map((chip) => (
            <li key={chip.label}>
              <button
                type="button"
                aria-label={`Quitar ${chip.label.toLowerCase()} ${chip.value}`}
                onClick={() => update(Object.fromEntries(chip.keys.map((key) => [key, ''])))}
              >
                {chip.value} <span aria-hidden="true">✕</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  ) : undefined;

  return (
    <div className={`catalog-shell${categoryView ? ' is-category' : ''}`}>
      <div className="container catalog-page">
        {!categoryView && (
          <div className="catalog-head">
            <div>
              {/* Customers do not see how many products are published. */}
              <h1>{heading}</h1>
              <p>
                {filters.query
                  ? 'Resultados de tu búsqueda, con precios actualizados.'
                  : 'Tecnología con precios actualizados, boleta o factura electrónica y retiro en tienda.'}
              </p>
            </div>
          </div>
        )}
        {!categoryView && related.length > 0 && (
          <nav className="catalog-related" aria-label="Búsquedas relacionadas">
            <strong>Búsquedas relacionadas:</strong>
            <ul>
              {related.map((term) => (
                <li key={term}>
                  <Link to={`/catalogo${catalogSearchQuery('', term)}`}>{term}</Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        {loading ? (
          <CatalogLoading size={size} />
        ) : error ? (
          <ErrorBox message={error} retry={reload} />
        ) : !data?.length ? (
          <Empty
            title="Aún no hay productos publicados"
            text="El catálogo se mostrará aquí cuando se publiquen productos desde administración."
          />
        ) : (
          <div className="catalog-body">
            <CatalogSidebar
              filters={filters}
              categories={categoryView ? [] : facets.categories}
              brands={facets.brands}
              models={facets.models}
              intro={intro}
              results={facets.results.length}
              open={filtersOpen}
              onChange={update}
              onClear={clear}
              onClose={() => setFiltersOpen(false)}
            />
            <section className="catalog-main" aria-label="Resultados">
              <div className="catalog-bar">
                <button
                  type="button"
                  className="catalog-filter-toggle"
                  aria-controls="catalog-filters"
                  aria-expanded={filtersOpen}
                  onClick={() => setFiltersOpen(true)}
                >
                  <img src={filterIcon} alt="" /> Filtros
                  {chips.length > 0 && <span>{chips.length}</span>}
                </button>
              </div>
              {categoryView && sortControl}
              {items.length ? (
                <div className="catalog-cards">
                  {items.map((product) => (
                    <CatalogCard key={product.id} product={product} />
                  ))}
                </div>
              ) : (
                <Empty
                  title="Sin resultados"
                  text="No hay productos que coincidan con la búsqueda y los filtros elegidos."
                />
              )}
              <nav className="catalog-pager" aria-label="Paginación">
                <p>
                  Página <strong>{page}</strong> de {pages}
                </p>
                <div>
                  <button
                    type="button"
                    className="catalog-pager-step"
                    disabled={page <= 1}
                    onClick={() => goToPage(page - 1)}
                  >
                    ‹ Anterior
                  </button>
                  {pageNumbers(page, pages).map((n, index) =>
                    n === null ? (
                      <span key={`gap-${index}`} aria-hidden="true">
                        ···
                      </span>
                    ) : (
                      <button
                        key={n}
                        type="button"
                        className={n === page ? 'is-current' : undefined}
                        aria-current={n === page ? 'page' : undefined}
                        onClick={() => goToPage(n)}
                      >
                        {n}
                      </button>
                    ),
                  )}
                  <button
                    type="button"
                    className="catalog-pager-step is-next"
                    disabled={page >= pages}
                    onClick={() => goToPage(page + 1)}
                  >
                    Siguiente ›
                  </button>
                </div>
              </nav>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
