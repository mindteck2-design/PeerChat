import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  Stack,
  Typography,
  alpha,
  useTheme,
} from "@mui/material";

export type GameOutcome = "win" | "lose" | "draw";

const OUTCOME_STYLE: Record<
  GameOutcome,
  {
    defaultTitle: string;
    heroEmoji: string;
    bgEmojis: string[];
    lightBg: string;
    darkBg: string;
    accent: "success" | "error" | "warning";
  }
> = {
  win: {
    defaultTitle: "You Won!!",
    heroEmoji: "🎉",
    bgEmojis: ["🎉", "😄", "🏆", "✨", "🥳", "😊", "🎊", "🌟"],
    lightBg: "linear-gradient(135deg, #e8f5e9 0%, #c8e6c9 100%)",
    darkBg: "linear-gradient(135deg, #163820 0%, #1b4d2b 100%)",
    accent: "success",
  },
  lose: {
    defaultTitle: "You Lost",
    heroEmoji: "😢",
    bgEmojis: ["😢", "😔", "💔", "😞", "🥺", "😥"],
    lightBg: "linear-gradient(135deg, #ffebee 0%, #ffcdd2 100%)",
    darkBg: "linear-gradient(135deg, #42171b 0%, #5c1e24 100%)",
    accent: "error",
  },
  draw: {
    defaultTitle: "Draw!",
    heroEmoji: "😊",
    bgEmojis: ["😊", "🤝", "🙂", "😌", "⚖️", "🙂"],
    lightBg: "linear-gradient(135deg, #fff8e1 0%, #ffe0b2 100%)",
    darkBg: "linear-gradient(135deg, #4a3210 0%, #5e3d12 100%)",
    accent: "warning",
  },
};

const BG_POSITIONS: { top: string; left: string; size: number; rot: number }[] = [
  { top: "6%", left: "6%", size: 36, rot: -14 },
  { top: "10%", left: "78%", size: 42, rot: 12 },
  { top: "38%", left: "14%", size: 32, rot: 18 },
  { top: "34%", left: "82%", size: 34, rot: -16 },
  { top: "68%", left: "8%", size: 40, rot: -10 },
  { top: "70%", left: "74%", size: 38, rot: 15 },
  { top: "18%", left: "46%", size: 28, rot: -8 },
  { top: "78%", left: "44%", size: 30, rot: 10 },
];

