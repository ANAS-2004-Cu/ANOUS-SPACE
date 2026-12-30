import React, { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { SegmentedControl } from '../../../shared/ui/SegmentedControl';
import { tr } from '../../../shared/i18n';
import { roomMessage } from '../lib/online';
import { Avatar } from './Avatar';
import { ColorPicker } from './ColorPicker';

export interface OnlineSetupProps {
  /** Code from an invite link, if the player came through one. */
  invite: string;
  error: string | null;
  pending: boolean;
  onEnter: (body: Record<string, unknown>) => void;
}

export const OnlineSetup: React.FC<OnlineSetupProps> = ({ invite, error, pending, onEnter }) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState(0);
  const [code, setCode] = useState(invite);
  const [dice, setDice] = useState<'1' | '2'>('2');
  const [minutes, setMinutes] = useState<'0' | '30' | '60'>('30');
  const me = { name, color };

  return (
    <>
      <div className="ct-seat">
        <Avatar player={0} color={color} size={52} />
        <input
          type="text"
          className="ct-input ct-seat__name"
          maxLength={20}
          value={name}
          placeholder={tr('Your name', 'اسمك')}
          aria-label={tr('Your name', 'اسمك')}
          onChange={(e) => setName(e.target.value)}
        />
        <ColorPicker value={color} label={tr('Your colour', 'لونك')} onPick={setColor} />
      </div>

      <form
        className="ct-join"
        onSubmit={(e) => {
          e.preventDefault();
          onEnter({ op: 'join', code, ...me });
        }}
      >
        <input
          className="ct-input ct-join__code"
          value={code}
          maxLength={5}
          dir="ltr"
          autoCapitalize="characters"
          placeholder={tr('CODE', 'الكود')}
          aria-label={tr('Room code', 'كود الغرفة')}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
        />
        <Button type="submit" variant={invite ? 'primary' : 'secondary'} disabled={pending || code.length !== 5}>
          {tr('Join room', 'ادخل الغرفة')}
        </Button>
      </form>

      {!invite && (
        <>
          <p className="ct-or">{tr('or open a new room', 'أو افتح غرفة جديدة')}</p>
          <div className="ct-setup__row">
            <span className="ct-label">{tr('Dice', 'الزهر')}</span>
            <SegmentedControl
              equalWidth
              value={dice}
              onChange={setDice}
              options={[
                { value: '1', label: tr('One die', 'زهر واحد') },
                { value: '2', label: tr('Two dice', 'زهرين') },
              ]}
            />
          </div>
          <div className="ct-setup__row">
            <span className="ct-label">{tr('Length', 'مدة الجيم')}</span>
            <SegmentedControl
              equalWidth
              value={minutes}
              onChange={setMinutes}
              options={[
                { value: '30', label: tr('30 min', 'نص ساعة') },
                { value: '60', label: tr('1 hour', 'ساعة') },
                { value: '0', label: tr('Classic', 'كلاسيك') },
              ]}
            />
          </div>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={pending}
            onClick={() => onEnter({ op: 'create', diceCount: Number(dice), minutes: Number(minutes) || null, ...me })}
          >
            {tr('Create room', 'اعمل غرفة')}
          </Button>
        </>
      )}

      {error && <p className="ct-error" role="alert">{roomMessage(error)}</p>}
    </>
  );
};
