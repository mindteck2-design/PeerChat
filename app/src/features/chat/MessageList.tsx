// @ts-nocheck
import { Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import { useIncomingTransfer, useOutgoingTransfer } from "../files/transferProgressStore";
import {
  Avatar, Box, Checkbox, Chip, Fade, Grow, IconButton, InputBase, List,
  Paper, Popover, Stack, Tooltip, Typography,
} from "@mui/material";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineRounded";
import DoneIcon from "@mui/icons-material/DoneRounded";
import DoneAllIcon from "@mui/icons-material/DoneAllRounded";
import ShortcutRoundedIcon from "@mui/icons-material/ShortcutRounded";
import KeyboardArrowDownRoundedIcon from "@mui/icons-material/KeyboardArrowDownRounded";
import OpenInNewIcon from "@mui/icons-material/OpenInNewRounded";
import PushPinIcon from "@mui/icons-material/PushPinRounded";
import ReplyIcon from "@mui/icons-material/ReplyRounded";
import SentimentSatisfiedAltOutlinedIcon from "@mui/icons-material/SentimentSatisfiedAltOutlined";
import { MediaAlbum, isGridMediaName, isImageFileName, type AlbumItem } from "../../MediaAlbum";
import { CircularTransferControl } from "../files/CircularTransferControl";
import { LinkifiedText } from "../../panels";
import { RichCard } from "./RichCard";
import {
  GAME_INVITE_TTL_MS,
  GameInviteCard,
  matchIdOf,
  parseGameMsg,
  resolveGameCardStatus,
} from "../../games/GameInviteCard";
import type { GameMsg, PendingGameInvite } from "../../games/games";
import {
  CalendarShareCard,
  parseCalendarShare,
} from "../calendar/CalendarShareCard";
import { QUICK_REACTIONS, emojiOnlyCount, emojiOnlyFontSize } from "../../emoji";
import { FEATURE_GAMES } from "../../features";
import { messageAttachmentIds } from "../../shared/messageMeta";
import { avatarColor, formatClock, truncate } from "../../shared/format";
import { PeerAvatar } from "../../shared/PeerAvatar";
import { peerApi } from "../../peer";
import type { ChatScreenVm } from "./chatVm";

const MESSAGE_COLLAPSED_MAX_HEIGHT = 120;

/** WhatsApp-style inline expansion for long message text. */
function ExpandableMessageText({
  text,
  bigEmoji = false,
  emojiFontSize = 32,
  trailingMeta,
}: {
  text: string;
  bigEmoji?: boolean;
  emojiFontSize?: number;
  trailingMeta?: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    const measure = () => {
      setCanExpand(content.scrollHeight > MESSAGE_COLLAPSED_MAX_HEIGHT + 2);
    };

    measure();
    // Re-check when wrapping changes because the chat pane or bubble width changes.
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(content);
    return () => observer?.disconnect();
  }, [text]);

  return (
    <Box sx={{ minWidth: 0, display: "flow-root" }}>
      <Box
        sx={{
          maxHeight: !expanded && canExpand && !bigEmoji ? MESSAGE_COLLAPSED_MAX_HEIGHT : "none",
          overflow: !expanded && canExpand && !bigEmoji ? "hidden" : "visible",
        }}
      >
        <Box
          ref={contentRef}
          sx={{
            fontSize: bigEmoji ? emojiFontSize : 14,
            lineHeight: bigEmoji ? 1.15 : 1.35,
            px: 0.25,
            letterSpacing: bigEmoji ? "0.04em" : undefined,
            overflowWrap: "anywhere",
          }}
        >
          <LinkifiedText
            text={text || "…"}
            sx={{
              fontSize: "inherit",
              lineHeight: "inherit",
              letterSpacing: "inherit",
            }}
          />
          {trailingMeta && !canExpand && (
            <Box
              component="span"
              sx={{
                float: "right",
                display: "inline-flex",
                alignItems: "flex-end",
                gap: 0.35,
                ml: 1.25,
                // WhatsApp-style: sit slightly below the text baseline, not mid-line.
                mt: "7px",
                mb: "-1px",
                height: 15,
                verticalAlign: "text-bottom",
                whiteSpace: "nowrap",
                userSelect: "none",
              }}
            >
              {trailingMeta}
            </Box>
          )}
        </Box>
      </Box>
      {canExpand && !bigEmoji && (
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          spacing={1}
          sx={{ mt: 0.35, px: 0.25 }}
        >
          <Typography
            component="button"
            type="button"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            sx={{
              display: "inline-block",
              border: 0,
              p: 0,
              bgcolor: "transparent",
              color: "primary.main",
              font: "inherit",
              fontSize: 12,
              fontWeight: 700,
              lineHeight: 1.4,
              cursor: "pointer",
              textAlign: "left",
              "&:hover": { textDecoration: "underline" },
            }}
          >
            {expanded ? "See less" : "See more"}
          </Typography>
          {trailingMeta && (
            <Box
              component="span"
              sx={{
                display: "inline-flex",
                alignItems: "flex-end",
                gap: 0.35,
                mt: "2px",
                userSelect: "none",
                whiteSpace: "nowrap",
              }}
            >
              {trailingMeta}
            </Box>
          )}
        </Stack>
      )}
    </Box>
  );
}

