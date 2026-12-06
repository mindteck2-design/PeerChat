import type { TttMsg } from "./ttt";
import type { RpsMsg, MatchFormat } from "./rps";
import type { DabMsg } from "./dab";
import type { ScribbleMsg } from "./scribble";

export type GameMsg = {
  game: "ttt" | "rps" | "dab" | "scribble";
  payload: TttMsg | RpsMsg | DabMsg | ScribbleMsg;
};

export type GameSendFn = (peerId: string, msg: GameMsg) => Promise<void>;

/** Return true if a mounted game UI handled the message; false/void falls back to session store. */
export type GameDispatchFn = (fromId: string, msg: GameMsg) => boolean | void;

export type PendingGameInvite = {
  game: "ttt" | "rps" | "dab" | "scribble";
  matchId: string;
  fromId: string;
  fromName: string;
  format?: MatchFormat;
  rows?: number;
  cols?: number;
  syncToken?: string;
  openOnly?: boolean;
  /** True when the caller (e.g. chat invite card) already sent the accept message. */
  alreadyAccepted?: boolean;
};

export type GameReplayEntry = {
  senderId: string;
  msg: GameMsg;
};

export type GameReplayFn = (peerId: string, matchId: string) => Promise<GameReplayEntry[]>;
