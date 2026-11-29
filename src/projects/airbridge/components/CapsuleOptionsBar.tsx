import React from 'react';
import {
  FiCheckCircle,
  FiClock,
  FiEye,
  FiKey,
  FiLock,
  FiShield,
  FiXCircle,
} from 'react-icons/fi';
import { Badge } from '../../../shared/ui/Badge';
import { Input } from '../../../shared/ui/Input';
import { CustomKeyStatus } from '../useQuickCapsule';
import { AddressMode, RetrievalLimit, TtlPreset } from '../types';

const TTL_OPTIONS: Array<{ value: TtlPreset; label: string }> = [
  { value: '10m', label: '10m' },
  { value: '1h', label: '1h' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
];

const VIEW_OPTIONS: Array<{ value: RetrievalLimit; label: string }> = [
  { value: 1, label: 'Burn (1 view)' },
  { value: 3, label: '3 views' },
  { value: null, label: 'Unlimited' },
];

export interface CapsuleOptionsBarProps {
  addressMode: AddressMode;
  onAddressModeChange: (mode: AddressMode) => void;
  customKey: string;
  onCustomKeyChange: (val: string) => void;
  customKeyStatus: CustomKeyStatus;
  pinEnabled: boolean;
  onPinEnabledChange: (enabled: boolean) => void;
  pinValue: string;
  onPinValueChange: (val: string) => void;
  ttlPreset: TtlPreset;
  onTtlChange: (ttl: TtlPreset) => void;
  maxViews: RetrievalLimit;
  onMaxViewsChange: (limit: RetrievalLimit) => void;
  disabled?: boolean;
}

export const CapsuleOptionsBar: React.FC<CapsuleOptionsBarProps> = ({
  addressMode,
  onAddressModeChange,
  customKey,
  onCustomKeyChange,
  customKeyStatus,
  pinEnabled,
  onPinEnabledChange,
  pinValue,
  onPinValueChange,
  ttlPreset,
  onTtlChange,
  maxViews,
  onMaxViewsChange,
  disabled = false,
}) => {
  return (
    <div className="ab-options-grid">
      {/* Addressing & Encryption */}
      <div className="ab-option-group">
        <div className="ab-option-group__label">
          <FiKey size={12} />
          <span>Addressing &amp; Security</span>
        </div>

        <div className="ui-row ui-row--sm ui-row--wrap">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAddressModeChange('auto')}
            className={['ab-pill', addressMode === 'auto' ? 'ab-pill--active' : ''].join(' ')}
          >
            Auto 6-Char Code
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAddressModeChange('custom')}
            className={['ab-pill', addressMode === 'custom' ? 'ab-pill--active' : ''].join(' ')}
          >
            <FiShield size={12} />
            <span>Custom Key (E2EE)</span>
          </button>

          {addressMode === 'auto' && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPinEnabledChange(!pinEnabled)}
              className={['ab-pill', pinEnabled ? 'ab-pill--sage' : ''].join(' ')}
              title="Add client-side AES-256-GCM encryption protected by a PIN"
            >
              <FiLock size={12} />
              <span>{pinEnabled ? 'PIN E2EE: On' : '+ PIN Lock'}</span>
            </button>
          )}
        </div>

        {addressMode === 'auto' && pinEnabled && (
          <div className="ab-option-subinput">
            <Input
              type="password"
              mono
              value={pinValue}
              onChange={(e) => onPinValueChange(e.target.value)}
              placeholder="Enter PIN (min 4 chars) for Zero-Knowledge E2EE"
              aria-label="Capsule encryption PIN"
              disabled={disabled}
            />
          </div>
        )}

        {addressMode === 'custom' && (
          <div className="ab-option-subinput">
            <div className="ui-row ui-row--sm">
              <div className="ui-flex-1">
                <Input
                  type="text"
                  mono
                  value={customKey}
                  onChange={(e) => onCustomKeyChange(e.target.value)}
                  placeholder="Define custom passphrase/key (min 6 chars)..."
                  aria-label="Custom transfer key"
                  autoComplete="off"
                  disabled={disabled}
                />
              </div>
              {customKeyStatus === 'checking' && <Badge tone="slate">Checking...</Badge>}
              {customKeyStatus === 'too_short' && <Badge tone="warning">Min 6 chars</Badge>}
              {customKeyStatus === 'available' && (
                <Badge tone="success">
                  <FiCheckCircle size={11} />
                  <span>Available · E2EE</span>
                </Badge>
              )}
              {customKeyStatus === 'taken' && (
                <Badge tone="danger">
                  <FiXCircle size={11} />
                  <span>Taken</span>
                </Badge>
              )}
            </div>
            <span className="ui-field__hint">
              Zero-Knowledge: key derives client-side AES-256-GCM encryption; the server never sees raw data or your key.
            </span>
          </div>
        )}
      </div>

      {/* Dual Self-Destruct Lifecycle */}
      <div className="ab-option-group">
        <div className="ab-option-group__label">
          <FiClock size={12} />
          <span>Self-Destruct (Whichever Comes First)</span>
        </div>

        <div className="ab-lifecycle-rows">
          <div className="ui-row ui-row--sm ui-row--wrap">
            <span className="mono ab-mini-label">TTL:</span>
            {TTL_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                onClick={() => onTtlChange(opt.value)}
                className={['ab-pill', ttlPreset === opt.value ? 'ab-pill--active' : ''].join(' ')}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="ui-row ui-row--sm ui-row--wrap">
            <span className="mono ab-mini-label">
              <FiEye size={11} />
            </span>
            {VIEW_OPTIONS.map((opt) => (
              <button
                key={String(opt.value)}
                type="button"
                disabled={disabled}
                onClick={() => onMaxViewsChange(opt.value)}
                className={[
                  'ab-pill',
                  maxViews === opt.value
                    ? opt.value === 1
                      ? 'ab-pill--ochre'
                      : 'ab-pill--active'
                    : '',
                ].join(' ')}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
