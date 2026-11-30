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
  user_id?: string;
};

export type ScribbleMsg =
  | { type: "invite"; matchId: string; fromName: string }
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
    "ant", "bat", "bear", "bee", "bird", "butterfly", "camel", "cat", "caterpillar",
    "cheetah", "chicken", "chimpanzee", "clam", "cobra", "cockroach", "cow", "crab",
    "crocodile", "crow", "deer", "dinosaur", "dog", "dolphin", "donkey", "dragonfly",
    "duck", "eagle", "eel", "elephant", "elk", "falcon", "firefly", "fish", "flamingo",
    "fox", "frog", "gazelle", "giraffe", "goat", "goldfish", "goose", "gorilla",
    "grasshopper", "hamster", "hedgehog", "hippo", "horse", "hummingbird", "hyena",
    "iguana", "jellyfish", "kangaroo", "koala", "ladybug", "lamb", "leopard", "lion",
    "lizard", "llama", "lobster", "monkey", "moose", "mosquito", "moth", "mouse",
    "octopus", "ostrich", "otter", "owl", "panda", "panther", "parrot", "peacock",
    "pelican", "penguin", "pig", "pigeon", "platypus", "polar bear", "porcupine",
    "pufferfish", "puppy", "rabbit", "raccoon", "ram", "rat", "raven", "reindeer",
    "rhinoceros", "rooster", "scorpion", "seagull", "seahorse", "seal", "shark",
    "sheep", "shrimp", "skunk", "sloth", "snail", "snake", "spider", "squid",
    "squirrel", "starfish", "stork", "swan", "tiger", "toad", "toucan", "turkey",
    "turtle", "walrus", "wasp", "whale", "wolf", "woodpecker", "worm", "zebra",
  ],
  Food: [
    "apple", "avocado", "bacon", "bagel", "banana", "bread", "broccoli", "brownie",
    "burger", "burrito", "butter", "cabbage", "cake", "candy", "carrot", "cereal",
    "cheese", "cherry", "chili", "chocolate", "cinnamon roll", "coconut", "coffee",
    "cookie", "corn", "croissant", "cupcake", "curry", "donut", "dumpling", "egg",
    "eggplant", "french fries", "fried egg", "garlic", "gingerbread", "grapes",
    "green tea", "grilled cheese", "hamburger", "honey", "hot dog", "ice cream",
    "jam", "jelly", "ketchup", "kiwi", "lemon", "lemonade", "lettuce", "lime",
    "lollipop", "macaroni", "mango", "marshmallow", "meatball", "melon", "milk",
    "milkshake", "muffin", "mushroom", "nachos", "noodles", "oatmeal", "olive",
    "omelette", "onion", "orange", "pancake", "papaya", "pasta", "peach", "peanut",
    "pear", "peas", "pepper", "pickle", "pie", "pineapple", "pizza", "plum",
    "popcorn", "popsicle", "potato", "pretzel", "pudding", "pumpkin", "radish",
    "ramen", "raspberry", "rice", "salad", "salsa", "sandwich", "sausage", "smoothie",
    "soda", "soup", "spaghetti", "steak", "strawberry", "sushi", "taco", "tea",
    "toast", "tomato", "waffle", "watermelon", "yogurt",
  ],
  Object: [
    "alarm clock", "anchor", "anvil", "arrow", "axe", "backpack", "balloon", "bandage",
    "barrel", "basket", "battery", "bed", "bell", "bench", "binoculars", "blanket",
    "blender", "book", "bookshelf", "bottle", "bow", "bowl", "box", "brick", "briefcase",
    "broom", "brush", "bucket", "bulb", "button", "cage", "calculator", "calendar",
    "camera", "candle", "cane", "cannon", "card", "carpet", "cart", "chair", "chalk",
    "chandelier", "chess", "chest", "clock", "comb", "compass", "computer", "couch",
    "cradle", "crayon", "crown", "cup", "curtain", "cushion", "desk", "diamond", "dice",
    "door", "doormat", "drawer", "drill", "dumbbell", "easel", "envelope", "eraser",
    "fan", "faucet", "feather", "fence", "fireplace", "flag", "flashlight", "fork",
    "frame", "frying pan", "funnel", "gift", "glasses", "globe", "glue", "hammer",
    "hammock", "hanger", "headphones", "hook", "hourglass", "iron", "jar", "kettle",
    "key", "keyboard", "kite", "knife", "ladder", "lamp", "lantern", "laptop", "latch",
    "lightbulb", "lighter", "lipstick", "lock", "luggage", "magnet", "magnifying glass",
    "mailbox", "map", "match", "mattress", "medal", "megaphone", "microscope", "mirror",
    "mop", "mug", "nail", "needle", "net", "newspaper", "notebook", "oar", "padlock",
    "paintbrush", "painting", "paper", "paperclip", "parachute", "pen", "pencil",
    "perfume", "phone", "pillow", "pin", "pipe", "pitcher", "plate", "plug", "plunger",
    "pocket", "pot", "present", "printer", "prism", "purse", "quilt", "radio", "rake",
    "razor", "refrigerator", "remote", "ribbon", "ring", "rope", "rug", "ruler",
    "safe", "saw", "scale", "scissors", "screw", "screwdriver", "scroll", "shampoo",
    "shelf", "shield", "shovel", "shower", "sink", "soap", "sofa", "spatula", "speaker",
    "sponge", "spoon", "spring", "stamp", "stapler", "statue", "stethoscope", "stool",
    "stove", "straw", "suitcase", "sunglasses", "sword", "syringe", "table", "tape",
    "teapot", "telephone", "telescope", "television", "thermometer", "thread", "ticket",
    "toaster", "toilet", "tongs", "toolbox", "toothbrush", "toothpaste", "torch",
    "towel", "trash can", "tray", "trophy", "umbrella", "vacuum", "vase", "wallet",
    "washing machine", "watch", "watering can", "wheel", "whistle", "window", "wire",
    "wrench", "zipper",
  ],
  Nature: [
    "acorn", "avalanche", "bamboo", "bark", "beach", "blossom", "branch", "bush",
    "cactus", "canyon", "cave", "cliff", "cloud", "clover", "comet", "coral", "crater",
    "creek", "daisy", "desert", "dew", "dune", "earth", "eclipse", "fern", "field",
    "fire", "flower", "fog", "forest", "fountain", "frost", "galaxy", "garden",
    "geyser", "glacier", "grass", "hail", "hill", "hurricane", "iceberg", "icicle",
    "island", "ivy", "jungle", "lake", "lava", "leaf", "lightning", "lily", "lotus",
    "meadow", "meteor", "mist", "moon", "moss", "mountain", "mud", "nest", "oasis",
    "ocean", "palm tree", "pebble", "petal", "pinecone", "planet", "plant", "pond",
    "puddle", "rain", "rainbow", "raindrop", "reef", "river", "rock", "root", "rose",
    "sand", "sea", "seed", "shell", "sky", "smoke", "snow", "snowflake", "soil",
    "spring", "sprout", "star", "stem", "stone", "storm", "stream", "sun", "sunflower",
    "sunrise", "sunset", "swamp", "thorn", "thunder", "tide", "tornado", "tree",
    "tulip", "twig", "valley", "vine", "volcano", "waterfall", "wave", "web", "weed",
    "wind", "wood",
  ],
  Vehicle: [
    "airplane", "ambulance", "bicycle", "blimp", "boat", "bulldozer", "bus", "cable car",
    "canoe", "car", "caravan", "carriage", "cart", "crane", "cruise ship", "dump truck",
    "ferry", "fire truck", "forklift", "gondola", "helicopter", "hot air balloon",
    "hovercraft", "jeep", "jet", "jet ski", "kayak", "limousine", "locomotive",
    "minivan", "monorail", "moped", "motorcycle", "pickup truck", "police car",
    "race car", "raft", "rickshaw", "rocket", "rowboat", "sailboat", "satellite",
    "school bus", "scooter", "ship", "skateboard", "sled", "sleigh", "snowmobile",
    "spaceship", "speedboat", "submarine", "subway", "tank", "taxi", "tractor",
    "trailer", "train", "tram", "tricycle", "trolley", "truck", "tugboat", "unicycle",
    "van", "wagon", "wheelbarrow", "yacht",
  ],
  Place: [
    "airport", "aquarium", "bakery", "bank", "barn", "bridge", "cabin", "cafe",
    "campground", "castle", "cathedral", "chimney", "church", "cinema", "circus",
    "city", "classroom", "clinic", "factory", "farm", "fortress", "garage", "greenhouse",
    "gym", "harbor", "hospital", "hotel", "house", "igloo", "library", "lighthouse",
    "mall", "market", "maze", "mill", "mosque", "museum", "office", "palace", "park",
    "pier", "playground", "pool", "prison", "pyramid", "restaurant", "school",
    "skyscraper", "stadium", "stairs", "station", "store", "temple", "tent", "theater",
    "tower", "tunnel", "village", "warehouse", "windmill", "zoo",
  ],
  Sport: [
    "archery", "badminton", "baseball", "basketball", "bowling", "boxing", "chess",
    "cricket", "cycling", "darts", "diving", "fencing", "fishing", "football", "golf",
    "gymnastics", "hockey", "ice skating", "judo", "karate", "kayaking", "ping pong",
    "polo", "rowing", "rugby", "running", "sailing", "skateboarding", "skiing",
    "snowboarding", "soccer", "surfing", "swimming", "tennis", "volleyball", "wrestling",
    "yoga",
  ],
  Music: [
    "accordion", "banjo", "bell", "bongo", "cello", "clarinet", "cymbal", "drum",
    "flute", "gong", "guitar", "harmonica", "harp", "horn", "maracas", "microphone",
    "organ", "piano", "saxophone", "sitar", "tambourine", "triangle", "trombone",
    "trumpet", "tuba", "ukulele", "violin", "xylophone",
  ],
  Clothing: [
    "apron", "beanie", "belt", "bikini", "blazer", "boot", "bow tie", "cap", "cape",
    "coat", "dress", "earring", "flip flop", "glove", "hat", "helmet", "hoodie",
    "jacket", "jeans", "jersey", "kimono", "mitten", "necklace", "overalls", "pajamas",
    "pants", "pocket", "poncho", "raincoat", "robe", "sandal", "scarf", "shirt", "shoe",
    "shorts", "skirt", "slipper", "sneaker", "sock", "suit", "sweater", "swimsuit",
    "tie", "tuxedo", "uniform", "vest",
  ],
  Character: [
    "alien", "angel", "astronaut", "baby", "baker", "chef", "clown", "cowboy",
    "detective", "doctor", "dragon", "elf", "fairy", "farmer", "firefighter", "genie",
    "ghost", "giant", "goblin", "king", "knight", "magician", "mermaid", "monster",
    "mummy", "ninja", "nurse", "pilot", "pirate", "police", "princess", "queen",
    "robot", "santa", "scarecrow", "skeleton", "skull", "snowman", "soldier",
    "superhero", "teacher", "unicorn", "vampire", "viking", "witch", "wizard", "zombie",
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
