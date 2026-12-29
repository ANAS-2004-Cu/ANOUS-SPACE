import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { tr } from '../../../shared/i18n';

/** Renders `value` as a QR code. Dark-on-cream in both themes so phone cameras can read it. */
export const QrCode: React.FC<{ value: string; className?: string }> = ({ value, className }) => {
  const [svg, setSvg] = useState('');

  useEffect(() => {
    let cancelled = false;
    setSvg('');
    void QRCode.toString(value, { type: 'svg', margin: 2, color: { dark: '#141210', light: '#FAF8F5' } })
      .then((markup) => {
        if (!cancelled) setSvg(markup);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [value]);

  return (
    <div
      className={['ab-qr-modal__frame', className].filter(Boolean).join(' ')}
      role="img"
      aria-label={tr(`QR code for ${value}`, `رمز QR لـ ${value}`)}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
};
