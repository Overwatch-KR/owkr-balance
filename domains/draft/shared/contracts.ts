import type { BallotKind, BallotStage } from './ballots.js';
import type { HeroResolution } from './heroes.js';
import type { DraftTimer } from './lifecycle.js';
import type { MapCandidateSnapshot, MapResolution } from './maps.js';
import type { DraftFearlessMode, DraftHero, DraftMap, DraftMapSelection, DraftParticipant, DraftPhase, DraftTeam, PlayStatus } from './model.js';
import type { OperatorParticipantStatus } from './presence.js';
import type { ParticipantBallotView } from './views.js';

export const DRAFT_CONNECTION_REPLACED_CLOSE_CODE = 4001;
export const DRAFT_ROOM_CLOSED_CLOSE_CODE = 4002;

export interface DraftParticipantAdmission {
  status: 'WAITING' | 'EXCLUDED';
  displayName: string;
  participantCount: number;
}

export interface DraftFearlessGame {
  gameId: string;
  gameIndex: number;
  mapName: string;
  played: boolean;
  bans: readonly DraftHero[];
  exemptHeroIds: readonly string[];
}

export interface DraftFearlessException {
  gameId: string;
  heroId: string;
  exempt: boolean;
}

export interface DraftRoomSnapshot {
  rosterCount?: number;
  roomCode: string;
  sourceId?: string;
  teamsSwapped?: boolean;
  previousGame?: { gameIndex: number; map: DraftMap; firstAttackTeam: DraftTeam | null; bans: readonly DraftHero[] };
  gameId: string;
  gameIndex: number;
  epoch: number;
  roomRevision: number;
  expiresAt: number;
  phase: DraftPhase;
  timer: DraftTimer;
  participants: readonly DraftParticipant[];
  progress?: readonly OperatorParticipantStatus[];
  selfDiscordId: string;
  isOperator: boolean;
  selfReady: boolean;
  readyCount: number;
  availableMapCount: number;
  availableMaps: readonly DraftMap[];
  mapSelection: DraftMapSelection;
  fearlessMode?: DraftFearlessMode;
  fearlessExcludedHeroIds?: readonly string[];
  fearlessHistory?: readonly DraftFearlessGame[];
  inputConnected: boolean;
  heroes: readonly DraftHero[];
  stageKind: BallotKind | null;
  stageStatus?: BallotStage['status'];
  candidates: MapCandidateSnapshot | null;
  mapResult: MapResolution | null;
  heroResult: HeroResolution | null;
  ballots: ParticipantBallotView | null;
  playStatus: PlayStatus;
  serverNow: number;
}
