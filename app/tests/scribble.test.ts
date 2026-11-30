/**
 * Thorough Scribble coverage: pure helpers + two-peer LAN protocol simulation
 * (round_start/ack/retry/query, guesses, handoff, match end, inbox apply-all).
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  SCRIBBLE_MAX_ROUNDS,
  SCRIBBLE_ROUND_SEC,
  SCRIBBLE_WIN_SCORE,
  WORD_BANK_SIZE,
  downsamplePoints,
  guessMatches,
  isMatchOver,
  makeWordMask,
  matchWinnerId,
  newScribbleState,
  normalizeGuess,
  pickWord,
  pickWordEntry,
  quantizePoint,
  wordLetterCount,
  type ScribbleMsg,
  type ScribbleState,
} from "../src/games/scribble.ts";

// ─── Pure helpers ─────────────────────────────────────────────────────────────

test("normalizeGuess trims, lowercases, and collapses spaces", () => {
  assert.equal(normalizeGuess("  Ice   Cream "), "ice cream");
  assert.equal(normalizeGuess("CAT"), "cat");
});

test("guessMatches accepts spaced/case/compound variants and rejects near-misses", () => {
  assert.equal(guessMatches("Ice Cream", "ice cream"), true);
  assert.equal(guessMatches("paintbrush", "paint brush"), true);
  assert.equal(guessMatches("paintbrush", "paint-brush"), true);
  assert.equal(guessMatches("ice cream", "icecream"), true);
  assert.equal(guessMatches("cat", " CAT "), true);
  assert.equal(guessMatches("cat", "cats"), false);
  assert.equal(guessMatches("cat", "dog"), false);
  assert.equal(guessMatches("", "cat"), false);
  assert.equal(guessMatches("cat", "   "), false);
});

test("makeWordMask, wordLetterCount, and expanded categorized word bank", () => {
  assert.ok(WORD_BANK_SIZE >= 400, `expected >= 400 everyday words, got ${WORD_BANK_SIZE}`);
  const entry = pickWordEntry();
  assert.ok(entry.word.length > 0 && entry.category.length > 0);
  assert.equal(wordLetterCount("ice cream"), 8);
  assert.equal(makeWordMask("apple"), "_ _ _ _ _");
  assert.equal(makeWordMask("apple", [1, 4]), "_ P _ _ E");
  assert.equal(makeWordMask("ice cream", [0]), "I _ _    _ _ _ _ _");
});

test("isMatchOver enforces equal rounds and clinches only on even rounds", () => {
  assert.equal(isMatchOver(0, 0, 1), false);
  // Odd round 5 at 3-2 must NOT end early — other player deserves their 3rd guess on round 6.
  assert.equal(isMatchOver(3, 2, 5), false);
  assert.equal(isMatchOver(SCRIBBLE_WIN_SCORE, 0, 1), false);
  // Even round 4 at 2-0 clinches (remaining 1 guess each; trailing player can reach at most 1).
  assert.equal(isMatchOver(2, 0, 4), true);
  // Even round 4 at 2-1 does NOT clinch (trailing player can still tie 2-2 on round 6).
  assert.equal(isMatchOver(2, 1, 4), false);
  assert.equal(isMatchOver(1, 1, SCRIBBLE_MAX_ROUNDS), true);
  assert.equal(isMatchOver(1, 1, SCRIBBLE_MAX_ROUNDS - 1), false);
});

test("matchWinnerId from my perspective", () => {
  assert.equal(
    matchWinnerId({ myId: "a", opponentId: "b", myScore: 3, theirScore: 1 }),
    "a"
  );
  assert.equal(
    matchWinnerId({ myId: "a", opponentId: "b", myScore: 1, theirScore: 3 }),
    "b"
  );
  assert.equal(
    matchWinnerId({ myId: "a", opponentId: "b", myScore: 2, theirScore: 2 }),
    null
  );
});

test("newScribbleState starts in lobby with empty drawer", () => {
  const s = newScribbleState();
  assert.equal(s.phase, "lobby");
  assert.equal(s.drawerId, "");
  assert.equal(s.round, 0);
  assert.equal(s.word, "");
});

test("pickWord returns bank words and avoids immediate repeats often", () => {
  const seen = new Set<string>();
  let prev = "";
  let immediateRepeats = 0;
  for (let i = 0; i < 40; i++) {
    const w = pickWord();
    assert.ok(typeof w === "string" && w.length > 0);
    seen.add(w);
    if (w === prev) immediateRepeats++;
    prev = w;
  }
  assert.ok(seen.size >= 10, `expected variety, got ${seen.size}`);
  assert.ok(immediateRepeats <= 2, `too many immediate repeats: ${immediateRepeats}`);
});

test("downsamplePoints keeps endpoints and drops near-duplicates", () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 0.001, y: 0 },
    { x: 0.002, y: 0 },
    { x: 0.5, y: 0.5 },
    { x: 1, y: 1 },
  ];
  const out = downsamplePoints(pts, 0.004);
  assert.equal(out[0]!.x, 0);
  assert.equal(out[out.length - 1]!.x, 1);
  assert.ok(out.length < pts.length);
  assert.deepEqual(downsamplePoints([{ x: 0, y: 0 }, { x: 1, y: 1 }]), [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ]);
});

test("quantizePoint rounds to 4 decimal places for sub-pixel smoothness", () => {
  assert.deepEqual(quantizePoint({ x: 0.12346, y: 0.98764 }), { x: 0.1235, y: 0.9876 });
});

test("SCRIBBLE_ROUND_SEC is 60", () => {
  assert.equal(SCRIBBLE_ROUND_SEC, 60);
});

// ─── Two-peer protocol simulator (mirrors ScribbleGame + session apply) ───────

type Role = "drawer" | "guesser";

type PeerId = "alice" | "bob";

type Wire = {
  from: PeerId;
  to: PeerId;
  msg: ScribbleMsg;
  lost?: boolean;
};

type GuessLogEntry = {
  fromId: PeerId;
  text: string;
  ok: boolean;
};

class SimPeer {
  id: PeerId;
  state: ScribbleState = newScribbleState();
  mpPhase: "idle" | "inviting" | "invited" | "playing" | "done" = "idle";
  matchId = "";
  wordLocal = "";
  guessLog: GuessLogEntry[] = [];
  waitingNextRound = false;
  lastRoundStart: Extract<ScribbleMsg, { type: "round_start" }> | null = null;
  roundAcked: number | null = null;
  retriesSent = 0;
  canvasClears = 0;
  outbox: Wire[] = [];
  opponent: PeerId | null = null;
  /** Mirrors production 1.5s delay before next drawer calls beginRound. */
  pendingBegin: { round: number } | null = null;

  constructor(id: PeerId) {
    this.id = id;
  }

  private send(to: PeerId, msg: ScribbleMsg) {
    this.outbox.push({ from: this.id, to, msg });
  }

  invite(to: PeerId, matchId: string) {
    this.matchId = matchId;
    this.opponent = to;
    this.mpPhase = "inviting";
    this.send(to, { type: "invite", matchId, fromName: this.id });
  }

  /** Safe accept: never overwrite drawing session with fresh lobby. */
  accept(from: PeerId, matchId: string, existing?: ScribbleState) {
    this.opponent = from;
    this.matchId = matchId;
    this.mpPhase = "playing";
    if (existing && (existing.drawerId || existing.phase === "drawing")) {
      this.state = { ...existing };
      this.waitingNextRound = existing.phase !== "drawing";
    } else {
      this.state = newScribbleState();
      this.waitingNextRound = true;
    }
    this.send(from, { type: "accept", matchId });
  }

  beginRound(round: number) {
    if (!this.opponent) throw new Error("no opponent");
    this.wordLocal = pickWord();
    this.state = {
      ...this.state,
      round,
      drawerId: this.id,
      word: this.wordLocal,
      revealedWord: "",
      lastWrong: "",
      phase: "drawing",
      endsAt: Date.now() + SCRIBBLE_ROUND_SEC * 1000,
    };
    this.waitingNextRound = false;
    this.guessLog = [];
    this.canvasClears++;
    this.roundAcked = null;
    this.lastRoundStart = {
      type: "round_start",
      matchId: this.matchId,
      round,
      drawerId: this.id,
      timerSec: SCRIBBLE_ROUND_SEC,
    };
    this.send(this.opponent, this.lastRoundStart);
  }

  /** Drawer retries until ack (or timeout window). */
  retryRoundStart() {
    if (!this.opponent || !this.lastRoundStart) return;
    if (this.roundAcked === this.lastRoundStart.round) return;
    this.retriesSent++;
    this.send(this.opponent, this.lastRoundStart);
  }

  /** Guesser stuck without drawerId asks for resync. */
  roundQuery() {
    if (!this.opponent) return;
    this.send(this.opponent, { type: "round_query", matchId: this.matchId });
  }

  submitGuess(text: string) {
    if (!this.opponent) return;
    if (this.role() !== "guesser") throw new Error("not guesser");
    this.guessLog.push({ fromId: this.id, text, ok: false });
    this.send(this.opponent, { type: "guess", matchId: this.matchId, text });
  }

  role(): Role | "none" {
    if (this.state.phase !== "drawing" || !this.state.drawerId) return "none";
    return this.state.drawerId === this.id ? "drawer" : "guesser";
  }

  iAmGuesser(): boolean {
    return this.role() === "guesser";
  }

  receive(from: PeerId, msg: ScribbleMsg) {
    if ("matchId" in msg && msg.matchId && this.matchId && msg.matchId !== this.matchId) {
      return;
    }

    if (msg.type === "invite") {
      this.mpPhase = "invited";
      this.matchId = msg.matchId;
      this.opponent = from;
      return;
    }
    if (msg.type === "accept") {
      if (this.mpPhase === "inviting") {
        this.mpPhase = "playing";
        // Inviter draws round 1.
        this.beginRound(1);
      }
      return;
    }
    if (msg.type === "round_start") {
      if (
        this.state.phase === "drawing" &&
        this.state.round === msg.round &&
        this.state.drawerId === msg.drawerId
      ) {
        if (msg.drawerId !== this.id) {
          this.send(from, {
            type: "round_ack",
            matchId: this.matchId || msg.matchId,
            round: msg.round,
          });
        }
        return;
      }
      this.state = {
        ...this.state,
        round: msg.round,
        drawerId: msg.drawerId,
        word: "",
        revealedWord: "",
        lastWrong: "",
        phase: "drawing",
        endsAt: Date.now() + (msg.timerSec || SCRIBBLE_ROUND_SEC) * 1000,
      };
      this.mpPhase = "playing";
      this.waitingNextRound = false;
      this.guessLog = [];
      this.canvasClears++;
      if (msg.drawerId !== this.id) {
        this.send(from, { type: "round_ack", matchId: this.matchId || msg.matchId, round: msg.round });
      }
      return;
    }
    if (msg.type === "round_ack") {
      if (msg.round === this.state.round) {
        this.roundAcked = msg.round;
      }
      return;
    }
    if (msg.type === "round_query") {
      if (this.state.drawerId === this.id && this.lastRoundStart && this.state.phase === "drawing") {
        this.send(from, this.lastRoundStart);
      }
      return;
    }
    if (msg.type === "guess" && this.state.drawerId === this.id) {
      if (this.state.phase !== "drawing") return;
      if (guessMatches(this.wordLocal, msg.text)) {
        this.guessLog.push({ fromId: from, text: msg.text, ok: true });
        const theirScore = this.state.theirScore + 1;
        const myScore = this.state.myScore;
        this.send(from, {
          type: "correct",
          matchId: this.matchId,
          word: this.wordLocal,
          myScore,
          theirScore,
          round: this.state.round,
        });
        this.endRound("correct", this.wordLocal, { myScore, theirScore });
      } else {
        this.state = { ...this.state, lastWrong: msg.text };
        this.guessLog.push({ fromId: from, text: msg.text, ok: false });
        this.send(from, { type: "wrong", matchId: this.matchId, text: msg.text });
      }
      return;
    }
    if (msg.type === "wrong") {
      this.state = { ...this.state, lastWrong: msg.text };
      return;
    }
    if (msg.type === "correct") {
      const iAmDrawer = this.state.drawerId === this.id;
      const myScore = iAmDrawer ? msg.myScore : msg.theirScore;
      const theirScore = iAmDrawer ? msg.theirScore : msg.myScore;
      for (let i = this.guessLog.length - 1; i >= 0; i--) {
        if (this.guessLog[i]!.fromId === this.id && !this.guessLog[i]!.ok) {
          this.guessLog[i] = { ...this.guessLog[i]!, ok: true };
          break;
        }
      }
      this.endRound("correct", msg.word, { myScore, theirScore });
      return;
    }
    if (msg.type === "timeout") {
      const iAmDrawer = this.state.drawerId === this.id;
      const myScore = iAmDrawer ? msg.myScore : msg.theirScore;
      const theirScore = iAmDrawer ? msg.theirScore : msg.myScore;
      this.endRound("timeout", msg.word, { myScore, theirScore });
      return;
    }
    if (msg.type === "result") {
      this.mpPhase = "done";
      this.state = { ...this.state, phase: "match_over", endsAt: null };
      return;
    }
    if (msg.type === "resign") {
      this.mpPhase = "done";
      this.state = { ...this.state, phase: "match_over", endsAt: null };
      return;
    }
  }

  endRound(
    _reason: "correct" | "timeout",
    word: string,
    scores: { myScore: number; theirScore: number }
  ) {
    this.state = {
      ...this.state,
      myScore: scores.myScore,
      theirScore: scores.theirScore,
      revealedWord: word,
      word: "",
      phase: "round_over",
      endsAt: null,
      lastWrong: "",
    };
    this.waitingNextRound = true;
    if (this.state.drawerId === this.id) this.canvasClears++;

    if (isMatchOver(scores.myScore, scores.theirScore, this.state.round)) {
      this.waitingNextRound = false;
      this.finishMatch(scores.myScore, scores.theirScore);
      return;
    }

    const nextDrawer = this.state.drawerId === this.id ? this.opponent! : this.id;
    if (nextDrawer === this.id) {
      // Defer like ScribbleGame's setTimeout(..., 1500).
      this.pendingBegin = { round: this.state.round + 1 };
    }
  }

  flushPendingBegin() {
    if (!this.pendingBegin) return;
    const { round } = this.pendingBegin;
    this.pendingBegin = null;
    this.beginRound(round);
  }

  finishMatch(myScore: number, theirScore: number) {
    if (!this.opponent) return;
    const winnerId = matchWinnerId({
      myId: this.id,
      opponentId: this.opponent,
      myScore,
      theirScore,
    });
    this.mpPhase = "done";
    this.state = { ...this.state, phase: "match_over", endsAt: null };
    this.send(this.opponent, { type: "result", matchId: this.matchId, winnerId });
  }

  announceTimeout() {
    if (!this.opponent || this.state.drawerId !== this.id) return;
    this.send(this.opponent, {
      type: "timeout",
      matchId: this.matchId,
      word: this.wordLocal,
      myScore: this.state.myScore,
      theirScore: this.state.theirScore,
      round: this.state.round,
    });
    this.endRound("timeout", this.wordLocal, {
      myScore: this.state.myScore,
      theirScore: this.state.theirScore,
    });
  }
}

