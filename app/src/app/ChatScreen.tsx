import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { APP_VERSION_FALLBACK, appVersion } from "../version";
import {
  Alert,
  AppBar,
  Avatar,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Fab,
  Fade,
  Grow,
  IconButton,
  InputAdornment,
  List,
  ListItemAvatar,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Popover,
  Snackbar,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  CircularProgress,
  FormControlLabel,
  LinearProgress,
  useTheme,
} from "@mui/material";
import ChatIcon from "@mui/icons-material/ForumRounded";
import GroupsIcon from "@mui/icons-material/GroupsRounded";
import DownloadingIcon from "@mui/icons-material/DownloadingRounded";
import SportsEsportsIcon from "@mui/icons-material/SportsEsportsRounded";
import BookmarkBorderIcon from "@mui/icons-material/BookmarkBorderRounded";
import SettingsIcon from "@mui/icons-material/SettingsRounded";
import AttachFileIcon from "@mui/icons-material/AttachFileRounded";
import GroupAddIcon from "@mui/icons-material/GroupAddRounded";
import RefreshIcon from "@mui/icons-material/RefreshRounded";
import CloseIcon from "@mui/icons-material/CloseRounded";
import InsertDriveFileIcon from "@mui/icons-material/InsertDriveFileRounded";
import DownloadIcon from "@mui/icons-material/DownloadRounded";
import GroupIcon from "@mui/icons-material/GroupRounded";
import PersonRemoveIcon from "@mui/icons-material/PersonRemoveRounded";
import PersonOffIcon from "@mui/icons-material/PersonOffRounded";
import BlockIcon from "@mui/icons-material/BlockRounded";
import PeopleAltIcon from "@mui/icons-material/PeopleAltRounded";
import DoneIcon from "@mui/icons-material/DoneRounded";
import DoneAllIcon from "@mui/icons-material/DoneAllRounded";
import OpenInNewIcon from "@mui/icons-material/OpenInNewRounded";
import MoreVertIcon from "@mui/icons-material/MoreVertRounded";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineRounded";
import DeleteForeverIcon from "@mui/icons-material/DeleteForeverRounded";
import CheckBoxOutlinedIcon from "@mui/icons-material/CheckBoxOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import StopCircleIcon from "@mui/icons-material/StopCircleRounded";
import PauseIcon from "@mui/icons-material/PauseRounded";
import PlayArrowIcon from "@mui/icons-material/PlayArrowRounded";
import ReplyIcon from "@mui/icons-material/ReplyRounded";
import ForwardIcon from "@mui/icons-material/ForwardRounded";
import ContentCopyIcon from "@mui/icons-material/ContentCopyRounded";
import EditIcon from "@mui/icons-material/EditRounded";
import PushPinIcon from "@mui/icons-material/PushPinRounded";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import EmojiEmotionsIcon from "@mui/icons-material/EmojiEmotionsRounded";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettingsRounded";
import VolumeUpIcon from "@mui/icons-material/VolumeUpRounded";
import VolumeOffIcon from "@mui/icons-material/VolumeOffRounded";
import SearchIcon from "@mui/icons-material/SearchRounded";
import DriveFileRenameOutlineIcon from "@mui/icons-material/DriveFileRenameOutlineRounded";
import SendIcon from "@mui/icons-material/SendRounded";
import LogoutIcon from "@mui/icons-material/LogoutRounded";
import PersonAddAltIcon from "@mui/icons-material/PersonAddAltRounded";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightIcon from "@mui/icons-material/ChevronRightRounded";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDownRounded";

