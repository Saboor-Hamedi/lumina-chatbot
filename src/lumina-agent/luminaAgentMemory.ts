import fs from 'fs';
import os from 'os';
import path from 'path';

export interface ScoredMemoryItem {
  id: string;
  text: string;
  category: 'interest' | 'project' | 'goal' | 'event';
  hits: number;
  score: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface MemoryCandidate {
  key: string;
  text: string;
  category: 'interest' | 'project' | 'goal' | 'event';
  hits: number;
  score: number;
  lastSeenAt: string;
}

export interface UserMemoryFile {
  version: 2;
  updatedAt: string;
  /** Tier 1: Identity & Biography (instant save, updated in-place) */
  profile: {
    name?: string;
    bio: string[];
  };
  /** Tier 2: Explicit user-pinned memories & standing response rules */
  pinned: string[];
  styleRules: string[];
  /** Tier 3: Promoted long-term interests/projects/goals (earned via repeated engagement or strong commitment) */
  interests: ScoredMemoryItem[];
  /** Working buffer: tracks casual mentions silently; promoted only when revisited or strongly emphasized */
  candidates: MemoryCandidate[];
  interactionStats: {
    totalTurns: number;
  };
}

export interface MemoryChangeEvent {
  action: 'saved' | 'updated' | 'deleted';
  summary: string;
}

const MAX_BIO_ITEMS = 6;
const MAX_PINNED_ITEMS = 25;
const MAX_STYLE_RULES = 10;
const MAX_INTERESTS = 20;
const MAX_CANDIDATES = 40;
/** Minimum score required to promote a casual mention into permanent long-term memory */
const PROMOTION_THRESHOLD = 3;

function resolveAppDataDir(): string {
  if (process.env.LUMINA_DATA_DIR) return process.env.LUMINA_DATA_DIR;
  const home = os.homedir();
  if (process.platform === 'win32') {
    const base = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return path.join(base, 'ai.lumina.chatbot');
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'ai.lumina.chatbot');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  return path.join(xdg, 'ai.lumina.chatbot');
}

const DATA_DIR = resolveAppDataDir();
const MEMORY_PATH = path.join(DATA_DIR, 'memory.json');

function createEmptyMemory(): UserMemoryFile {
  return {
    version: 2,
    updatedAt: new Date().toISOString(),
    profile: { bio: [] },
    pinned: [],
    styleRules: [],
    interests: [],
    candidates: [],
    interactionStats: { totalTurns: 0 },
  };
}

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function titleCaseName(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'for', 'with', 'about', 'into', 'from', 'that', 'this',
  'these', 'those', 'have', 'has', 'had', 'want', 'really', 'very', 'just', 'also', 'some',
  'more', 'much', 'like', 'love', 'enjoy', 'prefer', 'working', 'building', 'learning', 'using',
  'studying', 'excited', 'my', 'your', 'our', 'their', 'his', 'her', 'its', 'are', 'was', 'were',
  'will', 'would', 'could', 'should', 'can', 'may', 'might', 'been', 'being', 'there', 'here',
  'please', 'thanks', 'thank', 'hello', 'hey', 'what', 'when', 'where', 'which', 'how', 'why',
]);

function normalizeKey(text: string): string {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s+#.-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
  return Array.from(new Set(tokens)).sort().slice(0, 6).join(' ');
}