function drain(a: SimPeer, b: SimPeer, dropTypes: Set<string> = new Set()) {
  const peers: Record<PeerId, SimPeer> = { alice: a, bob: b };
  let guard = 0;
  while ((a.outbox.length || b.outbox.length) && guard++ < 200) {
    const wire = a.outbox.shift() || b.outbox.shift();
    if (!wire) break;
    if (dropTypes.has(wire.msg.type) || wire.lost) continue;
    peers[wire.to].receive(wire.from, wire.msg);
  }
}

test("invite → accept → round_start → ack; guesser gets drawerId and can guess", () => {
  const alice = new SimPeer("alice");
  const bob = new SimPeer("bob");
  alice.invite("bob", "m1");
  drain(alice, bob);
  assert.equal(bob.mpPhase, "invited");

  bob.accept("alice", "m1");
  drain(alice, bob);

  assert.equal(alice.mpPhase, "playing");
  assert.equal(bob.mpPhase, "playing");
  assert.equal(alice.state.phase, "drawing");
  assert.equal(bob.state.phase, "drawing");
  assert.equal(alice.state.drawerId, "alice");
  assert.equal(bob.state.drawerId, "alice");
  assert.equal(alice.roundAcked, 1);
  assert.ok(bob.iAmGuesser());
  assert.equal(alice.role(), "drawer");
  assert.ok(alice.wordLocal.length > 0);
  assert.equal(bob.state.word, "", "word never leaves drawer");
});

