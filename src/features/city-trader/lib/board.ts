import { GroupId, Tile, TileType, Triple } from './types.js';

const city = (
  en: string,
  ar: string,
  group: GroupId,
  price: number,
  toll: number,
  rent: Triple,
  cost: Triple
): Tile => ({ name: { en, ar }, type: 'city', group, price, toll, rent, cost });

const special = (en: string, ar: string, type: TileType): Tile => ({ name: { en, ar }, type });

/** The 34 squares in play order. Every price and rent on the board lives here. */
export const BOARD: Tile[] = [
  special('Start', 'البداية', 'start'),
  city('Jerusalem', 'القدس', 'navy', 300, 35, [190, 900, 1550], [250, 750, 1000]),
  city('Gaza', 'غزة', 'navy', 250, 30, [130, 650, 910], [200, 600, 800]),
  special('Luck & Court', 'حظك أو محاكمة', 'either'),
  city('Beirut', 'بيروت', 'red', 300, 32, [180, 850, 1500], [200, 750, 1000]),
  city('Riyadh', 'الرياض', 'red', 250, 29, [130, 650, 900], [200, 600, 800]),
  city('Baghdad', 'بغداد', 'red', 250, 28, [120, 600, 850], [200, 600, 800]),
  special('Club', 'النادي', 'club'),
  city('Benghazi', 'بني غازي', 'blue', 150, 22, [75, 375, 650], [120, 440, 550]),
  city('Aden', 'عدن', 'blue', 100, 17, [77, 280, 600], [100, 310, 450]),
  special('Court', 'محاكمة', 'court'),
  city('Bahrain', 'البحرين', 'blue', 90, 15, [60, 200, 480], [80, 150, 250]),
  special('Luck', 'حظك', 'luck'),
  city('Casablanca', 'الدار البيضاء', 'green', 250, 30, [130, 600, 850], [200, 550, 750]),
  { name: { en: 'Petrol Station', ar: 'محطة بنزين' }, type: 'petrol', price: 300, toll: 40 },
  city('Tunis', 'تونس', 'green', 200, 25, [120, 600, 800], [165, 260, 490]),
  city('Algiers', 'الجزائر', 'green', 300, 35, [185, 850, 1000], [520, 750, 1000]),
  special('Express Bus', 'الأتوبيس السريع', 'bus'),
  city('Alexandria', 'الإسكندرية', 'rose', 325, 45, [220, 1000, 1700], [300, 850, 1200]),
  city('Aleppo', 'حلب', 'rose', 300, 35, [185, 850, 1500], [250, 750, 1000]),
  special('Court', 'محاكمة', 'court'),
  city('Aswan', 'أسوان', 'olive', 200, 27, [120, 700, 900], [165, 260, 490]),
  city('Damascus', 'دمشق', 'olive', 350, 50, [250, 1200, 1850], [320, 900, 1250]),
  city('Cairo', 'القاهرة', 'olive', 450, 55, [320, 1500, 2400], [400, 1200, 1600]),
  special('Lucky Jail', 'سجن الحظ', 'jail'),
  city('Khartoum', 'الخرطوم', 'maroon', 200, 27, [130, 630, 850], [170, 370, 500]),
  city('Amman', 'عمان', 'maroon', 250, 30, [120, 600, 850], [200, 550, 750]),
  city('Luxor', 'الأقصر', 'white', 200, 30, [75, 100, 150], [150, 550, 750]),
  city('Port Said', 'بورسعيد', 'maroon', 250, 30, [140, 700, 900], [210, 550, 800]),
  special('Luck', 'حظك', 'luck'),
  city('Sanaa', 'صنعاء', 'yellow', 250, 28, [125, 600, 900], [200, 550, 750]),
  special('Court', 'محاكمة', 'court'),
  city('Kuwait', 'الكويت', 'yellow', 250, 30, [125, 620, 925], [230, 600, 820]),
  city('Qatar', 'قطر', 'yellow', 150, 20, [75, 275, 600], [120, 260, 480]),
];

export const JAIL_TILE = BOARD.findIndex((t) => t.type === 'jail');

export const BUILDING_NAMES = [
  { en: 'Garage', ar: 'جراج' },
  { en: 'Rest house', ar: 'استراحة' },
  { en: 'Market', ar: 'سوق' },
];

export const groupTiles = (group: GroupId): number[] =>
  BOARD.flatMap((t, i) => (t.group === group ? [i] : []));
