import React, { useState } from 'react';
import { FiPlay } from 'react-icons/fi';
import { Button } from '../../../shared/ui/Button';
import { SegmentedControl } from '../../../shared/ui/SegmentedControl';
import { Surface } from '../../../shared/ui/Surface';
import { tr } from '../../../shared/i18n';
import { NewMatch } from '../hooks/useCityTrader';
import { RULES } from '../lib/rules';
import { BotLevel } from '../lib/types';
import { Avatar } from './Avatar';
import { ColorPicker } from './ColorPicker';
import { OnlineSetup, OnlineSetupProps } from './OnlineSetup';
import { PLAYER_COLORS } from './shared';

type SeatKind = 'human' | BotLevel;

const defaultName = (i: number) =>
  [
    tr('Fathy', 'المعلم فتحي'),
    tr('Sheikh Awad', 'عم عوض'),
    tr('Nadia', 'أبلة نادية'),
    tr('Dr. Samir', 'الأستاذ سمير'),
    tr('Sousou', 'سوسو'),
    tr('Hamada', 'حمادة'),
  ][i];

export interface SetupScreenProps {
  onStart: (setup: NewMatch) => void;
  online: OnlineSetupProps;
}

export const SetupScreen: React.FC<SetupScreenProps> = ({ onStart, online }) => {
  const [mode, setMode] = useState<'local' | 'online'>(online.invite ? 'online' : 'local');
  const [count, setCount] = useState('2');
  const [kinds, setKinds] = useState<SeatKind[]>(['human', 'normal', 'normal', 'normal', 'normal', 'normal']);
  const [names, setNames] = useState<string[]>(Array(RULES.maxPlayers).fill(''));
  const [colors, setColors] = useState<number[]>(PLAYER_COLORS.map((_, i) => i));
  const [dice, setDice] = useState<'1' | '2'>('2');
  const [minutes, setMinutes] = useState<'0' | '30' | '60'>('30');

  const start = () =>
    onStart({
      seats: Array.from({ length: Number(count) }, (_, i) => {
        const kind = kinds[i];
        return { name: names[i].trim() || defaultName(i), bot: kind === 'human' ? null : kind, color: colors[i] };
      }),
      diceCount: dice === '1' ? 1 : 2,
      minutes: Number(minutes) || null,
    });

  const patch = <T,>(list: T[], i: number, value: T) => list.map((x, j) => (j === i ? value : x));

  // Taking another seat's colour swaps the two, so no two cars ever match.
  const paint = (seat: number, color: number) =>
    setColors(colors.map((c, j) => (j === seat ? color : c === color ? colors[seat] : c)));

  return (
    <Surface className="ct-setup">
      <SegmentedControl
        equalWidth
        value={mode}
        onChange={setMode}
        options={[
          { value: 'local', label: tr('This device', 'على نفس الجهاز') },
          { value: 'online', label: tr('Online', 'أونلاين') },
        ]}
      />
      {mode === 'online' ? (
        <OnlineSetup {...online} />
      ) : (
        <>
      <div className="ct-setup__row">
        <span className="ct-label">{tr('Players', 'عدد اللاعبين')}</span>
        <SegmentedControl
          equalWidth
          value={count}
          onChange={setCount}
          options={['2', '3', '4', '5', '6'].map((n) => ({ value: n, label: n }))}
        />
      </div>

      <ul className="ct-seats">
        {Array.from({ length: Number(count) }, (_, i) => (
          <li key={i} className="ct-seat">
            <Avatar player={i} color={colors[i]} size={52} />
            <input
              type="text"
              className="ct-input"
              maxLength={20}
              value={names[i]}
              placeholder={defaultName(i)}
              aria-label={tr(`Name of player ${i + 1}`, `اسم اللاعب ${i + 1}`)}
              onChange={(e) => setNames(patch(names, i, e.target.value))}
            />
            <select
              className="ct-input"
              value={kinds[i]}
              aria-label={tr(`Who plays seat ${i + 1}`, `مين بيلعب مكان ${i + 1}`)}
              onChange={(e) => setKinds(patch(kinds, i, e.target.value as SeatKind))}
            >
              <option value="human">{tr('Person', 'بني آدم')}</option>
              <option value="easy">{tr('Computer · easy', 'كمبيوتر · على قده')}</option>
              <option value="normal">{tr('Computer · normal', 'كمبيوتر · عادي')}</option>
              <option value="hard">{tr('Computer · hard', 'كمبيوتر · شاطر')}</option>
            </select>
            <ColorPicker value={colors[i]} label={tr(`Colour of player ${i + 1}`, `لون اللاعب ${i + 1}`)} onPick={(c) => paint(i, c)} />
          </li>
        ))}
      </ul>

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

      <Button variant="primary" size="lg" fullWidth onClick={start}>
        <FiPlay size={15} />
        <span>{tr('Start game', 'يلا نلعب')}</span>
      </Button>
        </>
      )}
    </Surface>
  );
};
