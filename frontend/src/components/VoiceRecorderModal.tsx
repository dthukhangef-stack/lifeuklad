import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Upload, X, Check, Sparkles, Cpu } from 'lucide-react';
import { api } from '../api';
import { convertBlobToWav16k } from '../audioUtils';
import { Highlight } from '../types';

interface VoiceRecorderModalProps {
  linkedHighlight?: Highlight | null;
  paraIndex: number;
  onClose: () => void;
  onSave: (opts: {
    audioBlob: Blob | null;
    filename: string;
    transcript: string;
    durationSec: number;
    highlightId?: string | null;
    paraIndex: number;
  }) => Promise<void>;
}

export const VoiceRecorderModal: React.FC<VoiceRecorderModalProps> = ({
  linkedHighlight,
  paraIndex,
  onClose,
  onSave,
}) => {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioFilename, setAudioFilename] = useState('reflection.webm');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [transcript, setTranscript] = useState('');
  const [saving, setSaving] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [whisperEngineLabel, setWhisperEngineLabel] = useState<string | null>(null);
  const [whisperAvailable, setWhisperAvailable] = useState(false);
  const [whisperModel, setWhisperModel] = useState('base');
  const [micError, setMicError] = useState<string | null>(null);
  const [level, setLevel] = useState(12);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<any>(null);
  const animRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const liveTranscriptRef = useRef('');

  useEffect(() => {
    api
      .getWhisperStatus()
      .then((st) => {
        setWhisperAvailable(st.installed);
        if (st.model_size) setWhisperModel(st.model_size);
      })
      .catch(() => {});

    return () => {
      stopAll();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, []);

  const stopAll = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (animRef.current) cancelAnimationFrame(animRef.current);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  const runWhisperTranscribe = async (blob: Blob, fname: string) => {
    if (!api.isServerMode()) return;
    setTranscribing(true);
    setMicError(null);
    try {
      let sendBlob = blob;
      let sendName = fname;
      try {
        const conv = await convertBlobToWav16k(blob);
        sendBlob = conv.wavBlob;
        sendName = fname.replace(/\.[^.]+$/, '') + '.wav';
        if (conv.durationSec > 0) {
          setElapsed(Math.max(1, Math.round(conv.durationSec)));
        }
      } catch {}

      const res = await api.transcribeAudioBlob(sendBlob, sendName, whisperModel);
      if (res.transcript) {
        setTranscript(res.transcript);
        liveTranscriptRef.current = res.transcript;
      }
      if (res.duration_sec > 0) {
        setElapsed(Math.max(1, Math.round(res.duration_sec)));
      }
      setWhisperEngineLabel(res.engine);
    } catch (err: any) {
      setMicError(`Расшифровка: ${err.message || 'не удалось расшифровать аудио'}`);
    } finally {
      setTranscribing(false);
    }
  };

  const startRecording = async () => {
    setMicError(null);
    setWhisperEngineLabel(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;

      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        const rawBlob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        stream.getTracks().forEach((t) => t.stop());

        let finalBlob = rawBlob;
        let finalName = 'reflection.webm';
        try {
          const conv = await convertBlobToWav16k(rawBlob);
          finalBlob = conv.wavBlob;
          finalName = 'reflection.wav';
        } catch {}

        setAudioBlob(finalBlob);
        setAudioFilename(finalName);
        setPreviewUrl(URL.createObjectURL(finalBlob));

        if (whisperAvailable && !liveTranscriptRef.current.trim()) {
          runWhisperTranscribe(finalBlob, finalName);
        }
      };

      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const updateMeter = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setLevel(Math.min(100, Math.max(8, Math.round(avg * 1.4))));
        animRef.current = requestAnimationFrame(updateMeter);
      };
      updateMeter();

      // Browser Web Speech API live preview while speaking (optional instant draft)
      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        const rec = new SpeechRec();
        rec.lang = 'ru-RU';
        rec.continuous = true;
        rec.interimResults = true;
        let finalTranscript = transcript ? transcript + ' ' : '';
        rec.onresult = (event: any) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const txt = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              finalTranscript += txt + ' ';
            } else {
              interim += txt;
            }
          }
          const combined = (finalTranscript + interim).trim();
          liveTranscriptRef.current = combined;
          setTranscript(combined);
        };
        try {
          rec.start();
          recognitionRef.current = rec;
        } catch {}
      }

      mr.start(250);
      setRecording(true);
      setElapsed(0);
      timerRef.current = window.setInterval(() => {
        setElapsed((s) => s + 1);
      }, 1000);
    } catch {
      setMicError(
        'Микрофон недоступен в браузере — загрузите любой аудиофайл (.mp3, .m4a, .ogg, .wav) для локальной расшифровки через faster-whisper или введите текст.'
      );
    }
  };

  const stopRecording = () => {
    setRecording(false);
    stopAll();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    let storeBlob: Blob = file;
    let storeName = file.name;
    try {
      const conv = await convertBlobToWav16k(file);
      storeBlob = conv.wavBlob;
      storeName = file.name.replace(/\.[^.]+$/, '') + '.wav';
      if (conv.durationSec > 0) setElapsed(Math.max(1, Math.round(conv.durationSec)));
    } catch {
      setElapsed(10);
    }
    setAudioBlob(storeBlob);
    setAudioFilename(storeName);
    setPreviewUrl(URL.createObjectURL(storeBlob));
    if (whisperAvailable) {
      await runWhisperTranscribe(storeBlob, storeName);
    }
  };

  const handleModelChange = (newModel: string) => {
    setWhisperModel(newModel);
    api.saveWhisperSettings(newModel, 'ru').catch(() => {});
  };

  const handleSave = async () => {
    if (!audioBlob && !transcript.trim()) return;
    setSaving(true);
    try {
      await onSave({
        audioBlob,
        filename: audioFilename,
        transcript: transcript.trim(),
        durationSec: Math.max(1, elapsed),
        highlightId: linkedHighlight?.id || null,
        paraIndex: linkedHighlight ? linkedHighlight.para_index : paraIndex,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const fmtTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#171b22] border border-white/10 rounded-2xl p-6 shadow-2xl space-y-4 text-[#e6e9ef]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Записать аудиозаметку</h3>
            <p className="text-xs text-[#8a93a2] mt-0.5">
              Сохраняется с локальной расшифровкой и доступна ИИ-агенту
            </p>
          </div>
          <button onClick={onClose} className="p-1 text-[#8a93a2] hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Local faster-whisper status bar */}
        {whisperAvailable && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#11151d] border border-[#9ec0db]/20 text-[11.5px]">
            <div className="flex items-center gap-1.5 text-[#9ec0db] font-medium">
              <Cpu className="w-3.5 h-3.5" />
              <span>Локальный faster-whisper · офлайн</span>
            </div>
            <select
              value={whisperModel}
              onChange={(e) => handleModelChange(e.target.value)}
              title="Размер локальной модели Whisper на вашем ПК"
              className="bg-[#191f2b] border border-white/10 rounded-lg px-2 py-0.5 text-[11px] text-[#dfe5f0] focus:outline-none"
            >
              <option value="tiny">tiny (~75 МБ)</option>
              <option value="base">base (~145 МБ)</option>
              <option value="small">small (~465 МБ)</option>
            </select>
          </div>
        )}

        {linkedHighlight && (
          <div className="bg-[#11141a] border border-white/[0.07] rounded-xl p-3 text-xs text-[#b8c1d1]">
            <div className="text-[11px] text-[#9ec0db] mb-1 font-mono">
              Цитата #{linkedHighlight.id}
            </div>
            <div className="line-clamp-2 italic">«{linkedHighlight.selected_text}»</div>
          </div>
        )}

        {/* Recorder controls */}
        <div className="bg-[#11141a] border border-white/[0.08] rounded-xl p-4 flex flex-col items-center gap-3">
          <div className="flex items-center gap-3 flex-wrap justify-center">
            {!recording ? (
              <button
                type="button"
                onClick={startRecording}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-sm font-medium shadow-lg transition"
              >
                <Mic className="w-4 h-4" />
                {audioBlob ? 'Перезаписать' : 'Начать запись'}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#11141a] text-sm font-semibold animate-pulse transition"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Остановить · {fmtTime(elapsed)}
              </button>
            )}

            <label className="cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1c212b] hover:bg-[#252c39] text-xs text-[#cfd6e2] border border-white/10">
              <Upload className="w-3.5 h-3.5" />
              Аудиофайл
              <input type="file" accept="audio/*" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          {recording && (
            <div className="w-full flex items-center gap-1 justify-center h-6">
              {Array.from({ length: 18 }).map((_, idx) => {
                const h = Math.max(4, Math.min(24, ((level * ((idx % 5) + 2)) / 18) | 0));
                return (
                  <span
                    key={idx}
                    style={{ height: `${h}px` }}
                    className="w-1 bg-rose-400 rounded-full transition-all duration-75"
                  />
                );
              })}
            </div>
          )}

          {previewUrl && !recording && (
            <div className="w-full space-y-2">
              <audio controls src={previewUrl} className="w-full h-9" />
              {whisperAvailable && audioBlob && (
                <button
                  type="button"
                  disabled={transcribing}
                  onClick={() => runWhisperTranscribe(audioBlob, audioFilename)}
                  className="w-full py-1.5 px-3 rounded-lg bg-[#1b2230] hover:bg-[#232c3d] border border-[#9ec0db]/25 text-xs text-[#9ec0db] font-medium flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {transcribing
                    ? `Расшифровка через Whisper (${whisperModel})...`
                    : 'Точная расшифровка через локальный Whisper'}
                </button>
              )}
            </div>
          )}

          {micError && <p className="text-[11.5px] text-amber-300/90 text-center">{micError}</p>}
        </div>

        {/* Live / Whisper / editable transcript */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs text-[#9aa3b2]">
              {transcribing ? 'Идёт локальная расшифровка аудио...' : 'Расшифровка размышления'}
            </label>
            {whisperEngineLabel && (
              <span className="text-[10.5px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                ✓ {whisperEngineLabel}
              </span>
            )}
          </div>
          <textarea
            rows={4}
            value={transcript}
            onChange={(e) => {
              setTranscript(e.target.value);
              liveTranscriptRef.current = e.target.value;
            }}
            placeholder={
              whisperAvailable
                ? 'Запишите голос или загрузите файл — faster-whisper расшифрует речь автоматически на вашем ПК...'
                : 'Порассуждайте вслух или запишите мысль, задачу для агента или аналогию с кейсом клиента...'
            }
            className="w-full bg-[#11141a] border border-white/10 rounded-xl p-3 text-sm text-white placeholder-[#636c7a] focus:outline-none focus:border-[#9ec0db]"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-[#cfd6e2]"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={saving || transcribing || (!audioBlob && !transcript.trim())}
            onClick={handleSave}
            className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#9ec0db] hover:bg-[#b1d2ec] disabled:opacity-40 text-[#0e131a] font-semibold text-sm transition"
          >
            <Check className="w-4 h-4" />
            {saving ? 'Сохранение...' : 'Сохранить заметку'}
          </button>
        </div>
      </div>
    </div>
  );
};
