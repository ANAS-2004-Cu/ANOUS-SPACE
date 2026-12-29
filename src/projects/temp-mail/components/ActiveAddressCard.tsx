import React from 'react';
import { FiCopy, FiInbox, FiTrash2 } from 'react-icons/fi';
import { Badge } from '../../../shared/ui/Badge';
import { Button } from '../../../shared/ui/Button';
import { Surface } from '../../../shared/ui/Surface';
import { ProviderMeta } from '../types';
import { getCapabilityBadges } from '../providers';
import { tr } from '../../../shared/i18n';

export interface ActiveAddressCardProps {
  address: string;
  providerMeta: ProviderMeta;
  hasScrambledAlias?: boolean;
  scrambledEnabled?: boolean;
  onToggleScrambled?: (next: boolean) => void;
  onCopy: (address: string) => void;
  onOpenInbox: () => void;
  onResetSession?: () => void;
}

export const ActiveAddressCard: React.FC<ActiveAddressCardProps> = ({
  address,
  providerMeta,
  hasScrambledAlias = false,
  scrambledEnabled = false,
  onToggleScrambled,
  onCopy,
  onOpenInbox,
  onResetSession,
}) => {
  const badges = getCapabilityBadges(providerMeta.id);

  return (
    <Surface
      variant="accent"
      accent="slate"
      padded
      className="animate-enter"
      style={{ ['--stagger-index' as string]: 2 }}
    >
      <div className="ui-stack ui-stack--md">
        <div className="ui-row--between">
          <div className="ui-row">
            <span className="live-dot" />
            <span className="ui-section-title">{tr('Active ', 'صندوق ')}{providerMeta.label}{tr(' Inbox', ' نشط')}</span>
          </div>
          <div className="provider-cap-strip">
            {hasScrambledAlias && onToggleScrambled && (
              <label
                className="scrambled-toggle"
                data-enabled={scrambledEnabled}
                title={tr('Display and copy the scrambled alias while keeping the same inbox session', 'عرض ونسخ العنوان المموّه مع الاحتفاظ بنفس الصندوق')}
              >
                <input
                  type="checkbox"
                  checked={scrambledEnabled}
                  onChange={(e) => onToggleScrambled(e.target.checked)}
                />
                <span>{tr('Scrambled Address', 'عنوان مموّه')}</span>
              </label>
            )}
            {badges.slice(0, 3).map((b) => (
              <Badge key={b.label} tone={b.tone} pill>
                {b.label}
              </Badge>
            ))}
          </div>
        </div>

        <Surface
          as="div"
          variant="recessed"
          padded={false}
          className="active-address-well"
        >
          <span className="mono active-address-text">{address}</span>

          <div className="ui-row ui-row--wrap">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onCopy(address)}
              title={tr('Copy Email Address', 'نسخ عنوان البريد')}
            >
              <FiCopy size={13} />
              <span>{tr('Copy', 'نسخ')}</span>
            </Button>
            {onResetSession && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onResetSession}
                title={tr('Clear Saved Address', 'مسح العنوان المحفوظ')}
                aria-label={tr('Clear Saved Address', 'مسح العنوان المحفوظ')}
              >
                <FiTrash2 size={13} />
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={onOpenInbox}>
              <FiInbox size={13} />
              <span>{tr('Open Inbox', 'فتح الصندوق')}</span>
            </Button>
          </div>
        </Surface>
      </div>
    </Surface>
  );
};
