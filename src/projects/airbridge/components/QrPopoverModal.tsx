import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { FiCopy, FiGrid } from 'react-icons/fi';
import { Modal } from '../../../shared/ui/Modal';
import { Button } from '../../../shared/ui/Button';
import { copyText } from '../../../shared/utils/clipboard';
import { useAlert } from '../../../shared/context/AlertContext';
import { tr } from '../../../shared/i18n';

export interface QrPopoverModalProps {
  open: boolean;
  onClose: () => void;
  value: string;
  title?: string;
  subtitle?: string;
  codeDisplay?: string;
}

export const QrPopoverModal: React.FC<QrPopoverModalProps> = ({
  open,
  onClose,
  value,
  title = tr('Scan QR Code', 'امسح رمز QR'),
  subtitle,
  codeDisplay,
}) => {
  const { showToast } = useAlert();
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    if (!open || !value) return;
    let cancelled = false;
    void QRCode.toString(value, {
      type: 'svg',
      margin: 2,
      width: 240,
      color: {
        dark: '#141210',
        light: '#FAF8F5',
      },
    })
      .then((svg) => {
        if (!cancelled) setSvgMarkup(svg);
      })
      .catch(() => {
        if (!cancelled) setSvgMarkup('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, value]);

  const handleCopyLink = async () => {
    await copyText(value);
    showToast({ title: tr('Link Copied', 'تم نسخ الرابط'), message: tr('Direct AirBridge URL copied to clipboard.', 'تم نسخ رابط AirBridge المباشر.'), type: 'success' });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <>
          <FiGrid size={15} color="var(--accent)" />
          <span>{title}</span>
        </>
      }
    >
      <div className="ui-modal-body ab-qr-modal">
        {codeDisplay && <div className="mono ab-qr-modal__code">{codeDisplay}</div>}
        <div
          className="ab-qr-modal__frame"
          aria-label={tr(`QR code for ${value}`, `رمز QR لـ ${value}`)}
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
        {subtitle && <p className="ui-section-subtitle ab-qr-modal__sub">{subtitle}</p>}
        <div className="ab-qr-modal__url mono ui-truncate" title={value}>
          {value}
        </div>
        <div className="ui-row" style={{ justifyContent: 'flex-end', width: '100%' }}>
          <Button variant="secondary" size="sm" onClick={handleCopyLink}>
            <FiCopy size={13} />
            <span>{tr('Copy Link', 'نسخ الرابط')}</span>
          </Button>
          <Button variant="primary" size="sm" onClick={onClose}>{tr('Done', 'تم')}</Button>
        </div>
      </div>
    </Modal>
  );
};
