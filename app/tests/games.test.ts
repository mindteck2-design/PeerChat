import test from "node:test";
import assert from "node:assert/strict";

import { newTttState, tttMove, tttStateFromBoard } from "../src/games/ttt.ts";
import { newRpsState, rpsMatchWinner, rpsResolveRound } from "../src/games/rps.ts";
import { newDabState, dabMove } from "../src/games/dab.ts";
import {
  guessMatches,
  isMatchOver,
  matchWinnerId,
  randomHexToken,
  SCRIBBLE_MAX_ROUNDS,
  SCRIBBLE_WIN_SCORE,
} from "../src/games/scribble.ts";
import { conversationPreviewLine } from "../src/shared/format.ts";
import { resolveGameCardStatus } from "../src/games/GameInviteCard.tsx";
import type { GameMsg } from "../src/games/gameTypes.ts";

test("tttMove plays turns, detects win and draw, and tttStateFromBoard reconstructs turn/winner", () => {
  let s = newTttState();
  // X: 0, O: 3, X: 1, O: 4, X: 2 -> X wins top row
  s = tttMove(s, 0)!;
  s = tttMove(s, 3)!;
  s = tttMove(s, 1)!;
  s = tttMove(s, 4)!;
  s = tttMove(s, 2)!;
  assert.equal(s.winner, "X");
  assert.deepEqual(s.winLine, [0, 1, 2]);
  assert.equal(tttMove(s, 5), null);

  const rebuilt = tttStateFromBoard(s.board);
  assert.equal(rebuilt.winner, "X");
  assert.deepEqual(rebuilt.winLine, [0, 1, 2]);

  // Draw board: X O X / X O O / O X X
  const drawBoard = tttStateFromBoard(["X", "O", "X", "X", "O", "O", "O", "X", "X"]);
  assert.equal(drawBoard.winner, "draw");
  assert.equal(drawBoard.winLine, null);
});

test("rpsResolveRound and rpsMatchWinner handle draws and sub-needed finishes", () => {
  // Best of 1 draw
  let s1 = newRpsState(1);
  s1 = rpsResolveRound(s1, "rock", "rock");
  assert.equal(s1.phase, "done");
  assert.equal(rpsMatchWinner(s1), "draw");

  // Best of 3: win + draw + draw => 1-0, phase done, winner is "me"
  let s3 = newRpsState(3);
  s3 = rpsResolveRound(s3, "rock", "scissors");
  assert.equal(s3.phase, "choosing");
  assert.equal(rpsMatchWinner(s3), null);
  s3 = rpsResolveRound(s3, "paper", "paper");
  assert.equal(s3.phase, "choosing");
  s3 = rpsResolveRound(s3, "scissors", "scissors");
  assert.equal(s3.phase, "done");
  assert.equal(s3.myScore, 1);
  assert.equal(s3.theirScore, 0);
  assert.equal(rpsMatchWinner(s3), "me");

  // Best of 3: 1-1 + draw => draw
  let sTie = newRpsState(3);
  sTie = rpsResolveRound(sTie, "rock", "scissors");
  sTie = rpsResolveRound(sTie, "rock", "paper");
  sTie = rpsResolveRound(sTie, "paper", "paper");
  assert.equal(sTie.phase, "done");
  assert.equal(rpsMatchWinner(sTie), "draw");
});

test("dabMove grants extra turn on box completion and ends when all boxes are claimed", () => {
  let s = newDabState(1, 1);
  assert.equal(s.turn, "A");
  s = dabMove(s, { kind: "h", r: 0, c: 0 })!;
  assert.equal(s.turn, "B");
  s = dabMove(s, { kind: "h", r: 1, c: 0 })!;
  assert.equal(s.turn, "A");
  s = dabMove(s, { kind: "v", r: 0, c: 0 })!;
  assert.equal(s.turn, "B");
  // B completes the only box
  s = dabMove(s, { kind: "v", r: 0, c: 1 })!;
  assert.equal(s.done, true);
  assert.equal(s.scoreA, 0);
  assert.equal(s.scoreB, 1);
  assert.equal(dabMove(s, { kind: "h", r: 0, c: 0 }), null);
});

test("scribble guess matching, match over, and winner calculation", () => {
  assert.equal(guessMatches("Ice Cream", "  ice   cream "), true);
  assert.equal(guessMatches("apple", "apples"), false);
  assert.equal(isMatchOver(SCRIBBLE_WIN_SCORE, 1, 4), true);
  assert.equal(isMatchOver(1, 1, SCRIBBLE_MAX_ROUNDS), true);
  assert.equal(isMatchOver(2, 1, 3), false);

  assert.equal(
    matchWinnerId({ myId: "u1", opponentId: "u2", myScore: 3, theirScore: 1 }),
    "u1"
  );
  assert.equal(
    matchWinnerId({ myId: "u1", opponentId: "u2", myScore: 2, theirScore: 2 }),
    null
  );

  const t1 = randomHexToken(16);
  const t2 = randomHexToken(16);
  assert.match(t1, /^[0-9a-f]{32}$/);
  assert.notEqual(t1, t2);
});

test("resolveGameCardStatus handles resign after accept and rematches after result", () => {
  const invite: GameMsg = {
    game: "rps",
    payload: { type: "invite", matchId: "m1", fromName: "Alice", format: 3 },
  };

  // Accept then resign => resigned_them (not stuck on accepted)
  const afterResign = resolveGameCardStatus({
    invite,
    mine: true,
    myId: "u1",
    related: [
      { senderId: "u2", msg: { game: "rps", payload: { type: "accept", matchId: "m1" } } },
      { senderId: "u2", msg: { game: "rps", payload: { type: "resign", matchId: "m1" } } },
    ],
  });
  assert.equal(afterResign, "resigned_them");

  // Accept -> win -> rematch => accepted again
  const afterRematch = resolveGameCardStatus({
    invite,
    mine: true,
    myId: "u1",
    related: [
      { senderId: "u2", msg: { game: "rps", payload: { type: "accept", matchId: "m1" } } },
      { senderId: "u1", msg: { game: "rps", payload: { type: "result", matchId: "m1", winnerId: "u1" } } },
      { senderId: "u2", msg: { game: "rps", payload: { type: "rematch", matchId: "m1", format: 3 } } },
    ],
  });
  assert.equal(afterRematch, "accepted");

  // Accept -> win -> rematch -> lose => latest result wins
  const afterRematchResult = resolveGameCardStatus({
    invite,
    mine: true,
    myId: "u1",
    related: [
      { senderId: "u2", msg: { game: "rps", payload: { type: "accept", matchId: "m1" } } },
      { senderId: "u1", msg: { game: "rps", payload: { type: "result", matchId: "m1", winnerId: "u1" } } },
      { senderId: "u2", msg: { game: "rps", payload: { type: "rematch", matchId: "m1", format: 3 } } },
      { senderId: "u2", msg: { game: "rps", payload: { type: "result", matchId: "m1", winnerId: "u2" } } },
    ],
  });
  assert.equal(afterRematchResult, "lose");
});

test("conversationPreviewLine formats scribble game_move previews", () => {
  const scribbleInvite = JSON.stringify({
    game: "scribble",
    payload: { type: "invite", matchId: "s1", fromName: "Bob" },
  });
  assert.equal(
    conversationPreviewLine("game_move", scribbleInvite, "u1", "u2", "Bob", false),
    "Invited you to Scribble"
  );
  assert.equal(
    conversationPreviewLine("game_move", scribbleInvite, "u1", "u1", "Me", false),
    "You: Game invite: Scribble"
  );
});
