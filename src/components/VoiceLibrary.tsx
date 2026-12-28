import { useMemo } from 'react';
import { Heart, Search, Sparkles, X } from 'lucide-react';
import {
  VOICE_CATEGORIES,
  type VoiceCategoryId,
  type VoiceGender,
  type VoicePreset,
} from '../data/voices';
import { filterVoices } from '../utils/studio';

interface VoiceLibraryProps {
  voices: VoicePreset[];
  selectedVoiceId: string;
  onSelectVoice: (voice: VoicePreset) => void;
  onLoadSample: (voice: VoicePreset) => void;
  category: VoiceCategoryId;
  onCategoryChange: (category: VoiceCategoryId) => void;
  gender: 'all' | VoiceGender;
  onGenderChange: (gender: 'all' | VoiceGender) => void;
  query: string;
  onQueryChange: (query: string) => void;
  favoritesOnly: boolean;
  onFavoritesOnlyChange: (value: boolean) => void;
  favoriteIds: string[];
  onToggleFavorite: (voiceId: string) => void;
}

export function VoiceLibrary({
  voices,
  selectedVoiceId,
  onSelectVoice,
  onLoadSample,
  category,
  onCategoryChange,
  gender,
  onGenderChange,
  query,
  onQueryChange,
  favoritesOnly,
  onFavoritesOnlyChange,
  favoriteIds,
  onToggleFavorite,
}: VoiceLibraryProps) {
  const filtered = useMemo(
    () =>
      filterVoices(voices, {
        category,
        gender,
        query,
        favoritesOnly,
        favoriteIds,
      }),
    [voices, category, gender, query, favoritesOnly, favoriteIds]
  );

  const favSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const genderOptions: { value: 'all' | VoiceGender; label: string }[] = [
    { value: 'all', label: 'هەموو' },
    { value: 'female', label: 'مێ' },
    { value: 'male', label: 'نێر' },
  ];

  return (
    <section aria-labelledby="voices-heading" className="flex flex-col gap-4">
      {/* Header row */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="voices-heading" className="font-display text-lg font-bold text-[#F4F7FB]">
            کتێبخانەی دەنگ و شێوازەکان
          </h2>
          <p className="mt-0.5 text-xs text-[#9BA8BC]">
            یەکێک لە ٢٧ شێوازی دەربڕین هەڵبژێرە بۆ خوێندنەوەی دەقەکەت
          </p>
        </div>
        <span
          className="font-mono text-xs text-[#9BA8BC] tabular-nums"
          data-testid="voice-count"
        >
          {filtered.length} لە {voices.length} دەنگ
        </span>
      </div>

      {/* Search & filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#151D30] p-3.5">
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute right-3 h-4 w-4 text-[#9BA8BC]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="گەڕان بە ناو، شێواز یان جۆری دەنگ..."
            aria-label="گەڕان لە نێوان ٢٧ دەنگەکان"
            className="w-full rounded-lg bg-[#0B1020] py-2.5 pr-9 pl-9 text-sm text-[#F4F7FB] placeholder:text-[#9BA8BC]/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22C58B]"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="سڕینەوەی گەڕان"
              className="absolute left-2.5 rounded p-1 text-[#9BA8BC] hover:text-[#F4F7FB]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Category segmented buttons — balanced 3x2 grid with zero orphan tabs */}
        <div
          role="tablist"
          aria-label="پۆلەکانی دەنگ"
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-3"
        >
          {VOICE_CATEGORIES.map((cat) => {
            const active = category === cat.id && !favoritesOnly;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onFavoritesOnlyChange(false);
                  onCategoryChange(cat.id);
                }}
                className={`whitespace-nowrap truncate rounded-lg px-2 py-1.5 text-center text-xs font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#22C58B] ${
                  active
                    ? 'bg-[#22C58B] text-[#0B1020]'
                    : 'bg-[#0B1020]/65 text-[#9BA8BC] hover:bg-[#1D2940] hover:text-[#F4F7FB]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Gender & favorites bar */}
        <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-[#0B1020] p-0.5">
            {genderOptions.map((opt) => {
              const active = gender === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onGenderChange(opt.value)}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    active ? 'bg-[#1D2940] text-[#F4F7FB]' : 'text-[#9BA8BC] hover:text-[#F4F7FB]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onFavoritesOnlyChange(!favoritesOnly)}
            aria-pressed={favoritesOnly}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#22C58B] ${
              favoritesOnly
                ? 'bg-[#FF7B83]/18 text-[#FF7B83]'
                : 'text-[#9BA8BC] hover:bg-[#1D2940] hover:text-[#F4F7FB]'
            }`}
          >
            <Heart
              className={`h-3.5 w-3.5 ${favoritesOnly ? 'fill-current' : ''}`}
              aria-hidden="true"
            />
            <span>دڵخواز ({favoriteIds.length})</span>
          </button>
        </div>
      </div>

      {/* Voices list — clean hairline rows, single elevation */}
      <div className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#151D30]">
      <div
        data-testid="voice-list"
        className="max-h-[490px] overflow-y-auto divide-y divide-white/[0.06]"
      >
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#F4F7FB]">هیچ دەنگێک نەدۆزرایەوە</p>
            <p className="mt-1 text-xs text-[#9BA8BC]">
              {favoritesOnly
                ? 'هێشتا هیچ دەنگێکت وەک دڵخواز نەپێکایە.'
                : 'فلتەرەکان یان وشەی گەڕانەکە بگۆڕە.'}
            </p>
            <button
              type="button"
              onClick={() => {
                onQueryChange('');
                onCategoryChange('all');
                onGenderChange('all');
                onFavoritesOnlyChange(false);
              }}
              className="mt-4 rounded-lg bg-[#1D2940] px-3.5 py-2 text-xs font-medium text-[#F4F7FB] transition-colors hover:bg-[#22C58B] hover:text-[#0B1020]"
            >
              نیشاندانی هەموو ٢٧ دەنگەکە
            </button>
          </div>
        ) : (
          filtered.map((voice) => {
            const isSelected = voice.id === selectedVoiceId;
            const isFav = favSet.has(voice.id);

            return (
              <div
                key={voice.id}
                data-voice-id={voice.id}
                className={`group flex items-center justify-between gap-2 px-3 py-2.5 transition-colors duration-150 ${
                  isSelected ? 'bg-[#1D2940]' : 'hover:bg-[#1D2940]/55'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectVoice(voice)}
                  aria-pressed={isSelected}
                  className="flex min-w-0 flex-1 items-start gap-3 text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22C58B] rounded-md"
                >
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-medium tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-[#22C58B] text-[#0B1020]'
                        : 'bg-[#0B1020] text-[#9BA8BC] group-hover:text-[#F4F7FB]'
                    }`}
                  >
                    {String(voice.index).padStart(2, '0')}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span
                        className={`truncate text-sm font-semibold ${
                          isSelected ? 'text-[#22C58B]' : 'text-[#F4F7FB]'
                        }`}
                      >
                        {voice.name}
                      </span>
                      <span className="text-[11px] text-[#9BA8BC]">· {voice.genderLabel}</span>
                    </div>

                    <p className="mt-0.5 truncate text-xs text-[#9BA8BC]">
                      {voice.timbreLabel} · {voice.categoryLabel}
                    </p>

                    <div className="mt-1.5 flex items-center gap-3">
                      {/* Minimal energy level meter */}
                      <div
                        className="flex items-end gap-[2px]"
                        aria-label={`وزەی دەنگ ${voice.energyLevel} لە ٥`}
                      >
                        {[1, 2, 3, 4, 5].map((lvl) => (
                          <span
                            key={lvl}
                            style={{ height: `${5 + lvl * 2}px` }}
                            className={`w-[3px] rounded-sm ${
                              lvl <= voice.energyLevel
                                ? isSelected
                                  ? 'bg-[#22C58B]'
                                  : 'bg-[#70A7FF]/80'
                                : 'bg-white/[0.12]'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="font-mono text-[10px] text-[#9BA8BC]/80">
                        {voice.geminiVoice}
                      </span>
                    </div>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onLoadSample(voice)}
                    title="دانانی نموونەی دەق"
                    aria-label={`دانانی نموونە بۆ ${voice.name}`}
                    className="rounded-md p-1.5 text-[#9BA8BC] transition-colors hover:bg-[#0B1020] hover:text-[#22C58B] focus-visible:outline-2 focus-visible:outline-[#22C58B]"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(voice.id)}
                    aria-label={
                      isFav
                        ? `لابردنی ${voice.name} لە دڵخوازەکان`
                        : `زیادکردنی ${voice.name} بۆ دڵخوازەکان`
                    }
                    aria-pressed={isFav}
                    className={`rounded-md p-1.5 transition-colors hover:bg-[#0B1020] focus-visible:outline-2 focus-visible:outline-[#22C58B] ${
                      isFav ? 'text-[#FF7B83]' : 'text-[#9BA8BC] hover:text-[#F4F7FB]'
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      {filtered.length > 6 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#151D30] to-transparent"
        />
      )}
      </div>
    </section>
  );
}
