import { MailProviderAdapter, MailProviderId, ProviderMeta } from '../types';
import { grabMailAdapter } from './grabMail';
import { catchmailAdapter } from './catchmail';
import { tempMailIoAdapter } from './tempMailIo';
import { inboxesAdapter } from './inboxes';
import { tempMailLolAdapter } from './tempMailLol';
import { tempmailPlusAdapter } from './tempmailPlus';
import { dropMailAdapter } from './dropMail';
import { guerrillaMailAdapter } from './guerrillaMail';
import { tr } from '../../../shared/i18n';

export { generateRandomUsername } from './http';
export { TEMPMAIL_PLUS_DOMAINS } from './tempmailPlus';
export { CATCHMAIL_DOMAINS } from './catchmail';
export { GUERRILLA_DOMAINS, resolveGuerrillaDisplayAddress } from './guerrillaMail';

export const PROVIDER_ORDER: MailProviderId[] = [
  'grabmail.io',
  'catchmail.io',
  'temp-mail.io',
  'inboxes.com',
  'tempmail.lol',
  'tempmail.plus',
  'dropmail.me',
  'guerrillamail',
];

export const PROVIDER_ADAPTERS: Record<MailProviderId, MailProviderAdapter> = {
  'grabmail.io': grabMailAdapter,
  'catchmail.io': catchmailAdapter,
  'temp-mail.io': tempMailIoAdapter,
  'inboxes.com': inboxesAdapter,
  'tempmail.lol': tempMailLolAdapter,
  'tempmail.plus': tempmailPlusAdapter,
  'dropmail.me': dropMailAdapter,
  guerrillamail: guerrillaMailAdapter,
};

export const PROVIDERS_META: Record<MailProviderId, ProviderMeta> = {
  'grabmail.io': {
    id: 'grabmail.io',
    label: 'GrabMail',
    get shortDescription() {
      return tr('Zero-signup stateless REST inbox with live public domains, attachments, and message deletion.', 'صندوق مباشر بدون تسجيل، بـ Domains عامة ومرفقات وحذف للرسائل.');
    },
    capabilities: grabMailAdapter.capabilities,
  },
  'catchmail.io': {
    id: 'catchmail.io',
    label: 'Catchmail.io',
    get shortDescription() {
      return tr('Zero-signup stateless inbox with 3 official domains (@catchmail.io, @mailistry.com, @zeppost.com) or custom domain.', 'صندوق بدون تسجيل بثلاثة Domains رسمية (@catchmail.io و@mailistry.com و@zeppost.com) أو Domain مخصص.');
    },
    capabilities: catchmailAdapter.capabilities,
  },
  'temp-mail.io': {
    id: 'temp-mail.io',
    label: 'Temp-Mail.io',
    get shortDescription() {
      return tr('Fast REST inbox with custom alias, live domain list, inline bodies, and message deletion.', 'صندوق سريع باسم مستعار وقائمة Domains حية ونصوص مباشرة وحذف للرسائل.');
    },
    capabilities: tempMailIoAdapter.capabilities,
  },
  'inboxes.com': {
    id: 'inboxes.com',
    label: 'Inboxes.com',
    get shortDescription() {
      return tr('Stateless Public v2 addresses with 18+ selectable domains and automatic expiry.', 'عناوين بأكثر من 18 Domain للاختيار وانتهاء تلقائي.');
    },
    capabilities: inboxesAdapter.capabilities,
  },
  'tempmail.lol': {
    id: 'tempmail.lol',
    label: 'Tempmail.lol',
    get shortDescription() {
      return tr('Dynamic v3 server-assigned addresses with token polling and inline message bodies.', 'عناوين يحددها الخادم مع متابعة بالرمز ونصوص رسائل مباشرة.');
    },
    capabilities: tempMailLolAdapter.capabilities,
  },
  'tempmail.plus': {
    id: 'tempmail.plus',
    label: 'TempMail.Plus',
    get shortDescription() {
      return tr('Stateless custom alias across 8 curated domains with attachments and delete support.', 'اسم مستعار مخصص على 8 Domains مع المرفقات والحذف.');
    },
    capabilities: tempmailPlusAdapter.capabilities,
  },
  'dropmail.me': {
    id: 'dropmail.me',
    label: 'DropMail.me',
    get shortDescription() {
      return tr('Ephemeral GraphQL sessions with selectable domains, auto-assigned prefix, and inline delivery.', 'جلسات مؤقتة بـ Domains للاختيار وبادئة تلقائية وتسليم مباشر.');
    },
    capabilities: dropMailAdapter.capabilities,
  },
  guerrillamail: {
    id: 'guerrillamail',
    label: 'Guerrilla Mail',
    get shortDescription() {
      return tr('Classic sid_token mailbox supporting custom alias, 11 selectable domains, scrambled alias toggle, and deletion.', 'صندوق sid_token الكلاسيكي باسم مستعار و11 Domain وعنوان مموّه وحذف.');
    },
    capabilities: guerrillaMailAdapter.capabilities,
  },
};

export function getCapabilityBadges(id: MailProviderId): Array<{
  label: string;
  tone: 'slate' | 'sage' | 'ochre' | 'neutral';
}> {
  const cap = PROVIDER_ADAPTERS[id].capabilities;
  const badges: Array<{
    label: string;
    tone: 'slate' | 'sage' | 'ochre' | 'neutral';
  }> = [];

  if (cap.mode === 'stateless') {
    badges.push({ label: tr('Stateless', 'بدون جلسة'), tone: 'sage' });
  } else if (cap.mode === 'token') {
    badges.push({ label: tr('Token Auth', 'برمز دخول'), tone: 'slate' });
  } else {
    badges.push({ label: tr('Session', 'بجلسة'), tone: 'slate' });
  }

  if (cap.supportsCustomUsername) {
    badges.push({ label: tr('Custom Alias', 'اسم مخصص'), tone: 'neutral' });
  } else {
    badges.push({ label: tr('Auto Prefix', 'بادئة تلقائية'), tone: 'ochre' });
  }

  if (cap.protocol === 'graphql') {
    badges.push({ label: 'GraphQL', tone: 'slate' });
  }

  if (cap.supportsAttachments) {
    badges.push({ label: tr('Attachments', 'مرفقات'), tone: 'sage' });
  }

  if (!cap.supportsDelete) {
    badges.push({ label: 'Auto-Expire', tone: 'ochre' });
  }

  return badges;
}
