import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type TransitionEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { catalogParams, normalize } from '../../lib/catalog';
import { money } from '../../state';
import type { Product } from '../../types';
import {
  CardIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ReceiptIcon,
  ShieldIcon,
  TruckIcon,
} from '../icons';
import '../../../css/promo-hero.css';

type Perk = { icon: 'truck' | 'receipt' | 'card' | 'shield'; text: string };

type PromoSlide = {
  id: string;
  /** Big campaign title (left), in the slide color. */
  title: string;
  /** Phrase under the title. */
  label: string;
  /** Products of the slide's categories (by normalized category name). */
  pattern: RegExp;
  /**
   * Featured products, in front/back order; missing SKUs fall back to the category.
   * Chosen for their photo: a full scene, without white side bands.
   */
  skus: [string, string];
  perk: Perk;
  /** Color of the title, the glow and the offer. */
  accent: string;
  /** Where the slide takes the customer; by default, the catalog filtered by the first category. */
  to?: string;
  /** Text of the button; "Ver productos" by default. */
  cta?: string;
};

const slides: PromoSlide[] = [
  {
    id: 'camaras',
    title: 'Cámaras IP',
    label: 'Seguridad para tu hogar y negocio',
    pattern: /camara/,
    skus: ['DEMO-CAM-PTZ-WIFI', 'DEMO-CAM-MINI-WIFI'],
    perk: { icon: 'truck', text: 'Envío a provincias' },
    accent: '#ffcd1c',
  },
  {
    id: 'redes',
    title: 'Redes Wi-Fi 6',
    label: 'Conectividad sin cortes para tu casa u oficina',
    pattern: /router|access|switch/,
    skus: ['DEMO-RTR-AX1500', 'DEMO-SW-GB-08'],
    perk: { icon: 'card', text: 'Paga con tarjeta' },
    accent: '#29c5f6',
  },
  {
    id: 'computacion',
    title: 'Computación',
    label: 'Memorias, discos y laptops para trabajar y estudiar',
    pattern: /comput|almacen|memoria/,
    skus: ['DEMO-RAM-DDR4-8', 'DEMO-SSD-480'],
    perk: { icon: 'receipt', text: 'Boleta o factura electrónica' },
    accent: '#3ee0a1',
  },
  {
    id: 'software',
    title: 'Software original',
    label: 'Windows, Office y antivirus con entrega digital',
    pattern: /licenc|antivirus/,
    skus: ['DEMO-LIC-WIN11-PRO', 'DEMO-AV-ESET-5'],
    perk: { icon: 'shield', text: 'Licencias originales' },
    accent: '#b69cff',
  },
  {
    id: 'empresas',
    title: 'Equipa tu oficina',
    label: 'Switches, racks y redes para empresas y profesionales',
    pattern: /switch|rack/,
    skus: ['DEMO-SW-GB-24', 'DEMO-RCK-9U'],
    perk: { icon: 'receipt', text: 'Cotización por volumen' },
    accent: '#ff9f43',
    cta: 'Solicitar cotización',
    to: `/contacto?${new URLSearchParams({ proyecto: 'una compra corporativa por volumen' })}#formulario`,
  },
];

const perkIcons: Record<Perk['icon'], ReactNode> = {
  truck: <TruckIcon size={26} />,
  receipt: <ReceiptIcon size={24} />,
  card: <CardIcon size={24} />,
  shield: <ShieldIcon size={24} />,
};

/** Time each slide stays visible while the carousel plays on its own. */
const INTERVAL = 6000;

/** Real photo of the product, with its name and price; it opens the product page. */
function ProductPhoto({ product, className }: { product: Product; className: string }) {
  if (!product.imageUrl) return null;
  return (
    <Link className={`promo-product ${className}`} to={`/producto/${product.id}`}>
      <img src={product.imageUrl} alt="" decoding="async" />
      <span className="promo-product-caption">
        <span>{product.name}</span>
        <strong>{money(Number(product.price))}</strong>
      </span>
    </Link>
  );
}

type ReadySlide = PromoSlide & { products: Product[]; from: number | null; href: string };

function Slide({
  slide,
  position,
  total,
  active,
}: {
  slide: ReadySlide;
  position: number;
  total: number;
  active: boolean;
}) {
  const [front, back] = slide.products;
  const longWord = Math.max(...slide.title.split(' ').map((word) => word.length)) > 7;
  return (
    <div
      className="promo-slide"
      style={{ '--promo-accent': slide.accent } as CSSProperties}
      role="group"
      aria-roledescription="diapositiva"
      aria-label={`${position} de ${total}: ${slide.title}`}
      aria-hidden={!active}
      inert={!active}
    >
      <div className={`promo-headline${longWord ? ' is-long' : ''}`}>
        <h2>
          <Link to={slide.href}>{slide.title}</Link>
        </h2>
        <p>{slide.label}</p>
      </div>
      <div className="promo-stage">
        <span className="promo-glow" aria-hidden="true" />
        {back && <ProductPhoto product={back} className="is-back" />}
        <ProductPhoto product={front} className="is-front" />
      </div>
      <div className="promo-offer">
        {slide.from !== null && (
          <Link className="promo-ring" to={slide.href}>
            <small>Desde</small>
            <strong>{money(slide.from)}</strong>
          </Link>
        )}
        <p className="promo-perk">
          <span aria-hidden="true">{perkIcons[slide.perk.icon]}</span>
          {slide.perk.text}
        </p>
        <Link className="promo-cta" to={slide.href}>
          {slide.cta ?? 'Ver productos'}
        </Link>
        <small className="promo-legal">Precios con IGV. Sujeto a stock disponible.</small>
      </div>
    </div>
  );
}

