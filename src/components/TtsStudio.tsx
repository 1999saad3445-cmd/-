import { useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Loader2,
  Play,
  Trash2,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  EXPRESSION_TAGS,
  LANGUAGE_OPTIONS,
  SPEED_OPTIONS,
  type SpeedOptionValue,
  type VoiceCategoryId,
  type VoiceGender,
  type VoicePreset,
} from '../data/voices';
import {
  countTextStats,
  formatDuration,
  insertExpressionTag,
  MAX_TTS_CHARS,
  validateTtsInput,
} from '../utils/studio';
import { auth } from '../firebase';
import { AudioPlayer } from './AudioPlayer';
import { VoiceLibrary } from './VoiceLibrary';

interface GeneratedAudioState {
  url: string;
  downloadUrl?: string;
  voiceName: string;
  geminiVoice: string;
  modelUsed: string;
  usedFallback?: boolean;
  text: string;
}

interface TtsStudioProps {
  voices: VoicePreset[];
  selectedVoice: VoicePreset;
  onSelectVoice: (voice: VoicePreset) => void;
  text: string;
  onTextChange: (text: string) => void;
  favoriteIds: string[];
  onToggleFavorite: (voiceId: string) => void;
  onSaveHistory: (entry: {
    text: string;
    voiceId: string;
    voiceName: string;
    styleLabel: string;
    language: string;
    durationSec?: number;
  }) => void;
  generatedAudio: GeneratedAudioState | null;
  onGeneratedAudio: (audio: GeneratedAudioState | null) => void;
}