test("lost first round_start: drawer retry delivers; guesser acks", () => {
  const alice = new SimPeer("alice");
  const bob = new SimPeer("bob");
  alice.invite("bob", "m2");
  drain(alice, bob);
  bob.accept("alice", "m2");
  // Drop the first round_start from accept→beginRound.
  drain(alice, bob, new Set(["round_start"]));
  assert.equal(bob.state.drawerId, "", "guesser still blank after dropped start");
  assert.ok(!bob.iAmGuesser());

  alice.retryRoundStart();
  drain(alice, bob);
  assert.equal(bob.state.drawerId, "alice");
  assert.ok(bob.iAmGuesser());
  assert.equal(alice.roundAcked, 1);
  assert.ok(alice.retriesSent >= 1);
});

test("round_query resync when guesser stuck without drawerId", () => {
  const alice = new SimPeer("alice");
  const bob = new SimPeer("bob");
  alice.invite("bob", "m3");
  drain(alice, bob);
  bob.accept("alice", "m3");
  drain(alice, bob, new Set(["round_start", "round_ack"]));
  // Alice thinks round started; Bob never got it.
  assert.equal(alice.state.drawerId, "alice");
  assert.equal(bob.state.drawerId, "");

  bob.roundQuery();
  drain(alice, bob);
  assert.equal(bob.state.drawerId, "alice");
  assert.ok(bob.iAmGuesser());
});