import {
  isPermissionGranted,
  onAction,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import {
  peerApi,
  peerHasLanIp,
  type Conversation,
  type LanHost,
  type Member,
  type Message,
  type Peer,
  type Profile,
} from "../peer";
import {
  MediaAlbum,
  isGridMediaName,
  isImageFileName,
  type AlbumItem,
} from "../MediaAlbum";
import {
  CHUNK_SIZE,
  FILE_CRYPTO_PLAIN,
  b64,
  createGroupKey,
  decryptChunk,
  decryptMessage,
  decryptWithGroupKey,
  fileUsesPlaintext,
  finishHasher,
  newContentHasher,
  encryptMessage,
  encryptWithGroupKey,
  exportPublic,
  fingerprintPublic,
  fromB64,
  plainFileContentKey,
  plainFilenameMeta,
  resolveStoredFilename,
  unwrapContentKey,
  unwrapGroupKey,
  wrapGroupKeyForMembers,
  type Identity,
} from "../crypto";
import { EMOJI_SET, QUICK_REACTIONS, emojiOnlyCount, emojiOnlyFontSize } from "../emoji";
import { EmojiPicker } from "../features/chat/EmojiPicker";
import { getOrCreateIdentity, loadLocal } from "../storage";
import { TaskbarPinTipDialog } from "../features/setup/TaskbarPinTipDialog";
import { matchingCommands, SLASH_COMMANDS, type CommandContext } from "../commands";

const SLASH_NAMES = new Set(SLASH_COMMANDS.map((c) => c.name));
import {
  AnnounceDialog,
  BundleDialog,
  HelpDialog,
  LinkifiedText,
  openExternalLink,
  PollDialog,
  SavedPanel,
  SearchDialog,
  SnippetDialog,
  URL_RE,
  type BundleItem,
} from "../panels";
import CampaignIcon from "@mui/icons-material/CampaignRounded";
import type { SavedItem, ScanResult, TransferLog } from "../peer";
const SettingsScreen = lazy(() =>
  import("../features/settings/SettingsScreen").then((m) => ({ default: m.SettingsScreen }))
);
const CalendarScreen = lazy(() =>
  import("../features/calendar/CalendarScreen").then((m) => ({ default: m.CalendarScreen }))
);
import type {
  CalendarFocusRequest,
  CalendarShareNotify,
} from "../features/calendar/CalendarScreen";
import { FEATURE_GAMES } from "../features";
import { canBroadcastRole } from "../features/profile/roles";
const GamesHub = lazy(() =>
  import("../games/games").then((m) => ({ default: m.GamesHub }))
);
import { hasMatchSession } from "../games/gameSession";
import {
  applyInboundToSession,
  clearPendingMatch,
  type GameDispatchFn,
  type GameMsg,
  type PendingGameInvite,
  type ScribbleStrokeDispatchFn,
} from "../games/games";
import type { ScribbleSyncPayload } from "../games/scribble";
import {
  GameInviteCard,
  matchIdOf,
  parseGameMsg,
  resolveGameCardStatus,
} from "../games/GameInviteCard";

import { RichCard } from "../features/chat/RichCard";

import {
  avatarColor,
  canMutateMessageToday,
  canPreviewFileName,
  conversationPreviewLine,
  dayKey,
  folderTransferBaseName,
  formatBytes,
  formatClock,
  formatDay,
  formatPreviewTime,
  isRawFolderTransferName,
  isTarFolderTransferName,
  lastSeenLabel,
  mimeForName,
  normalizeTransferDisplayName,
  truncate,
} from "../shared/format";
import { PeerAvatar } from "../shared/PeerAvatar";
import { messageAttachmentIds } from "../shared/messageMeta";
import {
  MESSAGE_PAGE_SIZE,
  mergeNewestPage,
  prependOlderPage,
} from "../shared/messagePage";
import {
  BUNDLE_MAX_BYTES,
  BUNDLE_MAX_FILES,
  MAX_FILE_BYTES,
  FILE_FETCH_BATCH,
  type FilePreview,
  type IncomingFileState,
  type OutgoingFileState,
  type StagedFile,
} from "../shared/transferTypes";
import { NavRail, type ShellNav } from "../features/shell/NavRail";
import { ListPane } from "../features/shell/ListPane";
import { getShellNav, getShellTab, setShellNav, setShellTab, ShellMain } from "../features/shell/shellNav";
import { MessageList } from "../features/chat/MessageList";
import { Composer } from "../features/chat/Composer";
import { SelectionActionBar } from "../features/chat/SelectionActionBar";
import type { ChatScreenVm } from "../features/chat/chatVm";
import { ScreenshotAnnotator } from "../features/screenshot/ScreenshotAnnotator";
import { PeerTrustDialogs } from "../features/peers/PeerTrustDialogs";
import { GroupCreateDialog } from "../features/groups/GroupCreateDialog";
import { GroupMembersDialog } from "../features/groups/GroupMembersDialog";
import { ChatProfileDialog } from "../features/chat/ChatProfileDialog";
import { BroadcastChannelInfoDialog } from "../features/chat/BroadcastChannelInfoDialog";
import { useGroupCrypto } from "../features/groups/useGroupCrypto";
import {
  cachePlaintext,
  getCachedPlaintext,
  useMessageDecrypt,
  decryptMessagesBeforePaint,
} from "../features/chat/useMessageDecrypt";
import { useChatSync } from "../features/chat/useChatSync";
import { appLog } from "../shared/appLog";
import { useAnnouncementBoards } from "../features/announcements/useAnnouncementBoards";
import { useGroupAdmin } from "../features/groups/useGroupAdmin";
import { useFileTransfer } from "../features/files/useFileTransfer";
import { FilePreviewDialog } from "../features/files/FilePreviewDialog";
import { FilesPanel } from "../features/files/FilesPanel";
import { SharePeersDialog } from "../features/files/SharePeersDialog";
import { publishTransferProgress } from "../features/files/transferProgressStore";
import {
  canPlayInboundNotificationSound,
  playNotificationSoundFromPref,
  silenceNotificationAudio,
} from "../shared/sound";

/** Banner copy for a stuck outbox row. Firewall wording only when they still look online. */
function shortDeliveryBanner(
  name: string,
  err: string,
  online: boolean
): string {
  const e = err.toLowerCase();
  if (e.includes("fingerprint") || e.includes("identity") || e.includes("keys changed")) {
    return `${name} needs a trust check before messages can deliver.`;
  }
  if (
    e.includes("timeout") ||
    e.includes("timed out") ||
    e.includes("refused") ||
    e.includes("unreachable") ||
    e.includes("firewall") ||
    e.includes("connect") ||
    e.includes("no route")
  ) {
    if (!online) {
      return `${name} is offline. Messages will send when PeerChat is open on their PC.`;
    }
    return `Can't reach ${name}. Ask them to allow PeerChat in Windows Firewall.`;
  }
  if (!online) {
    return `${name} is offline. Messages will send when they're back on the LAN.`;
  }
  return `Message to ${name} was not delivered.`;
}

export function ChatScreen({
  profile: initialProfile,
  identity,
  onSettings,
  version,
  onProfileUpdated,
}: {
  profile: Profile;
  identity: Identity;
  onSettings?: () => void;
  version: string;
  onProfileUpdated?: (p: Profile) => void;
}) {
  const [profile, setProfile] = useState<Profile>(initialProfile);
  useEffect(() => {
    setProfile(initialProfile);
  }, [initialProfile]);
  useEffect(() => {
    appLog("info", "ChatScreen mounted", { profileId: profile.id });
  }, [profile.id]);

  const muiTheme = useTheme();
  const dark = muiTheme.palette.mode === "dark";
  const [peers, setPeers] = useState<Peer[]>([]);
  const [lanHosts, setLanHosts] = useState<LanHost[]>([]);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [taskbarTipOpen, setTaskbarTipOpen] = useState(false);

  useEffect(() => {
    loadLocal<boolean>("peerchat.tray_pin_tip_dismissed")
      .then((dismissed) => {
        if (!dismissed) {
          setTaskbarTipOpen(true);
        }
      })
      .catch(() => {});
  }, []);

  // Title bar badge on top: e.g. "(3) PeerChat v1.0.5"
  const totalUnread = useMemo(
    () => convs.reduce((sum, c) => sum + (c.unread_count || 0), 0),
    [convs]
  );

  useEffect(() => {
    const base = `PeerChat v${version}`;
    const title = totalUnread > 0 ? `(${totalUnread}) ${base}` : base;
    document.title = title;
    void getCurrentWindow().setTitle(title).catch(() => {});
    if (totalUnread === 0) {
      peerApi.clearTrayFlash().catch(() => {});
    }
  }, [totalUnread, version]);
  const [active, setActive] = useState<Conversation | null>(null);
  /** Snapshot of unread count when opening a chat; drives the one-shot Unread chip. */
  const [unreadDivider, setUnreadDivider] = useState<{
    conversationId: string;
    count: number;
  } | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const loadingOlderRef = useRef(false);
  const thumbGenRef = useRef(0);
  const [plain, setPlain] = useState<Record<string, string>>({});
  const [groupKeys, setGroupKeys] = useState<Record<string, Uint8Array>>({});
  // List tab + shell nav live in an external store so switching them does not
  // re-render this screen (the transcript reconciliation was freezing the window).
  const setTab = useCallback((next: number) => {
    setShellTab(next);
  }, []);
  const activeGameRef = useRef(false);
  const [leaveGameNav, setLeaveGameNav] = useState<{
    next: ShellNav;
    after?: () => void;
  } | null>(null);
  const setNav = useCallback((next: ShellNav) => {
    if (getShellNav() === "games" && next !== "games" && activeGameRef.current) {
      setLeaveGameNav({ next });
      return;
    }
    setShellNav(next);
  }, []);
  const [announceBoards, setAnnounceBoards] = useState<Conversation[]>([]);
  const [announceCompose, setAnnounceCompose] = useState({ title: "", body: "" });
  const [announceBusy, setAnnounceBusy] = useState(false);
  const [myDesignation, setMyDesignation] = useState<string>("");
  useEffect(() => {
    peerApi
      .getAppSetting("profile_designation")
      .then((v) => setMyDesignation((v || "").trim()))
      .catch(() => {});
  }, []);
  const [scanning, setScanning] = useState(false);
  const [transfers, setTransfers] = useState<TransferLog[]>([]);
  const [savedItems, setSavedItems] = useState<SavedItem[]>([]);
  const [bundleOpen, setBundleOpen] = useState(false);
  const [bundleBusy, setBundleBusy] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchHits, setSearchHits] = useState<
    { id: string; title: string; detail: string; conversationId?: string; messageId?: string }[]
  >([]);
  /** Message hits for chats-sidebar search (snippet + jump target). */
  const [sidebarMsgHits, setSidebarMsgHits] = useState<
    {
      conversationId: string;
      messageId: string;
      chatTitle: string;
      snippet: string;
      createdAt?: string;
    }[]
  >([]);
  const [sidebarMsgSearchBusy, setSidebarMsgSearchBusy] = useState(false);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [snippetOpen, setSnippetOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [gamesOn, setGamesOn] = useState(false);
  const filePickRef = useRef<HTMLInputElement | null>(null);
  const pauseRef = useRef(false);
  const [chatSearch, setChatSearch] = useState("");
  /** Search inside the open conversation (messages + file names). */
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState("");
  const inChatSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [lastPreviews, setLastPreviews] = useState<Record<string, string>>({});
  const previewCacheRef = useRef<Record<string, { key: string; text: string }>>({});
  const [convMenu, setConvMenu] = useState<{ anchor: HTMLElement; conv: Conversation } | null>(null);

  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [typingLabel, setTypingLabel] = useState<string | null>(null);
  const [emojiAnchor, setEmojiAnchor] = useState<HTMLElement | null>(null);
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);

  const [groupOpen, setGroupOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [groupPick, setGroupPick] = useState<string[]>([]);
  const [renameDraft, setRenameDraft] = useState("");
  const MAX_PINNED_MESSAGES_PER_CHAT = 3;
  const [status, setStatus] = useState("");
  /** Keep last non-empty toast text so severity/color don’t flash to “info” during exit. */
  const lastStatusRef = useRef("");
  const statusClearRef = useRef<number | null>(null);
  useEffect(() => {
    if (status) lastStatusRef.current = status;
    if (!status) return;
    if (statusClearRef.current) window.clearTimeout(statusClearRef.current);
    // Keep in sync with Snackbar autoHideDuration below.
    statusClearRef.current = window.setTimeout(() => setStatus(""), 5500);
    return () => {
      if (statusClearRef.current) window.clearTimeout(statusClearRef.current);
    };
  }, [status]);
  const toastText = status || lastStatusRef.current;
  const [pinOpen, setPinOpen] = useState<Peer | null>(null);
  const [identityReview, setIdentityReview] = useState<Peer | null>(null);
  const identityDismissedRef = useRef<Set<string>>(new Set());
  const identityAcceptingRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      identityReview &&
      peers.some((p) => p.user_id === identityReview.user_id && p.identity_changed)
    ) {
      return;
    }
    const next = peers.find(
      (p) =>
        p.identity_changed &&
        p.user_id !== identityAcceptingRef.current &&
        !identityDismissedRef.current.has(p.user_id)
    );
    setIdentityReview(next ?? null);
  }, [peers, identityReview]);
  /** Inbound first message from someone you have not trusted/pinned yet. */
  const [firstContact, setFirstContact] = useState<{
    peer: Peer;
    conversationId: string;
  } | null>(null);
  /** Outbox TCP/firewall failure while UDP still shows the peer online. */
  const [dmDeliveryHint, setDmDeliveryHint] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const peerId = active?.kind === "dm" ? active.peer_id : null;
    if (!peerId) {
      setDmDeliveryHint(null);
      return;
    }
    const poll = () => {
      void peerApi
        .peerDeliveryError(peerId)
        .then((row) => {
          if (cancelled) return;
          const err = (row?.last_error || "").trim();
          setDmDeliveryHint(err || null);
        })
        .catch(() => {
          if (!cancelled) setDmDeliveryHint(null);
        });
    };
    poll();
    const t = window.setInterval(poll, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [active?.id, active?.kind, active?.peer_id]);

  const [members, setMembers] = useState<Member[]>([]);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [broadcastInfoOpen, setBroadcastInfoOpen] = useState(false);
  const [addPick, setAddPick] = useState<string[]>([]);

  const [filePreview, setFilePreview] = useState<FilePreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [outgoingFile, setOutgoingFile] = useState<OutgoingFileState | null>(null);
  const [incomingFile, setIncomingFile] = useState<IncomingFileState | null>(null);

  // Mirror transfer progress into a throttled store so list rows can subscribe narrowly.
  useEffect(() => {
    publishTransferProgress({ incoming: incomingFile }, true);
  }, [incomingFile]);
  useEffect(() => {
    publishTransferProgress({ outgoing: outgoingFile }, true);
  }, [outgoingFile]);

  const [msgMenu, setMsgMenu] = useState<{ anchor: HTMLElement; message: Message } | null>(null);
  /** WhatsApp-style multi-select for bulk delete. */
  const [msgSelecting, setMsgSelecting] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteBusy, setBulkDeleteBusy] = useState(false);
  const [selectionBusy, setSelectionBusy] = useState(false);
  const [msgInfo, setMsgInfo] = useState<{
    loading: boolean;
    error?: string;
    recipients: Array<{
      user_id: string;
      display_name: string;
      delivered_at?: string | null;
      read_at?: string | null;
    }>;
  } | null>(null);
  const [forwardMessages, setForwardMessages] = useState<Message[]>([]);
  const [forwardPick, setForwardPick] = useState<string[]>([]);
  const [forwardQuery, setForwardQuery] = useState("");
  const [clearChatTarget, setClearChatTarget] = useState<Conversation | null>(null);
  const [clearIncludeFiles, setClearIncludeFiles] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    body: string;
    confirmLabel?: string;
    danger?: boolean;
    busy?: boolean;
    resolve: (ok: boolean) => void;
  } | null>(null);

  /** In-app confirm (replaces window.confirm — which can race / feel pre-deleted in WebView). */
  function askConfirm(opts: {
    title: string;
    body: string;
    confirmLabel?: string;
    danger?: boolean;
  }): Promise<boolean> {
    return new Promise((resolve) => {
      setConfirmDialog({
        title: opts.title,
        body: opts.body,
        confirmLabel: opts.confirmLabel,
        danger: opts.danger,
        busy: false,
        resolve,
      });
    });
  }

  function closeConfirmDialog(ok: boolean) {
    setConfirmDialog((cur) => {
      if (cur) cur.resolve(ok);
      return null;
    });
  }

  const [fileNames, setFileNames] = useState<Record<string, string>>({});
  const [fileSizes, setFileSizes] = useState<Record<string, number>>({});
  const [fileThumbs, setFileThumbs] = useState<Record<string, string>>({});
  /** Tracks which file IDs have a saved local_path (non-empty string = downloaded). */
  const [fileLocalPaths, setFileLocalPaths] = useState<Record<string, string>>({});
  /** Attachment ids whose on-disk presence has been resolved via getFiles. */
  const [fileMetaReady, setFileMetaReady] = useState<Record<string, true>>({});
  const thumbInflightRef = useRef<Set<string>>(new Set());
  const [screenshotCaptureId, setScreenshotCaptureId] = useState<string | null>(null);
  const [screenshotBusy, setScreenshotBusy] = useState(false);
  const screenshotSessionRef = useRef<string | null>(null);
  const [pendingShareFiles, setPendingShareFiles] = useState<string[]>([]);
  const [shareBusy, setShareBusy] = useState(false);
  const [scanWarn, setScanWarn] = useState<{
    detail: string;
    title?: string;
    body?: string;
    proceedLabel?: string;
    onProceed: () => void;
    onCancel?: () => void;
  } | null>(null);
  const [dragOverChat, setDragOverChat] = useState(false);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const stickToBottomRef = useRef(true);
  const ignoreScrollRef = useRef(false);
  const highlightMsgIdRef = useRef<string | null>(null);
  const bottomSentinelRef = useRef<HTMLDivElement | null>(null);
  /** Hide scroller until first bottom-pin so chat never flashes at the top. */
  const [chatPaintReady, setChatPaintReady] = useState(true);
  const groupUnlockWarnedRef = useRef<string | null>(null);
  const [highlightMsgId, setHighlightMsgId] = useState<string | null>(null);
  const [chatInfoOpen, setChatInfoOpen] = useState(false);
  const [chatInfoTab, setChatInfoTab] = useState(0);
  const convsRef = useRef(convs);
  convsRef.current = convs;

  // Ref for the active game's inbound message dispatcher (set by each game component)
  const gameDispatchRef = useRef<GameDispatchFn | null>(null);
  const gameStrokeSyncRef = useRef<ScribbleStrokeDispatchFn | null>(null);
  /** Avoid re-applying the same encrypted game_move on every inbox tick. */
  const appliedGameMsgIdsRef = useRef<Set<string>>(new Set());
  /** Serialize async game_move inbox decryption so rapid bursts never double-dispatch. */
  const gameInboxQueueRef = useRef<Promise<void>>(Promise.resolve());
  /** Ignore historical finished-match rows from before this session on first inbox tick. */
  const gameSessionStartedAtRef = useRef<string>(new Date().toISOString());
  /** Track matchIds we already auto-replied resign to (ghost rematch / round_start). */
  const ghostResignSentRef = useRef<Set<string>>(new Set());
  const sendGameMsgRef = useRef<((peerId: string, msg: GameMsg) => Promise<void>) | null>(null);
  const [pendingGameInvite, setPendingGameInvite] = useState<PendingGameInvite | null>(null);
  const [gameInviteBusy, setGameInviteBusy] = useState(false);
  const [pendingCalendarFocus, setPendingCalendarFocus] =
    useState<CalendarFocusRequest | null>(null);

  const scroller = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLInputElement | null>(null);

  // Land the caret in the composer whenever a person or group chat is opened.
  useEffect(() => {
    if (!active?.id) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        composerRef.current?.focus();
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [active?.id]);
  const olderScrollAnchorRef = useRef<{ height: number; top: number } | null>(null);
  const chatSearchRef = useRef<HTMLInputElement | null>(null);
  const groupKeysRef = useRef(groupKeys);
  groupKeysRef.current = groupKeys;
  const peersRef = useRef(peers);
  peersRef.current = peers;
  const [groupKeyHistory, setGroupKeyHistory] = useState<Record<string, Uint8Array[]>>({});
  const groupKeyHistoryRef = useRef(groupKeyHistory);
  groupKeyHistoryRef.current = groupKeyHistory;
  const abortSendRef = useRef(false);
  const abortOpenRef = useRef(false);
  /** Soft-pause receive (keeps partial progress); cancel uses abortOpenRef + discard. */
  const pauseOpenRef = useRef(false);
  const cancelReceiveRef = useRef(false);
  const queueAbortRef = useRef(false);
  const activeRef = useRef<Conversation | null>(null);
  const textRef = useRef("");
  const draftsRef = useRef<Record<string, string>>({});
  const stagedFilesRef = useRef<StagedFile[]>([]);
  const stagedDraftsRef = useRef<Record<string, StagedFile[]>>({});
  const typingDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingTtlRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    textRef.current = text;
  }, [text]);
  useEffect(() => {
    stagedFilesRef.current = stagedFiles;
    if (activeRef.current?.id) {
      stagedDraftsRef.current[activeRef.current.id] = stagedFiles;
    }
  }, [stagedFiles]);

  const others = useMemo(
    () =>
      peers.filter(
        (p) => p.user_id !== profile.id && !p.blocked && peerHasLanIp(p)
      ),
    [peers, profile.id]
  );

  // Sidebar search: Chats section = name/title matches only. Message hits are listed separately.
  const filteredConvs = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return convs;
    return convs.filter((c) => {
      const title = (c.kind === "dm" ? c.peer_name : c.title) || "";
      return title.toLowerCase().includes(q);
    });
  }, [convs, chatSearch]);

  const isAdmin = useMemo(
    () =>
      !!active &&
      active.kind === "group" &&
      members.some((m) => m.user_id === profile.id && m.role === "admin"),
    [active, members, profile.id]
  );

  const inGroup =
    active?.kind !== "group" || !membersLoaded || members.some((m) => m.user_id === profile.id);

  const isAnnounceBoard = !!active && (active.id === "board:org" || active.id.startsWith("board:team:"));
  const canBroadcast = isAnnounceBoard ? canBroadcastRole(myDesignation) : true;

  const canAddMembers =
    !!active &&
    active.kind === "group" &&
    inGroup &&
    !isAnnounceBoard &&
    (isAdmin || active.members_can_add !== false);

  const {
    adoptGroupKey,
    decryptGroupMessageText,
    ensureGroupKey,
    persistMyGroupWrap,
    syncGroupKeyIfRotated,
  } = useGroupCrypto({
    identity,
    profile,
    peers,
    groupKeysRef,
    groupKeyHistoryRef,
    setGroupKeys,
    setGroupKeyHistory,
  });

  const { ensureAnnounceBoards } = useAnnouncementBoards({
    profile,
    identity,
    peers,
    ensureGroupKey,
    setAnnounceBoards,
    setStatus,
  });

  useEffect(() => {
    void ensureAnnounceBoards();
  }, [ensureAnnounceBoards]);

  useEffect(() => {
    if (peers.length > 0) {
      void ensureAnnounceBoards();
    }
  }, [peers.length, ensureAnnounceBoards]);

  async function resolveMemberIds(conv: Conversation): Promise<string[]> {
    if (conv.kind === "dm" && conv.peer_id) return [conv.peer_id, profile.id];
    return peerApi.memberIds(conv.id);
  }

  const { refresh } = useChatSync({
    setScanning,
    setPeers,
    setConvs,
    setLanHosts,
    setTransfers,
    setSavedItems,
    setGamesOn,
    setActive,
  });

  const [scanFreq, setScanFreq] = useState("1m");

  useEffect(() => {
    peerApi
      .getAppSetting("scan_frequency")
      .then((v) => {
        if (v) setScanFreq(v);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh().catch(console.error);
    let ms = 60_000;
    if (scanFreq === "30s") ms = 30_000;
    else if (scanFreq === "1m") ms = 60_000;
    else if (scanFreq === "5m") ms = 300_000;
    else if (scanFreq === "10m") ms = 600_000;
    else if (scanFreq === "manual") return;

    const t = setInterval(() => refresh().catch(() => {}), ms);
    return () => clearInterval(t);
  }, [scanFreq]);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const gkNext: Record<string, Uint8Array> = {};
      for (const c of convs) {
        if (c.kind !== "group" || !c.last_message_kind || groupKeys[c.id]) continue;
        try {
          const wrap = await peerApi.getGroupKey(c.id);
          if (wrap) gkNext[c.id] = unwrapGroupKey(wrap, identity);
        } catch {
          /* locked or missing */
        }
      }
      if (!cancel && Object.keys(gkNext).length) {
        groupKeysRef.current = { ...groupKeysRef.current, ...gkNext };
        setGroupKeys((g) => ({ ...g, ...gkNext }));
      }

      const keys = { ...groupKeys, ...gkNext };
      const next: Record<string, string> = {};
      for (const c of convs) {
        const kind = c.last_message_kind;
        if (!kind) {
          next[c.id] = "";
          continue;
        }
        if (kind === "file_notice") {
          const sid = c.last_message_sender || "";
          const senderName =
            sid === profile.id
              ? "You"
              : c.kind === "dm"
                ? c.peer_name || "Contact"
                : peers.find((p) => p.user_id === sid)?.display_name || "Member";
          next[c.id] = conversationPreviewLine(
            kind,
            "",
            profile.id,
            c.last_message_sender,
            senderName,
            c.kind === "group"
          );
          continue;
        }
        const ct = c.last_message_ciphertext;
        if (!ct) {
          next[c.id] = kind === "system" ? "Group update" : "";
          continue;
        }
        const msgKey = `${c.id}:${c.last_message_at || ""}:${ct}`;
        let plainText = "";
        const cachedPreview = previewCacheRef.current[c.id];
        if (cachedPreview && cachedPreview.key === msgKey) {
          plainText = cachedPreview.text;
        } else {
          try {
            const stub: Message = {
              id: "preview",
              conversation_id: c.id,
              sender_id: c.last_message_sender || "",
              kind,
              ciphertext: ct,
              nonce: c.last_message_nonce || "",
              wrapped_keys: c.last_message_wrapped_keys || {},
              signature: "",
              created_at: c.last_message_at || "",
            };
            if (c.kind === "group") {
              const gk = keys[c.id];
              if (!gk) {
                next[c.id] = "…";
                continue;
              }
              plainText = await decryptGroupMessageText(stub);
            } else if (c.peer_id) {
              plainText = await decryptMessage(
                { ...stub, wrapped_keys: stub.wrapped_keys || {} },
                profile.id,
                identity
              );
            }
          } catch {
            plainText = "";
          }
          previewCacheRef.current[c.id] = { key: msgKey, text: plainText };
        }
        const sid = c.last_message_sender || "";
        const senderName =
          sid === profile.id
            ? "You"
            : c.kind === "dm"
              ? c.peer_name || "Contact"
              : peers.find((p) => p.user_id === sid)?.display_name || "Member";
        next[c.id] = conversationPreviewLine(
          kind,
          plainText,
          profile.id,
          c.last_message_sender,
          senderName,
          c.kind === "group"
        );
      }
      if (!cancel) {
        setLastPreviews((prev) => {
          const nextKeys = Object.keys(next);
          if (
            nextKeys.length === Object.keys(prev).length &&
            nextKeys.every((k) => prev[k] === next[k])
          ) {
            return prev;
          }
          return next;
        });
      }
    })();
    return () => {
      cancel = true;
    };
  }, [convs, peers, groupKeys, groupKeyHistory, identity, profile.id]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setTab(1);
        requestAnimationFrame(() => chatSearchRef.current?.focus());
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Chats sidebar: collect exact message hits (snippet + jump), not just conversation ids.
  useEffect(() => {
    const q = chatSearch.trim().toLowerCase();
    if (getShellTab() !== 1 || q.length < 2) {
      setSidebarMsgHits([]);
      setSidebarMsgSearchBusy(false);
      return;
    }
    let cancel = false;
    setSidebarMsgSearchBusy(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        const hits: {
          conversationId: string;
          messageId: string;
          chatTitle: string;
          snippet: string;
          createdAt?: string;
        }[] = [];
        const TOTAL_CAP = 30;
        const PER_CHAT_CAP = 4;
        const SCAN_CAP = 200;

        for (const c of convs) {
          if (cancel || hits.length >= TOTAL_CAP) break;
          const chatTitle =
            c.kind === "dm" ? c.peer_name || "Direct" : c.title || "Group";
          try {
            if (c.kind === "group") {
              try {
                await ensureGroupKey(c.id);
              } catch {
                continue;
              }
            }
            let beforeSortKey: string | null = null;
            let beforeId: string | null = null;
            let scanned = 0;
            let perChat = 0;
            while (perChat < PER_CHAT_CAP && scanned < SCAN_CAP && hits.length < TOTAL_CAP) {
              const page = await peerApi.listMessages(c.id, {
                limit: MESSAGE_PAGE_SIZE,
                beforeSortKey,
                beforeId,
              });
              if (cancel || !page.messages.length) break;
              scanned += page.messages.length;
              // Newest first within page.
              for (const m of [...page.messages].reverse()) {
                if (m.kind === "file_notice" || m.kind === "deleted" || m.kind === "poll_vote") {
                  continue;
                }
                let textBody = "";
                try {
                  const senderPub =
                    m.sender_id === profile.id
                      ? exportPublic(identity).ed25519_public
                      : peers.find((p) => p.user_id === m.sender_id)?.ed25519_public;
                  textBody =
                    c.kind === "group"
                      ? await decryptGroupMessageText(m)
                      : await decryptMessage(
                          { ...m, wrapped_keys: m.wrapped_keys || {} },
                          profile.id,
                          identity,
                          senderPub
                        );
                } catch {
                  continue;
                }
                if (!textBody.toLowerCase().includes(q)) continue;
                const idx = textBody.toLowerCase().indexOf(q);
                const start = Math.max(0, idx - 24);
                const end = Math.min(textBody.length, idx + q.length + 48);
                const snippet =
                  (start > 0 ? "…" : "") +
                  textBody.slice(start, end).replace(/\s+/g, " ").trim() +
                  (end < textBody.length ? "…" : "");
                hits.push({
                  conversationId: c.id,
                  messageId: m.id,
                  chatTitle,
                  snippet,
                  createdAt: m.created_at,
                });
                perChat += 1;
                if (perChat >= PER_CHAT_CAP || hits.length >= TOTAL_CAP) break;
              }
              if (!page.has_more_older) break;
              const oldest = page.messages[0]!;
              beforeSortKey = oldest.sort_at || oldest.created_at;
              beforeId = oldest.id;
            }
          } catch {
            /* skip locked conversation */
          }
        }
        if (!cancel) {
          setSidebarMsgHits(hits);
          setSidebarMsgSearchBusy(false);
        }
      })();
    }, 280);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSearch, convs, identity, profile.id]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<{
      conversation_id?: string;
      from_name?: string;
      from_id?: string;
      kind?: string;
      fresh?: boolean;
    }>("inbox-updated", (ev) => {
      const p = ev.payload || {};
      const cid = p.conversation_id || "";
      const fromId = p.from_id || "";
      const kind = p.kind || "";
      // Redelivery / catch-up on launch sets fresh=false — must not beep.
      const isFresh = p.fresh === true;
      void (async () => {
        await refresh().catch(() => {});
        if (!cid || fromId === profile.id) return;
        if (kind === "reaction" || kind === "pin" || kind === "unpin" || kind === "deleted") return;
        if (kind === "system" || kind === "group_event") return;

        // Fresh inbound only. Skip while focused, tray-hidden, or in startup quiet
        // (OS toast owns tray alerts; catch-up must not stack chimes).
        // Game messages handle invite-only sound/toast after decrypt so moves/retries never chime.
        if (isFresh && kind !== "game_move") {
          try {
            const winFocused = await getCurrentWindow()
              .isFocused()
              .catch(() => document.hasFocus());
            if (
              canPlayInboundNotificationSound({ windowFocused: winFocused })
            ) {
              const isMuted = convsRef.current.find((c) => c.id === cid)?.muted;
              if (!isMuted) {
                const soundPref = await peerApi
                  .getAppSetting("notification_sound")
                  .catch(() => "chime");
                playNotificationSoundFromPref(soundPref);
              }
            }
          } catch {
            /* ignore sound errors */
          }
        }

        // Decrypt game_move and apply the full chronological stream (not one-of-each).
        // Scribble round_start/guess/timeout must not be dropped or rounds never start.
        if (kind === "game_move") {
          gameInboxQueueRef.current = gameInboxQueueRef.current
            .then(async () => {
              try {
                const page = await peerApi.listMessages(cid, { limit: MESSAGE_PAGE_SIZE });
                const msgs = page.messages;
                const gameRows = msgs.filter((m) => m.kind === "game_move" && m.sender_id === fromId);
                if (!gameRows.length) return;
                const peerList = await peerApi.listPeers();
                const peer = peerList.find((x) => x.user_id === fromId);
                if (!peer) return;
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
                  "hint",
                  "word_skip",
                  "guess",
                  "wrong",
                  "correct",
                  "timeout",
                  "clear",
                  "round_ack",
                  "round_query",
                ]);
                type ParsedRow = { id: string; msg: GameMsg; sortAt: string };
                const parsed: ParsedRow[] = [];
                // Newest page is ASC; take a wider tail so burst moves / round_start survive.
                for (const row of gameRows.slice(-24)) {
                  if (appliedGameMsgIdsRef.current.has(row.id)) continue;
                  try {
                    const senderPub =
                      row.sender_id === profile.id
                        ? exportPublic(identity).ed25519_public
                        : peer.ed25519_public;
                    const plaintext = await decryptMessage(
                      { ...row, wrapped_keys: row.wrapped_keys || {} },
                      profile.id,
                      identity,
                      senderPub
                    );
                    const msg = JSON.parse(plaintext) as GameMsg;
                    const t = (msg.payload as { type?: string })?.type;
                    if (!t || !INTERESTING.has(t)) continue;
                    parsed.push({
                      id: row.id,
                      msg,
                      sortAt: row.sort_at || row.created_at,
                    });
                  } catch {
                    /* skip undecryptable */
                  }
                }
                if (!parsed.length) return;
                parsed.sort(
                  (a, b) =>
                    a.sortAt.localeCompare(b.sortAt) || a.id.localeCompare(b.id)
                );
                const newestMatchId = matchIdOf(parsed[parsed.length - 1]!.msg);
                const sessionStart = gameSessionStartedAtRef.current;
                const GAME_LABELS: Record<GameMsg["game"], string> = {
                  ttt: "Tic-Tac-Toe",
                  rps: "Rock Paper Scissors",
                  dab: "Dots and Boxes",
                  scribble: "Scribble",
                };
                let inviteNotify: { game: GameMsg["game"]; peerName: string } | null = null;
                // UI handles only the currently active game; anything else falls back to session store.
                for (const { id, msg, sortAt } of parsed) {
                  if (appliedGameMsgIdsRef.current.has(id)) continue;
                  appliedGameMsgIdsRef.current.add(id);
                  // On first inbox tick after restart, skip older rows from unrelated past matches.
                  const rowMatchId = matchIdOf(msg);
                  if (
                    sortAt < sessionStart &&
                    newestMatchId &&
                    rowMatchId &&
                    rowMatchId !== newestMatchId
                  ) {
                    continue;
                  }
                  const msgType = (msg.payload as { type?: string })?.type;
                  if (isFresh && msgType === "invite") {
                    inviteNotify = { game: msg.game, peerName: peer.display_name };
                  }
                  const handled = gameDispatchRef.current?.(fromId, msg) === true;
                  if (!handled) {
                    // If peer clicked Rematch or retried round_start after we already left,
                    // reply resign once so they exit immediately instead of retrying for 60s.
                    if (
                      (msgType === "rematch" || msgType === "round_start") &&
                      rowMatchId &&
                      !hasMatchSession(msg.game, rowMatchId)
                    ) {
                      if (!ghostResignSentRef.current.has(rowMatchId)) {
                        ghostResignSentRef.current.add(rowMatchId);
                        void sendGameMsgRef.current?.(fromId, {
                          game: msg.game,
                          payload: { type: "resign", matchId: rowMatchId },
                        });
                      }
                      continue;
                    }
                    applyInboundToSession(fromId, msg, peerList, profile.id);
                  }
                }

                // Notify + chime ONLY on fresh game invites (never on moves/retries/acks).
                if (inviteNotify) {
                  const title = "Game invite";
                  const body = `${inviteNotify.peerName} invited you to ${GAME_LABELS[inviteNotify.game]}`;
                  setStatus(body);
                  try {
                    const isMuted = convsRef.current.find((c) => c.id === cid)?.muted;
                    if (!isMuted) {
                      const soundPref = await peerApi
                        .getAppSetting("notification_sound")
                        .catch(() => "chime");
                      playNotificationSoundFromPref(soundPref);
                    }
                  } catch {
                    /* ignore sound errors */
                  }
                  try {
                    const granted = await isPermissionGranted();
                    if (granted) {
                      sendNotification({ title, body });
                    }
                  } catch {
                    /* ignore OS toast errors */
                  }
                }
              } catch {
                /* ignore malformed game messages */
              }
            })
            .catch(() => {});
          return;
        }

        // Surface first contact from an untrusted peer so inbound DMs are obvious.
        if (
          fromId &&
          kind !== "system" &&
          kind !== "group_event" &&
          kind !== "calendar_share"
        ) {
          try {
            const peerList = await peerApi.listPeers();
            const peer = peerList.find((x) => x.user_id === fromId);
            if (peer && !peer.pinned && !peer.blocked) {
              setNav("chats");
              setTab(1);
              setFirstContact({ peer, conversationId: cid });
            }
          } catch {
            /* ignore */
          }
        }
        // OS toasts are owned by Rust (desktop_notify_if_needed) to avoid duplicates.
      })();
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [profile.id, identity]);

  // Calendar due-soon toasts (works even when Calendar nav is not open).
  useEffect(() => {
    const tick = () => {
      void peerApi.pollCalendarDue().catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Hide-to-tray: stop any Web Audio so a chime cannot keep ringing in the background.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") silenceNotificationAudio();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    if (!msgSelecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (bulkDeleteBusy || selectionBusy) return;
        e.preventDefault();
        exitMsgSelection();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [msgSelecting, bulkDeleteBusy, selectionBusy]);

  // Toast click: Rust tray toasts + onAction when a listener is registered.
  useEffect(() => {
    let unAction: { unregister: () => Promise<void> } | undefined;
    let unListen: (() => void) | undefined;
    const openFromNotify = (conversationId?: string) => {
      void getCurrentWindow().show().catch(() => {});
      void getCurrentWindow().setFocus().catch(() => {});
      setNav("chats");
      setTab(1);
      if (!conversationId) return;
      const conv =
        convsRef.current.find((c) => c.id === conversationId) ||
        (activeRef.current?.id === conversationId ? activeRef.current : null);
      if (conv) selectConversation(conv);
      else {
        peerApi.listConversations().then((list) => {
          const found = list.find((c) => c.id === conversationId);
          if (found) selectConversation(found);
        }).catch(() => {});
      }
    };
    onAction((event) => {
      const extra = event.notification?.extra as Record<string, unknown> | undefined;
      const cid = typeof extra?.conversation_id === "string" ? extra.conversation_id : "";
      openFromNotify(cid || undefined);
    })
      .then((fn) => {
        unAction = fn;
      })
      .catch(() => {});
    listen<{ conversation_id?: string }>("notification-open", (ev) => {
      openFromNotify(ev.payload?.conversation_id);
    }).then((fn) => {
      unListen = fn;
    });
    return () => {
      unListen?.();
      void unAction?.unregister();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<{ conversation_id?: string; user_id?: string; display_name?: string }>(
      "peer-typing",
      (ev) => {
        const p = ev.payload;
        if (!p?.conversation_id || p.conversation_id !== activeRef.current?.id) return;
        if (p.user_id === profile.id) return;
        const name = (p.display_name || "Someone").trim() || "Someone";
        setTypingLabel(`${name} is typing…`);
        if (typingTtlRef.current) clearTimeout(typingTtlRef.current);
        typingTtlRef.current = setTimeout(() => setTypingLabel(null), 3000);
      }
    ).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
      if (typingTtlRef.current) clearTimeout(typingTtlRef.current);
      if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
    };
  }, [profile.id]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<ScribbleSyncPayload & { user_id?: string }>("peer-game-sync", (ev) => {
      const p = ev.payload;
      if (!p?.matchId || !p.op) return;
      const fromId = p.user_id || "";
      if (!fromId || fromId === profile.id) return;
      gameStrokeSyncRef.current?.(fromId, p);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [profile.id]);

  useEffect(() => {
    if (!active) {
      setChatPaintReady(true);
      return;
    }
    const conv = active;
    let cancel = false;
    stickToBottomRef.current = true;
    setShowJumpToLatest(false);
    setChatPaintReady(true);
    setMessages([]);
    setHasMoreOlder(false);
    setMembers([]);
    setMembersLoaded(conv.kind !== "group");
    setMembersOpen(false);
    setAddPick([]);
    setReplyTo(null);
    setEditingMessage(null);
    setTypingLabel(null);
    setRenameDraft(conv.title || "");
    setText(draftsRef.current[conv.id] ?? "");
    clearStagedFiles();
    thumbGenRef.current += 1;

    async function pull(isInitial = false) {
      if (conv.kind === "group") {
        try {
          if (!cancel) {
            if (conv.id === "board:org" || conv.id.startsWith("board:")) {
              await ensureAnnounceBoards();
            }
            await ensureGroupKey(conv.id);
            await syncGroupKeyIfRotated(conv.id);
          }
        } catch (err) {
          console.error(err);
          if (
            !cancel &&
            isInitial &&
            !groupKeysRef.current[conv.id] &&
            groupUnlockWarnedRef.current !== conv.id
          ) {
            groupUnlockWarnedRef.current = conv.id;
            setStatus("Couldn't unlock this group");
          }
        }
      }
      if (conv.kind === "group") {
        try {
          let list = await peerApi.listMembers(conv.id);
          // Incomplete local roster (e.g. only self) — request authoritative sync.
          if (isInitial && list.length <= 1) {
            appLog("info", "[GroupSync:pull:request_roster]", {
              group_id: conv.id,
              member_id: profile.id,
              local_count: list.length,
            });
            try {
              await peerApi.requestGroupSync(conv.id);
              await new Promise((r) => setTimeout(r, 400));
              list = await peerApi.listMembers(conv.id);
            } catch (e) {
              appLog("warn", "[GroupSync:pull:request_roster_err]", {
                group_id: conv.id,
                err: String(e),
              });
            }
          }
          if (!cancel) {
            setMembers((prev) => {
              if (
                prev.length === list.length &&
                prev.every(
                  (m, i) =>
                    m.user_id === list[i].user_id &&
                    m.role === list[i].role &&
                    m.display_name === list[i].display_name
                )
              ) {
                return prev;
              }
              return list;
            });
            setMembersLoaded(true);
          }
        } catch (err) {
          console.error(err);
        }
      }
      const page = await peerApi.listMessages(conv.id, { limit: MESSAGE_PAGE_SIZE });
      if (cancel) return;
      const msgs = Array.isArray(page?.messages) ? page.messages : [];
      // Decrypt BEFORE setMessages so inbound bubbles never paint as "…".
      // Sender already caches via rememberPlain; receiver must do the same here.
      try {
        const plainPatch = await decryptMessagesBeforePaint({
          messages: msgs,
          kind: conv.kind,
          myId: profile.id,
          identity,
          peers,
          decryptGroupMessageText,
        });
        if (!cancel && Object.keys(plainPatch).length) {
          setPlain((prev) => ({ ...prev, ...plainPatch }));
        }
      } catch (err) {
        appLog("warn", "[Decrypt:pull_before_paint_err]", {
          conversation_id: conv.id,
          err: String(err),
        });
      }
      if (cancel) return;
      if (isInitial) {
        setMessages(msgs);
        setHasMoreOlder(!!page?.has_more_older);
      } else {
        // Merge newest page into existing history (keep older pages loaded in memory).
        setMessages((prev) => {
          const merged = mergeNewestPage(prev, msgs);
          if (
            merged.length === prev.length &&
            merged.every(
              (m, i) =>
                m.id === prev[i].id &&
                m.kind === prev[i].kind &&
                m.delivered === prev[i].delivered &&
                m.pinned === prev[i].pinned &&
                (m.edited_at || "") === (prev[i].edited_at || "") &&
                m.queued === prev[i].queued &&
                m.failed === prev[i].failed
            )
          ) {
            return prev;
          }
          return merged;
        });
      }
      if (isInitial) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (cancel) return;
            if (stickToBottomRef.current && !highlightMsgId) scrollChatToBottom("auto");
            setChatPaintReady(true);
          });
        });
      }
    }

    pull(true).catch((err) => {
      console.error(err);
      if (!cancel) setChatPaintReady(true);
    });
    const t = setInterval(() => pull(false).catch(() => {}), 4000);
    let unlisten: (() => void) | undefined;
    listen("inbox-updated", () => {
      pull(false).catch(() => {});
    }).then((fn) => {
      if (cancel) fn();
      else unlisten = fn;
    });
    return () => {
      cancel = true;
      clearInterval(t);
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  // Group key readiness: adopt wraps as soon as they land, and re-wrap for peers
  // that request sync when we have no stored wrap for them.
  useEffect(() => {
    let cancelled = false;
    const unsubs: Array<() => void> = [];
    /** Debounce + single-flight per conversation so board wrap storms don't freeze the UI. */
    const keyUpdateTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const keyUpdateInflight = new Map<string, Promise<void>>();
    const keyUpdateBurstLogged = new Set<string>();

    const runGroupKeyUpdate = (cid: string) => {
      const existing = keyUpdateInflight.get(cid);
      if (existing) return existing;
      const work = (async () => {
        try {
          await syncGroupKeyIfRotated(cid);
          await ensureGroupKey(cid);
        } catch (err) {
          appLog("warn", "[GroupCrypto:event:group-key-updated:err]", {
            group_id: cid,
            err: String(err),
          });
        } finally {
          keyUpdateInflight.delete(cid);
        }
      })();
      keyUpdateInflight.set(cid, work);
      return work;
    };

    listen<{ conversation_id?: string; member_id?: string }>("group-key-updated", (ev) => {
      const cid = ev.payload?.conversation_id || "";
      if (!cid) return;
      // Log once per burst/window instead of every emit (was tens of thousands of IPC writes).
      if (!keyUpdateBurstLogged.has(cid)) {
        keyUpdateBurstLogged.add(cid);
        appLog("debug", "[GroupCrypto:event:group-key-updated:burst]", {
          group_id: cid,
          member_id: ev.payload?.member_id || profile.id,
        });
        setTimeout(() => keyUpdateBurstLogged.delete(cid), 5000);
      }
      const prev = keyUpdateTimers.get(cid);
      if (prev) clearTimeout(prev);
      keyUpdateTimers.set(
        cid,
        setTimeout(() => {
          keyUpdateTimers.delete(cid);
          void runGroupKeyUpdate(cid);
        }, 400)
      );
    }).then((fn) => {
      if (cancelled) fn();
      else unsubs.push(fn);
    });

    listen<{
      conversation_id?: string;
      requester_id?: string;
      requester_name?: string;
    }>("group-sync-request", (ev) => {
      const cid = ev.payload?.conversation_id || "";
      const requesterId = ev.payload?.requester_id || "";
      if (!cid || !requesterId) return;
      appLog("info", "[GroupCrypto:event:group-sync-request]", {
        group_id: cid,
        requester_id: requesterId,
        member_id: profile.id,
      });
      void (async () => {
        try {
          // Only re-wrap for people already on the roster — never enroll outsiders.
          let memberIds: string[] = [];
          try {
            memberIds = await peerApi.memberIds(cid);
          } catch {
            /* ignore */
          }
          if (!memberIds.includes(requesterId)) {
            appLog("warn", "[GroupCrypto:repair:not_member]", {
              group_id: cid,
              requester_id: requesterId,
            });
            return;
          }
          const gk = await ensureGroupKey(cid);
          if (!gk) {
            appLog("warn", "[GroupCrypto:repair:no_local_key]", {
              group_id: cid,
              requester_id: requesterId,
            });
            return;
          }
          let allPeers = peersRef.current;
          let peer = allPeers.find((p) => p.user_id === requesterId);
          if (!peer?.x25519_public) {
            try {
              allPeers = await peerApi.listPeers();
              peer = allPeers.find((p) => p.user_id === requesterId);
            } catch {
              /* ignore */
            }
          }
          if (!peer?.x25519_public) {
            appLog("warn", "[GroupCrypto:repair:missing_pub]", {
              group_id: cid,
              requester_id: requesterId,
            });
            return;
          }
          const wraps = wrapGroupKeyForMembers(gk, identity, {
            [requesterId]: peer.x25519_public,
          });
          const wrap = wraps[requesterId];
          if (!wrap) return;
          await peerApi.repairGroupMemberKey(cid, requesterId, wrap);
          appLog("info", "[GroupCrypto:repair:sent]", {
            group_id: cid,
            requester_id: requesterId,
            member_id: profile.id,
          });
        } catch (err) {
          appLog("warn", "[GroupCrypto:repair:err]", {
            group_id: cid,
            requester_id: requesterId,
            err: String(err),
          });
        }
      })();
    }).then((fn) => {
      if (cancelled) fn();
      else unsubs.push(fn);
    });

    return () => {
      cancelled = true;
      for (const t of keyUpdateTimers.values()) clearTimeout(t);
      keyUpdateTimers.clear();
      for (const u of unsubs) u();
    };
    // identity / profile.id / ensureGroupKey / syncGroupKeyIfRotated are stable enough via refs+hooks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity, profile.id]);

  function scrollChatToBottom(behavior: ScrollBehavior = "auto") {
    const el = scroller.current;
    if (!el) return;
    ignoreScrollRef.current = true;
    stickToBottomRef.current = true;
    setShowJumpToLatest(false);
    if (behavior === "smooth") {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      window.setTimeout(() => {
        ignoreScrollRef.current = false;
      }, 400);
    } else {
      el.scrollTop = el.scrollHeight;
      window.setTimeout(() => {
        ignoreScrollRef.current = false;
      }, 50);
    }
  }

  /** Center a message in the chat scroller (retries while decrypt / layout settle). */
  function centerMessageInScroller(messageId: string) {
    const scrollerEl = scroller.current;
    const target = document.getElementById(`msg-${messageId}`);
    if (!scrollerEl || !target) return false;
    stickToBottomRef.current = false;
    ignoreScrollRef.current = true;
    const sRect = scrollerEl.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    const delta = tRect.top + tRect.height / 2 - (sRect.top + sRect.height / 2);
    if (Math.abs(delta) > 1) {
      scrollerEl.scrollTop += delta;
    }
    window.setTimeout(() => {
      ignoreScrollRef.current = false;
    }, 80);
    return true;
  }

  highlightMsgIdRef.current = highlightMsgId;

  // Keep pinned before paint when content changes (no visible jump while already revealed).
  // Do NOT depend on transfer progress ticks — those must not re-pin scroll.
  useLayoutEffect(() => {
    const el = scroller.current;
    const anchor = olderScrollAnchorRef.current;
    if (anchor && el) {
      // While seeking a search hit, don't restore the "load older" anchor — it fights jump-to.
      if (highlightMsgIdRef.current) {
        olderScrollAnchorRef.current = null;
      } else {
        el.scrollTop = anchor.top + (el.scrollHeight - anchor.height);
        olderScrollAnchorRef.current = null;
        return;
      }
    }
    if (!active?.id || highlightMsgId) return;
    if (!stickToBottomRef.current) return;
    scrollChatToBottom("auto");
  }, [messages, active?.id, Object.keys(plain).length, highlightMsgId]);

  async function refreshNewestMessages(conversationId: string) {
    const page = await peerApi.listMessages(conversationId, { limit: MESSAGE_PAGE_SIZE });
    const msgs = page?.messages ?? [];
    try {
      const plainPatch = await decryptMessagesBeforePaint({
        messages: msgs,
        kind: active?.kind || "dm",
        myId: profile.id,
        identity,
        peers,
        decryptGroupMessageText,
      });
      if (Object.keys(plainPatch).length) {
        setPlain((prev) => ({ ...prev, ...plainPatch }));
      }
    } catch {
      /* useMessageDecrypt retries */
    }
    setMessages((prev) => mergeNewestPage(prev, msgs));
  }

  async function loadOlderMessages() {
    if (!active || loadingOlderRef.current || !hasMoreOlder || !messages.length) return;
    loadingOlderRef.current = true;
    try {
      const el = scroller.current;
      // Skip anchor restore while jumping to a search/pin hit.
      if (el && !highlightMsgIdRef.current) {
        olderScrollAnchorRef.current = { height: el.scrollHeight, top: el.scrollTop };
      }
      const oldest = messages[0]!;
      const page = await peerApi.listMessages(active.id, {
        limit: MESSAGE_PAGE_SIZE,
        beforeSortKey: oldest.sort_at || oldest.created_at,
        beforeId: oldest.id,
      });
      setHasMoreOlder(!!page?.has_more_older);
      const older = page?.messages ?? [];
      if (older.length) {
        try {
          const plainPatch = await decryptMessagesBeforePaint({
            messages: older,
            kind: active.kind,
            myId: profile.id,
            identity,
            peers,
            decryptGroupMessageText,
          });
          if (Object.keys(plainPatch).length) {
            setPlain((prev) => ({ ...prev, ...plainPatch }));
          }
        } catch {
          /* useMessageDecrypt retries */
        }
        setMessages((prev) => prependOlderPage(prev, older));
      } else {
        olderScrollAnchorRef.current = null;
        setHasMoreOlder(false);
      }
    } catch (err) {
      olderScrollAnchorRef.current = null;
      console.error(err);
    } finally {
      loadingOlderRef.current = false;
    }
  }

  // Keep pinned to bottom when bubbles grow (decrypt / images) without yanking
  // the user if they scrolled up.
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const inner = el.firstElementChild;
    const ro = new ResizeObserver(() => {
      if (!stickToBottomRef.current || highlightMsgId) return;
      scrollChatToBottom("auto");
    });
    if (inner) ro.observe(inner);
    return () => ro.disconnect();
  }, [active?.id, highlightMsgId, messages.length]);

  // Jump + flash for search / pin / saved hits. Re-center after decrypt & layout settle.
  useEffect(() => {
    if (!highlightMsgId || !active) return;
    if (!messages.some((m) => m.id === highlightMsgId)) {
      // Target not in loaded window yet — page older history until it appears.
      if (hasMoreOlder && !loadingOlderRef.current) {
        void loadOlderMessages();
      }
      const clear = window.setTimeout(() => setHighlightMsgId(null), 15000);
      return () => window.clearTimeout(clear);
    }
    stickToBottomRef.current = false;
    setShowJumpToLatest(true);
    const timers: number[] = [];
    const center = () => centerMessageInScroller(highlightMsgId);
    center();
    requestAnimationFrame(center);
    // Retries cover Grow/Fade entrance, decrypt text expansion, and image layout.
    for (const delay of [80, 200, 400, 700, 1100, 1600]) {
      timers.push(window.setTimeout(center, delay));
    }
    timers.push(window.setTimeout(() => setHighlightMsgId(null), 3600));
    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightMsgId, active?.id, messages, hasMoreOlder, plain[highlightMsgId || ""]]);

  // Mark incoming as read and clear sidebar unread (mark alone left stale list counts).
  useEffect(() => {
    if (!active || !messages.some((m) => m.sender_id !== profile.id)) return;
    const cid = active.id;
    // Snapshot divider uses unread_count at open; zero the list badge right away so
    // switching chats does not keep showing "1" / re-show the Unread chip.
    setConvs((prev) => {
      let changed = false;
      const next = prev.map((c) => {
        if (c.id !== cid || !(c.unread_count || 0)) return c;
        changed = true;
        return { ...c, unread_count: 0 };
      });
      return changed ? next : prev;
    });
    peerApi.markConversationRead(cid).catch((err) => {
      console.error(err);
      refresh().catch(() => {});
    });
  }, [active?.id, messages, profile.id, refresh]);

  // Ref to track active chat ID for clearing fileThumbs on switch
  const prevActiveIdRef = useRef<string | undefined>(undefined);
  
  // Clear thumbs / local-path hints when switching chats; revoke blob URLs.
  useEffect(() => {
    if (!active) {
      prevActiveIdRef.current = undefined;
      return;
    }
    if (prevActiveIdRef.current !== undefined && prevActiveIdRef.current !== active.id) {
      setFileThumbs((prev) => {
        for (const url of Object.values(prev)) {
          if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
        }
        return {};
      });
      setFileLocalPaths({});
      setFileMetaReady({});
    }
    prevActiveIdRef.current = active.id;
  }, [active?.id]);

  useMessageDecrypt({
    active,
    messages,
    groupKeys,
    groupKeyHistory,
    peers,
    profile,
    identity,
    fileNames,
    fileSizes,
    decryptGroupMessageText,
    ensureGroupKey,
    setPlain,
    setFileNames,
    setFileSizes,
    setFileLocalPaths,
    setFileMetaReady,
  });

  // Disk-cached JPEG thumbs via Rust; never decode full originals in JS for chat tiles.
  useEffect(() => {
    let cancel = false;
    const gen = thumbGenRef.current;
    (async () => {
      if (!active || messages.length === 0) return;

      const wanted: string[] = [];
      for (const m of messages) {
        if (m.kind === "deleted") continue;
        for (const fid of messageAttachmentIds(m)) {
          const name = fileNames[fid];
          if (!name || !isImageFileName(name)) continue;
          if (fileThumbs[fid] || thumbInflightRef.current.has(fid)) continue;
          if (!fileLocalPaths[fid]) continue;
          wanted.push(fid);
        }
      }

      if (wanted.length === 0) return;

      for (const fid of wanted.slice(0, 8)) {
        if (cancel || thumbGenRef.current !== gen) break;
        thumbInflightRef.current.add(fid);
        try {
          const thumb = await peerApi.ensureFileThumbnail(fid);
          if (cancel || thumbGenRef.current !== gen) break;
          const bytes = fromB64(thumb.data_b64);
          const url = URL.createObjectURL(
            new Blob([new Uint8Array(bytes)], { type: thumb.mime || "image/jpeg" })
          );
          setFileThumbs((prev) => {
            const old = prev[fid];
            if (old?.startsWith("blob:")) URL.revokeObjectURL(old);
            return { ...prev, [fid]: url };
          });
        } catch {
          /* thumb optional — video/docs stay as placeholders */
        } finally {
          thumbInflightRef.current.delete(fid);
        }
      }
    })();
    return () => {
      cancel = true;
    };
  }, [messages, fileNames, active?.id, fileThumbs, fileLocalPaths]);

  // Listen for --share <file> launched from the Windows right-click context menu.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    listen<string[]>("share-files", (event) => {
      const paths = (event.payload || []).filter(Boolean);
      setPendingShareFiles(paths);
    }).then((fn) => { unlisten = fn; });
    return () => { unlisten?.(); };
  }, []);

  // Native OS drag-drop (WebView HTML5 File DnD often has empty paths on Windows).
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWindow()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setDragOverChat(true);
        } else if (payload.type === "leave") {
          setDragOverChat(false);
        } else if (payload.type === "drop") {
          setDragOverChat(false);
          const paths = payload.paths || [];
          if (!paths.length) return;
          if (!activeRef.current) {
            setPendingShareFiles(paths);
            return;
          }
          void stageDiskPaths(paths);
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, []);

  // Listen for live progress when scanning large folders (e.g. node_modules)
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<{ path: string; total_files: number; total_bytes: number }>(
      "folder-scan-progress",
      (ev) => {
        const { path, total_files, total_bytes } = ev.payload;
        for (const [cid, files] of Object.entries(stagedDraftsRef.current)) {
          let modified = false;
          const updated = files.map((f) => {
            if (
              f.isDir &&
              !(f.source instanceof File) &&
              f.source.path === path &&
              f.scanning
            ) {
              modified = true;
              return {
                ...f,
                size: total_bytes,
                totalFiles: total_files,
              };
            }
            return f;
          });
          if (modified) {
            stagedDraftsRef.current[cid] = updated;
            if (activeRef.current?.id === cid) {
              setStagedFiles(updated);
            }
          }
        }
      }
    )
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, []);

  function selectConversation(c: Conversation) {
    // Re-clicking the already-open chat must not wipe messages / re-decrypt / jump scroll.
    if (activeRef.current?.id === c.id) {
      setActive(c); // refresh metadata (title, unread, etc.) only
      requestAnimationFrame(() => composerRef.current?.focus());
      return;
    }
    const prev = activeRef.current;
    if (prev && prev.id !== c.id) {
      draftsRef.current[prev.id] = textRef.current;
      stagedDraftsRef.current[prev.id] = stagedFilesRef.current;
    }
    setMessages([]);
    // Keep any plaintext already in the module cache so returning to a chat
    // does not flash "…" while messages reload and decrypt re-runs.
    setPlain((prevPlain) => {
      const kept: Record<string, string> = {};
      for (const [id, text] of Object.entries(prevPlain)) {
        if (getCachedPlaintext(id) === text) kept[id] = text;
      }
      return kept;
    });
    setReplyTo(null);
    setEditingMessage(null);
    setTypingLabel(null);
    setText(draftsRef.current[c.id] ?? "");
    setStagedFiles(stagedDraftsRef.current[c.id] ?? []);
    setInChatSearchOpen(false);
    setInChatQuery("");
    setMsgSelecting(false);
    setSelectedMsgIds(new Set());
    setBulkDeleteOpen(false);
    // Capture unread before markConversationRead clears it; gone after leave+return.
    const unread = Number(c.unread_count) || 0;
    setUnreadDivider(
      unread > 0 ? { conversationId: c.id, count: unread } : null
    );
    setActive(c);
    if (c.kind === "group") {
      appLog("info", "[GroupCrypto:selectConversation]", {
        group_id: c.id,
        member_id: profile.id,
      });
      void ensureGroupKey(c.id).catch(() => {});
    }
  }

  function rememberPlain(messageId: string | undefined, body: string) {
    if (!messageId || !body) return;
    cachePlaintext(messageId, body);
    setPlain((prev) => ({ ...prev, [messageId]: body }));
  }

  /** Open a chat from sidebar message search and scroll to the matching message. */
  function openSidebarMsgHit(hit: { conversationId: string; messageId: string }) {
    const c = convs.find((x) => x.id === hit.conversationId);
    if (!c) return;
    if (active?.id !== c.id) {
      selectConversation(c);
    }
    stickToBottomRef.current = false;
    setHighlightMsgId(hit.messageId);
    setTab(1);
  }

  function notifyTyping() {
    if (!active) return;
    if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
    typingDebounceRef.current = setTimeout(() => {
      resolveMemberIds(active)
        .then((ids) =>
          peerApi.sendTyping(
            active.id,
            ids.filter((id) => id !== profile.id)
          )
        )
        .catch(() => {});
    }, 400);
  }

  function reviewIdentity(peer: Peer) {
    identityDismissedRef.current.delete(peer.user_id);
    setIdentityReview(peer);
  }

  function dismissIdentityReview(peer: Peer) {
    identityDismissedRef.current.add(peer.user_id);
    setIdentityReview(null);
  }

  async function acceptIdentityReview(peer: Peer) {
    identityAcceptingRef.current = peer.user_id;
    setIdentityReview(null);
    try {
      await peerApi.acceptPendingIdentity(peer.user_id);
      setStatus("Accepted new keys for " + peer.display_name);
      await refresh();
    } catch (err: any) {
      setStatus(err?.message || String(err));
    } finally {
      identityAcceptingRef.current = null;
    }
  }

  async function openDm(peer: Peer) {
    if (peer.blocked) {
      const c = await peerApi.openDm(peer.user_id);
      selectConversation(c);
      setTab(1);
      await refresh();
      return;
    }
    if (!peer.pinned && peer.tls_fingerprint) {
      setPinOpen(peer);
      return;
    }
    const c = await peerApi.openDm(peer.user_id);
    selectConversation(c);
    setTab(1);
    await refresh();
  }

  async function toggleBlockPeer(peerId: string, blocked: boolean) {
    try {
      await peerApi.setPeerBlocked(peerId, blocked);
      await refresh();
      setStatus(blocked ? "Blocked — they can no longer DM you" : "Unblocked");
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  function stageFiles(files: File[]) {
    const targetConvId = activeRef.current?.id;
    const next: StagedFile[] = files.map((file) => ({
      id: `${file.name}-${file.size}-${Math.random().toString(16).slice(2)}`,
      source: file,
      name: file.name,
      size: file.size,
      isDir: false,
      scanning: false,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      conversationId: targetConvId,
    }));
    if (targetConvId) {
      stagedDraftsRef.current[targetConvId] = [
        ...(stagedDraftsRef.current[targetConvId] ?? []),
        ...next,
      ];
    }
    setStagedFiles((prev) => [...prev, ...next]);
    requestAnimationFrame(() => composerRef.current?.focus());
  }

  /** Prefer native dialog so we get real disk paths → local_path in DB. */
  async function pickAndStageFiles() {
    try {
      const picked = await openDialog({
        multiple: true,
        directory: false,
        title: "Attach files",
      });
      if (!picked) return;
      const paths = Array.isArray(picked) ? picked : [picked];
      if (paths.length) await stageDiskPaths(paths);
    } catch {
      // Browser preview / dialog unavailable — fall back to HTML picker.
      filePickRef.current?.click();
    } finally {
      requestAnimationFrame(() => composerRef.current?.focus());
    }
  }

  /** Pick a directory and stage it directly (zero zipping, supports node_modules). */
  async function pickAndStageFolder() {
    try {
      const picked = await openDialog({
        directory: true,
        multiple: false,
        title: "Select folder to share (supports node_modules)",
      });
      if (!picked) return;
      const folderPath = Array.isArray(picked) ? picked[0] : picked;
      if (folderPath) await stageDiskPaths([folderPath]);
    } catch (err: any) {
      setStatus(err?.message || "Could not select folder");
    } finally {
      requestAnimationFrame(() => composerRef.current?.focus());
    }
  }

  async function stageDiskPaths(paths: string[]) {
    const targetConvId = activeRef.current?.id;
    if (!targetConvId) return;

    const next: StagedFile[] = [];
    const dirsToScan: Array<{ id: string; path: string; name: string }> = [];

    for (const path of paths) {
      try {
        const meta = await peerApi.localPathMeta(path);
        if (meta.is_dir) {
          const stagedId = `${meta.name}-dir-${Math.random().toString(16).slice(2)}`;
          next.push({
            id: stagedId,
            source: { path: meta.path, name: meta.name, size: 0 },
            name: `${meta.name}/`,
            size: 0,
            isDir: true,
            scanning: true,
            totalFiles: 0,
            previewUrl: null,
            conversationId: targetConvId,
          });
          dirsToScan.push({ id: stagedId, path: meta.path, name: meta.name });
        } else {
          next.push({
            id: `${meta.name}-${meta.size}-${Math.random().toString(16).slice(2)}`,
            source: { path: meta.path, name: meta.name, size: meta.size },
            name: meta.name,
            size: meta.size,
            isDir: false,
            scanning: false,
            previewUrl: isImageFileName(meta.name) ? convertFileSrc(meta.path) : null,
            conversationId: targetConvId,
          });
        }
      } catch (err: any) {
        setStatus(err?.message || `Can't read ${path}`);
      }
    }

    if (next.length) {
      stagedDraftsRef.current[targetConvId] = [
        ...(stagedDraftsRef.current[targetConvId] ?? []),
        ...next,
      ];
      if (activeRef.current?.id === targetConvId) {
        setStagedFiles((prev) => [...prev, ...next]);
        requestAnimationFrame(() => composerRef.current?.focus());
      }
    }

    for (const d of dirsToScan) {
      void (async () => {
        try {
          const scan = await peerApi.scanFolderMeta(d.path);
          const updateItem = (item: StagedFile): StagedFile => {
            if (item.id === d.id) {
              return {
                ...item,
                size: scan.total_bytes,
                totalFiles: scan.total_files,
                scanning: false,
                source: { path: d.path, name: d.name, size: scan.total_bytes },
              };
            }
            return item;
          };

          const currentDraft = stagedDraftsRef.current[targetConvId] || [];
          stagedDraftsRef.current[targetConvId] = currentDraft.map(updateItem);

          if (activeRef.current?.id === targetConvId) {
            setStagedFiles((prev) => prev.map(updateItem));
          }
        } catch (err: any) {
          console.error(`Folder scan failed for ${d.path}`, err);
          const markFailed = (item: StagedFile): StagedFile => {
            if (item.id === d.id) {
              return { ...item, scanning: false };
            }
            return item;
          };
          const currentDraft = stagedDraftsRef.current[targetConvId] || [];
          stagedDraftsRef.current[targetConvId] = currentDraft.map(markFailed);
          if (activeRef.current?.id === targetConvId) {
            setStagedFiles((prev) => prev.map(markFailed));
            setStatus(`Folder scan error: ${err?.message || String(err)}`);
          }
        }
      })();
    }
  }

  /** Upload disk paths into a specific conversation (used by OS share picker). */
  async function sendDiskPathsToConversation(conv: Conversation, paths: string[]) {
    const items: Array<
      | { kind: "file"; path: string; name: string; size: number }
      | {
          kind: "dir";
          path: string;
          name: string;
          total_files: number;
          total_bytes: number;
        }
    > = [];
    for (const path of paths) {
      try {
        const meta = await peerApi.localPathMeta(path);
        if (meta.is_dir) {
          const scan = await peerApi.scanFolderMeta(meta.path);
          items.push({
            kind: "dir",
            path: meta.path,
            name: meta.name,
            total_files: scan.total_files,
            total_bytes: scan.total_bytes,
          });
        } else {
          items.push({
            kind: "file",
            path: meta.path,
            name: meta.name,
            size: meta.size,
          });
        }
      } catch (err: any) {
        setStatus(err?.message || `Can't read ${path}`);
      }
    }
    if (!items.length) return;

    const fileIds: string[] = [];
    const sendables = items.filter((it) => it.kind === "file");
    let batchPos = 0;
    for (const item of items) {
      if (item.kind === "dir") {
        const fid = await sendFolderDirectly(item.path, item.name, {
          skipNotice: true,
          knownMeta: { total_files: item.total_files, total_bytes: item.total_bytes },
          conversationId: conv.id,
        });
        if (fid) {
          fileIds.push(fid);
          setFileNames((s) => ({ ...s, [fid]: `${item.name}/` }));
        }
        continue;
      }
      batchPos += 1;
      const fid = await sendFile(
        { path: item.path, name: item.name, size: item.size },
        {
          skipNotice: true,
          batchIndex: batchPos,
          batchTotal: sendables.length,
          conversationId: conv.id,
        }
      );
      if (fid) {
        fileIds.push(fid);
        setFileNames((s) => ({ ...s, [fid]: item.name }));
        setFileSizes((s) => ({ ...s, [fid]: item.size }));
      }
    }
    if (fileIds.length) {
      await sendAttachmentBundle(fileIds, "", undefined, conv);
    }
  }

  async function confirmShareFiles(paths: string[], picks: string[]) {
    if (!paths.length || !picks.length || shareBusy) return;
    setShareBusy(true);
    setPendingShareFiles([]);
    let lastConv: Conversation | null = null;
    let okCount = 0;
    try {
      for (const userId of picks) {
        try {
          const conv = await peerApi.openDm(userId);
          lastConv = conv;
          await sendDiskPathsToConversation(conv, paths);
          okCount += 1;
        } catch (err: any) {
          const name =
            others.find((p) => p.user_id === userId)?.display_name || userId;
          setStatus(err?.message || `Could not share to ${name}`);
        }
      }
      await refresh();
      if (picks.length === 1 && lastConv && okCount === 1) {
        selectConversation(lastConv);
        setStatus(
          paths.length === 1
            ? `Shared "${paths[0].split(/[/\\]/).pop()}"`
            : `Shared ${paths.length} files`
        );
      } else if (okCount > 0) {
        setStatus(`Shared to ${okCount} ${okCount === 1 ? "person" : "people"}`);
      }
    } finally {
      setShareBusy(false);
    }
  }

  async function sendFolderDirectly(
    folderPath: string,
    folderName: string,
    opts?: {
      skipNotice?: boolean;
      knownMeta?: { total_files: number; total_bytes: number };
      conversationId?: string;
    }
  ): Promise<string | undefined> {
    const cleanName = folderName.replace(/[\\/]/g, "").trim() || "folder";
    const archiveFileName = `${cleanName}.pcdir`;
    let folderMeta: { path: string; name: string; total_files: number; total_bytes: number };
    if (opts?.knownMeta && opts.knownMeta.total_files > 0) {
      folderMeta = {
        path: folderPath,
        name: cleanName,
        total_files: opts.knownMeta.total_files,
        total_bytes: opts.knownMeta.total_bytes,
      };
    } else {
      setStatus("Scanning folder…");
      try {
        folderMeta = await peerApi.scanFolderMeta(folderPath);
      } catch (err: any) {
        setStatus(`Failed to read folder: ${err?.message || err}`);
        return undefined;
      }
    }

    if (folderMeta.total_files === 0) {
      setStatus(`Folder is empty: ${cleanName}`);
      return undefined;
    }

    if (folderMeta.total_bytes > MAX_FILE_BYTES) {
      setStatus(
        `Folder is too large (~${formatBytes(folderMeta.total_bytes)}; max ${formatBytes(MAX_FILE_BYTES)})`
      );
      return undefined;
    }
    if (folderMeta.total_bytes > 5 * 1024 * 1024 * 1024) {
      const ok = await askConfirm({
        title: "Send very large folder?",
        body: `This folder contains ${folderMeta.total_files.toLocaleString()} files (~${formatBytes(folderMeta.total_bytes)}). Continue?`,
        confirmLabel: "Send folder",
      });
      if (!ok) return undefined;
    }

    const conversationId = opts?.conversationId ?? activeRef.current?.id;
    if (!conversationId) return undefined;

    const estimatedTarBytes = folderMeta.total_bytes + folderMeta.total_files * 512 + 2048;
    const chunkCount = Math.max(1, Math.ceil(estimatedTarBytes / CHUNK_SIZE));

    const transferId = `send-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const started = new Date().toISOString();

    setOutgoingFile({
      conversationId,
      name: `${cleanName}/`,
      done: 0,
      total: chunkCount,
      sourcePath: folderPath,
      sizeBytes: folderMeta.total_bytes,
      paused: false,
      cancelled: false,
      label: "Packaging folder…",
    });

    await recordTransfer({
      id: transferId,
      filename: `${cleanName}/`,
      direction: "send",
      status: "connecting",
      size_bytes: folderMeta.total_bytes,
      conversation_id: conversationId,
      peer_label: labelForConversation(conversationId),
      started_at: started,
    });

    let fileId: string | undefined;
    try {
      const memberIds = await peerApi.memberIds(conversationId);
      const nameEnc = plainFilenameMeta(archiveFileName);

      const created = await peerApi.createOutgoingFile({
        conversationId,
        encFilename: nameEnc.ciphertext,
        filenameNonce: nameEnc.nonce,
        sizeBytes: estimatedTarBytes,
        chunkCount,
        wrappedKeys: {},
        originalPath: folderPath,
        fileCryptoV: FILE_CRYPTO_PLAIN,
      });

      fileId = created.file_id;
      setFileNames((s) => ({ ...s, [fileId!]: `${cleanName}/` }));
      // Sender already has the folder on disk — don't flash "Download".
      setFileLocalPaths((s) => ({ ...s, [fileId!]: folderPath }));
      setFileMetaReady((s) => ({ ...s, [fileId!]: true }));
      setOutgoingFile((o) =>
        o
          ? {
              ...o,
              fileId,
              cancelled: false,
              paused: false,
            }
          : o
      );

      await recordTransfer({
        id: transferId,
        filename: `${cleanName}/`,
        direction: "send",
        status: "transferring",
        size_bytes: folderMeta.total_bytes,
        file_id: fileId,
        conversation_id: conversationId,
        peer_label: labelForConversation(conversationId),
        started_at: started,
      });

      let unlistenStage: (() => void) | undefined;
      let unlistenReady: (() => void) | undefined;
      let stagedChunkCount = chunkCount;
      let stagedBytes = folderMeta.total_bytes;
      let noticeSent = false;
      const sendNotice = async () => {
        if (noticeSent || opts?.skipNotice) return;
        noticeSent = true;
        await peerApi.sendFileNotice(
          conversationId,
          fileId!,
          memberIds.filter((id) => id !== profile.id)
        );
      };
      try {
        let lastStageUi = 0;
        unlistenReady = await listen<{ file_id: string }>("folder-stage-ready", (ev) => {
          if (ev.payload.file_id !== fileId) return;
          setOutgoingFile((prev) =>
            prev && !prev.cancelled ? { ...prev, label: "Sending folder…" } : prev
          );
          void sendNotice();
        });
        unlistenStage = await listen<{
          file_id: string;
          done: number;
          total: number;
          bytes_done: number;
        }>("file-stage-progress", (ev) => {
          if (ev.payload.file_id !== fileId) return;
          if (abortSendRef.current) return;
          const bytes = Number(ev.payload.bytes_done) || 0;
          const totalBytes = Math.max(folderMeta.total_bytes, bytes, 1);
          const now = Date.now();
          if (now - lastStageUi < 1000 && bytes < totalBytes) return;
          lastStageUi = now;
          const snap: OutgoingFileState = {
            conversationId,
            fileId,
            name: `${cleanName}/`,
            done: bytes,
            total: totalBytes,
            sourcePath: folderPath,
            sizeBytes: folderMeta.total_bytes,
            paused: pauseRef.current,
            cancelled: false,
            label: noticeSent ? "Sending folder…" : "Packaging folder…",
          };
          setOutgoingFile((prev) => (prev?.cancelled ? prev : snap));
        });

        const staged = await peerApi.stageOutgoingFolder(
          fileId,
          folderPath,
          b64(plainFileContentKey()),
          folderMeta.total_files,
          folderMeta.total_bytes
        );
        if (abortSendRef.current) throw new Error("aborted");
        stagedChunkCount = staged.chunk_count || chunkCount;
        stagedBytes = Number(staged.bytes_written) || folderMeta.total_bytes;
        setOutgoingFile({
          conversationId,
          fileId,
          name: `${cleanName}/`,
          done: stagedBytes,
          total: Math.max(folderMeta.total_bytes, stagedBytes, 1),
          label: "Sending folder…",
          sourcePath: folderPath,
          sizeBytes: folderMeta.total_bytes,
          paused: pauseRef.current,
          cancelled: false,
        });
      } finally {
        unlistenStage?.();
        unlistenReady?.();
      }

      await recordTransfer({
        id: transferId,
        filename: `${cleanName}/`,
        direction: "send",
        status: "completed",
        size_bytes: stagedBytes,
        bytes_done: stagedBytes,
        file_id: fileId,
        conversation_id: conversationId,
        peer_label: labelForConversation(conversationId),
        started_at: started,
      });

      if (!noticeSent) {
        await sendNotice();
      }
      setStatus(`Shared folder: ${cleanName}/ (${folderMeta.total_files.toLocaleString()} files)`);
      return fileId;
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (fileId) {
        await peerApi.abortOutgoingFile(fileId).catch(() => {});
      }
      await recordTransfer({
        id: transferId,
        filename: `${cleanName}/`,
        direction: "send",
        status: "failed",
        size_bytes: folderMeta.total_bytes,
        error: explainTransferError(msg),
        conversation_id: conversationId,
        peer_label: labelForConversation(conversationId),
        started_at: started,
      });
      setStatus(msg === "aborted" ? "Folder transfer cancelled" : `Folder transfer failed: ${msg}`);
      setOutgoingFile(null);
      return undefined;
    } finally {
      // Clear outgoingFile on completion; keep cancelled state if cancelled by user
      setOutgoingFile((o) => (o?.cancelled ? o : null));
      abortSendRef.current = false;
      pauseRef.current = false;
    }
  }

  async function packFolderAndSend(folderPath: string, folderName: string) {
    return sendFolderDirectly(folderPath, folderName);
  }


  function discardStagedCapture(sf: StagedFile | undefined) {
    if (sf?.captureId) {
      void peerApi.discardCapture(sf.captureId).catch(() => {});
    }
  }

  function removeStagedFile(id: string) {
    setStagedFiles((prev) => {
      const found = prev.find((f) => f.id === id);
      if (found?.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(found.previewUrl);
      discardStagedCapture(found);
      const next = prev.filter((f) => f.id !== id);
      if (activeRef.current?.id) {
        stagedDraftsRef.current[activeRef.current.id] = next;
      }
      return next;
    });
  }

  function clearStagedFiles() {
    setStagedFiles((prev) => {
      for (const f of prev) {
        if (f.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(f.previewUrl);
        discardStagedCapture(f);
      }
      return [];
    });
    if (activeRef.current?.id) {
      stagedDraftsRef.current[activeRef.current.id] = [];
    }
  }

  async function stageCapturePath(path: string, name: string, captureId: string) {
    try {
      const meta = await peerApi.localPathMeta(path);
      const previewUrl = URL.createObjectURL(
        // Preview from disk via read is heavy; use empty preview and let send use path.
        // Prefer object URL from capture preview when available.
        new Blob([])
      );
      URL.revokeObjectURL(previewUrl);
      let thumb: string | null = null;
      try {
        const prev = await peerApi.readCapturePreview(captureId);
        const bin = Uint8Array.from(atob(prev.data_b64), (c) => c.charCodeAt(0));
        thumb = URL.createObjectURL(new Blob([bin], { type: prev.mime || "image/png" }));
      } catch {
        thumb = null;
      }
      const targetConvId = activeRef.current?.id;
      const snapItem: StagedFile = {
        id: `${name}-${meta.size}-${Math.random().toString(16).slice(2)}`,
        source: { path: meta.path, name: meta.name || name, size: meta.size },
        name: name || meta.name,
        size: meta.size,
        isDir: false,
        scanning: false,
        previewUrl: thumb,
        captureId,
        conversationId: targetConvId,
      };
      if (targetConvId) {
        stagedDraftsRef.current[targetConvId] = [
          ...(stagedDraftsRef.current[targetConvId] ?? []),
          snapItem,
        ];
      }
      setStagedFiles((prev) => [...prev, snapItem]);
    } catch (err: any) {
      setStatus(err?.message || "Could not attach screenshot");
      await peerApi.discardCapture(captureId).catch(() => {});
    }
  }

  async function startScreenshotCapture() {
    if (!active || screenshotBusy || screenshotCaptureId) return;
    if (outgoingFile && !outgoingFile.cancelled) return;
    if (editingMessage) return;
    setScreenshotBusy(true);
    try {
      // Clear any leftover overlay from a previous failed attempt.
      await peerApi.cancelScreenshotSession(screenshotSessionRef.current).catch(() => {});
      const { sessionId } = await peerApi.beginScreenshotSession();
      screenshotSessionRef.current = sessionId;
    } catch (err: any) {
      screenshotSessionRef.current = null;
      setStatus(err?.message || String(err));
      await peerApi.cancelScreenshotSession(null).catch(() => {});
    } finally {
      setScreenshotBusy(false);
    }
  }

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<{ captureId: string }>("screenshot-captured", (ev) => {
      const id = ev.payload?.captureId;
      if (!id) return;
      screenshotSessionRef.current = null;
      setScreenshotCaptureId(id);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.key.toLowerCase() !== "s") return;
      if (!active || editingMessage || screenshotBusy || screenshotCaptureId) return;
      if (outgoingFile && !outgoingFile.cancelled) return;
      e.preventDefault();
      void startScreenshotCapture();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, editingMessage, screenshotBusy, screenshotCaptureId, outgoingFile?.cancelled]);

  async function sendControlMessage(
    conv: Conversation,
    kind: "reaction" | "pin" | "unpin",
    targetId: string,
    emoji = ""
  ) {
    const memberIds = await resolveMemberIds(conv);
    await peerApi.sendMessage(
      conv.id,
      {
        kind,
        sender_id: profile.id,
        ciphertext: emoji,
        nonce: "",
        wrapped_keys: {},
        signature: "",
        reply_to: targetId,
      },
      memberIds.filter((id) => id !== profile.id)
    );
  }

  async function reactToMessage(message: Message, emoji: string) {
    if (!active) return;
    try {
      await sendControlMessage(active, "reaction", message.id, emoji);
      await refreshNewestMessages(active.id);
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  async function togglePinMessage(message: Message) {
    if (!active) return;
    setMsgMenu(null);
    try {
      if (!message.pinned) {
        const pinnedCount = messages.filter((m) => m.pinned && m.kind !== "deleted").length;
        if (pinnedCount >= MAX_PINNED_MESSAGES_PER_CHAT ) {
          setStatus(`Pin limit reached (${MAX_PINNED_MESSAGES_PER_CHAT}). Unpin a message first.`);
          return;
        }
      }
      await sendControlMessage(active, message.pinned ? "unpin" : "pin", message.id);
      await refreshNewestMessages(active.id);
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  function startReply(message: Message) {
    setReplyTo(message);
    setEditingMessage(null);
    setMsgMenu(null);
    requestAnimationFrame(() => composerRef.current?.focus());
  }

  function startEdit(message: Message) {
    if (message.kind !== "text" || message.sender_id !== profile.id) return;
    if (!canMutateMessageToday(message.created_at)) {
      setMsgMenu(null);
      return;
    }
    setEditingMessage(message);
    setReplyTo(null);
    setText(plain[message.id] || "");
    setMsgMenu(null);
    requestAnimationFrame(() => composerRef.current?.focus());
  }

  function cancelEdit() {
    setEditingMessage(null);
    const draft = active ? draftsRef.current[active.id] ?? "" : "";
    setText(draft);
  }

  async function copyMessage(message: Message) {
    setMsgMenu(null);
    const content = plain[message.id] || "";
    try {
      await navigator.clipboard.writeText(content);
      setStatus("Copied to clipboard");
    } catch {
      setStatus("Could not copy");
    }
  }

  function isTextLikeMessage(m: Message) {
    return m.kind === "text" || m.kind === "forwarded";
  }

  function isSelectableMessageKind(kind: string) {
    return (
      kind !== "system" &&
      kind !== "group_event" &&
      kind !== "deleted" &&
      kind !== "poll_vote" &&
      kind !== "reaction"
    );
  }

  /** Plaintext suitable for clipboard from a selected message, or null if not copyable. */
  function copyableTextForMessage(m: Message): string | null {
    if (!isSelectableMessageKind(m.kind)) return null;
    const raw = plain[m.id] || "";
    if (m.kind === "text" || m.kind === "forwarded") {
      const t = raw.trim();
      return t ? raw : null;
    }
    if (m.kind === "announcement" || m.kind === "snippet" || m.kind === "poll") {
      try {
        const parsed = JSON.parse(raw);
        if (m.kind === "poll") {
          const q = String(parsed.question || parsed.title || "").trim();
          return q || null;
        }
        if (m.kind === "announcement") {
          const text = [parsed.title, parsed.body].filter(Boolean).join("\n").trim();
          return text || null;
        }
        // snippet
        const text = [parsed.title, parsed.body, parsed.filename].filter(Boolean).join("\n").trim();
        return text || null;
      } catch {
        return raw.trim() ? raw : null;
      }
    }
    return null;
  }

  function messageIsDownloadable(m: Message) {
    return messageAttachmentIds(m).length > 0 || m.kind === "file_notice";
  }

  function startForward(message: Message) {
    if (!isTextLikeMessage(message)) return;
    setForwardMessages([message]);
    setForwardPick([]);
    setForwardQuery("");
    setMsgMenu(null);
  }

  function startBulkForward(msgs: Message[]) {
    const list = msgs.filter(isTextLikeMessage);
    if (!list.length || list.length !== msgs.length) return;
    setForwardMessages(list);
    setForwardPick([]);
    setForwardQuery("");
    setMsgMenu(null);
  }

  async function confirmForward() {
    if (!forwardMessages.length || !forwardPick.length) return;
    try {
      let sent = 0;
      for (const forwardMessage of forwardMessages) {
        const body = plain[forwardMessage.id];
        if (!body) continue;
        for (const convId of forwardPick) {
          const target = convs.find((c) => c.id === convId);
          if (!target) continue;
          if (target.kind === "dm" && target.peer_id) {
            const peer = peers.find((p) => p.user_id === target.peer_id);
            if (!peer) throw new Error("Peer not found");
            const pubs: Record<string, string> = {
              [peer.user_id]: peer.x25519_public,
              [profile.id]: exportPublic(identity).x25519_public,
            };
            const enc = await encryptMessage(body, target.id, profile.id, identity, pubs);
            await peerApi.sendMessage(
              target.id,
              { kind: "forwarded", sender_id: profile.id, ...enc },
              [peer.user_id]
            );
          } else {
            const gk = await ensureGroupKey(target.id);
            if (!gk) {
              setStatus(`Waiting for group encryption key for ${target.title || "group"}…`);
              continue;
            }
            const enc = await encryptWithGroupKey(body, target.id, profile.id, gk, identity);
            const memberIds = await peerApi.memberIds(target.id);
            await peerApi.sendMessage(
              target.id,
              { kind: "forwarded", sender_id: profile.id, ...enc },
              memberIds.filter((id) => id !== profile.id)
            );
          }
          if (active?.id === target.id) await refreshNewestMessages(target.id);
          sent += 1;
        }
      }
      if (!sent) {
        setStatus("Nothing to forward");
        return;
      }
      setStatus(
        forwardMessages.length > 1
          ? `Forwarded ${forwardMessages.length} messages`
          : sent > 1
            ? `Forwarded to ${sent} chats`
            : "Forwarded"
      );
      setForwardMessages([]);
      setForwardPick([]);
      if (msgSelecting) exitMsgSelection();
      await refresh();
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  async function togglePinChat(conv: Conversation) {
    try {
      if (!conv.pinned_at) {
        const pinnedChats = convs.filter((c) => !!c.pinned_at).length;
        if (pinnedChats >= 10) {
          setStatus("Pin limit reached (10 chats). Unpin a chat first.");
          return;
        }
      }
      await peerApi.setConversationPinned(conv.id, !conv.pinned_at);
      await refresh();
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  async function confirmClearChatMessages() {
    if (!clearChatTarget) return;
    setClearBusy(true);
    try {
      await peerApi.clearConversationMessages(
        clearChatTarget.id,
        clearIncludeFiles
      );
      if (active?.id === clearChatTarget.id) {
        setMessages([]);
        setPlain({});
        setFileNames({});
      }
      setClearChatTarget(null);
      setClearIncludeFiles(false);
      setStatus(
        clearIncludeFiles
          ? "Deleted messages and files in this chat"
          : "Deleted messages in this chat"
      );
      await refresh();
    } catch (err: any) {
      setStatus(err?.message || String(err));
    } finally {
      setClearBusy(false);
    }
  }

  async function toggleMuteChat(conv: Conversation) {
    try {
      await peerApi.setConversationMuted(conv.id, !conv.muted);
      await refresh();
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  async function blockDmFromConv(conv: Conversation) {
    if (conv.kind !== "dm" || !conv.peer_id) return;
    const peer = peers.find((p) => p.user_id === conv.peer_id);
    await toggleBlockPeer(conv.peer_id, !peer?.blocked);
  }

  async function sendGroupSystemNotice(
    conv: Conversation,
    body: string,
    recipientIds?: string[]
  ) {
    const gk = await ensureGroupKey(conv.id);
    if (!gk) {
      console.warn(`[GroupCrypto:sendGroupSystemNotice] no group key for conv=${conv.id}`);
      return;
    }
    const enc = await encryptWithGroupKey(body, conv.id, profile.id, gk, identity);
    const members = recipientIds ?? (await peerApi.memberIds(conv.id));
    const saved = await peerApi.sendMessage(
      conv.id,
      { kind: "system", sender_id: profile.id, ...enc },
      members.filter((id) => id !== profile.id)
    );
    rememberPlain(saved?.id, body);
    if (activeRef.current?.id === conv.id) {
      await refreshNewestMessages(conv.id);
    }
  }

  async function sendEncrypted(
    kind: string,
    body: string,
    replyToId?: string,
    extra?: { file_id?: string | null; attachments?: string[] | null }
  ) {
    if (!active || !body.trim()) return;
    const peer = active.kind === "dm" ? peers.find((p) => p.user_id === active.peer_id) : undefined;
    const attachments =
      extra?.attachments?.filter(Boolean) ??
      (extra?.file_id ? [extra.file_id] : null);
    const fileId = attachments?.[0] ?? extra?.file_id ?? null;
    let message: any;
    if (active.kind === "dm" && active.peer_id) {
      if (!peer) {
        setStatus("Peer not found");
        return;
      }
      const pubs: Record<string, string> = {
        [peer.user_id]: peer.x25519_public,
        [profile.id]: exportPublic(identity).x25519_public,
      };
      const enc = await encryptMessage(body.trim(), active.id, profile.id, identity, pubs);
      message = {
        kind,
        sender_id: profile.id,
        ...enc,
        reply_to: replyToId ?? null,
        file_id: fileId,
        attachments: attachments ?? [],
      };
    } else {
      const gk = await ensureGroupKey(active.id);
      if (!gk) {
        setText(body.trim());
        setStatus("Waiting for group encryption key…");
        return;
      }
      setStatus("");
      const enc = await encryptWithGroupKey(body.trim(), active.id, profile.id, gk, identity);
      message = {
        kind,
        sender_id: profile.id,
        ...enc,
        reply_to: replyToId ?? null,
        file_id: fileId,
        attachments: attachments ?? [],
      };
    }
    const memberIds = await resolveMemberIds(active);
    const saved = await peerApi.sendMessage(
      active.id,
      message,
      memberIds.filter((id) => id !== profile.id)
    );
    if (kind === "text" || kind === "system" || kind === "forwarded") {
      rememberPlain(saved?.id, body.trim());
    }
    await refreshNewestMessages(active.id);
  }

  /** One logical message for files (± optional caption). */
  async function sendAttachmentBundle(
    fileIds: string[],
    caption: string,
    replyToId?: string,
    target?: Conversation | null
  ) {
    const conv = target ?? active;
    if (!conv || !fileIds.length) return;
    const memberIds = await resolveMemberIds(conv);
    const recipients = memberIds.filter((id) => id !== profile.id);
    if (caption.trim()) {
      if (conv.id !== active?.id) {
        // Caption path uses sendEncrypted(active); share flow is files-only.
        throw new Error("Captioned attachments require the target chat to be open");
      }
      await sendEncrypted("text", caption.trim(), replyToId, {
        file_id: fileIds[0],
        attachments: fileIds,
      });
      return;
    }
    // Files-only: file_notice carrying the full attachment list.
    const message = {
      kind: "file_notice",
      sender_id: profile.id,
      ciphertext: "",
      nonce: "",
      wrapped_keys: {},
      signature: "",
      file_id: fileIds[0],
      attachments: fileIds,
      reply_to: replyToId ?? null,
    };
    await peerApi.sendMessage(conv.id, message, recipients);
    if (activeRef.current?.id === conv.id) {
      await refreshNewestMessages(conv.id);
    }
  }

  /**
   * Send a game message to a specific peer via their DM conversation.
   * Opens or reuses the DM conversation, encrypts, and sends kind=game_move.
   */
  async function sendGameMsg(peerId: string, msg: GameMsg): Promise<void> {
    const peer = peers.find((p) => p.user_id === peerId);
    if (!peer) throw new Error("Peer not found");
    const conv = await peerApi.openDm(peerId);
    const pubs: Record<string, string> = {
      [peer.user_id]: peer.x25519_public,
      [profile.id]: exportPublic(identity).x25519_public,
    };
    const body = JSON.stringify(msg);
    const enc = await encryptMessage(body, conv.id, profile.id, identity, pubs);
    await peerApi.sendMessage(
      conv.id,
      { kind: "game_move", sender_id: profile.id, ...enc },
      [peerId]
    );
  }
  sendGameMsgRef.current = sendGameMsg;

  /** Chat card for a shared calendar item (same DM encrypt path as game invites). */
  async function sendCalendarShareMsg(
    peerId: string,
    share: CalendarShareNotify
  ): Promise<void> {
    const peer = peers.find((p) => p.user_id === peerId);
    if (!peer) throw new Error("Peer not found");
    const conv = await peerApi.openDm(peerId);
    const pubs: Record<string, string> = {
      [peer.user_id]: peer.x25519_public,
      [profile.id]: exportPublic(identity).x25519_public,
    };
    const body = JSON.stringify({
      type: share.deleted ? "deleted" : "invite",
      itemId: share.itemId,
      title: share.title,
      kind: share.kind,
      day: share.day,
      time: share.time ?? null,
      meeting_url: (share as any).meeting_url ?? null,
      fromName: profile.display_name,
    });
    const enc = await encryptMessage(body, conv.id, profile.id, identity, pubs);
    await peerApi.sendMessage(
      conv.id,
      { kind: "calendar_share", sender_id: profile.id, ...enc },
      [peerId]
    );
  }

  async function sendText(body: string, replyToId?: string) {
    if (!active || !body.trim()) return;
    const editing = editingMessage;
    let message: any;
    if (active.kind === "dm" && active.peer_id) {
      const peer = peers.find((p) => p.user_id === active.peer_id);
      if (!peer) {
        setStatus("Peer not found");
        return;
      }
      const pubs: Record<string, string> = {
        [peer.user_id]: peer.x25519_public,
        [profile.id]: exportPublic(identity).x25519_public,
      };
      const enc = await encryptMessage(body.trim(), active.id, profile.id, identity, pubs);
      message = {
        kind: "text",
        sender_id: profile.id,
        ...enc,
        reply_to: editing ? editing.reply_to ?? null : replyToId ?? null,
      };
    } else {
      const gk = await ensureGroupKey(active.id);
      if (!gk) {
        setText(body.trim());
        setStatus("Waiting for group encryption key…");
        return;
      }
      setStatus("");
      const enc = await encryptWithGroupKey(body.trim(), active.id, profile.id, gk, identity);
      message = {
        kind: "text",
        sender_id: profile.id,
        ...enc,
        reply_to: editing ? editing.reply_to ?? null : replyToId ?? null,
      };
    }
    if (editing) {
      message.id = editing.id;
      message.created_at = editing.created_at;
    }
    const memberIds = await resolveMemberIds(active);
    const saved = await peerApi.sendMessage(
      active.id,
      message,
      memberIds.filter((id) => id !== profile.id),
      !!editing
    );
    rememberPlain(saved?.id || message.id, body.trim());
    setEditingMessage(null);
    await refreshNewestMessages(active.id);
  }

  async function submitComposer() {
    if (!active) return;
    if (stagedFiles.some((f) => f.scanning)) {
      setStatus("Still scanning attachments — please wait…");
      return;
    }
    // While a file is staging, only allow plain text (attach stays locked).
    const files =
      editingMessage || (outgoingFile && !outgoingFile.cancelled) ? [] : stagedFiles;
    const body = text.trim();
    const replyId = replyTo?.id;
    if (!files.length && !body) return;
    if (active) {
      draftsRef.current[active.id] = "";
      stagedDraftsRef.current[active.id] = [];
    }
    setText("");
    setReplyTo(null);
    if (editingMessage) {
      for (const f of files) if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      if (body) await sendText(body, replyId);
      else setEditingMessage(null);
      return;
    }
    setEditingMessage(null);
    if (!files.length) {
      if (body) {
        try {
          await sendText(body, replyId);
        } catch {
          setText(body);
        }
      }
      return;
    }
    // Scan the complete selection before uploading anything. This prevents one
    // warning dialog per file and lets the user make one informed batch decision.
    const scanCandidates: Array<{ name: string; path: string }> = [];
    for (const sf of files) {
      const src = sf.source;
      if (sf.isDir && !(src instanceof File)) {
        // Direct folder streaming streams directly; skip individual file listing
        continue;
      } else {
        const path = src instanceof File
          ? (src as File & { path?: string }).path || ""
          : src.path;
        if (path) scanCandidates.push({ name: sf.name.replace(/\/$/, ""), path });
      }
    }

    const flaggedFiles: Array<{ name: string; detail: string }> = [];
    const scanFailures: string[] = [];
    for (const candidate of scanCandidates) {
      try {
        const result = await peerApi.scanFile(candidate.path);
        if (!result.clean) flaggedFiles.push({ name: candidate.name, detail: result.detail });
      } catch (err: any) {
        // Keep the existing non-blocking scanner-failure policy, but make it visible.
        scanFailures.push(candidate.name);
        console.warn(`Virus scan failed for ${candidate.name}`, err);
      }
    }

    if (flaggedFiles.length) {
      const confirmed = await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (value: boolean) => {
          if (settled) return;
          settled = true;
          setScanWarn(null);
          resolve(value);
        };
        setScanWarn({
          title: `Scanner warning — ${flaggedFiles.length} file${flaggedFiles.length === 1 ? "" : "s"}`,
          detail: flaggedFiles.map((f) => `${f.name}\n${f.detail}`).join("\n\n"),
          body: `Windows Defender reported a concern for ${flaggedFiles.length === 1 ? "this file" : "these files"}. This can be a false positive. Sending will still encrypt and deliver ${flaggedFiles.length === 1 ? "it" : "them"}; the recipient's scanner may also warn.`,
          proceedLabel: "Send anyway",
          onProceed: () => finish(true),
          onCancel: () => finish(false),
        });
      });
      if (!confirmed) {
        setStatus("Nothing sent — batch cancelled after virus scan warning.");
        return;
      }
    }
    if (scanFailures.length) {
      setStatus(
        `Warning: virus scan unavailable for ${scanFailures.length} file${
          scanFailures.length === 1 ? "" : "s"
        }; continuing anyway.`
      );
    }

    // Clear the composer only after preflight succeeds, so a cancelled batch
    // remains staged and the user can remove files or try again.
    const captureIds = files.map((f) => f.captureId).filter(Boolean) as string[];
    // Clear UI staging without discarding capture temps yet (send still needs the paths).
    if (!outgoingFile || outgoingFile.cancelled) {
      setStagedFiles((prev) => {
        for (const f of prev) {
          if (
            f.previewUrl?.startsWith("blob:") &&
            !files.some((x) => x.id === f.id && x.previewUrl === f.previewUrl)
          ) {
            URL.revokeObjectURL(f.previewUrl);
          }
        }
        return [];
      });
    }

    // Upload all attachments, then post ONE message (caption + files together).
    queueAbortRef.current = false;
    const fileIds: string[] = [];
    /** Capture temps to promote into durable outgoing cache before discard. */
    const capturePromotions: {
      fileId: string;
      captureId: string;
      sourcePath: string;
      name: string;
    }[] = [];
    const keptPreviewUrls = new Set<string>();
    const sendables = files.filter((sf) => !(sf.isDir && !(sf.source instanceof File)));
    let batchPos = 0;
    for (const sf of files) {
      if (queueAbortRef.current) break;
      const src = sf.source;
      if (sf.isDir && !(src instanceof File)) {
        if (sf.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(sf.previewUrl);
        try {
          const fid = await sendFolderDirectly(src.path, sf.name.replace(/\/$/, ""), {
            skipNotice: true,
            knownMeta: sf.totalFiles && sf.size ? { total_files: sf.totalFiles, total_bytes: sf.size } : undefined,
          });
          if (fid) {
            fileIds.push(fid);
            setFileNames((s) => ({ ...s, [fid]: sf.name }));
            setFileSizes((s) => ({ ...s, [fid]: sf.size }));
          }
        } catch (err: any) {
          setStatus(err?.message || String(err));
        }
        continue;
      }
      batchPos += 1;
      const id = await sendFile(src, {
        skipNotice: true,
        batchIndex: batchPos,
        batchTotal: sendables.length,
      });
      if (id) {
        fileIds.push(id);
        setFileNames((s) => ({ ...s, [id]: sf.name }));
        setFileSizes((s) => ({ ...s, [id]: sf.size }));
        if (sf.previewUrl && isImageFileName(sf.name)) {
          if (sf.previewUrl.startsWith("blob:")) keptPreviewUrls.add(sf.previewUrl);
          setFileThumbs((s) => ({ ...s, [id]: sf.previewUrl! }));
        }
        if (sf.captureId && !(src instanceof File) && src.path) {
          capturePromotions.push({
            fileId: id,
            captureId: sf.captureId,
            sourcePath: src.path,
            name: sf.name,
          });
        }
      }
    }
    for (const f of files) {
      if (f.previewUrl?.startsWith("blob:") && !keptPreviewUrls.has(f.previewUrl)) {
        URL.revokeObjectURL(f.previewUrl);
      }
    }
    if (fileIds.length) {
      try {
        await sendAttachmentBundle(fileIds, body, replyId);
        // Brief status — keep it short so the toast doesn't dominate the composer.
        setStatus(
          body
            ? `Sent with ${fileIds.length} file${fileIds.length > 1 ? "s" : ""}`
            : `Sent ${fileIds.length} file${fileIds.length > 1 ? "s" : ""}`
        );
        // Keep annotated screenshots on disk (outgoing cache) so thumbs survive
        // chat switches; only then discard temp captures/.
        const discarded = new Set<string>();
        for (const item of capturePromotions) {
          try {
            const durable = await peerApi.persistOutgoingFromPath(
              item.fileId,
              item.sourcePath,
              item.name
            );
            setFileLocalPaths((prev) => ({ ...prev, [item.fileId]: durable }));
            await peerApi.discardCapture(item.captureId);
            discarded.add(item.captureId);
          } catch (err) {
            console.warn("persistOutgoingFromPath failed; keeping capture temp", err);
          }
        }
        for (const cid of captureIds) {
          // Do not discard captures we failed to promote — local_path still points there.
          if (discarded.has(cid) || capturePromotions.some((p) => p.captureId === cid)) continue;
          void peerApi.discardCapture(cid).catch(() => {});
        }
      } catch (err: any) {
        setStatus(err?.message || String(err));
      } finally {
        setOutgoingFile((o) => (o?.cancelled ? o : null));
      }
    } else if (body) {
      await sendText(body, replyId);
    }
  }

  function senderLabel(id: string) {
    if (id === profile.id) return profile.display_name;
    return (
      members.find((m) => m.user_id === id)?.display_name ||
      peers.find((p) => p.user_id === id)?.display_name ||
      "Member"
    );
  }

  const dayGroups = useMemo(() => {
    // `messages` is already scoped to the active chat (cleared on switch). Do not
    // filter by conversation_id — DM history can span related legacy ids.
    const visible = active ? messages.filter((m) => m.kind !== "poll_vote") : [];
    const out: { day: string; label: string; items: Message[] }[] = [];
    for (const m of visible) {
      const day = dayKey(m.created_at);
      const last = out[out.length - 1];
      if (!last || last.day !== day) out.push({ day, label: formatDay(m.created_at), items: [m] });
      else last.items.push(m);
    }
    return out;
  }, [messages, active?.id]);

  const inChatHits = useMemo(() => {
    if (!active || !inChatSearchOpen) return [];
    const q = inChatQuery.trim().toLowerCase();
    if (q.length < 1) return [];
    const hits: {
      messageId: string;
      kind: "text" | "file" | "media";
      preview: string;
      at: string;
      sender: string;
    }[] = [];
    const seen = new Set<string>();
    for (const m of messages) {
      if (m.conversation_id !== active.id) continue;
      if (m.kind === "deleted" || m.kind === "poll_vote" || m.kind === "reaction") continue;
      const sender = m.sender_id === profile.id ? "You" : senderLabel(m.sender_id);
      const fileIds = messageAttachmentIds(m);
      for (const fid of fileIds) {
        const name = fileNames[fid] || "";
        if (!name || !name.toLowerCase().includes(q)) continue;
        const key = `${m.id}:file:${fid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push({
          messageId: m.id,
          kind: isGridMediaName(name) ? "media" : "file",
          preview: name,
          at: m.created_at,
          sender,
        });
      }
      if (m.kind !== "file_notice") {
        let body = plain[m.id] || "";
        if (m.kind === "announcement" || m.kind === "snippet" || m.kind === "poll") {
          try {
            const parsed = JSON.parse(body);
            body = [parsed.title, parsed.body, parsed.filename]
              .filter(Boolean)
              .join(" · ");
          } catch {
            /* keep raw */
          }
        }
        if (body.toLowerCase().includes(q)) {
          const key = `${m.id}:text`;
          if (!seen.has(key)) {
            seen.add(key);
            hits.push({
              messageId: m.id,
              kind: "text",
              preview: body.replace(/\s+/g, " ").trim().slice(0, 140),
              at: m.created_at,
              sender,
            });
          }
        }
      }
      if (hits.length >= 60) break;
    }
    return hits;
  }, [
    active,
    inChatSearchOpen,
    inChatQuery,
    messages,
    plain,
    fileNames,
    profile.id,
    members,
    peers,
  ]);

  function jumpToInChatHit(messageId: string) {
    stickToBottomRef.current = false;
    setHighlightMsgId(messageId);
  }

  const {
    abortOutgoingTransfer,
    abortIncomingTransfer,
    dismissOutgoingTransfer,
    dismissIncomingTransfer,
    pauseOutgoingTransfer,
    resumeOutgoingTransfer,
    pauseIncomingTransfer,
    resumeIncomingTransfer,
    closeFilePreview,
  } = useFileTransfer({
    outgoingFile,
    incomingFile,
    setOutgoingFile,
    setIncomingFile,
    setFilePreview,
    setFileThumbs,
    setPreviewBusy,
    setStatus,
    abortSendRef,
    queueAbortRef,
    pauseRef,
    cancelReceiveRef,
    pauseOpenRef,
    abortOpenRef,
  });

  async function retryOutgoingTransfer() {
    const cur = outgoingFile;
    if (!cur?.cancelled || !cur.sourcePath) {
      setStatus("Re-attach the file to send again.");
      return;
    }
    const path = cur.sourcePath;
    const name = cur.name;
    const size = cur.sizeBytes || 0;
    setOutgoingFile(null);
    try {
      await sendFile({ path, name, size });
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  async function retryIncomingTransfer() {
    const cur = incomingFile;
    if (!cur?.cancelled || !cur.fileId) return;
    const uploaderId = cur.uploaderId || profile.id;
    setIncomingFile(null);
    cancelReceiveRef.current = false;
    abortOpenRef.current = false;
    pauseOpenRef.current = false;
    await downloadFileToDownloads(cur.fileId, uploaderId, { openAfter: true });
  }

  /**
   * Open attachment from disk when we already have it (sender original / prior download).
   * Otherwise download once, then open with the OS viewer — no re-download on later clicks.
   */
  async function openAttachment(fileId: string, uploaderId: string) {
    if (incomingFile?.fileId === fileId) {
      if (incomingFile.paused) {
        pauseOpenRef.current = false;
        abortOpenRef.current = false;
        cancelReceiveRef.current = false;
        setIncomingFile((f) =>
          f ? { ...f, paused: false, label: "Downloading…" } : f
        );
        await downloadFileToDownloads(fileId, uploaderId, { openAfter: true });
      } else {
        abortIncomingTransfer();
      }
      return;
    }
    try {
      const file = await peerApi.getFile(fileId);
      if (!file) throw new Error("File metadata missing");
      const name = fileNames[fileId] || "";
      // Route previewable files (images, PDFs, etc.) through the in-app previewer.
      if (name && canPreviewFileName(name)) {
        const galleryFileIds = messages
          .filter((m) => m.conversation_id === active?.id && messageAttachmentIds(m).some(
            (id) => { const n = fileNames[id]; return n && canPreviewFileName(n); }
          ))
          .flatMap((m) => messageAttachmentIds(m))
          .filter((id) => { const n = fileNames[id]; return n && canPreviewFileName(n); });
        const index = galleryFileIds.indexOf(fileId);
        const gallery = galleryFileIds.length > 1
          ? { fileIds: galleryFileIds, index: Math.max(0, index) }
          : undefined;
        await previewFile(fileId, uploaderId, gallery);
        return;
      }
      if (file.local_path) {
        try {
          const revealed = await peerApi.openLocalFile(fileId);
          setStatus(revealed ? `Shown in File Explorer: ${name || "file"}` : `Opened ${name || "file"}`);
          return;
        } catch {
          // Stale path — fall through to rebuild from staging / peer.
        }
      }
      // Sender: rebuild from our encrypted staging (and pin local_path), don't give up.
      // Receiver: download from the uploader peer.
      await downloadFileToDownloads(fileId, uploaderId, { openAfter: true });
    } catch (err: any) {
      if (String(err?.message || err) !== "aborted" && String(err?.message || err) !== "paused") {
        setStatus(err?.message || String(err));
      }
    }
  }

  async function retrySend(message: Message) {
    try {
      await peerApi.retryMessage(message.id);
      if (active) await refreshNewestMessages(active.id);
      setStatus("Retrying…");
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  /**
   * Invite cards tombstone ciphertext on delete — parse from plaintext cache first.
   * Clears Games "Waiting…". Withdrawing our own invite always notifies the peer
   * (even delete-for-me) so they cannot accept a match we already abandoned.
   */
  async function syncGamesAfterInviteDeleted(message: Message) {
    if (message.kind !== "game_move") return;
    const gameMsg = parseGameMsg(plain[message.id] || "");
    if (!gameMsg) return;
    const ptype = (gameMsg.payload as { type?: string })?.type;
    if (ptype !== "invite") return;
    const mid = matchIdOf(gameMsg);
    if (!mid) return;

    clearPendingMatch(mid);
    gameDispatchRef.current?.(profile.id, {
      game: gameMsg.game,
      payload: { type: "cancel", matchId: mid } as GameMsg["payload"],
    });

    const mine = message.sender_id === profile.id;
    if (!mine) return;
    const peerId = active?.kind === "dm" ? active.peer_id || "" : "";
    if (!peerId || peerId === profile.id) return;
    try {
      await sendGameMsg(peerId, {
        game: gameMsg.game,
        payload: { type: "cancel", matchId: mid } as GameMsg["payload"],
      });
    } catch {
      /* peer offline — local waiting state already cleared */
    }
  }

  async function deleteForMe(message: Message) {
    setMsgMenu(null);
    try {
      await syncGamesAfterInviteDeleted(message);
      await peerApi.deleteMessageForMe(message.id);
      if (active) await refreshNewestMessages(active.id);
      setSavedItems(await peerApi.listSavedItems().catch(() => []));
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  async function deleteForEveryone(message: Message) {
    setMsgMenu(null);
    if (!canMutateMessageToday(message.created_at)) return;
    try {
      await syncGamesAfterInviteDeleted(message);
      await peerApi.deleteMessageForEveryone(message.id);
      if (active) await refreshNewestMessages(active.id);
      setSavedItems(await peerApi.listSavedItems().catch(() => []));
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  function exitMsgSelection() {
    setMsgSelecting(false);
    setSelectedMsgIds(new Set());
    setBulkDeleteOpen(false);
    setSelectionBusy(false);
  }

  function startMsgSelection(message: Message) {
    if (!isSelectableMessageKind(message.kind)) return;
    setMsgMenu(null);
    setEmojiAnchor(null);
    setInChatSearchOpen(false);
    setInChatQuery("");
    setMsgSelecting(true);
    setSelectedMsgIds(new Set([message.id]));
  }

  function toggleMsgSelected(messageId: string) {
    setSelectedMsgIds((prev) => {
      const next = new Set(prev);
      if (next.has(messageId)) next.delete(messageId);
      else next.add(messageId);
      return next;
    });
  }

  function selectedMessagesList(): Message[] {
    return messages.filter(
      (m) => selectedMsgIds.has(m.id) && isSelectableMessageKind(m.kind)
    );
  }

  function canBulkDeleteForEveryone(msgs: Message[]): boolean {
    return (
      msgs.length > 0 &&
      msgs.every(
        (m) =>
          m.sender_id === profile.id &&
          m.kind !== "deleted" &&
          canMutateMessageToday(m.created_at)
      )
    );
  }

  function bulkDeleteEveryoneEligibleCount(msgs: Message[]): number {
    return msgs.filter(
      (m) =>
        m.sender_id === profile.id &&
        m.kind !== "deleted" &&
        canMutateMessageToday(m.created_at)
    ).length;
  }

  async function copySelectedMessages() {
    const msgs = selectedMessagesList();
    const parts = msgs
      .map((m) => copyableTextForMessage(m))
      .filter((t): t is string => !!t);
    if (!parts.length) {
      setStatus("Nothing to copy");
      return;
    }
    setSelectionBusy(true);
    try {
      await navigator.clipboard.writeText(parts.join("\n\n"));
      setStatus(parts.length > 1 ? `Copied ${parts.length} messages` : "Copied to clipboard");
    } catch {
      setStatus("Could not copy");
    } finally {
      setSelectionBusy(false);
    }
  }

  async function downloadSelectedMessages() {
    const msgs = selectedMessagesList().filter(messageIsDownloadable);
    const jobs: { fileId: string; uploaderId: string }[] = [];
    const seen = new Set<string>();
    for (const m of msgs) {
      for (const fid of messageAttachmentIds(m)) {
        if (seen.has(fid)) continue;
        seen.add(fid);
        jobs.push({ fileId: fid, uploaderId: m.sender_id });
      }
    }
    if (!jobs.length) {
      setStatus("Nothing to download");
      return;
    }
    setSelectionBusy(true);
    let ok = 0;
    try {
      for (const job of jobs) {
        try {
          await openAttachment(job.fileId, job.uploaderId);
          ok += 1;
        } catch (err: any) {
          setStatus(err?.message || String(err));
        }
      }
      if (ok > 0) {
        setStatus(ok > 1 ? `Opened ${ok} files` : "Opened file");
      }
    } finally {
      setSelectionBusy(false);
    }
  }

  function forwardSelectedMessages() {
    const msgs = selectedMessagesList();
    if (!msgs.length || !msgs.every(isTextLikeMessage)) return;
    startBulkForward(msgs);
  }

  async function saveSelectedMessages() {
    if (!active) return;
    const msgs = selectedMessagesList();
    if (!msgs.length) return;
    setSelectionBusy(true);
    try {
      for (const m of msgs) {
        let preview = (plain[m.id] || m.kind).slice(0, 500);
        const fids = messageAttachmentIds(m);
        if ((!preview || preview === m.kind) && fids.length) {
          preview = fids.map((fid) => fileNames[fid] || "File").join(", ").slice(0, 500);
        }
        await peerApi.saveItem({
          id: `save-${m.id}`,
          message_id: m.id,
          conversation_id: active.id,
          kind: m.kind,
          preview,
          created_at: new Date().toISOString(),
        });
      }
      setSavedItems(await peerApi.listSavedItems());
      setStatus(
        msgs.length > 1
          ? `Saved ${msgs.length} messages on this computer`
          : "Saved on this computer"
      );
    } catch (err: any) {
      setStatus(err?.message || String(err));
    } finally {
      setSelectionBusy(false);
    }
  }

  function formatReceiptTime(iso: string | null | undefined): string {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    const day = formatDay(iso);
    const clock = formatClock(iso);
    if (!day) return clock || "—";
    if (day === "Today") return clock;
    return `${day}, ${clock}`;
  }

  async function openMessageInfo(message: Message) {
    setMsgMenu(null);
    if (message.sender_id !== profile.id || message.kind === "deleted") return;
    setMsgInfo({ loading: true, recipients: [] });
    try {
      const data = await peerApi.getMessageReceipts(message.id);
      setMsgInfo({ loading: false, recipients: data.recipients || [] });
    } catch (err: any) {
      setMsgInfo({
        loading: false,
        error: err?.message || String(err),
        recipients: [],
      });
    }
  }

  async function runBulkDelete(mode: "me" | "everyone") {
    const msgs = selectedMessagesList();
    if (!msgs.length) {
      exitMsgSelection();
      return;
    }
    if (mode === "everyone" && !canBulkDeleteForEveryone(msgs)) return;
    const targets = [...msgs];
    setBulkDeleteBusy(true);
    const deletedIds: string[] = [];
    let failed: string | null = null;
    try {
      for (const m of targets) {
        try {
          await syncGamesAfterInviteDeleted(m);
          if (mode === "everyone") {
            await peerApi.deleteMessageForEveryone(m.id);
          } else {
            await peerApi.deleteMessageForMe(m.id);
          }
          deletedIds.push(m.id);
        } catch (err: any) {
          failed = err?.message || String(err);
          break;
        }
      }
      if (active) await refreshNewestMessages(active.id);
      setSavedItems(await peerApi.listSavedItems().catch(() => []));
      if (failed) {
        setStatus(failed);
        setSelectedMsgIds((prev) => {
          const next = new Set(prev);
          for (const id of deletedIds) next.delete(id);
          return next;
        });
        setBulkDeleteOpen(false);
        return;
      }
      exitMsgSelection();
    } finally {
      setBulkDeleteBusy(false);
      setBulkDeleteOpen(false);
    }
  }

  function labelForConversation(conversationId: string) {
    const c = convs.find((x) => x.id === conversationId) || (active?.id === conversationId ? active : null);
    if (!c) return "conversation";
    return c.kind === "dm" ? c.peer_name || "Direct" : c.title || "Group";
  }

  async function recordTransfer(row: {
    id: string;
    filename: string;
    direction: string;
    status: string;
    size_bytes?: number;
    bytes_done?: number;
    file_id?: string;
    conversation_id?: string;
    peer_label?: string;
    error?: string | null;
    verified?: boolean;
    started_at?: string;
  }) {
    const terminal =
      row.status === "completed" ||
      row.status === "failed" ||
      row.status === "interrupted" ||
      row.status === "cancelled";
    try {
      await peerApi.upsertTransfer({
        size_bytes: row.size_bytes ?? 0,
        bytes_done: row.bytes_done ?? 0,
        verified: !!row.verified,
        started_at: row.started_at || new Date().toISOString(),
        finished_at: terminal ? new Date().toISOString() : null,
        error: row.error || null,
        ...row,
      });
      setTransfers(await peerApi.listTransfers());
    } catch (err) {
      console.error("transfer log", err);
    }
  }

  async function readNextPlainChunk(source: File | { path: string }, offset: number) {
    if (source instanceof File) {
      const slice = source.slice(offset, offset + CHUNK_SIZE);
      return new Uint8Array(await slice.arrayBuffer());
    }
    // Prefer general file read — drag-drop paths live outside app bundles/.
    // Fall back to bundle reader for staged ZIP packs under app data.
    try {
      const data = await peerApi.readFileChunk(source.path, offset, CHUNK_SIZE);
      return fromB64(data);
    } catch {
      const data = await peerApi.readBundleChunk(source.path, offset, CHUNK_SIZE);
      return fromB64(data);
    }
  }

  /** Upload encrypted file chunks. When `skipNotice`, no separate file_notice is posted (caller attaches file_id). */
  async function sendFile(
    file: File | { path: string; name: string; size: number },
    opts?: {
      skipNotice?: boolean;
      batchIndex?: number;
      batchTotal?: number;
      conversationId?: string;
    }
  ): Promise<string | undefined> {
    const conversationId = opts?.conversationId ?? active?.id;
    if (!conversationId) return undefined;
    const name = file instanceof File ? file.name : file.name;
    const size = file instanceof File ? file.size : file.size;
    if (!size) {
      setStatus(`File is empty: ${name}`);
      return undefined;
    }
    if (size > MAX_FILE_BYTES) {
      setStatus(
        `File is too large (${formatBytes(size)}; max ${formatBytes(MAX_FILE_BYTES)})`
      );
      return undefined;
    }

    // Outgoing virus scanning is performed once for the whole selected batch in
    // submitComposer(), before any file is uploaded. Keep this function transfer-only.
    const chunkCount = Math.max(1, Math.ceil(size / CHUNK_SIZE));
    const transferId = `send-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const started = new Date().toISOString();
    abortSendRef.current = false;
    pauseRef.current = false;
    let fileId: string | undefined;
    const sourcePath =
      file instanceof File ? (file as File & { path?: string }).path || undefined : file.path;
    setOutgoingFile({
      conversationId,
      name,
      done: 0,
      total: chunkCount,
      sourcePath,
      sizeBytes: size,
      paused: false,
      cancelled: false,
      batchIndex: opts?.batchIndex,
      batchTotal: opts?.batchTotal,
    });
    await recordTransfer({
      id: transferId,
      filename: name,
      direction: "send",
      status: "connecting",
      size_bytes: size,
      conversation_id: conversationId,
      peer_label: labelForConversation(conversationId),
      started_at: started,
    });
    const startedMs = Date.now();
    try {
      const memberIds = await peerApi.memberIds(conversationId);
      const nameEnc = plainFilenameMeta(name);
      const created = await peerApi.createOutgoingFile({
        conversationId,
        encFilename: nameEnc.ciphertext,
        filenameNonce: nameEnc.nonce,
        sizeBytes: size,
        chunkCount,
        wrappedKeys: {},
        originalPath: file instanceof File ? (file as File & { path?: string }).path || null : file.path,
        fileCryptoV: FILE_CRYPTO_PLAIN,
      });
      fileId = created.file_id;
      setFileNames((s) => ({ ...s, [fileId!]: name }));
      setOutgoingFile((o) =>
        o
          ? {
              ...o,
              fileId,
              sourcePath: sourcePath || o.sourcePath,
              cancelled: false,
              paused: false,
            }
          : o
      );
      let sentBytes = 0;
      await recordTransfer({
        id: transferId,
        filename: name,
        direction: "send",
        status: "transferring",
        size_bytes: size,
        file_id: fileId,
        conversation_id: conversationId,
        peer_label: labelForConversation(conversationId),
        started_at: started,
      });

      const pickedPath =
        file instanceof File ? (file as File & { path?: string }).path || "" : file.path;

      if (pickedPath) {
        // Fast path: native Rust encrypt+stage (no Base64 IPC per chunk).
        let unlistenStage: (() => void) | undefined;
        try {
          let lastStageUi = 0;
          unlistenStage = await listen<{
            file_id: string;
            done: number;
            total: number;
            bytes_done: number;
          }>("file-stage-progress", (ev) => {
            if (ev.payload.file_id !== fileId) return;
            if (abortSendRef.current) return;
            const snap: OutgoingFileState = {
              conversationId,
              fileId,
              name,
              done: ev.payload.done,
              total: ev.payload.total || chunkCount,
              sourcePath,
              sizeBytes: size,
              batchIndex: opts?.batchIndex,
              batchTotal: opts?.batchTotal,
              // Preserve paused so spinner stays off while Rust parks.
              paused: pauseRef.current,
              cancelled: false,
            };
            // Store updates ~8 Hz for the progress chrome; avoid ChatScreen re-renders.
            publishTransferProgress({ outgoing: snap });
            const now = Date.now();
            if (now - lastStageUi > 400) {
              lastStageUi = now;
              setOutgoingFile((prev) => (prev?.cancelled ? prev : snap));
            }
            sentBytes = Number(ev.payload.bytes_done) || sentBytes;
          });
          const staged = await peerApi.stageOutgoingFromPath(
            fileId,
            pickedPath,
            b64(plainFileContentKey())
          );
          if (abortSendRef.current) throw new Error("aborted");
          sentBytes = Number(staged.bytes_written) || size;
          setOutgoingFile({
            conversationId,
            fileId,
            name,
            done: staged.chunk_count || chunkCount,
            total: chunkCount,
          });
        } finally {
          unlistenStage?.();
        }
      } else {
        // Path-less File blob (rare HTML picker) — keep JS chunk loop.
        const hasher = newContentHasher();
        for (let i = 0; i < chunkCount; i++) {
          while (pauseRef.current) {
            if (abortSendRef.current) throw new Error("aborted");
            await new Promise((r) => setTimeout(r, 200));
          }
          if (abortSendRef.current) throw new Error("aborted");
          const buf = await readNextPlainChunk(
            file instanceof File ? file : { path: (file as { path: string }).path },
            i * CHUNK_SIZE
          );
          hasher.update(buf);
          await peerApi.writeFileChunk(fileId, i, b64(buf), "plain");
          sentBytes += buf.length;
          if (i === 0 || i + 1 === chunkCount || (i + 1) % 4 === 0) {
            const snap: OutgoingFileState = {
              conversationId,
              fileId,
              name,
              done: i + 1,
              total: chunkCount,
              paused: pauseRef.current,
              cancelled: false,
              sizeBytes: size,
              batchIndex: opts?.batchIndex,
              batchTotal: opts?.batchTotal,
            };
            publishTransferProgress({ outgoing: snap });
            if (i === 0 || i + 1 === chunkCount || (i + 1) % 16 === 0) {
              setOutgoingFile((prev) => (prev?.cancelled ? prev : snap));
            }
            if (i === 0 || i + 1 === chunkCount || (i + 1) % 32 === 0) {
              await recordTransfer({
                id: transferId,
                filename: name,
                direction: "send",
                status: "transferring",
                size_bytes: size,
                bytes_done: sentBytes,
                file_id: fileId,
                conversation_id: conversationId,
                peer_label: labelForConversation(conversationId),
                started_at: started,
              });
            }
            await new Promise((r) => setTimeout(r, 0));
          }
        }
        await peerApi.setFileContentHash(fileId, finishHasher(hasher));
        // Cache small path-less blobs only — never arrayBuffer a multi‑GB File.
        if (file instanceof File && size > 0 && size <= 32 * 1024 * 1024) {
          try {
            const bytes = new Uint8Array(await file.arrayBuffer());
            await peerApi.cacheOutgoingPlain(fileId, name, b64(bytes));
          } catch (cacheErr) {
            console.warn("cacheOutgoingPlain failed", cacheErr);
          }
        }
      }

      if (abortSendRef.current) throw new Error("aborted");
      await recordTransfer({
        id: transferId,
        filename: name,
        direction: "send",
        status: "verifying",
        size_bytes: size,
        bytes_done: sentBytes,
        file_id: fileId,
        conversation_id: conversationId,
        peer_label: labelForConversation(conversationId),
        started_at: started,
      });
      if (!opts?.skipNotice) {
        await peerApi.sendFileNotice(
          conversationId,
          fileId,
          memberIds.filter((id) => id !== profile.id)
        );
        await refreshNewestMessages(conversationId);
      }
      const seconds = Math.max(0.1, (Date.now() - startedMs) / 1000);
      await recordTransfer({
        id: transferId,
        filename: name,
        direction: "send",
        status: "completed",
        size_bytes: size,
        bytes_done: sentBytes,
        verified: true,
        file_id: fileId,
        conversation_id: conversationId,
        peer_label: labelForConversation(conversationId),
        started_at: started,
      });
      if (!opts?.skipNotice) {
        const rate = seconds > 0 ? sentBytes / seconds : 0;
        setStatus(
          rate > 0
            ? `Sent ${name} · verified · ${formatBytes(rate)}/s`
            : `Sent ${name} · verified`
        );
      }
      return fileId;
    } catch (err: any) {
      const raw = String(err?.message || err);
      if (raw === "aborted") {
        // Staging may already be purged by abortOutgoingTransfer; ignore missing file.
        if (fileId) {
          try {
            await peerApi.abortOutgoingFile(fileId);
          } catch {
            /* ignore */
          }
        }
        await recordTransfer({
          id: transferId,
          filename: name,
          direction: "send",
          status: "cancelled",
          size_bytes: size,
          file_id: fileId,
          error: "Cancelled",
          conversation_id: conversationId,
          peer_label: labelForConversation(conversationId),
          started_at: started,
        });
        setOutgoingFile((o) =>
          o
            ? {
                ...o,
                fileId: fileId || o.fileId,
                name,
                cancelled: true,
                paused: false,
                sourcePath: sourcePath || o.sourcePath,
                sizeBytes: size,
              }
            : {
                conversationId,
                fileId,
                name,
                done: 0,
                total: chunkCount,
                cancelled: true,
                paused: false,
                sourcePath,
                sizeBytes: size,
              }
        );
        setStatus("Send cancelled");
      } else {
        setStatus(explainTransferError(raw));
        await recordTransfer({
          id: transferId,
          filename: name,
          direction: "send",
          status: "failed",
          size_bytes: size,
          file_id: fileId,
          error: explainTransferError(raw),
          conversation_id: conversationId,
          peer_label: labelForConversation(conversationId),
          started_at: started,
        });
        setOutgoingFile(null);
      }
      return undefined;
    } finally {
      // Keep cancelled bubble visible; clear only after success / non-cancel failure.
      setOutgoingFile((o) => (o?.cancelled ? o : null));
      abortSendRef.current = false;
      pauseRef.current = false;
    }
  }

  async function decryptFile(fileId: string, uploaderId: string) {
    abortOpenRef.current = false;
    const file = await peerApi.getFile(fileId);
    if (!file) throw new Error("File metadata missing");
    const cryptoV = Number(file.file_crypto_v) || 1;
    const plainFile = fileUsesPlaintext(cryptoV);
    const name = normalizeTransferDisplayName(
      resolveStoredFilename(
        cryptoV,
        file.enc_filename,
        file.filename_nonce,
        file.wrapped_keys || {},
        profile.id,
        identity
      )
    );
    if (file.local_path) {
      try {
        return { file, name, data: fromB64(await peerApi.readLocalFile(fileId)) };
      } catch {
        // The file may have moved; fall back to the staged chat copy.
      }
    }
    const totalChunks = Math.max(1, Number(file.chunk_count) || 1);
    const legacyKey = plainFile
      ? null
      : unwrapContentKey(file.wrapped_keys || {}, profile.id, identity);
    setIncomingFile({
      fileId,
      conversationId: active?.id,
      name,
      done: 0,
      total: totalChunks,
      label: "Opening…",
    });
    const parts: Uint8Array[] = [];
    for (let i = 0; i < totalChunks; ) {
      if (abortOpenRef.current) throw new Error("aborted");
      const n = Math.min(FILE_FETCH_BATCH, totalChunks - i);
      const batch = await peerApi.fetchFileChunks(fileId, i, n, uploaderId);
      for (const chunk of batch) {
        const idx = Number(chunk.index ?? i);
        const raw = fromB64(chunk.data_b64);
        parts.push(
          plainFile
            ? raw
            : decryptChunk(
                legacyKey!,
                chunk.nonce,
                raw,
                cryptoV >= 2 ? idx : undefined
              )
        );
        i = idx + 1;
        if (i === 1 || i === totalChunks || i % 4 === 0) {
          setIncomingFile({
            fileId,
            conversationId: active?.id,
            name,
            done: i,
            total: totalChunks,
            label: "Opening…",
          });
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      if (!batch.length) break;
    }
    const total = parts.reduce((n, p) => n + p.length, 0);
    const merged = new Uint8Array(total);
    let off = 0;
    for (const p of parts) {
      merged.set(p, off);
      off += p.length;
    }
    return { file, name, data: merged };
  }

  async function previewFile(
    fileId: string,
    uploaderId: string,
    gallery?: { fileIds: string[]; index: number }
  ) {
    // Prefer known name so zip/exe never enter the preview path.
    const known = fileNames[fileId];
    if (known && !canPreviewFileName(known)) {
      await downloadFileToDownloads(fileId, uploaderId);
      return;
    }

    setPreviewBusy(true);
    setStatus("");
    try {
      // Step 1: ensure the file is on disk first (download if needed).
      // This shows the progress bar and saves local_path so future opens are offline.
      const fileMeta = await peerApi.getFile(fileId);
      if (!fileMeta) throw new Error("File metadata missing");

      let localPath = fileMeta.local_path;
      if (!localPath) {
        // Not yet downloaded — download it fully before showing the preview.
        // downloadFileToDownloads manages its own setPreviewBusy/setIncomingFile.
        setPreviewBusy(false);
        await downloadFileToDownloads(fileId, uploaderId);
        // After download, re-fetch meta to get the local_path.
        const updated = await peerApi.getFile(fileId);
        localPath = updated?.local_path ?? null;
        if (!localPath) return; // download was cancelled/failed
        setPreviewBusy(true);
      }

      // Step 2: decrypt from the local file for the in-memory blob/preview.
      const { file, name, data } = await decryptFile(fileId, uploaderId);
      if (abortOpenRef.current) return;
      if (!canPreviewFileName(name)) {
        // Shouldn't happen since we checked above, but be safe.
        return;
      }
      const mime = mimeForName(name);
      const bytes = new Uint8Array(data);
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
      if (isGridMediaName(name)) {
        setFileThumbs((prev) => {
          const old = prev[fileId];
          if (old && old.startsWith("blob:") && old !== url) URL.revokeObjectURL(old);
          return { ...prev, [fileId]: url };
        });
      }
      setFilePreview((current) => {
        if (current && current.url !== url) {
          setFileThumbs((thumbs) => {
            if (thumbs[current.fileId] !== current.url) {
              URL.revokeObjectURL(current.url);
            }
            return thumbs;
          });
        }
        return {
          fileId,
          uploaderId,
          name,
          url,
          mime,
          data,
          localPath: file.local_path,
          gallery,
        };
      });
    } catch (err: any) {
      if (String(err?.message || err) !== "aborted") {
        setStatus(err?.message || String(err));
      }
    } finally {
      setIncomingFile(null);
      setPreviewBusy(false);
      abortOpenRef.current = false;
    }
  }

  async function previewGalleryStep(delta: number) {
    if (!filePreview?.gallery || !active) return;
    const { fileIds, index } = filePreview.gallery;
    const next = (index + delta + fileIds.length) % fileIds.length;
    const fid = fileIds[next];
    const msg = messages.find((m) => messageAttachmentIds(m).includes(fid));
    const uploaderId = msg?.sender_id || filePreview.uploaderId;
    await previewFile(fid, uploaderId, { fileIds, index: next });
  }

  async function savePreviewedFile() {
    if (!filePreview) return;
    setStatus("Saving to Downloads…");
    try {
      const path = await peerApi.saveDownloadedFile(
        filePreview.name,
        b64(filePreview.data),
        filePreview.fileId
      );
      if (filePreview.uploaderId !== profile.id) {
        await peerApi.ackFileDownload(filePreview.fileId, filePreview.uploaderId);
      }
      setFilePreview((p) => (p ? { ...p, localPath: path } : p));
      setFileLocalPaths((prev) => ({ ...prev, [filePreview.fileId]: path }));
      setFileMetaReady((prev) => ({ ...prev, [filePreview.fileId]: true }));
      setStatus(`Saved to Downloads: ${filePreview.name}`);
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  /** Map backend transfer errors to short toast-friendly copy. */
  function explainTransferError(raw: string) {
    const msg = String(raw || "").trim();
    if (!msg) return "Transfer failed";
    // Already humanized (disk preflight, size limits, etc.) — pass through.
    if (/^Not enough disk space/i.test(msg)) return msg;
    if (/^file too large/i.test(msg)) return msg;
    if (/Folder is too large/i.test(msg)) return msg;
    if (/space/i.test(msg)) return `Not enough disk space: ${msg}`;
    if (/permission/i.test(msg)) return `Permission denied while writing the file`;
    if (/integrity/i.test(msg)) return msg;
    if (/invalid destination/i.test(msg)) return msg;
    if (/decoded file exceeds size limit/i.test(msg)) {
      return `File is too large (max ${formatBytes(MAX_FILE_BYTES)})`;
    }
    if (/offline|no ip|no port|uploader|connect|tls|fingerprint|forbidden|missing chunk/i.test(msg)) {
      return "Can't reach the sender. Keep PeerChat open on their PC (tray is OK). Retry when they're back on the LAN.";
    }
    return msg;
  }

  function statusAlertSeverity(
    text: string
  ): "error" | "warning" | "info" | "success" {
    const t = text.toLowerCase();
    if (/warning:|virus scan unavailable|scan warning|⚠/.test(t)) return "warning";
    if (
      /^blocked —|^unblocked$|sent |shared |saved |copied|opened|downloaded|forwarded|updated|removed|deleted|verified|shown in|desktop notifications|profile updated|group renamed|group deleted|chat deleted|download folder/.test(
        t
      )
    ) {
      return "success";
    }
    if (
      /fail|error|could not|couldn't|denied|too large|not enough|can't|cannot|missing|aborted|nothing sent|file not sent|author is not on the lan/.test(
        t
      )
    ) {
      return "error";
    }
    if (
      /cancelled|paused|waiting|scanning|packing|downloading|unpacking|retrying|pin limit|select a conversation|re-attach|add a title|one file per/.test(
        t
      )
    ) {
      return "info";
    }
    return "info";
  }

  async function downloadFileToDownloads(
    fileId: string,
    uploaderId: string,
    opts?: { openAfter?: boolean }
  ) {
    setPreviewBusy(true);
    abortOpenRef.current = false;
    pauseOpenRef.current = false;
    cancelReceiveRef.current = false;
    const transferId = `recv-${fileId}`;
    const started = new Date().toISOString();
    let name = "file";
    try {
      const file = await peerApi.getFile(fileId);
      if (!file) throw new Error("File metadata missing");
      const cryptoV = Number(file.file_crypto_v) || 1;
      const plainFile = fileUsesPlaintext(cryptoV);
      const storedName = resolveStoredFilename(
        cryptoV,
        file.enc_filename,
        file.filename_nonce,
        file.wrapped_keys || {},
        profile.id,
        identity
      );
      // Meta keeps `.pcdir`; UI/Downloads must show `Folder/` not a fake file type.
      name = normalizeTransferDisplayName(storedName);
      setFileNames((s) => ({ ...s, [fileId]: name }));
      const key = plainFile
        ? plainFileContentKey()
        : unwrapContentKey(file.wrapped_keys || {}, profile.id, identity);
      if (file.local_path) {
        try {
          const revealed = await peerApi.openLocalFile(fileId);
          setStatus(revealed ? `Shown in File Explorer: ${name}` : `Opened ${name}`);
          return;
        } catch {
          /* path gone — re-download */
        }
      }
      const totalChunks = Math.max(1, Number(file.chunk_count) || 1);
      const isRawFolder = isRawFolderTransferName(storedName);
      const isTarFolder = isTarFolderTransferName(storedName);
      const progress = await peerApi.beginFileReceive(fileId);
      let next = isRawFolder ? 0 : Number(progress.next_index) || 0;
      const convId = active?.id;
      const folderLabel = isRawFolder ? "Receiving folder…" : "Downloading…";
      setIncomingFile({
        fileId,
        conversationId: convId,
        name,
        done: isRawFolder ? 0 : next,
        total: isRawFolder ? 1 : totalChunks,
        label: folderLabel,
        paused: false,
        cancelled: false,
        uploaderId,
      });
      await recordTransfer({
        id: transferId,
        filename: name,
        direction: "recv",
        status: next > 0 ? "transferring" : "connecting",
        size_bytes: Number(file.size_bytes) || 0,
        bytes_done: next * CHUNK_SIZE,
        file_id: fileId,
        conversation_id: convId,
        peer_label: senderLabel(uploaderId),
        started_at: started,
      });
      // Prefer one TLS binary stream (IPMsg-style); fall back to chunk HTTP for old peers.
      let usedStream = false;
      let rawFolderPath = "";
      if (next < totalChunks && !abortOpenRef.current) {
        let unlistenStream: (() => void) | undefined;
        let unlistenFolder: (() => void) | undefined;
        try {
          let lastUi = 0;
          if (isRawFolder) {
            const folderName = folderTransferBaseName(storedName);
            let lastFolderUi = 0;
            unlistenFolder = await listen<{
              file_id: string;
              files_done: number;
              files_total: number;
              bytes_done: number;
              bytes_total: number;
            }>("folder-receive-progress", (ev) => {
              if (ev.payload.file_id !== fileId || abortOpenRef.current) return;
              const filesDone = Number(ev.payload.files_done) || 0;
              const filesTotal = Number(ev.payload.files_total) || 0;
              const bytesDone = Number(ev.payload.bytes_done) || 0;
              const bytesTotal = Number(ev.payload.bytes_total) || 0;
              const useFiles = filesTotal > 0;
              const useBytes = !useFiles && bytesTotal > 0;
              const done = useFiles ? filesDone : useBytes ? bytesDone : 0;
              const total = useFiles ? filesTotal : useBytes ? bytesTotal : 1;
              const finished = useFiles
                ? filesDone >= filesTotal
                : useBytes && bytesDone >= bytesTotal;
              const now = Date.now();
              if (!finished && now - lastFolderUi < 1000) return;
              lastFolderUi = now;
              setIncomingFile({
                fileId,
                conversationId: convId,
                name,
                done,
                total,
                label: "Receiving folder…",
                paused: false,
                cancelled: false,
                uploaderId,
              });
            });
            const streamed = await peerApi.downloadFileStream(
              fileId,
              uploaderId,
              b64(key),
              0,
              folderName
            );
            if (abortOpenRef.current) {
              throw new Error(cancelReceiveRef.current ? "aborted" : "paused");
            }
            rawFolderPath = streamed.path || "";
            if (!rawFolderPath) throw new Error("Folder was not saved");
            next = totalChunks;
            usedStream = true;
          }
          if (!isRawFolder) {
            unlistenStream = await listen<{
              file_id: string;
              done: number;
              total: number;
            }>("file-stream-progress", (ev) => {
              if (ev.payload.file_id !== fileId) return;
              const snap = {
                fileId,
                conversationId: convId,
                name,
                done: ev.payload.done,
                total: ev.payload.total || totalChunks,
                label: "Downloading…" as const,
              };
              publishTransferProgress({ incoming: snap });
              const now = Date.now();
              if (now - lastUi > 250) {
                lastUi = now;
                setIncomingFile(snap);
              }
            });
            const streamed = await peerApi.downloadFileStream(
              fileId,
              uploaderId,
              b64(key),
              next
            );
            if (abortOpenRef.current) {
              throw new Error(cancelReceiveRef.current ? "aborted" : "paused");
            }
            next = Number(streamed.next_index) || totalChunks;
            usedStream = next >= totalChunks;
            setIncomingFile({
              fileId,
              conversationId: convId,
              name,
              done: next,
              total: totalChunks,
              label: "Downloading…",
            });
          }
        } catch (streamErr: any) {
          const streamMsg = String(streamErr?.message || streamErr || "");
          if (pauseOpenRef.current && !cancelReceiveRef.current) {
            throw new Error("paused");
          }
          if (abortOpenRef.current && cancelReceiveRef.current) {
            throw new Error("aborted");
          }
          if (/cancelled/i.test(streamMsg)) {
            throw new Error(cancelReceiveRef.current ? "aborted" : "paused");
          }
          if (isRawFolder) throw streamErr;
          usedStream = false;
          try {
            const prog = await peerApi.getReceiveProgress(fileId);
            next = Number(prog.next_index) || next;
          } catch {
            /* keep next */
          }
          abortOpenRef.current = false;
        } finally {
          unlistenStream?.();
          unlistenFolder?.();
        }
      }
      if (!isRawFolder && !usedStream && next < totalChunks) {
        for (let i = next; i < totalChunks; ) {
          while (pauseOpenRef.current) {
            if (abortOpenRef.current) {
              throw new Error(cancelReceiveRef.current ? "aborted" : "paused");
            }
            await new Promise((r) => setTimeout(r, 200));
          }
          if (abortOpenRef.current) {
            throw new Error(cancelReceiveRef.current ? "aborted" : "paused");
          }
          const n = Math.min(FILE_FETCH_BATCH, totalChunks - i);
          let batch;
          try {
            batch = await peerApi.fetchFileChunks(fileId, i, n, uploaderId);
          } catch (err) {
            await recordTransfer({
              id: transferId,
              filename: name,
              direction: "recv",
              status: "interrupted",
              file_id: fileId,
              error: explainTransferError(String((err as any)?.message || err)),
              peer_label: senderLabel(uploaderId),
              started_at: started,
            });
            throw err;
          }
          for (const chunk of batch) {
            const idx = Number(chunk.index ?? i);
            while (pauseOpenRef.current) {
              if (abortOpenRef.current) {
                throw new Error(cancelReceiveRef.current ? "aborted" : "paused");
              }
              await new Promise((r) => setTimeout(r, 200));
            }
            if (abortOpenRef.current) {
              throw new Error(cancelReceiveRef.current ? "aborted" : "paused");
            }
            const raw = fromB64(chunk.data_b64);
            const plain = plainFile
              ? raw
              : decryptChunk(
                  key,
                  chunk.nonce,
                  raw,
                  cryptoV >= 2 ? idx : undefined
                );
            await peerApi.appendFileReceive(fileId, idx, b64(plain));
            i = idx + 1;
            setIncomingFile({
              fileId,
              conversationId: convId,
              name,
              done: i,
              total: totalChunks,
              label: "Downloading…",
              paused: false,
            });
          }
          if (!batch.length) break;
        }
      }
      await recordTransfer({
        id: transferId,
        filename: name,
        direction: "recv",
        status: "verifying",
        size_bytes: Number(file.size_bytes) || 0,
        bytes_done: Number(file.size_bytes) || 0,
        file_id: fileId,
        peer_label: senderLabel(uploaderId),
        started_at: started,
      });
      let path: string;
      if (isRawFolder) {
        path = rawFolderPath;
      } else if (isTarFolder) {
        const folderName = folderTransferBaseName(storedName);
        let unlistenUnpack: (() => void) | undefined;
        let lastUnpackUi = 0;
        try {
          setIncomingFile({
            fileId,
            conversationId: convId,
            name,
            done: 0,
            total: 0,
            label: "Unpacking folder…",
            paused: false,
            cancelled: false,
            uploaderId,
          });
          unlistenUnpack = await listen<{ file_id: string; unpacked_files: number }>(
            "folder-unpack-progress",
            (ev) => {
              if (ev.payload.file_id !== fileId) return;
              const now = Date.now();
              if (now - lastUnpackUi < 1000) return;
              lastUnpackUi = now;
              const n = Number(ev.payload.unpacked_files) || 0;
              setIncomingFile({
                fileId,
                conversationId: convId,
                name,
                done: n,
                total: 0,
                label: `Unpacking folder… ${n.toLocaleString()} files`,
                paused: false,
                cancelled: false,
                uploaderId,
              });
            }
          );
          path = await peerApi.finalizeFolderReceive(fileId, folderName);
        } finally {
          unlistenUnpack?.();
        }
      } else {
        // Never persist internal folder markers as a real Downloads file.
        if (
          isRawFolderTransferName(name) ||
          isTarFolderTransferName(name) ||
          isRawFolderTransferName(storedName) ||
          isTarFolderTransferName(storedName)
        ) {
          throw new Error("Folder transfer did not complete — try Download again");
        }
        path = await peerApi.finalizeFileReceive(fileId, name);
      }
      // Record local path so the UI immediately knows this file is saved.
      setFileLocalPaths((prev) => ({ ...prev, [fileId]: path }));
      setFileMetaReady((prev) => ({ ...prev, [fileId]: true }));
      const check = await peerApi.verifyDownloadedFile(fileId);

      // Virus scan — warn on hit but keep the download (preview/save already bypassed scan).
      const scanResult = isRawFolder || isTarFolder
        ? ({
            clean: true,
            engine: "none",
            detail: "folder scan runs in the background",
            skipped: true,
          } satisfies ScanResult)
        : await peerApi.scanFile(path).catch((): ScanResult => ({
            clean: true, engine: "none", detail: "scan unavailable", skipped: true,
          }));
      let scanWarned = false;
      if (!scanResult.clean) {
        scanWarned = true;
        await new Promise<void>((resolve) => {
          setScanWarn({
            title: "Scanner warning",
            detail: scanResult.detail,
            body:
              "Windows Defender reported a concern for this downloaded file. It is still saved so you can open or delete it. Treat unexpected files from unknown peers with caution.",
            proceedLabel: "Keep file",
            onProceed: () => {
              setScanWarn(null);
              resolve();
            },
            onCancel: () => {
              setScanWarn(null);
              resolve();
            },
          });
        });
      }
      if (uploaderId !== profile.id) {
        await peerApi.ackFileDownload(fileId, uploaderId).catch(() => {});
      }
      const scanNote = scanResult.skipped
        ? null
        : scanWarned
          ? `⚠ ${scanResult.engine} warning`
          : `Scanned clean by ${scanResult.engine}`;
      await recordTransfer({
        id: transferId,
        filename: name,
        direction: "recv",
        status: "completed",
        size_bytes: Number(file.size_bytes) || 0,
        bytes_done: Number(file.size_bytes) || 0,
        verified: !!check.verified,
        file_id: fileId,
        error: check.verified ? null : (check.reason || null),
        peer_label: senderLabel(uploaderId),
        started_at: started,
      });
      const verifyNote = check.verified ? "verified ✓" : "sender sent no hash";
      if (opts?.openAfter) {
        try {
          const revealed = await peerApi.openLocalFile(fileId);
          setStatus(
            revealed
              ? `Downloaded & shown in File Explorer`
              : `Downloaded & opened (${verifyNote})`
          );
        } catch {
          setStatus(`Saved (${verifyNote}${scanNote ? ` · ${scanNote}` : ""}): ${path}`);
        }
      } else {
        setStatus(`Saved (${verifyNote}${scanNote ? ` · ${scanNote}` : ""}): ${path}`);
      }
    } catch (err: any) {
      const raw = String(err?.message || err);
      if (raw === "paused") {
        await recordTransfer({
          id: transferId,
          filename: name,
          direction: "recv",
          status: "interrupted",
          file_id: fileId,
          error: "Paused — click the file again to resume",
          peer_label: senderLabel(uploaderId),
          started_at: started,
        });
        setStatus("Download paused — click resume or the file again");
        setIncomingFile((f) =>
          f
            ? { ...f, paused: true, label: "Paused" }
            : {
                fileId,
                conversationId: active?.id,
                name,
                done: 0,
                total: 1,
                label: "Paused",
                paused: true,
              }
        );
        setPreviewBusy(false);
        abortOpenRef.current = false;
        return;
      }
      if (raw === "aborted") {
        await peerApi.discardFileReceive(fileId).catch(() => {});
        await recordTransfer({
          id: transferId,
          filename: name,
          direction: "recv",
          status: "cancelled",
          file_id: fileId,
          error: "Cancelled",
          peer_label: senderLabel(uploaderId),
          started_at: started,
        });
        setIncomingFile((f) =>
          f
            ? { ...f, cancelled: true, paused: false, label: "Cancelled", uploaderId }
            : {
                fileId,
                conversationId: active?.id,
                name,
                done: 0,
                total: 1,
                label: "Cancelled",
                cancelled: true,
                paused: false,
                uploaderId,
              }
        );
        setStatus("Download cancelled");
        return;
      }
      const message = explainTransferError(raw);
      setStatus(message);
      await recordTransfer({
        id: transferId,
        filename: name,
        direction: "recv",
        status: /integrity|space|permission|destination/i.test(raw) ? "failed" : "interrupted",
        file_id: fileId,
        error: message,
        peer_label: senderLabel(uploaderId),
        started_at: started,
      });
    } finally {
      // Keep paused / cancelled UI on the message bubble; clear only when active download ends.
      setIncomingFile((f) => (f?.paused || f?.cancelled ? f : null));
      setPreviewBusy(false);
      abortOpenRef.current = false;
      // Leave cancelReceiveRef until UI dismisses so finally doesn't race a second clear.
      if (!pauseOpenRef.current) {
        cancelReceiveRef.current = false;
      }
    }
  }

  async function openPreviewedFile() {
    if (!filePreview) return;
    try {
      if (!filePreview.localPath) await savePreviewedFile();
      const revealed = await peerApi.openLocalFile(filePreview.fileId);
      if (revealed) {
        setStatus(`Shown in File Explorer: ${filePreview.name}`);
      }
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  async function handleRemoveMember(userId: string, displayName: string) {
    if (!active) return;
    const ok = await askConfirm({
      title: "Remove member?",
      body: `Remove ${displayName} from the group?`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      const remaining = members.filter((m) => m.user_id !== userId);
      const newKey = createGroupKey();
      const pubs: Record<string, string> = {
        [profile.id]: exportPublic(identity).x25519_public,
      };
      const missing: string[] = [];
      for (const m of remaining) {
        if (m.user_id === profile.id) continue;
        const p = peers.find((x) => x.user_id === m.user_id);
        if (p) pubs[m.user_id] = p.x25519_public;
        else missing.push(m.display_name);
      }
      const wraps = wrapGroupKeyForMembers(newKey, identity, pubs);
      await peerApi.removeGroupMember(active.id, userId, wraps);
      await adoptGroupKey(active.id, newKey);
      const remainingIds = remaining.map((m) => m.user_id);
      try {
        await sendGroupSystemNotice(
          active,
          `${profile.display_name} removed ${displayName}`,
          remainingIds
        );
      } catch (e) {
        console.error(e);
      }
      setMembers(await peerApi.listMembers(active.id));
      await refreshNewestMessages(active.id);
      setStatus(
        missing.length
          ? `Removed. ${missing.join(", ")} will need to come online to get the new key.`
          : "Removed from group"
      );
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  async function handleLeaveGroup() {
    if (!active) return;
    const ok = await askConfirm({
      title: "Leave group?",
      body: "Leave this group? You will keep the messages already here.",
      confirmLabel: "Leave",
      danger: true,
    });
    if (!ok) return;
    try {
      const remaining = members.filter((m) => m.user_id !== profile.id);
      let wraps: Record<string, string> | undefined;
      if (remaining.length) {
        const newKey = createGroupKey();
        const pubs: Record<string, string> = {};
        for (const m of remaining) {
          const p = peers.find((x) => x.user_id === m.user_id);
          if (p) pubs[m.user_id] = p.x25519_public;
        }
        if (Object.keys(pubs).length) wraps = wrapGroupKeyForMembers(newKey, identity, pubs);
      }
      await peerApi.leaveGroup(active.id, wraps);
      setMembersOpen(false);
      setUnreadDivider(null);
      setActive(null);
      await refresh();
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  /** Local delete for a left/removed group (must not still be a member). */
  async function handleRemoveLeftGroup(conv?: Conversation | null) {
    const target = conv || active;
    if (!target || target.kind !== "group") return;
    const left =
      target.i_am_member === false ||
      (target.id === active?.id && membersLoaded && !inGroup);
    if (!left) {
      setStatus("You're still in this group. Leave the group first, then Delete chat.");
      return;
    }
    const title = target.title?.trim() || "this group";
    const ok = await askConfirm({
      title: "Delete chat?",
      body: `Delete “${title}” from your chats? Messages and files are removed on this computer only. Other members keep the group.`,
      confirmLabel: "Delete chat",
      danger: true,
    });
    if (!ok) return;
    try {
      await peerApi.deleteConversationLocal(target.id);
      setMembersOpen(false);
      if (active?.id === target.id) {
        setUnreadDivider(null);
        setActive(null);
      }
      await refresh();
      setStatus("Chat deleted");
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  /** Remove a DM thread locally; keeps peer trust/pin so reopening does not ask first-pass again. */
  async function handleDeleteDmChat(conv: Conversation) {
    if (conv.kind !== "dm") return;
    const name = conv.peer_name || "this person";
    const ok = await askConfirm({
      title: "Delete chat?",
      body: `Delete chat with ${name}? Messages are removed on this computer only. You can message them again later without re-trusting.`,
      confirmLabel: "Delete chat",
      danger: true,
    });
    if (!ok) return;
    try {
      await peerApi.deleteConversationLocal(conv.id);
      if (active?.id === conv.id) {
        setUnreadDivider(null);
        setActive(null);
      }
      await refresh();
      setStatus("Chat deleted");
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  async function postAnnouncement() {
    if (!active) return;
    if (stagedFiles.some((f) => f.scanning)) {
      setStatus("Still scanning attachments — please wait…");
      return;
    }
    const title = announceCompose.title.trim();
    const body = announceCompose.body.trim();
    const files = [...stagedFiles];
    if (!title && !body && !files.length) return;
    if (!title || !body) {
      if (files.length && (!title || !body)) {
        setStatus("Add a title and message for the announcement (file attaches to the same post).");
        return;
      }
      return;
    }
    setAnnounceBusy(true);
    try {
      const gk = await ensureGroupKey(active.id);
      if (!gk) {
        setStatus("Waiting for group encryption key…");
        return;
      }
      setStatus("");
      let fileId: string | undefined;
      let fileLabel: string | undefined;
      if (files.length) {
        if (files.length > 1) {
          setStatus("One file per announcement — using the first attachment.");
        }
        const sf = files[0];
        clearStagedFiles();
        if (active) {
          stagedDraftsRef.current[active.id] = [];
        }
        if (sf.isDir && !(sf.source instanceof File)) {
          fileId = await sendFolderDirectly(sf.source.path, sf.name.replace(/\/$/, ""), {
            skipNotice: true,
            knownMeta: sf.totalFiles && sf.size ? { total_files: sf.totalFiles, total_bytes: sf.size } : undefined,
          });
          fileLabel = sf.name;
          if (fileId) setFileNames((s) => ({ ...s, [fileId!]: sf.name }));
          // folder send posts its own notice; fall back to text-only announcement
          // folder attached to announcement
        } else {
          fileId = await sendFile(
            sf.source instanceof File ? sf.source : sf.source,
            { skipNotice: true }
          );
          fileLabel = sf.name;
          if (fileId) setFileNames((s) => ({ ...s, [fileId!]: sf.name }));
        }
      }
      await sendEncrypted(
        "announcement",
        JSON.stringify({
          title,
          body,
          ...(fileLabel ? { filename: fileLabel } : {}),
        }),
        undefined,
        {
          file_id: fileId ?? null,
          attachments: fileId ? [fileId] : null,
        }
      );
      setAnnounceCompose({ title: "", body: "" });
      setStatus(fileId ? "Announcement posted with attachment" : "Announcement posted");
    } catch (err: any) {
      setStatus(err?.message || String(err));
    } finally {
      setOutgoingFile((o) => (o?.cancelled ? o : null));
      setAnnounceBusy(false);
    }
  }

  const {
    handleAddMembers,
    handleRenameGroup,
    handleDeleteGroup,
    handleToggleMembersCanAdd,
    handleSetMemberRole,
  } = useGroupAdmin({
    active,
    identity,
    peers,
    profile,
    addPick,
    renameDraft,
    ensureGroupKey,
    sendGroupSystemNotice,
    askConfirm,
    refresh,
    setAddPick,
    setMembers,
    setActive,
    setMembersOpen,
    setStatus,
  });

  async function createGroup() {
    if (!groupTitle.trim() || !groupPick.length) return;
    try {
      const gk = createGroupKey();
      const pubs: Record<string, string> = {
        [profile.id]: exportPublic(identity).x25519_public,
      };
      let allPeers = peers;
      if (groupPick.some((id) => !allPeers.find((p) => p.user_id === id && p.x25519_public))) {
        try {
          allPeers = await peerApi.listPeers();
        } catch {
          /* ignore */
        }
      }
      const missing: string[] = [];
      for (const id of groupPick) {
        const u = allPeers.find((x) => x.user_id === id);
        if (u?.x25519_public) {
          pubs[id] = u.x25519_public;
        } else {
          missing.push(u?.display_name || id);
          appLog("warn", "[GroupCrypto:createGroup:missing_pub]", {
            member_id: id,
            member_name: u?.display_name || "",
          });
        }
      }
      if (missing.length) {
        setStatus(
          `Cannot create group until these people are discovered/online: ${missing.join(", ")}`
        );
        return;
      }
      const wraps = wrapGroupKeyForMembers(gk, identity, pubs);
      for (const id of [profile.id, ...groupPick]) {
        if (!wraps[id]) {
          setStatus(`Missing group key wrap for ${id}`);
          return;
        }
      }
      appLog("info", "[GroupCrypto:createGroup]", {
        member_ids: groupPick,
        wrap_count: Object.keys(wraps).length,
        creator: profile.id,
      });
      const conversation = await peerApi.createGroup(groupTitle.trim(), groupPick, wraps);
      setGroupKeys((g) => ({ ...g, [conversation.id]: gk }));
      groupKeysRef.current = { ...groupKeysRef.current, [conversation.id]: gk };
      await persistMyGroupWrap(conversation.id, gk);
      await sendGroupSystemNotice(
        conversation,
        `${profile.display_name} started the group`,
        groupPick
      );
      setGroupOpen(false);
      setGroupTitle("");
      setGroupPick([]);
      selectConversation(conversation);
      setTab(1);
      await refresh();
    } catch (err: any) {
      setStatus(err?.message || String(err));
    }
  }

  const commandCtx: CommandContext = {
    hasConversation: !!active && inGroup,
    isGroup: active?.kind === "group" && inGroup,
    hasMessageSelection: !!(replyTo || msgMenu),
  };
  const slashToken = text.startsWith("/") ? text.split(/\s/)[0] : "";
  const slashSuggestions =
    slashToken && !editingMessage && !text.includes("\n") ? matchingCommands(slashToken, commandCtx) : [];

  async function runSlash(name: string) {
    setText("");
    if (active) draftsRef.current[active.id] = "";
    if (name === "/send") {
      void pickAndStageFiles();
    } else if (name === "/bundle") {
      setBundleOpen(true);
    } else if (name === "/folder") {
      void pickAndStageFolder();
    } else if (name === "/calendar") {
      setNav("calendar");
    } else if (name === "/peers") {
      setNav("people");
      setTab(0);
    } else if (name === "/announce") {
      setAnnounceOpen(true);
    } else if (name === "/poll") {
      setPollOpen(true);
    } else if (name === "/snippet") {
      setSnippetOpen(true);
    } else if (name === "/search") {
      setSearchOpen(true);
    } else if (name === "/pin") {
      const target = replyTo || msgMenu?.message;
      if (!target) setStatus("Select or reply to a message, then use /pin.");
      else await togglePinMessage(target);
    } else if (name === "/help") {
      setHelpOpen(true);
    }
  }

  async function runSearch() {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      setSearchHits([]);
      return;
    }
    setSearchBusy(true);
    const hits: {
      id: string;
      title: string;
      detail: string;
      conversationId?: string;
      messageId?: string;
    }[] = [];
    for (const c of convs) {
      const title = (c.kind === "dm" ? c.peer_name : c.title) || "";
      if (title.toLowerCase().includes(q)) {
        hits.push({ id: `c-${c.id}`, title, detail: c.kind === "group" ? "Group" : "Direct message", conversationId: c.id });
      }
    }
    for (const item of savedItems) {
      if (item.preview.toLowerCase().includes(q)) {
        hits.push({
          id: `s-${item.id}`,
          title: item.preview,
          detail: "Saved",
          conversationId: item.conversation_id,
          messageId: item.message_id || undefined,
        });
      }
    }
    for (const row of transfers) {
      if (row.filename.toLowerCase().includes(q)) {
        hits.push({ id: `t-${row.id}`, title: row.filename, detail: `Transfer · ${row.status}`, conversationId: row.conversation_id || undefined });
      }
    }
    for (const c of convs) {
      try {
        if (c.kind === "group") {
          try {
            await ensureGroupKey(c.id);
          } catch {
            continue;
          }
        }
        let beforeSortKey: string | null = null;
        let beforeId: string | null = null;
        let scanned = 0;
        const SCAN_CAP = 400;
        while (hits.length <= 40 && scanned < SCAN_CAP) {
          const page = await peerApi.listMessages(c.id, {
            limit: MESSAGE_PAGE_SIZE,
            beforeSortKey,
            beforeId,
          });
          if (!page.messages.length) break;
          scanned += page.messages.length;
          // Newest→older pages arrive ASC within page; walk newest first.
          for (const m of [...page.messages].reverse()) {
            if (m.kind === "file_notice" || m.kind === "deleted" || m.kind === "poll_vote") continue;
            let textBody = "";
            try {
              if (c.kind === "group") {
                textBody = await decryptGroupMessageText(m);
              } else {
                const senderPub =
                  m.sender_id === profile.id
                    ? exportPublic(identity).ed25519_public
                    : peers.find((p) => p.user_id === m.sender_id)?.ed25519_public;
                textBody = await decryptMessage(
                  { ...m, wrapped_keys: m.wrapped_keys || {} },
                  profile.id,
                  identity,
                  senderPub
                );
              }
            } catch {
              continue;
            }
            if (textBody.toLowerCase().includes(q)) {
              const title = c.kind === "dm" ? c.peer_name || "Direct" : c.title || "Group";
              hits.push({
                id: `m-${m.id}`,
                title,
                detail: textBody.slice(0, 140),
                conversationId: c.id,
                messageId: m.id,
              });
            }
            if (hits.length > 40) break;
          }
          if (!page.has_more_older) break;
          const oldest = page.messages[0]!;
          beforeSortKey = oldest.sort_at || oldest.created_at;
          beforeId = oldest.id;
        }
      } catch {
        /* skip locked conversation */
      }
      if (hits.length > 40) break;
    }
    setSearchHits(hits);
    setSearchBusy(false);
  }

  const activeTitle = active
    ? active.kind === "dm"
      ? active.peer_name || "Direct"
      : active.title || "Group"
    : "";
  const activeDmPeer =
    active?.kind === "dm" && active.peer_id
      ? peers.find((p) => p.user_id === active.peer_id)
      : undefined;

  const vm: ChatScreenVm = {
    SLASH_NAMES,
    abortIncomingTransfer,
    abortOutgoingTransfer,
    dismissIncomingTransfer,
    dismissOutgoingTransfer,
    retryIncomingTransfer,
    retryOutgoingTransfer,
    active,
    activeDmPeer,
    announceBoards,
    announceBusy,
    announceCompose,
    bottomSentinelRef,
    cancelEdit,
    chatSearch,
    chatSearchRef,
    clearStagedFiles,
    composerRef,
    dark,
    dayGroups,
    draftsRef,
    editingMessage,
    unreadDivider,
    hasMoreOlder,
    loadOlderMessages,
    stickToBottomRef,
    ensureAnnounceBoards,
    fileNames,
    filePickRef,
    fileSizes,
    fileThumbs,
    fileLocalPaths,
    fileMetaReady,
    filteredConvs,
    sidebarMsgHits,
    sidebarMsgSearchBusy,
    openSidebarMsgHit,
    gameInviteBusy,
    gamesOn,
    handleRemoveLeftGroup,
    highlightMsgId,
    setHighlightMsgId,
    inGroup,
    canAddMembers,
    incomingFile,
    isAnnounceBoard,
    broadcastInfoOpen,
    setBroadcastInfoOpen,
    canBroadcast,
    myDesignation,
    setPollOpen,
    lanHosts,
    lastPreviews,
    membersLoaded,
    messages,
    nav: getShellNav(),
    notifyTyping,
    openAttachment,
    openDm,
    others,
    outgoingFile,
    pauseIncomingTransfer,
    pauseOutgoingTransfer,
    peerApi,
    peers,
    plain,
    postAnnouncement,
    profile,
    reactToMessage,
    refresh,
    removeStagedFile,
    replyTo,
    resumeOutgoingTransfer,
    retrySend,
    runSlash,
    scanning,
    selectConversation,
    sendEncrypted,
    sendGameMsg,
    senderLabel,
    setAnnounceCompose,
    setChatSearch,
    setConvMenu,
    setEmojiAnchor,
    setGameInviteBusy,
    setGamesOn,
    setGroupOpen,
    setMessages,
    setMsgMenu,
    msgSelecting,
    selectedMsgIds,
    toggleMsgSelected,
    setNav,
    setPendingCalendarFocus,
    setPendingGameInvite,
    setReplyTo,
    setSlashIndex,
    setStatus,
    setText,
    slashIndex,
    slashSuggestions,
    slashToken,
    pickAndStageFiles,
    stageFiles,
    stagedFiles,
    startScreenshotCapture,
    status,
    submitComposer,
    tab: getShellTab(),
    text,
    thumbInflightRef,
    toggleBlockPeer,
    transfers,
    version
,
    addPick,
    closeFilePreview,
    convs,
    createGroup,
    filePreview,
    firstContact,
    groupOpen,
    groupPick,
    groupTitle,
    handleAddMembers,
    handleDeleteGroup,
    handleLeaveGroup,
    handleRemoveMember,
    handleRenameGroup,
    handleSetMemberRole,
    handleToggleMembersCanAdd,
    isAdmin,
    members,
    membersOpen,
    openPreviewedFile,
    pinOpen,
    identityReview,
    reviewIdentity,
    dismissIdentityReview,
    acceptIdentityReview,
    previewBusy,
    previewGalleryStep,
    renameDraft,
    savePreviewedFile,
    setAddPick,
    setFirstContact,
    setGroupPick,
    setGroupTitle,
    setMembersOpen,
    setPinOpen,
    setRenameDraft,
    setTab,
    chatInfoOpen,
    setChatInfoOpen,
    setInChatSearchOpen,
    handleDeleteDmChat,
  };

  return (
    <Box
      sx={{
        display: "flex",
        height: "100vh",
        maxHeight: "100vh",
        overflow: "hidden",
        bgcolor: "background.default",
      }}
    >
      <NavRail
        nav={getShellNav()}
        gamesOn={gamesOn}
        onSettings={() => {
          if (getShellNav() === "games" && activeGameRef.current) {
            setLeaveGameNav({ next: "settings", after: () => onSettings?.() });
            return;
          }
          setShellNav("settings");
          onSettings?.();
        }}
        setNav={setNav}
        setTab={setTab}
        ensureAnnounceBoards={ensureAnnounceBoards}
        selectConversation={selectConversation}
        listConversations={() => peerApi.listConversations()}
        profile={profile}
      />

      <ListPane vm={vm} />

      <Box
        flex={1}
        display="flex"
        flexDirection="column"
        minWidth={0}
        minHeight={0}
        height="100%"
        overflow="hidden"
      >
        <ShellMain
          calendar={
          <Suspense fallback={<Box sx={{ minHeight: "100%", display: "grid", placeItems: "center" }}><CircularProgress /></Box>}>
            <CalendarScreen
              peers={peers}
              myId={profile.id}
              myName={profile.display_name}
              onStatus={setStatus}
              focusRequest={pendingCalendarFocus}
              onFocusConsumed={() => setPendingCalendarFocus(null)}
              onNotifyShare={sendCalendarShareMsg}
            />
          </Suspense>
          }
          games={
          FEATURE_GAMES ? (gamesOn || pendingGameInvite ? (
          <Suspense
            fallback={
              <Box sx={{ minHeight: "100%", display: "grid", placeItems: "center" }}>
                <CircularProgress />
              </Box>
            }
          >
            <GamesHub
              peers={peers}
              myId={profile.id}
              myName={profile.display_name}
              sendGameMsg={sendGameMsg}
              dispatchRef={gameDispatchRef}
              strokeSyncRef={gameStrokeSyncRef}
              activeGameRef={activeGameRef}
              pendingInvite={pendingGameInvite}
              onPendingConsumed={() => setPendingGameInvite(null)}
              replayLanMoves={async (peerId, matchId) => {
                const conv = await peerApi.openDm(peerId);
                const out: { sortAt: string; id: string; senderId: string; msg: GameMsg }[] = [];
                let beforeSortKey: string | null = null;
                let beforeId: string | null = null;
                for (let pageN = 0; pageN < 20; pageN++) {
                  const page = await peerApi.listMessages(conv.id, {
                    limit: MESSAGE_PAGE_SIZE,
                    beforeSortKey,
                    beforeId,
                  });
                  for (const m of page.messages) {
                    if (m.kind !== "game_move") continue;
                    try {
                      const senderPub =
                        m.sender_id === profile.id
                          ? exportPublic(identity).ed25519_public
                          : peers.find((p) => p.user_id === m.sender_id)?.ed25519_public;
                      const plaintext = await decryptMessage(
                        { ...m, wrapped_keys: m.wrapped_keys || {} },
                        profile.id,
                        identity,
                        senderPub
                      );
                      const gm = JSON.parse(plaintext) as GameMsg;
                      if (matchIdOf(gm) === matchId) {
                        out.push({
                          sortAt: m.sort_at || m.created_at,
                          id: m.id,
                          senderId: m.sender_id,
                          msg: gm,
                        });
                      }
                    } catch {
                      /* skip */
                    }
                  }
                  if (!page.has_more_older || !page.messages.length) break;
                  const oldest = page.messages[0]!;
                  beforeSortKey = oldest.sort_at || oldest.created_at;
                  beforeId = oldest.id;
                }
                // Pages are newest-first; sort globally so multi-page matches replay cleanly.
                out.sort(
                  (a, b) =>
                    a.sortAt.localeCompare(b.sortAt) || a.id.localeCompare(b.id)
                );
                return out.map((x) => ({ senderId: x.senderId, msg: x.msg }));
              }}
            />
          </Suspense>
        ) : (
          <Box p={3}><Alert severity="info">Games are turned off in Settings.</Alert></Box>
        )) : null
          }
          saved={
          <SavedPanel
            items={savedItems}
            convs={convs}
            peers={peers}
            profile={profile}
            fileNames={fileNames}
            onOpen={(id, messageId) => {
              const conv = convs.find((c) => c.id === id);
              if (conv) {
                if (messageId) setHighlightMsgId(messageId);
                selectConversation(conv);
                setNav("chats");
                setTab(1);
              } else {
                setStatus("That chat is no longer available");
              }
            }}
            onRemove={async (id) => {
              await peerApi.deleteSavedItem(id);
              setSavedItems(await peerApi.listSavedItems());
            }}
          />
          }
          files={
          <FilesPanel
            peers={peers}
            profile={profile}
            convs={convs}
            fileNames={fileNames}
            shareBusy={shareBusy}
            openAttachment={openAttachment}
            onJumpToChat={(conversationId) => {
              const conv = convs.find((c) => c.id === conversationId);
              if (conv) {
                selectConversation(conv);
                setNav("chats");
                setTab(1);
              } else {
                setStatus("That chat is no longer available");
              }
            }}
            onSharePaths={async (paths, peerIds) => {
              await confirmShareFiles(paths, peerIds);
            }}
          />
          }
          settings={
          <Box sx={{ flex: 1, height: "100%", overflowY: "auto", bgcolor: "background.default" }}>
            <Suspense fallback={<Box sx={{ minHeight: "100%", display: "grid", placeItems: "center" }}><CircularProgress /></Box>}>
              <SettingsScreen
                profile={profile}
                identity={identity}
                version={version}
                gamesEnabled={gamesOn}
                onGamesEnabledChange={setGamesOn}
                onBack={() => {
                  setNav("chats");
                  setTab(1);
                  peerApi
                    .getAppSetting("profile_designation")
                    .then((v) => setMyDesignation((v || "").trim()))
                    .catch(() => {});
                }}
                onNameUpdated={(p) => {
                  setProfile(p);
                  onProfileUpdated?.(p);
                }}
                onDesignationUpdated={(d) => {
                  setMyDesignation(d);
                }}
              />
            </Suspense>
          </Box>
          }
          chat={
          <>
        <AppBar
          position="static"
          elevation={0}
          sx={{
            flexShrink: 0,
            bgcolor: "background.paper",
            color: "text.primary",
            borderBottom: "1px solid",
            borderColor: "divider",
            zIndex: 2,
          }}
        >
          <Toolbar sx={{ gap: 1, minHeight: 64 }}>
            {active && inChatSearchOpen && !msgSelecting ? (
              <>
                <TextField
                  inputRef={inChatSearchInputRef}
                  size="small"
                  fullWidth
                  autoFocus
                  placeholder="Search messages & files…"
                  value={inChatQuery}
                  onChange={(e) => setInChatQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setInChatSearchOpen(false);
                      setInChatQuery("");
                    } else if (e.key === "Enter" && inChatHits[0]) {
                      e.preventDefault();
                      jumpToInChatHit(inChatHits[0].messageId);
                    }
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon fontSize="small" />
                      </InputAdornment>
                    ),
                    sx: {
                      borderRadius: 2,
                      bgcolor: dark ? "chat.input" : "action.hover",
                    },
                  }}
                />
                <IconButton
                  aria-label="Close search"
                  onClick={() => {
                    setInChatSearchOpen(false);
                    setInChatQuery("");
                  }}
                >
                  <CloseIcon />
                </IconButton>
              </>
            ) : (
              <>
                {active && (
                  <Box
                    onClick={() => {
                      if (msgSelecting) return;
                      if (isAnnounceBoard) {
                        setBroadcastInfoOpen(true);
                      } else if (active.kind === "group") {
                        setRenameDraft(active.title || "");
                        setAddPick([]);
                        setMembersOpen(true);
                      } else {
                        setChatInfoOpen(true);
                      }
                    }}
                    sx={{ cursor: msgSelecting ? "default" : "pointer" }}
                  >
                    {active.kind === "group" ? (
                      <Avatar
                        sx={{
                          width: 42,
                          height: 42,
                          bgcolor: avatarColor(activeTitle),
                          color: "#FFFFFF",
                          fontSize: 22,
                          fontWeight: 700,
                        }}
                      >
                        {isAnnounceBoard ? (
                          <CampaignIcon sx={{ fontSize: 24, color: "#FFFFFF" }} />
                        ) : (
                          <GroupsIcon sx={{ fontSize: 24, color: "#FFFFFF" }} />
                        )}
                      </Avatar>
                    ) : (
                      <PeerAvatar
                        name={activeTitle}
                        avatarId={activeDmPeer?.avatar_id}
                        size={42}
                      />
                    )}
                  </Box>
                )}
                <Box
                  flex={1}
                  minWidth={0}
                  onClick={() => {
                    if (!active || msgSelecting) return;
                    if (isAnnounceBoard) {
                      setBroadcastInfoOpen(true);
                    } else if (active.kind === "group") {
                      setRenameDraft(active.title || "");
                      setAddPick([]);
                      setMembersOpen(true);
                    } else {
                      setChatInfoOpen(true);
                    }
                  }}
                  sx={{ cursor: active && !msgSelecting ? "pointer" : "default" }}
                >
                  <Typography variant="subtitle1" fontWeight={700} noWrap sx={{ display: "flex", alignItems: "center", minWidth: 0 }}>
                    <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {active ? activeTitle : "Select a conversation"}
                    </Box>
                    {active?.kind === "dm" && activeDmPeer?.team?.trim() && (
                      <Box
                        component="span"
                        sx={{
                          fontWeight: 500,
                          color: "text.secondary",
                          fontSize: "0.875rem",
                          ml: 0.75,
                          flexShrink: 0,
                        }}
                      >
                        • {activeDmPeer.team.trim()}
                      </Box>
                    )}
                  </Typography>
                  {typingLabel ? (
                    <Typography variant="caption" color="primary" display="block">
                      {typingLabel}
                    </Typography>
                  ) : active?.kind === "group" && membersLoaded ? (
                    <Typography variant="caption" color="text.secondary" display="block">
                      {members.length} {members.length === 1 ? "member" : "members"}
                    </Typography>
                  ) : active?.kind === "dm" && activeDmPeer ? (
                    <Typography
                      variant="caption"
                      display="block"
                      sx={{ color: activeDmPeer.online ? "success.main" : "text.secondary" }}
                    >
                      {activeDmPeer.online ? "Online" : lastSeenLabel(activeDmPeer.last_seen_at)}
                    </Typography>
                  ) : active ? (
                    <Typography variant="caption" color="text.secondary" display="block">
                      Media, docs & links
                    </Typography>
                  ) : null}
                </Box>
                {isAdmin && (
                  <Chip
                    size="small"
                    icon={<AdminPanelSettingsIcon fontSize="small" />}
                    label="Admin"
                    color="primary"
                    variant="outlined"
                  />
                )}
                {active && (
                  <Tooltip title="Search in chat">
                    <span>
                      <IconButton
                        aria-label="Search in chat"
                        disabled={msgSelecting}
                        onClick={() => {
                          if (msgSelecting) return;
                          setInChatSearchOpen(true);
                          requestAnimationFrame(() => inChatSearchInputRef.current?.focus());
                        }}
                      >
                        <SearchIcon />
                      </IconButton>
                    </span>
                  </Tooltip>
                )}
                {isAnnounceBoard && (
                  <IconButton
                    aria-label="Channel info"
                    disabled={msgSelecting}
                    onClick={() => {
                      if (msgSelecting) return;
                      setBroadcastInfoOpen(true);
                    }}
                  >
                    <CampaignIcon />
                  </IconButton>
                )}
                {active && (
                  <IconButton
                    aria-label="Chat options"
                    disabled={msgSelecting}
                    onClick={(e) => {
                      if (msgSelecting) return;
                      setConvMenu({ anchor: e.currentTarget, conv: active });
                    }}
                  >
                    <MoreVertIcon />
                  </IconButton>
                )}
              </>
            )}
          </Toolbar>
          {active && inChatSearchOpen && (
            <Box
              sx={{
                borderTop: "1px solid",
                borderColor: "divider",
                maxHeight: 280,
                overflow: "auto",
                bgcolor: "background.paper",
              }}
            >
              {!inChatQuery.trim() ? (
                <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1.5 }}>
                  Type to find messages, images, and files in this chat.
                </Typography>
              ) : inChatHits.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1.5 }}>
                  No matches for “{inChatQuery.trim()}”.
                </Typography>
              ) : (
                <List dense disablePadding>
                  {inChatHits.map((hit, i) => (
                    <ListItemButton
                      key={`${hit.messageId}-${hit.kind}-${i}`}
                      onClick={() => jumpToInChatHit(hit.messageId)}
                      sx={{ alignItems: "flex-start", py: 1 }}
                    >
                      <ListItemIcon sx={{ minWidth: 36, mt: 0.35 }}>
                        {hit.kind === "file" || hit.kind === "media" ? (
                          <InsertDriveFileIcon fontSize="small" color="primary" />
                        ) : (
                          <ChatIcon fontSize="small" color="action" />
                        )}
                      </ListItemIcon>
                      <ListItemText
                        primary={
                          <Typography variant="body2" noWrap fontWeight={600}>
                            {hit.preview || "…"}
                          </Typography>
                        }
                        secondary={
                          <Typography variant="caption" color="text.secondary" noWrap component="span">
                            {hit.sender}
                            {" · "}
                            {formatClock(hit.at)}
                            {hit.kind === "file"
                              ? " · File"
                              : hit.kind === "media"
                                ? " · Media"
                                : ""}
                          </Typography>
                        }
                      />
                    </ListItemButton>
                  ))}
                </List>
              )}
            </Box>
          )}
        </AppBar>

        {active && (() => {
          const pinned = messages.filter((m) => m.pinned && m.kind !== "deleted");
          if (!pinned.length) return null;
          return (
            <Box
              sx={{
                flexShrink: 0,
                px: 1.5,
                py: 0.75,
                borderBottom: "1px solid",
                borderColor: "divider",
                bgcolor: dark ? "rgba(130,169,248,0.10)" : "rgba(220,239,233,0.9)",
                display: "flex",
                flexDirection: "column",
                gap: 0.5,
                maxHeight: 120,
                overflow: "auto",
              }}
            >
              {pinned.slice(0, 5).map((m) => {
                const preview =
                  m.kind === "file_notice"
                    ? `📎 ${(m.file_id && fileNames[m.file_id]) || "File"}`
                    : (plain[m.id] || m.kind).slice(0, 120);
                return (
                  <Box
                    key={m.id}
                    onClick={() => {
                      if (msgSelecting) return;
                      stickToBottomRef.current = false;
                      setHighlightMsgId(m.id);
                    }}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 0.75,
                      cursor: msgSelecting ? "default" : "pointer",
                      borderRadius: 1,
                      px: 0.5,
                      py: 0.25,
                      "&:hover": msgSelecting ? undefined : { bgcolor: "action.hover" },
                    }}
                  >
                    <PushPinIcon sx={{ fontSize: 14, color: "primary.main" }} />
                    <Typography variant="caption" noWrap sx={{ flex: 1, fontWeight: 600 }}>
                      {preview}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
          );
        })()}

        {active?.kind === "dm" && activeDmPeer?.blocked && (
          <Alert
            severity="info"
            sx={{ borderRadius: 0, flexShrink: 0 }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => toggleBlockPeer(activeDmPeer.user_id, false)}
              >
                Unblock
              </Button>
            }
          >
            You blocked <strong>{activeDmPeer.display_name}</strong>. They can’t DM you until you
            unblock them.
          </Alert>
        )}
        {active?.kind === "dm" && activeDmPeer && !activeDmPeer.pinned && !activeDmPeer.blocked && (
          <Alert
            severity="warning"
            sx={{ borderRadius: 0, flexShrink: 0 }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => setPinOpen(activeDmPeer)}
              >
                Trust
              </Button>
            }
          >
            First contact with <strong>{activeDmPeer.display_name}</strong>. You can chat now —
            tap Trust and compare fingerprints when you can (pins their certificate).
          </Alert>
        )}
        {active?.kind === "dm" && activeDmPeer && !activeDmPeer.blocked && dmDeliveryHint && (
          <Alert
            severity={activeDmPeer.online ? "error" : "info"}
            sx={{ borderRadius: 0, flexShrink: 0 }}
          >
            {shortDeliveryBanner(
              activeDmPeer.display_name,
              dmDeliveryHint,
              !!activeDmPeer.online
            )}
          </Alert>
        )}

        <Box flex={1} minHeight={0} position="relative" display="flex" flexDirection="column">
          <Box
            ref={scroller}
            flex={1}
            minHeight={0}
            px={2}
            py={1.5}
            overflow="auto"
            position="relative"
            onScroll={(e) => {
              if (ignoreScrollRef.current) return;
              const el = e.currentTarget;
              const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
              if (dist < 80) {
                stickToBottomRef.current = true;
                setShowJumpToLatest(false);
              } else if (dist > 140) {
                stickToBottomRef.current = false;
                setShowJumpToLatest(true);
              }
              if (el.scrollTop < 120) void loadOlderMessages();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragOverChat(true);
            }}
            onDragLeave={() => setDragOverChat(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragOverChat(false);
              const files = Array.from(e.dataTransfer.files || []);
              if (files.length) stageFiles(files);
            }}
            sx={{
              bgcolor: "chat.canvas",
              backgroundImage: dark
                ? "radial-gradient(rgba(130,169,248,0.06) 1px, transparent 1px)"
                : "radial-gradient(rgba(15,107,92,0.06) 1px, transparent 1px)",
              backgroundSize: "18px 18px",
              outline: dragOverChat ? "2px dashed" : "none",
              outlineColor: "primary.main",
              outlineOffset: -8,
              opacity: chatPaintReady ? 1 : 0,
              transition: chatPaintReady ? "opacity 80ms ease-out" : "none",
            }}
          >
            {/*
              Inner column with minHeight 100% + justify flex-end keeps short threads
              visually at the bottom without a flex:1 spacer (which inflates scrollHeight
              and lets you scroll into empty space past the last message).
            */}
            <Box
              minHeight="100%"
              display="flex"
              flexDirection="column"
              justifyContent="flex-end"
              gap={0.75}
            >
            {dragOverChat && (
              <Box
                position="absolute"
                top={0}
                left={0}
                right={0}
                bottom={0}
                zIndex={5}
                display="flex"
                alignItems="center"
                justifyContent="center"
                sx={{
                  bgcolor: dark ? "rgba(130,169,248,0.12)" : "rgba(15,107,92,0.12)",
                  pointerEvents: "none",
                }}
              >
                <Paper sx={{ px: 3, py: 2 }}>
                  <Typography fontWeight={700}>Drop files to attach</Typography>
                </Paper>
              </Box>
            )}
            {!active && (
              <Box m="auto" textAlign="center" maxWidth={360}>
                <Typography variant="h5" gutterBottom>
                  Peer chat on your LAN
                </Typography>
                <Typography color="text.secondary">
                  Messages wait in your outbox if the other PC is offline, then deliver when they
                  return.
                </Typography>
              </Box>
            )}
            <MessageList vm={vm} />
            </Box>
          </Box>

          <Fade in={!!active && showJumpToLatest} unmountOnExit>
            <Box
              sx={{
                position: "absolute",
                right: 16,
                bottom: 12,
                zIndex: 4,
              }}
            >
              <Tooltip title="Jump to latest" placement="left">
                <Fab
                  size="small"
                  color="primary"
                  aria-label="Scroll to bottom"
                  onClick={() => scrollChatToBottom("smooth")}
                  sx={{ width: 40, height: 40, boxShadow: 3 }}
                >
                  <KeyboardArrowDownIcon />
                </Fab>
              </Tooltip>
            </Box>
          </Fade>
        </Box>

        {msgSelecting ? (
          <SelectionActionBar
            count={selectedMsgIds.size}
            busy={bulkDeleteBusy || selectionBusy}
            showCopy={selectedMessagesList().some((m) => !!copyableTextForMessage(m))}
            showDownload={selectedMessagesList().some(messageIsDownloadable)}
            showForward={
              selectedMessagesList().length > 0 &&
              selectedMessagesList().every(isTextLikeMessage)
            }
            showSave={selectedMessagesList().length > 0}
            showDelete={selectedMessagesList().length > 0}
            onCopy={() => void copySelectedMessages()}
            onDownload={() => void downloadSelectedMessages()}
            onForward={forwardSelectedMessages}
            onSave={() => void saveSelectedMessages()}
            onDelete={() => setBulkDeleteOpen(true)}
            onCancel={exitMsgSelection}
          />
        ) : (
          <Composer vm={vm} />
        )}
        <ScreenshotAnnotator
          open={!!screenshotCaptureId}
          captureId={screenshotCaptureId}
          onCancel={() => {
            const id = screenshotCaptureId;
            setScreenshotCaptureId(null);
            if (id) void peerApi.discardCapture(id).catch(() => {});
          }}
          onDone={({ captureId, path, name }) => {
            setScreenshotCaptureId(null);
            void stageCapturePath(path, name, captureId);
          }}
        />
          </>
          }
        />
      <EmojiPicker
        open={!!emojiAnchor}
        anchorEl={emojiAnchor}
        onClose={() => setEmojiAnchor(null)}
        onSelectEmoji={(e) => setText((t) => t + e)}
      />

      <Menu
        anchorEl={convMenu?.anchor ?? null}
        open={!!convMenu}
        onClose={() => setConvMenu(null)}
      >
        <MenuItem
          onClick={() => {
            if (convMenu) togglePinChat(convMenu.conv);
            setConvMenu(null);
          }}
        >
          <ListItemIcon>
            {convMenu?.conv.pinned_at ? (
              <PushPinIcon fontSize="small" color="primary" />
            ) : (
              <PushPinOutlinedIcon fontSize="small" />
            )}
          </ListItemIcon>
          {convMenu?.conv.pinned_at ? "Unpin chat" : "Pin chat"}
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (convMenu) toggleMuteChat(convMenu.conv);
            setConvMenu(null);
          }}
        >
          <ListItemIcon>
            {convMenu?.conv.muted ? (
              <VolumeOffIcon fontSize="small" />
            ) : (
              <VolumeUpIcon fontSize="small" />
            )}
          </ListItemIcon>
          {convMenu?.conv.muted ? "Unmute" : "Mute"}
        </MenuItem>
        {convMenu?.conv.kind === "dm" && convMenu.conv.peer_id && (
          <MenuItem
            onClick={() => {
              const c = convMenu.conv;
              setConvMenu(null);
              void blockDmFromConv(c);
            }}
          >
            <ListItemIcon>
              {peers.find((p) => p.user_id === convMenu.conv.peer_id)?.blocked ? (
                <PersonOffIcon fontSize="small" />
              ) : (
                <BlockIcon fontSize="small" color="error" />
              )}
            </ListItemIcon>
            {peers.find((p) => p.user_id === convMenu.conv.peer_id)?.blocked
              ? "Unblock"
              : "Block DMs"}
          </MenuItem>
        )}
        <Divider />
        <MenuItem
          onClick={() => {
            if (convMenu) {
              setClearIncludeFiles(false);
              setClearChatTarget(convMenu.conv);
            }
            setConvMenu(null);
          }}
        >
          <ListItemIcon>
            <DeleteOutlineIcon fontSize="small" color="error" />
          </ListItemIcon>
          <Typography color="error.main" fontWeight={600}>
            Delete messages…
          </Typography>
        </MenuItem>
        {convMenu?.conv.kind === "dm" && (
          <MenuItem
            onClick={() => {
              const c = convMenu.conv;
              setConvMenu(null);
              void handleDeleteDmChat(c);
            }}
          >
            <ListItemIcon>
              <DeleteForeverIcon fontSize="small" color="error" />
            </ListItemIcon>
            <Typography color="error.main" fontWeight={600}>
              Delete chat…
            </Typography>
          </MenuItem>
        )}
        {convMenu?.conv.kind === "group" && (
          <Tooltip
            title={
              convMenu.conv.i_am_member === false
                ? ""
                : "Leave the group first to delete it from your chats"
            }
            placement="left"
          >
            <span>
              <MenuItem
                disabled={convMenu.conv.i_am_member !== false}
                onClick={() => {
                  const c = convMenu.conv;
                  setConvMenu(null);
                  void handleRemoveLeftGroup(c);
                }}
              >
                <ListItemIcon>
                  <DeleteForeverIcon
                    fontSize="small"
                    color={convMenu.conv.i_am_member === false ? "error" : "disabled"}
                  />
                </ListItemIcon>
                <Typography
                  color={convMenu.conv.i_am_member === false ? "error.main" : "text.disabled"}
                  fontWeight={600}
                >
                  Delete chat…
                </Typography>
              </MenuItem>
            </span>
          </Tooltip>
        )}
      </Menu>

      <Menu
        anchorEl={msgMenu?.anchor ?? null}
        open={!!msgMenu}
        onClose={() => setMsgMenu(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {(!isAnnounceBoard || !msgMenu) && (
          <MenuItem onClick={() => msgMenu && startReply(msgMenu.message)}>
            <ListItemIcon>
              <ReplyIcon fontSize="small" />
            </ListItemIcon>
            Reply
          </MenuItem>
        )}
        {msgMenu &&
          msgMenu.message.sender_id !== profile.id &&
          (isAnnounceBoard || msgMenu.message.kind === "announcement") && (
            <MenuItem
              onClick={async () => {
                const peer = peers.find((p) => p.user_id === msgMenu.message.sender_id);
                setMsgMenu(null);
                if (!peer) {
                  setStatus("Author is not on the LAN right now");
                  return;
                }
                setNav("chats");
                setTab(1);
                await openDm(peer);
                setStatus(`Private reply to ${peer.display_name}`);
              }}
            >
              <ListItemIcon>
                <ReplyIcon fontSize="small" />
              </ListItemIcon>
              Reply privately
            </MenuItem>
          )}
        {msgMenu && isTextLikeMessage(msgMenu.message) && (
          <MenuItem onClick={() => msgMenu && startForward(msgMenu.message)}>
            <ListItemIcon>
              <ForwardIcon fontSize="small" />
            </ListItemIcon>
            Forward
          </MenuItem>
        )}
        {msgMenu && isTextLikeMessage(msgMenu.message) && (
          <MenuItem onClick={() => msgMenu && copyMessage(msgMenu.message)}>
            <ListItemIcon>
              <ContentCopyIcon fontSize="small" />
            </ListItemIcon>
            Copy
          </MenuItem>
        )}
        {msgMenu?.message.kind === "text" &&
          msgMenu.message.sender_id === profile.id &&
          !msgMenu.message.failed &&
          canMutateMessageToday(msgMenu.message.created_at) && (
            <MenuItem onClick={() => msgMenu && startEdit(msgMenu.message)}>
              <ListItemIcon>
                <EditIcon fontSize="small" />
              </ListItemIcon>
              Edit
            </MenuItem>
          )}
        <MenuItem
          onClick={async () => {
            if (!msgMenu || !active) return;
            const m = msgMenu.message;
            let preview = (plain[m.id] || m.kind).slice(0, 500);
            const fids = messageAttachmentIds(m);
            if ((!preview || preview === m.kind) && fids.length) {
              preview = fids.map((fid) => fileNames[fid] || "File").join(", ").slice(0, 500);
            }
            await peerApi.saveItem({
              id: `save-${m.id}`,
              message_id: m.id,
              conversation_id: active.id,
              kind: m.kind,
              preview,
              created_at: new Date().toISOString(),
            });
            setSavedItems(await peerApi.listSavedItems());
            setStatus("Saved on this computer");
            setMsgMenu(null);
          }}
        >
          <ListItemIcon>
            <BookmarkBorderIcon fontSize="small" />
          </ListItemIcon>
          Save
        </MenuItem>
        <MenuItem onClick={() => msgMenu && togglePinMessage(msgMenu.message)}>
          <ListItemIcon>
            <PushPinIcon fontSize="small" />
          </ListItemIcon>
          {msgMenu?.message.pinned ? "Unpin message" : "Pin message"}
        </MenuItem>
        {msgMenu && isSelectableMessageKind(msgMenu.message.kind) && (
            <MenuItem onClick={() => msgMenu && startMsgSelection(msgMenu.message)}>
              <ListItemIcon>
                <CheckBoxOutlinedIcon fontSize="small" />
              </ListItemIcon>
              Select messages
            </MenuItem>
          )}
        {msgMenu &&
          msgMenu.message.sender_id === profile.id &&
          msgMenu.message.kind !== "deleted" &&
          msgMenu.message.kind !== "system" && (
            <MenuItem onClick={() => msgMenu && void openMessageInfo(msgMenu.message)}>
              <ListItemIcon>
                <InfoOutlinedIcon fontSize="small" />
              </ListItemIcon>
              Info
            </MenuItem>
          )}
        <Divider />
        <MenuItem onClick={() => msgMenu && deleteForMe(msgMenu.message)}>
          <ListItemIcon>
            <DeleteOutlineIcon fontSize="small" />
          </ListItemIcon>
          Delete for me
        </MenuItem>
        {msgMenu?.message.sender_id === profile.id &&
          msgMenu.message.kind !== "deleted" &&
          canMutateMessageToday(msgMenu.message.created_at) && (
          <MenuItem onClick={() => msgMenu && deleteForEveryone(msgMenu.message)}>
            <ListItemIcon>
              <DeleteForeverIcon fontSize="small" color="error" />
            </ListItemIcon>
            Delete for everyone
          </MenuItem>
        )}
      </Menu>
        </Box>

      <PeerTrustDialogs vm={vm} />


      <GroupCreateDialog vm={vm} />

      <Dialog
        open={!!msgInfo}
        onClose={() => setMsgInfo(null)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 2 } }}
      >
        <DialogTitle sx={{ fontWeight: 800, pr: 6 }}>
          Message info
          <IconButton
            aria-label="Close"
            onClick={() => setMsgInfo(null)}
            sx={{ position: "absolute", right: 10, top: 10 }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ px: 0, py: 0 }}>
          {msgInfo?.loading ? (
            <Box sx={{ display: "grid", placeItems: "center", py: 4 }}>
              <CircularProgress size={28} />
            </Box>
          ) : msgInfo?.error ? (
            <Typography variant="body2" color="error" sx={{ px: 2.5, py: 2 }}>
              {msgInfo.error}
            </Typography>
          ) : !msgInfo?.recipients.length ? (
            <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, py: 2 }}>
              No delivery details yet. The message may still be waiting to send.
            </Typography>
          ) : (
            <List dense disablePadding>
              {msgInfo.recipients.map((r) => (
                <ListItemButton key={r.user_id} disableRipple sx={{ cursor: "default", py: 1.25, px: 2.5 }}>
                  <ListItemAvatar sx={{ minWidth: 44 }}>
                    <Avatar
                      sx={{
                        width: 36,
                        height: 36,
                        fontSize: 14,
                        fontWeight: 700,
                        bgcolor: avatarColor(r.display_name || r.user_id),
                      }}
                    >
                      {(r.display_name || r.user_id).slice(0, 1).toUpperCase()}
                    </Avatar>
                  </ListItemAvatar>
                  <ListItemText
                    primary={
                      <Typography variant="body2" fontWeight={700} noWrap>
                        {r.display_name || "Peer"}
                      </Typography>
                    }
                    secondary={
                      <Stack spacing={0.2} sx={{ mt: 0.35 }}>
                        <Typography variant="caption" color="text.secondary" component="span">
                          Delivered · {formatReceiptTime(r.delivered_at)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" component="span">
                          Read · {formatReceiptTime(r.read_at)}
                        </Typography>
                      </Stack>
                    }
                    secondaryTypographyProps={{ component: "div" }}
                  />
                  <Box sx={{ ml: 1, display: "flex", alignItems: "center" }}>
                    {r.read_at ? (
                      <DoneAllIcon sx={{ fontSize: 18, color: "#53bdeb" }} />
                    ) : r.delivered_at ? (
                      <DoneAllIcon sx={{ fontSize: 18, color: "text.secondary" }} />
                    ) : (
                      <DoneIcon sx={{ fontSize: 18, color: "text.secondary" }} />
                    )}
                  </Box>
                </ListItemButton>
              ))}
            </List>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button onClick={() => setMsgInfo(null)} sx={{ textTransform: "none", fontWeight: 600 }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={bulkDeleteOpen}
        onClose={() => !bulkDeleteBusy && setBulkDeleteOpen(false)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 2 } }}
      >
        {(() => {
          const bulkMsgs = selectedMessagesList();
          const n = bulkMsgs.length || selectedMsgIds.size;
          const everyoneOk = canBulkDeleteForEveryone(bulkMsgs);
          const everyoneEligible = bulkDeleteEveryoneEligibleCount(bulkMsgs);
          return (
            <>
              <DialogTitle sx={{ fontWeight: 800, pr: 6 }}>
                Delete {n} message{n === 1 ? "" : "s"}?
                <IconButton
                  aria-label="Close"
                  disabled={bulkDeleteBusy}
                  onClick={() => setBulkDeleteOpen(false)}
                  sx={{ position: "absolute", right: 10, top: 10 }}
                >
                  <CloseIcon />
                </IconButton>
              </DialogTitle>
              <DialogContent>
                <Typography variant="body2" color="text.secondary">
                  {everyoneOk
                    ? "Remove these messages from this chat on your device, or for everyone."
                    : everyoneEligible > 0 && everyoneEligible < bulkMsgs.length
                      ? `Delete for everyone isn’t available for this selection — only ${everyoneEligible} of ${bulkMsgs.length} are yours and from today. Others can only be deleted for you.`
                      : bulkMsgs.some((m) => m.sender_id !== profile.id)
                        ? "Delete for everyone isn’t available because some selected messages aren’t yours. You can still delete them for yourself."
                        : "Delete for everyone isn’t available (messages must be yours and from today). You can still delete them for yourself."}
                </Typography>
              </DialogContent>
              <DialogActions sx={{ px: 2.5, pb: 2, flexWrap: "wrap", gap: 1 }}>
                <Button
                  disabled={bulkDeleteBusy}
                  onClick={() => setBulkDeleteOpen(false)}
                  sx={{ textTransform: "none", mr: "auto" }}
                >
                  Cancel
                </Button>
                <Button
                  variant="outlined"
                  disabled={bulkDeleteBusy || bulkMsgs.length === 0}
                  onClick={() => void runBulkDelete("me")}
                  startIcon={<DeleteOutlineIcon />}
                  sx={{ textTransform: "none", fontWeight: 700 }}
                >
                  Delete for me
                </Button>
                {everyoneOk && (
                  <Button
                    color="error"
                    variant="contained"
                    disabled={bulkDeleteBusy}
                    onClick={() => void runBulkDelete("everyone")}
                    startIcon={<DeleteForeverIcon />}
                    sx={{ textTransform: "none", fontWeight: 700 }}
                  >
                    Delete for everyone
                  </Button>
                )}
              </DialogActions>
            </>
          );
        })()}
      </Dialog>

      <Dialog
        open={!!confirmDialog}
        onClose={() => !confirmDialog?.busy && closeConfirmDialog(false)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 2 } }}
      >
        <DialogTitle sx={{ fontWeight: 800, pr: 6 }}>
          {confirmDialog?.title}
          <IconButton
            aria-label="Close"
            disabled={!!confirmDialog?.busy}
            onClick={() => closeConfirmDialog(false)}
            sx={{ position: "absolute", right: 10, top: 10 }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {confirmDialog?.body}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button
            disabled={!!confirmDialog?.busy}
            onClick={() => closeConfirmDialog(false)}
            sx={{ textTransform: "none" }}
          >
            Cancel
          </Button>
          <Button
            color={confirmDialog?.danger ? "error" : "primary"}
            variant="contained"
            disabled={!!confirmDialog?.busy}
            onClick={() => closeConfirmDialog(true)}
            sx={{ textTransform: "none", fontWeight: 700 }}
          >
            {confirmDialog?.confirmLabel || "Confirm"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={!!clearChatTarget}
        onClose={() => !clearBusy && setClearChatTarget(null)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 2 } }}
      >
        <DialogTitle sx={{ fontWeight: 800, pr: 6 }}>
          Delete messages
          <IconButton
            aria-label="Close"
            disabled={clearBusy}
            onClick={() => setClearChatTarget(null)}
            sx={{ position: "absolute", right: 10, top: 10 }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Remove all messages in{" "}
            <strong>
              {clearChatTarget?.kind === "dm"
                ? clearChatTarget.peer_name || "this chat"
                : clearChatTarget?.title || "this group"}
            </strong>{" "}
            on this PC only. Other people keep their copies.
          </Typography>
          <FormControlLabel
            control={
              <Checkbox
                checked={clearIncludeFiles}
                onChange={(_, v) => setClearIncludeFiles(v)}
                disabled={clearBusy}
              />
            }
            label="Also delete files from this chat"
          />
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button
            disabled={clearBusy}
            onClick={() => setClearChatTarget(null)}
            sx={{ textTransform: "none" }}
          >
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            disabled={clearBusy}
            onClick={confirmClearChatMessages}
            sx={{ textTransform: "none", fontWeight: 700 }}
          >
            {clearBusy ? "Deleting…" : "Delete messages"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={forwardMessages.length > 0}
        onClose={() => setForwardMessages([])}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 2, overflow: "hidden" } }}
      >
        <DialogTitle sx={{ pb: 0.5, pr: 6 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <ForwardIcon color="primary" sx={{ transform: "scaleX(-1)" }} />
            <Box minWidth={0}>
              <Typography fontWeight={800} fontSize={18} lineHeight={1.2}>
                Forward {forwardMessages.length > 1 ? "messages" : "message"}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {forwardMessages.length} message{forwardMessages.length === 1 ? "" : "s"}
              </Typography>
            </Box>
          </Stack>
          <IconButton
            aria-label="Close"
            onClick={() => setForwardMessages([])}
            sx={{ position: "absolute", right: 10, top: 10 }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ pt: 1.5 }}>
          <TextField
            fullWidth
            size="small"
            value={forwardQuery}
            onChange={(e) => setForwardQuery(e.target.value)}
            placeholder="Search chats…"
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" color="action" />
                </InputAdornment>
              ),
            }}
            sx={{
              mb: 1.5,
              "& .MuiOutlinedInput-root": {
                borderRadius: 999,
                bgcolor: dark ? "chat.input" : "action.hover",
              },
            }}
          />
          <List dense disablePadding sx={{ maxHeight: 360, overflow: "auto", mx: -0.5 }}>
            {convs
              .filter((c) => {
                const label =
                  c.kind === "dm" ? c.peer_name || "Direct" : c.title || "Group";
                const q = forwardQuery.trim().toLowerCase();
                return !q || label.toLowerCase().includes(q);
              })
              .map((c) => {
                const label =
                  c.kind === "dm" ? c.peer_name || "Direct" : c.title || "Group";
                const selected = forwardPick.includes(c.id);
                const peer = c.kind === "dm" ? peers.find((p) => p.user_id === c.peer_id) : null;
                return (
                  <ListItemButton
                    key={c.id}
                    selected={selected}
                    onClick={() =>
                      setForwardPick((ids) =>
                        ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id]
                      )
                    }
                    sx={{
                      borderRadius: 2,
                      mb: 0.35,
                      py: 0.85,
                      "&.Mui-selected": { bgcolor: "action.selected" },
                    }}
                  >
                    <Checkbox
                      edge="start"
                      size="small"
                      checked={selected}
                      tabIndex={-1}
                      disableRipple
                      sx={{ mr: 0.5 }}
                    />
                    <ListItemAvatar sx={{ minWidth: 44 }}>
                      <Avatar
                        sx={{
                          width: 38,
                          height: 38,
                          bgcolor: avatarColor(label),
                          color: "#FFFFFF",
                          fontSize: c.kind === "group" ? 20 : 16,
                          fontWeight: 700,
                        }}
                      >
                        {c.kind === "group" ? (
                          <GroupIcon sx={{ fontSize: 20, color: "#FFFFFF" }} />
                        ) : (
                          label.slice(0, 1).toUpperCase()
                        )}
                      </Avatar>
                    </ListItemAvatar>
                    <ListItemText
                      primary={label}
                      primaryTypographyProps={{ fontWeight: 700, fontSize: 14 }}
                      secondary={
                        c.kind === "group"
                          ? "Group"
                          : peer?.online
                            ? "Online"
                            : "Chat"
                      }
                    />
                  </ListItemButton>
                );
              })}
            {!convs.length && (
              <Typography color="text.secondary" sx={{ p: 1.5 }}>
                No chats to forward to yet.
              </Typography>
            )}
          </List>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2, pt: 0.5 }}>
          <Button onClick={() => setForwardMessages([])} sx={{ textTransform: "none" }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={!forwardPick.length}
            onClick={() => void confirmForward()}
            sx={{ textTransform: "none", borderRadius: 2, px: 2, fontWeight: 700 }}
          >
            Forward{forwardPick.length ? ` (${forwardPick.length})` : ""}
          </Button>
        </DialogActions>
      </Dialog>

      <FilePreviewDialog vm={vm} />

      <GroupMembersDialog vm={vm} />

      <BroadcastChannelInfoDialog vm={vm} />

      <AnnounceDialog
        open={announceOpen}
        onClose={() => setAnnounceOpen(false)}
        onSend={async (title, body) => {
          await sendEncrypted("announcement", JSON.stringify({ title, body }));
          setAnnounceOpen(false);
        }}
      />

      <PollDialog
        open={pollOpen}
        onClose={() => setPollOpen(false)}
        onSend={async (question, options, settings) => {
          await sendEncrypted("poll", JSON.stringify({ question, options, votes: {}, ...(settings || {}) }));
          setPollOpen(false);
        }}
      />

      <SnippetDialog
        open={snippetOpen}
        onClose={() => setSnippetOpen(false)}
        onSend={async (title, body) => {
          await sendEncrypted("snippet", JSON.stringify({ title, body }));
          setSnippetOpen(false);
        }}
      />

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        query={searchQuery}
        setQuery={setSearchQuery}
        onSearch={runSearch}
        busy={searchBusy}
        results={searchHits}
        onJump={(conversationId, messageId) => {
          const conv = convs.find((c) => c.id === conversationId);
          if (conv) {
            if (messageId) {
              stickToBottomRef.current = false;
              setHighlightMsgId(messageId);
            }
            selectConversation(conv);
            setNav("chats");
            setTab(1);
          }
          setSearchOpen(false);
        }}
      />

      <BundleDialog
        open={bundleOpen}
        onClose={() => setBundleOpen(false)}
        busy={bundleBusy}
        onSend={async (items, zip, note) => {
          if (!active) return;
          setBundleBusy(true);
          try {
            let filePath: string;
            let fileSize: number;
            let fileName: string;
            if (zip) {
              if (items.length > BUNDLE_MAX_FILES) {
                throw new Error(
                  `Too many files (${items.length}; max ${BUNDLE_MAX_FILES}). Large trees like node_modules often exceed this.`
                );
              }
              const sum = items.reduce((n, i) => n + (Number(i.size) || 0), 0);
              if (sum > BUNDLE_MAX_BYTES) {
                throw new Error(
                  `Selection is about ${formatBytes(sum)} (max ${formatBytes(BUNDLE_MAX_BYTES)}).`
                );
              }
              if (sum > 500 * 1024 * 1024) {
                const ok = await askConfirm({
                  title: "Pack large selection?",
                  body: `This will pack ~${formatBytes(sum)} locally before sending (${items.length} files). Continue?`,
                  confirmLabel: "Pack & send",
                });
                if (!ok) return;
              }
              setStatus(`Packing… 0/${items.length}`);
              const unlistenPack = await listen<{
                done_files: number;
                total_files: number;
                bytes: number;
              }>("bundle-pack-progress", (ev) => {
                const { done_files, total_files, bytes } = ev.payload;
                setStatus(`Packing… ${done_files}/${total_files} (${formatBytes(bytes)})`);
              });
              let result;
              try {
                result = await peerApi.packBundle(
                  items.map((i) => ({ abs_path: i.abs_path, rel_path: i.rel_path }))
                );
              } finally {
                unlistenPack();
              }
              filePath = result.path;
              fileSize = result.size;
              fileName = result.name;
            } else {
              if (items.length !== 1) throw new Error("Select exactly one file or use ZIP for multiple files.");
              filePath = items[0].abs_path;
              fileSize = items[0].size;
              fileName = items[0].rel_path;
            }
            if (note) {
              await sendEncrypted("text", note);
            }
            await sendFile({ path: filePath, name: fileName, size: fileSize });
            if (zip) {
              await peerApi.deleteBundleFile(filePath).catch(() => {});
            }
            setBundleOpen(false);
          } catch (err: any) {
            setStatus(err?.message || String(err));
          } finally {
            setBundleBusy(false);
          }
        }}
      />

      <HelpDialog
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        ctx={commandCtx}
      />

      <Snackbar
        open={!!status}
        autoHideDuration={5500}
        onClose={() => setStatus("")}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
        sx={{ top: { xs: 72, sm: 80 } }}
      >
        <Alert
          severity={statusAlertSeverity(toastText)}
          variant="filled"
          onClose={() => setStatus("")}
          sx={{ maxWidth: 520, boxShadow: 3, whiteSpace: "pre-wrap", wordBreak: "break-word" }}
        >
          {toastText}
        </Alert>
      </Snackbar>

      <ChatProfileDialog vm={vm} />
      <TaskbarPinTipDialog open={taskbarTipOpen} onClose={() => setTaskbarTipOpen(false)} />

      {/* Virus scan warning — outgoing send confirm, or inbound download notice */}
      <Dialog open={!!scanWarn} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ color: "warning.main" }}>
          {scanWarn?.title || "Scanner warning"}
        </DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 1.5, whiteSpace: "pre-wrap" }}>
            {scanWarn?.detail}
          </Alert>
          <Typography variant="body2">
            {scanWarn?.body ||
              "Windows Defender reported a concern for this file. It can be a false positive. Sending will still encrypt and deliver it; the recipient's scanner may also warn."}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              if (scanWarn?.onCancel) scanWarn.onCancel();
              else {
                setScanWarn(null);
                setStatus("File not sent (virus scan warning).");
              }
            }}
          >
            {scanWarn?.onCancel ? "Dismiss" : "Cancel — don't send"}
          </Button>
          <Button color="warning" variant="contained" onClick={() => scanWarn?.onProceed()}>
            {scanWarn?.proceedLabel || "Send anyway"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={!!leaveGameNav}
        onClose={() => setLeaveGameNav(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Leave active game?</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            You have a game in progress. Do you want to leave the game?
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setLeaveGameNav(null)}>Stay</Button>
          <Button
            color="warning"
            variant="contained"
            onClick={() => {
              const target = leaveGameNav;
              setLeaveGameNav(null);
              activeGameRef.current = false;
              if (target) {
                setShellNav(target.next);
                target.after?.();
              }
            }}
          >
            Leave game
          </Button>
        </DialogActions>
      </Dialog>

      <SharePeersDialog
        open={pendingShareFiles.length > 0}
        paths={pendingShareFiles}
        peers={others}
        busy={shareBusy}
        onClose={() => setPendingShareFiles([])}
        onSend={async (peerIds) => {
          await confirmShareFiles([...pendingShareFiles], peerIds);
        }}
      />
    </Box>
  );
}
