import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileAudio,
  Loader2,
  Mic,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { LANGUAGE_OPTIONS } from '../data/voices';
import { auth } from '../firebase';
import { countTextStats, formatDuration, validateAudioFile } from '../utils/studio';

interface SttStudioProps {
  transcript: string;
  onTranscriptChange: (text: string) => void;
  onSendToTts: (text: string) => void;
  onSaveHistory: (entry: {
    text: string;
    language: string;
    durationSec?: number;
  }) => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('نەتوانرا فایلە دەنگییەکە بخوێندرێتەوە.'));
    reader.readAsDataURL(blob);
  });
}

export function SttStudio({
  transcript,
  onTranscriptChange,
  onSendToTts,
  onSaveHistory,
}: SttStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [language, setLanguage] = useState<string>('ckb');
  const [includePunctuation, setIncludePunctuation] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState<string>('');
  const [audioMime, setAudioMime] = useState<string>('audio/webm');
  const [isDragOver, setIsDragOver] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    return () => {
      stopVisualizer();
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopVisualizer = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  const drawIdleWave = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 400;
    const h = canvas.clientHeight || 64;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(155, 168, 188, 0.22)';
    const bars = 48;
    const gap = 4;
    const barW = Math.max(2, (w - gap * (bars - 1)) / bars);
    for (let i = 0; i < bars; i++) {
      const barH = 4 + Math.abs(Math.sin(i * 0.45)) * 12;
      ctx.beginPath();
      ctx.roundRect(i * (barW + gap), (h - barH) / 2, barW, barH, 2);
      ctx.fill();
    }
  };

  useEffect(() => {
    if (!isRecording) {
      drawIdleWave();
    }
  }, [isRecording]);

  const startRecording = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('وێبگەڕەکەت پشتگیری تۆمارکردنی دەنگی مایکرۆفۆن ناکات. دەتوانیت فایلی دەنگی باربکەیت.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : 'audio/webm';

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const cleanMime = mimeType.split(';')[0] || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: cleanMime });
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        const url = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioUrl(url);
        setAudioMime(cleanMime);
        setAudioName(`تۆماری_مایک_${formatDuration(recordingSeconds).replace(':', '-')}.webm`);
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      };

      // Setup live waveform visualizer
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.frequencyBinCount);

      const renderFrame = () => {
        const canvas = canvasRef.current;
        if (canvas) {
          const dpr = window.devicePixelRatio || 1;
          const w = canvas.clientWidth || 400;
          const h = canvas.clientHeight || 64;
          if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
            canvas.width = w * dpr;
            canvas.height = h * dpr;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            analyser.getByteFrequencyData(buffer);
            const bars = 48;
            const gap = 4;
            const barW = Math.max(2, (w - gap * (bars - 1)) / bars);
            for (let i = 0; i < bars; i++) {
              const sample = buffer[i % buffer.length] / 255;
              const barH = Math.max(6, sample * (h - 8));
              ctx.fillStyle = sample > 0.45 ? '#22C58B' : '#70A7FF';
              ctx.beginPath();
              ctx.roundRect(i * (barW + gap), (h - barH) / 2, barW, barH, 2);
              ctx.fill();
            }
          }
        }
        rafRef.current = requestAnimationFrame(renderFrame);
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
      rafRef.current = requestAnimationFrame(renderFrame);
    } catch {
      setError('ڕێپێدانی مایکرۆفۆن وەرنەگیرا. تکایە لە وێبگەڕەکەت ڕێگە بە مایکرۆفۆن بدە یان فایلێک هەڵبژێرە.');
    }
  };

  const stopRecording = () => {
    stopVisualizer();
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const acceptFile = (file: File) => {
    setError(null);
    const check = validateAudioFile({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (!check.valid) {
      setError(check.error || 'فایلە دەنگییەکە دروست نییە.');
      return;
    }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioBlob(file);
    setAudioUrl(URL.createObjectURL(file));
    setAudioName(file.name);
    setAudioMime(check.normalizedMime);
  };

  const handleTranscribe = async () => {
    if (!audioBlob) {
      setError('تکایە سەرەتا دەنگێک تۆمار بکە یان فایلێک باربکە.');
      return;
    }

    setError(null);
    setIsLoading(true);
    try {
      const base64 = await blobToBase64(audioBlob);
      const idToken = await auth.currentUser?.getIdToken();
      const response = await fetch('/api/transcribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: audioMime,
          language,
          includePunctuation,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || 'نەتوانرا دەنگەکە بگۆڕدرێت بۆ نووسین.');
      }

      const nextText = typeof payload.text === 'string' ? payload.text : '';
      onTranscriptChange(nextText);
      onSaveHistory({
        text: nextText,
        language,
        durationSec: recordingSeconds > 0 ? recordingSeconds : undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'هەڵەیەک لە کاتی گۆڕینی دەنگ ڕوویدا.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!transcript.trim()) return;
    try {
      await navigator.clipboard.writeText(transcript);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked in restricted iframes
    }
  };

  const handleDownloadTxt = () => {
    if (!transcript.trim()) return;
    const blob = new Blob([transcript], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'transcript.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearAudio = () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioBlob(null);
    setAudioUrl(null);
    setAudioName('');
    setRecordingSeconds(0);
    setError(null);
  };

  const stats = countTextStats(transcript);

  return (
    <div className="flex flex-col gap-5">
      {/* Unified full-width heading row matching TTS studio symmetry */}
      <div className="border-b border-white/[0.08] pb-4">
        <h1 className="font-display text-2xl font-bold leading-snug text-[#F4F7FB]">
          گۆڕینی دەنگ بۆ نووسین
        </h1>
        <p className="mt-1 text-sm text-[#9BA8BC]">
          بە مایکرۆفۆن تۆمار بکە یان فایلی دەنگی هەڵبژێرە بۆ دەرهێنانی دەقی کوردی و زمانە جیاوازەکان بە وردبینی بەرز.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch lg:gap-7">
      {/* Primary column: Recorder & Upload */}
      <div className="flex flex-col gap-4 lg:col-span-5">
        {/* Live Microphone Recorder Panel */}
        <div className="rounded-xl border border-white/[0.08] bg-[#151D30] p-4 sm:p-5">
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#F4F7FB]">تۆمارکردنی ڕاستەوخۆ</h2>
            <span
              className={`font-mono text-xs tabular-nums ${
                isRecording ? 'text-[#22C58B]' : 'text-[#9BA8BC]'
              }`}
              dir="ltr"
            >
              {isRecording ? '● REC ' : ''}
              {formatDuration(recordingSeconds)}
            </span>
          </div>

          <canvas
            ref={canvasRef}
            data-testid="stt-waveform"
            aria-label="شەپۆلی دەنگی مایکرۆفۆن"
            className="mb-4 h-16 w-full rounded-lg bg-[#0B1020] p-2"
          />

          <div className="flex items-center justify-center gap-3">
            {isRecording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF7B83] px-5 py-3 text-sm font-bold text-[#0B1020] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7B83]"
              >
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>وەستاندنی تۆمارکردن</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#22C58B] px-5 py-3 text-sm font-bold text-[#0B1020] transition-colors hover:bg-[#1FB680] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22C58B]"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>دەستپێکردنی تۆمارکردن</span>
              </button>
            )}
          </div>
        </div>

        {/* Audio File Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) acceptFile(file);
          }}
          className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
            isDragOver
              ? 'border-[#22C58B] bg-[#22C58B]/10'
              : 'border-white/[0.14] bg-[#151D30]/60 hover:border-white/[0.26]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac,.flac"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) acceptFile(file);
              e.currentTarget.value = '';
            }}
            className="sr-only"
            id="audio-upload-input"
          />
          <Upload className="mx-auto h-6 w-6 text-[#9BA8BC]" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-[#F4F7FB]">
            فایلی دەنگی لێرە دابنێ یان هەڵبژێرە
          </p>
          <p className="mt-1 text-xs text-[#9BA8BC]">
            <span dir="ltr" className="font-mono">MP3 · WAV · M4A · OGG · WEBM</span> · تا ١٨ مێگابایت
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#1D2940] px-4 py-2 text-xs font-medium text-[#F4F7FB] transition-colors hover:bg-[#22C58B] hover:text-[#0B1020] focus-visible:outline-2 focus-visible:outline-[#22C58B]"
          >
            <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>هەڵبژاردنی فایل</span>
          </button>
        </div>

        {/* Selected Audio Preview */}
        {audioUrl && audioBlob && (
          <div className="rounded-xl border border-[#22C58B]/25 bg-[#151D30] p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#F4F7FB]">{audioName}</p>
                <p className="font-mono text-[11px] text-[#9BA8BC] tabular-nums" dir="ltr">
                  {(audioBlob.size / (1024 * 1024)).toFixed(2)} MB · {audioMime}
                </p>
              </div>
              <button
                type="button"
                onClick={clearAudio}
                aria-label="لابردنی فایلە دەنگییەکە"
                className="rounded-md p-1.5 text-[#9BA8BC] hover:bg-[#0B1020] hover:text-[#FF7B83]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <audio src={audioUrl} controls className="w-full h-10" />
          </div>
        )}

        {/* Language & punctuation options */}
        <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#151D30] p-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="stt-language" className="text-xs font-medium text-[#9BA8BC]">
              زمانی دەنگی تۆمارکراو
            </label>
            <div className="relative">
              <select
                id="stt-language"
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

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#9BA8BC]">
            <input
              type="checkbox"
              checked={includePunctuation}
              onChange={(e) => setIncludePunctuation(e.target.checked)}
              className="h-3.5 w-3.5 shrink-0 rounded accent-[#22C58B]"
            />
            <span>دانانی نیشانەکانی خاڵبەندی (، . ؟ !) بە شێوەی زیرەک</span>
          </label>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#FF7B83]/35 bg-[#FF7B83]/10 px-4 py-3 text-sm text-[#FF7B83]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleTranscribe}
          disabled={isLoading || !audioBlob || isRecording}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#70A7FF] px-6 py-3 text-sm font-bold text-[#0B1020] transition-all hover:opacity-92 disabled:cursor-not-allowed disabled:bg-[#1D2940] disabled:text-[#9BA8BC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#70A7FF]"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>گۆڕین بۆ نووسین لە پرۆسەدایە...</span>
            </>
          ) : (
            <span>گۆڕین بۆ نووسین</span>
          )}
        </button>
      </div>

      {/* Transcript Result Panel */}
      <div className="flex flex-col lg:col-span-7">
        <div className="flex h-full min-h-[440px] flex-col rounded-xl border border-white/[0.08] bg-[#151D30] p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#F4F7FB]">ئەنجامی نووسین</h2>
              <p className="mt-0.5 text-xs text-[#9BA8BC] tabular-nums">
                {stats.words} وشە · {stats.chars} پیت
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!transcript.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1020] px-3 py-1.5 text-xs font-medium text-[#F4F7FB] transition-colors hover:bg-[#1D2940] disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-[#22C58B]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#22C58B]" aria-hidden="true" />
                    <span>لەبەرگیرایەوە</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#9BA8BC]" aria-hidden="true" />
                    <span>لەبەرگرتنەوە</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadTxt}
                disabled={!transcript.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1020] px-3 py-1.5 text-xs font-medium text-[#F4F7FB] transition-colors hover:bg-[#1D2940] disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-[#22C58B]"
              >
                <Download className="h-3.5 w-3.5 text-[#9BA8BC]" aria-hidden="true" />
                <span>داگرتنی TXT</span>
              </button>

              <button
                type="button"
                onClick={() => onTranscriptChange('')}
                disabled={!transcript.trim()}
                aria-label="سڕینەوەی ئەنجام"
                className="rounded-lg bg-[#0B1020] p-1.5 text-[#9BA8BC] transition-colors hover:text-[#FF7B83] disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <textarea
            value={transcript}
            onChange={(e) => onTranscriptChange(e.target.value)}
            aria-label="دەقی وەرگێڕدراو لە دەنگەوە"
            placeholder="دوای تۆمارکردن یان بارکردنی فایلی دەنگی و کرتەکردن لە «گۆڕین بۆ نووسین»، دەقەکە لێرە دەردەکەوێت و دەتوانیت ڕاستەوخۆ دەستکاری بکەیت..."
            className="w-full flex-1 resize-none rounded-lg bg-[#0B1020] p-4 text-[15px] leading-8 text-[#F4F7FB] placeholder:text-[#9BA8BC]/55 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22C58B]"
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
            <span className="text-xs text-[#9BA8BC]">
              دەتوانیت ڕاستەوخۆ ئەم دەقە بگوازیتەوە بۆ بەشی ٢٧ دەنگەکان
            </span>
            <button
              type="button"
              onClick={() => onSendToTts(transcript)}
              disabled={!transcript.trim()}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#1D2940] px-4 py-2 text-xs font-semibold text-[#22C58B] transition-colors hover:bg-[#22C58B] hover:text-[#0B1020] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-[#22C58B]"
            >
              <span>ناردن بۆ دەنگساز</span>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
