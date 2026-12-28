import { useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, Search, Trash2 } from 'lucide-react';
import {
  formatDuration,
  formatShortTimestamp,
  type StudioHistoryItem,
} from '../utils/studio';

interface HistoryViewProps {
  items: StudioHistoryItem[];
  onOpenInTts: (item: StudioHistoryItem) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onStartNew: () => void;
}

export function HistoryView({
  items,
  onOpenInTts,
  onDelete,
  onClearAll,
  onStartNew,
}: HistoryViewProps) {
  const [modeFilter, setModeFilter] = useState<'all' | 'tts' | 'stt'>('all');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (modeFilter !== 'all' && item.mode !== modeFilter) return false;
      if (!q) return true;
      return `${item.text} ${item.voiceName || ''} ${item.styleLabel || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, modeFilter, query]);

  const handleCopy = async (item: StudioHistoryItem) => {
    try {
      await navigator.clipboard.writeText(item.text);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  return (
    <section aria-labelledby="history-heading" className="mx-auto flex max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 id="history-heading" className="font-display text-2xl font-bold text-[#F4F7FB]">
            مێژووی کارەکان
          </h1>
          <p className="mt-1 text-sm text-[#9BA8BC]">
            سەرجەم نووسین و دەنگە پاشەکەوتکراوەکان لەسەر ئامێرەکەی خۆت دەمێننەوە.
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#9BA8BC] transition-colors hover:border-[#FF7B83]/50 hover:text-[#FF7B83]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>سڕینەوەی هەمووی</span>
          </button>
        )}
      </div>

      {/* Filter & search bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#151D30] p-3">
        <div className="flex items-center gap-1 rounded-lg bg-[#0B1020] p-1">
          {[
            { id: 'all' as const, label: 'هەمووی' },
            { id: 'tts' as const, label: 'نووسین بۆ دەنگ' },
            { id: 'stt' as const, label: 'دەنگ بۆ نووسین' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setModeFilter(opt.id)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                modeFilter === opt.id
                  ? 'bg-[#1D2940] text-[#22C58B]'
                  : 'text-[#9BA8BC] hover:text-[#F4F7FB]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9BA8BC]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="گەڕان لە مێژوو..."
            aria-label="گەڕان لە مێژوو"
            className="w-full rounded-lg bg-[#0B1020] py-2 pr-9 pl-3 text-sm text-[#F4F7FB] placeholder:text-[#9BA8BC]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22C58B]"
          />
        </div>
      </div>

      {/* History list */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.12] bg-[#151D30]/55 px-6 py-16 text-center">
          <p className="font-display text-base font-semibold text-[#F4F7FB]">
            {items.length === 0 ? 'هێشتا هیچ تۆمارێک نییە' : 'هیچ ئەنجامێک نەدۆزرایەوە'}
          </p>
          <p className="mt-1.5 max-w-sm text-xs text-[#9BA8BC]">
            {items.length === 0
              ? 'هەر کاتێک نووسین بگۆڕیت بۆ دەنگ یان دەنگ بگۆڕیت بۆ نووسین، لێرە پاشەکەوت دەبێت.'
              : 'وشەی گەڕان یان فلتەرەکە بگۆڕە.'}
          </p>
          <button
            type="button"
            onClick={onStartNew}
            className="mt-5 rounded-xl bg-[#22C58B] px-5 py-2.5 text-sm font-bold text-[#0B1020] transition-colors hover:bg-[#1FB680]"
          >
            دەستپێکردنی یەکەم کار
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#151D30] divide-y divide-white/[0.06]">
          {filtered.map((item) => (
            <article key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#9BA8BC]">
                  <span className={item.mode === 'tts' ? 'text-[#22C58B] font-medium' : 'text-[#70A7FF] font-medium'}>
                    {item.mode === 'tts' ? 'نووسین بۆ دەنگ' : 'دەنگ بۆ نووسین'}
                  </span>
                  {item.voiceName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#F4F7FB]">{item.voiceName}</span>
                    </>
                  )}
                  {item.durationSec !== undefined && item.durationSec > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums" dir="ltr">
                        {formatDuration(item.durationSec)}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums" dir="ltr">
                    {formatShortTimestamp(item.createdAt)}
                  </span>
                </div>

                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#F4F7FB]/92">
                  {item.text}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenInTts(item)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1020] px-3 py-1.5 text-xs font-medium text-[#F4F7FB] transition-colors hover:bg-[#1D2940] hover:text-[#22C58B]"
                >
                  <span>کردنەوە</span>
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(item)}
                  aria-label="لەبەرگرتنەوەی دەق"
                  className="rounded-lg bg-[#0B1020] p-2 text-[#9BA8BC] transition-colors hover:text-[#F4F7FB]"
                >
                  {copiedId === item.id ? (
                    <Check className="h-3.5 w-3.5 text-[#22C58B]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  aria-label="سڕینەوەی ئەم تۆمارە"
                  className="rounded-lg bg-[#0B1020] p-2 text-[#9BA8BC] transition-colors hover:text-[#FF7B83]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
