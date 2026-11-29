export type ProjectCategory = 'Tools' | 'Games' | 'Projects' | 'Private';

export interface ProjectItem {
  id: string;
  title: string;
  description: string;
  category: ProjectCategory;
  type: 'internal' | 'external';
  to?: string;
  externalUrl?: string;
  badge?: string;
  featured?: boolean;
  stack?: string[];
  keywords?: string[];
}

export const PUBLIC_PROJECTS: ProjectItem[] = [
  {
    id: 'airbridge',
    title: 'AirBridge',
    description:
      'Omnidirectional zero-friction transfer & E2EE sync bridge for text, links, code, screenshots, and multi-file bundles (up to 200 MB) across any devices.',
    category: 'Tools',
    type: 'internal',
    to: '/airbridge',
    badge: 'Transfer · E2EE',
    featured: true,
    keywords: [
      'airbridge',
      'transfer',
      'share',
      'drop',
      'sync',
      'clipboard',
      'files',
      'bundle',
      'capsule',
      'stream',
      'e2ee',
      'qr',
    ],
  },
  {
    id: 'scratchpad',
    title: 'Quick Scratchpad & File Maker',
    description:
      'Persistent text and code pad with JSON formatting/validation, file import, and instant multi-extension export.',
    category: 'Tools',
    type: 'internal',
    to: '/scratchpad',
    badge: 'Utility',
    featured: false,
    keywords: ['notes', 'json', 'editor', 'download', 'file', 'env', 'code'],
  },
  {
    id: 'temp-mail',
    title: 'Temp-Mail Client',
    description:
      'Disposable email client across 8 live providers: GrabMail, Catchmail.io, Temp-Mail.io, Inboxes.com, Tempmail.lol, TempMail.Plus, DropMail.me, and Guerrilla Mail.',
    category: 'Tools',
    type: 'internal',
    to: '/temp-mail',
    badge: 'Email · 8 APIs',
    featured: false,
    keywords: [
      'email',
      'inbox',
      'disposable',
      'grabmail',
      'catchmail',
      'temp-mail.io',
      'tempmailio',
      'inboxes',
      'tempmail.lol',
      'tempmail.plus',
      'dropmail',
      'guerrilla',
    ],
  },
  {
    id: 'tic-tac-toe',
    title: 'Tic-Tac-Toe (Classic & 3-Marker)',
    description:
      'Classic 3×3 grid and no-draw 3-Marker mode (max 3 pieces per player) with single-player AI and pass-and-play.',
    category: 'Games',
    type: 'internal',
    to: '/tic-tac-toe',
    badge: 'Board',
    featured: false,
    keywords: ['xo', 'tictactoe', '3-marker', 'fifo', 'ai', 'game2', 'game3'],
  },
  {
    id: 'guess-game',
    title: 'Number Guess (0–99)',
    description:
      'Guess a hidden number from 0 to 99 within 10 tries using higher/lower hints and live range tracking.',
    category: 'Games',
    type: 'internal',
    to: '/guess-game',
    badge: 'Puzzle',
    featured: false,
    keywords: ['number', 'guess', 'game1', 'puzzle'],
  },
  {
    id: 'ecommerce-showcase',
    title: 'Full-Stack E-Commerce Platform',
    description:
      'Full-stack storefront featuring catalog filtering, cart state management, checkout flow, and order tracking.',
    category: 'Projects',
    type: 'external',
    externalUrl: 'https://github.com/ANAS-2004-Cu',
    badge: 'Showcase',
    featured: true,
    stack: ['React', 'TypeScript', 'REST API', 'Cart & Checkout'],
    keywords: ['store', 'shop', 'commerce', 'web', 'portfolio', 'live demo'],
  },
];

export function resolveInternalTarget(item: ProjectItem): string | undefined {
  if (item.to) return item.to;
  if (item.externalUrl && item.externalUrl.startsWith('/')) return item.externalUrl;
  return undefined;
}
