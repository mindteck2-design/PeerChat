/**
 * PeerChat Games — selection screen and all game UIs.
 *
 * LAN multiplayer uses the existing E2E-encrypted DM transport.
 * Game messages are sent as kind="game_move" through sendGameMsg() provided
 * by ChatScreen. They're delivered via inbox-updated and routed here.
 */

import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBackRounded";
import UndoIcon from "@mui/icons-material/UndoRounded";
import RestartAltIcon from "@mui/icons-material/RestartAltRounded";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { newTttState, tttMove, tttStateFromBoard, type TttState, type TttMsg } from "./ttt";
import { newRpsState, rpsMatchWinner, rpsResolveRound, type RpsState, type RpsMsg, type RpsChoice, type MatchFormat } from "./rps";
import { newDabState, dabMove, type DabState, type DabMsg, type EdgeId } from "./dab";
import { new2048State, move2048, undo2048, type Direction } from "./g2048";
import { newScribbleState, randomHexToken, type ScribbleMsg } from "./scribble";
import { GameOverDialog, TurnBanner, type GameOutcome } from "./GameOverDialog";
import { SnakeGame } from "../panels";
import { peerHasLanIp, type Peer } from "../peer";
import {
  clearGameHistory,
  clearMatchSessions,
  clearPendingMatch,
  gameLabel,
  getDabSession,
  getRpsSession,
  getScribbleSession,
  getTttSession,
  loadGameHistory,
  pushGameHistory,
  sessionBadge,
  setDabSession,
  setRpsSession,
  setScribbleSession,
  setTttSession,
  subscribeGameSessions,
  type GameHistoryEntry,
  type MpPhase as SessionMpPhase,
} from "./gameSession";
import { ScribbleGame, type ScribbleStrokeDispatchFn } from "./ScribbleGame";
import type {
  GameDispatchFn,
  GameMsg,
  GameReplayFn,
  GameSendFn,
  PendingGameInvite,
} from "./gameTypes";

export { clearPendingMatch, clearMatchSessions };
export type {
  GameDispatchFn,
  GameMsg,
  GameReplayFn,
  GameSendFn,
  PendingGameInvite,
} from "./gameTypes";
export type { ScribbleStrokeDispatchFn };

// ─── Selection screen ────────────────────────────────────────────────────────

const GAME_CARDS = [
  {
    id: "snake",
    name: "Snake",
    desc: "Classic arcade. Eat food, avoid yourself.",
    tags: ["Single-player"],
  },
  {
    id: "2048",
    name: "2048",
    desc: "Slide tiles and merge them to reach 2048.",
    tags: ["Single-player"],
  },
  {
    id: "ttt",
    name: "Tic-Tac-Toe",
    desc: "X vs O on a 3×3 grid. First to 3 in a row wins.",
    tags: ["Local 2P", "LAN multiplayer"],
  },
  {
    id: "rps",
    name: "Rock Paper Scissors",
    desc: "Best-of-1, 3, or 5. Choices stay hidden until both commit.",
    tags: ["Local 2P", "LAN multiplayer"],
  },
  {
    id: "dab",
    name: "Dots & Boxes",
    desc: "Draw edges, complete boxes, outscore your opponent.",
    tags: ["Local 2P", "LAN multiplayer"],
  },
  {
    id: "scribble",
    name: "Scribble",
    desc: "Draw a word; your peer guesses. Light LAN ink sync.",
    tags: ["LAN multiplayer"],
  },
] as const;

type GameId = typeof GAME_CARDS[number]["id"];

export function GamesHub({
  peers,
  myId,
  myName,
  sendGameMsg,
  dispatchRef,
  strokeSyncRef,
  pendingInvite,
  onPendingConsumed,
  replayLanMoves,
  activeGameRef,
}: {
  peers: Peer[];
  myId: string;
  myName: string;
  sendGameMsg: GameSendFn;
  /** Caller stores a ref so inbox-updated can route inbound messages here */
  dispatchRef: React.MutableRefObject<GameDispatchFn | null>;
  /** Ephemeral stroke sync from peer-game-sync events */
  strokeSyncRef?: React.MutableRefObject<ScribbleStrokeDispatchFn | null>;
  pendingInvite?: PendingGameInvite | null;
  onPendingConsumed?: () => void;
  /** Rebuild LAN board from encrypted chat history when reopening a match */
  replayLanMoves?: GameReplayFn;
  /** Tracks whether a specific game screen is currently open inside GamesHub */
  activeGameRef?: React.MutableRefObject<boolean>;
}) {
  const [active, setActive] = useState<GameId | null>(null);
  const activeRef = useRef<GameId | null>(null);
  activeRef.current = active;
  useEffect(() => {
    if (activeGameRef) activeGameRef.current = active !== null;
    return () => {
      if (activeGameRef) activeGameRef.current = false;
    };
  }, [active, activeGameRef]);
  const [history, setHistory] = useState<GameHistoryEntry[]>(() => loadGameHistory());
  const [sessionTick, setSessionTick] = useState(0);
  const childDispatch = useRef<GameDispatchFn | null>(null);
  const childStrokeSync = useRef<ScribbleStrokeDispatchFn | null>(null);

  useEffect(() => {
    if (!pendingInvite) return;
    setActive(pendingInvite.game);
  }, [pendingInvite]);

  useEffect(() => subscribeGameSessions(() => setSessionTick((n) => n + 1)), []);

  // Hub dispatcher: forward to the mounted game UI and report whether it handled the game.
  // If no matching game UI is mounted (e.g. on hub or playing a different game),
  // ChatScreen falls back to applyInboundToSession so no messages are dropped.
  useEffect(() => {
    dispatchRef.current = (fromId, msg) => {
      setSessionTick((n) => n + 1);
      if (childDispatch.current) {
        return childDispatch.current(fromId, msg) === true;
      }
      return false;
    };
    return () => {
      dispatchRef.current = null;
    };
  }, [dispatchRef]);

  useEffect(() => {
    if (!strokeSyncRef) return;
    strokeSyncRef.current = (fromId, payload) => {
      childStrokeSync.current?.(fromId, payload);
    };
    return () => {
      strokeSyncRef.current = null;
    };
  }, [strokeSyncRef]);

  const back = () => {
    setActive(null);
    setSessionTick((n) => n + 1);
    setHistory(loadGameHistory());
  };

  if (active === "snake") return <Box sx={{ p: 3 }}><BackBar onBack={back} title="Snake" /><SnakeGame /></Box>;
  if (active === "2048") return <Game2048 onBack={back} />;
  if (active === "ttt") return (
    <TicTacToe
      onBack={back}
      peers={peers}
      myId={myId}
      myName={myName}
      sendGameMsg={sendGameMsg}
      dispatchRef={childDispatch}
      pendingInvite={pendingInvite?.game === "ttt" ? pendingInvite : null}
      onPendingConsumed={onPendingConsumed}
      onHistory={() => setHistory(loadGameHistory())}
      replayLanMoves={replayLanMoves}
    />
  );
  if (active === "rps") return (
    <RockPaperScissors
      onBack={back}
      peers={peers}
      myId={myId}
      myName={myName}
      sendGameMsg={sendGameMsg}
      dispatchRef={childDispatch}
      pendingInvite={pendingInvite?.game === "rps" ? pendingInvite : null}
      onPendingConsumed={onPendingConsumed}
      onHistory={() => setHistory(loadGameHistory())}
      replayLanMoves={replayLanMoves}
    />
  );
  if (active === "dab") return (
    <DotsAndBoxes
      onBack={back}
      peers={peers}
      myId={myId}
      myName={myName}
      sendGameMsg={sendGameMsg}
      dispatchRef={childDispatch}
      pendingInvite={pendingInvite?.game === "dab" ? pendingInvite : null}
      onPendingConsumed={onPendingConsumed}
      onHistory={() => setHistory(loadGameHistory())}
      replayLanMoves={replayLanMoves}
    />
  );
  if (active === "scribble") return (
    <ScribbleGame
      onBack={back}
      peers={peers}
      myId={myId}
      myName={myName}
      sendGameMsg={sendGameMsg}
      dispatchRef={childDispatch}
      strokeSyncRef={childStrokeSync}
      pendingInvite={pendingInvite?.game === "scribble" ? pendingInvite : null}
      onPendingConsumed={onPendingConsumed}
      onHistory={() => setHistory(loadGameHistory())}
    />
  );

  void sessionTick; // re-render badges when sessions change while on this screen

  return (
    <Box sx={{ p: 3, overflow: "auto", height: "100%" }}>
      <Typography variant="h5" fontWeight={700} gutterBottom>
        Games
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        All games run entirely offline. LAN multiplayer uses the existing encrypted peer channel.
      </Typography>
      <Grid container spacing={2}>
        {GAME_CARDS.map((g) => {
          const badge =
            g.id === "ttt" || g.id === "rps" || g.id === "dab" || g.id === "scribble"
              ? sessionBadge(g.id)
              : null;
          return (
          <Grid item xs={12} sm={6} md={4} key={g.id}>
            <Card variant="outlined" sx={{ height: "100%" }}>
              <CardActionArea
                sx={{ height: "100%", p: 0.5 }}
                onClick={() => setActive(g.id as GameId)}
              >
                <CardContent>
                  <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.5 }}>
                    <Typography variant="h6" fontWeight={700} flex={1}>
                      {g.name}
                    </Typography>
                    {badge && <Chip size="small" color="primary" label={badge} />}
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                    {g.desc}
                  </Typography>
                  <Stack direction="row" flexWrap="wrap" gap={0.5}>
                    {g.tags.map((t) => (
                      <Chip
                        key={t}
                        size="small"
                        label={t}
                        color={t === "LAN multiplayer" ? "primary" : "default"}
                        variant={t === "LAN multiplayer" ? "filled" : "outlined"}
                      />
                    ))}
                  </Stack>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
          );
        })}
      </Grid>

      <Divider sx={{ my: 3 }} />
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
        <Typography variant="h6" fontWeight={700} flex={1}>
          Recent matches
        </Typography>
        {history.length > 0 && (
          <Button
            size="small"
            onClick={() => {
              clearGameHistory();
              setHistory([]);
            }}
          >
            Clear
          </Button>
        )}
      </Stack>
      {!history.length ? (
        <Typography variant="body2" color="text.secondary">
          Finished LAN games will show up here.
        </Typography>
      ) : (
        <Stack spacing={1}>
          {history.slice(0, 12).map((h) => (
            <Box
              key={h.id}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.25,
                px: 1.5,
                py: 1,
                borderRadius: 2,
                border: "1px solid",
                borderColor: "divider",
                bgcolor: "background.paper",
              }}
            >
              <Box flex={1} minWidth={0}>
                <Typography fontWeight={700} fontSize={14} noWrap>
                  {gameLabel(h.game)} · vs {h.opponentName}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatHistoryWhen(h.at)}
                  {h.detail ? ` · ${h.detail}` : ""}
                </Typography>
              </Box>
              <Chip
                size="small"
                label={h.outcome === "win" ? "Won" : h.outcome === "lose" ? "Lost" : "Draw"}
                color={h.outcome === "win" ? "success" : h.outcome === "lose" ? "error" : "default"}
              />
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );
}

function formatHistoryWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Update persisted LAN session when the game screen is not mounted. */
export function applyInboundToSession(
  fromId: string,
  msg: GameMsg,
  peers: Peer[],
  myId: string
) {
  const peer = peers.find((p) => p.user_id === fromId);
  const peerName = peer?.display_name || "Peer";

  if (msg.game === "ttt") {
    const p = msg.payload as TttMsg;
    const s = getTttSession();
    if (p.type === "invite") {
      if (s && s.mpPhase !== "idle" && s.mpPhase !== "done") return;
      setTttSession({
        mode: "lan",
        mpPhase: "invited",
        opponentId: fromId,
        opponentName: peerName,
        myRole: "O",
        matchId: p.matchId,
        state: newTttState(),
        seq: 0,
        inboundInvite: { fromId, matchId: p.matchId },
        mpError: "",
      });
      return;
    }
    if (!s) return;
    if ("matchId" in p && p.matchId && s.matchId && p.matchId !== s.matchId) {
      return;
    }
    if (p.type === "accept" && s.mpPhase === "inviting") {
      setTttSession({ ...s, mpPhase: "playing", mpError: "" });
    } else if (p.type === "decline" && s.mpPhase === "inviting") {
      setTttSession(null);
    } else if (p.type === "cancel") {
      if (s.mpPhase === "inviting" || s.mpPhase === "invited") setTttSession(null);
    } else if (p.type === "move" && (s.mpPhase === "playing" || s.mpPhase === "done")) {
      // Prefer authoritative boardAfter so returning to a match stays in sync
      // even if a prior move was missed while the Games UI was unmounted.
      let next: TttState | null = null;
      if (Array.isArray(p.boardAfter) && p.boardAfter.length === 9) {
        next = tttStateFromBoard(p.boardAfter);
      } else {
        const expected = s.myRole === "X" ? "O" : "X";
        if (s.state.turn === expected) next = tttMove(s.state, p.index);
      }
      if (!next) return;
      setTttSession({
        ...s,
        state: next,
        seq: s.seq + 1,
        mpPhase: next.winner !== null ? "done" : "playing",
      });
      if (next.winner !== null) {
        const winnerId =
          next.winner === "draw" ? null : next.winner === s.myRole ? myId : fromId;
        pushGameHistory({
          game: "ttt",
          matchId: s.matchId,
          opponentId: fromId,
          opponentName: s.opponentName,
          outcome: winnerId === null ? "draw" : winnerId === myId ? "win" : "lose",
        });
      }
    } else if (p.type === "result") {
      const outcome =
        p.winnerId == null ? "draw" : p.winnerId === myId ? "win" : "lose";
      pushGameHistory({
        game: "ttt",
        matchId: p.matchId || s.matchId,
        opponentId: fromId,
        opponentName: s.opponentName,
        outcome,
      });
      setTttSession({ ...s, mpPhase: "done" });
    } else if (p.type === "resign") {
      pushGameHistory({
        game: "ttt",
        matchId: p.matchId || s.matchId,
        opponentId: fromId,
        opponentName: s.opponentName,
        outcome: "win",
        detail: "Opponent left",
      });
      setTttSession({
        ...s,
        mpPhase: "done",
        mpError: `${peerName} left the game.`,
      });
    } else if (p.type === "rematch") {
      const nextRole =
        p.senderRole === "X" || p.senderRole === "O"
          ? p.senderRole === "X"
            ? "O"
            : "X"
          : s.myRole === "X"
            ? "O"
            : "X";
      setTttSession({
        ...s,
        state: newTttState(),
        seq: 0,
        mpPhase: "playing",
        myRole: nextRole,
        mpError: "",
      });
    }
    return;
  }

  if (msg.game === "rps") {
    const p = msg.payload as RpsMsg;
    const s = getRpsSession();
    if (p.type === "invite") {
      if (s && s.mpPhase !== "idle" && s.mpPhase !== "done") return;
      setRpsSession({
        mode: "lan",
        mpPhase: "invited",
        opponentId: fromId,
        opponentName: peerName,
        matchId: p.matchId,
        format: p.format,
        state: newRpsState(p.format),
        myChoice: null,
        theyCommitted: false,
        theirReveal: null,
        inboundInvite: { fromId, matchId: p.matchId, format: p.format },
        mpError: "",
      });
      return;
    }
    if (!s) return;
    if ("matchId" in p && p.matchId && s.matchId && p.matchId !== s.matchId) {
      return;
    }
    if (p.type === "accept" && s.mpPhase === "inviting") {
      setRpsSession({
        ...s,
        mpPhase: "playing",
        state: newRpsState(s.format),
        myChoice: null,
        theyCommitted: false,
        theirReveal: null,
        mpError: "",
      });
    } else if (p.type === "decline" && s.mpPhase === "inviting") {
      setRpsSession(null);
    } else if (p.type === "cancel") {
      if (s.mpPhase === "inviting" || s.mpPhase === "invited") setRpsSession(null);
    } else if (p.type === "commit" && s.mpPhase === "playing") {
      setRpsSession({ ...s, theyCommitted: true });
    } else if (p.type === "reveal" && s.mpPhase === "playing") {
      let nextSession: typeof s = { ...s, theyCommitted: true, theirReveal: p.choice };
      if (s.myChoice) {
        const next = rpsResolveRound(s.state, s.myChoice, p.choice);
        nextSession = {
          ...s,
          state: next,
          myChoice: null,
          theyCommitted: false,
          theirReveal: null,
          mpPhase: next.phase === "done" ? "done" : "playing",
        };
        if (next.phase === "done") {
          const w = rpsMatchWinner(next);
          const winnerId = w === "me" ? myId : w === "them" ? fromId : null;
          pushGameHistory({
            game: "rps",
            matchId: s.matchId,
            opponentId: fromId,
            opponentName: s.opponentName,
            outcome: winnerId === null ? "draw" : winnerId === myId ? "win" : "lose",
            detail: `Best of ${s.format}`,
          });
        }
      }
      setRpsSession(nextSession);
    } else if (p.type === "rematch") {
      setRpsSession({
        ...s,
        format: p.format,
        state: newRpsState(p.format),
        myChoice: null,
        theyCommitted: false,
        theirReveal: null,
        mpPhase: "playing",
        mpError: "",
      });
    } else if (p.type === "result") {
      const outcome =
        p.winnerId == null ? "draw" : p.winnerId === myId ? "win" : "lose";
      pushGameHistory({
        game: "rps",
        matchId: p.matchId || s.matchId,
        opponentId: fromId,
        opponentName: s.opponentName,
        outcome,
        detail: `Best of ${s.format}`,
      });
      setRpsSession({ ...s, mpPhase: "done" });
    } else if (p.type === "resign") {
      pushGameHistory({
        game: "rps",
        matchId: p.matchId || s.matchId,
        opponentId: fromId,
        opponentName: s.opponentName,
        outcome: "win",
        detail: "Opponent left",
      });
      setRpsSession({
        ...s,
        mpPhase: "done",
        mpError: `${peerName} left the game.`,
      });
    }
    return;
  }

  if (msg.game === "dab") {
    const p = msg.payload as DabMsg;
    const s = getDabSession();
    if (p.type === "invite") {
      if (s && s.mpPhase !== "idle" && s.mpPhase !== "done") return;
      setDabSession({
        mode: "lan",
        mpPhase: "invited",
        opponentId: fromId,
        opponentName: peerName,
        myPlayer: "B",
        matchId: p.matchId,
        state: newDabState(p.rows, p.cols),
        seq: 0,
        rows: p.rows,
        cols: p.cols,
        inboundInvite: { fromId, matchId: p.matchId, rows: p.rows, cols: p.cols },
        mpError: "",
      });
      return;
    }
    if (!s) return;
    if ("matchId" in p && p.matchId && s.matchId && p.matchId !== s.matchId) {
      return;
    }
    if (p.type === "accept" && s.mpPhase === "inviting") {
      setDabSession({ ...s, mpPhase: "playing", mpError: "" });
    } else if (p.type === "decline" && s.mpPhase === "inviting") {
      setDabSession(null);
    } else if (p.type === "cancel") {
      if (s.mpPhase === "inviting" || s.mpPhase === "invited") setDabSession(null);
    } else if (p.type === "rematch") {
      setDabSession({
        ...s,
        rows: p.rows,
        cols: p.cols,
        state: newDabState(p.rows, p.cols),
        seq: 0,
        myPlayer: s.myPlayer === "A" ? "B" : "A",
        mpPhase: "playing",
        mpError: "",
      });
    } else if (p.type === "move" && (s.mpPhase === "playing" || s.mpPhase === "done")) {
      // Skip force-turn on gaps — UI remount will replay history instead.
      if (typeof p.seq === "number" && p.seq > (s.seq || 0) + 1) return;
      const expected = s.myPlayer === "A" ? "B" : "A";
      if (s.state.turn !== expected) return;
      const next = dabMove(s.state, p.edge);
      if (!next) return;
      setDabSession({
        ...s,
        state: next,
        seq: p.seq,
        mpPhase: next.done ? "done" : "playing",
      });
      if (next.done) {
        const winnerId =
          next.scoreA === next.scoreB
            ? null
            : next.scoreA > next.scoreB
              ? s.myPlayer === "A"
                ? myId
                : fromId
              : s.myPlayer === "B"
                ? myId
                : fromId;
        pushGameHistory({
          game: "dab",
          matchId: s.matchId,
          opponentId: fromId,
          opponentName: s.opponentName,
          outcome: winnerId === null ? "draw" : winnerId === myId ? "win" : "lose",
          detail: `${next.scoreA}–${next.scoreB}`,
        });
      }
    } else if (p.type === "result") {
      const outcome =
        p.winnerId == null ? "draw" : p.winnerId === myId ? "win" : "lose";
      pushGameHistory({
        game: "dab",
        matchId: p.matchId || s.matchId,
        opponentId: fromId,
        opponentName: s.opponentName,
        outcome,
      });
      setDabSession({ ...s, mpPhase: "done" });
    } else if (p.type === "resign") {
      pushGameHistory({
        game: "dab",
        matchId: p.matchId || s.matchId,
        opponentId: fromId,
        opponentName: s.opponentName,
        outcome: "win",
        detail: "Opponent left",
      });
      setDabSession({
        ...s,
        mpPhase: "done",
        mpError: `${peerName} left the game.`,
      });
    }
    return;
  }

  if (msg.game === "scribble") {
    const p = msg.payload as ScribbleMsg;
    const s = getScribbleSession();
    if (p.type === "invite") {
      if (s && s.mpPhase !== "idle" && s.mpPhase !== "done") return;
      setScribbleSession({
        mode: "lan",
        mpPhase: "invited",
        opponentId: fromId,
        opponentName: peerName,
        matchId: p.matchId,
        syncToken: p.syncToken,
        iAmInviter: false,
        state: newScribbleState(),
        seq: 0,
        inboundInvite: { fromId, matchId: p.matchId, syncToken: p.syncToken },
        mpError: "",
      });
      return;
    }
    if (!s) return;
    if ("matchId" in p && p.matchId && s.matchId && p.matchId !== s.matchId) return;
    if (p.type === "accept" && s.mpPhase === "inviting") {
      setScribbleSession({ ...s, mpPhase: "playing", mpError: "" });
    } else if (p.type === "decline" && s.mpPhase === "inviting") {
      setScribbleSession(null);
    } else if (p.type === "cancel") {
      if (s.mpPhase === "inviting" || s.mpPhase === "invited") setScribbleSession(null);
    } else if (p.type === "round_start") {
      // Prefer keeping an in-progress drawing session if we already have it.
      if (s.state.phase === "drawing" && s.state.drawerId && s.state.round === p.round) {
        return;
      }
      setScribbleSession({
        ...s,
        mpPhase: "playing",
        state: {
          ...s.state,
          round: p.round,
          drawerId: p.drawerId,
          word: "",
          revealedWord: "",
          lastWrong: "",
          phase: "drawing",
          endsAt: Date.now() + (p.timerSec || 60) * 1000,
        },
      });
    } else if (p.type === "round_ack" || p.type === "round_query") {
      // UI owns ack/retry/resync; session store is a no-op.
      return;
    } else if (p.type === "wrong" || p.type === "guess" || p.type === "clear" || p.type === "hint" || p.type === "word_skip") {
      // Ephemeral UI feedback; keep session phase as-is.
      return;
    } else if (p.type === "correct" || p.type === "timeout") {
      const iAmDrawer = s.state.drawerId === myId;
      const myScore = iAmDrawer ? p.myScore : p.theirScore;
      const theirScore = iAmDrawer ? p.theirScore : p.myScore;
      setScribbleSession({
        ...s,
        state: {
          ...s.state,
          myScore,
          theirScore,
          revealedWord: p.word,
          word: "",
          phase: "round_over",
          endsAt: null,
        },
      });
    } else if (p.type === "result") {
      const outcome =
        p.winnerId == null ? "draw" : p.winnerId === myId ? "win" : "lose";
      pushGameHistory({
        game: "scribble",
        matchId: p.matchId || s.matchId,
        opponentId: fromId,
        opponentName: s.opponentName,
        outcome,
        detail: `${s.state.myScore}–${s.state.theirScore}`,
      });
      setScribbleSession({
        ...s,
        mpPhase: "done",
        state: { ...s.state, phase: "match_over", endsAt: null },
      });
    } else if (p.type === "resign") {
      pushGameHistory({
        game: "scribble",
        matchId: p.matchId || s.matchId,
        opponentId: fromId,
        opponentName: s.opponentName,
        outcome: "win",
        detail: "Opponent left",
      });
      setScribbleSession({
        ...s,
        mpPhase: "done",
        mpError: `${peerName} left the game.`,
        state: { ...s.state, phase: "match_over", endsAt: null },
      });
    } else if (p.type === "rematch") {
      setScribbleSession({
        ...s,
        mpPhase: "playing",
        iAmInviter: !s.iAmInviter,
        state: newScribbleState(),
        mpError: "",
      });
    }
  }
}

// ─── Back button helper ───────────────────────────────────────────────────────

function BackBar({ onBack, title }: { onBack: () => void; title: string }) {
  return (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
      <IconButton onClick={onBack} size="small" aria-label="Back to games">
        <ArrowBackIcon />
      </IconButton>
      <Typography variant="h6" fontWeight={700}>{title}</Typography>
    </Stack>
  );
}

/** Notify peer + clear local LAN state when leaving invite/match. */
async function leaveLanMatch(opts: {
  mode: "local" | "lan";
  mpPhase: SessionMpPhase;
  matchId: string;
  opponentId?: string | null;
  game: "ttt" | "rps" | "dab" | "scribble";
  sendGameMsg: GameSendFn;
}): Promise<void> {
  if (opts.mode !== "lan" || !opts.matchId) {
    clearMatchSessions(opts.matchId);
    return;
  }
  const peerId = opts.opponentId || "";
  try {
    if (peerId && (opts.mpPhase === "inviting" || opts.mpPhase === "invited")) {
      await opts.sendGameMsg(peerId, {
        game: opts.game,
        payload: {
          type: opts.mpPhase === "inviting" ? "cancel" : "decline",
          matchId: opts.matchId,
        } as TttMsg,
      });
    } else if (peerId && (opts.mpPhase === "playing" || opts.mpPhase === "done")) {
      await opts.sendGameMsg(peerId, {
        game: opts.game,
        payload: { type: "resign", matchId: opts.matchId } as TttMsg,
      });
    }
  } catch {
    /* peer offline — still clear local waiting state */
  }
  clearMatchSessions(opts.matchId);
}

// ─── Peer picker dialog for LAN multiplayer ───────────────────────────────────

function PeerPickerDialog({
  open,
  peers,
  title,
  onPick,
  onClose,
}: {
  open: boolean;
  peers: Peer[];
  title: string;
  onPick: (peer: Peer) => void;
  onClose: () => void;
}) {
  const online = peers.filter((p) => p.online);
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent sx={{ p: 0 }}>
        {!online.length && (
          <Box sx={{ p: 2 }}>
            <Alert severity="info">No online peers on this LAN.</Alert>
          </Box>
        )}
        <List dense>
          {online.map((p) => (
            <ListItemButton key={p.user_id} onClick={() => onPick(p)}>
              <ListItemText primary={p.display_name} />
            </ListItemButton>
          ))}
        </List>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
      </DialogActions>
    </Dialog>
  );
}

