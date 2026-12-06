/**
 * Scribble 1v1 LAN game UI — invite, draw, guess, score.
 */

import {
  Alert,
  Box,
  Button,
  Chip,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import UndoIcon from "@mui/icons-material/UndoRounded";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineRounded";
import ArrowBackIcon from "@mui/icons-material/ArrowBackRounded";
import IconButton from "@mui/material/IconButton";
import { useCallback, useEffect, useRef, useState } from "react";

import { peerApi, peerHasLanIp, type Peer } from "../peer";
import {
  clearMatchSessions,
  getScribbleSession,
  pushGameHistory,
  setScribbleSession,
  subscribeGameSessions,
  type MpPhase,
} from "./gameSession";
import {
  SCRIBBLE_COLORS,
  SCRIBBLE_MAX_ROUNDS,
  SCRIBBLE_ROUND_SEC,
  SCRIBBLE_WIDTHS,
  SCRIBBLE_WIN_SCORE,
  guessMatches,
  isMatchOver,
  makeWordMask,
  matchWinnerId,
  newScribbleState,
  pickWordEntry,
  wordLetterCount,
  randomHexToken,
  type ScribbleMsg,
  type ScribbleState,
  type ScribbleSyncPayload,
} from "./scribble";
import { ScribbleCanvas, type ScribbleStrokeBatch } from "./ScribbleCanvas";
import { GameOverDialog, TurnBanner, type GameOutcome } from "./GameOverDialog";
import type { GameDispatchFn, GameSendFn, PendingGameInvite } from "./gameTypes";

export type ScribbleStrokeDispatchFn = (fromId: string, payload: ScribbleSyncPayload) => void;

async function leaveScribbleMatch(opts: {
  mpPhase: MpPhase;
  matchId: string;
  opponentId?: string | null;
  sendGameMsg: GameSendFn;
}): Promise<void> {
  if (!opts.matchId) {
    clearMatchSessions(opts.matchId);
    return;
  }
  const peerId = opts.opponentId || "";
  try {
    if (peerId && (opts.mpPhase === "inviting" || opts.mpPhase === "invited")) {
      await opts.sendGameMsg(peerId, {
        game: "scribble",
        payload: {
          type: opts.mpPhase === "inviting" ? "cancel" : "decline",
          matchId: opts.matchId,
        },
      });
    } else if (peerId && (opts.mpPhase === "playing" || opts.mpPhase === "done")) {
      await opts.sendGameMsg(peerId, {
        game: "scribble",
        payload: { type: "resign", matchId: opts.matchId },
      });
    }
  } catch {
    /* offline */
  }
  clearMatchSessions(opts.matchId);
}

function PeerPicker({
  open,
  peers,
  onPick,
  onClose,
}: {
  open: boolean;
  peers: Peer[];
  onPick: (p: Peer) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  const lan = peers.filter(peerHasLanIp);
  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        bgcolor: "rgba(0,0,0,0.35)",
        zIndex: 1300,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        p: 2,
      }}
      onClick={onClose}
    >
      <Box
        onClick={(e) => e.stopPropagation()}
        sx={{
          bgcolor: "background.paper",
          borderRadius: 2,
          p: 2,
          minWidth: 280,
          maxWidth: 420,
          maxHeight: "70vh",
          overflow: "auto",
        }}
      >
        <Typography fontWeight={700} sx={{ mb: 1 }}>
          Invite a peer
        </Typography>
        {!lan.length ? (
          <Typography variant="body2" color="text.secondary">
            No LAN peers online.
          </Typography>
        ) : (
          <Stack spacing={0.5}>
            {lan.map((p) => (
              <Button key={p.user_id} onClick={() => onPick(p)} sx={{ justifyContent: "flex-start" }}>
                {p.display_name}
              </Button>
            ))}
          </Stack>
        )}
        <Button onClick={onClose} sx={{ mt: 1 }}>
          Cancel
        </Button>
      </Box>
    </Box>
  );
}

