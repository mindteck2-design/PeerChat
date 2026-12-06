/**
 * Scribble 1v1 — pure game logic + wire payloads.
 * Live ink uses ephemeral /v1/game-sync; match control uses encrypted game_move.
 */

export const SCRIBBLE_ROUND_SEC = 60;
export const SCRIBBLE_WIN_SCORE = 3;
export const SCRIBBLE_MAX_ROUNDS = 6;

export type ScribblePoint = { x: number; y: number }; // normalized 0–1

export type ScribbleSyncOp = "stroke" | "undo" | "clear";

/** Ephemeral LAN stroke payload (no secret word). */
export type ScribbleSyncPayload = {
  matchId: string;
  seq: number;
  op: ScribbleSyncOp;
  /** Normalized points for a stroke segment (op === "stroke"). */
  points?: ScribblePoint[];
  color?: string;
  width?: number;
  /** True when this batch starts a new stroke (pen down). */
  start?: boolean;
  /** Per-match secret exchanged over E2E-encrypted invite. */
  token?: string;
  user_id?: string;
};

export type ScribbleMsg =
  | { type: "invite"; matchId: string; fromName: string; syncToken?: string }
  | { type: "accept"; matchId: string }
  | { type: "decline"; matchId: string }
  | { type: "cancel"; matchId: string }
  | { type: "resign"; matchId: string }
  | { type: "rematch"; matchId: string }
  /** Drawer announces a round; word stays local to drawer (only safe hint metadata is sent). */
  | {
      type: "round_start";
      matchId: string;
      round: number;
      drawerId: string;
      timerSec: number;
      wordHint?: string;
      wordLen?: number;
      category?: string;
    }
  /** Drawer reveals an extra letter mid-round (e.g. at 30s and 15s left). */
  | { type: "hint"; matchId: string; round: number; mask: string }
  /** Drawer skips to a new word mid-round without resetting the round timer. */
  | {
      type: "word_skip";
      matchId: string;
      round: number;
      wordHint: string;
      wordLen: number;
      category: string;
    }
  /** Guesser confirms round_start arrived (drawer stops retrying). */
  | { type: "round_ack"; matchId: string; round: number }
  /** Guesser asks drawer to re-send the current round_start. */
  | { type: "round_query"; matchId: string }
  | { type: "guess"; matchId: string; text: string }
  | { type: "wrong"; matchId: string; text: string }
  | {
      type: "correct";
      matchId: string;
      word: string;
      myScore: number;
      theirScore: number;
      round: number;
    }
  | {
      type: "timeout";
      matchId: string;
      word: string;
      myScore: number;
      theirScore: number;
      round: number;
    }
  | { type: "clear"; matchId: string }
  | { type: "result"; matchId: string; winnerId: string | null };

export type ScribblePhase =
  | "lobby"
  | "drawing"
  | "round_over"
  | "match_over";

export type ScribbleState = {
  round: number;
  /** User id of current drawer (empty until round_start). */
  drawerId: string;
  myScore: number;
  theirScore: number;
  phase: ScribblePhase;
  /** Secret word — only set on the drawer locally. */
  word: string;
  /** Masked hint shown to guesser (e.g. "_ _ _ _ _"). */
  wordHint?: string;
  /** Non-space letter count of the secret word. */
  wordLen?: number;
  /** Broad category hint (e.g. "Animal", "Food"). */
  category?: string;
  /** Revealed after correct/timeout. */
  revealedWord: string;
  lastWrong: string;
  endsAt: number | null;
};

export function newScribbleState(): ScribbleState {
  return {
    round: 0,
    drawerId: "",
    myScore: 0,
    theirScore: 0,
    phase: "lobby",
    word: "",
    wordHint: "",
    wordLen: 0,
    category: "",
    revealedWord: "",
    lastWrong: "",
    endsAt: null,
  };
}

