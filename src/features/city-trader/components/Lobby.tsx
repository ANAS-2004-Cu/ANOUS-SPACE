import React, { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { tr } from '../../../shared/i18n';
import { roomMessage, RoomView } from '../lib/online';
import { Avatar } from './Avatar';

export interface LobbyProps {
  room: RoomView;
  error: string | null;
  onSend: (body: Record<string, unknown>) => void;
  onLeave: () => void;
}

/** The waiting room: share the code, add computers, and the host starts. */
export const Lobby: React.FC<LobbyProps> = ({ room, error, onSend, onLeave }) => {
  const [copied, setCopied] = useState(false);
  const host = room.seat === 0;
  const link = `${window.location.origin}/city-trader?room=${room.code}`;

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: tr('Bank El Haz', 'بنك الحظ'), url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      // Closing the share sheet is not an error.
    }
  };

  return (
    <div className="ct-setup">
      <div className="ct-lobby__code">
        <span className="ct-label">{tr('Room code', 'كود الغرفة')}</span>
        <strong dir="ltr">{room.code}</strong>
        <Button onClick={share}>{copied ? tr('Link copied', 'الرابط اتنسخ') : tr('Invite friends', 'ابعت لأصحابك')}</Button>
      </div>

      <ul className="ct-seats">
        {room.seats.map((s, i) => (
          <li key={i} className="ct-lobby__seat">
            <Avatar player={i} color={s.color} size={40} />
            <span className="ui-truncate">{s.name}</span>
            <small>{s.bot ? '🤖' : i === room.seat ? tr('you', 'إنت') : i === 0 ? tr('host', 'صاحب الغرفة') : ''}</small>
            {host && s.bot && (
              <button type="button" aria-label={tr('Remove', 'شيل')} onClick={() => onSend({ op: 'removeBot', seat: i })}>
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>

      {host ? (
        <>
          <Button
            disabled={room.seats.length >= 6}
            onClick={() => onSend({ op: 'addBot', name: `${tr('Computer', 'كمبيوتر')} ${room.seats.length + 1}` })}
          >
            {tr('Add a computer', 'ضيف كمبيوتر')}
          </Button>
          <Button variant="primary" size="lg" fullWidth disabled={room.seats.length < 2} onClick={() => onSend({ op: 'start' })}>
            {tr('Start game', 'يلا نلعب')}
          </Button>
        </>
      ) : (
        <p className="ct-or">{tr('Waiting for the host to start…', 'مستنيين صاحب الغرفة يبدأ…')}</p>
      )}
      <Button variant="danger" onClick={onLeave}>{tr('Leave room', 'اخرج من الغرفة')}</Button>
      {error && <p className="ct-error" role="alert">{roomMessage(error)}</p>}
    </div>
  );
};
