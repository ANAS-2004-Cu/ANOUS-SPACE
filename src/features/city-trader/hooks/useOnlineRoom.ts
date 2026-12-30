import { useCallback, useEffect, useRef, useState } from 'react';
import { callRoom, readSession, Reply, RoomError, RoomView, saveSession, Session } from '../lib/online';
import { Action } from '../lib/types';

const POLL_MS = 1300;
/** A tab in the background still says it is there, just less often. */
const HIDDEN_POLL_MS = 8000;

export function useOnlineRoom() {
  const [session, setSession] = useState<Session | null>(readSession);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const version = useRef(0);
  const sending = useRef(false);

  const accept = useCallback((reply: Reply) => {
    const next = reply.room;
    if (!next || next.version < version.current) return;
    version.current = next.version;
    setRoom(next);
    setEndsAt(next.msLeft === null ? null : Date.now() + next.msLeft);
  }, []);

  const forget = useCallback(() => {
    saveSession(null);
    version.current = 0;
    setSession(null);
    setRoom(null);
  }, []);

  const failed = useCallback(
    (err: unknown) => {
      const code = err instanceof RoomError ? err.message : 'unavailable';
      // A move that lost a race is not worth a message; the next poll shows the truth.
      if (code === 'not_your_turn' || code === 'not_allowed' || code === 'busy') return;
      if (code === 'not_found' || code === 'not_seated') forget();
      setError(code);
    },
    [forget]
  );

  useEffect(() => {
    if (!session) return;
    let stopped = false;
    let timer = 0;
    const poll = async () => {
      try {
        const reply = await callRoom({ op: 'state', ...session, since: version.current });
        if (stopped) return;
        accept(reply);
        setError(null);
      } catch (err) {
        if (stopped) return;
        failed(err);
      }
      timer = window.setTimeout(poll, document.hidden ? HIDDEN_POLL_MS : POLL_MS);
    };
    poll();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [session, accept, failed]);

  useEffect(() => {
    if (!endsAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    setNow(Date.now());
    return () => window.clearInterval(timer);
  }, [endsAt]);

  /** Takes a seat, by opening a room or joining one. */
  const enter = useCallback(
    async (body: Record<string, unknown>) => {
      setPending(true);
      setError(null);
      try {
        const reply = await callRoom(body);
        const next = { code: reply.room!.code, token: reply.token! };
        saveSession(next);
        version.current = 0;
        accept(reply);
        setSession(next);
      } catch (err) {
        setError(err instanceof RoomError ? err.message : 'unavailable');
      } finally {
        setPending(false);
      }
    },
    [accept]
  );

  const send = useCallback(
    async (body: Record<string, unknown>) => {
      if (!session || sending.current) return;
      sending.current = true;
      try {
        accept(await callRoom({ ...body, ...session }));
        setError(null);
      } catch (err) {
        failed(err);
      } finally {
        sending.current = false;
      }
    },
    [session, accept, failed]
  );

  const dispatch = useCallback((action: Action) => void send({ op: 'action', action }), [send]);

  const leave = useCallback(() => {
    if (session) callRoom({ op: 'leave', ...session }).catch(() => undefined);
    forget();
    setError(null);
  }, [session, forget]);

  return {
    inRoom: Boolean(session),
    room,
    msLeft: endsAt ? Math.max(0, endsAt - now) : null,
    error,
    pending,
    enter,
    send,
    dispatch,
    leave,
  };
}
