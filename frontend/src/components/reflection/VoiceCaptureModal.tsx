import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Check } from 'lucide-react';
import { convertBlobToWav16k } from '../../audioUtils';
import { reflectionApi } from '../../reflectionApi';
import { ReflCategory, ReflEntry, ReflMeta } from '../../reflectionTypes';
import { Modal } from '../biohacking/shared';

export function VoiceCaptureModal({
  meta,
  defaultCategory,
  onClose,
  onCreated,
  notify,
}: {
  meta: ReflMeta;
  defaultCategory?: ReflCategory;
  onClose: () => void;
  onCreated: (entry: ReflEntry) => void;
  notify: (msg: string) => void;
}) {
  const [category, setCategory] = useState<ReflCategory>(defaultCategory || 'note');
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [saving, setSaving] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<any>(null);
  const liveTranscriptRef = useRef('');
  const serverMode = reflectionApi.isServerMode();

  useEffect(() => {
    return () => stopAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopAll = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const startRecording = async () => {
    setMicError(null);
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
        setAudioBlob(rawBlob);
      };

      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        const rec = new SpeechRec();
        rec.lang = 'ru-RU';
        rec.continuous = true;
        rec.interimResults = true;
        let finalTranscript = '';
        rec.onresult = (event: any) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const txt = event.results[i][0].transcript;
            if (event.results[i].isFinal) finalTranscript += txt + ' ';
            else interim += txt;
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
      timerRef.current = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    } catch {
      setMicError('Микрофон недоступен в этом браузере.');
    }
  };

  const stopRecording = () => {
    setRecording(false);
    stopAll();
  };

  const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  const save = async () => {
    setSaving(true);
    try {
      if (serverMode && audioBlob) {
        setTranscribing(true);
        let sendBlob = audioBlob;
        let fname = 'reflection.webm';
        try {
          const conv = await convertBlobToWav16k(audioBlob);
          sendBlob = conv.wavBlob;
          fname = 'reflection.wav';
        } catch {}
        const entry = await reflectionApi.createVoiceEntry({ audioBlob: sendBlob, filename: fname, category });
        setTranscribing(false);
        onCreated(entry);
        notify('Мысль записана и расшифрована');
      } else {
        const text = transcript.trim();
        if (!text) {
          notify('Не удалось распознать речь — скажите ещё раз или введите текст вручную.');
          setSaving(false);
          return;
        }
        const entry = await reflectionApi.createEntry({ category, content: text });
        onCreated(entry);
        notify('Мысль записана');
      }
      onClose();
    } catch (err: any) {
      notify(`Ошибка: ${err.message || 'не удалось сохранить'}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Записать мысль голосом" onClose={onClose}>
      <div className="flex flex-wrap gap-1.5 mb-4">
        {meta.categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition flex items-center gap-1.5 ${
              category === c.id ? 'bg-white/[0.12] border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:text-white'
            }`}
          >
            <span>{c.icon}</span>
            {c.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col items-center gap-3 py-4">
        <button
          onClick={recording ? stopRecording : startRecording}
          className={`w-16 h-16 rounded-full flex items-center justify-center transition ${
            recording ? 'bg-red-500/20 border-2 border-red-400 animate-pulse' : 'bg-[#b58cda]/15 border-2 border-[#b58cda]/50 hover:bg-[#b58cda]/25'
          }`}
        >
          {recording ? <Square className="w-6 h-6 text-red-300" /> : <Mic className="w-7 h-7 text-[#b58cda]" />}
        </button>
        <div className="text-sm text-[#9aa3b2]">{recording ? `Запись… ${fmtTime(elapsed)}` : audioBlob ? `Записано: ${fmtTime(elapsed)}` : 'Нажмите, чтобы начать говорить'}</div>
        {micError && <div className="text-xs text-red-300">{micError}</div>}
      </div>

      {transcript && (
        <div className="mb-3 p-3 rounded-lg bg-[#0e1116] border border-white/10 text-sm text-[#c3cad8] max-h-32 overflow-y-auto">
          {transcript}
        </div>
      )}
      {!serverMode && (
        <div className="text-[11px] text-[#6c7687] mb-3">
          Офлайн-режим: речь распознаётся браузером (Chrome/Edge) вживую, аудиофайл не сохраняется — только текст.
        </div>
      )}

      <div className="flex justify-end gap-2 mt-2">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-[#9aa3b2] hover:text-white">
          Отмена
        </button>
        <button
          onClick={save}
          disabled={saving || recording || (!audioBlob && !transcript.trim())}
          className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#b58cda] text-[#140c1d] hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5"
        >
          <Check className="w-4 h-4" />
          {transcribing ? 'Расшифровываю…' : saving ? 'Сохраняю…' : 'Сохранить'}
        </button>
      </div>
    </Modal>
  );
}
