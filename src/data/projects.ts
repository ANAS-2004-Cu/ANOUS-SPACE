import { tr } from '../shared/i18n';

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

export function categoryLabel(category: ProjectCategory): string {
  switch (category) {
    case 'Tools':
      return tr('Tools', 'أدوات');
    case 'Games':
      return tr('Games', 'ألعاب');
    case 'Projects':
      return tr('Projects', 'مشاريع');
    default:
      return tr('Private', 'خاص');
  }
}

export const PUBLIC_PROJECTS: ProjectItem[] = [
  {
    id: 'airbridge',
    title: 'AirBridge',
    get description() {
      return tr('Omnidirectional zero-friction transfer & E2EE sync bridge for text, links, code, screenshots, and multi-file bundles (up to 200 MB) across any devices.', 'نقل ومزامنة مشفّرة من الطرف للطرف، بدون تعقيد، للنصوص والروابط والأكواد ولقطات الشاشة ومجموعات الملفات (حتى 200 ميجابايت) بين أي أجهزة.');
    },
    category: 'Tools',
    type: 'internal',
    to: '/airbridge',
    get badge() {
      return tr('Transfer · E2EE', 'نقل · تشفير تام');
    },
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
    get title() {
      return tr('Quick Scratchpad & File Maker', 'مفكرة سريعة وصانع ملفات');
    },
    get description() {
      return tr('Persistent text and code pad with JSON formatting/validation, file import, and instant multi-extension export.', 'مفكرة دائمة للنصوص والأكواد مع تنسيق وفحص JSON، واستيراد الملفات، وتصدير فوري بامتدادات متعددة.');
    },
    category: 'Tools',
    type: 'internal',
    to: '/scratchpad',
    get badge() {
      return tr('Utility', 'أداة');
    },
    featured: false,
    keywords: ['notes', 'json', 'editor', 'download', 'file', 'env', 'code'],
  },
  {
    id: 'temp-mail',
    get title() {
      return tr('Temp-Mail Client', 'البريد المؤقت');
    },
    get description() {
      return tr('Disposable email client across 8 live providers: GrabMail, Catchmail.io, Temp-Mail.io, Inboxes.com, Tempmail.lol, TempMail.Plus, DropMail.me, and Guerrilla Mail.', 'عميل بريد مؤقت يعمل مع 8 مزودين: GrabMail و Catchmail.io و Temp-Mail.io و Inboxes.com و Tempmail.lol و TempMail.Plus و DropMail.me و Guerrilla Mail.');
    },
    category: 'Tools',
    type: 'internal',
    to: '/temp-mail',
    get badge() {
      return tr('Email · 8 APIs', 'بريد · 8 واجهات');
    },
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
    get title() {
      return tr('Tic-Tac-Toe (Classic & 3-Marker)', 'إكس أو (كلاسيك و3 قطع)');
    },
    get description() {
      return tr('Classic 3×3 grid and no-draw 3-Marker mode (max 3 pieces per player) with single-player AI and pass-and-play.', 'لوحة 3×3 الكلاسيكية، ووضع 3 قطع بدون تعادل (بحد أقصى 3 قطع لكل لاعب)، ضد الكمبيوتر أو لاعبين على نفس الجهاز.');
    },
    category: 'Games',
    type: 'internal',
    to: '/tic-tac-toe',
    get badge() {
      return tr('Board', 'لوحية');
    },
    featured: false,
    keywords: ['xo', 'tictactoe', '3-marker', 'fifo', 'ai', 'game2', 'game3'],
  },
  {
    id: 'guess-game',
    get title() {
      return tr('Number Guess (0–99)', 'خمّن الرقم (0–99)');
    },
    get description() {
      return tr('Guess a hidden number from 0 to 99 within 10 tries using higher/lower hints and live range tracking.', 'خمّن رقمًا مخفيًا من 0 إلى 99 في 10 محاولات بمساعدة تلميحات أعلى/أقل وتتبع النطاق الممكن.');
    },
    category: 'Games',
    type: 'internal',
    to: '/guess-game',
    get badge() {
      return tr('Puzzle', 'ألغاز');
    },
    featured: false,
    keywords: ['number', 'guess', 'game1', 'puzzle'],
  },
  {
    id: 'city-trader',
    get title() {
      return tr('Bank El Haz', 'بنك الحظ');
    },
    get description() {
      return tr('Property board game for 2–6 players: buy cities, build, collect rent. One device or against the computer.', 'لعبة عقارات لوحية من 2 لـ 6 لاعبين: اشتري مدن وابني وحصّل إيجار، على نفس الجهاز أو ضد الكمبيوتر.');
    },
    category: 'Games',
    type: 'internal',
    to: '/city-trader',
    get badge() {
      return tr('Board', 'لوحية');
    },
    featured: false,
    keywords: ['board', 'property', 'bank', 'haz', 'بنك الحظ', 'تاجر المدن', 'city trader', 'game'],
  },
  {
    id: 'ecommerce-showcase',
    get title() {
      return tr('Full-Stack E-Commerce Platform', 'منصة تجارة إلكترونية متكاملة');
    },
    get description() {
      return tr('Full-stack storefront featuring catalog filtering, cart state management, checkout flow, and order tracking.', 'متجر متكامل فيه فلترة للمنتجات وإدارة سلة الشراء وإتمام الطلب وتتبعه.');
    },
    category: 'Projects',
    type: 'external',
    externalUrl: 'https://github.com/ANAS-2004-Cu/SUPER-MALL',
    get badge() {
      return tr('Showcase', 'مشروع');
    },
    featured: true,
    get stack() {
      return ['React', 'TypeScript', 'REST API', tr('Cart & Checkout', 'السلة والدفع')];
    },
    keywords: ['store', 'shop', 'commerce', 'web', 'portfolio', 'live demo'],
  },
];

export function resolveInternalTarget(item: ProjectItem): string | undefined {
  if (item.to) return item.to;
  if (item.externalUrl && item.externalUrl.startsWith('/')) return item.externalUrl;
  return undefined;
}