// ─── Shared multiplayer state machine types ───────────────────────────────────

type MpPhase = SessionMpPhase;

function peerFromSession(peers: Peer[], id: string, name: string): Peer {
  return (
    peers.find((p) => p.user_id === id) || {
      user_id: id,
      display_name: name,
      x25519_public: "",
      ed25519_public: "",
    }
  );
}

// ─── 2048 ────────────────────────────────────────────────────────────────────

function Game2048({ onBack }: { onBack: () => void }) {
  const savedBest = () => Number(localStorage.getItem("peerchat.2048.best") || "0");
  const [state, setState] = useState(() => new2048State(savedBest()));
  const [resultDismissed, setResultDismissed] = useState(false);
  const g2048Over = state.over || state.won;
  useEffect(() => {
    if (!g2048Over) setResultDismissed(false);
  }, [g2048Over]);

  // Persist best score
  useEffect(() => {
    if (state.best > savedBest()) {
      localStorage.setItem("peerchat.2048.best", String(state.best));
    }
  }, [state.best]);

  const handleDir = useCallback(
    (dir: Direction) => {
      setState((prev) => {
        const next = move2048(prev, dir);
        return next ?? prev;
      });
    },
    []
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const map: Record<string, Direction> = {
        ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
        w: "up", s: "down", a: "left", d: "right",
        W: "up", S: "down", A: "left", D: "right",
      };
      const dir = map[e.key];
      if (!dir) return;
      e.preventDefault();
      handleDir(dir);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleDir]);

  const restart = () => setState(new2048State(savedBest()));
  const undoFn = () => setState((prev) => undo2048(prev) ?? prev);

  const tileColor: Record<number, string> = {
    0: "action.hover", 2: "#eee4da", 4: "#ede0c8", 8: "#f2b179",
    16: "#f59563", 32: "#f67c5f", 64: "#f65e3b", 128: "#edcf72",
    256: "#edcc61", 512: "#edc850", 1024: "#edc53f", 2048: "#edc22e",
  };

  return (
    <Box sx={{ p: 3 }}>
      <BackBar onBack={onBack} title="2048" />
      <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 2 }}>
        <Chip label={`Score: ${state.score}`} />
        <Chip label={`Best: ${state.best}`} color="primary" />
        <Box flex={1} />
        <Tooltip title="Undo">
          <span>
            <IconButton size="small" onClick={undoFn} disabled={!state.history.length}>
              <UndoIcon />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Restart">
          <IconButton size="small" onClick={restart}>
            <RestartAltIcon />
          </IconButton>
        </Tooltip>
      </Stack>

      {state.won && !state.over && (
        <Alert severity="success" sx={{ mb: 1 }}>
          You reached 2048! Keep going or restart.
        </Alert>
      )}
      {state.over && (
        <Alert severity="error" sx={{ mb: 1 }}>
          Game over! Score: {state.score}
          <Button size="small" sx={{ ml: 1 }} onClick={restart}>Restart</Button>
        </Alert>
      )}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 72px)",
          gap: "6px",
          bgcolor: "divider",
          p: "6px",
          borderRadius: 2,
          width: "fit-content",
        }}
      >
        {state.board.map((val, i) => (
          <Box
            key={i}
            sx={{
              width: 72,
              height: 72,
              borderRadius: 1.5,
              bgcolor: tileColor[val] ?? "#3c3a32",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {val !== 0 && (
              <Typography
                fontWeight={800}
                sx={{
                  fontSize: val >= 1024 ? 18 : val >= 128 ? 22 : 28,
                  color: val <= 4 ? "#776e65" : "#f9f6f2",
                }}
              >
                {val}
              </Typography>
            )}
          </Box>
        ))}
      </Box>

      <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: "block" }}>
        Arrow keys or WASD to move tiles.
      </Typography>

      <GameOverDialog
        open={g2048Over && !resultDismissed}
        outcome={state.won ? "win" : "lose"}
        title={state.won ? "You Won!!" : "Game Over"}
        scoreText={`Score: ${state.score}`}
        detail={`Best: ${state.best}`}
        rematchLabel="Play again"
        onClose={() => setResultDismissed(true)}
        onRematch={() => {
          setResultDismissed(false);
          restart();
        }}
        onLeave={onBack}
      />
    </Box>
  );
}

// ─── Tic-Tac-Toe ─────────────────────────────────────────────────────────────

type TttMode = "local" | "lan";
type TttLanRole = "X" | "O"; // which symbol I am

