import { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { formatDuration } from '../utils/studio';

interface AudioPlayerProps {
  audioUrl: string;
  downloadUrl?: string;
  voiceName: string;
  geminiVoice?: string;
  modelUsed?: string;
  usedFallback?: boolean;
  onDurationResolved?: (duration: number) => void;
}

const SPEED_STEPS = [0.75, 1, 1.25, 1.5] as const;

export function AudioPlayer({
  audioUrl,
  downloadUrl,
  voiceName,
  geminiVoice,
  modelUsed,
  usedFallback,
  onDurationResolved,
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [peaks, setPeaks] = useState<number[]>([]);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);

    let cancelled = false;
    async function computePeaks() {
      try {
        const res = await fetch(audioUrl);
        const arrayBuf = await res.arrayBuffer();
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        if (cancelled) {
          ctx.close().catch(() => {});
          return;
        }
        const rawData = decoded.getChannelData(0);
        const barCount = 72;
        const blockSize = Math.max(1, Math.floor(rawData.length / barCount));
        const nextPeaks: number[] = [];
        for (let i = 0; i < barCount; i++) {
          const start = i * blockSize;
          let sum = 0;
          for (let j = 0; j < blockSize && start + j < rawData.length; j++) {
            const val = Math.abs(rawData[start + j]);
            if (val > sum) sum = val;
          }
          nextPeaks.push(sum);
        }
        const maxPeak = Math.max(0.01, ...nextPeaks);
        setPeaks(nextPeaks.map((p) => Math.max(0.12, p / maxPeak)));
        setDuration(decoded.duration);
        onDurationResolved?.(decoded.duration);
        ctx.close().catch(() => {});
      } catch {
        // Fallback uniform bar silhouette if Web Audio decode isn't supported
        if (!cancelled) {
          setPeaks(Array.from({ length: 72 }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.42))));
        }
      }
    }

    computePeaks();
    return () => {
      cancelled = true;
    };
  }, [audioUrl, onDurationResolved]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || peaks.length === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 480;
    const height = canvas.clientHeight || 52;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
    const barGap = 3;
    const barWidth = Math.max(2, (width - barGap * (peaks.length - 1)) / peaks.length);
    const midY = height / 2;

    peaks.forEach((peak, idx) => {
      // Draw RTL from right to left so progress matches Kurdish reading direction
      const visualIndex = peaks.length - 1 - idx;
      const x = visualIndex * (barWidth + barGap);
      const barHeight = Math.max(4, peak * (height - 10));
      const ratio = idx / peaks.length;
      ctx.fillStyle = ratio <= progress ? '#22C58B' : 'rgba(155, 168, 188, 0.30)';
      ctx.beginPath();
      ctx.roundRect(x, midY - barHeight / 2, barWidth, barHeight, 2);
      ctx.fill();
    });
  }, [peaks, currentTime, duration]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const toggleMute = () => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setIsMuted(el.muted);
  };

  const cycleSpeed = () => {
    const el = audioRef.current;
    const currentIdx = SPEED_STEPS.indexOf(playbackRate as (typeof SPEED_STEPS)[number]);
    const nextRate = SPEED_STEPS[(currentIdx + 1) % SPEED_STEPS.length];
    setPlaybackRate(nextRate);
    if (el) el.playbackRate = nextRate;
  };

  const handleWaveformClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const el = audioRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas || !duration) return;
    const rect = canvas.getBoundingClientRect();
    // RTL: right edge is 0s, left edge is end
    const fromRight = rect.right - event.clientX;
    const ratio = Math.max(0, Math.min(1, fromRight / rect.width));
    el.currentTime = ratio * duration;
    setCurrentTime(el.currentTime);
  };

  const safeFilename = `${voiceName.replace(/\s+/g, '_')}.wav`;

  return (
    <div className="rounded-xl border border-[#22C58B]/25 bg-[#151D30] p-4 sm:p-5">
      <audio
        ref={audioRef}
        src={audioUrl}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(duration);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
            onDurationResolved?.(e.currentTarget.duration);
          }
        }}
        preload="metadata"
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9BA8BC]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-[#F4F7FB]">{voiceName}</span>
          {geminiVoice && (
            <>
              <span aria-hidden="true">·</span>
              <span>{geminiVoice}</span>
            </>
          )}
          {modelUsed && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px]">
                {modelUsed === 'gemini-3.8-flash-tts'
                  ? 'Expressive WAV'
                  : modelUsed === 'gemini-4-live' ||
                      modelUsed === 'gemini-2.5-flash-native-audio-latest' ||
                      modelUsed === 'gemini-3.1-flash-tts-preview'
                    ? 'HD WAV'
                    : 'Fast WAV'}
              </span>
            </>
          )}
          {usedFallback &&
            modelUsed !== 'gemini-4-live' &&
            modelUsed !== 'gemini-2.5-flash-native-audio-latest' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[11px] text-[#70A7FF]">بە مۆدێلی جێگرەوە دروستکرا</span>
              </>
            )}
        </div>
        <span className="font-mono tabular-nums text-[#F4F7FB]" dir="ltr">
          {formatDuration(currentTime)} / {formatDuration(duration)}
        </span>
      </div>

      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? 'وەستاندنی دەنگ' : 'لێدانی دەنگ'}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#22C58B] text-[#0B1020] transition-transform duration-150 hover:scale-[1.04] hover:bg-[#1FB680] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22C58B]"
        >
          {isPlaying ? (
            <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
          ) : (
            <Play className="h-5 w-5 translate-x-[-1px] fill-current" aria-hidden="true" />
          )}
        </button>

        <canvas
          ref={canvasRef}
          onClick={handleWaveformClick}
          data-testid="waveform-canvas"
          role="slider"
          aria-label="پێشکەوتنی دەنگ"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onKeyDown={(e) => {
            const el = audioRef.current;
            if (!el || !duration) return;
            if (e.key === 'ArrowLeft') {
              el.currentTime = Math.min(duration, el.currentTime + 2);
            } else if (e.key === 'ArrowRight') {
              el.currentTime = Math.max(0, el.currentTime - 2);
            }
          }}
          className="h-12 min-w-0 flex-1 cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22C58B]"
        />

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={cycleSpeed}
            aria-label={`خێرایی لێدان ${playbackRate}x`}
            className="min-w-[44px] rounded-md px-2 py-1.5 font-mono text-xs font-medium text-[#9BA8BC] tabular-nums transition-colors hover:bg-[#1D2940] hover:text-[#F4F7FB] focus-visible:outline-2 focus-visible:outline-[#22C58B]"
            dir="ltr"
          >
            {playbackRate}x
          </button>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? 'کردنەوەی دەنگ' : 'بێدەنگکردن'}
            className="rounded-md p-2 text-[#9BA8BC] transition-colors hover:bg-[#1D2940] hover:text-[#F4F7FB] focus-visible:outline-2 focus-visible:outline-[#22C58B]"
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <a
            href={downloadUrl || audioUrl}
            download={safeFilename}
            target="_self"
            aria-label="داگرتنی فایلی دەنگی WAV"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.1] bg-[#1D2940] px-3 py-2 text-xs font-medium text-[#F4F7FB] transition-colors hover:border-[#22C58B]/50 hover:text-[#22C58B] focus-visible:outline-2 focus-visible:outline-[#22C58B]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">داگرتن</span>
          </a>
        </div>
      </div>
    </div>
  );
}