export function ScribbleGame({
  onBack,
  peers,
  myId,
  myName,
  sendGameMsg,
  dispatchRef,
  strokeSyncRef,
  pendingInvite,
  onPendingConsumed,
  onHistory,
}: {
  onBack: () => void;
  peers: Peer[];
  myId: string;
  myName: string;
  sendGameMsg: GameSendFn;
  dispatchRef: React.MutableRefObject<GameDispatchFn | null>;
  strokeSyncRef: React.MutableRefObject<ScribbleStrokeDispatchFn | null>;
  pendingInvite?: PendingGameInvite | null;
  onPendingConsumed?: () => void;
  onHistory?: () => void;
}) {
  const [mpPhase, setMpPhase] = useState<MpPhase>("idle");
  const [matchId, setMatchId] = useState("");
  const [syncToken, setSyncToken] = useState("");
  const [opponent, setOpponent] = useState<Peer | null>(null);
  const [iAmInviter, setIAmInviter] = useState(true);
  const [state, setState] = useState<ScribbleState>(() => newScribbleState());
  const [mpError, setMpError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [inboundInvite, setInboundInvite] = useState<{
    from: Peer;
    matchId: string;
    syncToken?: string;
  } | null>(null);
  const [color, setColor] = useState<string>(SCRIBBLE_COLORS[0]);
  const [penWidth, setPenWidth] = useState<number>(SCRIBBLE_WIDTHS[1]);
  const [eraserOn, setEraserOn] = useState(false);
  const [clearTick, setClearTick] = useState(0);
  const [undoTick, setUndoTick] = useState(0);
  const [guessText, setGuessText] = useState("");
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const syncSeqRef = useRef(0);
  const [guessLog, setGuessLog] = useState<
    { id: string; fromId: string; text: string; ok: boolean; at: number }[]
  >([]);
  const [waitingNextRound, setWaitingNextRound] = useState(false);
  const [resultDismissed, setResultDismissed] = useState(false);
  const [peerLeft, setPeerLeft] = useState(false);
  const guessInputRef = useRef<HTMLInputElement | null>(null);
  const scribbleOver = mpPhase === "done" || state.phase === "match_over";
  useEffect(() => {
    if (!scribbleOver) setResultDismissed(false);
  }, [scribbleOver]);

  const canvasInboundRef = useRef<((p: ScribbleSyncPayload) => void) | null>(null);
  const syncInFlight = useRef(false);
  const syncQueued = useRef<ScribbleSyncPayload | null>(null);
  const stateRef = useRef(state);
  const matchIdRef = useRef(matchId);
  const syncTokenRef = useRef(syncToken);
  const mpPhaseRef = useRef(mpPhase);
  const opponentRef = useRef(opponent);
  const pendingConsumed = useRef(false);
  const restored = useRef(false);
  const roundTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startingRound = useRef(false);
  const timeoutSent = useRef(false);
  const revealedIdxRef = useRef<number[]>([]);
  const hintsSentRef = useRef(0);
  const roundAckedRef = useRef<number | null>(null);
  const roundRetryTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastRoundStartRef = useRef<Extract<ScribbleMsg, { type: "round_start" }> | null>(
    null
  );
  const guessLogRef = useRef<HTMLDivElement | null>(null);

  const stopRoundRetry = useCallback(() => {
    if (roundRetryTimer.current) {
      clearInterval(roundRetryTimer.current);
      roundRetryTimer.current = null;
    }
  }, []);

  stateRef.current = state;
  matchIdRef.current = matchId;
  syncTokenRef.current = syncToken;
  mpPhaseRef.current = mpPhase;
  opponentRef.current = opponent;

  const persist = useCallback(
    (patch: Partial<{
      mpPhase: MpPhase;
      matchId: string;
      syncToken: string;
      opponent: Peer | null;
      iAmInviter: boolean;
      state: ScribbleState;
      mpError: string;
      inboundInvite: { from: Peer; matchId: string; syncToken?: string } | null;
    }>) => {
      const nextPhase = patch.mpPhase ?? mpPhaseRef.current;
      const nextMatch = patch.matchId ?? matchIdRef.current;
      const nextToken = patch.syncToken !== undefined ? patch.syncToken : syncTokenRef.current;
      const nextOpp = patch.opponent !== undefined ? patch.opponent : opponentRef.current;
      const nextState = patch.state ?? stateRef.current;
      const nextErr = patch.mpError !== undefined ? patch.mpError : mpError;
      const inv =
        patch.inboundInvite !== undefined ? patch.inboundInvite : inboundInvite;
      if (nextPhase === "idle" || !nextMatch) {
        setScribbleSession(null);
        return;
      }
      setScribbleSession({
        mode: "lan",
        mpPhase: nextPhase,
        opponentId: nextOpp?.user_id || inv?.from.user_id || "",
        opponentName: nextOpp?.display_name || inv?.from.display_name || "Peer",
        matchId: nextMatch,
        syncToken: nextToken || undefined,
        iAmInviter: patch.iAmInviter ?? iAmInviter,
        state: nextState,
        seq: syncSeqRef.current,
        inboundInvite: inv
          ? { fromId: inv.from.user_id, matchId: inv.matchId, syncToken: inv.syncToken }
          : null,
        mpError: nextErr,
      });
    },
    [iAmInviter, inboundInvite, mpError]
  );

  useEffect(() => subscribeGameSessions(() => {}), []);

  // Restore session
  useEffect(() => {
    if (restored.current || pendingInvite) return;
    restored.current = true;
    const s = getScribbleSession();
    if (!s || s.mpPhase === "idle") return;
    const peer = peers.find((p) => p.user_id === s.opponentId) || null;
    setMatchId(s.matchId);
    setSyncToken(s.syncToken || "");
    setMpPhase(s.mpPhase);
    setOpponent(peer);
    setIAmInviter(s.iAmInviter);
    setState(s.state);
    setMpError(s.mpError);
    syncSeqRef.current = s.seq;
    if (s.inboundInvite) {
      const from = peers.find((p) => p.user_id === s.inboundInvite!.fromId);
      if (from) {
        setInboundInvite({
          from,
          matchId: s.inboundInvite.matchId,
          syncToken: s.inboundInvite.syncToken,
        });
      }
    }
  }, [peers, pendingInvite]);

  const sendMsg = useCallback(
    async (payload: ScribbleMsg) => {
      const peerId = opponentRef.current?.user_id || inboundInvite?.from.user_id;
      if (!peerId) return;
      await sendGameMsg(peerId, { game: "scribble", payload });
    },
    [sendGameMsg, inboundInvite]
  );

  const flushSync = useCallback(async (payload: ScribbleSyncPayload) => {
    const peerId = opponentRef.current?.user_id;
    if (!peerId) return;
    if (syncInFlight.current) {
      // Merge: keep latest stroke batch; undo/clear replace queue.
      if (payload.op !== "stroke") {
        syncQueued.current = payload;
      } else if (!syncQueued.current || syncQueued.current.op !== "stroke") {
        syncQueued.current = payload;
      } else {
        const q = syncQueued.current;
        syncQueued.current = {
          ...payload,
          start: q.start || payload.start,
          points: [...(q.points || []), ...(payload.points || [])],
        };
      }
      return;
    }
    syncInFlight.current = true;
    try {
      const outbound: ScribbleSyncPayload = syncTokenRef.current
        ? { ...payload, token: syncTokenRef.current }
        : payload;
      await peerApi.sendGameSync(peerId, outbound as unknown as Record<string, unknown>);
    } catch {
      /* drop — next batch continues */
    } finally {
      syncInFlight.current = false;
      const next = syncQueued.current;
      syncQueued.current = null;
      if (next) void flushSync(next);
    }
  }, []);

  const clearCanvasLocal = useCallback(() => {
    setClearTick((n) => n + 1);
  }, []);

  const beginRound = useCallback(
    async (round: number, drawerId: string, baseState?: ScribbleState) => {
      if (startingRound.current) return;
      startingRound.current = true;
      try {
        const cur = baseState ?? stateRef.current;
        const picked = drawerId === myId ? pickWordEntry() : null;
        const word = picked ? picked.word : "";
        const category = picked ? picked.category : "";
        const wordLen = picked ? wordLetterCount(word) : 0;
        const wordHint = picked ? makeWordMask(word) : "";
        const endsAt = Date.now() + SCRIBBLE_ROUND_SEC * 1000;
        const next: ScribbleState = {
          ...cur,
          round,
          drawerId,
          word,
          wordHint,
          wordLen,
          category,
          revealedWord: "",
          lastWrong: "",
          phase: "drawing",
          endsAt,
        };
        timeoutSent.current = false;
        revealedIdxRef.current = [];
        hintsSentRef.current = 0;
        setWaitingNextRound(false);
        setEraserOn(false);
        setGuessLog([]);
        stateRef.current = next;
        setState(next);
        // Drawer clears locally; guesser clears on inbound round_start (synced).
        if (drawerId === myId) clearCanvasLocal();
        setGuessText("");
        setSecondsLeft(SCRIBBLE_ROUND_SEC);
        setMpPhase("playing");
        persist({ mpPhase: "playing", state: next });
        if (drawerId === myId) {
          const startMsg: Extract<ScribbleMsg, { type: "round_start" }> = {
            type: "round_start",
            matchId: matchIdRef.current,
            round,
            drawerId,
            timerSec: SCRIBBLE_ROUND_SEC,
            wordHint,
            wordLen,
            category,
          };
          lastRoundStartRef.current = startMsg;
          roundAckedRef.current = null;
          await sendMsg(startMsg);
          stopRoundRetry();
          roundRetryTimer.current = setInterval(() => {
            if (roundAckedRef.current === round) {
              stopRoundRetry();
              return;
            }
            if (Date.now() > endsAt) {
              stopRoundRetry();
              return;
            }
            if (lastRoundStartRef.current) void sendMsg(lastRoundStartRef.current);
          }, 2000);
        }
      } finally {
        startingRound.current = false;
      }
    },
    [myId, clearCanvasLocal, persist, sendMsg, stopRoundRetry]
  );

  const finishMatch = useCallback(
    async (myScore: number, theirScore: number) => {
      const opp = opponentRef.current;
      if (!opp) return;
      const winnerId = matchWinnerId({
        myId,
        opponentId: opp.user_id,
        myScore,
        theirScore,
      });
      setMpPhase("done");
      setState((s) => ({ ...s, phase: "match_over", endsAt: null }));
      persist({
        mpPhase: "done",
        state: { ...stateRef.current, phase: "match_over", endsAt: null, myScore, theirScore },
      });
      pushGameHistory({
        game: "scribble",
        matchId: matchIdRef.current,
        opponentId: opp.user_id,
        opponentName: opp.display_name,
        outcome: winnerId === null ? "draw" : winnerId === myId ? "win" : "lose",
        detail: `${myScore}–${theirScore}`,
      });
      onHistory?.();
      await sendMsg({
        type: "result",
        matchId: matchIdRef.current,
        winnerId,
      });
    },
    [myId, onHistory, persist, sendMsg]
  );

  const endRound = useCallback(
    async (
      kind: "correct" | "timeout",
      word: string,
      scorePatch?: { myScore: number; theirScore: number }
    ) => {
      const s = stateRef.current;
      if (s.phase !== "drawing") return;
      const myScore = scorePatch?.myScore ?? s.myScore;
      const theirScore = scorePatch?.theirScore ?? s.theirScore;
      const next: ScribbleState = {
        ...s,
        myScore,
        theirScore,
        revealedWord: word,
        word: "",
        phase: "round_over",
        endsAt: null,
        lastWrong: "",
      };
      setState(next);
      persist({ state: next });
      stopRoundRetry();
      // Only the current drawer clears now; next round_start clears for both.
      if (s.drawerId === myId) clearCanvasLocal();
      setWaitingNextRound(true);

      if (isMatchOver(myScore, theirScore, s.round)) {
        setWaitingNextRound(false);
        await finishMatch(myScore, theirScore);
        return;
      }
    },
    [clearCanvasLocal, finishMatch, myId, persist, stopRoundRetry]
  );

  // Drive round starts deterministically, including when returning after an unmounted accept or round_over.
  useEffect(() => {
    if (mpPhase !== "playing" || !opponent) return;
    if (state.phase === "lobby" && iAmInviter && !state.drawerId) {
      void beginRound(1, myId);
      return;
    }
    if (state.phase === "round_over") {
      if (isMatchOver(state.myScore, state.theirScore, state.round)) {
        void finishMatch(state.myScore, state.theirScore);
        return;
      }
      const nextDrawer = state.drawerId === myId ? opponent.user_id : myId;
      if (nextDrawer === myId) {
        const t = window.setTimeout(() => {
          void beginRound(state.round + 1, myId);
        }, 1500);
        return () => window.clearTimeout(t);
      }
    }
  }, [
    mpPhase,
    opponent,
    state.phase,
    state.round,
    state.drawerId,
    state.myScore,
    state.theirScore,
    iAmInviter,
    myId,
    beginRound,
    finishMatch,
  ]);

  // Guesser stuck without drawerId → periodically ask drawer to re-send round_start.
  useEffect(() => {
    if (mpPhase !== "playing") return;
    if (state.phase === "match_over") return;
    if (state.phase === "drawing" && state.drawerId) return;
    let attempts = 0;
    const t = window.setInterval(() => {
      const s = stateRef.current;
      if ((s.phase === "drawing" && s.drawerId) || s.phase === "match_over" || attempts >= 12) {
        window.clearInterval(t);
        return;
      }
      if (!matchIdRef.current) return;
      attempts += 1;
      void sendMsg({ type: "round_query", matchId: matchIdRef.current });
    }, 2500);
    return () => window.clearInterval(t);
  }, [mpPhase, state.phase, state.drawerId, state.round, sendMsg]);

  useEffect(() => {
    return () => stopRoundRetry();
  }, [stopRoundRetry]);

  // Local countdown (drawer owns timeout announce).
  useEffect(() => {
    if (roundTimerRef.current) {
      clearInterval(roundTimerRef.current);
      roundTimerRef.current = null;
    }
    if (state.phase !== "drawing" || !state.endsAt) {
      setSecondsLeft(null);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((state.endsAt! - Date.now()) / 1000));
      setSecondsLeft(left);
      // Timed non-direct letter hints from drawer at 30s and 15s left (max ~35% of letters).
      if (state.drawerId === myId && stateRef.current.phase === "drawing" && stateRef.current.word) {
        const word = stateRef.current.word;
        const maxReveal = Math.max(1, Math.floor(wordLetterCount(word) * 0.35));
        const targetHints = left <= 15 ? 2 : left <= 30 ? 1 : 0;
        if (targetHints > hintsSentRef.current && revealedIdxRef.current.length < maxReveal) {
          const candidates: number[] = [];
          for (let i = 0; i < word.length; i++) {
            const ch = word[i]!;
            if (ch !== " " && ch !== "-" && !revealedIdxRef.current.includes(i)) {
              candidates.push(i);
            }
          }
          if (candidates.length) {
            const pick = candidates[Math.floor(Math.random() * candidates.length)]!;
            revealedIdxRef.current = [...revealedIdxRef.current, pick];
            hintsSentRef.current = targetHints;
            const mask = makeWordMask(word, revealedIdxRef.current);
            setState((s) => ({ ...s, wordHint: mask }));
            void sendMsg({
              type: "hint",
              matchId: matchIdRef.current,
              round: stateRef.current.round,
              mask,
            });
          }
        }
      }
      if (
        left <= 0 &&
        state.drawerId === myId &&
        stateRef.current.phase === "drawing" &&
        !timeoutSent.current
      ) {
        timeoutSent.current = true;
        const word = stateRef.current.word;
        void sendMsg({
          type: "timeout",
          matchId: matchIdRef.current,
          word,
          myScore: stateRef.current.myScore,
          theirScore: stateRef.current.theirScore,
          round: stateRef.current.round,
        });
        void endRound("timeout", word);
      }
    };
    tick();
    roundTimerRef.current = setInterval(tick, 250);
    return () => {
      if (roundTimerRef.current) clearInterval(roundTimerRef.current);
    };
  }, [state.phase, state.endsAt, state.drawerId, myId, sendMsg, endRound]);

  // Pending invite from chat card
  useEffect(() => {
    if (!pendingInvite || pendingInvite.game !== "scribble" || pendingConsumed.current) return;
    const fromPeer = peers.find((p) => p.user_id === pendingInvite.fromId);
    if (!fromPeer) return;
    pendingConsumed.current = true;
    onPendingConsumed?.();

    const existing = getScribbleSession();
    const sameMatch = existing && existing.matchId === pendingInvite.matchId;
    const tok = pendingInvite.syncToken || (sameMatch ? existing.syncToken : "") || "";

    if (pendingInvite.openOnly) {
      setOpponent(fromPeer);
      setMatchId(pendingInvite.matchId);
      setSyncToken(tok);
      if (sameMatch) {
        setMpPhase(existing.mpPhase);
        setState(existing.state);
        setIAmInviter(existing.iAmInviter);
      } else {
        setIAmInviter(false);
        setMpPhase("playing");
      }
      return;
    }

    // Chat card already sent accept — never clobber a live drawing session.
    setOpponent(fromPeer);
    setMatchId(pendingInvite.matchId);
    setSyncToken(tok);
    setIAmInviter(false);
    setInboundInvite(null);
    if (
      sameMatch &&
      (existing.state.drawerId ||
        existing.state.phase === "drawing" ||
        existing.mpPhase === "playing" ||
        existing.mpPhase === "done")
    ) {
      setMpPhase(existing.mpPhase === "idle" ? "playing" : existing.mpPhase);
      setState(existing.state);
      persist({
        mpPhase: existing.mpPhase === "idle" ? "playing" : existing.mpPhase,
        matchId: pendingInvite.matchId,
        syncToken: tok,
        opponent: fromPeer,
        iAmInviter: false,
        state: existing.state,
        inboundInvite: null,
      });
      return;
    }
    const fresh = sameMatch ? existing.state : newScribbleState();
    setState(fresh);
    setMpPhase("playing");
    setWaitingNextRound(true);
    persist({
      mpPhase: "playing",
      matchId: pendingInvite.matchId,
      syncToken: tok,
      opponent: fromPeer,
      iAmInviter: false,
      state: fresh,
      inboundInvite: null,
    });
    if (!pendingInvite.alreadyAccepted) {
      void sendGameMsg(fromPeer.user_id, {
        game: "scribble",
        payload: { type: "accept", matchId: pendingInvite.matchId },
      });
    }
  }, [pendingInvite, peers, sendGameMsg, onPendingConsumed, persist]);

  // Inbound game_move
  useEffect(() => {
    dispatchRef.current = (fromId, msg) => {
      if (msg.game !== "scribble") return false;
      const p = msg.payload as ScribbleMsg;
      const fromPeer = peers.find((x) => x.user_id === fromId);
      if (!fromPeer) return true;

      if (p.type === "invite") {
        if (mpPhaseRef.current !== "idle" && mpPhaseRef.current !== "done") return true;
        setInboundInvite({ from: fromPeer, matchId: p.matchId, syncToken: p.syncToken });
        setMatchId(p.matchId);
        setSyncToken(p.syncToken || "");
        setOpponent(fromPeer);
        setIAmInviter(false);
        setMpPhase("invited");
        const fresh = newScribbleState();
        setState(fresh);
        persist({
          mpPhase: "invited",
          matchId: p.matchId,
          syncToken: p.syncToken || "",
          opponent: fromPeer,
          iAmInviter: false,
          state: fresh,
          inboundInvite: { from: fromPeer, matchId: p.matchId, syncToken: p.syncToken },
        });
        return true;
      }

      if ("matchId" in p && p.matchId && matchIdRef.current && p.matchId !== matchIdRef.current) {
        return true;
      }

      if (p.type === "accept" && mpPhaseRef.current === "inviting") {
        setMpPhase("playing");
        setOpponent(fromPeer);
        persist({ mpPhase: "playing", opponent: fromPeer });
        // Inviter draws round 1.
        void beginRound(1, myId);
      } else if (p.type === "decline" && mpPhaseRef.current === "inviting") {
        setMpPhase("idle");
        setMpError(`${fromPeer.display_name} declined.`);
        setOpponent(null);
        setScribbleSession(null);
      } else if (p.type === "cancel") {
        if (mpPhaseRef.current === "inviting" || mpPhaseRef.current === "invited") {
          setMpPhase("idle");
          setInboundInvite(null);
          setOpponent(null);
          setScribbleSession(null);
        }
      } else if (p.type === "round_start") {
        // Ignore retried round_start for the same live round (don't wipe canvas/guesses/timer),
        // but re-ack so the drawer stops retrying.
        const cur = stateRef.current;
        if (
          cur.phase === "drawing" &&
          cur.round === p.round &&
          cur.drawerId === p.drawerId
        ) {
          if (p.drawerId !== myId) {
            void sendMsg({
              type: "round_ack",
              matchId: matchIdRef.current || p.matchId,
              round: p.round,
            });
          }
          return;
        }
        const endsAt = Date.now() + (p.timerSec || SCRIBBLE_ROUND_SEC) * 1000;
        const next: ScribbleState = {
          ...cur,
          round: p.round,
          drawerId: p.drawerId,
          word: "",
          wordHint: p.wordHint || "",
          wordLen: p.wordLen || 0,
          category: p.category || "",
          revealedWord: "",
          lastWrong: "",
          phase: "drawing",
          endsAt,
        };
        timeoutSent.current = false;
        setWaitingNextRound(false);
        setEraserOn(false);
        setGuessLog([]);
        setState(next);
        setMpPhase("playing");
        clearCanvasLocal();
        setGuessText("");
        setSecondsLeft(p.timerSec || SCRIBBLE_ROUND_SEC);
        persist({ mpPhase: "playing", state: next });
        // Ack so drawer stops retrying.
        if (p.drawerId !== myId) {
          void sendMsg({
            type: "round_ack",
            matchId: matchIdRef.current || p.matchId,
            round: p.round,
          });
        }
      } else if (p.type === "hint") {
        if (p.round === stateRef.current.round && stateRef.current.phase === "drawing") {
          setState((s) => ({ ...s, wordHint: p.mask }));
        }
      } else if (p.type === "word_skip") {
        if (p.round === stateRef.current.round && stateRef.current.phase === "drawing") {
          setState((s) => ({
            ...s,
            wordHint: p.wordHint,
            wordLen: p.wordLen,
            category: p.category,
            lastWrong: "",
          }));
          clearCanvasLocal();
          setGuessLog([]);
        }
      } else if (p.type === "round_ack") {
        if (p.round === stateRef.current.round) {
          roundAckedRef.current = p.round;
          stopRoundRetry();
        }
      } else if (p.type === "round_query") {
        if (stateRef.current.phase === "lobby" && iAmInviter) {
          void beginRound(1, myId);
        } else if (
          stateRef.current.drawerId === myId &&
          stateRef.current.phase === "drawing"
        ) {
          const msgToSend = lastRoundStartRef.current ?? {
            type: "round_start" as const,
            matchId: matchIdRef.current,
            round: stateRef.current.round,
            drawerId: myId,
            timerSec: Math.max(
              5,
              Math.ceil(((stateRef.current.endsAt ?? Date.now()) - Date.now()) / 1000)
            ),
          };
          void sendMsg(msgToSend);
        }
      } else if (p.type === "guess" && stateRef.current.drawerId === myId) {
        const word = stateRef.current.word;
        if (stateRef.current.phase !== "drawing") return true;
        if (guessMatches(word, p.text)) {
          setGuessLog((prev) => [
            ...prev,
            {
              id: `${Date.now()}-ok`,
              fromId,
              text: p.text,
              ok: true,
              at: Date.now(),
            },
          ]);
          // Guesser scores.
          const theirScore = stateRef.current.theirScore + 1;
          const myScore = stateRef.current.myScore;
          void sendMsg({
            type: "correct",
            matchId: matchIdRef.current,
            word,
            myScore,
            theirScore,
            round: stateRef.current.round,
          });
          void endRound("correct", word, { myScore, theirScore });
        } else {
          setState((s) => ({ ...s, lastWrong: p.text }));
          setGuessLog((prev) => [
            ...prev,
            {
              id: `${Date.now()}-bad`,
              fromId,
              text: p.text,
              ok: false,
              at: Date.now(),
            },
          ]);
          void sendMsg({ type: "wrong", matchId: matchIdRef.current, text: p.text });
        }
      } else if (p.type === "wrong") {
        // Guesser already logged on submit; drawer never receives wrong.
        setState((s) => ({ ...s, lastWrong: p.text }));
      } else if (p.type === "correct") {
        // Mark our last guess as correct if we were the guesser.
        setGuessLog((prev) => {
          const next = [...prev];
          for (let i = next.length - 1; i >= 0; i--) {
            if (next[i]!.fromId === myId && !next[i]!.ok) {
              next[i] = { ...next[i]!, ok: true, text: p.word || next[i]!.text };
              break;
            }
          }
          return next;
        });
        // Scores in payload are from the drawer's perspective.
        const iAmDrawer = stateRef.current.drawerId === myId;
        const myScore = iAmDrawer ? p.myScore : p.theirScore;
        const theirScore = iAmDrawer ? p.theirScore : p.myScore;
        void endRound("correct", p.word, { myScore, theirScore });
      } else if (p.type === "timeout") {
        const iAmDrawer = stateRef.current.drawerId === myId;
        const myScore = iAmDrawer ? p.myScore : p.theirScore;
        const theirScore = iAmDrawer ? p.theirScore : p.myScore;
        void endRound("timeout", p.word, { myScore, theirScore });
      } else if (p.type === "clear") {
        clearCanvasLocal();
      } else if (p.type === "result") {
        setMpPhase("done");
        setState((s) => ({ ...s, phase: "match_over", endsAt: null }));
        persist({ mpPhase: "done" });
        const outcome =
          p.winnerId == null ? "draw" : p.winnerId === myId ? "win" : "lose";
        pushGameHistory({
          game: "scribble",
          matchId: p.matchId || matchIdRef.current,
          opponentId: fromId,
          opponentName: fromPeer.display_name,
          outcome,
          detail: `${stateRef.current.myScore}–${stateRef.current.theirScore}`,
        });
        onHistory?.();
      } else if (p.type === "resign") {
        const wasPlaying = mpPhaseRef.current === "playing";
        stopRoundRetry();
        setPeerLeft(true);
        setWaitingNextRound(false);
        setMpPhase("done");
        setMpError(`${fromPeer.display_name} left the game.`);
        setState((s) => ({ ...s, phase: "match_over", endsAt: null }));
        if (wasPlaying) {
          pushGameHistory({
            game: "scribble",
            matchId: p.matchId || matchIdRef.current,
            opponentId: fromId,
            opponentName: fromPeer.display_name,
            outcome: "win",
            detail: "Opponent left",
          });
          onHistory?.();
          void sendMsg({
            type: "result",
            matchId: p.matchId || matchIdRef.current,
            winnerId: myId,
          });
        }
        persist({ mpPhase: "done", mpError: `${fromPeer.display_name} left the game.` });
      } else if (p.type === "rematch") {
        setPeerLeft(false);
        const fresh = newScribbleState();
        stateRef.current = fresh;
        setState(fresh);
        setMpPhase("playing");
        setMpError("");
        setIAmInviter((v) => !v);
        clearCanvasLocal();
        persist({ mpPhase: "playing", state: fresh, iAmInviter: !iAmInviter, mpError: "" });
        // The peer who sent rematch starts as drawer.
        void beginRound(1, fromId, fresh);
      }
      return true;
    };
    return () => {
      dispatchRef.current = null;
    };
  }, [
    dispatchRef,
    peers,
    myId,
    beginRound,
    clearCanvasLocal,
    endRound,
    persist,
    sendMsg,
    onHistory,
    iAmInviter,
    stopRoundRetry,
  ]);

  // Ephemeral stroke sync inbound — bind to active match, opponent, current drawer, and sync token.
  useEffect(() => {
    strokeSyncRef.current = (fromId, payload) => {
      if (mpPhaseRef.current !== "playing") return;
      if (!payload?.matchId || payload.matchId !== matchIdRef.current) return;
      if (fromId === myId) return;
      if (!opponentRef.current || fromId !== opponentRef.current.user_id) return;
      if (stateRef.current.phase !== "drawing" || stateRef.current.drawerId !== fromId) return;
      if (syncTokenRef.current && payload.token !== syncTokenRef.current) return;
      canvasInboundRef.current?.(payload);
    };
    return () => {
      strokeSyncRef.current = null;
    };
  }, [strokeSyncRef, myId]);

  function handleInvite(peer: Peer) {
    setPickerOpen(false);
    const mid = `scribble-${randomHexToken(12)}`;
    const tok = randomHexToken(16);
    setMatchId(mid);
    setSyncToken(tok);
    setOpponent(peer);
    setIAmInviter(true);
    setMpPhase("inviting");
    const fresh = newScribbleState();
    setState(fresh);
    setInboundInvite(null);
    setMpError("");
    setPeerLeft(false);
    persist({
      mpPhase: "inviting",
      matchId: mid,
      syncToken: tok,
      opponent: peer,
      iAmInviter: true,
      state: fresh,
      inboundInvite: null,
      mpError: "",
    });
    sendGameMsg(peer.user_id, {
      game: "scribble",
      payload: { type: "invite", matchId: mid, fromName: myName, syncToken: tok },
    }).catch(() => setMpError("Failed to send invite."));
  }

  function acceptInvite() {
    if (!inboundInvite) return;
    const existing = getScribbleSession();
    const sameMatch = existing && existing.matchId === inboundInvite.matchId;
    const tok = inboundInvite.syncToken || (sameMatch ? existing.syncToken : "") || "";
    setOpponent(inboundInvite.from);
    setMatchId(inboundInvite.matchId);
    setSyncToken(tok);
    setIAmInviter(false);
    setMpPhase("playing");
    setInboundInvite(null);
    setPeerLeft(false);
    // Keep a round_start that may have landed before accept finished.
    if (
      sameMatch &&
      (existing.state.drawerId || existing.state.phase === "drawing")
    ) {
      setState(existing.state);
      persist({
        mpPhase: "playing",
        matchId: inboundInvite.matchId,
        syncToken: tok,
        opponent: inboundInvite.from,
        iAmInviter: false,
        state: existing.state,
        inboundInvite: null,
      });
    } else {
      const fresh = newScribbleState();
      setState(fresh);
      setWaitingNextRound(true);
      persist({
        mpPhase: "playing",
        matchId: inboundInvite.matchId,
        syncToken: tok,
        opponent: inboundInvite.from,
        iAmInviter: false,
        state: fresh,
        inboundInvite: null,
      });
    }
    void sendMsg({ type: "accept", matchId: inboundInvite.matchId });
  }

  function declineInvite() {
    if (!inboundInvite) return;
    void sendMsg({ type: "decline", matchId: inboundInvite.matchId });
    setInboundInvite(null);
    setMpPhase("idle");
    setOpponent(null);
    setSyncToken("");
    setScribbleSession(null);
  }

  async function handleBack() {
    await leaveScribbleMatch({
      mpPhase,
      matchId,
      opponentId: opponent?.user_id || inboundInvite?.from.user_id,
      sendGameMsg,
    });
    setMpPhase("idle");
    setOpponent(null);
    setInboundInvite(null);
    setMatchId("");
    setSyncToken("");
    setState(newScribbleState());
    setMpError("");
    setScribbleSession(null);
    onBack();
  }

  async function cancelInvite() {
    if (mpPhase !== "inviting" || !opponent || !matchId) return;
    await leaveScribbleMatch({
      mpPhase: "inviting",
      matchId,
      opponentId: opponent.user_id,
      sendGameMsg,
    });
    setMpPhase("idle");
    setOpponent(null);
    setMatchId("");
    setSyncToken("");
    setScribbleSession(null);
  }

  const iAmDrawer = state.drawerId === myId && state.phase === "drawing";
  const iAmGuesser =
    state.phase === "drawing" && state.drawerId && state.drawerId !== myId;

  // Auto-focus the guess input when a new round starts for the guesser.
  useEffect(() => {
    if (iAmGuesser) {
      window.setTimeout(() => guessInputRef.current?.focus(), 60);
    }
  }, [iAmGuesser, state.round]);

  const onStrokeBatch = useCallback(
    (batch: ScribbleStrokeBatch) => {
      if (!iAmDrawer || !matchIdRef.current) return;
      const seq = ++syncSeqRef.current;
      void flushSync({
        matchId: matchIdRef.current,
        seq,
        op: "stroke",
        points: batch.points,
        color: batch.color,
        width: batch.width,
        start: batch.start,
      });
    },
    [iAmDrawer, flushSync]
  );

  const onUndoLocal = useCallback(() => {
    if (!iAmDrawer || !matchIdRef.current) return;
    const seq = ++syncSeqRef.current;
    void flushSync({ matchId: matchIdRef.current, seq, op: "undo" });
  }, [iAmDrawer, flushSync]);

  async function clearBoard() {
    if (!iAmDrawer || !matchIdRef.current) return;
    clearCanvasLocal();
    const seq = ++syncSeqRef.current;
    void flushSync({ matchId: matchIdRef.current, seq, op: "clear" });
    await sendMsg({ type: "clear", matchId: matchIdRef.current });
  }

  async function skipWord() {
    if (!iAmDrawer || !matchIdRef.current) return;
    const picked = pickWordEntry();
    const word = picked.word;
    const category = picked.category;
    const wordLen = wordLetterCount(word);
    const wordHint = makeWordMask(word);
    revealedIdxRef.current = [];
    hintsSentRef.current = 0;
    // Keep the exact same endsAt timer; only swap word + clear canvas/guesses.
    const next: ScribbleState = {
      ...stateRef.current,
      word,
      wordHint,
      wordLen,
      category,
      lastWrong: "",
    };
    setState(next);
    setGuessLog([]);
    clearCanvasLocal();
    persist({ state: next });
    const seq = ++syncSeqRef.current;
    void flushSync({ matchId: matchIdRef.current, seq, op: "clear" });
    await sendMsg({
      type: "word_skip",
      matchId: matchIdRef.current,
      round: stateRef.current.round,
      wordHint,
      wordLen,
      category,
    });
  }

  async function submitGuess() {
    if (!iAmGuesser || !guessText.trim()) return;
    const text = guessText.trim();
    setGuessText("");
    setGuessLog((prev) => [
      ...prev,
      {
        id: `${Date.now()}-me`,
        fromId: myId,
        text,
        ok: false,
        at: Date.now(),
      },
    ]);
    await sendMsg({ type: "guess", matchId: matchIdRef.current, text });
  }

  useEffect(() => {
    const el = guessLogRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [guessLog]);

  async function rematch() {
    if (!opponent) return;
    const fresh = newScribbleState();
    stateRef.current = fresh;
    setState(fresh);
    setGuessLog([]);
    setWaitingNextRound(false);
    setMpError("");
    stopRoundRetry();
    setMpPhase("playing");
    setIAmInviter((v) => !v);
    clearCanvasLocal();
    persist({ mpPhase: "playing", state: fresh, iAmInviter: !iAmInviter, mpError: "" });
    await sendMsg({ type: "rematch", matchId });
    // Sender of rematch draws first.
    void beginRound(1, myId, fresh);
  }

  return (
    <Box sx={{ p: 3, height: "100%", display: "flex", flexDirection: "column", minHeight: 0 }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
        <IconButton onClick={() => void handleBack()} size="small" aria-label="Back">
          <ArrowBackIcon />
        </IconButton>
        <Typography variant="h6" fontWeight={700} flex={1}>
          Scribble
        </Typography>
        {(mpPhase === "playing" || mpPhase === "done") && (
          <Chip
            size="small"
            label={`${state.myScore} – ${state.theirScore}`}
            color="primary"
          />
        )}
      </Stack>

      {mpError && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setMpError("")}>
          {mpError}
        </Alert>
      )}

      {mpPhase === "idle" && (
        <Stack spacing={2} maxWidth={420}>
          <Typography variant="body2" color="text.secondary">
            One draws, one guesses. First to {SCRIBBLE_WIN_SCORE} (max {SCRIBBLE_MAX_ROUNDS}{" "}
            rounds). Drawing syncs over a light LAN channel — no chat lag.
          </Typography>
          <Button variant="contained" onClick={() => setPickerOpen(true)}>
            Invite peer
          </Button>
        </Stack>
      )}

      {mpPhase === "inviting" && (
        <Stack spacing={1.5}>
          <Typography>
            Waiting for {opponent?.display_name || "peer"} to accept…
          </Typography>
          <Button onClick={() => void cancelInvite()}>Cancel invite</Button>
        </Stack>
      )}

      {mpPhase === "invited" && inboundInvite && (
        <Stack spacing={1.5}>
          <Typography>
            {inboundInvite.from.display_name} invited you to Scribble
          </Typography>
          <Stack direction="row" spacing={1}>
            <Button variant="contained" onClick={acceptInvite}>
              Accept
            </Button>
            <Button onClick={declineInvite}>Decline</Button>
          </Stack>
        </Stack>
      )}

      {(mpPhase === "playing" || mpPhase === "done") && (
        <Box
          sx={{
            flex: 1,
            display: "flex",
            flexDirection: { xs: "column", md: "row" },
            minHeight: 0,
            gap: 1.5,
          }}
        >
          <Box
            sx={{
              flex: { xs: "1 1 auto", md: "1 1 70%" },
              display: "flex",
              flexDirection: "column",
              minWidth: 0,
              minHeight: 0,
              gap: 1.5,
            }}
          >
            <TurnBanner
              yourTurn={Boolean(iAmDrawer || iAmGuesser)}
              tone={iAmDrawer ? "primary" : iAmGuesser ? "warning" : "neutral"}
              label={
                waitingNextRound && state.phase !== "drawing" && state.phase !== "match_over"
                  ? "Next round…"
                  : iAmDrawer
                    ? `Your turn to draw${state.word ? `: ${state.word.toUpperCase()}` : ""}`
                    : iAmGuesser
                      ? `Guess the word! (${opponent?.display_name || "Peer"} is drawing)`
                      : state.phase === "round_over"
                        ? state.revealedWord
                          ? `Round over — word was "${state.revealedWord}"`
                          : "Round over"
                        : state.phase === "match_over"
                          ? "Match over"
                          : "Get ready…"
              }
              hint={
                secondsLeft != null && state.phase === "drawing"
                  ? `Round ${state.round || 1} · ${secondsLeft}s left`
                  : state.round
                    ? `Round ${state.round}`
                    : undefined
              }
            />

            <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
              {secondsLeft != null && state.phase === "drawing" && (
                <Chip
                  size="small"
                  label={`${secondsLeft}s`}
                  color={secondsLeft <= 10 ? "error" : "default"}
                />
              )}
              {iAmDrawer && state.word && (
                <>
                  <Chip
                    size="medium"
                    color="secondary"
                    label={`Word: ${state.word}${state.category ? ` (${state.category})` : ""}`}
                    sx={{ fontWeight: 800, fontSize: "0.9rem" }}
                  />
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => void skipWord()}
                    sx={{ textTransform: "none", fontWeight: 600 }}
                  >
                    Skip word
                  </Button>
                </>
              )}
              {iAmGuesser && state.wordHint && (
                <Chip
                  size="medium"
                  color="primary"
                  variant="outlined"
                  label={`${state.wordHint}${state.wordLen ? `  (${state.wordLen} letters)` : ""}`}
                  sx={{ fontWeight: 800, fontFamily: "monospace", letterSpacing: 1 }}
                />
              )}
              {iAmGuesser && state.category && (
                <Chip size="small" variant="outlined" label={`Hint: ${state.category}`} />
              )}
              {state.revealedWord && (
                <Chip size="small" label={`It was: ${state.revealedWord}`} />
              )}
            </Stack>

            {waitingNextRound && !state.drawerId && state.phase !== "match_over" && (
              <Alert severity="info" sx={{ py: 0.5 }}>
                Next round… waiting for the drawer to start.
              </Alert>
            )}

            <Box sx={{ flex: 1, minHeight: 240 }}>
              <ScribbleCanvas
                canDraw={iAmDrawer}
                color={eraserOn ? "#FAFAFA" : color}
                width={eraserOn ? Math.max(penWidth * 3, 16) : penWidth}
                clearTick={clearTick}
                undoTick={undoTick}
                onStrokeBatch={onStrokeBatch}
                onUndo={onUndoLocal}
                onClear={() => {}}
                inboundRef={canvasInboundRef}
              />
            </Box>

            {iAmDrawer && (
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                {SCRIBBLE_COLORS.map((c) => (
                  <Box
                    key={c}
                    onClick={() => {
                      setEraserOn(false);
                      setColor(c);
                    }}
                    sx={{
                      width: 22,
                      height: 22,
                      borderRadius: "50%",
                      bgcolor: c,
                      border: !eraserOn && color === c ? "2px solid" : "1px solid",
                      borderColor: !eraserOn && color === c ? "primary.main" : "divider",
                      cursor: "pointer",
                      boxShadow: c === "#FFFFFF" ? "inset 0 0 0 1px #ccc" : undefined,
                    }}
                  />
                ))}
                <Chip
                  size="small"
                  label="Eraser"
                  color={eraserOn ? "primary" : "default"}
                  variant={eraserOn ? "filled" : "outlined"}
                  onClick={() => setEraserOn((v) => !v)}
                />
                {SCRIBBLE_WIDTHS.map((w) => (
                  <Chip
                    key={w}
                    size="small"
                    label={`${w}px`}
                    color={penWidth === w ? "primary" : "default"}
                    onClick={() => setPenWidth(w)}
                  />
                ))}
                <IconButton
                  size="small"
                  aria-label="Undo"
                  onClick={() => setUndoTick((n) => n + 1)}
                >
                  <UndoIcon fontSize="small" />
                </IconButton>
                <IconButton size="small" aria-label="Clear" onClick={() => void clearBoard()}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Stack>
            )}

            {mpPhase === "done" && (
              <Stack spacing={1}>
                <Alert
                  severity={
                    state.myScore > state.theirScore
                      ? "success"
                      : state.myScore < state.theirScore
                        ? "error"
                        : "info"
                  }
                >
                  {state.myScore > state.theirScore
                    ? `You win! (${state.myScore}–${state.theirScore})`
                    : state.myScore < state.theirScore
                      ? `${opponent?.display_name || "Opponent"} wins! (${state.myScore}–${state.theirScore})`
                      : `Draw! (${state.myScore}–${state.theirScore})`}
                </Alert>
                <Stack direction="row" spacing={1}>
                  {!peerLeft && (
                    <Button variant="contained" onClick={() => void rematch()}>
                      Rematch
                    </Button>
                  )}
                  <Button onClick={() => void handleBack()}>Leave</Button>
                </Stack>
              </Stack>
            )}
          </Box>

          <Box
            sx={{
              flex: { xs: "0 0 auto", md: "0 0 280px" },
              width: { xs: "100%", md: 280 },
              display: "flex",
              flexDirection: "column",
              minHeight: { xs: 200, md: 0 },
              border: 1,
              borderColor: "divider",
              borderRadius: 1,
              overflow: "hidden",
              bgcolor: "background.paper",
            }}
          >
            <Box
              sx={{
                px: 1.5,
                py: 1,
                borderBottom: 1,
                borderColor: "divider",
              }}
            >
              <Typography variant="subtitle2" fontWeight={700}>
                Guesses
              </Typography>
            </Box>
            <Box
              ref={guessLogRef}
              sx={{
                flex: 1,
                overflowY: "auto",
                px: 1.5,
                py: 1,
                minHeight: 0,
              }}
            >
              {guessLog.length === 0 ? (
                <Typography variant="caption" color="text.secondary">
                  {state.phase === "drawing"
                    ? "No guesses yet."
                    : waitingNextRound
                      ? "Waiting for next round…"
                      : "Guesses appear here."}
                </Typography>
              ) : (
                <Stack spacing={0.75}>
                  {guessLog.map((g) => {
                    const who =
                      g.fromId === myId
                        ? "You"
                        : opponent?.display_name || "Peer";
                    return (
                      <Box key={g.id}>
                        <Typography
                          variant="caption"
                          sx={{
                            display: "block",
                            color: g.ok ? "success.main" : "text.secondary",
                            fontWeight: g.ok ? 700 : 400,
                          }}
                        >
                          {who}: “{g.text}”
                          {g.ok ? " ✓" : ""}
                        </Typography>
                      </Box>
                    );
                  })}
                </Stack>
              )}
            </Box>
            <Box
              sx={{
                px: 1.5,
                py: 1.25,
                borderTop: iAmGuesser ? "2px solid" : "1px solid",
                borderColor: iAmGuesser ? "warning.main" : "divider",
                bgcolor: iAmGuesser ? "action.hover" : "transparent",
              }}
            >
              {iAmGuesser ? (
                <Stack spacing={0.75}>
                  <Typography variant="caption" fontWeight={800} color="warning.main">
                    GUESS THE WORD
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    <TextField
                      inputRef={guessInputRef}
                      size="small"
                      fullWidth
                      placeholder="Type your guess…"
                      value={guessText}
                      onChange={(e) => setGuessText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void submitGuess();
                      }}
                    />
                    <Button variant="contained" color="warning" onClick={() => void submitGuess()}>
                      Send
                    </Button>
                  </Stack>
                </Stack>
              ) : (
                <Typography variant="caption" color="text.secondary">
                  {iAmDrawer
                    ? "You’re drawing — wait for guesses"
                    : waitingNextRound
                      ? "Next round…"
                      : "Guesses will show here"}
                </Typography>
              )}
            </Box>
          </Box>
        </Box>
      )}

      <PeerPicker
        open={pickerOpen}
        peers={peers.filter((p) => p.user_id !== myId && p.online && peerHasLanIp(p))}
        onPick={handleInvite}
        onClose={() => setPickerOpen(false)}
      />

      <GameOverDialog
        open={scribbleOver && !resultDismissed}
        outcome={
          (state.myScore > state.theirScore
            ? "win"
            : state.myScore < state.theirScore
              ? "lose"
              : "draw") as GameOutcome
        }
        scoreText={`You ${state.myScore} – ${state.theirScore} ${opponent?.display_name || "Peer"}`}
        detail={mpError || `After ${state.round || 1} round${state.round === 1 ? "" : "s"}`}
        rematchLabel="Rematch"
        onClose={() => setResultDismissed(true)}
        onRematch={
          peerLeft
            ? undefined
            : () => {
                setResultDismissed(false);
                void rematch();
              }
        }
        onLeave={() => void handleBack()}
      />
    </Box>
  );
}
