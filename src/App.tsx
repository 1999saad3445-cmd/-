import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Download, Loader2 } from 'lucide-react';
import { VOICE_PRESETS, type VoicePreset } from './data/voices';
import { auth } from './firebase';
import {
  addUserHistoryEntry,
  clearAllUserHistory,
  deleteUserHistoryEntry,
  ensureUserProfile,
  loadUserHistory,
  saveFavoriteVoiceIds,
} from './services/userStore';
import { addHistoryEntry, removeHistoryEntry, type StudioHistoryItem } from './utils/studio';
import { AuthGate } from './components/AuthGate';
import { Header, type StudioTab } from './components/Header';
import { TtsStudio } from './components/TtsStudio';
import { SttStudio } from './components/SttStudio';
import { HistoryView } from './components/HistoryView';
import { usePWAInstall } from './hooks/usePWAInstall';

interface GeneratedAudioState {
  url: string;
  downloadUrl?: string;
  voiceName: string;
  geminiVoice: string;
  modelUsed: string;
  usedFallback?: boolean;
  text: string;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [activeTab, setActiveTab] = useState<StudioTab>('tts');
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(VOICE_PRESETS[0].id);
  const [ttsText, setTtsText] = useState<string>(VOICE_PRESETS[0].sampleText);
  const [sttTranscript, setSttTranscript] = useState<string>('');
  const [generatedAudio, setGeneratedAudio] = useState<GeneratedAudioState | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(['voice-01', 'voice-06', 'voice-16']);
  const [history, setHistory] = useState<StudioHistoryItem[]>([]);
  const { canInstall, showIosHint, installApp } = usePWAInstall();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setHistory([]);
        setFavoriteIds(['voice-01', 'voice-06', 'voice-16']);
        setSttTranscript('');
        setGeneratedAudio((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return null;
        });
        return;
      }

      try {
        const syncedFavorites = await ensureUserProfile(nextUser);
        setFavoriteIds(syncedFavorites);
        const syncedHistory = await loadUserHistory(nextUser.uid);
        setHistory(syncedHistory);
      } catch (err) {
        console.error('Failed to sync account data:', err);
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    return () => {
      if (generatedAudio?.url) URL.revokeObjectURL(generatedAudio.url);
    };
  }, [generatedAudio]);

  const selectedVoice: VoicePreset = useMemo(
    () => VOICE_PRESETS.find((v) => v.id === selectedVoiceId) || VOICE_PRESETS[0],
    [selectedVoiceId]
  );

  const handleToggleFavorite = (voiceId: string) => {
    setFavoriteIds((prev) => {
      const next = prev.includes(voiceId) ? prev.filter((id) => id !== voiceId) : [...prev, voiceId];
      if (user) {
        void saveFavoriteVoiceIds(user.uid, next).catch((err) =>
          console.error('Failed to save favorites:', err)
        );
      }
      return next;
    });
  };

  const handleSaveTtsHistory = (entry: {
    text: string;
    voiceId: string;
    voiceName: string;
    styleLabel: string;
    language: string;
    durationSec?: number;
  }) => {
    const id = `tts-${Date.now()}`;
    const newItem: StudioHistoryItem = {
      id,
      mode: 'tts',
      text: entry.text,
      voiceId: entry.voiceId,
      voiceName: entry.voiceName,
      styleLabel: entry.styleLabel,
      language: entry.language,
      durationSec: entry.durationSec,
      createdAt: new Date().toISOString(),
    };
    setHistory((prev) => addHistoryEntry(prev, newItem));
    if (user) {
      void addUserHistoryEntry(user.uid, {
        id,
        mode: 'tts',
        text: entry.text,
        voiceId: entry.voiceId,
        voiceName: entry.voiceName,
        styleLabel: entry.styleLabel,
        language: entry.language,
        durationSec: entry.durationSec,
      }).catch((err) => console.error('Failed to save TTS history:', err));
    }
  };

  const handleSaveSttHistory = (entry: {
    text: string;
    language: string;
    durationSec?: number;
  }) => {
    const id = `stt-${Date.now()}`;
    const newItem: StudioHistoryItem = {
      id,
      mode: 'stt',
      text: entry.text,
      language: entry.language,
      durationSec: entry.durationSec,
      createdAt: new Date().toISOString(),
    };
    setHistory((prev) => addHistoryEntry(prev, newItem));
    if (user) {
      void addUserHistoryEntry(user.uid, {
        id,
        mode: 'stt',
        text: entry.text,
        language: entry.language,
        durationSec: entry.durationSec,
      }).catch((err) => console.error('Failed to save STT history:', err));
    }
  };

  const handleDeleteHistoryItem = (id: string) => {
    setHistory((prev) => removeHistoryEntry(prev, id));
    if (user) {
      void deleteUserHistoryEntry(user.uid, id).catch((err) =>
        console.error('Failed to delete history item:', err)
      );
    }
  };

  const handleClearAllHistory = () => {
    const ids = history.map((item) => item.id);
    setHistory([]);
    if (user && ids.length > 0) {
      void clearAllUserHistory(user.uid, ids).catch((err) =>
        console.error('Failed to clear history:', err)
      );
    }
  };

  const handleSendToTts = (text: string) => {
    setTtsText(text);
    setActiveTab('tts');
  };

  const handleOpenHistoryItem = (item: StudioHistoryItem) => {
    if (item.voiceId && VOICE_PRESETS.some((v) => v.id === item.voiceId)) {
      setSelectedVoiceId(item.voiceId);
    }
    setTtsText(item.text);
    setActiveTab('tts');
  };

  const handleResetCurrent = () => {
    if (activeTab === 'stt') {
      setSttTranscript('');
    } else {
      setTtsText('');
      if (generatedAudio?.url) URL.revokeObjectURL(generatedAudio.url);
      setGeneratedAudio(null);
      setActiveTab('tts');
    }
  };

  const handleSignOut = () => {
    void signOut(auth).catch((err) => console.error('Sign out failed:', err));
  };

  if (!authReady) {
    return (
      <div
        dir="rtl"
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0B1020] text-[#9BA8BC]"
      >
        <Loader2 className="h-6 w-6 animate-spin text-[#22C58B]" aria-hidden="true" />
        <span className="text-sm">ئامادەکردنی دەنگساز...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  return (
    <div dir="rtl" className="min-h-screen bg-[#0B1020] text-[#F4F7FB]">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        historyCount={history.length}
        onResetCurrent={handleResetCurrent}
        user={user}
        onSignOut={handleSignOut}
      />

      <main className="mx-auto max-w-[1280px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
        {activeTab === 'tts' && (
          <TtsStudio
            voices={VOICE_PRESETS}
            selectedVoice={selectedVoice}
            onSelectVoice={(voice) => setSelectedVoiceId(voice.id)}
            text={ttsText}
            onTextChange={setTtsText}
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavorite}
            onSaveHistory={handleSaveTtsHistory}
            generatedAudio={generatedAudio}
            onGeneratedAudio={setGeneratedAudio}
          />
        )}

        {activeTab === 'stt' && (
          <SttStudio
            transcript={sttTranscript}
            onTranscriptChange={setSttTranscript}
            onSendToTts={handleSendToTts}
            onSaveHistory={handleSaveSttHistory}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            items={history}
            onOpenInTts={handleOpenHistoryItem}
            onDelete={handleDeleteHistoryItem}
            onClearAll={handleClearAllHistory}
            onStartNew={() => setActiveTab('tts')}
          />
        )}
      </main>

      <footer className="mt-10 border-t border-white/[0.06] py-6">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-3 px-4 text-xs text-[#9BA8BC] sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex flex-col gap-1">
            <span>دەنگساز · ستۆدیۆی گۆڕینی دەنگ و نووسین بە ٢٧ شێوازی دەربڕین</span>
            <span>هەژمارەکەت بە پارێزراوی لەسەر هەموو ئامێرەکان هاوکات دەکرێت</span>
          </div>
          {canInstall && (
            <button
              type="button"
              onClick={() => void installApp()}
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[#22C58B]/35 bg-[#151D30] px-3.5 py-2 text-xs font-medium text-[#22C58B] transition-colors hover:bg-[#1D2940] focus-visible:outline-2 focus-visible:outline-[#22C58B]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>دامەزراندن لەسەر شاشە</span>
            </button>
          )}
          {showIosHint && (
            <span className="text-[11px] text-[#9BA8BC]">
              بۆ دامەزراندن لە iPhone: Share ← Add to Home Screen
            </span>
          )}
        </div>
      </footer>
    </div>
  );
}
