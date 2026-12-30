import React, { useState } from 'react';
import { FiArrowRight, FiDownloadCloud } from 'react-icons/fi';
import { Surface } from '../../../shared/ui/Surface';
import { Button } from '../../../shared/ui/Button';
import { tr } from '../../../shared/i18n';

export interface QuickReceiveBarProps {
  loading: boolean;
  onReceive: (query: string) => void;
}

export const QuickReceiveBar: React.FC<QuickReceiveBarProps> = ({ loading, onReceive }) => {
  const [value, setValue] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    onReceive(value.trim());
  };

  return (
    <Surface
      variant="default"
      accent="terracotta"
      padded={false}
      className="ab-receive-bar animate-enter"
      style={{ ['--stagger-index' as string]: 1 }}
    >
      <form onSubmit={handleSubmit} className="ab-receive-bar__form">
        <div className="ab-receive-bar__lead">
          <span className="ab-receive-bar__icon" aria-hidden="true">
            <FiDownloadCloud size={16} />
          </span>
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={tr('Receive: enter code (e.g. A7K-92P), custom key, or paste AirBridge link...', 'للاستلام: اكتب الكود (مثل A7K-92P) أو المفتاح المخصص أو الصق رابط AirBridge...')}
            aria-label={tr('Enter transfer code, custom key, or AirBridge link', 'أدخل كود النقل أو المفتاح أو رابط AirBridge')}
            className="ab-receive-bar__input mono"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={loading}
          disabled={!value.trim()}
        >
          <span>{tr('Open Capsule', 'فتح الـ Capsule')}</span>
          <FiArrowRight size={14} className="flip-rtl" />
        </Button>
      </form>
    </Surface>
  );
};
