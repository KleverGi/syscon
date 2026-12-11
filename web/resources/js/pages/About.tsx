import { Link } from 'react-router-dom';
import { useAccountPath } from '../hooks/useAccountPath';
import team from '../../images/photos/nosotros.webp';
import cameras from '../../images/photos/cat-camaras.webp';
import networks from '../../images/photos/cat-switches.webp';
import computing from '../../images/photos/cat-computacion.webp';
import licenses from '../../images/photos/cat-licencias.webp';
import {
  ArrowRightIcon,
  CardIcon,
  CheckIcon,
  HeadsetIcon,
  ListCheckIcon,
  ReceiptIcon,
  SearchIcon,
  ShieldIcon,
  StoreIcon,
  TruckIcon,
  UsersIcon,
} from '../components/icons';
import { company } from '../components/layout/Header';
import { catalogParams, groupProducts } from '../lib/catalog';
import { api } from '../services/api';
import { useData } from '../ui';
import '../../css/about.css';

const catalogUrl = (category: string) =>
  `/catalogo?${catalogParams.category}=${encodeURIComponent(category)}`;

/** What SYSCON sells and does; each line opens its products in the catalog. */
const lines = [
  {
    image: cameras,
    title: 'Seguridad electrónica',
    text: 'Cámaras IP y equipos de videovigilancia para hogares, negocios e instituciones.',
    to: catalogUrl('Cámaras IP'),
  },
  {
    image: networks,
    title: 'Redes y conectividad',
    text: 'Switches, routers, access points, cableado y racks para tu infraestructura.',
    to: catalogUrl('Switches'),
  },
  {
    image: computing,
    title: 'Cómputo y componentes',
    text: 'Equipos, memorias, almacenamiento y periféricos para trabajar sin pausas.',
    to: catalogUrl('Computación'),
  },
  {
    image: licenses,
    title: 'Software y licencias',
    text: 'Licencias originales de sistemas, ofimática y antivirus.',
    to: catalogUrl('Licencias de software'),
  },
];

const values = [
  {
    icon: <ShieldIcon size={20} />,
    title: 'Confianza',
    text: 'Información clara de cada producto y cumplimiento de lo acordado.',
  },
  {
    icon: <CheckIcon size={20} />,
    title: 'Calidad técnica',
    text: 'Te orientamos para elegir el equipo correcto para tu proyecto.',
  },
  {
    icon: <UsersIcon size={20} />,
    title: 'Cercanía',
    text: 'Atención directa en Juliaca y acompañamiento antes y después de comprar.',
  },
  {
    icon: <ListCheckIcon size={20} />,
    title: 'Transparencia',
    text: 'Precio con IGV, entrega y comprobante a la vista antes de pagar.',
  },
];

/** How buying works today in the store, step by step. */
const steps = [
  {
    icon: <SearchIcon size={20} />,
    title: 'Elige',
    text: 'Explora el catálogo por categoría o marca y revisa las características.',
  },
  {
    icon: <CardIcon size={20} />,
    title: 'Paga en línea',
    text: 'Con Yape, tarjeta o Mercado Pago, de forma segura.',
  },
  {
    icon: <ReceiptIcon size={20} />,
    title: 'Recibe tu comprobante',
    text: 'Boleta o factura electrónica, disponible en "Mis compras".',
  },
  {
    icon: <StoreIcon size={20} />,
    title: 'Recoge o recibe',
    text: 'Retira en tienda con tu código y DNI, o recíbelo por agencia en provincia.',
  },
];