function MessageListImpl({ vm }: { vm: ChatScreenVm }) {
  const [emojiPickerAnchor, setEmojiPickerAnchor] = useState<{
    anchor: HTMLElement;
    message: any;
    mine: boolean;
  } | null>(null);

  const [reactionDetails, setReactionDetails] = useState<{
    anchor: HTMLElement;
    reaction: any;
    message: any;
  } | null>(null);

  const {
    abortIncomingTransfer,
    abortOutgoingTransfer,
    active,
    bottomSentinelRef,
    dark,
    dayGroups,
    dismissIncomingTransfer,
    dismissOutgoingTransfer,
    fileNames,
    fileSizes,
    fileThumbs,
    fileLocalPaths,
    fileMetaReady,
    gameInviteBusy,
    gamesOn,
    highlightMsgId,
    messages,
    openAttachment,
    pauseIncomingTransfer,
    pauseOutgoingTransfer,
    peerApi,
    peers,
    plain,
    profile,
    reactToMessage,
    resumeOutgoingTransfer,
    retryIncomingTransfer,
    retryOutgoingTransfer,
    retrySend,
    sendEncrypted,
    sendGameMsg,
    senderLabel,
    setGameInviteBusy,
    setGamesOn,
    setMessages,
    setHighlightMsgId,
    setMsgMenu,
    msgSelecting,
    selectedMsgIds,
    toggleMsgSelected,
    setNav,
    setPendingCalendarFocus,
    setPendingGameInvite,
    setStatus,
    status,
    text,
    unreadDivider,
  } = vm;

  // Narrow subscription — progress ticks need not rebuild ChatScreen's god vm.
  const incomingFile = useIncomingTransfer() ?? vm.incomingFile;
  const outgoingFile = useOutgoingTransfer() ?? vm.outgoingFile;

  const jumpToReferencedMessage = (messageId: string) => {
    if (msgSelecting) return;
    if (vm.stickToBottomRef) vm.stickToBottomRef.current = false;
    // ChatScreen centers via highlightMsgId (with layout-settle retries).
    if (typeof setHighlightMsgId === "function") {
      setHighlightMsgId(messageId);
    }
  };

  useEffect(() => {
    if (!msgSelecting) return;
    setEmojiPickerAnchor(null);
    setReactionDetails(null);
  }, [msgSelecting]);

  const msgById = useMemo(() => {
    const map = new Map();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  // First unread message for the one-shot "Unread" chip (cleared when leaving the chat).
  // Kinds must match backend unread_message_filter_sql.
  const firstUnreadMessageId = useMemo(() => {
    if (!unreadDivider || unreadDivider.conversationId !== active?.id) return null;
    const count = Math.max(0, Number(unreadDivider.count) || 0);
    if (count <= 0) return null;
    const kinds = new Set(["text", "forwarded", "file_notice", "system"]);
    const incoming = messages.filter(
      (m) => m.sender_id !== profile.id && kinds.has(m.kind)
    );
    if (!incoming.length) return null;
    const start = Math.max(0, incoming.length - count);
    return incoming[start]?.id ?? null;
  }, [unreadDivider, active?.id, messages, profile.id]);

  const renderMessage = (m) => {
    const mine = m.sender_id === profile.id;
    const quoted = m.reply_to ? msgById.get(m.reply_to) : undefined;
    const label = senderLabel(m.sender_id);
    const isGroup = active?.kind === "group";
    const hasAttachments = messageAttachmentIds(m).length > 0;

    // WhatsApp-style: 1–3 emoji-only → large, minimal bubble (skip if reply/attachments).
    const emojiN =
      (m.kind === "text" || m.kind === "forwarded") &&
      !quoted &&
      !hasAttachments
        ? emojiOnlyCount(plain[m.id] || "")
        : null;
    const bigEmoji = emojiN != null;

    if (m.kind === "system") {
      return (
        <Grow in timeout={180}>
          <Box display="flex" justifyContent="center" my={0.35}>
            <Chip
              size="small"
              label={plain[m.id] ?? "…"}
              sx={{
                height: "auto",
                py: 0.55,
                px: 0.5,
                maxWidth: "85%",
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
                color: "text.secondary",
                fontWeight: 600,
                fontSize: 12,
                "& .MuiChip-label": {
                  whiteSpace: "normal",
                  textAlign: "center",
                  lineHeight: 1.35,
                },
              }}
            />
          </Box>
        </Grow>
      );
    }

    // Parse calendar share payload if calendar_share
    let calendarSharePayload = null;
    if (m.kind === "calendar_share") {
      calendarSharePayload = parseCalendarShare(plain[m.id] || "");
      if (!calendarSharePayload) return null;
    }

    // Parse game message if game_move
    let gameMsg: GameMsg | null = null;
    let gameMid = "";
    let gameStatus = null;
    let gameFromName = "";
    if (m.kind === "game_move") {
      gameMsg = parseGameMsg(plain[m.id] || "");
      if (!gameMsg || gameMsg.payload.type !== "invite") return null;
      gameMid = matchIdOf(gameMsg);
      const related = messages
        .filter((x) => x.kind === "game_move" && x.id !== m.id)
        .map((x) => ({
          msg: parseGameMsg(plain[x.id] || ""),
          senderId: x.sender_id,
        }))
        .filter((x): x is { msg: GameMsg; senderId: string } => !!x.msg);
      gameStatus = resolveGameCardStatus({
        invite: gameMsg,
        mine,
        myId: profile.id,
        related,
        createdAt: m.created_at,
      });
      const peerName =
        active?.kind === "dm"
          ? active.peer_name ||
            peers.find((p) => p.user_id === active.peer_id)?.display_name ||
            "Peer"
          : senderLabel(m.sender_id);
      gameFromName = mine
        ? peerName
        : (gameMsg.payload as { fromName?: string }).fromName || senderLabel(m.sender_id);
    }

    const isCardOrMedia =
      m.kind === "calendar_share" ||
      m.kind === "game_move" ||
      m.kind === "announcement" ||
      m.kind === "snippet" ||
      m.kind === "poll" ||
      hasAttachments ||
      m.kind === "file_notice" ||
      m.kind === "deleted" ||
      bigEmoji;

    // Integrated metadata content (time + edited + queued/error/read ticks)
    const metaContent = (
      <Box
        component="span"
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 0.35,
          color: "text.secondary",
          fontSize: 10.5,
          lineHeight: 1,
          verticalAlign: "middle",
          userSelect: "none",
        }}
      >
        {m.edited_at && m.kind === "text" && (
          <Typography
            component="span"
            variant="caption"
            sx={{ fontStyle: "italic", fontSize: 10, mr: 0.25, color: "inherit", lineHeight: 1 }}
          >
            edited
          </Typography>
        )}
        {m.failed ? (
          <Tooltip
            title={
              m.last_error ||
              "Could not deliver for over 2 days. Keep PeerChat open on both PCs on the same LAN, then Retry."
            }
          >
            <Typography
              component="span"
              variant="caption"
              color="error"
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.5,
                fontSize: 11,
                lineHeight: 1,
              }}
            >
              Failed ·
              <Box
                component="span"
                sx={{ cursor: "pointer", textDecoration: "underline" }}
                onClick={(e) => {
                  e.stopPropagation();
                  retrySend(m);
                }}
              >
                Retry
              </Box>
            </Typography>
          </Tooltip>
        ) : m.queued || (mine && !m.delivered && m.kind !== "deleted") ? (
          <Tooltip
            title={
              m.last_error
                ? `Not delivered yet: ${m.last_error}`
                : "Saved on this PC — will send when their PeerChat is open on the LAN"
            }
          >
            <Typography
              component="span"
              variant="caption"
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.35,
                fontSize: 10.5,
                color: "inherit",
                lineHeight: 1,
              }}
            >
              {formatClock(m.created_at)}
            </Typography>
          </Tooltip>
        ) : (
          <Typography
            component="span"
            variant="caption"
            sx={{ fontSize: 10.5, color: "inherit", lineHeight: 1 }}
          >
            {formatClock(m.created_at)}
          </Typography>
        )}
        {mine && m.kind !== "deleted" && !m.failed && (
          m.read ? (
            <DoneAllIcon
              titleAccess="Read"
              sx={{ fontSize: 13, color: "#53bdeb", verticalAlign: "middle" }}
            />
          ) : m.delivered ? (
            <DoneAllIcon
              titleAccess="Delivered"
              sx={{ fontSize: 13, color: "inherit", verticalAlign: "middle" }}
            />
          ) : (
            <DoneIcon
              titleAccess="Sent"
              sx={{ fontSize: 13, color: "inherit", verticalAlign: "middle" }}
            />
          )
        )}
      </Box>
    );

    const highlighted = highlightMsgId === m.id;
    // Soft fade for albums — Grow scales large grids and feels jumpy.
    const MsgEnter = hasAttachments ? Fade : Grow;
    const displayedReactions = (m.reactions || []).slice(0, 3);
    const overflowCount = (m.reactions || []).length > 3 ? (m.reactions || []).length - 3 : 0;
    const nonSelectableKind =
      m.kind === "system" ||
      m.kind === "group_event" ||
      m.kind === "deleted" ||
      m.kind === "poll_vote" ||
      m.kind === "reaction";
    const selectable = !!msgSelecting && !nonSelectableKind;
    const isSelected = selectable && selectedMsgIds?.has?.(m.id);
    const bubbleMaxWidth = messageAttachmentIds(m).some((fid) =>
      isGridMediaName(fileNames[fid] || "")
    )
      ? "min(78%, 360px)"
      : "min(72%, 460px)";

    const selectedBg = "action.selected";
    const jumpBg = dark ? "rgba(130, 169, 248, 0.18)" : "rgba(196, 232, 220, 0.95)";
    const jumpBgSoft = dark ? "rgba(130, 169, 248, 0.14)" : "rgba(196, 232, 220, 0.55)";
    const jumpBorder = dark ? "rgba(130, 169, 248, 0.45)" : "#7FBFB0";

    const rowInner = (
      <>
          {/* Left Reaction Trigger Icon for SENT messages (no background/container) */}
          {mine && m.kind !== "deleted" && !msgSelecting && (
            <IconButton
              className="msg-reaction-trigger"
              size="small"
              aria-label="Add reaction"
              onClick={(e) => {
                e.stopPropagation();
                setEmojiPickerAnchor({ anchor: e.currentTarget, message: m, mine: true });
              }}
              sx={{
                opacity: 0,
                pointerEvents: "none",
                transition: "opacity 0.15s ease-in-out, transform 0.15s ease-in-out",
                p: 0.5,
                color: "text.secondary",
                bgcolor: "transparent !important",
                boxShadow: "none !important",
                border: "none !important",
                mb: 0.25,
                "&:hover": {
                  opacity: "1 !important",
                  color: "text.primary",
                  bgcolor: "transparent !important",
                  transform: "scale(1.15)",
                },
              }}
            >
              <SentimentSatisfiedAltOutlinedIcon sx={{ fontSize: 18 }} />
            </IconButton>
          )}

          {/* Avatars only in groups — DMs are always the same peer. */}
          {!mine && isGroup && !msgSelecting && (
            <PeerAvatar
              name={label}
              avatarId={peers.find((p) => p.user_id === m.sender_id)?.avatar_id}
              size={28}
              sx={{ flexShrink: 0, mb: 0.25 }}
            />
          )}

          {/* Bubble wrapper with attached reactions */}
          <Box
            sx={{
              position: "relative",
              maxWidth: msgSelecting ? bubbleMaxWidth : "100%",
              minWidth: 0,
            }}
          >
            <Paper
              elevation={0}
              onContextMenu={(e) => {
                if (m.kind === "deleted" || msgSelecting) return;
                e.preventDefault();
                setMsgMenu({ anchor: e.currentTarget as HTMLElement, message: m });
              }}
              sx={{
                width: "fit-content",
                minWidth: mine ? 84 : 70,
                maxWidth: "100%",
                display: "flow-root",
                pl: bigEmoji ? 0.5 : 1.25,
                pr: bigEmoji ? 0.5 : 1.25,
                // Keep text/time above the hanging reaction chip on short bubbles.
                pt: bigEmoji ? 0.25 : 0.65,
                pb: m.reactions?.length
                  ? bigEmoji
                    ? 1.35
                    : 1.55
                  : bigEmoji
                    ? 0.25
                    : 0.65,
              bgcolor: bigEmoji
                ? isSelected
                  ? selectedBg
                  : highlighted
                    ? jumpBgSoft
                    : "transparent"
                : isSelected
                  ? selectedBg
                  : highlighted
                    ? jumpBg
                    : m.kind === "deleted"
                      ? "action.selected"
                      : mine
                        ? "chat.sent"
                        : "chat.received",
              border: bigEmoji
                ? isSelected
                  ? "1px solid"
                  : "1px solid transparent"
                : "1px solid",
              borderColor: bigEmoji
                ? isSelected
                  ? "primary.main"
                  : "transparent"
                : isSelected
                  ? "primary.main"
                  : highlighted
                    ? jumpBorder
                    : m.kind === "deleted"
                      ? "divider"
                      : mine
                        ? dark
                          ? "rgba(42, 53, 70, 0.95)"
                          : "#C5DFD6"
                        : "divider",
              borderRadius: mine ? "10px 10px 3px 10px" : "10px 10px 10px 3px",
              position: "relative",
              overflow: "visible",
              boxShadow: bigEmoji
                ? "none"
                : dark
                  ? "0 1px 2px rgba(0,0,0,0.22)"
                  : "0 1px 1px rgba(20,32,28,0.04)",
              transition: "background-color 0.25s ease, border-color 0.25s ease",
              "&:hover .msg-action-chevron": msgSelecting
                ? undefined
                : {
                    opacity: 0.65,
                    pointerEvents: "auto",
                  },
            }}
          >
            {m.pinned && (
              <Tooltip title="Pinned">
                <PushPinIcon
                  sx={{
                    position: "absolute",
                    top: -10,
                    left: mine ? undefined : -10,
                    right: mine ? -10 : undefined,
                    fontSize: 18,
                    color: "warning.main",
                    bgcolor: dark ? "chat.input" : "background.paper",
                    borderRadius: "50%",
                    p: 0.35,
                    border: "1px solid",
                    borderColor: "warning.main",
                    boxShadow: dark
                      ? "0 1px 4px rgba(0,0,0,0.45)"
                      : "0 1px 3px rgba(20,32,28,0.18)",
                    zIndex: 2,
                  }}
                />
              </Tooltip>
            )}

            {m.kind !== "deleted" && !msgSelecting && (
              <IconButton
                className="msg-action-chevron"
                size="small"
                aria-label="Message options"
                onClick={(e) => {
                  e.stopPropagation();
                  setMsgMenu({ anchor: e.currentTarget, message: m });
                }}
                sx={{
                  position: "absolute",
                  top: 1,
                  right: 1,
                  width: 18,
                  height: 18,
                  minWidth: 18,
                  p: 0,
                  zIndex: 3,
                  opacity: 0,
                  pointerEvents: "none",
                  transition: "opacity 0.15s ease-in-out, background-color 0.15s ease-in-out",
                  color: "text.secondary",
                  bgcolor: mine
                    ? dark
                      ? "rgba(32, 43, 64, 0.85)"
                      : "rgba(220, 239, 233, 0.85)"
                    : dark
                      ? "rgba(25, 35, 51, 0.85)"
                      : "rgba(255, 255, 255, 0.85)",
                  borderRadius: 1,
                  "&:hover": {
                    opacity: 1,
                    color: "text.primary",
                    bgcolor: mine
                      ? dark
                        ? "rgba(38, 52, 74, 0.95)"
                        : "rgba(200, 225, 218, 0.95)"
                      : dark
                        ? "rgba(38, 52, 74, 0.95)"
                        : "rgba(240, 240, 240, 0.95)",
                  },
                }}
              >
                <KeyboardArrowDownRoundedIcon sx={{ fontSize: 16 }} />
              </IconButton>
            )}

            {isGroup && m.kind !== "deleted" && !mine && (
              <Typography
                variant="caption"
                color="primary"
                fontWeight={700}
                display="block"
                noWrap
                title={label}
                sx={{
                  fontSize: 11,
                  lineHeight: 1.2,
                  mb: 0.25,
                  pr: 2,
                  maxWidth: 200,
                }}
              >
                {truncate(label, 22)}
              </Typography>
            )}

            {m.kind === "forwarded" && (
              <Stack
                direction="row"
                alignItems="center"
                spacing={0.35}
                sx={{ mb: 0.25, color: "text.secondary", pr: 2 }}
              >
                <ShortcutRoundedIcon sx={{ fontSize: 13 }} />
                <Typography
                  variant="caption"
                  sx={{ fontSize: 11, fontWeight: 600, fontStyle: "italic" }}
                >
                  Forwarded
                </Typography>
              </Stack>
            )}

            {quoted && m.kind !== "deleted" && (
              <Box
                component="button"
                type="button"
                aria-label="Jump to referenced message"
                onClick={() => jumpToReferencedMessage(quoted.id)}
                sx={{
                  display: "block",
                  width: "100%",
                  minWidth: 0,
                  textAlign: "left",
                  cursor: "pointer",
                  border: 0,
                  borderLeft: "3px solid",
                  borderColor: "primary.main",
                  borderRadius: 0,
                  bgcolor: "action.hover",
                  color: "inherit",
                  font: "inherit",
                  pl: 0.85,
                  pr: 0.4,
                  py: 0.25,
                  mb: 0.35,
                  opacity: 0.9,
                  "&:hover": { bgcolor: "action.selected", opacity: 1 },
                  "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
                }}
              >
                <Typography
                  variant="caption"
                  fontWeight={700}
                  color="primary"
                  display="block"
                  sx={{ fontSize: 11 }}
                >
                  {senderLabel(quoted.sender_id)}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  noWrap
                  display="block"
                  sx={{ maxWidth: 200, fontSize: 11 }}
                >
                  {quoted.kind === "deleted"
                    ? quoted.sender_id === profile.id
                      ? "You deleted this message"
                      : "This message was deleted"
                    : messageAttachmentIds(quoted).length
                      ? [
                          plain[quoted.id]?.trim()
                            ? truncate(plain[quoted.id], 60)
                            : null,
                          `📎 ${messageAttachmentIds(quoted).length} file${
                            messageAttachmentIds(quoted).length > 1 ? "s" : ""
                          }`,
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : quoted.kind === "calendar_share" ? (() => { const s = parseCalendarShare(plain[quoted.id] || ""); return s ? `📅 ${s.title}` : "📅 Calendar item"; })() : quoted.kind === "file_notice"
                        ? "📎 File"
                        : truncate(plain[quoted.id] ?? "…", 80)}
                </Typography>
              </Box>
            )}

            {m.kind === "deleted" ? (
              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ pr: 0.5, py: 0.2 }}>
                <DeleteOutlineIcon sx={{ fontSize: 15, color: "text.secondary" }} />
                <Typography
                  fontStyle="italic"
                  color="text.secondary"
                  sx={{ fontSize: 13, lineHeight: 1.35 }}
                >
                  {mine ? "You deleted this message" : "This message was deleted"}
                </Typography>
              </Stack>
            ) : m.kind === "calendar_share" ? (
              <Box>
                <CalendarShareCard
                  payload={calendarSharePayload!}
                  mine={mine}
                  myId={profile.id}
                  peerName={
                    active?.kind === "dm"
                      ? active.peer_name ||
                        peers.find((p) => p.user_id === active.peer_id)?.display_name ||
                        "Peer"
                      : senderLabel(m.sender_id)
                  }
                  onOpen={() => {
                    if (typeof setPendingCalendarFocus === "function") {
                      setPendingCalendarFocus({
                        itemId: calendarSharePayload!.itemId,
                        day: calendarSharePayload!.day,
                      });
                    }
                    setNav("calendar");
                  }}
                />
                <Box sx={{ mt: 0.55, display: "flex", alignItems: "flex-end", justifyContent: "flex-end" }}>
                  {metaContent}
                </Box>
              </Box>
            ) : m.kind === "game_move" ? (
              <Box>
                <GameInviteCard
                  game={gameMsg!.game}
                  fromName={gameFromName}
                  mine={mine}
                  status={gameStatus!}
                  busy={gameInviteBusy}
                  onAccept={async () => {
                    if (!FEATURE_GAMES) {
                      setStatus("Games are not available in this build.");
                      return;
                    }
                    const createdTs = Date.parse(m.created_at);
                    if (Number.isFinite(createdTs) && Date.now() - createdTs >= GAME_INVITE_TTL_MS) {
                      setStatus("This game invite has expired.");
                      return;
                    }
                    setGameInviteBusy(true);
                    try {
                      // Persist Accepted across chat switch / restart via game_move sync.
                      await sendGameMsg(m.sender_id, {
                        game: gameMsg!.game,
                        payload: { type: "accept", matchId: gameMid },
                      });
                      if (!gamesOn) {
                        setGamesOn(true);
                        await peerApi.setAppSetting("games_enabled", "1").catch(() => {});
                      }
                      const invite: PendingGameInvite = {
                        game: gameMsg!.game,
                        matchId: gameMid,
                        fromId: m.sender_id,
                        fromName: gameFromName,
                        alreadyAccepted: true,
                      };
                      if (gameMsg!.game === "rps") {
                        invite.format = (gameMsg!.payload as { format?: 1 | 3 | 5 }).format || 3;
                      }
                      if (gameMsg!.game === "dab") {
                        invite.rows = (gameMsg!.payload as { rows?: number }).rows || 4;
                        invite.cols = (gameMsg!.payload as { cols?: number }).cols || 4;
                      }
                      if (gameMsg!.game === "scribble") {
                        invite.syncToken = (gameMsg!.payload as { syncToken?: string }).syncToken;
                      }
                      setPendingGameInvite(invite);
                      setNav("games");
                    } catch (err: any) {
                      setStatus(err?.message || String(err));
                    } finally {
                      setGameInviteBusy(false);
                    }
                  }}
                  onDecline={async () => {
                    setGameInviteBusy(true);
                    try {
                      await sendGameMsg(m.sender_id, {
                        game: gameMsg!.game,
                        payload: { type: "decline", matchId: gameMid },
                      });
                      if (active) {
                        const page = await peerApi.listMessages(active.id, { limit: 80 });
                        setMessages((prev) => {
                          const byId = new Map(prev.map((x) => [x.id, x]));
                          for (const row of page.messages) byId.set(row.id, row);
                          const merged = Array.from(byId.values());
                          merged.sort((a, b) => {
                            const ak = a.sort_at || a.created_at;
                            const bk = b.sort_at || b.created_at;
                            return ak.localeCompare(bk) || a.id.localeCompare(b.id);
                          });
                          return merged;
                        });
                      }
                    } catch (err: any) {
                      setStatus(err?.message || String(err));
                    } finally {
                      setGameInviteBusy(false);
                    }
                  }}
                  onOpenGame={() => {
                    if (!gamesOn) {
                      setGamesOn(true);
                      peerApi.setAppSetting("games_enabled", "1").catch(() => {});
                    }
                    const open: PendingGameInvite = {
                      game: gameMsg!.game,
                      matchId: gameMid,
                      fromId: mine ? (active?.peer_id || m.sender_id) : m.sender_id,
                      fromName: gameFromName,
                      openOnly: true,
                    };
                    if (gameMsg!.game === "rps") {
                      open.format = (gameMsg!.payload as { format?: 1 | 3 | 5 }).format || 3;
                    }
                    if (gameMsg!.game === "dab") {
                      open.rows = (gameMsg!.payload as { rows?: number }).rows || 4;
                      open.cols = (gameMsg!.payload as { cols?: number }).cols || 4;
                    }
                    if (gameMsg!.game === "scribble") {
                      open.syncToken = (gameMsg!.payload as { syncToken?: string }).syncToken;
                    }
                    setPendingGameInvite(open);
                    setNav("games");
                  }}
                />
                <Box sx={{ mt: 0.55, display: "flex", alignItems: "flex-end", justifyContent: "flex-end" }}>
                  {metaContent}
                </Box>
              </Box>
            ) : m.kind === "announcement" || m.kind === "snippet" || m.kind === "poll" ? (
              <Box>
                <RichCard
                  kind={m.kind}
                  raw={plain[m.id] || ""}
                  votes={messages.filter((v) => v.kind === "poll_vote" && v.reply_to === m.id)}
                  plain={plain}
                  onVote={(option) => sendEncrypted("poll_vote", option, m.id)}
                  fileId={m.kind === "announcement" ? m.file_id : null}
                  fileName={
                    m.kind === "announcement" && m.file_id
                      ? fileNames[m.file_id]
                      : undefined
                  }
                  mine={m.sender_id === profile.id}
                  myId={profile.id}
                  resolveName={senderLabel}
                  createdAt={m.created_at}
                  onOpenFile={(fid) => {
                    void openAttachment(fid, m.sender_id);
                  }}
                  onDownloadFile={(fid) => {
                    void openAttachment(fid, m.sender_id);
                  }}
                />
                <Box sx={{ mt: 0.55, display: "flex", alignItems: "flex-end", justifyContent: "flex-end" }}>
                  {metaContent}
                </Box>
              </Box>
            ) : hasAttachments || m.kind === "file_notice" ? (
              <Box sx={{ minWidth: hasAttachments ? 200 : 0 }}>
                {m.kind !== "file_notice" && (plain[m.id] || "").trim() !== "" && (
                  <Box sx={{ mb: 0.5 }}>
                    <ExpandableMessageText
                      text={plain[m.id] ?? "…"}
                    />
                  </Box>
                )}
                {hasAttachments && (() => {
                  const ids = messageAttachmentIds(m);
                  const albumItems: AlbumItem[] = ids.map((fid) => {
                    const knownName = fileNames[fid];
                    const name = knownName || "Encrypted file";
                    const hasThumb = !!fileThumbs[fid];
                    const hasLocal = !!(fileThumbs[fid] || fileLocalPaths?.[fid]);
                    const metaReady = !!fileMetaReady?.[fid];
                    const isMedia = !!knownName && isGridMediaName(name);
                    // Own messages are almost always local — keep spinner until meta resolves.
                    const loading =
                      !metaReady ||
                      !knownName ||
                      (mine && !hasLocal && !metaReady) ||
                      (hasLocal && isMedia && isImageFileName(name) && !hasThumb);
                    return {
                      fileId: fid,
                      name,
                      size: fileSizes[fid],
                      thumbUrl: fileThumbs[fid] || null,
                      downloaded: hasLocal,
                      metaReady,
                      loading,
                    };
                  });
                  const xferHere =
                    !!incomingFile &&
                    ids.includes(incomingFile.fileId) &&
                    (!incomingFile.conversationId ||
                      incomingFile.conversationId === active?.id);
                  const xferActive =
                    xferHere && !incomingFile.paused && !incomingFile.cancelled;
                  const pct =
                    xferHere && incomingFile.total
                      ? Math.min(
                          100,
                          Math.round((100 * incomingFile.done) / incomingFile.total)
                        )
                      : 0;
                  return (
                    <MediaAlbum
                      items={albumItems}
                      mine={mine}
                      busyFileId={xferActive ? incomingFile.fileId : null}
                      transfer={
                        xferHere
                          ? {
                              fileId: incomingFile.fileId,
                              pct,
                              paused: incomingFile.paused,
                              cancelled: incomingFile.cancelled,
                              label: incomingFile.label,
                            }
                          : null
                      }
                      onPauseTransfer={pauseIncomingTransfer}
                      onResumeTransfer={() =>
                        void openAttachment(incomingFile.fileId, m.sender_id)
                      }
                      onAbortTransfer={abortIncomingTransfer}
                      onRetryTransfer={() => void retryIncomingTransfer()}
                      onDismissTransfer={dismissIncomingTransfer}
                      onOpenMedia={(fid) => {
                        void openAttachment(fid, m.sender_id);
                      }}
                      onOpenFile={(fid) => {
                        void openAttachment(fid, m.sender_id);
                      }}
                    />
                  );
                })()}
                {m.kind === "file_notice" && !hasAttachments && (
                  <Typography sx={{ fontSize: 13, px: 0.5 }}>📎 File</Typography>
                )}
                <Box sx={{ mt: 0.55, display: "flex", alignItems: "flex-end", justifyContent: "flex-end" }}>
                  {metaContent}
                </Box>
              </Box>
            ) : bigEmoji ? (
              <Box>
                <ExpandableMessageText
                  text={plain[m.id] ?? "…"}
                  bigEmoji={true}
                  emojiFontSize={emojiOnlyFontSize(emojiN!)}
                />
                <Box sx={{ mt: 0.35, display: "flex", alignItems: "flex-end", justifyContent: "flex-end" }}>
                  {metaContent}
                </Box>
              </Box>
            ) : (
              <ExpandableMessageText
                text={plain[m.id] ?? "…"}
                trailingMeta={metaContent}
              />
            )}
          </Paper>

          {/* Attached Reactions Badge — hangs below bubble, over reserved padding */}
          {!!m.reactions?.length && (
            <Box
              sx={{
                position: "absolute",
                bottom: -13,
                [mine ? "right" : "left"]: 6,
                display: "inline-flex",
                alignItems: "center",
                gap: 0.15,
                zIndex: 2,
                userSelect: "none",
                px: 0.35,
                py: 0.2,
                borderRadius: "999px",
                border: "1px solid",
                borderColor: dark
                  ? "rgba(255, 255, 255, 0.14)"
                  : "rgba(20, 32, 28, 0.08)",
                bgcolor: dark
                  ? "rgba(23, 31, 45, 0.96)"
                  : "rgba(255, 255, 255, 0.97)",
                backdropFilter: "blur(10px)",
                boxShadow: dark
                  ? "0 4px 14px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(130, 169, 248, 0.06)"
                  : "0 3px 10px rgba(20, 32, 28, 0.1), 0 1px 2px rgba(15, 107, 92, 0.04)",
              }}
            >
              {displayedReactions.map((r) => {
                const isMineReaction = r.users.includes(profile.id);
                return (
                  <Box
                    key={r.emoji}
                    component="button"
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setReactionDetails({
                        anchor: e.currentTarget,
                        reaction: r,
                        message: m,
                      });
                    }}
                    sx={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 0.3,
                      height: 22,
                      px: 0.55,
                      m: 0,
                      borderRadius: "999px",
                      border: "none",
                      bgcolor: isMineReaction
                        ? dark
                          ? "rgba(130, 169, 248, 0.22)"
                          : "rgba(15, 107, 92, 0.12)"
                        : "transparent",
                      cursor: "pointer",
                      transition: "background-color 0.15s ease, transform 0.12s ease",
                      "&:hover": {
                        bgcolor: isMineReaction
                          ? dark
                            ? "rgba(130, 169, 248, 0.32)"
                            : "rgba(15, 107, 92, 0.18)"
                          : dark
                            ? "rgba(255, 255, 255, 0.08)"
                            : "rgba(15, 107, 92, 0.08)",
                        transform: "scale(1.06)",
                      },
                    }}
                  >
                    <Box component="span" sx={{ fontSize: 13, lineHeight: 1 }}>
                      {r.emoji}
                    </Box>
                    <Box
                      component="span"
                      sx={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: isMineReaction
                          ? "primary.main"
                          : dark
                            ? "rgba(224, 230, 239, 0.85)"
                            : "rgba(20, 32, 28, 0.72)",
                        lineHeight: 1,
                      }}
                    >
                      {r.count}
                    </Box>
                  </Box>
                );
              })}
              {overflowCount > 0 && (
                <Box
                  component="button"
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setReactionDetails({
                      anchor: e.currentTarget,
                      reaction: m.reactions![0],
                      message: m,
                    });
                  }}
                  sx={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    height: 22,
                    px: 0.55,
                    m: 0,
                    borderRadius: "999px",
                    border: "none",
                    bgcolor: "transparent",
                    cursor: "pointer",
                    fontSize: 11,
                    fontWeight: 700,
                    color: dark ? "rgba(154, 174, 200, 0.9)" : "rgba(74, 92, 85, 0.9)",
                    "&:hover": {
                      color: "primary.main",
                      bgcolor: dark
                        ? "rgba(255, 255, 255, 0.08)"
                        : "rgba(15, 107, 92, 0.08)",
                    },
                  }}
                >
                  +{overflowCount}
                </Box>
              )}
            </Box>
          )}
        </Box>

        {/* Right Reaction Trigger Icon for RECEIVED messages */}
        {!mine && m.kind !== "deleted" && !msgSelecting && (
          <IconButton
            className="msg-reaction-trigger"
            size="small"
            aria-label="Add reaction"
            onClick={(e) => {
              e.stopPropagation();
              setEmojiPickerAnchor({ anchor: e.currentTarget, message: m, mine: false });
            }}
            sx={{
              opacity: 0,
              pointerEvents: "none",
              transition: "opacity 0.15s ease-in-out, transform 0.15s ease-in-out",
              p: 0.5,
              color: "text.secondary",
              bgcolor: "transparent !important",
              boxShadow: "none !important",
              border: "none !important",
              mb: 0.25,
              "&:hover": {
                opacity: "1 !important",
                color: "text.primary",
                bgcolor: "transparent !important",
                transform: "scale(1.15)",
              },
            }}
          >
            <SentimentSatisfiedAltOutlinedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        )}
      </>
    );

    return (
      <MsgEnter in timeout={hasAttachments ? 160 : 180}>
        <Box
          id={`msg-${m.id}`}
          className="msg-row"
          onClick={() => {
            if (selectable) toggleMsgSelected?.(m.id);
          }}
          sx={{
            alignSelf: msgSelecting ? "stretch" : mine ? "flex-end" : "flex-start",
            maxWidth: msgSelecting ? "100%" : bubbleMaxWidth,
            display: "flex",
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: msgSelecting ? "flex-start" : mine ? "flex-end" : "flex-start",
            gap: 0.75,
            position: "relative",
            // Extra bottom margin so the hanging reaction chip clears the next row.
            mb: m.reactions?.length ? 2.25 : 0.4,
            cursor: selectable ? "pointer" : undefined,
            "&:hover .msg-reaction-trigger": msgSelecting
              ? undefined
              : {
                  opacity: 1,
                  pointerEvents: "auto",
                },
          }}
        >
          {msgSelecting && (
            <Box
              sx={{
                width: 36,
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                alignSelf: "center",
                pointerEvents: selectable ? "auto" : "none",
              }}
            >
              {selectable ? (
                <Checkbox
                  size="small"
                  checked={!!isSelected}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleMsgSelected?.(m.id)}
                  sx={{ p: 0.5 }}
                  inputProps={{ "aria-label": "Select message" }}
                />
              ) : null}
            </Box>
          )}
          <Box
            sx={{
              flex: msgSelecting ? 1 : undefined,
              minWidth: 0,
              maxWidth: msgSelecting ? "100%" : undefined,
              display: "flex",
              flexDirection: "row",
              alignItems: "flex-end",
              justifyContent: mine ? "flex-end" : "flex-start",
              gap: 0.75,
              // Freeze bubble interactions; row click only toggles selection.
              pointerEvents: msgSelecting ? "none" : undefined,
            }}
          >
            {rowInner}
          </Box>
        </Box>
      </MsgEnter>
    );
  };

  return (
    <>
      {dayGroups.map((group) => (
        <Box key={group.day} display="flex" flexDirection="column" gap={0.65}>
          <Box display="flex" justifyContent="center" my={0.75}>
            <Chip
              label={group.label}
              size="small"
              sx={{
                height: 22,
                px: 0.75,
                bgcolor: "background.paper",
                color: "text.secondary",
                fontWeight: 600,
                fontSize: 11,
                border: "1px solid",
                borderColor: "divider",
              }}
            />
          </Box>
          {group.items.map((m) => (
            <Fragment key={m.id}>
              {m.id === firstUnreadMessageId && (
                <Box display="flex" justifyContent="center" my={0.85}>
                  <Chip
                    label="Unread"
                    size="small"
                    sx={{
                      height: 22,
                      px: 1,
                      bgcolor: dark ? "rgba(83, 189, 235, 0.16)" : "rgba(15, 107, 92, 0.12)",
                      color: dark ? "#7dd3f0" : "primary.main",
                      fontWeight: 700,
                      fontSize: 11,
                      letterSpacing: "0.02em",
                      border: "1px solid",
                      borderColor: dark ? "rgba(83, 189, 235, 0.35)" : "rgba(15, 107, 92, 0.28)",
                    }}
                  />
                </Box>
              )}
              {renderMessage(m)}
            </Fragment>
          ))}
        </Box>
      ))}
      {outgoingFile && active?.id === outgoingFile.conversationId && (
        <Fade in timeout={160}>
          <Paper
            elevation={0}
            sx={{
              alignSelf: "flex-end",
              maxWidth: "70%",
              p: 1.25,
              bgcolor: "action.hover",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 2,
              opacity: outgoingFile.cancelled ? 0.95 : 1,
            }}
          >
            <Stack direction="row" spacing={1.25} alignItems="center">
              <CircularTransferControl
                value={
                  outgoingFile.total
                    ? Math.min(100, Math.round((100 * outgoingFile.done) / outgoingFile.total))
                    : 0
                }
                paused={outgoingFile.paused}
                cancelled={outgoingFile.cancelled}
                tone="onLight"
                size={48}
                onPause={pauseOutgoingTransfer}
                onResume={resumeOutgoingTransfer}
                onStop={abortOutgoingTransfer}
                onRetry={
                  outgoingFile.sourcePath
                    ? () => void retryOutgoingTransfer()
                    : undefined
                }
                onDismiss={dismissOutgoingTransfer}
              />
              <Box minWidth={0} flex={1}>
                <Typography noWrap fontWeight={700} sx={{ fontSize: 13 }}>
                  {outgoingFile.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {outgoingFile.batchTotal && outgoingFile.batchTotal > 1
                    ? `File ${outgoingFile.batchIndex || 1} of ${outgoingFile.batchTotal} · `
                    : ""}
                  {outgoingFile.cancelled ? (
                    <>
                      Cancelled
                      <Box
                        component="span"
                        onClick={(e) => {
                          e.stopPropagation();
                          dismissOutgoingTransfer();
                        }}
                        sx={{ ml: 0.75, cursor: "pointer", textDecoration: "underline" }}
                      >
                        Dismiss
                      </Box>
                    </>
                  ) : outgoingFile.paused
                    ? "Paused"
                    : outgoingFile.label || (outgoingFile.name.endsWith("/") ? "Packaging folder…" : "Sending…")}
                  {!outgoingFile.cancelled && outgoingFile.total
                    ? ` ${Math.min(
                        100,
                        Math.round((100 * outgoingFile.done) / outgoingFile.total)
                      )}%`
                    : ""}
                </Typography>
              </Box>
            </Stack>
          </Paper>
        </Fade>
      )}

      {/* ── Quick Reactions Popover (Compact) ── */}
      <Popover
        open={Boolean(emojiPickerAnchor)}
        anchorEl={emojiPickerAnchor?.anchor}
        onClose={() => setEmojiPickerAnchor(null)}
        anchorOrigin={{
          vertical: "top",
          horizontal: emojiPickerAnchor?.mine ? "left" : "right",
        }}
        transformOrigin={{
          vertical: "bottom",
          horizontal: emojiPickerAnchor?.mine ? "right" : "left",
        }}
        PaperProps={{
          elevation: 0,
          sx: {
            p: "8px 10px",
            borderRadius: "999px",
            overflow: "hidden",
            // Solid surfaces — avoid translucent/washed look.
            bgcolor: dark ? "#243044" : "#FFFFFF",
            backgroundImage: "none",
            border: "1.5px solid",
            borderColor: dark ? "rgba(130, 169, 248, 0.45)" : "rgba(15, 107, 92, 0.28)",
            boxShadow: dark
              ? "0 14px 36px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(130,169,248,0.12)"
              : "0 12px 30px rgba(20, 32, 28, 0.18), 0 0 0 1px rgba(15,107,92,0.06)",
            scrollbarWidth: "none",
            msOverflowStyle: "none",
            "&::-webkit-scrollbar": { display: "none", width: 0, height: 0 },
          },
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.25,
            overflow: "hidden",
          }}
        >
          {QUICK_REACTIONS.map((emoji) => (
            <IconButton
              key={emoji}
              size="small"
              onClick={() => {
                if (emojiPickerAnchor?.message) {
                  reactToMessage(emojiPickerAnchor.message, emoji);
                }
                setEmojiPickerAnchor(null);
              }}
              sx={{
                width: 40,
                height: 40,
                fontSize: 24,
                borderRadius: "50%",
                filter: "saturate(1.15)",
                transition: "transform 0.14s ease, background-color 0.14s ease",
                "&:hover": {
                  bgcolor: dark
                    ? "rgba(130, 169, 248, 0.28)"
                    : "rgba(15, 107, 92, 0.14)",
                  transform: "scale(1.12)",
                },
                "&:active": {
                  transform: "scale(1.02)",
                },
              }}
            >
              {emoji}
            </IconButton>
          ))}
        </Box>
      </Popover>

      {/* ── Reaction Details Popover (Rule 5) ── */}
      <Popover
        open={Boolean(reactionDetails)}
        anchorEl={reactionDetails?.anchor}
        onClose={() => setReactionDetails(null)}
        anchorOrigin={{
          vertical: "bottom",
          horizontal: "left",
        }}
        transformOrigin={{
          vertical: "top",
          horizontal: "left",
        }}
        PaperProps={{
          sx: {
            width: 270,
            borderRadius: 2.5,
            bgcolor: dark ? "#111827" : "#ffffff",
            backgroundImage: "none",
            border: "1px solid",
            borderColor: dark ? "rgba(255, 255, 255, 0.1)" : "divider",
            boxShadow: dark ? "0 16px 36px rgba(0,0,0,0.6)" : "0 8px 24px rgba(0,0,0,0.12)",
            p: 1.5,
          },
        }}
      >
        {reactionDetails && (
          <Box>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                pb: 1,
                borderBottom: "1px solid",
                borderColor: dark ? "rgba(255, 255, 255, 0.08)" : "divider",
                mb: 1,
              }}
            >
              <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                {reactionDetails.reaction.count}{" "}
                {reactionDetails.reaction.count === 1 ? "person" : "people"} reacted with{" "}
                {reactionDetails.reaction.emoji}
              </Typography>
              <IconButton
                size="small"
                onClick={() => setReactionDetails(null)}
                sx={{
                  p: 0.25,
                  color: "text.secondary",
                  "&:hover": { color: "text.primary" },
                }}
              >
                <CloseRoundedIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Box>

            <List dense disablePadding sx={{ maxHeight: 220, overflowY: "auto" }}>
              {reactionDetails.reaction.users.map((uid) => {
                const isMe = uid === profile.id;
                const dName = isMe ? `${profile.display_name} (You)` : senderLabel(uid);
                return (
                  <Box
                    key={uid}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1.25,
                      py: 0.75,
                      px: 0.5,
                      borderRadius: 1.5,
                      cursor: isMe ? "pointer" : "default",
                      "&:hover": {
                        bgcolor: isMe ? "action.hover" : "transparent",
                      },
                    }}
                    onClick={() => {
                      if (isMe) {
                        reactToMessage(reactionDetails.message, reactionDetails.reaction.emoji);
                        setReactionDetails(null);
                      }
                    }}
                  >
                    <Avatar
                      sx={{
                        width: 28,
                        height: 28,
                        fontSize: 12,
                        fontWeight: 700,
                        bgcolor: avatarColor(dName),
                      }}
                    >
                      {dName[0]?.toUpperCase() || "?"}
                    </Avatar>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontSize: 13, fontWeight: 600, color: "text.primary" }} noWrap>
                        {dName}
                      </Typography>
                      {isMe && (
                        <Typography sx={{ fontSize: 10.5, color: "primary.main" }}>
                          Tap to remove
                        </Typography>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </List>
          </Box>
        )}
      </Popover>

      <Box ref={bottomSentinelRef} aria-hidden sx={{ height: 1, width: "100%", flexShrink: 0 }} />
    </>
  );
}