/**
 * Promotional carousel of the home page: a category per slide with two real products.
 *
 * It loops forward without rewinding: the track has a copy of the last slide before the
 * first and a copy of the first after the last. After moving onto a copy, it jumps without
 * animation to the real slide it represents.
 */
export function PromoHero({ products = [] }: { products?: Product[] }) {
  const ready = useMemo<ReadySlide[]>(
    () =>
      slides
        .map((slide) => {
          const inCategory = products.filter(
            (p) => p.stock > 0 && slide.pattern.test(normalize(p.category ?? '')),
          );
          const chosen = slide.skus
            .map((sku) => inCategory.find((p) => p.sku === sku))
            .filter((p): p is Product => Boolean(p));
          for (const p of inCategory) if (chosen.length < 2 && !chosen.includes(p)) chosen.push(p);
          const from = inCategory.length
            ? Math.min(...inCategory.map((p) => Number(p.price)))
            : null;
          const firstCategory = chosen[0]?.category;
          const href =
            slide.to ??
            (firstCategory
              ? `/catalogo?${catalogParams.category}=${encodeURIComponent(firstCategory)}`
              : '/catalogo');
          return { ...slide, products: chosen, from, href };
        })
        .filter((slide) => slide.products.length > 0),
    [products],
  );

  const total = ready.length;
  // Position on the track: -1 is the copy of the last slide and `total` the copy of the first.
  const [index, setIndex] = useState(0);
  const [animated, setAnimated] = useState(true);
  const [paused, setPaused] = useState(false);
  const touchStart = useRef<number | null>(null);
  const current = total ? ((index % total) + total) % total : 0;

  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const go = (next: number) => {
    // While it moves onto a copy, wait for the jump to the real slide.
    if (!total || index < 0 || index >= total) return;
    if (reducedMotion()) {
      // Without animation there is nothing to loop over: go straight to the slide.
      setAnimated(false);
      setIndex(((next % total) + total) % total);
      return;
    }
    setAnimated(true);
    setIndex(Math.max(-1, Math.min(total, next)));
  };

  const onTransitionEnd = (event: TransitionEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.propertyName !== 'transform') return;
    if (index >= total || index < 0) {
      setAnimated(false);
      setIndex(current);
    }
  };

  // Safety net: if the browser does not report the end of the animation (e.g. a hidden tab),
  // jump to the real slide anyway so the carousel never stays on a copy.
  useEffect(() => {
    if (!total || (index >= 0 && index < total)) return;
    const timer = window.setTimeout(() => {
      setAnimated(false);
      setIndex(((index % total) + total) % total);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [index, total]);

  // It also rotates with "reduce motion" (e.g. Windows with animation effects off): then the
  // slide changes at once instead of sliding.
  useEffect(() => {
    if (paused || total < 2 || index < 0 || index >= total) return;
    const timer = window.setTimeout(() => {
      if (reducedMotion()) {
        setAnimated(false);
        setIndex((value) => (value + 1) % total);
        return;
      }
      setAnimated(true);
      setIndex((value) => value + 1);
    }, INTERVAL);
    return () => window.clearTimeout(timer);
  }, [index, paused, total]);

  if (!total) {
    return (
      <section className="promo-hero is-empty" aria-label="Destacados">
        <h1 className="visually-hidden">SYSCON: tecnología, redes y seguridad</h1>
      </section>
    );
  }

  const track = total > 1 ? [ready[total - 1], ...ready, ready[0]] : ready;
  const offset = total > 1 ? index + 1 : 0;

  return (
    <section
      className="promo-hero"
      aria-roledescription="carrusel"
      aria-label="Destacados"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') go(index - 1);
        if (event.key === 'ArrowRight') go(index + 1);
      }}
      onTouchStart={(event) => (touchStart.current = event.touches[0].clientX)}
      onTouchEnd={(event) => {
        if (touchStart.current === null) return;
        const delta = event.changedTouches[0].clientX - touchStart.current;
        touchStart.current = null;
        if (Math.abs(delta) > 50) go(index + (delta < 0 ? 1 : -1));
      }}
    >
      <h1 className="visually-hidden">SYSCON: tecnología, redes y seguridad</h1>
      <div
        className={`promo-hero-track${animated ? '' : ' is-jumping'}`}
        style={{ transform: `translateX(-${offset * 100}%)` }}
        onTransitionEnd={onTransitionEnd}
      >
        {track.map((slide, i) => {
          const real = total > 1 ? i - 1 : i;
          const isCopy = real < 0 || real >= total;
          return (
            <Slide
              key={isCopy ? `${slide.id}-copia-${i}` : slide.id}
              slide={slide}
              position={(((real % total) + total) % total) + 1}
              total={total}
              active={!isCopy && real === index}
            />
          );
        })}
      </div>
      {total > 1 && (
        <>
          <button
            type="button"
            className="promo-arrow is-prev"
            aria-label="Diapositiva anterior"
            onClick={() => go(index - 1)}
          >
            <ChevronLeftIcon size={22} />
          </button>
          <button
            type="button"
            className="promo-arrow is-next"
            aria-label="Diapositiva siguiente"
            onClick={() => go(index + 1)}
          >
            <ChevronRightIcon size={22} />
          </button>
          <div className="promo-dots">
            {ready.map((slide, i) => (
              <button
                key={slide.id}
                type="button"
                aria-label={`Ir a ${slide.title}`}
                aria-current={i === current}
                onClick={() => go(i)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