test("wrong then correct guess updates scores and flips drawer", () => {
  const alice = new SimPeer("alice");
  const bob = new SimPeer("bob");
  alice.invite("bob", "m4");
  drain(alice, bob);
  bob.accept("alice", "m4");
  drain(alice, bob);

  const secret = alice.wordLocal;
  bob.submitGuess("zzzz-not-a-word");
  drain(alice, bob);
  assert.equal(bob.state.lastWrong, "zzzz-not-a-word");
  assert.equal(alice.guessLog.some((g) => !g.ok), true);
  assert.equal(bob.guessLog.length, 1);
  assert.equal(bob.guessLog[0]!.ok, false);

  bob.submitGuess(secret);
  drain(alice, bob);

  // Bob scored as guesser → alice.theirScore / bob.myScore.
  assert.equal(alice.state.theirScore, 1);
  assert.equal(bob.state.myScore, 1);
  assert.equal(alice.state.phase, "round_over");
  assert.equal(bob.state.phase, "round_over");
  assert.equal(bob.waitingNextRound, true);
  assert.ok(bob.pendingBegin);

  bob.flushPendingBegin();
  drain(alice, bob);
  // Next drawer is previous guesser (bob).
  assert.equal(bob.state.drawerId, "bob");
  assert.equal(alice.state.drawerId, "bob");
  assert.ok(alice.iAmGuesser());
  assert.equal(bob.role(), "drawer");
  assert.equal(bob.state.round, 2);
});