function TicTacToe({
  onBack, peers, myId, myName, sendGameMsg, dispatchRef, pendingInvite, onPendingConsumed, onHistory, replayLanMoves,
}: {
  onBack: () => void;
  peers: Peer[];
  myId: string;
  myName: string;
  sendGameMsg: GameSendFn;
  dispatchRef: React.MutableRefObject<GameDispatchFn | null>;
  pendingInvite?: PendingGameInvite | null;
  onPendingConsumed?: () => void;
  onHistory?: () => void;
  replayLanMoves?: GameReplayFn;
}) {
  const [mode, setMode] = useState<TttMode>("local");
  const [state, setState] = useState<TttState>(newTttState);
  const [mpPhase, setMpPhase] = useState<MpPhase>("idle");
  const [opponent, setOpponent] = useState<Peer | null>(null);
  const [myRole, setMyRole] = useState<TttLanRole>("X");
  const [matchId, setMatchId] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [inboundInvite, setInboundInvite] = useState<{ from: Peer; matchId: string } | null>(null);
  const [mpError, setMpError] = useState("");
  const [peerLeft, setPeerLeft] = useState(false);
  const [seq, setSeq] = useState(0); // move sequence for ordering
  const stateRef = useRef(state);
  stateRef.current = state;
  const pendingConsumed = useRef(false);
  const restored = useRef(false);
  const replayed = useRef(false);
  const mpPhaseRef = useRef<MpPhase>(mpPhase);
  const matchIdRef = useRef(matchId);
  const myRoleRef = useRef<TttLanRole>(myRole);
  const seqRef = useRef(seq);
  const liveMoveGenRef = useRef(0);
  mpPhaseRef.current = mpPhase;
  matchIdRef.current = matchId;
  myRoleRef.current = myRole;
  seqRef.current = seq;

  // Restore LAN session when returning to this game.
  useEffect(() => {
    if (restored.current || pendingInvite) return;
    const s = getTttSession();
    if (!s) return;
    restored.current = true;
    setMode("lan");
    setMpPhase(s.mpPhase);
    setMatchId(s.matchId);
    setMyRole(s.myRole);
    setState(s.state);
    setSeq(s.seq);
    setMpError(s.mpError);
    const peer = peerFromSession(peers, s.opponentId, s.opponentName);
    setOpponent(peer);
    if (s.inboundInvite || s.mpPhase === "invited") {
      setInboundInvite({
        from: peer,
        matchId: s.inboundInvite?.matchId || s.matchId,
      });
    }
  }, [peers, pendingInvite]);

  // Reconcile board from chat history (fixes "stuck on opponent's turn" after leaving).
  useEffect(() => {
    if (!replayLanMoves || !opponent || !matchId || mode !== "lan") return;
    if (mpPhase !== "playing" && mpPhase !== "done") return;
    if (replayed.current) return;
    replayed.current = true;
    const startGen = liveMoveGenRef.current;
    let cancel = false;
    void (async () => {
      try {
        const msgs = await replayLanMoves(opponent.user_id, matchId);
        if (cancel || liveMoveGenRef.current !== startGen || !msgs.length) return;
        let board = newTttState();
        let role: TttLanRole = myRoleRef.current;
        let phase: MpPhase = "playing";
        let moveCount = 0;
        for (const { senderId, msg } of msgs) {
          if (msg.game !== "ttt") continue;
          const p = msg.payload as TttMsg;
          if (p.type === "invite") {
            role = senderId === myId ? "X" : "O";
          }
          if (p.type === "accept") phase = "playing";
          if (p.type === "move") {
            if (Array.isArray(p.boardAfter) && p.boardAfter.length === 9) {
              board = tttStateFromBoard(p.boardAfter);
            } else {
              board = tttMove(board, p.index) ?? board;
            }
            moveCount += 1;
            phase = board.winner !== null ? "done" : "playing";
          }
          if (p.type === "rematch") {
            board = newTttState();
            if (p.senderRole === "X" || p.senderRole === "O") {
              role = senderId === myId ? p.senderRole : p.senderRole === "X" ? "O" : "X";
            } else {
              role = role === "X" ? "O" : "X";
            }
            phase = "playing";
            moveCount = 0;
          }
          if (p.type === "result" || p.type === "resign") phase = "done";
        }
        if (cancel || liveMoveGenRef.current !== startGen) return;
        setState(board);
        myRoleRef.current = role;
        setMyRole(role);
        mpPhaseRef.current = phase;
        setMpPhase(phase);
        seqRef.current = moveCount;
        setSeq(moveCount);
      } catch {
        /* keep restored session */
      }
    })();
    return () => {
      cancel = true;
    };
  }, [replayLanMoves, opponent, matchId, mode, mpPhase, myRole, myId]);

  // Persist LAN session so leaving the screen does not lose invite/play state.
  useEffect(() => {
    if (mode !== "lan") return;
    if (mpPhase === "idle" || !opponent) {
      setTttSession(null);
      return;
    }
    setTttSession({
      mode: "lan",
      mpPhase,
      opponentId: opponent.user_id,
      opponentName: opponent.display_name,
      myRole,
      matchId,
      state,
      seq,
      inboundInvite: inboundInvite
        ? { fromId: inboundInvite.from.user_id, matchId: inboundInvite.matchId }
        : null,
      mpError,
    });
  }, [mode, mpPhase, opponent, myRole, matchId, state, seq, inboundInvite, mpError]);

  useEffect(() => {
    if (!pendingInvite || pendingInvite.game !== "ttt" || pendingConsumed.current) return;
    const fromPeer = peers.find((p) => p.user_id === pendingInvite.fromId);
    if (!fromPeer) return;
    pendingConsumed.current = true;
    if (pendingInvite.openOnly) {
      // Already accepted — jump into match; prefer session, else empty board + replay.
      const s = getTttSession();
      setMode("lan");
      setOpponent(fromPeer);
      setMatchId(pendingInvite.matchId);
      if (s && s.matchId === pendingInvite.matchId) {
        setMyRole(s.myRole);
        setMpPhase(s.mpPhase === "idle" ? "playing" : s.mpPhase);
        setState(s.state);
        setSeq(s.seq);
        setMpError(s.mpError);
      } else {
        setMyRole("O");
        setMpPhase("playing");
        setState(newTttState());
        setSeq(0);
      }
      restored.current = true;
      replayed.current = false;
      onPendingConsumed?.();
      return;
    }
    setOpponent(fromPeer);
    setMatchId(pendingInvite.matchId);
    setMyRole("O");
    setMode("lan");
    setMpPhase("playing");
    setState(newTttState());
    setSeq(0);
    if (!pendingInvite.alreadyAccepted) {
      sendGameMsg(fromPeer.user_id, {
        game: "ttt",
        payload: { type: "accept", matchId: pendingInvite.matchId },
      }).catch(() => setMpError("Failed to accept invite."));
    }
    onPendingConsumed?.();
  }, [pendingInvite, peers, sendGameMsg, onPendingConsumed]);

  const sendMsg = useCallback(
    async (payload: TttMsg) => {
      if (!opponent) return;
      await sendGameMsg(opponent.user_id, { game: "ttt", payload });
    },
    [opponent, sendGameMsg]
  );

  // Register inbound dispatcher
  useEffect(() => {
    dispatchRef.current = (fromId: string, msg: GameMsg) => {
      if (msg.game !== "ttt") return false;
      const p = msg.payload as TttMsg;
      const fromPeer = peers.find((x) => x.user_id === fromId);
      const isSelf = fromId === myId;
      const curPhase = mpPhaseRef.current;
      const curMatchId = matchIdRef.current;
      const curRole = myRoleRef.current;

      if (p.type === "cancel") {
        if (p.matchId && curMatchId && p.matchId !== curMatchId) return true;
        if (curPhase === "inviting" || curPhase === "invited" || inboundInvite) {
          mpPhaseRef.current = "idle";
          setInboundInvite(null);
          setMpPhase("idle");
          setOpponent(null);
          setTttSession(null);
          if (!isSelf) {
            setMpError(
              `${fromPeer?.display_name || "Peer"} canceled the invite.`
            );
          }
        }
        return true;
      }

      if (!fromPeer) return true;

      if (p.type === "invite") {
        if (curPhase !== "idle") return true; // already in a game
        mpPhaseRef.current = "invited";
        matchIdRef.current = p.matchId;
        myRoleRef.current = "O";
        setPeerLeft(false);
        setInboundInvite({ from: fromPeer, matchId: p.matchId });
        setMpPhase("invited");
        setOpponent(fromPeer);
        setMatchId(p.matchId);
        setMyRole("O"); // invitee is always O
      }
      if (p.type === "accept" && curPhase === "inviting") {
        mpPhaseRef.current = "playing";
        setPeerLeft(false);
        setMpPhase("playing");
        setMpError("");
      }
      if (p.type === "decline" && curPhase === "inviting") {
        mpPhaseRef.current = "idle";
        setMpPhase("idle");
        setMpError(`${fromPeer.display_name} declined.`);
        setOpponent(null);
        setTttSession(null);
      }
      if (
        p.type === "move" &&
        (curPhase === "playing" || curPhase === "done") &&
        p.matchId === curMatchId
      ) {
        liveMoveGenRef.current += 1;
        const prev = stateRef.current;
        if (prev.winner !== null && Array.isArray(p.boardAfter) && p.boardAfter.length === 9) {
          const snapped = tttStateFromBoard(p.boardAfter);
          if (snapped) {
            stateRef.current = snapped;
            setState(snapped);
          }
        } else if (prev.winner === null) {
          let next: TttState | null = null;
          if (Array.isArray(p.boardAfter) && p.boardAfter.length === 9) {
            next = tttStateFromBoard(p.boardAfter);
          } else {
            const expectedTurn = curRole === "X" ? "O" : "X";
            if (prev.turn === expectedTurn) next = tttMove(prev, p.index);
          }
          if (next) {
            stateRef.current = next;
            setState(next);
            if (next.winner !== null) {
              mpPhaseRef.current = "done";
              setMpPhase("done");
              const winnerId =
                next.winner === "draw" ? null : next.winner === curRole ? myId : fromId;
              pushGameHistory({
                game: "ttt",
                matchId: p.matchId,
                opponentId: fromId,
                opponentName: fromPeer.display_name,
                outcome: winnerId === null ? "draw" : winnerId === myId ? "win" : "lose",
              });
              onHistory?.();
              void sendGameMsg(fromId, {
                game: "ttt",
                payload: { type: "result", matchId: p.matchId, winnerId },
              });
            }
          }
        }
        seqRef.current += 1;
        setSeq(seqRef.current);
      }
      if (p.type === "result" && p.matchId === curMatchId) {
        mpPhaseRef.current = "done";
        setMpPhase("done");
      }
      if (p.type === "rematch" && (curPhase === "done" || curPhase === "playing")) {
        liveMoveGenRef.current += 1;
        mpPhaseRef.current = "playing";
        seqRef.current = 0;
        const nextRole: TttLanRole =
          p.senderRole === "X" || p.senderRole === "O"
            ? p.senderRole === "X"
              ? "O"
              : "X"
            : curRole === "X"
              ? "O"
              : "X";
        myRoleRef.current = nextRole;
        setPeerLeft(false);
        const fresh = newTttState();
        stateRef.current = fresh;
        setState(fresh);
        setMpPhase("playing");
        setSeq(0);
        setMyRole(nextRole);
      }
      if (p.type === "resign") {
        const wasPlaying = curPhase === "playing";
        mpPhaseRef.current = "done";
        setPeerLeft(true);
        setMpPhase("done");
        setMpError(`${fromPeer.display_name} left the game.`);
        if (wasPlaying) {
          pushGameHistory({
            game: "ttt",
            matchId: p.matchId || curMatchId,
            opponentId: fromId,
            opponentName: fromPeer.display_name,
            outcome: "win",
            detail: "Opponent left",
          });
          onHistory?.();
          void sendGameMsg(fromId, {
            game: "ttt",
            payload: { type: "result", matchId: p.matchId || curMatchId, winnerId: myId },
          });
        }
      }
      return true;
    };
    return () => { dispatchRef.current = null; };
  }, [peers, myId, inboundInvite, dispatchRef, sendGameMsg, onHistory]);

  function recordTttHistory(outcome: "win" | "lose" | "draw", detail?: string) {
    if (!opponent || !matchId) return;
    pushGameHistory({
      game: "ttt",
      matchId,
      opponentId: opponent.user_id,
      opponentName: opponent.display_name,
      outcome,
      detail,
    });
    onHistory?.();
  }

  function startLocalGame() {
    setMode("local");
    setState(newTttState());
    setMpPhase("idle");
    setOpponent(null);
    setInboundInvite(null);
    setTttSession(null);
  }

  function handleInvite(peer: Peer) {
    setPickerOpen(false);
    const mid = `ttt-${randomHexToken(12)}`;
    setMatchId(mid);
    setOpponent(peer);
    setMyRole("X");
    setMpPhase("inviting");
    setMode("lan");
    setState(newTttState());
    setSeq(0);
    setInboundInvite(null);
    sendGameMsg(peer.user_id, {
      game: "ttt",
      payload: { type: "invite", matchId: mid, fromName: myName },
    }).catch(() => setMpError("Failed to send invite."));
  }

  function acceptInvite() {
    if (!inboundInvite) return;
    setInboundInvite(null);
    setMpPhase("playing");
    setMode("lan");
    setState(newTttState());
    setSeq(0);
    sendMsg({ type: "accept", matchId });
  }

  function declineInvite() {
    if (!inboundInvite) return;
    sendMsg({ type: "decline", matchId });
    setInboundInvite(null);
    setMpPhase("idle");
    setOpponent(null);
    setTttSession(null);
  }

  function resetTttLanLocal() {
    setMpPhase("idle");
    setOpponent(null);
    setInboundInvite(null);
    setMatchId("");
    setMode("local");
    setState(newTttState());
    setSeq(0);
    setMpError("");
    setTttSession(null);
  }

  async function handleTttBack() {
    await leaveLanMatch({
      mode,
      mpPhase,
      matchId,
      opponentId: opponent?.user_id || inboundInvite?.from.user_id,
      game: "ttt",
      sendGameMsg,
    });
    resetTttLanLocal();
    onBack();
  }

  async function cancelOutgoingInvite() {
    if (mpPhase !== "inviting" || !opponent || !matchId) return;
    await leaveLanMatch({
      mode: "lan",
      mpPhase: "inviting",
      matchId,
      opponentId: opponent.user_id,
      game: "ttt",
      sendGameMsg,
    });
    resetTttLanLocal();
  }

  async function publishTttResult(next: TttState) {
    if (mode !== "lan" || !opponent || !matchId) return;
    if (next.winner === null) return;
    const winnerId =
      next.winner === "draw" ? null : next.winner === myRole ? myId : opponent.user_id;
    recordTttHistory(winnerId === null ? "draw" : winnerId === myId ? "win" : "lose");
    await sendMsg({ type: "result", matchId, winnerId });
  }

  async function handleCellClick(index: number) {
    if (mode === "local") {
      setState((prev) => tttMove(prev, index) ?? prev);
      return;
    }
    // LAN: only move on my turn
    if (mpPhase !== "playing") return;
    if (state.turn !== myRole) return;
    const next = tttMove(state, index);
    if (!next) return;
    setState(next);
    const newSeq = seq + 1;
    setSeq(newSeq);
    if (next.winner !== null || next.board.every((c) => c !== null)) setMpPhase("done");
    await sendMsg({ type: "move", matchId, index, boardAfter: next.board });
    if (next.winner !== null) await publishTttResult(next);
  }

  async function handleRematch() {
    setState(newTttState());
    setSeq(0);
    if (mode === "lan") {
      setMpPhase("playing");
      const nextRole: TttLanRole = myRole === "X" ? "O" : "X";
      setMyRole(nextRole);
      await sendMsg({ type: "rematch", matchId, senderRole: nextRole });
    }
  }

  const canMove = mode === "local" || (mpPhase === "playing" && state.turn === myRole);
  const [resultDismissed, setResultDismissed] = useState(false);
  const tttOver = state.winner !== null || (mode === "lan" && mpPhase === "done");
  useEffect(() => {
    if (!tttOver) setResultDismissed(false);
  }, [tttOver]);

  const tttOutcome: GameOutcome =
    state.winner === "draw"
      ? "draw"
      : state.winner
        ? mode === "local"
          ? "win"
          : state.winner === myRole
            ? "win"
            : "lose"
        : "win"; // opponent resigned

  const tttTitle =
    state.winner === "draw"
      ? "Draw!"
      : state.winner
        ? mode === "local"
          ? `${state.winner} Wins!!`
          : state.winner === myRole
            ? "You Won!!"
            : "You Lost"
        : "You Won!!";

  const statusLabel = () => {
    if (state.winner === "draw") return "Draw!";
    if (state.winner) return mode === "local" ? `${state.winner} wins!` : (state.winner === myRole ? "You win!" : "You lose!");
    if (mode === "lan") {
      if (mpPhase === "inviting") return `Waiting for ${opponent?.display_name}…`;
      if (mpPhase === "invited") return `${opponent?.display_name} invited you`;
      if (mpPhase === "playing") return state.turn === myRole ? "Your turn" : `${opponent?.display_name}'s turn`;
    }
    return `${state.turn}'s turn`;
  };

  const COLORS = { X: "primary.main", O: "error.main" };

  return (
    <Box sx={{ p: 3 }}>
      <BackBar onBack={() => void handleTttBack()} title="Tic-Tac-Toe" />

      {/* Inbound invite dialog */}
      <Dialog open={!!inboundInvite}>
        <DialogTitle>Game invite</DialogTitle>
        <DialogContent>
          <Typography>{inboundInvite?.from.display_name} invited you to Tic-Tac-Toe.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={declineInvite}>Decline</Button>
          <Button variant="contained" onClick={acceptInvite}>Accept</Button>
        </DialogActions>
      </Dialog>

      <PeerPickerDialog
        open={pickerOpen}
        peers={peers.filter((p) => p.user_id !== myId && peerHasLanIp(p))}
        title="Invite to Tic-Tac-Toe"
        onPick={handleInvite}
        onClose={() => setPickerOpen(false)}
      />

      <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
        <Button variant={mode === "local" ? "contained" : "outlined"} size="small" onClick={startLocalGame}>
          Local 2P
        </Button>
        <Button variant="outlined" size="small" onClick={() => setPickerOpen(true)}>
          LAN invite…
        </Button>
        {mpPhase === "inviting" && (
          <Button size="small" color="warning" onClick={() => void cancelOutgoingInvite()}>
            Cancel invite
          </Button>
        )}
        {mode === "lan" && opponent && (
          <Chip size="small" label={`vs ${opponent.display_name} (you=${myRole})`} color="primary" />
        )}
      </Stack>

      {mpError && <Alert severity="warning" sx={{ mb: 1 }} onClose={() => setMpError("")}>{mpError}</Alert>}

      <Box sx={{ mb: 2, maxWidth: 360 }}>
        <TurnBanner
          yourTurn={!tttOver && canMove}
          label={statusLabel()}
          hint={
            !tttOver && canMove
              ? mode === "lan"
                ? `You are ${myRole} — tap a square`
                : `Tap a square for ${state.turn}`
              : !tttOver && mode === "lan" && mpPhase === "playing"
                ? "Waiting for opponent…"
                : undefined
          }
          tone={
            tttOver
              ? "neutral"
              : canMove
                ? "success"
                : "neutral"
          }
        />
      </Box>

      {/* Board */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 80px)",
          gridTemplateRows: "repeat(3, 80px)",
          gap: "4px",
          width: "fit-content",
        }}
      >
        {state.board.map((cell, i) => {
          const isWin = state.winLine?.includes(i);
          return (
            <Box
              key={i}
              onClick={() => handleCellClick(i)}
              sx={{
                width: 80,
                height: 80,
                border: "2px solid",
                borderColor: isWin ? "success.main" : "divider",
                borderRadius: 2,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: canMove && !cell && !state.winner ? "pointer" : "default",
                bgcolor: isWin ? "success.light" : "background.paper",
                transition: "background 0.15s",
                "&:hover": canMove && !cell && !state.winner ? { bgcolor: "action.hover" } : {},
              }}
            >
              {cell && (
                <Typography
                  sx={{ fontSize: 40, fontWeight: 800, color: COLORS[cell] }}
                >
                  {cell}
                </Typography>
              )}
            </Box>
          );
        })}
      </Box>

      {(state.winner !== null || (mode === "lan" && mpPhase === "done")) && !peerLeft && (
        <Button variant="contained" sx={{ mt: 2 }} onClick={handleRematch}>
          {mode === "lan" ? "Rematch" : "Play again"}
        </Button>
      )}

      <GameOverDialog
        open={tttOver && !resultDismissed}
        outcome={tttOutcome}
        title={tttTitle}
        scoreText={
          state.winner === "draw"
            ? "Tie game"
            : state.winner
              ? `Winner: ${state.winner}`
              : "Opponent left"
        }
        detail={mode === "lan" && opponent ? `vs ${opponent.display_name}` : "Local 2P"}
        rematchLabel={mode === "lan" ? "Rematch" : "Play again"}
        onClose={() => setResultDismissed(true)}
        onRematch={
          peerLeft
            ? undefined
            : () => {
                setResultDismissed(false);
                void handleRematch();
              }
        }
        onLeave={() => void handleTttBack()}
      />
    </Box>
  );
}

// ─── Rock Paper Scissors ──────────────────────────────────────────────────────

const CHOICE_EMOJI: Record<RpsChoice, string> = { rock: "✊", paper: "✋", scissors: "✌️" };