/** Normalize guess for comparison. */
export function normalizeGuess(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Strip spaces and punctuation so "paint brush" / "paint-brush" matches "paintbrush". */
export function compactGuess(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function guessMatches(word: string, guess: string): boolean {
  const w = compactGuess(word);
  if (!w.length) return false;
  return w === compactGuess(guess);
}

/** Count non-space letters in a word/phrase. */
export function wordLetterCount(word: string): number {
  return word.replace(/\s+/g, "").length;
}

/** Build a masked hint string (e.g. "ice cream" -> "_ _ _   _ _ _ _ _"). */
export function makeWordMask(word: string, revealedIndices: Iterable<number> = []): string {
  const revealed = new Set(revealedIndices);
  return word
    .split("")
    .map((ch, i) => {
      if (ch === " ") return "  ";
      if (ch === "-") return "-";
      return revealed.has(i) ? ch.toUpperCase() : "_";
    })
    .join(" ");
}

export function isMatchOver(myScore: number, theirScore: number, round: number): boolean {
  if (round >= SCRIBBLE_MAX_ROUNDS) return true;
  // Never end early on an odd round — both players must get an equal number of draws & guesses.
  if (round <= 0 || round % 2 !== 0) return false;
  // On even rounds, end early only if the trailing player cannot tie in the remaining rounds.
  const remainingEach = (SCRIBBLE_MAX_ROUNDS - round) / 2;
  return Math.abs(myScore - theirScore) > remainingEach;
}

/** Winner from my perspective once the match is over; null = draw. */
export function matchWinnerId(opts: {
  myId: string;
  opponentId: string;
  myScore: number;
  theirScore: number;
}): string | null {
  if (opts.myScore > opts.theirScore) return opts.myId;
  if (opts.theirScore > opts.myScore) return opts.opponentId;
  return null;
}

/** Compact points: drop near-duplicates in normalized space (~2px on 500px canvas). */
export function downsamplePoints(
  points: ScribblePoint[],
  minDist = 0.004
): ScribblePoint[] {
  if (points.length <= 2) return points;
  const out: ScribblePoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = out[out.length - 1];
    const p = points[i];
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    if (dx * dx + dy * dy >= minDist * minDist) out.push(p);
  }
  const last = points[points.length - 1];
  const tail = out[out.length - 1];
  if (tail.x !== last.x || tail.y !== last.y) out.push(last);
  return out;
}

export function quantizePoint(p: ScribblePoint): ScribblePoint {
  return {
    x: Math.round(p.x * 10000) / 10000,
    y: Math.round(p.y * 10000) / 10000,
  };
}

export type ScribbleWordEntry = { word: string; category: string };

const CATEGORY_WORDS: Record<string, string[]> = {
  Animal: [
    "ant", "bat", "bear", "bee", "bird", "butterfly", "camel", "cat", "chicken",
    "cow", "crab", "crow", "deer", "dog", "dolphin", "donkey", "duck", "eagle",
    "elephant", "fish", "fox", "frog", "giraffe", "goat", "goldfish", "goose",
    "horse", "kangaroo", "kitten", "lion", "lizard", "monkey", "mosquito", "mouse",
    "octopus", "owl", "panda", "parrot", "peacock", "penguin", "pig", "pigeon",
    "puppy", "rabbit", "rat", "shark", "sheep", "snail", "snake", "spider",
    "squirrel", "starfish", "swan", "tiger", "turtle", "whale", "wolf", "worm",
    "zebra",
  ],
  Food: [
    "apple", "banana", "biscuit", "bread", "burger", "butter", "cake", "candy",
    "carrot", "cheese", "cherry", "chips", "chocolate", "coconut", "coffee",
    "cookie", "corn", "cupcake", "donut", "egg", "french fries", "grapes",
    "honey", "hot dog", "ice cream", "jam", "juice", "lemon", "lollipop", "mango",
    "milk", "milkshake", "muffin", "mushroom", "noodles", "onion", "orange",
    "pancake", "pasta", "peach", "peanut", "pear", "peas", "pepper", "pie",
    "pineapple", "pizza", "popcorn", "potato", "pumpkin", "rice", "salad",
    "sandwich", "soda", "soup", "strawberry", "tea", "toast", "tomato",
    "watermelon",
  ],
  Object: [
    "alarm clock", "bag", "ball", "balloon", "basket", "battery", "bed", "bell",
    "bench", "blanket", "book", "bottle", "bow", "bowl", "box", "brick", "broom",
    "brush", "bucket", "bulb", "button", "calendar", "camera", "candle", "card",
    "carpet", "chair", "chalk", "charger", "clock", "comb", "computer", "couch",
    "crayon", "crown", "cup", "curtain", "desk", "diamond", "dice", "door",
    "drawer", "earphones", "envelope", "eraser", "fan", "fence", "flag",
    "flashlight", "fork", "frame", "gift", "glass", "glasses", "globe", "glue",
    "hammer", "hanger", "headphones", "hook", "iron", "jar", "kettle", "key",
    "keyboard", "kite", "knife", "ladder", "lamp", "laptop", "lightbulb", "lock",
    "magnet", "mailbox", "map", "match", "medal", "mirror", "mobile", "mop",
    "mouse", "mug", "nail", "needle", "net", "newspaper", "notebook", "padlock",
    "paintbrush", "paper", "paperclip", "pen", "pencil", "phone", "pillow", "pin",
    "plate", "plug", "pocket", "pot", "present", "printer", "purse", "radio",
    "remote", "ribbon", "ring", "rope", "rug", "ruler", "saw", "scissors",
    "screwdriver", "shelf", "shield", "shovel", "shower", "sink", "soap", "sofa",
    "speaker", "sponge", "spoon", "stamp", "stapler", "stool", "stove", "straw",
    "suitcase", "sunglasses", "sword", "table", "tape", "teapot", "telephone",
    "television", "ticket", "toaster", "toilet", "toothbrush", "toothpaste",
    "torch", "towel", "trash can", "tray", "trophy", "umbrella", "vase", "wallet",
    "watch", "wheel", "whistle", "window", "wire", "zipper",
  ],
  Nature: [
    "beach", "branch", "bush", "cactus", "cave", "cloud", "desert", "earth",
    "field", "fire", "flower", "forest", "garden", "grass", "hill", "ice",
    "island", "jungle", "lake", "leaf", "lightning", "moon", "mountain", "mud",
    "nest", "ocean", "palm tree", "plant", "pond", "puddle", "rain", "rainbow",
    "raindrop", "river", "rock", "root", "rose", "sand", "sea", "seed", "shell",
    "sky", "smoke", "snow", "snowflake", "soil", "star", "stone", "storm", "sun",
    "sunflower", "sunrise", "sunset", "thunder", "tree", "volcano", "waterfall",
    "wave", "web", "wind", "wood",
  ],
  Vehicle: [
    "airplane", "ambulance", "auto", "bicycle", "boat", "bus", "car", "cart",
    "fire truck", "helicopter", "jeep", "jet", "motorcycle", "police car",
    "rocket", "sailboat", "school bus", "scooter", "ship", "skateboard",
    "spaceship", "submarine", "taxi", "tractor", "train", "truck", "van",
  ],
  Place: [
    "airport", "bakery", "bank", "bridge", "cafe", "castle", "church", "cinema",
    "circus", "city", "classroom", "farm", "garage", "gym", "hospital", "hotel",
    "house", "igloo", "library", "lighthouse", "mall", "market", "museum",
    "office", "park", "playground", "pool", "prison", "pyramid", "restaurant",
    "school", "shop", "stadium", "stairs", "station", "store", "temple", "tent",
    "tower", "tunnel", "village", "zoo",
  ],
  Sport: [
    "badminton", "baseball", "basketball", "bowling", "boxing", "chess",
    "cricket", "cycling", "fishing", "football", "golf", "hockey", "running",
    "skating", "soccer", "surfing", "swimming", "tennis", "volleyball", "yoga",
  ],
  Music: [
    "bell", "drum", "flute", "guitar", "horn", "microphone", "piano", "speaker",
    "trumpet", "violin", "whistle",
  ],
  Clothing: [
    "belt", "boot", "bow tie", "cap", "coat", "dress", "earring", "glove", "hat",
    "helmet", "hoodie", "jacket", "jeans", "necklace", "pants", "pocket",
    "raincoat", "ring", "sandal", "scarf", "shirt", "shoe", "shorts", "skirt",
    "slipper", "sneaker", "sock", "suit", "sweater", "tie", "tshirt", "uniform",
    "watch",
  ],
  People: [
    "alien", "angel", "astronaut", "baby", "chef", "clown", "cowboy", "doctor",
    "dragon", "farmer", "firefighter", "ghost", "king", "knight", "magician",
    "mermaid", "monster", "ninja", "nurse", "pilot", "pirate", "police",
    "princess", "queen", "robot", "santa", "skeleton", "skull", "snowman",
    "soldier", "superhero", "teacher", "unicorn", "witch", "wizard",
  ],
};

const WORD_BANK: ScribbleWordEntry[] = Object.entries(CATEGORY_WORDS).flatMap(
  ([category, words]) => words.map((word) => ({ word, category }))
);

export const WORD_BANK_SIZE = WORD_BANK.length;

const recentWords: string[] = [];
const RECENT_WINDOW = 30;

export function pickWordEntry(): ScribbleWordEntry {
  if (WORD_BANK.length === 0) return { word: "cat", category: "Animal" };
  let pick = WORD_BANK[Math.floor(Math.random() * WORD_BANK.length)]!;
  for (let tries = 0; tries < 8 && recentWords.includes(pick.word); tries++) {
    pick = WORD_BANK[Math.floor(Math.random() * WORD_BANK.length)]!;
  }
  recentWords.push(pick.word);
  if (recentWords.length > RECENT_WINDOW) recentWords.shift();
  return pick;
}

export function pickWord(): string {
  return pickWordEntry().word;
}

export const SCRIBBLE_COLORS = [
  "#212121",
  "#E53935",
  "#FB8C00",
  "#FDD835",
  "#43A047",
  "#1E88E5",
  "#8E24AA",
  "#FFFFFF",
] as const;

export const SCRIBBLE_WIDTHS = [2, 4, 8] as const;

/** Cryptographically random hex token (128-bit) for matchId / ephemeral sync auth. */
export function randomHexToken(bytes = 16): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}
