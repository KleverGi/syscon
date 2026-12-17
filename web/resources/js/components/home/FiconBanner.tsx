import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ficonLogo from '../../../images/home/ficon-logo.png';
import { company } from '../layout/Header';

/**
 * Promotional video of the partner. Put the MP4 in public/videos and set its path here, e.g.
 * '/videos/ficon.mp4'; while it is null the banner shows an animated fibre illustration.
 */
const FICON_VIDEO: string | null = null;

/** Logo of Ficon, the partner (cut from its app; replace it with the original file when it arrives). */
export function FiconWordmark() {
  return <img className="ficon-logo" src={ficonLogo} alt="Ficon" width={920} height={258} />;
}

/** Animated beams of light standing for fibre optic internet. */
function FibreAnimation() {
  return (
    <svg className="ficon-fibre" viewBox="0 0 640 360" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6].map((line) => (
        <path
          key={line}
          className="ficon-fibre-line"
          style={{ animationDelay: `${line * 0.45}s` }}
          d={`M-40 ${300 - line * 30} C 160 ${220 - line * 26}, 320 ${330 - line * 34}, 680 ${120 + line * 18}`}
        />
      ))}
      <text x="320" y="170" textAnchor="middle" className="ficon-fibre-speed">
        hasta 1 Gbps
      </text>
      <text x="320" y="206" textAnchor="middle" className="ficon-fibre-note">
        Internet de fibra óptica
      </text>
    </svg>
  );
}

function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="none" stroke="currentColor" strokeWidth="2" />
      {muted ? (
        <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" />
      ) : (
        <path
          d="M16 8a5 5 0 010 8M19 5a9 9 0 010 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
      )}
    </svg>
  );
}

/** Home banner of Ficon, the partner that brings fibre optic internet (Mercado Play style). */
export function FiconBanner() {
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  return (
    <section className="ficon-banner" aria-labelledby="home-ficon">
      <div className="ficon-banner-copy">
        <FiconWordmark />
        <h2 id="home-ficon">¡Internet de fibra óptica para tu casa y tu empresa!</h2>
        <span className="ficon-banner-tag">ALIADO</span>
        <p>Con Ficon, nuestra empresa aliada: planes desde 200 Mbps y conexión empresarial.</p>
        <Link className="ficon-banner-cta" to="/ficon">
          Ver planes de Ficon
        </Link>
      </div>
      <div className="ficon-banner-media">
        <span className="ficon-banner-caption">Ficon · Fibra óptica</span>
        {FICON_VIDEO ? (
          <>
            <video ref={video} src={FICON_VIDEO} autoPlay muted loop playsInline />
            <button
              type="button"
              className="ficon-banner-sound"
              aria-pressed={!muted}
              aria-label={muted ? 'Activar sonido' : 'Silenciar'}
              onClick={() => {
                if (!video.current) return;
                video.current.muted = !muted;
                setMuted(!muted);
              }}
            >
              <SoundIcon muted={muted} />
            </button>
          </>
        ) : (
          <FibreAnimation />
        )}
      </div>
    </section>
  );
}

/**
 * WhatsApp number (digits only, with the 51 country code) that the header ad opens. While it
 * is null the ad opens the store's WhatsApp; put Ficon's own number here when they send it.
 */
const FICON_WHATSAPP: string | null = null;

/** Message already written in the chat, so the customer only has to send it. */
const FICON_WHATSAPP_MESSAGE =
  'Hola, quiero información sobre los planes de internet de fibra óptica de Ficon.';

/** Phrases that take turns in the header promo. */
const headerPromoLines = ['Fibra óptica', 'Hasta 1 Gbps', 'Casa y empresa'];

/**
 * Small animated Ficon ad on the header, right of the search box and above the account links
 * (like the promo slot of Mercado Libre). It opens a WhatsApp chat. Only on wide screens.
 */
export function FiconHeaderPromo() {
  // Read here and not at module load: Header.tsx (company) also imports this file.
  const number = FICON_WHATSAPP ?? company.whatsappHref.replace(/\D/g, '');
  const href = `https://wa.me/${number}?text=${encodeURIComponent(FICON_WHATSAPP_MESSAGE)}`;
  return (
    <a
      className="ficon-header-promo"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Ficon, internet de fibra óptica: escríbenos por WhatsApp (se abre en una pestaña nueva)"
    >
      <span className="ficon-header-promo-beam" aria-hidden="true" />
      <img src={ficonLogo} alt="" width={920} height={258} />
      <span className="ficon-header-promo-lines" aria-hidden="true">
        {headerPromoLines.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </span>
      <span className="ficon-header-promo-cta" aria-hidden="true">
        <WhatsAppIcon /> WhatsApp
      </span>
    </a>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.7 11.8 11.8 0 004.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 001.8-1.3 2.2 2.2 0 00.2-1.3c-.1-.1-.3-.2-.5-.3z"
      />
    </svg>
  );
}
