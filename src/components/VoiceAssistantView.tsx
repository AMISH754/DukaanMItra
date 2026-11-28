import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PreferredLanguage, Shop, VoiceCommandRecord } from '../types/dukaan';
import { api, generateIdempotencyKey } from '../lib/api';
import { formatDateTime } from '../lib/format';

interface VoiceAssistantViewProps {
  shop: Shop;
  initialPrompt?: string;
  spokenResponsesEnabled: boolean;
  playbackSpeed: number;
  onDataMutated: () => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const SAMPLE_PROMPTS = [
  { label: 'Maggi add', text: '10 packet Maggi ka stock add karo' },
  { label: 'Chawal bika', text: '2 kilo chawal bike' },
  { label: 'Ramesh udhaar', text: 'Ramesh ne 500 rupaye udhaar liye' },
  { label: 'Ramesh wapas', text: 'Ramesh ne 200 rupaye wapas kar diye' },
  { label: 'Chawal stock', text: 'Chawal ka stock kitna bacha hai?' },
  { label: 'Aaj ki sale', text: 'Aaj ki total sale kitni hui?' },
  { label: 'Kam stock list', text: 'Jo products kam stock mein hain unki list dikhao' },
];

export function VoiceAssistantView({
  shop,
  initialPrompt,
  spokenResponsesEnabled,
  playbackSpeed,
  onDataMutated,
}: VoiceAssistantViewProps) {
  const [language, setLanguage] = useState<PreferredLanguage>(shop.preferred_language || 'Hinglish');
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(spokenResponsesEnabled);
  const [inputText, setInputText] = useState(initialPrompt || '');
  const [lastSpoken, setLastSpoken] = useState<string>('—');
  const [assistantReply, setAssistantReply] = useState<string>(
    'Mic dabao aur bolo, ya neeche type karo.',
  );
  const [pendingConfirm, setPendingConfirm] = useState<{
    text: string;
    prompt: string;
    idempotencyKey: string;
  } | null>(null);
  const [history, setHistory] = useState<VoiceCommandRecord[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const items = await api.getVoiceHistory();
      setHistory(items);
    } catch {
      // ignore initial history load error
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (initialPrompt) {
      setInputText(initialPrompt);
    }
  }, [initialPrompt]);

  const speakText = useCallback(
    (text: string) => {
      if (!speakEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = language === 'Hindi' ? 'hi-IN' : 'en-IN';
        utterance.rate = playbackSpeed;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore TTS errors in headless environments
      }
    },
    [language, playbackSpeed, speakEnabled],
  );

  const executeCommand = useCallback(
    async (rawText: string, options?: { confirmed?: boolean; idempotencyKey?: string }) => {
      const text = rawText.trim();
      if (!text) return;

      setIsProcessing(true);
      setErrorMsg(null);
      setLastSpoken(text);
      setPendingConfirm(null);

      const idempotencyKey = options?.idempotencyKey || generateIdempotencyKey('voice');

      try {
        const res = await api.sendVoiceCommand(
          {
            text,
            language,
            confirmed: Boolean(options?.confirmed),
          },
          idempotencyKey,
        );

        setAssistantReply(res.reply);
        speakText(res.reply);

        if (res.requires_confirmation && res.confirmation_prompt) {
          setPendingConfirm({
            text,
            prompt: res.confirmation_prompt,
            idempotencyKey,
          });
        }

        if (res.status === 'executed') {
          onDataMutated();
        }
        await loadHistory();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to process voice command.';
        setErrorMsg(msg);
        setAssistantReply(msg);
      } finally {
        setIsProcessing(false);
      }
    },
    [language, loadHistory, onDataMutated, speakText],
  );

  const toggleMicrophone = () => {
    setErrorMsg(null);
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setErrorMsg(
        'Browser Web Speech API is unavailable here. Type your command in the box below instead.',
      );
      return;
    }