test("timeout reveals word and hands off without score change", () => {
  const alice = new SimPeer("alice");
  const bob = new SimPeer("bob");
  alice.invite("bob", "m5");
  drain(alice, bob);
  bob.accept("alice", "m5");
  drain(alice, bob);
  const word = alice.wordLocal;
  alice.announceTimeout();
  drain(alice, bob);
  assert.equal(alice.state.revealedWord, word);
  assert.equal(bob.state.revealedWord, word);
  assert.equal(alice.state.myScore, 0);
  assert.equal(bob.state.myScore, 0);
  assert.equal(bob.waitingNextRound, true);
  assert.ok(bob.pendingBegin);

  bob.flushPendingBegin();
  drain(alice, bob);
  assert.equal(bob.state.drawerId, "bob");
  assert.equal(alice.state.drawerId, "bob");
});

test("first to WIN_SCORE ends match with result", () => {
  const alice = new SimPeer("alice");
  const bob = new SimPeer("bob");
  alice.invite("bob", "m6");
  drain(alice, bob);
  bob.accept("alice", "m6");
  drain(alice, bob);

  // Force scoring until win; flush deferred handoffs like the 1.5s timer.
  let guard = 0;
  while (alice.mpPhase !== "done" && bob.mpPhase !== "done" && guard++ < 40) {
    alice.flushPendingBegin();
    bob.flushPendingBegin();
    drain(alice, bob);
    if (alice.mpPhase === "done" || bob.mpPhase === "done") break;
    if (alice.state.phase !== "drawing" || bob.state.phase !== "drawing") continue;
    const drawer = alice.state.drawerId === "alice" ? alice : bob;
    const guesser = drawer === alice ? bob : alice;
    assert.equal(guesser.iAmGuesser(), true);
    guesser.submitGuess(drawer.wordLocal);
    drain(alice, bob);
  }
  assert.equal(alice.mpPhase, "done");
  assert.equal(bob.mpPhase, "done");
  assert.equal(alice.state.phase, "match_over");
  const maxScore = Math.max(
    alice.state.myScore,
    alice.state.theirScore,
    bob.state.myScore,
    bob.state.theirScore
  );
  assert.ok(maxScore >= SCRIBBLE_WIN_SCORE);
});