function RockPaperScissors({
  onBack, peers, myId, myName, sendGameMsg, dispatchRef, pendingInvite, onPendingConsumed, onHistory, replayLanMoves,
}: {
  onBack: () => void;
  peers: Peer[];
  myId: string;
  myName: string;
  sendGameMsg: GameSendFn;
  dispatchRef: React.MutableRefObject<GameDispatchFn | null>;
  pendingInvite?: PendingGameInvite | null;
  onPendingConsumed?: () => void;
  onHistory?: () => void;
  replayLanMoves?: GameReplayFn;
}) {
  const [mode, setMode] = useState<"local" | "lan">("local");
  const [format, setFormat] = useState<MatchFormat>(3);
  const [state, setState] = useState<RpsState>(() => newRpsState(3));
  const [localP1Choice, setLocalP1Choice] = useState<RpsChoice | null>(null);
  const [localP2Choice, setLocalP2Choice] = useState<RpsChoice | null>(null);
  const [localRevealed, setLocalRevealed] = useState(false);

  // LAN state
  const [mpPhase, setMpPhase] = useState<MpPhase>("idle");
  const [opponent, setOpponent] = useState<Peer | null>(null);
  const [matchId, setMatchId] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [inboundInvite, setInboundInvite] = useState<{ from: Peer; matchId: string; format: MatchFormat } | null>(null);
  const [myChoice, setMyChoice] = useState<RpsChoice | null>(null);
  const [theyCommitted, setTheyCommitted] = useState(false);
  const [theirReveal, setTheirReveal] = useState<RpsChoice | null>(null);
  const [mpError, setMpError] = useState("");
  const [peerLeft, setPeerLeft] = useState(false);
  const pendingConsumed = useRef(false);
  const restored = useRef(false);
  const replayed = useRef(false);
  const [resultDismissed, setResultDismissed] = useState(false);
  const revealedRoundRef = useRef(-1);

  const roundNum = state.rounds.length;
  const mpPhaseRef = useRef<MpPhase>(mpPhase);
  const matchIdRef = useRef(matchId);
  const roundNumRef = useRef(roundNum);
  const formatRef = useRef(format);
  const liveMoveGenRef = useRef(0);
  mpPhaseRef.current = mpPhase;
  matchIdRef.current = matchId;
  roundNumRef.current = roundNum;
  formatRef.current = format;
  const rpsOver = state.phase === "done" || (mode === "lan" && mpPhase === "done");
  useEffect(() => {
    if (!rpsOver) setResultDismissed(false);
  }, [rpsOver]);

  useEffect(() => {
    if (restored.current || pendingInvite) return;
    const s = getRpsSession();
    if (!s) return;
    restored.current = true;
    setMode("lan");
    setMpPhase(s.mpPhase);
    setMatchId(s.matchId);
    setFormat(s.format);
    setState(s.state);
    setMyChoice(s.myChoice);
    setTheyCommitted(s.theyCommitted);
    setTheirReveal(s.theirReveal);
    setMpError(s.mpError);
    const peer = peerFromSession(peers, s.opponentId, s.opponentName);
    setOpponent(peer);
    if (s.inboundInvite || s.mpPhase === "invited") {
      setInboundInvite({
        from: peer,
        matchId: s.inboundInvite?.matchId || s.matchId,
        format: s.inboundInvite?.format || s.format,
      });
    }
  }, [peers, pendingInvite]);

  // Replay commit/reveal history so reopen after leave does not stick mid-round.
  useEffect(() => {
    if (!replayLanMoves || !opponent || !matchId || mode !== "lan") return;
    if (mpPhase !== "playing" && mpPhase !== "done") return;
    if (replayed.current) return;
    replayed.current = true;
    const startGen = liveMoveGenRef.current;
    let cancel = false;
    void (async () => {
      try {
        const msgs = await replayLanMoves(opponent.user_id, matchId);
        if (cancel || liveMoveGenRef.current !== startGen || !msgs.length) return;
        let fmt = format;
        let phase: MpPhase = "playing";
        let myReveals = new Map<number, RpsChoice>();
        let theirReveals = new Map<number, RpsChoice>();
        let theirCommits = new Set<number>();
        for (const { senderId, msg } of msgs) {
          if (msg.game !== "rps") continue;
          const p = msg.payload as RpsMsg;
          if (p.type === "invite") {
            fmt = p.format;
          }
          if (p.type === "accept") phase = "playing";
          if (p.type === "rematch") {
            fmt = p.format;
            phase = "playing";
            myReveals = new Map();
            theirReveals = new Map();
            theirCommits = new Set();
          }
          if (p.type === "commit" && senderId !== myId) {
            theirCommits.add(p.round);
          }
          if (p.type === "reveal") {
            if (senderId === myId) myReveals.set(p.round, p.choice);
            else {
              theirCommits.add(p.round);
              theirReveals.set(p.round, p.choice);
            }
          }
          if (p.type === "result" || p.type === "resign") phase = "done";
        }
        let board = newRpsState(fmt);
        let r = 0;
        while (board.phase !== "done" && myReveals.has(r) && theirReveals.has(r)) {
          board = rpsResolveRound(board, myReveals.get(r)!, theirReveals.get(r)!);
          r += 1;
        }
        if (board.phase === "done") phase = "done";
        const curRound = board.rounds.length;
        const replayedMyChoice = myReveals.get(curRound) ?? null;
        const peerCommitted = theirCommits.has(curRound) || theirReveals.has(curRound);
        const peerReveal = theirReveals.get(curRound) ?? null;
        if (cancel || liveMoveGenRef.current !== startGen) return;
        setFormat(fmt);
        setState(board);
        setMpPhase(phase);
        setMyChoice(replayedMyChoice);
        if (replayedMyChoice) revealedRoundRef.current = curRound;
        setTheyCommitted(peerCommitted);
        setTheirReveal(peerReveal);
      } catch {
        /* keep restored session */
      }
    })();
    return () => {
      cancel = true;
    };
  }, [replayLanMoves, opponent, matchId, mode, mpPhase, format, myId]);

  useEffect(() => {
    if (mode !== "lan") return;
    if (mpPhase === "idle" || !opponent) {
      setRpsSession(null);
      return;
    }
    setRpsSession({
      mode: "lan",
      mpPhase,
      opponentId: opponent.user_id,
      opponentName: opponent.display_name,
      matchId,
      format,
      state,
      myChoice,
      theyCommitted,
      theirReveal,
      inboundInvite: inboundInvite
        ? { fromId: inboundInvite.from.user_id, matchId: inboundInvite.matchId, format: inboundInvite.format }
        : null,
      mpError,
    });
  }, [mode, mpPhase, opponent, matchId, format, state, myChoice, theyCommitted, theirReveal, inboundInvite, mpError]);

  useEffect(() => {
    if (!pendingInvite || pendingInvite.game !== "rps" || pendingConsumed.current) return;
    const fromPeer = peers.find((p) => p.user_id === pendingInvite.fromId);
    if (!fromPeer) return;
    pendingConsumed.current = true;
    if (pendingInvite.openOnly) {
      const s = getRpsSession();
      const fmt = (pendingInvite.format || s?.format || 3) as MatchFormat;
      setFormat(fmt);
      setOpponent(fromPeer);
      setMatchId(pendingInvite.matchId);
      setMode("lan");
      if (s && s.matchId === pendingInvite.matchId) {
        setMpPhase(s.mpPhase === "idle" ? "playing" : s.mpPhase);
        setState(s.state);
        setMyChoice(s.myChoice);
        setTheyCommitted(s.theyCommitted);
        setTheirReveal(s.theirReveal);
        setMpError(s.mpError);
      } else {
        setMpPhase("playing");
        setState(newRpsState(fmt));
        setMyChoice(null);
        setTheyCommitted(false);
        setTheirReveal(null);
      }
      restored.current = true;
      onPendingConsumed?.();
      return;
    }
    const fmt = (pendingInvite.format || 3) as MatchFormat;
    setFormat(fmt);
    setOpponent(fromPeer);
    setMatchId(pendingInvite.matchId);
    setMode("lan");
    setMpPhase("playing");
    setState(newRpsState(fmt));
    setMyChoice(null);
    setTheyCommitted(false);
    setTheirReveal(null);
    revealedRoundRef.current = -1;
    if (!pendingInvite.alreadyAccepted) {
      sendGameMsg(fromPeer.user_id, {
        game: "rps",
        payload: { type: "accept", matchId: pendingInvite.matchId },
      }).catch(() => setMpError("Failed to accept invite."));
    }
    onPendingConsumed?.();
  }, [pendingInvite, peers, sendGameMsg, onPendingConsumed]);

  const sendMsg = useCallback(
    async (payload: RpsMsg) => {
      if (!opponent) return;
      await sendGameMsg(opponent.user_id, { game: "rps", payload });
    },
    [opponent, sendGameMsg]
  );

  useEffect(() => {
    dispatchRef.current = (fromId: string, msg: GameMsg) => {
      if (msg.game !== "rps") return false;
      const p = msg.payload as RpsMsg;
      const fromPeer = peers.find((x) => x.user_id === fromId);
      const isSelf = fromId === myId;
      const curPhase = mpPhaseRef.current;
      const curMatchId = matchIdRef.current;
      const curRound = roundNumRef.current;

      if (p.type === "cancel") {
        if (p.matchId && curMatchId && p.matchId !== curMatchId) return true;
        if (curPhase === "inviting" || curPhase === "invited" || inboundInvite) {
          mpPhaseRef.current = "idle";
          setInboundInvite(null);
          setMpPhase("idle");
          setOpponent(null);
          setRpsSession(null);
          if (!isSelf) {
            setMpError(
              `${fromPeer?.display_name || "Peer"} canceled the invite.`
            );
          }
        }
        return true;
      }

      if (!fromPeer) return true;

      if (p.type === "invite") {
        if (curPhase !== "idle") return true;
        mpPhaseRef.current = "invited";
        matchIdRef.current = p.matchId;
        setPeerLeft(false);
        setInboundInvite({ from: fromPeer, matchId: p.matchId, format: p.format });
        setMpPhase("invited");
        setOpponent(fromPeer);
        setMatchId(p.matchId);
      }
      if (p.type === "accept" && curPhase === "inviting") {
        mpPhaseRef.current = "playing";
        setPeerLeft(false);
        setState(newRpsState(formatRef.current));
        setMpPhase("playing");
        setMyChoice(null);
        setTheyCommitted(false);
        setTheirReveal(null);
        revealedRoundRef.current = -1;
        setMpError("");
      }
      if (p.type === "decline" && curPhase === "inviting") {
        mpPhaseRef.current = "idle";
        setMpPhase("idle");
        setMpError(`${fromPeer.display_name} declined.`);
        setOpponent(null);
        setRpsSession(null);
      }
      if (
        p.type === "commit" &&
        (curPhase === "playing" || curPhase === "done") &&
        p.matchId === curMatchId &&
        p.round >= curRound
      ) {
        liveMoveGenRef.current += 1;
        setTheyCommitted(true);
      }
      if (
        p.type === "reveal" &&
        (curPhase === "playing" || curPhase === "done") &&
        p.matchId === curMatchId &&
        p.round >= curRound
      ) {
        liveMoveGenRef.current += 1;
        setTheyCommitted(true);
        setTheirReveal(p.choice);
      }
      if (p.type === "result" && p.matchId === curMatchId) {
        mpPhaseRef.current = "done";
        setMpPhase("done");
      }
      if (p.type === "rematch" && (curPhase === "done" || curPhase === "playing") && p.matchId === curMatchId) {
        liveMoveGenRef.current += 1;
        mpPhaseRef.current = "playing";
        formatRef.current = p.format;
        roundNumRef.current = 0;
        setPeerLeft(false);
        setState(newRpsState(p.format));
        setFormat(p.format);
        setMpPhase("playing");
        setMyChoice(null);
        setTheyCommitted(false);
        setTheirReveal(null);
        revealedRoundRef.current = -1;
      }
      if (p.type === "resign") {
        const wasPlaying = curPhase === "playing";
        mpPhaseRef.current = "done";
        setPeerLeft(true);
        setMpPhase("done");
        setMpError(`${fromPeer.display_name} left the game.`);
        if (wasPlaying) {
          pushGameHistory({
            game: "rps",
            matchId: p.matchId || curMatchId,
            opponentId: fromId,
            opponentName: fromPeer.display_name,
            outcome: "win",
            detail: "Opponent left",
          });
          onHistory?.();
        }
      }
      return true;
    };
    return () => { dispatchRef.current = null; };
  }, [peers, myId, inboundInvite, dispatchRef, onHistory]);

  // Reveal our choice only once both players have committed for this round.
  useEffect(() => {
    if (mode !== "lan" || mpPhase !== "playing") return;
    if (!myChoice || !theyCommitted) return;
    if (revealedRoundRef.current === roundNum) return;
    revealedRoundRef.current = roundNum;
    void sendMsg({ type: "reveal", matchId, round: roundNum, choice: myChoice });
  }, [mode, mpPhase, myChoice, theyCommitted, roundNum, matchId, sendMsg]);

  // When both LAN choices are known, resolve the round
  useEffect(() => {
    if (mode !== "lan" || mpPhase !== "playing") return;
    if (!myChoice || !theirReveal) return;
    const next = rpsResolveRound(state, myChoice, theirReveal);
    setState(next);
    setMyChoice(null);
    setTheyCommitted(false);
    setTheirReveal(null);
    if (next.phase === "done") {
      setMpPhase("done");
      if (mode === "lan" && opponent && matchId) {
        const w = rpsMatchWinner(next);
        const winnerId = w === "me" ? myId : w === "them" ? opponent.user_id : null;
        pushGameHistory({
          game: "rps",
          matchId,
          opponentId: opponent.user_id,
          opponentName: opponent.display_name,
          outcome: winnerId === null ? "draw" : winnerId === myId ? "win" : "lose",
          detail: `Best of ${format}`,
        });
        onHistory?.();
        void sendMsg({ type: "result", matchId, winnerId });
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myChoice, theirReveal]);

  async function lanChoose(choice: RpsChoice) {
    if (mpPhase !== "playing" || myChoice) return;
    setMyChoice(choice);
    // Commit first without revealing; reveal is sent automatically once both commit.
    await sendMsg({ type: "commit", matchId, round: roundNum });
  }

  function handleInvite(peer: Peer) {
    setPickerOpen(false);
    const mid = `rps-${randomHexToken(12)}`;
    setMatchId(mid);
    setOpponent(peer);
    setMpPhase("inviting");
    setMode("lan");
    setState(newRpsState(format));
    setMyChoice(null);
    setTheyCommitted(false);
    setTheirReveal(null);
    setInboundInvite(null);
    sendGameMsg(peer.user_id, {
      game: "rps",
      payload: { type: "invite", matchId: mid, fromName: myName, format },
    }).catch(() => setMpError("Failed to send invite."));
  }

  function acceptInvite() {
    if (!inboundInvite) return;
    setFormat(inboundInvite.format);
    setState(newRpsState(inboundInvite.format));
    setInboundInvite(null);
    setMpPhase("playing");
    setMode("lan");
    setMyChoice(null);
    setTheyCommitted(false);
    setTheirReveal(null);
    sendMsg({ type: "accept", matchId });
  }

  function declineInvite() {
    if (!inboundInvite) return;
    sendMsg({ type: "decline", matchId });
    setInboundInvite(null);
    setMpPhase("idle");
    setOpponent(null);
    setRpsSession(null);
  }

  function resetRpsLanLocal() {
    setMpPhase("idle");
    setOpponent(null);
    setInboundInvite(null);
    setMatchId("");
    setMode("local");
    setState(newRpsState(format));
    setMyChoice(null);
    setTheyCommitted(false);
    setTheirReveal(null);
    setMpError("");
    setRpsSession(null);
  }

  async function handleRpsBack() {
    await leaveLanMatch({
      mode,
      mpPhase,
      matchId,
      opponentId: opponent?.user_id || inboundInvite?.from.user_id,
      game: "rps",
      sendGameMsg,
    });
    resetRpsLanLocal();
    onBack();
  }

  async function cancelOutgoingRpsInvite() {
    if (mpPhase !== "inviting" || !opponent || !matchId) return;
    await leaveLanMatch({
      mode: "lan",
      mpPhase: "inviting",
      matchId,
      opponentId: opponent.user_id,
      game: "rps",
      sendGameMsg,
    });
    resetRpsLanLocal();
  }

  async function rematch() {
    setState(newRpsState(format));
    setMyChoice(null);
    setTheyCommitted(false);
    setTheirReveal(null);
    revealedRoundRef.current = -1;
    setLocalP1Choice(null);
    setLocalP2Choice(null);
    setLocalRevealed(false);
    if (mode === "lan") {
      setMpPhase("playing");
      await sendMsg({ type: "rematch", matchId, format });
    }
  }

  // Local two-player logic
  function localChooseP1(c: RpsChoice) { if (!localP1Choice) setLocalP1Choice(c); }
  function localChooseP2(c: RpsChoice) { if (!localP2Choice) setLocalP2Choice(c); }
  function localReveal() {
    if (!localP1Choice || !localP2Choice) return;
    setLocalRevealed(true);
    const next = rpsResolveRound(state, localP1Choice, localP2Choice);
    setState(next);
  }
  function localNext() {
    setLocalP1Choice(null);
    setLocalP2Choice(null);
    setLocalRevealed(false);
  }
  function startLocalGame() {
    setMode("local");
    setState(newRpsState(format));
    setLocalP1Choice(null);
    setLocalP2Choice(null);
    setLocalRevealed(false);
    setMpPhase("idle");
    setOpponent(null);
    setInboundInvite(null);
    setRpsSession(null);
  }

  const winnerLabel = () => {
    const w = rpsMatchWinner(state);
    if (!w) return null;
    if (w === "draw") return "It's a draw!";
    if (mode === "local") {
      return w === "me" ? "Player 1 wins the match!" : "Player 2 wins the match!";
    }
    return w === "me" ? "You win the match!" : `${opponent?.display_name || "Opponent"} wins the match!`;
  };

  return (
    <Box sx={{ p: 3 }}>
      <BackBar onBack={() => void handleRpsBack()} title="Rock Paper Scissors" />

      <Dialog open={!!inboundInvite}>
        <DialogTitle>Game invite</DialogTitle>
        <DialogContent>
          <Typography>
            {inboundInvite?.from.display_name} invited you to Rock Paper Scissors (best of {inboundInvite?.format}).
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={declineInvite}>Decline</Button>
          <Button variant="contained" onClick={acceptInvite}>Accept</Button>
        </DialogActions>
      </Dialog>

      <PeerPickerDialog
        open={pickerOpen}
        peers={peers.filter((p) => p.user_id !== myId && peerHasLanIp(p))}
        title="Invite to Rock Paper Scissors"
        onPick={handleInvite}
        onClose={() => setPickerOpen(false)}
      />

      <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
        <Button variant={mode === "local" ? "contained" : "outlined"} size="small" onClick={startLocalGame}>
          Local 2P
        </Button>
        <Button variant="outlined" size="small" onClick={() => setPickerOpen(true)}>
          LAN invite…
        </Button>
        <Select
          size="small"
          value={format}
          onChange={(e) => {
            const nextFmt = Number(e.target.value) as MatchFormat;
            setFormat(nextFmt);
            if (mode === "local") setState(newRpsState(nextFmt));
          }}
          sx={{ minWidth: 110 }}
          disabled={
            mpPhase === "playing" ||
            mpPhase === "inviting" ||
            (mode === "local" &&
              state.phase !== "done" &&
              (state.rounds.length > 0 || localP1Choice !== null || localP2Choice !== null))
          }
        >
          <MenuItem value={1}>Single round</MenuItem>
          <MenuItem value={3}>Best of 3</MenuItem>
          <MenuItem value={5}>Best of 5</MenuItem>
        </Select>
        {mpPhase === "inviting" && (
          <Button size="small" color="warning" onClick={() => void cancelOutgoingRpsInvite()}>
            Cancel invite
          </Button>
        )}
        {mode === "lan" && opponent && (
          <Chip size="small" label={`vs ${opponent.display_name}`} color="primary" />
        )}
      </Stack>

      {mpError && <Alert severity="warning" sx={{ mb: 1 }} onClose={() => setMpError("")}>{mpError}</Alert>}

      {mode === "lan" && mpPhase === "inviting" && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Waiting for {opponent?.display_name || "peer"} to join…
        </Alert>
      )}

      {/* Score bar */}
      <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 2 }}>
        <Typography fontWeight={700}>{mode === "local" ? "P1" : "You"}: {state.myScore}</Typography>
        <Typography color="text.secondary">–</Typography>
        <Typography fontWeight={700}>{mode === "local" ? "P2" : (opponent?.display_name ?? "Them")}: {state.theirScore}</Typography>
        <Typography variant="caption" color="text.secondary">
          Round {state.rounds.length + 1} of {format}
        </Typography>
      </Stack>

      {/* LAN multiplayer UI */}
      {mode === "lan" && mpPhase === "playing" && (
        <Stack spacing={2}>
          <Box sx={{ maxWidth: 420 }}>
            <TurnBanner
              yourTurn={!myChoice}
              label={
                !myChoice
                  ? theyCommitted
                    ? `Your turn — ${opponent?.display_name || "Peer"} has chosen!`
                    : "Your turn — pick Rock, Paper, or Scissors"
                  : `Waiting for ${opponent?.display_name || "peer"}…`
              }
              hint={myChoice ? `You picked ${CHOICE_EMOJI[myChoice]}` : `Round ${state.rounds.length + 1} of ${format}`}
            />
          </Box>
          {!myChoice && (
            <Stack direction="row" spacing={1}>
              {(["rock", "paper", "scissors"] as RpsChoice[]).map((c) => (
                <Button key={c} variant="outlined" onClick={() => lanChoose(c)} sx={{ fontSize: 28, p: 1.5 }}>
                  {CHOICE_EMOJI[c]}
                </Button>
              ))}
            </Stack>
          )}
        </Stack>
      )}

      {/* Local 2P UI */}
      {mode === "local" && state.phase === "choosing" && (
        <Stack spacing={2}>
          <Typography variant="subtitle2">Player 1 — choose (Player 2 look away)</Typography>
          <Stack direction="row" spacing={1}>
            {(["rock", "paper", "scissors"] as RpsChoice[]).map((c) => (
              <Button key={c} variant={localP1Choice === c ? "contained" : "outlined"} onClick={() => localChooseP1(c)} sx={{ fontSize: 28, p: 1.5 }}>
                {CHOICE_EMOJI[c]}
              </Button>
            ))}
          </Stack>
          {localP1Choice && (
            <>
              <Typography variant="subtitle2">Player 2 — choose</Typography>
              <Stack direction="row" spacing={1}>
                {(["rock", "paper", "scissors"] as RpsChoice[]).map((c) => (
                  <Button key={c} variant={localP2Choice === c ? "contained" : "outlined"} onClick={() => localChooseP2(c)} sx={{ fontSize: 28, p: 1.5 }}>
                    {CHOICE_EMOJI[c]}
                  </Button>
                ))}
              </Stack>
            </>
          )}
          {localP1Choice && localP2Choice && !localRevealed && (
            <Button variant="contained" onClick={localReveal}>Reveal!</Button>
          )}
        </Stack>
      )}

      {/* Round history */}
      {state.rounds.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Round history</Typography>
          <Stack spacing={0.5}>
            {state.rounds.map((r, i) => (
              <Stack key={i} direction="row" spacing={1} alignItems="center">
                <Typography variant="caption" color="text.secondary" sx={{ width: 60 }}>
                  Round {i + 1}
                </Typography>
                <Typography>{CHOICE_EMOJI[r.myChoice]}</Typography>
                <Typography color="text.secondary">vs</Typography>
                <Typography>{CHOICE_EMOJI[r.theirChoice]}</Typography>
                <Chip
                  size="small"
                  label={r.result === "win" ? (mode === "local" ? "P1 wins" : "You win") : r.result === "lose" ? (mode === "local" ? "P2 wins" : "They win") : "Draw"}
                  color={r.result === "win" ? "success" : r.result === "lose" ? "error" : "default"}
                />
              </Stack>
            ))}
          </Stack>
        </Box>
      )}

      {/* Match done */}
      {(state.phase === "done" || (mode === "lan" && mpPhase === "done")) && (
        <Box sx={{ mt: 2 }}>
          {winnerLabel() && (
            <Alert severity={state.myScore > state.theirScore ? "success" : state.myScore === state.theirScore ? "info" : "error"}>
              {winnerLabel()}
            </Alert>
          )}
          <Button variant="contained" sx={{ mt: 1 }} onClick={rematch}>
            {mode === "lan" ? "Rematch" : "Play again"}
          </Button>
        </Box>
      )}

      {mode === "local" && localRevealed && state.phase === "choosing" && !winnerLabel() && (
        <Button variant="outlined" sx={{ mt: 1 }} onClick={localNext}>Next round</Button>
      )}

      <GameOverDialog
        open={rpsOver && !resultDismissed}
        outcome={
          state.myScore > state.theirScore
            ? "win"
            : state.myScore < state.theirScore
              ? "lose"
              : state.phase === "done"
                ? "draw"
                : "win"
        }
        title={
          state.myScore > state.theirScore
            ? mode === "local"
              ? "Player 1 Won!!"
              : "You Won!!"
            : state.myScore < state.theirScore
              ? mode === "local"
                ? "Player 2 Won!!"
                : "You Lost"
              : state.phase === "done"
                ? "Draw!"
                : "You Won!!"
        }
        scoreText={`${mode === "local" ? "P1" : "You"} ${state.myScore} – ${state.theirScore} ${mode === "local" ? "P2" : opponent?.display_name || "Them"}`}
        detail={peerLeft ? `${opponent?.display_name || "Opponent"} left` : `Best of ${format}`}
        rematchLabel={mode === "lan" ? "Rematch" : "Play again"}
        onClose={() => setResultDismissed(true)}
        onRematch={
          peerLeft
            ? undefined
            : () => {
                setResultDismissed(false);
                void rematch();
              }
        }
        onLeave={() => void handleRpsBack()}
      />
    </Box>
  );
}