export function TtsStudio({
  voices,
  selectedVoice,
  onSelectVoice,
  text,
  onTextChange,
  favoriteIds,
  onToggleFavorite,
  onSaveHistory,
  generatedAudio,
  onGeneratedAudio,
}: TtsStudioProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [category, setCategory] = useState<VoiceCategoryId>('all');
  const [gender, setGender] = useState<'all' | VoiceGender>('all');
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [language, setLanguage] = useState<string>('ckb');
  const [speed, setSpeed] = useState<SpeedOptionValue>('normal');
  const [customStyle, setCustomStyle] = useState('');
  const [expressiveMode, setExpressiveMode] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latestDurationRef = useRef<number | undefined>(undefined);

  const stats = countTextStats(text);

  const handleInsertTag = (tag: string) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : text.length;
    const end = el ? el.selectionEnd : text.length;
    const { nextText, nextCursor } = insertExpressionTag(text, tag, start, end);
    onTextChange(nextText);
    setError(null);
    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleLoadSample = (voice: VoicePreset) => {
    onSelectVoice(voice);
    onTextChange(voice.sampleText);
    setError(null);
  };

  const handleGenerate = async () => {
    const validation = validateTtsInput(text, selectedVoice.id);
    if (!validation.valid) {
      setError(validation.error || 'دەقەکە دروست نییە.');
      return;
    }

    setError(null);
    setIsLoading(true);
    latestDurationRef.current = undefined;

    try {
      const idToken = await auth.currentUser?.getIdToken();
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          text: text.trim(),
          voiceId: selectedVoice.id,
          language,
          speed,
          customStyle,
          expressiveMode,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || 'نەتوانرا دەنگەکە دروست بکرێت.');
      }

      const mimeType = payload.mimeType || 'audio/wav';
      const byteChars = atob(payload.audioBase64);
      const byteNumbers = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNumbers[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
      const nextUrl = URL.createObjectURL(blob);

      if (generatedAudio?.url) {
        URL.revokeObjectURL(generatedAudio.url);
      }

      onGeneratedAudio({
        url: nextUrl,
        downloadUrl: typeof payload.downloadUrl === 'string' ? payload.downloadUrl : undefined,
        voiceName: payload.voiceName || selectedVoice.name,
        geminiVoice: payload.geminiVoice || selectedVoice.geminiVoice,
        modelUsed: payload.modelUsed || 'gemini-3.8-flash-lite-tts',
        usedFallback: Boolean(payload.usedFallback),
        text: text.trim(),
      });

      onSaveHistory({
        text: text.trim(),
        voiceId: selectedVoice.id,
        voiceName: selectedVoice.name,
        styleLabel: `${selectedVoice.timbreLabel} · ${selectedVoice.categoryLabel}`,
        language,
        durationSec: stats.estimatedSeconds,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'هەڵەیەک ڕوویدا لە کاتی دروستکردنی دەنگ.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Unified Page Heading Row spanning both columns for clean symmetry */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.08] pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold leading-snug text-[#F4F7FB]">
            گۆڕینی نووسین بۆ دەنگ
          </h1>
          <p className="mt-1 text-sm text-[#9BA8BC]">
            دەقەکەت بنووسە، شێوازێک لە ٢٧ دەنگ و دەربڕینە جیاوازەکان هەڵبژێرە و دەنگی WAV وەربگرە.
          </p>
        </div>
        <div className="text-right sm:text-left">
          <span className="block text-[11px] text-[#9BA8BC]">دەنگی چالاک</span>
          <span className="font-display text-sm font-semibold text-[#22C58B]">
            {String(selectedVoice.index).padStart(2, '0')}. {selectedVoice.name}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start lg:gap-7">
      {/* Main Studio Composer (7 cols on desktop, right side in RTL) */}
      <div className="flex flex-col gap-4 lg:col-span-7">
        {/* Selected Voice Details Strip (clean unboxed metadata) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#151D30] px-4 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9BA8BC]">
              <span className="font-semibold text-[#F4F7FB]">{selectedVoice.role}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedVoice.genderLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedVoice.timbreLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono" dir="ltr">{selectedVoice.geminiVoice}</span>
            </div>
            <p className="mt-0.5 text-xs text-[#9BA8BC]/90">{selectedVoice.description}</p>
          </div>
          <button
            type="button"
            onClick={() => handleLoadSample(selectedVoice)}
            className="shrink-0 whitespace-nowrap rounded-lg bg-[#1D2940] px-3 py-1.5 text-xs font-medium text-[#F4F7FB] transition-colors hover:bg-[#22C58B] hover:text-[#0B1020] focus-visible:outline-2 focus-visible:outline-[#22C58B]"
          >
            دانانی نموونە
          </button>
        </div>

        {/* Text Editor Surface */}
        <div className="rounded-xl border border-white/[0.08] bg-[#151D30] p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="tts-textarea" className="text-sm font-semibold text-[#F4F7FB]">
              دەقی خوێندنەوە
            </label>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#9BA8BC] tabular-nums">
              <span>{stats.words} وشە</span>
              <span aria-hidden="true">·</span>
              <span>
                نزیکەی <span dir="ltr">{formatDuration(stats.estimatedSeconds)}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span dir="ltr" className={stats.chars > MAX_TTS_CHARS ? 'text-[#FF7B83]' : ''}>
                {stats.chars}/{MAX_TTS_CHARS}
              </span>
              {text && (
                <button
                  type="button"
                  onClick={() => {
                    onTextChange('');
                    setError(null);
                  }}
                  aria-label="سڕینەوەی دەق"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[#9BA8BC] transition-colors hover:text-[#FF7B83]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>پاککردنەوە</span>
                </button>
              )}
            </div>
          </div>

          <textarea
            id="tts-textarea"
            ref={textareaRef}
            value={text}
            onChange={(e) => {
              onTextChange(e.target.value);
              if (error) setError(null);
            }}
            rows={5}
            placeholder="دەقە کوردییەکەت یان هەر زمانێکی تر لێرە بنووسە... بۆ نموونە: سڵاو و ڕێز هاوڕێیانی بەڕێز، بەخێر بێن بۆ ستۆدیۆی دەنگساز."
            className="w-full resize-y rounded-lg bg-[#0B1020] p-3.5 text-[15px] leading-relaxed text-[#F4F7FB] placeholder:text-[#9BA8BC]/55 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22C58B]"
          />

          {/* Expressive vocal tags toolbar */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5">
            <span className="ml-1 text-xs text-[#9BA8BC]">نیشانەی هەست:</span>
            {EXPRESSION_TAGS.map((item) => (
              <button
                key={item.tag}
                type="button"
                title={item.hint}
                onClick={() => handleInsertTag(item.tag)}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0B1020] px-2.5 py-1 text-xs text-[#9BA8BC] transition-colors hover:bg-[#1D2940] hover:text-[#22C58B] focus-visible:outline-2 focus-visible:outline-[#22C58B]"
              >
                <span>{item.label}</span>
                <span className="font-mono text-[10px] opacity-70" dir="ltr">
                  {item.tag}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Expression controls row */}
        <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-white/[0.08] bg-[#151D30] p-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="tts-language" className="text-xs font-medium text-[#9BA8BC]">
              زمانی دەق
            </label>
            <div className="relative">
              <select
                id="tts-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full appearance-none rounded-lg bg-[#0B1020] py-2 pr-3 pl-9 text-sm text-[#F4F7FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22C58B]"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code} className="bg-[#151D30]">
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9BA8BC]"
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#9BA8BC]">خێرایی دەربڕین</span>
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0B1020] p-1">
              {SPEED_OPTIONS.map((opt) => {
                const active = speed === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSpeed(opt.value)}
                    aria-pressed={active}
                    className={`whitespace-nowrap rounded-md px-1.5 py-1.5 text-xs font-medium transition-colors ${
                      active ? 'bg-[#1D2940] text-[#22C58B]' : 'text-[#9BA8BC] hover:text-[#F4F7FB]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="tts-custom-style" className="text-xs font-medium text-[#9BA8BC]">
                ڕێنمایی زیاتری شێواز (ئارەزوومەندانە)
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#9BA8BC]">
                <input
                  type="checkbox"
                  checked={expressiveMode}
                  onChange={(e) => setExpressiveMode(e.target.checked)}
                  className="h-3.5 w-3.5 shrink-0 rounded accent-[#22C58B]"
                />
                <span>مۆدێلی هەستی تایبەت (خاوترە)</span>
              </label>
            </div>
            <input
              id="tts-custom-style"
              type="text"
              value={customStyle}
              onChange={(e) => setCustomStyle(e.target.value)}
              placeholder="نموونە: بە گەرمی و دڵنەوایی، وەستانی کەم لە دوای فاریزە..."
              className="w-full rounded-lg bg-[#0B1020] px-3 py-2 text-sm text-[#F4F7FB] placeholder:text-[#9BA8BC]/55 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22C58B]"
            />
          </div>
        </div>

        {/* Inline Error Message */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#FF7B83]/35 bg-[#FF7B83]/10 px-4 py-3 text-sm text-[#FF7B83]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Primary Action Bar — clearly visible above the fold on 1440x900 and single-line on mobile */}
        <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isLoading}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-[#22C58B] px-6 py-3 text-sm font-bold text-[#0B1020] transition-all duration-150 hover:bg-[#1FB680] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22C58B] sm:w-auto sm:min-w-[230px]"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                <span>دەنگ دروست دەکرێت...</span>
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>دروستکردنی دەنگ</span>
              </>
            )}
          </button>

          <p className="text-center text-xs text-[#9BA8BC] sm:text-left">
            فۆرماتی خروجی: <span className="font-mono text-[#F4F7FB]" dir="ltr">WAV · 24kHz</span>
          </p>
        </div>

        {/* Audio Output Area */}
        {generatedAudio ? (
          <AudioPlayer
            audioUrl={generatedAudio.url}
            downloadUrl={generatedAudio.downloadUrl}
            voiceName={generatedAudio.voiceName}
            geminiVoice={generatedAudio.geminiVoice}
            modelUsed={generatedAudio.modelUsed}
            usedFallback={generatedAudio.usedFallback}
            onDurationResolved={(d) => {
              latestDurationRef.current = d;
            }}
          />
        ) : (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-dashed border-white/[0.12] bg-[#151D30]/55 px-4 py-4 text-sm text-[#9BA8BC]">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0B1020] text-[#9BA8BC]">
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium text-[#F4F7FB]">هێشتا دەنگ دروست نەکراوە</p>
                <p className="text-xs text-[#9BA8BC]">
                  کرتە لە «دروستکردنی دەنگ» بکە بۆ گوێگرتن و داگرتن.
                </p>
              </div>
            </div>
            <Play className="hidden h-4 w-4 shrink-0 opacity-40 sm:block" aria-hidden="true" />
          </div>
        )}
      </div>

      {/* 27 Voices Directory Sidebar (5 cols on desktop, left side in RTL) */}
      <div className="lg:col-span-5">
        <VoiceLibrary
          voices={voices}
          selectedVoiceId={selectedVoice.id}
          onSelectVoice={onSelectVoice}
          onLoadSample={handleLoadSample}
          category={category}
          onCategoryChange={setCategory}
          gender={gender}
          onGenderChange={setGender}
          query={query}
          onQueryChange={setQuery}
          favoritesOnly={favoritesOnly}
          onFavoritesOnlyChange={setFavoritesOnly}
          favoriteIds={favoriteIds}
          onToggleFavorite={onToggleFavorite}
        />
      </div>
      </div>
    </div>
  );
}