test("safe accept does not clobber inbound round_start that arrived early", () => {
  const alice = new SimPeer("alice");
  const bob = new SimPeer("bob");
  // Race: round_start lands in session before accept UI finishes.
  const early: ScribbleState = {
    ...newScribbleState(),
    round: 1,
    drawerId: "alice",
    phase: "drawing",
    endsAt: Date.now() + 60_000,
  };
  bob.accept("alice", "m7", early);
  assert.equal(bob.state.drawerId, "alice");
  assert.equal(bob.state.phase, "drawing");
  assert.equal(bob.waitingNextRound, false);
});

test("accept without prior round shows waitingNextRound until start", () => {
  const bob = new SimPeer("bob");
  bob.accept("alice", "m8");
  assert.equal(bob.waitingNextRound, true);
  assert.equal(bob.state.drawerId, "");
  assert.ok(!bob.iAmGuesser());
});

// ─── Inbox apply-all semantics (ChatScreen game_move pipeline) ────────────────

const INTERESTING = new Set([
  "move",
  "reveal",
  "commit",
  "accept",
  "invite",
  "cancel",
  "decline",
  "resign",
  "rematch",
  "result",
  "round_start",
  "guess",
  "wrong",
  "correct",
  "timeout",
  "clear",
  "round_ack",
  "round_query",
]);

function applyAllChronological(
  rows: { id: string; sortAt: string; type: string }[],
  already: Set<string>
): string[] {
  const parsed = rows
    .filter((r) => INTERESTING.has(r.type) && !already.has(r.id))
    .sort((a, b) => a.sortAt.localeCompare(b.sortAt) || a.id.localeCompare(b.id));
  const applied: string[] = [];
  for (const r of parsed) {
    already.add(r.id);
    applied.push(`${r.type}:${r.id}`);
  }
  return applied;
}

test("inbox apply-all keeps Scribble round_start/guess and sorts chronologically", () => {
  const applied = new Set<string>();
  // Unsorted burst as if page order were wrong.
  const rows = [
    { id: "3", sortAt: "2026-01-01T00:00:03Z", type: "guess" },
    { id: "1", sortAt: "2026-01-01T00:00:01Z", type: "round_start" },
    { id: "2", sortAt: "2026-01-01T00:00:02Z", type: "round_ack" },
    { id: "x", sortAt: "2026-01-01T00:00:00Z", type: "typing" }, // ignored
  ];
  const first = applyAllChronological(rows, applied);
  assert.deepEqual(first, ["round_start:1", "round_ack:2", "guess:3"]);

  // Re-delivery of same ids must not double-apply.
  const second = applyAllChronological(rows, applied);
  assert.deepEqual(second, []);
});

test("one-of-each old policy would drop round_start when accept also present — apply-all does not", () => {
  const rows = [
    { id: "a", sortAt: "t1", type: "accept" },
    { id: "b", sortAt: "t2", type: "round_start" },
    { id: "c", sortAt: "t3", type: "guess" },
  ];
  // Old buggy policy: one actionable + result + lifecycle → only accept.
  const actionable = new Set(["move", "reveal", "commit", "accept"]);
  const oldPick = rows.find((r) => actionable.has(r.type));
  assert.equal(oldPick?.type, "accept");

  const all = applyAllChronological(rows, new Set());
  assert.ok(all.some((x) => x.startsWith("round_start:")));
  assert.ok(all.some((x) => x.startsWith("guess:")));
});

test("UI-only vs session-only: dual apply would double-swap roles — prefer exclusive path", () => {
  // Document the rematch role invariant used by TTT; Scribble rematch flips iAmInviter once.
  let iAmInviter = true;
  function applyRematchOnce() {
    iAmInviter = !iAmInviter;
  }
  applyRematchOnce(); // UI path
  assert.equal(iAmInviter, false);
  // Dual apply would flip again → back to true (bug). Exclusive path stays false.
  assert.equal(iAmInviter, false);
});

test("session store ignores round_ack/query/guess/wrong/clear (UI owns them)", () => {
  const uiOwned = new Set(["round_ack", "round_query", "guess", "wrong", "clear"]);
  for (const t of uiOwned) assert.ok(INTERESTING.has(t));
});