// ─── Dots and Boxes ───────────────────────────────────────────────────────────

const PRESET_SIZES: { label: string; rows: number; cols: number }[] = [
  { label: "Small (3×3)", rows: 3, cols: 3 },
  { label: "Medium (4×4)", rows: 4, cols: 4 },
  { label: "Large (5×5)", rows: 5, cols: 5 },
];

function DotsAndBoxes({
  onBack, peers, myId, myName, sendGameMsg, dispatchRef, pendingInvite, onPendingConsumed, onHistory, replayLanMoves,
}: {
  onBack: () => void;
  peers: Peer[];
  myId: string;
  myName: string;
  sendGameMsg: GameSendFn;
  dispatchRef: React.MutableRefObject<GameDispatchFn | null>;
  pendingInvite?: PendingGameInvite | null;
  onPendingConsumed?: () => void;
  onHistory?: () => void;
  replayLanMoves?: GameReplayFn;
}) {
  const [presetIdx, setPresetIdx] = useState(1);
  const preset = PRESET_SIZES[presetIdx];
  const [state, setState] = useState<DabState>(() => newDabState(preset.rows, preset.cols));
  const [mode, setMode] = useState<"local" | "lan">("local");

  // LAN
  const [mpPhase, setMpPhase] = useState<MpPhase>("idle");
  const [opponent, setOpponent] = useState<Peer | null>(null);
  const [myPlayer, setMyPlayer] = useState<"A" | "B">("A");
  const [matchId, setMatchId] = useState("");
  const [seq, setSeq] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [inboundInvite, setInboundInvite] = useState<{ from: Peer; matchId: string; rows: number; cols: number } | null>(null);
  const [mpError, setMpError] = useState("");
  const [resyncTick, setResyncTick] = useState(0);
  const [resultDismissed, setResultDismissed] = useState(false);
  const [peerLeft, setPeerLeft] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const pendingConsumed = useRef(false);
  const restored = useRef(false);
  const replayed = useRef(false);
  const mpPhaseRef = useRef<MpPhase>(mpPhase);
  const matchIdRef = useRef(matchId);
  const myPlayerRef = useRef<"A" | "B">(myPlayer);
  const seqRef = useRef(seq);
  const liveMoveGenRef = useRef(0);
  mpPhaseRef.current = mpPhase;
  matchIdRef.current = matchId;
  myPlayerRef.current = myPlayer;
  seqRef.current = seq;
  const dabOver = state.done || (mode === "lan" && mpPhase === "done");
  useEffect(() => {
    if (!dabOver) setResultDismissed(false);
  }, [dabOver]);

  const sendMsg = useCallback(
    async (payload: DabMsg) => {
      if (!opponent) return;
      await sendGameMsg(opponent.user_id, { game: "dab", payload });
    },
    [opponent, sendGameMsg]
  );

  useEffect(() => {
    if (restored.current || pendingInvite) return;
    const s = getDabSession();
    if (!s) return;
    restored.current = true;
    setMode("lan");
    setMpPhase(s.mpPhase);
    setMatchId(s.matchId);
    setMyPlayer(s.myPlayer);
    setState(s.state);
    setSeq(s.seq);
    setMpError(s.mpError);
    const peer = peerFromSession(peers, s.opponentId, s.opponentName);
    setOpponent(peer);
    if (s.inboundInvite || s.mpPhase === "invited") {
      setInboundInvite({
        from: peer,
        matchId: s.inboundInvite?.matchId || s.matchId,
        rows: s.inboundInvite?.rows || s.rows,
        cols: s.inboundInvite?.cols || s.cols,
      });
    }
  }, [peers, pendingInvite]);

  useEffect(() => {
    if (!replayLanMoves || !opponent || !matchId || mode !== "lan") return;
    if (mpPhase !== "playing" && mpPhase !== "done") return;
    if (replayed.current) return;
    replayed.current = true;
    const startGen = liveMoveGenRef.current;
    let cancel = false;
    void (async () => {
      try {
        const msgs = await replayLanMoves(opponent.user_id, matchId);
        if (cancel || liveMoveGenRef.current !== startGen || !msgs.length) return;
        let board = newDabState(state.rows, state.cols);
        let player: "A" | "B" = myPlayer;
        let phase: MpPhase = "playing";
        let moveSeq = 0;
        for (const { senderId, msg } of msgs) {
          if (msg.game !== "dab") continue;
          const p = msg.payload as DabMsg;
          if (p.type === "invite") {
            board = newDabState(p.rows, p.cols);
            player = senderId === myId ? "A" : "B";
          }
          if (p.type === "accept") phase = "playing";
          if (p.type === "move") {
            const next = dabMove(board, p.edge);
            if (next) {
              board = next;
              moveSeq = p.seq || moveSeq + 1;
              phase = next.done ? "done" : "playing";
            }
          }
          if (p.type === "rematch") {
            board = newDabState(p.rows, p.cols);
            player = player === "A" ? "B" : "A";
            phase = "playing";
            moveSeq = 0;
          }
          if (p.type === "result" || p.type === "resign") phase = "done";
        }
        if (cancel) return;
        stateRef.current = board;
        setState(board);
        setMyPlayer(player);
        setMpPhase(phase);
        setSeq(moveSeq);
        setMpError("");
      } catch {
        /* keep restored */
      }
    })();
    return () => {
      cancel = true;
    };
  }, [replayLanMoves, opponent, matchId, mode, mpPhase, state.rows, state.cols, resyncTick, myPlayer, myId]);

  useEffect(() => {
    if (mode !== "lan") return;
    if (mpPhase === "idle" || !opponent) {
      setDabSession(null);
      return;
    }
    setDabSession({
      mode: "lan",
      mpPhase,
      opponentId: opponent.user_id,
      opponentName: opponent.display_name,
      myPlayer,
      matchId,
      state,
      seq,
      rows: state.rows,
      cols: state.cols,
      inboundInvite: inboundInvite
        ? {
            fromId: inboundInvite.from.user_id,
            matchId: inboundInvite.matchId,
            rows: inboundInvite.rows,
            cols: inboundInvite.cols,
          }
        : null,
      mpError,
    });
  }, [mode, mpPhase, opponent, myPlayer, matchId, state, seq, inboundInvite, mpError]);

  useEffect(() => {
    if (!pendingInvite || pendingInvite.game !== "dab" || pendingConsumed.current) return;
    const fromPeer = peers.find((p) => p.user_id === pendingInvite.fromId);
    if (!fromPeer) return;
    pendingConsumed.current = true;
    if (pendingInvite.openOnly) {
      const s = getDabSession();
      const rows = pendingInvite.rows || s?.rows || 4;
      const cols = pendingInvite.cols || s?.cols || 4;
      setOpponent(fromPeer);
      setMatchId(pendingInvite.matchId);
      setMode("lan");
      if (s && s.matchId === pendingInvite.matchId) {
        setMyPlayer(s.myPlayer);
        setMpPhase(s.mpPhase === "idle" ? "playing" : s.mpPhase);
        setState(s.state);
        setSeq(s.seq);
        setMpError(s.mpError);
      } else {
        setMyPlayer("B");
        setMpPhase("playing");
        setState(newDabState(rows, cols));
        setSeq(0);
      }
      restored.current = true;
      replayed.current = false;
      onPendingConsumed?.();
      return;
    }
    const rows = pendingInvite.rows || 4;
    const cols = pendingInvite.cols || 4;
    setOpponent(fromPeer);
    setMatchId(pendingInvite.matchId);
    setMyPlayer("B");
    setMode("lan");
    setMpPhase("playing");
    setState(newDabState(rows, cols));
    setSeq(0);
    if (!pendingInvite.alreadyAccepted) {
      sendGameMsg(fromPeer.user_id, {
        game: "dab",
        payload: { type: "accept", matchId: pendingInvite.matchId },
      }).catch(() => setMpError("Failed to accept invite."));
    }
    onPendingConsumed?.();
  }, [pendingInvite, peers, sendGameMsg, onPendingConsumed]);

  useEffect(() => {
    dispatchRef.current = (fromId: string, msg: GameMsg) => {
      if (msg.game !== "dab") return false;
      const p = msg.payload as DabMsg;
      const fromPeer = peers.find((x) => x.user_id === fromId);
      const isSelf = fromId === myId;
      const curPhase = mpPhaseRef.current;
      const curMatchId = matchIdRef.current;
      const curPlayer = myPlayerRef.current;

      if (p.type === "cancel") {
        if (p.matchId && curMatchId && p.matchId !== curMatchId) return true;
        if (curPhase === "inviting" || curPhase === "invited" || inboundInvite) {
          mpPhaseRef.current = "idle";
          setInboundInvite(null);
          setMpPhase("idle");
          setOpponent(null);
          setDabSession(null);
          if (!isSelf) {
            setMpError(
              `${fromPeer?.display_name || "Peer"} canceled the invite.`
            );
          }
        }
        return true;
      }

      if (!fromPeer) return true;

      if (p.type === "invite") {
        if (curPhase !== "idle") return true;
        mpPhaseRef.current = "invited";
        matchIdRef.current = p.matchId;
        myPlayerRef.current = "B";
        setPeerLeft(false);
        setInboundInvite({ from: fromPeer, matchId: p.matchId, rows: p.rows, cols: p.cols });
        setMpPhase("invited");
        setOpponent(fromPeer);
        setMatchId(p.matchId);
        setMyPlayer("B");
      }
      if (p.type === "accept" && curPhase === "inviting") {
        mpPhaseRef.current = "playing";
        setPeerLeft(false);
        setMpPhase("playing");
        setMpError("");
      }
      if (p.type === "decline" && curPhase === "inviting") {
        mpPhaseRef.current = "idle";
        setMpPhase("idle");
        setMpError(`${fromPeer.display_name} declined.`);
        setOpponent(null);
        setDabSession(null);
      }
      if (
        p.type === "move" &&
        (curPhase === "playing" || curPhase === "done") &&
        p.matchId === curMatchId
      ) {
        // Seq gap → force a history replay instead of faking the turn (desyncs both sides).
        if (typeof p.seq === "number" && p.seq > seqRef.current + 1) {
          replayed.current = false;
          setResyncTick((n) => n + 1);
          setMpError("Re-syncing board…");
          return true;
        }
        liveMoveGenRef.current += 1;
        const expectedPlayer = curPlayer === "A" ? "B" : "A";
        const prev = stateRef.current;
        if (!prev.done) {
          if (prev.turn !== expectedPlayer) {
            // Out of order without a clean seq — wait for replay.
            replayed.current = false;
            setResyncTick((n) => n + 1);
            return true;
          }
          const next = dabMove(prev, p.edge);
          if (next) {
            stateRef.current = next;
            setState(next);
            if (next.done) {
              mpPhaseRef.current = "done";
              setMpPhase("done");
              const winnerId =
                next.scoreA === next.scoreB
                  ? null
                  : next.scoreA > next.scoreB
                    ? curPlayer === "A"
                      ? myId
                      : fromId
                    : curPlayer === "B"
                      ? myId
                      : fromId;
              pushGameHistory({
                game: "dab",
                matchId: p.matchId,
                opponentId: fromId,
                opponentName: fromPeer.display_name,
                outcome: winnerId === null ? "draw" : winnerId === myId ? "win" : "lose",
                detail: `${next.scoreA}–${next.scoreB}`,
              });
              onHistory?.();
              void sendGameMsg(fromId, {
                game: "dab",
                payload: { type: "result", matchId: p.matchId, winnerId },
              });
            }
          }
        }
        seqRef.current = typeof p.seq === "number" ? p.seq : seqRef.current + 1;
        setSeq(seqRef.current);
      }
      if (p.type === "result" && p.matchId === curMatchId) {
        mpPhaseRef.current = "done";
        setMpPhase("done");
      }
      if (p.type === "rematch" && p.matchId === curMatchId) {
        liveMoveGenRef.current += 1;
        mpPhaseRef.current = "playing";
        seqRef.current = 0;
        const nextPlayer: "A" | "B" = curPlayer === "A" ? "B" : "A";
        myPlayerRef.current = nextPlayer;
        setPeerLeft(false);
        const fresh = newDabState(p.rows, p.cols);
        stateRef.current = fresh;
        setState(fresh);
        setMpPhase("playing");
        setSeq(0);
        setMyPlayer(nextPlayer);
      }
      if (p.type === "resign") {
        const wasPlaying = curPhase === "playing";
        mpPhaseRef.current = "done";
        setPeerLeft(true);
        setMpPhase("done");
        setMpError(`${fromPeer.display_name} left the game.`);
        if (wasPlaying) {
          pushGameHistory({
            game: "dab",
            matchId: p.matchId || curMatchId,
            opponentId: fromId,
            opponentName: fromPeer.display_name,
            outcome: "win",
            detail: "Opponent left",
          });
          onHistory?.();
          void sendGameMsg(fromId, {
            game: "dab",
            payload: { type: "result", matchId: p.matchId || curMatchId, winnerId: myId },
          });
        }
      }
      return true;
    };
    return () => { dispatchRef.current = null; };
  }, [peers, myId, inboundInvite, dispatchRef, sendGameMsg, onHistory]);

  function handleInvite(peer: Peer) {
    setPickerOpen(false);
    const mid = `dab-${randomHexToken(12)}`;
    setMatchId(mid);
    setOpponent(peer);
    setMyPlayer("A");
    setMpPhase("inviting");
    setMode("lan");
    setState(newDabState(preset.rows, preset.cols));
    setSeq(0);
    setInboundInvite(null);
    sendGameMsg(peer.user_id, {
      game: "dab",
      payload: { type: "invite", matchId: mid, fromName: myName, rows: preset.rows, cols: preset.cols },
    }).catch(() => setMpError("Failed to send invite."));
  }

  function acceptInvite() {
    if (!inboundInvite) return;
    setState(newDabState(inboundInvite.rows, inboundInvite.cols));
    setInboundInvite(null);
    setMpPhase("playing");
    setMode("lan");
    setSeq(0);
    sendMsg({ type: "accept", matchId });
  }

  function declineInvite() {
    if (!inboundInvite) return;
    sendMsg({ type: "decline", matchId });
    setInboundInvite(null);
    setMpPhase("idle");
    setOpponent(null);
    setDabSession(null);
  }

  function resetDabLanLocal() {
    setMpPhase("idle");
    setOpponent(null);
    setInboundInvite(null);
    setMatchId("");
    setMode("local");
    setState(newDabState(preset.rows, preset.cols));
    setSeq(0);
    setMpError("");
    setDabSession(null);
  }

  async function handleDabBack() {
    await leaveLanMatch({
      mode,
      mpPhase,
      matchId,
      opponentId: opponent?.user_id || inboundInvite?.from.user_id,
      game: "dab",
      sendGameMsg,
    });
    resetDabLanLocal();
    onBack();
  }

  async function cancelOutgoingDabInvite() {
    if (mpPhase !== "inviting" || !opponent || !matchId) return;
    await leaveLanMatch({
      mode: "lan",
      mpPhase: "inviting",
      matchId,
      opponentId: opponent.user_id,
      game: "dab",
      sendGameMsg,
    });
    resetDabLanLocal();
  }

  async function handleEdgeClick(edge: EdgeId) {
    if (state.done) return;
    if (mode === "lan" && (mpPhase !== "playing" || state.turn !== myPlayer)) return;
    const next = dabMove(state, edge);
    if (!next) return;
    setState(next);
    if (mode === "lan") {
      const newSeq = seq + 1;
      setSeq(newSeq);
      if (next.done) {
        setMpPhase("done");
        const winnerId =
          next.scoreA === next.scoreB
            ? null
            : next.scoreA > next.scoreB
              ? myPlayer === "A"
                ? myId
                : opponent?.user_id ?? null
              : myPlayer === "B"
                ? myId
                : opponent?.user_id ?? null;
        if (opponent) {
          pushGameHistory({
            game: "dab",
            matchId,
            opponentId: opponent.user_id,
            opponentName: opponent.display_name,
            outcome: winnerId === null ? "draw" : winnerId === myId ? "win" : "lose",
            detail: `${next.scoreA}–${next.scoreB}`,
          });
          onHistory?.();
        }
        await sendMsg({ type: "move", matchId, seq: newSeq, edge });
        await sendMsg({ type: "result", matchId, winnerId });
        return;
      }
      await sendMsg({ type: "move", matchId, seq: newSeq, edge });
    }
  }

  async function rematch() {
    setState(newDabState(preset.rows, preset.cols));
    setSeq(0);
    if (mode === "lan") {
      setMpPhase("playing");
      setMyPlayer((pl) => (pl === "A" ? "B" : "A"));
      await sendMsg({ type: "rematch", matchId, rows: preset.rows, cols: preset.cols });
    }
  }

  function startLocalGame() {
    setMode("local");
    setState(newDabState(preset.rows, preset.cols));
    setMpPhase("idle");
    setOpponent(null);
    setInboundInvite(null);
    setDabSession(null);
  }

  const canMove = mode === "local" || (mpPhase === "playing" && state.turn === myPlayer);
  const { rows, cols } = state;
  const DOT = 10;
  const CELL = 72;
  const EDGE_W = 8;

  const playerColor: Record<"A" | "B", string> = { A: "#82A9F8", B: "#F07878" };
  const playerLabel = (p: "A" | "B") => {
    if (mode === "local") return p === "A" ? "Blue" : "Red";
    return p === myPlayer ? "You" : (opponent?.display_name ?? "Them");
  };

  // Render grid using SVG for crispness
  const svgW = cols * CELL + DOT;
  const svgH = rows * CELL + DOT;

  const hEdgeElements = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c < cols; c++) {
      const drawn = state.hEdges[r][c];
      const x = c * CELL + DOT;
      const y = r * CELL + DOT / 2;
      hEdgeElements.push(
        <rect
          key={`h${r}${c}`}
          x={x}
          y={y - EDGE_W / 2}
          width={CELL - DOT}
          height={EDGE_W}
          rx={3}
          fill={drawn ? playerColor["A"] : "transparent"}
          stroke={drawn ? "none" : "transparent"}
          style={{ cursor: canMove && !drawn && !state.done ? "pointer" : "default" }}
          onClick={() => handleEdgeClick({ kind: "h", r, c })}
        >
          {!drawn && <title>Draw edge here</title>}
        </rect>
      );
      // Hit area (wider for easier clicking)
      if (!drawn && canMove && !state.done) {
        hEdgeElements.push(
          <rect
            key={`hh${r}${c}`}
            x={x}
            y={y - 12}
            width={CELL - DOT}
            height={24}
            fill="transparent"
            style={{ cursor: "pointer" }}
            onClick={() => handleEdgeClick({ kind: "h", r, c })}
          />
        );
      }
    }
  }

  const vEdgeElements = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const drawn = state.vEdges[r][c];
      const x = c * CELL + DOT / 2;
      const y = r * CELL + DOT;
      vEdgeElements.push(
        <rect
          key={`v${r}${c}`}
          x={x - EDGE_W / 2}
          y={y}
          width={EDGE_W}
          height={CELL - DOT}
          rx={3}
          fill={drawn ? playerColor["A"] : "transparent"}
          onClick={() => handleEdgeClick({ kind: "v", r, c })}
          style={{ cursor: canMove && !drawn && !state.done ? "pointer" : "default" }}
        />
      );
      if (!drawn && canMove && !state.done) {
        vEdgeElements.push(
          <rect
            key={`vh${r}${c}`}
            x={x - 12}
            y={y}
            width={24}
            height={CELL - DOT}
            fill="transparent"
            style={{ cursor: "pointer" }}
            onClick={() => handleEdgeClick({ kind: "v", r, c })}
          />
        );
      }
    }
  }

  // Colour drawn edges by who drew them (we track owner via boxes, not edges individually)
  // Re-colour: use box ownership to infer edge colour is tricky — simplify: A=blue, B=red for edges
  // We'll colour edges based on current turn when drawn (tracked in state implicitly via box ownership)
  // For simplicity, color all drawn edges with a neutral colour and box fills show ownership.

  return (
    <Box sx={{ p: 3 }}>
      <BackBar onBack={() => void handleDabBack()} title="Dots & Boxes" />

      <Dialog open={!!inboundInvite}>
        <DialogTitle>Game invite</DialogTitle>
        <DialogContent>
          <Typography>
            {inboundInvite?.from.display_name} invited you to Dots & Boxes ({inboundInvite?.rows}×{inboundInvite?.cols}).
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={declineInvite}>Decline</Button>
          <Button variant="contained" onClick={acceptInvite}>Accept</Button>
        </DialogActions>
      </Dialog>

      <PeerPickerDialog
        open={pickerOpen}
        peers={peers.filter((p) => p.user_id !== myId && peerHasLanIp(p))}
        title="Invite to Dots & Boxes"
        onPick={handleInvite}
        onClose={() => setPickerOpen(false)}
      />

      <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
        <Button variant={mode === "local" ? "contained" : "outlined"} size="small" onClick={startLocalGame}>
          Local 2P
        </Button>
        <Button variant="outlined" size="small" onClick={() => setPickerOpen(true)}>
          LAN invite…
        </Button>
        <Select
          size="small"
          value={presetIdx}
          onChange={(e) => {
            const idx = Number(e.target.value);
            setPresetIdx(idx);
            const p = PRESET_SIZES[idx];
            setState(newDabState(p.rows, p.cols));
          }}
          sx={{ minWidth: 140 }}
          disabled={
            mpPhase === "playing" ||
            mpPhase === "inviting" ||
            (mode === "local" &&
              !state.done &&
              (state.hEdges.some((r) => r.some(Boolean)) || state.vEdges.some((r) => r.some(Boolean))))
          }
        >
          {PRESET_SIZES.map((p, i) => (
            <MenuItem key={i} value={i}>{p.label}</MenuItem>
          ))}
        </Select>
        {mpPhase === "inviting" && (
          <Button size="small" color="warning" onClick={() => void cancelOutgoingDabInvite()}>
            Cancel invite
          </Button>
        )}
        {mode === "lan" && opponent && (
          <Chip size="small" label={`vs ${opponent.display_name} (you=${playerLabel(myPlayer)})`} color="primary" />
        )}
      </Stack>

      {mpError && <Alert severity="warning" sx={{ mb: 1 }} onClose={() => setMpError("")}>{mpError}</Alert>}

      {mode === "lan" && mpPhase === "inviting" && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Waiting for {opponent?.display_name || "peer"} to join…
        </Alert>
      )}

      <Stack direction="row" spacing={3} sx={{ mb: 1.5 }}>
        <Typography fontWeight={700} sx={{ color: playerColor.A }}>
          {playerLabel("A")}: {state.scoreA}
        </Typography>
        <Typography fontWeight={700} sx={{ color: playerColor.B }}>
          {playerLabel("B")}: {state.scoreB}
        </Typography>
      </Stack>

      {!dabOver && mpPhase !== "inviting" && (
        <Box sx={{ mb: 2, maxWidth: 400 }}>
          <TurnBanner
            yourTurn={canMove}
            label={
              canMove
                ? mode === "lan"
                  ? "Your turn"
                  : `${playerLabel(state.turn)}'s turn`
                : `${opponent?.display_name || "Opponent"}'s turn`
            }
            hint={canMove ? "Click an edge to draw" : "Waiting for opponent…"}
          />
        </Box>
      )}

      {/* SVG board */}
      <Box sx={{ overflow: "auto" }}>
        <svg width={svgW} height={svgH} style={{ display: "block" }}>
          {/* Box fills */}
          {Array.from({ length: rows }, (_, r) =>
            Array.from({ length: cols }, (_, c) => {
              const owner = state.boxes[r][c];
              if (!owner) return null;
              return (
                <rect
                  key={`b${r}${c}`}
                  x={c * CELL + DOT}
                  y={r * CELL + DOT}
                  width={CELL - DOT}
                  height={CELL - DOT}
                  fill={playerColor[owner]}
                  opacity={0.35}
                />
              );
            })
          )}

          {/* Drawn horizontal edges */}
          {Array.from({ length: rows + 1 }, (_, r) =>
            Array.from({ length: cols }, (_, c) => {
              const drawn = state.hEdges[r][c];
              return drawn ? (
                <line
                  key={`hd${r}${c}`}
                  x1={c * CELL + DOT}
                  y1={r * CELL + DOT / 2}
                  x2={(c + 1) * CELL}
                  y2={r * CELL + DOT / 2}
                  stroke="#aaa"
                  strokeWidth={EDGE_W}
                  strokeLinecap="round"
                />
              ) : null;
            })
          )}
          {/* Drawn vertical edges */}
          {Array.from({ length: rows }, (_, r) =>
            Array.from({ length: cols + 1 }, (_, c) => {
              const drawn = state.vEdges[r][c];
              return drawn ? (
                <line
                  key={`vd${r}${c}`}
                  x1={c * CELL + DOT / 2}
                  y1={r * CELL + DOT}
                  x2={c * CELL + DOT / 2}
                  y2={(r + 1) * CELL}
                  stroke="#aaa"
                  strokeWidth={EDGE_W}
                  strokeLinecap="round"
                />
              ) : null;
            })
          )}

          {/* Clickable edge hit areas */}
          {Array.from({ length: rows + 1 }, (_, r) =>
            Array.from({ length: cols }, (_, c) => {
              if (state.hEdges[r][c]) return null;
              return (
                <rect
                  key={`hclick${r}${c}`}
                  x={c * CELL + DOT}
                  y={r * CELL + DOT / 2 - 10}
                  width={CELL - DOT}
                  height={20}
                  fill={canMove && !state.done ? "rgba(255,255,255,0.05)" : "transparent"}
                  style={{ cursor: canMove && !state.done ? "pointer" : "default" }}
                  onClick={() => handleEdgeClick({ kind: "h", r, c })}
                />
              );
            })
          )}
          {Array.from({ length: rows }, (_, r) =>
            Array.from({ length: cols + 1 }, (_, c) => {
              if (state.vEdges[r][c]) return null;
              return (
                <rect
                  key={`vclick${r}${c}`}
                  x={c * CELL + DOT / 2 - 10}
                  y={r * CELL + DOT}
                  width={20}
                  height={CELL - DOT}
                  fill={canMove && !state.done ? "rgba(255,255,255,0.05)" : "transparent"}
                  style={{ cursor: canMove && !state.done ? "pointer" : "default" }}
                  onClick={() => handleEdgeClick({ kind: "v", r, c })}
                />
              );
            })
          )}

          {/* Dots */}
          {Array.from({ length: rows + 1 }, (_, r) =>
            Array.from({ length: cols + 1 }, (_, c) => (
              <circle
                key={`dot${r}${c}`}
                cx={c * CELL + DOT / 2}
                cy={r * CELL + DOT / 2}
                r={DOT / 2}
                fill="currentColor"
              />
            ))
          )}
        </svg>
      </Box>

      {state.done && (
        <Box sx={{ mt: 2 }}>
          <Alert
            severity={
              state.scoreA > state.scoreB ? (mode === "local" || myPlayer === "A" ? "success" : "error")
              : state.scoreB > state.scoreA ? (mode === "local" || myPlayer === "B" ? "success" : "error")
              : "info"
            }
          >
            {state.scoreA > state.scoreB
              ? `${playerLabel("A")} wins! (${state.scoreA}–${state.scoreB})`
              : state.scoreB > state.scoreA
              ? `${playerLabel("B")} wins! (${state.scoreB}–${state.scoreA})`
              : `Draw! (${state.scoreA}–${state.scoreB})`}
          </Alert>
          {!peerLeft && (
            <Button variant="contained" sx={{ mt: 1 }} onClick={rematch}>
              {mode === "lan" ? "Rematch" : "Play again"}
            </Button>
          )}
        </Box>
      )}

      <GameOverDialog
        open={dabOver && !resultDismissed}
        outcome={
          !state.done
            ? "win"
            : state.scoreA === state.scoreB
              ? "draw"
              : mode === "local"
                ? "win"
                : (state.scoreA > state.scoreB && myPlayer === "A") ||
                    (state.scoreB > state.scoreA && myPlayer === "B")
                  ? "win"
                  : "lose"
        }
        title={
          !state.done
            ? "You Won!!"
            : state.scoreA === state.scoreB
              ? "Draw!"
              : mode === "local"
                ? `${state.scoreA > state.scoreB ? playerLabel("A") : playerLabel("B")} Wins!!`
                : (state.scoreA > state.scoreB && myPlayer === "A") ||
                    (state.scoreB > state.scoreA && myPlayer === "B")
                  ? "You Won!!"
                  : "You Lost"
        }
        scoreText={`${playerLabel("A")} ${state.scoreA} – ${state.scoreB} ${playerLabel("B")}`}
        detail={!state.done || peerLeft ? "Opponent left" : `${rows}×${cols} board`}
        rematchLabel={mode === "lan" ? "Rematch" : "Play again"}
        onClose={() => setResultDismissed(true)}
        onRematch={
          peerLeft
            ? undefined
            : () => {
                setResultDismissed(false);
                void rematch();
              }
        }
        onLeave={() => void handleDabBack()}
      />
    </Box>
  );
}
