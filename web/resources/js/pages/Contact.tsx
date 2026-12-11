import { Link } from 'react-router-dom';
import { useAccountPath } from '../hooks/useAccountPath';
import {
  ArrowRightIcon,
  ChatIcon,
  ClockIcon,
  HeadsetIcon,
  MailIcon,
  PhoneIcon,
  ReceiptIcon,
  StoreIcon,
  TruckIcon,
} from '../components/icons';
import { company } from '../components/layout/Header';
import { ContactForm } from '../components/contact/ContactForm';
import { ContactFaq } from '../components/contact/ContactFaq';
import { api } from '../services/api';
import { useData } from '../ui';
import '../../css/contact.css';

/**
 * "Contáctanos": brand-blue hero with the direct channels, then the form, the store and quick
 * links as white cards on the gray page. The form opens the visitor's email client.
 */
export function Contact() {
  const accountPath = useAccountPath();
  const inAccount = accountPath('/') === '/cuenta';
  const delivery = useData(api.deliveryOptions);
  const pickup = delivery.data?.pickup;
  const place = pickup?.address || company.city;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;

  const channels = [
    {
      icon: <ChatIcon size={22} />,
      tone: 'is-green',
      title: 'WhatsApp',
      text: 'Disponibilidad, cotizaciones y dudas rápidas.',
      value: company.whatsappLabel,
      href: company.whatsappHref,
      action: 'Escribir por WhatsApp',
      external: true,
    },
    {
      icon: <PhoneIcon size={22} />,
      tone: 'is-blue',
      title: 'Llámanos',
      text: 'Atención comercial y soporte técnico.',
      value: company.phone,
      href: company.phoneHref,
      action: 'Llamar ahora',
    },
    {
      icon: <MailIcon size={22} />,
      tone: 'is-navy',
      title: 'Correo',
      text: 'Requerimientos, cotizaciones y licitaciones.',
      value: company.email,
      href: `mailto:${company.email}`,
      action: 'Enviar correo',
    },
  ];

  return (
    <div className={`contact${inAccount ? ' is-account' : ''}`}>
      <section className="contact-top" aria-labelledby="contact-title">
        <div className="container">
          <span className="contact-kicker">
            <HeadsetIcon size={14} /> Estamos para ayudarte
          </span>
          <h1 id="contact-title">Contáctanos</h1>
          <p>
            Consultas de productos, cotizaciones para empresas, soporte técnico o ayuda con tus
            compras y comprobantes: elige el canal que prefieras.
          </p>
        </div>
      </section>

      <div className="container contact-body">
        <ul className="contact-ways">
          {channels.map((channel) => (
            <li key={channel.title}>
              <i className={channel.tone}>{channel.icon}</i>
              <strong>{channel.title}</strong>
              <span>{channel.text}</span>
              <b>{channel.value}</b>
              <a
                href={channel.href}
                className={channel.tone}
                {...(channel.external ? { target: '_blank', rel: 'noreferrer' } : {})}
              >
                {channel.action} <ArrowRightIcon size={14} />
              </a>
            </li>
          ))}
          <li>
            <i className="is-cyan">
              <StoreIcon size={22} />
            </i>
            <strong>Visítanos</strong>
            <span>{place}</span>
            {pickup?.hours && (
              <b className="contact-hours-line">
                <ClockIcon size={14} /> {pickup.hours}
              </b>
            )}
            <a href={mapsUrl} target="_blank" rel="noreferrer" className="is-cyan">
              Ver en el mapa <ArrowRightIcon size={14} />
            </a>
          </li>
        </ul>

        <div className="contact-columns">
          <ContactForm />

          <aside className="contact-aside">
            <section className="contact-card">
              <h2>Atajos de tu compra</h2>
              <ul className="contact-shortcuts">
                <li>
                  <Link to="/cuenta/pedidos">
                    <TruckIcon size={18} />
                    <span>
                      <strong>Estado de mi compra</strong>
                      Revisa el pago, el retiro o el envío
                    </span>
                    <ArrowRightIcon size={14} />
                  </Link>
                </li>
                <li>
                  <Link to="/cuenta/pedidos">
                    <ReceiptIcon size={18} />
                    <span>
                      <strong>Mis comprobantes</strong>
                      Boletas y facturas en "Mis compras"
                    </span>
                    <ArrowRightIcon size={14} />
                  </Link>
                </li>
                <li>
                  <a href="#preguntas">
                    <HeadsetIcon size={18} />
                    <span>
                      <strong>Preguntas frecuentes</strong>
                      Respuestas a las dudas más comunes
                    </span>
                    <ArrowRightIcon size={14} />
                  </a>
                </li>
              </ul>
            </section>
            <section className="contact-card contact-note">
              <h2>Cobertura</h2>
              <p>
                Vendemos a todo el Perú: retiro gratis en nuestra tienda de Juliaca o envío a
                provincia por agencia. La instalación y el soporte técnico se coordinan en Juliaca y
                la región Puno.
              </p>
            </section>
          </aside>
        </div>

        <ContactFaq />
      </div>
    </div>
  );
}
