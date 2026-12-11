import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import filterIcon from '../../../images/catalog/filter.svg';
import { catalogParams, type CatalogFilters, type CatalogGroup } from '../../lib/catalog';
import { CloseIcon } from '../icons';
import '../../../css/products.css';

type Change = (changes: Record<string, string>, replace?: boolean) => void;

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="side-block">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** A filter value as plain text; the chosen one shows a ✕ to remove it. */
function Option({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      className={`side-option${checked ? ' is-checked' : ''}`}
      aria-pressed={checked}
      aria-label={checked ? `Quitar filtro ${label}` : undefined}
      onClick={onChange}
    >
      <span>{label}</span>
      {checked && <i aria-hidden="true">✕</i>}
    </button>
  );
}

/**
 * Filter panel of the catalog: brands with their own search and, when the products have one,
 * their model. The category is chosen from the "Categorías" menu of the header.
 * On small screens it is a full-screen panel that `open` shows and `onClose` hides.
 */
export function CatalogSidebar({
  filters,
  categories,
  brands,
  models,
  intro,
  results,
  open,
  onChange,
  onClear,
  onClose,
}: {
  filters: CatalogFilters;
  /** Categories to filter by in "Catálogo general"; empty in a category page. */
  categories: CatalogGroup[];
  brands: CatalogGroup[];
  /**
   * Top of the panel in a category view: where it is, its title and the chosen filters as
   * chips. The chosen brand and model then show only as chips, not again in their lists.
   */
  intro?: ReactNode;
  /** Models read from the specifications; the block shows only when some product has one. */
  models: CatalogGroup[];
  results: number;
  open: boolean;
  onChange: Change;
  onClear: () => void;
  onClose: () => void;
}) {
  // Once a brand or model is chosen only that one shows (with its ✕), as marketplaces do.
  const shownBrands = filters.brand ? [{ name: filters.brand, count: 0 }] : brands;
  const shownModels = filters.model ? [{ name: filters.model, count: 0 }] : models;

  const panel = (
    <aside
      id="catalog-filters"
      className={`catalog-side${open ? ' is-open' : ''}`}
      aria-label="Filtros del catálogo"
    >
      <div className="side-card">
        {intro}
        <div className="side-head">
          <h2>
            <img src={filterIcon} alt="" /> Filtros
          </h2>
          <button type="button" onClick={onClear}>
            Limpiar filtros
          </button>
          <button
            type="button"
            className="side-close"
            onClick={onClose}
            aria-label="Cerrar filtros"
          >
            <CloseIcon />
          </button>
        </div>
        {(categories.length > 0 || (!intro && filters.category)) && (
          <Block title="Categoría">
            <div className="side-scroll">
              {(filters.category ? [{ name: filters.category, count: 0 }] : categories).map(
                (category) => (
                  <Option
                    key={category.name}
                    label={category.name}
                    checked={filters.category === category.name}
                    onChange={() =>
                      onChange(
                        filters.category === category.name
                          ? { [catalogParams.category]: '', [catalogParams.view]: '' }
                          : {
                              [catalogParams.category]: category.name,
                              [catalogParams.view]: 'general',
                            },
                      )
                    }
                  />
                ),
              )}
            </div>
          </Block>
        )}
        {!(intro && filters.brand) && (brands.length > 0 || filters.brand) && (
          <Block title="Marca">
            <div className="side-scroll">
              {shownBrands.map((brand) => (
                <Option
                  key={brand.name}
                  label={brand.name}
                  checked={filters.brand === brand.name}
                  onChange={() =>
                    onChange({
                      [catalogParams.brand]: filters.brand === brand.name ? '' : brand.name,
                    })
                  }
                />
              ))}
            </div>
          </Block>
        )}
        {!(intro && filters.model) && (models.length > 0 || filters.model) && (
          <Block title="Modelo">
            <div className="side-scroll">
              {shownModels.map((model) => (
                <Option
                  key={model.name}
                  label={model.name}
                  checked={filters.model === model.name}
                  onChange={() =>
                    onChange({
                      [catalogParams.model]: filters.model === model.name ? '' : model.name,
                    })
                  }
                />
              ))}
            </div>
          </Block>
        )}
      </div>
      <div className="side-apply">
        <button type="button" onClick={onClose}>
          {results ? 'Ver resultados' : 'Sin resultados'}
        </button>
      </div>
    </aside>
  );
  return open ? createPortal(panel, document.body) : panel;
}