function tokenOverlap(a: string, b: string): number {
  const setA = new Set(normalizeKey(a).split(' ').filter(Boolean));
  const setB = new Set(normalizeKey(b).split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let shared = 0;
  for (const t of setA) {
    if (setB.has(t)) shared++;
  }
  return shared / Math.min(setA.size, setB.size);
}

function dedupeStrings(list: string[], item: string, maxItems: number): { next: string[]; added: boolean } {
  const clean = item.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (clean.length < 3) return { next: list, added: false };
  const existed = list.some((x) => x.toLowerCase() === clean.toLowerCase() || tokenOverlap(x, clean) >= 0.85);
  const filtered = list.filter((x) => x.toLowerCase() !== clean.toLowerCase() && tokenOverlap(x, clean) < 0.85);
  filtered.unshift(clean);
  return { next: filtered.slice(0, maxItems), added: !existed };
}

/** Migrate legacy v1 memory.json cleanly into v2 without losing saved name or memories. */
function normalizeLoadedMemory(raw: Record<string, unknown>): UserMemoryFile {
  const fresh = createEmptyMemory();
  const now = new Date().toISOString();

  if (raw.version === 2 && raw.profile && typeof raw.profile === 'object') {
    const p = raw.profile as { name?: string; bio?: string[] };
    return {
      version: 2,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
      profile: {
        ...(typeof p.name === 'string' && p.name.trim() ? { name: p.name.trim() } : {}),
        bio: Array.isArray(p.bio) ? p.bio.slice(0, MAX_BIO_ITEMS) : [],
      },
      pinned: Array.isArray(raw.pinned) ? (raw.pinned as string[]).slice(0, MAX_PINNED_ITEMS) : [],
      styleRules: Array.isArray(raw.styleRules)
        ? (raw.styleRules as string[]).slice(0, MAX_STYLE_RULES)
        : [],
      interests: Array.isArray(raw.interests)
        ? (raw.interests as ScoredMemoryItem[]).slice(0, MAX_INTERESTS)
        : [],
      candidates: Array.isArray(raw.candidates)
        ? (raw.candidates as MemoryCandidate[]).slice(0, MAX_CANDIDATES)
        : [],
      interactionStats: {
        totalTurns: Number((raw.interactionStats as { totalTurns?: number } | undefined)?.totalTurns) || 0,
      },
    };
  }

  // Legacy v1 migration
  if (typeof raw.userName === 'string' && raw.userName.trim()) {
    fresh.profile.name = raw.userName.trim();
  }
  if (Array.isArray(raw.facts)) {
    fresh.pinned = (raw.facts as string[]).filter((x) => typeof x === 'string').slice(0, MAX_PINNED_ITEMS);
  }
  if (Array.isArray(raw.preferredStyle)) {
    fresh.styleRules = (raw.preferredStyle as string[])
      .filter((x) => typeof x === 'string')
      .slice(0, MAX_STYLE_RULES);
  }
  const legacyItems: Array<{ text: string; category: ScoredMemoryItem['category'] }> = [
    ...(Array.isArray(raw.goals)
      ? (raw.goals as string[]).map((text) => ({ text, category: 'goal' as const }))
      : []),
    ...(Array.isArray(raw.likes)
      ? (raw.likes as string[]).map((text) => ({ text, category: 'interest' as const }))
      : []),
  ];
  for (const item of legacyItems.slice(0, MAX_INTERESTS)) {
    const key = normalizeKey(item.text);
    if (!key) continue;
    fresh.interests.push({
      id: key,
      text: item.text,
      category: item.category,
      hits: 2,
      score: PROMOTION_THRESHOLD,
      firstSeenAt: now,
      lastSeenAt: now,
    });
  }
  return fresh;
}

export function getUserMemory(): UserMemoryFile {
  ensureDir();
  if (!fs.existsSync(MEMORY_PATH)) return createEmptyMemory();
  try {
    const parsed = JSON.parse(fs.readFileSync(MEMORY_PATH, 'utf8')) as Record<string, unknown>;
    return normalizeLoadedMemory(parsed);
  } catch {
    return createEmptyMemory();
  }
}

function saveUserMemory(mem: UserMemoryFile): void {
  ensureDir();
  mem.updatedAt = new Date().toISOString();
  fs.writeFileSync(MEMORY_PATH, `${JSON.stringify(mem, null, 2)}\n`, 'utf8');
}

export function clearUserMemory(): UserMemoryFile {
  const fresh = createEmptyMemory();
  saveUserMemory(fresh);
  return fresh;
}

const NON_NAME_WORDS = new Set([
  'looking', 'trying', 'working', 'using', 'asking', 'building', 'doing', 'going',
  'here', 'fine', 'good', 'great', 'happy', 'excited', 'learning', 'studying',
  'planning', 'ready', 'sorry', 'back', 'new', 'not', 'very', 'really', 'just',
  'a', 'an', 'the', 'from', 'in', 'at', 'on', 'with', 'also', 'still', 'always',
]);

/**
 * Record an interest/project/goal/event into the working candidate buffer, or promote it
 * directly into permanent memory if it has high commitment OR has been revisited repeatedly.
 * This prevents 1,000 casual daily notes from polluting permanent memory.
 */
function recordInterestSignal(
  mem: UserMemoryFile,
  rawText: string,
  category: ScoredMemoryItem['category'],
  weight: number
): { promoted: boolean; label: string } {
  const clean = rawText.replace(/\s+/g, ' ').replace(/[.!?]+$/, '').trim().slice(0, 160);
  const key = normalizeKey(clean);
  if (!key || clean.length < 4) return { promoted: false, label: '' };
  const now = new Date().toISOString();

  // 1. Check if already in permanent interests — boost its engagement score & recency
  const existingPermanent = mem.interests.find(
    (item) => item.id === key || tokenOverlap(item.text, clean) >= 0.7
  );
  if (existingPermanent) {
    existingPermanent.hits += 1;
    existingPermanent.score += weight;
    existingPermanent.lastSeenAt = now;
    if (clean.length > existingPermanent.text.length && clean.length <= 160) {
      existingPermanent.text = clean;
    }
    mem.interests.sort((a, b) => b.score - a.score || b.lastSeenAt.localeCompare(a.lastSeenAt));
    return { promoted: false, label: '' };
  }

  // 2. High-commitment signal (weight >= PROMOTION_THRESHOLD): promote immediately
  if (weight >= PROMOTION_THRESHOLD) {
    mem.candidates = mem.candidates.filter((c) => c.key !== key && tokenOverlap(c.text, clean) < 0.7);
    mem.interests.unshift({
      id: key,
      text: clean,
      category,
      hits: 1,
      score: weight,
      firstSeenAt: now,
      lastSeenAt: now,
    });
    mem.interests.sort((a, b) => b.score - a.score || b.lastSeenAt.localeCompare(a.lastSeenAt));
    mem.interests = mem.interests.slice(0, MAX_INTERESTS);
    return { promoted: true, label: clean.slice(0, 60) };
  }

  // 3. Casual mention: accumulate quietly in working candidates buffer
  const existingCandidate = mem.candidates.find(
    (c) => c.key === key || tokenOverlap(c.text, clean) >= 0.7
  );
  if (existingCandidate) {
    existingCandidate.hits += 1;
    existingCandidate.score += weight;
    existingCandidate.lastSeenAt = now;
    if (clean.length > existingCandidate.text.length && clean.length <= 160) {
      existingCandidate.text = clean;
    }

    // Promote to permanent memory once the user revisits / genuinely engages with it!
    if (existingCandidate.score >= PROMOTION_THRESHOLD || existingCandidate.hits >= 2) {
      mem.candidates = mem.candidates.filter((c) => c !== existingCandidate);
      mem.interests.unshift({
        id: existingCandidate.key,
        text: existingCandidate.text,
        category: existingCandidate.category,
        hits: existingCandidate.hits,
        score: existingCandidate.score,
        firstSeenAt: now,
        lastSeenAt: now,
      });
      mem.interests.sort((a, b) => b.score - a.score || b.lastSeenAt.localeCompare(a.lastSeenAt));
      mem.interests = mem.interests.slice(0, MAX_INTERESTS);
      return { promoted: true, label: existingCandidate.text.slice(0, 60) };
    }
    return { promoted: false, label: '' };
  }

  // Brand-new casual candidate: store quietly in decaying ring buffer (zero UI noise)
  mem.candidates.unshift({
    key,
    text: clean,
    category,
    hits: 1,
    score: weight,
    lastSeenAt: now,
  });
  if (mem.candidates.length > MAX_CANDIDATES) {
    // Evict lowest-score / oldest casual candidates first
    mem.candidates.sort((a, b) => b.score - a.score || b.lastSeenAt.localeCompare(a.lastSeenAt));
    mem.candidates = mem.candidates.slice(0, MAX_CANDIDATES);
  }
  return { promoted: false, label: '' };
}

/**
 * Smart 4-Tier Selective Memory Engine:
 *  - Tier 1 (Identity & Biography): Name & bio facts save immediately and update in-place.
 *  - Tier 2 (Explicit Pinned & Style Rules): "remember that..." / explicit rules save immediately.
 *  - Tier 3 (Engagement-Scored Interests): Casual one-off mentions are tracked silently in a
 *    bounded decaying buffer and ONLY promoted into permanent memory when revisited or strongly
 *    emphasized — so thousands of daily notes never clutter permanent memory.
 *  - Tier 4 (Forget / Clear): Cleanly deletes across all tiers on user request.
 */
export function learnFromUserMessage(userMessage: string): {
  memory: UserMemoryFile;
  event: MemoryChangeEvent | null;
} {
  const text = userMessage.trim();
  const mem = getUserMemory();
  if (!text) return { memory: mem, event: null };

  // 1. Clear ALL memory (handles "delete your memory", "clear my memories", "forget everything", etc.)
  if (
    /\b(?:clear|reset|wipe|erase|delete|remove)\s+(?:all\s+)?(?:of\s+)?(?:my\s+|your\s+|the\s+|saved\s+|stored\s+)*(?:memory|memories)\b/i.test(
      text
    ) ||
    /\bforget\s+(?:everything|all(?:\s+of)?(?:\s+my)?(?:\s+memories|\s+about\s+me)?)\b/i.test(text)
  ) {
    const cleared = clearUserMemory();
    return {
      memory: cleared,
      event: { action: 'deleted', summary: 'Cleared all saved memory' },
    };
  }

  // 2. Forget / delete specific memory or category across all tiers
  const forgetMatch = text.match(
    /\b(?:forget|delete|remove|erase|clear)(?:\s+about|\s+that|\s+from\s+(?:your\s+|my\s+)?memory)?\s+(.{2,120})/i
  );
  if (forgetMatch?.[1]) {
    const target = forgetMatch[1]
      .replace(/\b(?:from\s+(?:my\s+|your\s+)?memor(?:y|ies)|please|now|for\s+me)\b/gi, '')
      .replace(/[.!?]+$/, '')
      .trim()
      .toLowerCase();
    if (target) {
      let removed = false;
      const matchesTarget = (entry: string) => {
        const lower = entry.toLowerCase();
        return lower.includes(target) || target.includes(lower) || tokenOverlap(entry, target) >= 0.45;
      };

      if (
        mem.profile.name &&
        (/\b(my\s+name|name)\b/.test(target) || matchesTarget(mem.profile.name))
      ) {
        delete mem.profile.name;
        removed = true;
      }
      if (/\b(bio|biography|background)\b/.test(target) && mem.profile.bio.length > 0) {
        mem.profile.bio = [];
        removed = true;
      }
      if (/\b(interests?|likes?|projects?|goals?)\b/.test(target) && mem.interests.length > 0) {
        mem.interests = [];
        mem.candidates = [];
        removed = true;
      }
      if (/\b(style|preferences?|rules?)\b/.test(target) && mem.styleRules.length > 0) {
        mem.styleRules = [];
        removed = true;
      }
      if (/\b(facts?|notes?|pinned)\b/.test(target) && mem.pinned.length > 0) {
        mem.pinned = [];
        removed = true;
      }

      const filterStr = (arr: string[]) => {
        const next = arr.filter((x) => !matchesTarget(x));
        if (next.length !== arr.length) removed = true;
        return next;
      };
      mem.profile.bio = filterStr(mem.profile.bio);
      mem.pinned = filterStr(mem.pinned);
      mem.styleRules = filterStr(mem.styleRules);
      const prevInt = mem.interests.length;
      mem.interests = mem.interests.filter((x) => !matchesTarget(x.text));
      if (mem.interests.length !== prevInt) removed = true;
      const prevCand = mem.candidates.length;
      mem.candidates = mem.candidates.filter((x) => !matchesTarget(x.text));
      if (mem.candidates.length !== prevCand) removed = true;

      if (removed) {
        saveUserMemory(mem);
        return {
          memory: mem,
          event: { action: 'deleted', summary: `Removed "${target}" from memory` },
        };
      }
    }
  }

  const changes: string[] = [];
  let action: 'saved' | 'updated' = 'saved';
  let dirty = false;

  mem.interactionStats.totalTurns += 1;

  // 3. TIER 1A — Name (instant save / update in-place)
  const nameMatch = text.match(
    /\b(?:my\s+name\s+is|call\s+me|update\s+my\s+name\s+to|change\s+my\s+name\s+to)\s+([a-zA-Z]{2,24}(?:\s+[a-zA-Z]{2,24})?)/i
  );
  if (nameMatch?.[1]) {
    const validWords = nameMatch[1]
      .trim()
      .split(/\s+/)
      .filter((w) => !NON_NAME_WORDS.has(w.toLowerCase()));
    if (validWords.length > 0) {
      const formatted = titleCaseName(validWords.join(' '));
      if (mem.profile.name && mem.profile.name !== formatted) action = 'updated';
      if (mem.profile.name !== formatted) {
        mem.profile.name = formatted;
        changes.push(`Name: ${formatted}`);
        dirty = true;
      }
    }
  }

  // 4. TIER 1B — Biography (occupation, degree, university, location, background)
  const bioPatterns = [
    /\b(?:i\s+am|i'm)\s+(?:a|an)\s+((?:master'?s?|phd|graduate|undergraduate|computer\s+science|software|ai|ml|data|research|medical|engineering|design|product)[^.!?\n]{2,90})/gi,
    /\b(?:i\s+(?:study|studied|major\s+in|work\s+as|work\s+at|live\s+in|am\s+from|come\s+from))\s+([^.!?\n]{2,90})/gi,
  ];
  for (const pat of bioPatterns) {
    for (const m of text.matchAll(pat)) {
      const phrase = m[0]?.replace(/[.!?]+$/, '').trim();
      if (phrase && phrase.length >= 8) {
        const res = dedupeStrings(mem.profile.bio, phrase, MAX_BIO_ITEMS);
        mem.profile.bio = res.next;
        if (res.added) {
          changes.push(`Bio: ${phrase.slice(0, 55)}`);
          dirty = true;
        }
      }
    }
  }

  // 5. TIER 2A — Explicit "remember that..." / "save to memory"
  const remMatch = text.match(/\b(?:remember(?:\s+that)?|don'?t\s+forget(?:\s+that)?)\s+(.{5,180})/i);
  if (remMatch?.[1]) {
    const fact = remMatch[1].replace(/[.!?]+$/, '').trim();
    const res = dedupeStrings(mem.pinned, fact, MAX_PINNED_ITEMS);
    mem.pinned = res.next;
    if (res.added) {
      changes.push(fact.slice(0, 60));
      dirty = true;
    }
  }

  // 6. TIER 2B — Explicit standing response style rules (ignores casual "never mind" / "always happens")
  const styleMatch = text.match(
    /\b(?:please\s+)?((?:always|never)\s+(?:reply|respond|answer|write|explain|format|use|give|keep|speak|talk|include|avoid|show|hide)[^.!?\n]{4,110})/i
  );
  if (styleMatch?.[1]) {
    const rule = styleMatch[1].replace(/[.!?]+$/, '').trim();
    const res = dedupeStrings(mem.styleRules, rule, MAX_STYLE_RULES);
    mem.styleRules = res.next;
    if (res.added) {
      changes.push(`Style: ${rule.slice(0, 50)}`);
      dirty = true;
    }
  }

  const touchedKeysThisTurn = new Set<string>();

  // 7. TIER 3 — Selective Interest / Project / Goal / Event Scoring
  //    a) High-commitment signals (weight = 3 -> immediate promotion): thesis, flagship project, passionate love, major upcoming event
  const strongSignals: Array<{ regex: RegExp; category: ScoredMemoryItem['category'] }> = [
    {
      regex: /\b(?:my\s+(?:thesis|main\s+project|startup|app|research)\s+(?:is|focuses\s+on|about))\s+([^.!?\n]{4,130})/gi,
      category: 'project',
    },
    {
      regex: /\b(?:i\s+(?:really\s+love|am\s+passionate\s+about|'?m\s+passionate\s+about|am\s+obsessed\s+with|'?m\s+obsessed\s+with))\s+([^.!?\n]{3,110})/gi,
      category: 'interest',
    },
    {
      regex: /\b(?:i\s+have\s+(?:my|an?)\s+(?:thesis\s+defense|final\s+exam|job\s+interview|keynote|conference\s+talk)[^.!?\n]{0,100})/gi,
      category: 'event',
    },
  ];
  for (const sig of strongSignals) {
    for (const m of text.matchAll(sig.regex)) {
      const phrase = m[0]?.trim();
      if (phrase) {
        touchedKeysThisTurn.add(normalizeKey(phrase));
        const res = recordInterestSignal(mem, phrase, sig.category, PROMOTION_THRESHOLD);
        dirty = true;
        if (res.promoted && res.label) changes.push(res.label);
      }
    }
  }

  //    b) Casual mentions (weight = 1 -> tracked silently in candidates; promoted ONLY when revisited!)
  const casualSignals: Array<{ regex: RegExp; category: ScoredMemoryItem['category'] }> = [
    {
      regex: /\b(?:i\s+(?:want\s+to\s+learn|am\s+learning|'?m\s+learning|am\s+excited\s+(?:about|for|to)|'?m\s+excited\s+(?:about|for|to)))\s+([^.!?\n]{3,110})/gi,
      category: 'goal',
    },
    {
      regex: /\b(?:i\s+(?:like|love|enjoy|prefer))\s+([^.!?\n]{3,100})/gi,
      category: 'interest',
    },
    {
      regex: /\b(?:i\s+(?:am\s+building|'?m\s+building|am\s+working\s+on|'?m\s+working\s+on))\s+([^.!?\n]{3,110})/gi,
      category: 'project',
    },
  ];
  for (const sig of casualSignals) {
    for (const m of text.matchAll(sig.regex)) {
      const phrase = m[0]?.trim();
      if (phrase) {
        touchedKeysThisTurn.add(normalizeKey(phrase));
        const res = recordInterestSignal(mem, phrase, sig.category, 1);
        dirty = true;
        if (res.promoted && res.label) changes.push(res.label);
      }
    }
  }

  // 8. Passive reinforcement: if user revisits an EXISTING candidate/interest from an earlier turn,
  //    boost its engagement score so frequently revisited topics naturally graduate into long-term memory.
  if (text.length >= 12) {
    const now = new Date().toISOString();
    for (const cand of [...mem.candidates]) {
      if (touchedKeysThisTurn.has(cand.key)) continue;
      if (tokenOverlap(text, cand.text) >= 0.5) {
        cand.hits += 1;
        cand.score += 2;
        cand.lastSeenAt = now;
        dirty = true;
        if (cand.score >= PROMOTION_THRESHOLD) {
          mem.candidates = mem.candidates.filter((c) => c !== cand);
          mem.interests.unshift({
            id: cand.key,
            text: cand.text,
            category: cand.category,
            hits: cand.hits,
            score: cand.score,
            firstSeenAt: now,
            lastSeenAt: now,
          });
          mem.interests.sort((a, b) => b.score - a.score || b.lastSeenAt.localeCompare(a.lastSeenAt));
          mem.interests = mem.interests.slice(0, MAX_INTERESTS);
          changes.push(cand.text.slice(0, 60));
        }
      }
    }
    for (const item of mem.interests) {
      if (touchedKeysThisTurn.has(item.id)) continue;
      if (tokenOverlap(text, item.text) >= 0.5) {
        item.hits += 1;
        item.score += 1;
        item.lastSeenAt = now;
        dirty = true;
      }
    }
  }

  if (dirty) {
    saveUserMemory(mem);
  }

  return {
    memory: mem,
    event: changes.length > 0 ? { action, summary: changes.slice(0, 2).join(' · ') } : null,
  };
}

/** Build a compact, high-signal memory block for the Non-Develop Mode system prompt. */
export function formatMemoryForPrompt(
  mem: UserMemoryFile,
  recentEvent?: MemoryChangeEvent | null
): string {
  const sections: string[] = [];
  if (recentEvent) {
    sections.push(
      `MEMORY ACTION JUST COMPLETED ON THIS TURN: ${recentEvent.action.toUpperCase()} — ${recentEvent.summary}. ` +
        `You DO have full control over your persistent memory; confirm this action naturally and briefly.`
    );
  }

  const lines: string[] = [];
  if (mem.profile.name) lines.push(`- Name: ${mem.profile.name}`);
  if (mem.profile.bio.length > 0) {
    lines.push(`- Biography & background: ${mem.profile.bio.join('; ')}`);
  }
  if (mem.interests.length > 0) {
    const topInterests = mem.interests.slice(0, 10).map((i) => i.text);
    lines.push(`- Core interests, projects & goals: ${topInterests.join('; ')}`);
  }
  if (mem.styleRules.length > 0) {
    lines.push(`- Response style preferences: ${mem.styleRules.slice(0, 6).join('; ')}`);
  }
  if (mem.pinned.length > 0) {
    lines.push(`- Pinned facts: ${mem.pinned.slice(0, 12).join('; ')}`);
  }
  if (lines.length > 0) {
    sections.push(
      `PERSISTENT USER MEMORY (verified high-importance memories across sessions — use naturally and answer directly when asked):\n` +
        lines.join('\n')
    );
  }
  return sections.join('\n\n');
}