export const MessageList = memo(
  MessageListImpl,
  (prev, next) => {
    return (
      prev.vm.messages === next.vm.messages &&
      prev.vm.active?.id === next.vm.active?.id &&
      prev.vm.profile.id === next.vm.profile.id &&
      prev.vm.highlightMsgId === next.vm.highlightMsgId &&
      prev.vm.editingMessage?.id === next.vm.editingMessage?.id &&
      prev.vm.status === next.vm.status &&
      prev.vm.dark === next.vm.dark &&
      prev.vm.hasMoreOlder === next.vm.hasMoreOlder &&
      prev.vm.chatPaintReady === next.vm.chatPaintReady &&
      prev.vm.peers === next.vm.peers &&
      prev.vm.fileNames === next.vm.fileNames &&
      prev.vm.fileSizes === next.vm.fileSizes &&
      prev.vm.fileThumbs === next.vm.fileThumbs &&
      prev.vm.fileLocalPaths === next.vm.fileLocalPaths &&
      prev.vm.fileMetaReady === next.vm.fileMetaReady &&
      prev.vm.unreadDivider === next.vm.unreadDivider &&
      prev.vm.plain === next.vm.plain &&
      prev.vm.msgSelecting === next.vm.msgSelecting &&
      prev.vm.selectedMsgIds === next.vm.selectedMsgIds
    );
  }
);
