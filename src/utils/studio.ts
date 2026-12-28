import { SPEED_OPTIONS, type SpeedOptionValue, type VoiceCategoryId, type VoiceGender, type VoicePreset } from '../data/voices';

export interface VoiceFilterOptions {
  category: VoiceCategoryId;
  gender: 'all' | VoiceGender;
  query: string;
  favoritesOnly: boolean;
  favoriteIds: string[];
}

export interface StudioHistoryItem {
  id: string;
  mode: 'tts' | 'stt';
  text: string;
  voiceId?: string;
  voiceName?: string;
  styleLabel?: string;
  language?: string;
  durationSec?: number;
  createdAt: string;
}

export const HISTORY_STORAGE_KEY = 'dangsaz_history_v1';
export const FAVORITES_STORAGE_KEY = 'dangsaz_favorite_voices_v1';
export const MAX_TTS_CHARS = 4000;
export const MAX_AUDIO_BYTES = 18 * 1024 * 1024; // 18MB raw audio limit

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
];

export function filterVoices(voices: VoicePreset[], options: VoiceFilterOptions): VoicePreset[] {
  const normalizedQuery = options.query.trim().toLowerCase();
  const favSet = new Set(options.favoriteIds);

  return voices.filter((voice) => {
    if (options.favoritesOnly && !favSet.has(voice.id)) return false;
    if (options.category !== 'all' && voice.category !== options.category) return false;
    if (options.gender !== 'all' && voice.gender !== options.gender) return false;

    if (normalizedQuery.length > 0) {
      const haystack = `${voice.name} ${voice.role} ${voice.categoryLabel} ${voice.timbreLabel} ${voice.description} ${voice.geminiVoice}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    }

    return true;
  });
}

export function validateTtsInput(text: string, voiceId: string): { valid: boolean; error?: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { valid: false, error: 'تکایە سەرەتا دەقێک بنووسە بۆ گۆڕینی بۆ دەنگ.' };
  }
  if (trimmed.length > MAX_TTS_CHARS) {
    return { valid: false, error: `درێژی دەق نابێت لە ${MAX_TTS_CHARS} پیت زیاتر بێت.` };
  }
  if (!voiceId.trim()) {
    return { valid: false, error: 'تکایە یەکێک لە ٢٧ دەنگەکان هەڵبژێرە.' };
  }
  return { valid: true };
}

export function buildStyleDirective(
  baseStyle: string,
  speed: SpeedOptionValue,
  customStyle?: string
): string {
  const speedConfig = SPEED_OPTIONS.find((item) => item.value === speed);
  const parts = [baseStyle.trim()];
  if (speedConfig) parts.push(speedConfig.directive);
  if (customStyle && customStyle.trim().length > 0) {
    parts.push(customStyle.trim());
  }
  return parts.join(' ');
}

export function validateAudioFile(file: {
  name: string;
  size: number;
  type: string;
}): { valid: boolean; normalizedMime: string; error?: string } {
  if (file.size <= 0) {
    return { valid: false, normalizedMime: '', error: 'فایلە دەنگییەکە بەتاڵە.' };
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return { valid: false, normalizedMime: '', error: 'قەبارەی فایل نابێت لە ١٨ مێگابایت زیاتر بێت.' };
  }

  const lowerType = (file.type || '').toLowerCase().split(';')[0].trim();
  const ext = file.name.toLowerCase().split('.').pop() || '';

  const extMimeMap: Record<string, string> = {
    mp3: 'audio/mp3',
    wav: 'audio/wav',
    webm: 'audio/webm',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac',
  };

  let normalizedMime = lowerType;
  if (!ALLOWED_AUDIO_MIME_TYPES.includes(normalizedMime)) {
    normalizedMime = extMimeMap[ext] || '';
  }
  if (normalizedMime === 'audio/mpeg') normalizedMime = 'audio/mp3';
  if (normalizedMime === 'audio/x-wav' || normalizedMime === 'audio/wave') normalizedMime = 'audio/wav';
  if (normalizedMime === 'audio/x-m4a') normalizedMime = 'audio/mp4';

  if (!normalizedMime) {
    return {
      valid: false,
      normalizedMime: '',
      error: 'جۆری فایل پشتگیری ناکرێت. تکایە MP3، WAV، M4A، OGG یان WEBM هەڵبژێرە.',
    };
  }

  return { valid: true, normalizedMime };
}

export function countTextStats(text: string): {
  chars: number;
  words: number;
  estimatedSeconds: number;
} {
  const trimmed = text.trim();
  if (!trimmed) return { chars: 0, words: 0, estimatedSeconds: 0 };

  const withoutTags = trimmed.replace(/<[a-z]+>/gi, ' ').trim();
  const words = withoutTags ? withoutTags.split(/\s+/).filter(Boolean).length : 0;
  // Average expressive Kurdish speech cadence ~130 words per minute
  const estimatedSeconds = words > 0 ? Math.max(1, Math.round((words / 130) * 60)) : 0;

  return {
    chars: text.length,
    words,
    estimatedSeconds,
  };
}

export function formatDuration(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function insertExpressionTag(
  text: string,
  tag: string,
  selectionStart: number,
  selectionEnd: number
): { nextText: string; nextCursor: number } {
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));
  const before = text.slice(0, safeStart);
  const after = text.slice(safeEnd);

  const leadingSpace = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
  const trailingSpace = after.length > 0 && !/^\s/.test(after) ? ' ' : ' ';
  const insertStr = `${leadingSpace}${tag}${trailingSpace}`;

  return {
    nextText: `${before}${insertStr}${after}`,
    nextCursor: before.length + insertStr.length,
  };
}

export function hasVocalTags(text: string): boolean {
  return /<(breath|laugh|gasp|sigh)>/i.test(text);
}

export function parseStoredHistory(raw: string | null): StudioHistoryItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StudioHistoryItem =>
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        (item.mode === 'tts' || item.mode === 'stt') &&
        typeof item.text === 'string' &&
        typeof item.createdAt === 'string'
    );
  } catch {
    return [];
  }
}

export function addHistoryEntry(
  history: StudioHistoryItem[],
  entry: StudioHistoryItem,
  maxItems = 40
): StudioHistoryItem[] {
  return [entry, ...history.filter((item) => item.id !== entry.id)].slice(0, maxItems);
}

export function removeHistoryEntry(
  history: StudioHistoryItem[],
  id: string
): StudioHistoryItem[] {
  return history.filter((item) => item.id !== id);
}

export function formatShortTimestamp(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${day}/${month} · ${hours}:${minutes}`;
}