export function GameOverDialog({
  open,
  outcome,
  title,
  scoreText,
  detail,
  rematchLabel = "Rematch",
  onClose,
  onRematch,
  onLeave,
}: {
  open: boolean;
  outcome: GameOutcome;
  title?: string;
  scoreText?: string;
  detail?: string;
  rematchLabel?: string;
  onClose: () => void;
  onRematch?: () => void;
  onLeave?: () => void;
}) {
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  const cfg = OUTCOME_STYLE[outcome];
  const accentMain = theme.palette[cfg.accent].main;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      PaperProps={{
        sx: {
          position: "relative",
          overflow: "hidden",
          borderRadius: 3,
          background: dark ? cfg.darkBg : cfg.lightBg,
          border: `2px solid ${alpha(accentMain, dark ? 0.55 : 0.45)}`,
        },
      }}
    >
      {/* Low-opacity scattered emoji backdrop */}
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          userSelect: "none",
          overflow: "hidden",
          zIndex: 0,
        }}
      >
        {BG_POSITIONS.map((pos, idx) => (
          <Box
            key={idx}
            component="span"
            sx={{
              position: "absolute",
              top: pos.top,
              left: pos.left,
              fontSize: pos.size,
              lineHeight: 1,
              opacity: dark ? 0.16 : 0.2,
              transform: `rotate(${pos.rot}deg)`,
            }}
          >
            {cfg.bgEmojis[idx % cfg.bgEmojis.length]}
          </Box>
        ))}
      </Box>

      <DialogContent sx={{ position: "relative", zIndex: 1, textAlign: "center", pt: 3.5, pb: 2 }}>
        <Typography sx={{ fontSize: 48, lineHeight: 1.1, mb: 1 }}>
          {cfg.heroEmoji}
        </Typography>
        <Typography
          variant="h5"
          fontWeight={800}
          sx={{ color: dark ? "#fff" : theme.palette[cfg.accent].dark }}
        >
          {title || cfg.defaultTitle}
        </Typography>
        {scoreText && (
          <Box
            sx={{
              display: "inline-block",
              mt: 1.5,
              px: 2.25,
              py: 0.75,
              borderRadius: 2,
              bgcolor: alpha(dark ? "#000" : "#fff", dark ? 0.35 : 0.72),
              border: `1px solid ${alpha(accentMain, 0.35)}`,
            }}
          >
            <Typography variant="h6" fontWeight={800}>
              {scoreText}
            </Typography>
          </Box>
        )}
        {detail && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {detail}
          </Typography>
        )}
      </DialogContent>

      <DialogActions
        sx={{
          position: "relative",
          zIndex: 1,
          justifyContent: "center",
          pb: 2.5,
          px: 2.5,
          gap: 1,
          flexWrap: "wrap",
        }}
      >
        {onRematch && (
          <Button
            variant="contained"
            color={cfg.accent}
            onClick={onRematch}
            sx={{ fontWeight: 700, textTransform: "none", px: 2.5 }}
          >
            {rematchLabel}
          </Button>
        )}
        <Button
          variant="outlined"
          color="inherit"
          onClick={onClose}
          sx={{
            fontWeight: 600,
            textTransform: "none",
            bgcolor: alpha(dark ? "#000" : "#fff", dark ? 0.25 : 0.6),
          }}
        >
          Close
        </Button>
        {onLeave && (
          <Button
            variant="text"
            color="inherit"
            onClick={onLeave}
            sx={{ fontWeight: 600, textTransform: "none" }}
          >
            Leave
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

/** High-visibility turn / role banner rendered prominently above game boards. */
export function TurnBanner({
  yourTurn,
  label,
  hint,
  tone,
}: {
  yourTurn: boolean;
  label: string;
  hint?: string;
  tone?: "primary" | "success" | "warning" | "neutral";
}) {
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  const resolved = tone ?? (yourTurn ? "success" : "neutral");
  const isNeutral = resolved === "neutral";
  const colorMain = isNeutral
    ? theme.palette.text.secondary
    : theme.palette[resolved].main;

  return (
    <Box
      sx={{
        px: 2,
        py: 1.1,
        borderRadius: 2,
        border: `2px solid ${isNeutral ? theme.palette.divider : alpha(colorMain, 0.75)}`,
        bgcolor: isNeutral
          ? alpha(theme.palette.text.primary, dark ? 0.06 : 0.04)
          : alpha(colorMain, dark ? 0.2 : 0.12),
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 1.5,
        flexWrap: "wrap",
      }}
    >
      <Stack direction="row" spacing={1.25} alignItems="center">
        <Box
          sx={{
            width: 10,
            height: 10,
            borderRadius: "50%",
            bgcolor: isNeutral ? "text.disabled" : colorMain,
            boxShadow: isNeutral ? "none" : `0 0 0 4px ${alpha(colorMain, 0.25)}`,
            flexShrink: 0,
          }}
        />
        <Typography
          variant="subtitle1"
          fontWeight={800}
          sx={{ color: isNeutral ? "text.secondary" : dark ? "#fff" : theme.palette[resolved].dark }}
        >
          {label}
        </Typography>
      </Stack>
      {hint && (
        <Typography
          variant="caption"
          fontWeight={600}
          sx={{ color: isNeutral ? "text.secondary" : colorMain }}
        >
          {hint}
        </Typography>
      )}
    </Box>
  );
}
