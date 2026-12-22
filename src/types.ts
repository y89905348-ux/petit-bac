export interface Category {
  id: string;
  label: string;
  emoji?: string;
  placeholder?: string;
}

export interface BadgeDetail {
  id: string;
  name: string;
  desc: string;
  tier?: 'commun' | 'rare' | 'epique' | 'legendaire';
  unlocked: boolean;
  progress: number;
  target: number;
}

export interface PowerupItem {
  id: 'autofill' | 'double' | 'extra_time';
  name: string;
  desc: string;
  cost: number;
}

export interface Player {
  id: string;
  name: string;
  avatar: string;
  isBot?: boolean;
  botDifficulty?: 'facile' | 'normal' | 'expert' | null;
  online: boolean;
  inDuel?: boolean;
  totalScore: number;
  wins: number;
  duelsPlayed: number;
  streak: number;
  level: number;
  xp: number;
  nextLevelXp: number;
  rankTitle: string;
  credits: number;
  inventory: Record<'autofill' | 'double' | 'extra_time', number>;
  badgeDetails: BadgeDetail[];
  badges: string[];
}

export interface DuelParticipant {
  id: string;
  name: string;
  avatar: string;
  score?: number;
}

export interface WordEval {
  raw: string;
  status: 'unique' | 'duplicate' | 'self_duplicate' | 'empty' | 'wrong_letter' | 'auto_rejected' | 'ai_rejected' | 'invalid';
  points: number;
  valid: boolean;
  aiNote?: string;
}

export interface DuelEvalPlayer {
  total: number;
  bonusPoints?: number;
  uniqueCount: number;
  details: Record<string, WordEval>;
}

export interface CountryDuelInfo {
  maxErrors: number;
  myCountry: string | null;
  opponentPicked: boolean;
  opponentId: string | null;
  opponentName: string;
  turnPlayerId: string | null;
  turnEndsAt?: number | null;
  turnDurationSec?: number;
  isMyTurn: boolean;
  maskedOpponentCountry: Array<string | null>;
  myGuessed: string[];
  myHits: string[];
  myMisses: string[];
  myErrors: number;
  oppErrors: number;
  oppProgress: { found: number; total: number };
}

export interface CheckersPiece {
  p: 1 | 2;
  k: boolean;
}

export interface CheckersMove {
  from: [number, number];
  to: [number, number];
  captured: [number, number] | null;
}

export interface CheckersDuelInfo {
  board: Array<Array<CheckersPiece | null>>;
  mySide: 1 | 2;
  p1Id: string;
  p2Id: string;
  opponentId: string;
  opponentName: string;
  turnPlayerId: string | null;
  turnEndsAt?: number | null;
  turnDurationSec?: number;
  isMyTurn: boolean;
  forcedFrom: [number, number] | null;
  legalMoves: CheckersMove[];
  lastMove: {
    from: [number, number];
    to: [number, number];
    captured: [number, number] | null;
    promoted?: boolean;
    byId: string;
    isAuto?: boolean;
  } | null;
  myPieces: number;
  oppPieces: number;
}

export interface DuelSummary {
  id: string;
  number: number;
  mode?: 'bac' | 'country' | 'checkers';
  status: 'pending' | 'picking' | 'playing' | 'stopping' | 'review' | 'declined';
  letter: string | null;
  aiChecked?: boolean;
  challengerId: string;
  challengerName: string;
  participantIds: string[];
  acceptedIds: string[];
  participants: DuelParticipant[];
  categories: Category[];
  startedAt: number | null;
  endsAt: number | null;
  stoppedById: string | null;
  stoppedByName: string | null;
  stoppedReason: 'player' | 'timeout' | 'forfeit' | null;
  countryEndReason?: 'solved' | 'direct_guess' | 'max_errors' | 'forfeit' | null;
  checkersEndReason?: 'captured_all' | 'no_moves' | 'forfeit' | null;
  revealedCountries?: Record<string, string> | null;
  countryDuel?: CountryDuelInfo;
  checkersDuel?: CheckersDuelInfo;
  spectatorCheckers?: {
    board: Array<Array<CheckersPiece | null>>;
    p1Name: string;
    p2Name: string;
    p1Pieces: number;
    p2Pieces: number;
    lastMove: CheckersDuelInfo['lastMove'];
  };
  ranking: Array<DuelParticipant & { score: number }>;
  winner: (DuelParticipant & { score: number }) | null;
  evaluation: Record<string, DuelEvalPlayer> | null;
  myAnswers?: Record<string, string>;
  myActivePowerups?: { double?: boolean };
  progress?: Array<{ id: string; name: string; avatar: string; filled: number; total: number }>;
  turnPlayerId?: string | null;
  spectatorSides?: Array<{ id: string; name: string; errors: number; maxErrors: number; maskedTarget: Array<string | null> }>;
}

export interface ActivityEvent {
  id: string;
  kind: 'challenge' | 'start' | 'win' | 'stop';
  text: string;
  at: number;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  avatar: string;
  text: string;
  at: number;
}

export interface RoomState {
  roomCode: string;
  aiEnabled: boolean;
  powerupCatalog?: PowerupItem[];
  countries?: string[];
  countdown: { daysLeft: number };
  avatars: string[];
  allCategories: Category[];
  customCategoryIds: string[];
  selectedCategories: string[];
  roundDurationSec: number;
  me: Player | null;
  players: Player[];
  activeDuel: DuelSummary | null;
  liveDuels?: DuelSummary[];
  activity?: ActivityEvent[];
  chat?: ChatMessage[];
  pendingChallenges: DuelSummary[];
  duelsHistory: DuelSummary[];
}

export interface SessionData {
  room: string;
  token: string | null;
  playerId: string | null;
  name: string;
}
