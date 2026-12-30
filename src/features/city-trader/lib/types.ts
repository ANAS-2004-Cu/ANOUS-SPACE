export type Text = { en: string; ar: string };

export type TileType = 'start' | 'city' | 'petrol' | 'either' | 'luck' | 'court' | 'club' | 'bus' | 'jail';

export type GroupId =
  | 'navy' | 'red' | 'blue' | 'green' | 'rose' | 'olive' | 'maroon' | 'white' | 'yellow';

/** Three building levels, from the deed: garage, rest house, market. */
export type Triple = [number, number, number];

export interface Tile {
  name: Text;
  type: TileType;
  price?: number;
  group?: GroupId;
  toll?: number;
  rent?: Triple;
  cost?: Triple;
}

export type BotLevel = 'easy' | 'normal' | 'hard';

export interface Player {
  name: string;
  bot: BotLevel | null;
  /** Index of the chosen colour; absent in games saved before colours could be chosen. */
  color?: number;
  cash: number;
  position: number;
  /** Set on entering jail; cleared by sitting out one turn or paying the fine. */
  jailed: boolean;
  skipTurn: boolean;
  safetyCards: number;
  shieldCards: number;
  clubMember: boolean;
  doubleNext: boolean;
  bankrupt: boolean;
}

export type CardEffect =
  | { kind: 'gain'; amount: number }
  | { kind: 'pay'; amount: number }
  | { kind: 'fromEach'; amount: number }
  | { kind: 'moveTo'; tile: number }
  | { kind: 'advance'; steps: number; rentFactor?: number }
  | { kind: 'back'; steps: number; bonus: number }
  | { kind: 'chooseCity'; tiles: number[]; bonus: number }
  | { kind: 'cashOrCity'; amount: number; maxPrice: number }
  | { kind: 'shield' }
  | { kind: 'safety' }
  | { kind: 'jail'; fine: number }
  | { kind: 'payOrJail'; amount: number }
  | { kind: 'skip'; fine: number }
  | { kind: 'perBuilding'; amounts: Triple }
  | { kind: 'repairs'; amounts: Triple }
  | { kind: 'fromOwners'; tiles: number[]; amount: number };

export type DeckId = 'luck' | 'court';

export interface Card {
  text: Text;
  detail: Text;
  effect: CardEffect;
}

export type Phase =
  | 'roll'
  | 'buy'
  | 'club'
  | 'card'
  | 'choice'
  | 'debt'
  | 'end'
  | 'offer'
  | 'auction'
  | 'over';

export interface Debt {
  to: number | null;
  amount: number;
}

export interface Offer {
  tile: number;
  to: number;
  price: number;
}

export interface Auction {
  tile: number;
  /** Players still to bid, in order. The seller picks once this is empty. */
  waiting: number[];
  bids: { player: number; amount: number }[];
}

export interface GameState {
  rng: number;
  diceCount: 1 | 2;
  players: Player[];
  current: number;
  phase: Phase;
  /** Phase to return to after an offer or auction. */
  resume: Phase;
  dice: number[];
  /** How many times the dice were thrown, so the UI can tell two equal rolls apart. */
  rolls: number;
  owner: (number | null)[];
  level: number[];
  mortgaged: boolean[];
  decks: Record<DeckId, number[]>;
  /** Decks still to draw from on this square. */
  draws: DeckId[];
  card: { deck: DeckId; index: number } | null;
  debts: Debt[];
  offer: Offer | null;
  auction: Auction | null;
  rentFactor: number;
  winner: number | null;
  log: Text[];
}

export type Action =
  | { type: 'ROLL' }
  | { type: 'BUY' }
  | { type: 'DECLINE' }
  | { type: 'JOIN_CLUB' }
  | { type: 'PAY_VISIT' }
  | { type: 'ACCEPT_CARD' }
  | { type: 'CHOOSE'; option: number }
  | { type: 'PAY_JAIL_FINE' }
  | { type: 'SIT_OUT' }
  | { type: 'BUILD'; tile: number; level: number }
  | { type: 'SELL_BUILDING'; tile: number }
  | { type: 'MORTGAGE'; tile: number }
  | { type: 'UNMORTGAGE'; tile: number }
  | { type: 'SELL_TO_BANK'; tile: number }
  | { type: 'OFFER'; tile: number; to: number; price: number }
  | { type: 'ANSWER_OFFER'; accept: boolean }
  | { type: 'START_AUCTION'; tile: number }
  | { type: 'BID'; amount: number }
  | { type: 'CLOSE_AUCTION'; winner: number | null }
  | { type: 'PAY_DEBT' }
  | { type: 'LIQUIDATE' }
  | { type: 'END_TURN' }
  | { type: 'RESIGN'; player: number };