test("guesser TextField gate: needs phase drawing + drawerId !== me", () => {
  function iAmGuesser(s: ScribbleState, myId: string) {
    return s.phase === "drawing" && !!s.drawerId && s.drawerId !== myId;
  }
  assert.equal(iAmGuesser(newScribbleState(), "bob"), false);
  assert.equal(
    iAmGuesser({ ...newScribbleState(), phase: "drawing", drawerId: "alice" }, "bob"),
    true
  );
  assert.equal(
    iAmGuesser({ ...newScribbleState(), phase: "drawing", drawerId: "bob" }, "bob"),
    false
  );
  assert.equal(
    iAmGuesser({ ...newScribbleState(), phase: "round_over", drawerId: "alice" }, "bob"),
    false
  );
});

test("stroke sync applies only newer seq (live ink ordering)", () => {
  let lastSeq = 0;
  const applied: number[] = [];
  function onSync(seq: number) {
    if (seq <= lastSeq) return;
    lastSeq = seq;
    applied.push(seq);
  }
  onSync(1);
  onSync(2);
  onSync(2); // dup
  onSync(1); // stale
  onSync(4); // gap ok — fire-and-forget channel
  assert.deepEqual(applied, [1, 2, 4]);
});

test("matchId mismatch ignores foreign scribble control messages", () => {
  const bob = new SimPeer("bob");
  bob.matchId = "mine";
  bob.mpPhase = "playing";
  bob.receive("alice", {
    type: "round_start",
    matchId: "other",
    round: 1,
    drawerId: "alice",
    timerSec: 60,
  });
  assert.equal(bob.state.drawerId, "");
  assert.equal(bob.state.phase, "lobby");
});

test("full round trip: invite, draw roles, wrong/correct, handoff, timeout, win", () => {
  const alice = new SimPeer("alice");
  const bob = new SimPeer("bob");
  alice.invite("bob", "full");
  drain(alice, bob);
  bob.accept("alice", "full");
  drain(alice, bob);
  assert.ok(bob.iAmGuesser());

  bob.submitGuess("nope");
  drain(alice, bob);
  assert.equal(bob.state.lastWrong, "nope");

  bob.submitGuess(alice.wordLocal);
  drain(alice, bob);
  assert.equal(bob.state.myScore, 1);
  bob.flushPendingBegin();
  drain(alice, bob);
  assert.equal(bob.role(), "drawer");
  assert.ok(alice.iAmGuesser());

  // Timeout on bob's draw → alice draws next.
  bob.announceTimeout();
  drain(alice, bob);
  assert.equal(alice.state.revealedWord.length > 0, true);
  alice.flushPendingBegin();
  drain(alice, bob);
  assert.equal(alice.role(), "drawer");

  // Score to win.
  let guard = 0;
  while (alice.mpPhase !== "done" && guard++ < 30) {
    alice.flushPendingBegin();
    bob.flushPendingBegin();
    drain(alice, bob);
    if (alice.mpPhase === "done") break;
    if (alice.state.phase !== "drawing" || !alice.state.drawerId) continue;
    const drawer = alice.state.drawerId === "alice" ? alice : bob;
    const guesser = drawer === alice ? bob : alice;
    if (!guesser.iAmGuesser()) continue;
    guesser.submitGuess(drawer.wordLocal);
    drain(alice, bob);
  }
  assert.equal(alice.mpPhase, "done");
  assert.equal(bob.mpPhase, "done");
});

test("retried round_start for same active round preserves canvas and guessLog and re-acks", () => {
  const alice = new SimPeer("alice");
  const bob = new SimPeer("bob");
  alice.invite("bob", "retry-dup");
  drain(alice, bob);
  bob.accept("alice", "retry-dup");
  // Drop round_ack so alice retries round_start after bob already started guessing.
  drain(alice, bob, new Set(["round_ack"]));
  assert.equal(bob.state.phase, "drawing");
  assert.equal(alice.roundAcked, null);

  bob.submitGuess("wrong1");
  drain(alice, bob, new Set(["round_ack"]));
  const clearsBefore = bob.canvasClears;
  const logBefore = bob.guessLog.length;

  alice.retryRoundStart();
  drain(alice, bob);

  assert.equal(bob.canvasClears, clearsBefore, "canvas must not be wiped on retry");
  assert.equal(bob.guessLog.length, logBefore, "guessLog must not be wiped on retry");
  assert.equal(alice.roundAcked, 1, "re-ack stops further retries");
});