/** "Nosotros": who SYSCON is, what it sells, how buying works and the brands it carries. */
export function About() {
  const accountPath = useAccountPath();
  const { data } = useData(api.storeProducts);
  const delivery = useData(api.deliveryOptions);
  const brands = groupProducts(data ?? [], 'brand').slice(0, 10);
  const address = delivery.data?.pickup.address;

  return (
    <div className="about">
      <section className="about-hero" aria-labelledby="about-title">
        <div className="container about-hero-inner">
          <div className="about-hero-copy">
            <span className="about-kicker">
              <ShieldIcon size={14} /> Tecnología desde Juliaca para todo el Perú
            </span>
            <h1 id="about-title">Somos Grupo SYSCON</h1>
            <p>
              Vendemos equipos de cómputo, redes, seguridad electrónica y licencias de software, y
              acompañamos a personas, empresas e instituciones con asesoría, instalación y
              mantenimiento en la región Puno.
            </p>
            <div className="about-hero-actions">
              <Link to="/catalogo" className="about-button is-primary">
                Ver catálogo general <ArrowRightIcon size={16} />
              </Link>
              <Link to={accountPath('/contacto')} className="about-button is-ghost">
                <HeadsetIcon size={16} /> Hablar con un asesor
              </Link>
            </div>
          </div>
          <figure className="about-hero-photo">
            <img src={team} alt="Imagen referencial: técnico trabajando en un servidor" />
            <figcaption>
              <StoreIcon size={18} />
              <span>
                <strong>Tienda en {company.city.replace(/, Perú$/, '')}</strong>
                {address ?? 'Retiro en tienda y envíos a provincia'}
              </span>
            </figcaption>
          </figure>
        </div>
      </section>

      <div className="container about-body">
        <ul className="about-perks" aria-label="Lo que te ofrecemos">
          <li>
            <StoreIcon size={22} />
            <span>
              <strong>Retiro gratis en tienda</strong>
              Con tu código de retiro y DNI
            </span>
          </li>
          <li>
            <TruckIcon size={22} />
            <span>
              <strong>Envíos a provincia</strong>
              Por agencia, a todo el Perú
            </span>
          </li>
          <li>
            <ReceiptIcon size={22} />
            <span>
              <strong>Boleta o factura</strong>
              Electrónica, en cada compra
            </span>
          </li>
          <li>
            <HeadsetIcon size={22} />
            <span>
              <strong>Soporte técnico</strong>
              Instalación y mantenimiento en Puno
            </span>
          </li>
        </ul>

        <section className="about-card" aria-labelledby="about-lines">
          <header className="about-card-head">
            <h2 id="about-lines">Lo que hacemos</h2>
            <Link to="/catalogo">
              Ver todo el catálogo <ArrowRightIcon size={14} />
            </Link>
          </header>
          <ul className="about-lines">
            {lines.map((line) => (
              <li key={line.title}>
                <Link to={line.to}>
                  <img src={line.image} alt="" loading="lazy" />
                  <span>
                    <strong>{line.title}</strong>
                    {line.text}
                    <em>
                      Ver productos <ArrowRightIcon size={13} />
                    </em>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="about-purpose">
          <section className="about-card">
            <p className="about-label">Misión</p>
            <h2>Acercar la tecnología a tu negocio</h2>
            <p>
              Facilitar el acceso a tecnología y seguridad electrónica a instituciones,
              microempresas y personas, con información clara, compras simples y asistencia técnica
              en la región.
            </p>
          </section>
          <section className="about-card">
            <p className="about-label">Visión</p>
            <h2>Referentes en el sur del Perú</h2>
            <p>
              Ser reconocidos en el sur del Perú como la empresa de tecnología y seguridad
              electrónica con el canal digital más confiable.
            </p>
          </section>
        </div>

        <section className="about-card" aria-labelledby="about-steps">
          <header className="about-card-head">
            <h2 id="about-steps">Comprar con nosotros es simple</h2>
          </header>
          <ol className="about-steps">
            {steps.map((step, index) => (
              <li key={step.title}>
                <span className="about-step-icon">
                  {step.icon}
                  <b>{index + 1}</b>
                </span>
                <strong>{step.title}</strong>
                <span>{step.text}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="about-card" aria-labelledby="about-values">
          <header className="about-card-head">
            <h2 id="about-values">Nuestros valores</h2>
          </header>
          <ul className="about-values">
            {values.map((value) => (
              <li key={value.title}>
                <i>{value.icon}</i>
                <strong>{value.title}</strong>
                <span>{value.text}</span>
              </li>
            ))}
          </ul>
        </section>

        {brands.length > 0 && (
          <section className="about-card" aria-labelledby="about-brands">
            <header className="about-card-head">
              <h2 id="about-brands">Marcas que encontrarás</h2>
            </header>
            <ul className="about-brands">
              {brands.map((brand) => (
                <li key={brand.name}>
                  <Link to={`/catalogo?${catalogParams.brand}=${encodeURIComponent(brand.name)}`}>
                    {brand.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="about-cta" aria-labelledby="about-cta">
          <div>
            <h2 id="about-cta">¿Tienes un proyecto en mente?</h2>
            <p>
              Cuéntanos qué necesitas y te ayudamos a elegir los equipos, con cotización para
              empresas e instituciones.
            </p>
          </div>
          <div className="about-hero-actions">
            <Link to={accountPath('/contacto')} className="about-button is-light">
              <HeadsetIcon size={16} /> Contactar a un asesor
            </Link>
            <a
              href={company.whatsappHref}
              className="about-button is-ghost"
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp {company.whatsappLabel}
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
