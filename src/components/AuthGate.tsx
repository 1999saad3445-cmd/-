import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { AlertCircle, AudioLines, Cloud, Loader2, Mic, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../firebase';

function mapAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'پەنجەرەی چوونە ژوورەوە داخرا. تکایە دووبارە کلیک بکە بۆ بەردەوامبوون.';
  }
  if (code === 'auth/popup-blocked') {
    return 'وێبگەڕەکەت ڕێگری لە کردنەوەی پەنجەرەی گووگڵ کرد. تکایە ڕێگە بە pop-up بدە و دووبارە هەوڵبدەرەوە.';
  }
  if (code === 'auth/network-request-failed') {
    return 'پەیوەندیی ئینتەرنێت سەرکەوتوو نەبوو. تکایە هێڵی ئینتەرنێتەکەت بپشکنە.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'ئەم دۆمەینە لە ڕێکخستنی Firebase ڕێگەی پێنەدراوە.';
  }
  return 'نەتوانرا بە هەژماری گووگڵ بچیتە ژوورەوە. تکایە دووبارە هەوڵبدەرەوە.';
}

export function AuthGate() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0B1020] px-4 py-10 text-[#F4F7FB]"
    >
      {/* Subtle atmospheric glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 right-1/2 h-80 w-80 translate-x-1/2 rounded-full bg-[#22C58B]/12 blur-[110px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-[#70A7FF]/10 blur-[120px]"
      />

      <main className="relative z-10 w-full max-w-[440px]">
        <div className="rounded-2xl border border-white/[0.1] bg-[#151D30] p-6 sm:p-8">
          {/* Brand mark */}
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#22C58B]/25 bg-[#0B1020]">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="3" y="9" width="3" height="6" rx="1.5" fill="#22C58B" />
                <rect x="8.25" y="4.5" width="3" height="15" rx="1.5" fill="#22C58B" />
                <rect x="13.5" y="7" width="3" height="10" rx="1.5" fill="#70A7FF" />
                <rect x="18.75" y="9.5" width="3" height="5" rx="1.5" fill="#22C58B" opacity="0.7" />
              </svg>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#F4F7FB]">
              بەخێر بێیت بۆ دەنگساز
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#9BA8BC]">
              ستۆدیۆی گۆڕینی دەنگ بۆ نووسین و نووسین بۆ دەنگ بە ٢٧ شێوازی دەربڕین. بە هەژماری گووگڵ بچۆ ژوورەوە بۆ دەستپێکردن.
            </p>
          </div>

          {/* Key capabilities */}
          <div className="mb-6 grid grid-cols-1 gap-2.5 rounded-xl border border-white/[0.06] bg-[#0B1020]/70 p-3.5 text-xs text-[#9BA8BC]">
            <div className="flex items-center gap-2.5">
              <AudioLines className="h-4 w-4 shrink-0 text-[#22C58B]" aria-hidden="true" />
              <span>٢٧ دەنگ و شێوازی دەربڕینی جیاواز بە فۆرماتی WAV</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Mic className="h-4 w-4 shrink-0 text-[#70A7FF]" aria-hidden="true" />
              <span>گۆڕینی تۆماری مایکرۆفۆن و فایلی دەنگی بۆ نووسین</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Cloud className="h-4 w-4 shrink-0 text-[#22C58B]" aria-hidden="true" />
              <span>پاشەکەوتکردنی دڵخوازەکان و مێژوو لەسەر هەژمارەکەت</span>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#FF7B83]/35 bg-[#FF7B83]/10 px-3.5 py-2.5 text-xs leading-relaxed text-[#FF7B83]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Standard Google Sign-In CTA */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isLoading}
            className="inline-flex min-h-[50px] w-full items-center justify-center gap-3 whitespace-nowrap rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#0B1020] transition-all duration-150 hover:bg-[#F4F7FB] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22C58B]"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#0B1020]" aria-hidden="true" />
                <span>چوونە ژوورەوە...</span>
              </>
            ) : (
              <>
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
                  <path
                    fill="#4285F4"
                    d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46c-.28 1.5-1.12 2.77-2.39 3.62v3.01h3.87c2.26-2.08 3.58-5.15 3.58-8.84z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1C3.26 21.31 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.29 14.29A7.19 7.19 0 0 1 4.91 12c0-.8.14-1.57.38-2.29v-3.1H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l4-3.1z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.29 6.61l4 3.1c.94-2.84 3.59-4.95 6.71-4.95z"
                  />
                </svg>
                <span>چوونە ژوورەوە بە گووگڵ (Gmail)</span>
              </>
            )}
          </button>

          <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-[#9BA8BC]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#22C58B]" aria-hidden="true" />
            <span>چوونە ژوورەوەی پارێزراو لە ڕێگەی Google Authentication</span>
          </div>
        </div>
      </main>
    </div>
  );
}
