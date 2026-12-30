import { tr } from '../../../shared/i18n';
import { Text } from '../lib/types';

export const txt = (t: Text) => tr(t.en, t.ar);

export const money = (amount: number) => `${amount.toLocaleString('en-US')} ${tr('EGP', 'ج')}`;

export const PLAYER_COLORS = ['#d9534f', '#3b82c4', '#3f9d6b', '#d99a2b', '#8e5bb5', '#1fa3a3'];

export const AVATARS = ['🦁', '🐪', '🦊', '🐱', '🦅', '🐢'];