    const rec = new SpeechRec();
    rec.lang = language === 'Hindi' ? 'hi-IN' : 'en-IN';
    rec.continuous = false;
    rec.interimResults = false;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setInputText(transcript);
        executeCommand(transcript);
      }
    };

    rec.onerror = (event) => {
      setIsListening(false);
      if (event.error === 'not-allowed') {
        setErrorMsg('Microphone permission denied. Please use the text box below.');
      } else {
        setErrorMsg(`Voice recognition error (${event.error}). Try typing below.`);
      }
    };

    rec.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isProcessing) return;
    const cmd = inputText;
    setInputText('');
    executeCommand(cmd);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1A3338] dark:text-[#DDEFE3]">
            Voice Assistant
          </h1>
          <p className="mt-1 text-sm text-[#546E74] dark:text-[#9EC4B2]">
            Bolo, DukaanMitra sab kar dega. Har financial figure database se verify hota hai.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSpeakEnabled((s) => !s)}
            aria-label={speakEnabled ? 'Mute spoken responses' : 'Enable spoken responses'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE6E1] bg-white px-3 py-2 text-xs font-semibold text-[#1A3338] hover:bg-[#F2F7F4] cursor-pointer dark:border-[#35565D] dark:bg-[#233E44] dark:text-[#DDEFE3]"
          >
            {speakEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            {speakEnabled ? 'Voice On' : 'Muted'}
          </button>

          <div
            role="group"
            aria-label="Voice language"
            className="flex items-center gap-1 rounded-lg bg-[#E9F2EC] p-1 dark:bg-[#233E44]"
          >
            {(['Hindi', 'Hinglish', 'English'] as PreferredLanguage[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  language === lang
                    ? 'bg-[#2A484E] text-white'
                    : 'text-[#4F686E] hover:text-[#1A3338] dark:text-[#B4D1C2]'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace (Matches PDF Page 5) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Interactive Mic & Command Card */}
        <section className="flex flex-col items-center rounded-2xl border border-[#E6ECE9] bg-white p-6 lg:col-span-7 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="text-xs font-semibold text-[#366E6A] dark:text-[#BCE3D0]">
            {isListening
              ? 'Listening...'
              : isProcessing
                ? 'Understanding & verifying with database...'
                : 'Ready to listen'}
          </div>

          <button
            type="button"
            onClick={toggleMicrophone}
            aria-label={isListening ? 'Stop listening' : 'Tap microphone to speak'}
            className={`mt-6 flex h-28 w-28 items-center justify-center rounded-full transition-all cursor-pointer ${
              isListening
                ? 'bg-[#2A484E] text-[#BCE3D0] ring-12 ring-[#BCE3D0]/40 scale-105'
                : 'bg-[#366E6A] text-white ring-8 ring-[#E9F5EE] hover:bg-[#2A484E] dark:ring-[#2E5259]'
            }`}
          >
            {isListening ? <MicOff className="h-10 w-10" /> : <Mic className="h-10 w-10" />}
          </button>

          <p className="mt-4 text-sm text-[#546E74] dark:text-[#9EC4B2]">
            {isListening ? 'Boliye, main sun raha hoon...' : 'Ready to listen. Tap the mic.'}
          </p>

          {/* YOU SAID card */}
          <div className="mt-6 w-full rounded-xl border border-[#E6ECE9] bg-[#F9FAF8] p-4 dark:border-[#35565D] dark:bg-[#1B3136]">
            <div className="text-[11px] font-semibold text-[#607A80] dark:text-[#9EC4B2]">
              You said
            </div>
            <div className="mt-1 text-base font-semibold text-[#1A3338] dark:text-[#DDEFE3]">
              {lastSpoken}
            </div>
          </div>

          {/* DUKAANMITRA reply card */}
          <div className="mt-3 w-full rounded-xl bg-[#2A484E] p-4 text-white">
            <div className="text-[11px] font-semibold text-[#BCE3D0]">DukaanMitra</div>
            <div className="mt-1 text-sm font-medium leading-relaxed text-white">
              {assistantReply}
            </div>

            {pendingConfirm && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/15 pt-3">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() =>
                    executeCommand(pendingConfirm.text, {
                      confirmed: true,
                      idempotencyKey: pendingConfirm.idempotencyKey,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#BCE3D0] px-4 py-2 text-xs font-bold text-[#1A3338] hover:bg-[#A6D7BE] cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Confirm &amp; Execute
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingConfirm(null);
                    setAssistantReply('Action cancelled. Koi change nahi kiya gaya.');
                  }}
                  className="rounded-lg bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-3 w-full rounded-lg border border-[#F2C6C2] bg-[#FDECEB] px-3.5 py-2.5 text-xs text-[#A62B1E]"
            >
              {errorMsg}
            </div>
          )}

          {/* Text fallback input */}
          <form onSubmit={handleSubmit} className="mt-4 flex w-full gap-2">
            <label htmlFor="voice-text-input" className="sr-only">
              Type a voice command
            </label>
            <input
              id="voice-text-input"
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder='Ya yahan type karo: "Amit ne 300 udhaar liye"'
              className="flex-1 rounded-xl border border-[#D4E0DA] bg-white px-4 py-2.5 text-sm text-[#1A3338] focus:border-[#2A484E] focus:outline-none dark:border-[#3A5D64] dark:bg-[#1B3136] dark:text-[#DDEFE3]"
            />
            <button
              type="submit"
              disabled={isProcessing || !inputText.trim()}
              aria-label="Send command"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#366E6A] text-white transition-colors hover:bg-[#2A484E] disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>

          {/* Quick clickable sample commands */}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {SAMPLE_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={isProcessing}
                onClick={() => executeCommand(item.text)}
                className="rounded-lg border border-[#DCE6E1] bg-[#F9FAF8] px-3 py-1.5 text-xs font-medium text-[#2A484E] transition-colors hover:bg-[#E9F5EE] cursor-pointer dark:border-[#35565D] dark:bg-[#1B3136] dark:text-[#BCE3D0]"
              >
                {item.label}
              </button>
            ))}
          </div>

          <p className="mt-4 text-center text-xs text-[#6B858B] dark:text-[#8FB7A5]">
            AI extracts intent via Gemini on the server; only allowlisted database operations run.
          </p>
        </section>

        {/* Right Conversation History Panel */}
        <section className="rounded-2xl border border-[#E6ECE9] bg-white p-5 lg:col-span-5 dark:border-[#35565D] dark:bg-[#233E44]">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1A3338] dark:text-[#DDEFE3]">
              Conversation history
            </h2>
            <span className="text-xs text-[#607A80] dark:text-[#9EC4B2]">
              {history.length} logged
            </span>
          </div>

          <div className="mt-4 max-h-[540px] space-y-4 overflow-y-auto pr-1">
            {history.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#607A80]">
                No voice commands recorded yet. Try speaking or typing a command!
              </p>
            ) : (
              history.map((item) => {
                const replyText =
                  typeof item.execution_result?.reply === 'string'
                    ? item.execution_result.reply
                    : item.error_message || 'Processed';
                const statusColor =
                  item.execution_status === 'executed'
                    ? 'text-[#1E7E5A] dark:text-[#8EE0B9]'
                    : item.execution_status === 'clarification_needed' ||
                        item.execution_status === 'confirmation_required'
                      ? 'text-[#A15C07] dark:text-[#F4C982]'
                      : item.execution_status === 'duplicate'
                        ? 'text-[#24608B] dark:text-[#93C8EB]'
                        : 'text-[#C23B2B] dark:text-[#F4A69D]';

                return (
                  <div key={item.id} className="space-y-2">
                    <div className="ml-auto max-w-[85%] rounded-xl bg-[#E3F3E9] px-3.5 py-2 text-xs font-medium text-[#1A3338] dark:bg-[#2F535A] dark:text-[#DDEFE3]">
                      {item.original_text}
                    </div>
                    <div className="max-w-[92%] rounded-xl bg-[#2A484E] px-3.5 py-2.5 text-xs leading-relaxed text-white">
                      {replyText}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-[#6B858B] dark:text-[#9EC4B2]">
                      <span>{formatDateTime(item.created_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold capitalize ${statusColor}`}>
                        {item.execution_status.replace(/_/g, ' ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.interpreted_intent}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
