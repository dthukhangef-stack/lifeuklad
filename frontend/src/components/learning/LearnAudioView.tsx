import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2, Upload } from 'lucide-react';
import { learningApi } from '../../learningApi';
import { LearnAudioNote } from '../../learningTypes';
import { convertBlobToWav16k } from '../../audioUtils';
import { fmtDateTime } from '../biohacking/shared';

export function LearnAudioView({ topicId, notify }: { topicId: string; notify: (m: string) => void }) {
  const [notes, setNotes] = useState<LearnAudioNote[]>([]);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [saving, setSaving] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const serverMode = learningApi.isServerMode();

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<any>(null);
  const liveTranscriptRef = useRef('');

  const load = () => learningApi.listAudio({ topic_id: topicId }).then((r) => setNotes(r.audio_notes));
  useEffect(() => { load(); }, [topicId]);
  useEffect(() => () => stopAll(), []);

  const stopAll = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const startRecording = async () => {
    setMicError(null);
    setTranscript('');
    liveTranscriptRef.current = '';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      mr.ondataavailable = (ev) => { if (ev.data.size > 0) chunksRef.current.push(ev.data); };
      mr.onstop = async () => {
        const rawBlob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        stream.getTracks().forEach((t) => t.stop());
        await finishRecording(rawBlob);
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
        try { rec.start(); recognitionRef.current = rec; } catch {}
      }

      mr.start(250);
      setRecording(true);
      setElapsed(0);
      timerRef.current = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    } catch {
      setMicError('Микрофон недоступен — введите мысль текстом ниже или загрузите аудиофайл.');
    }
  };

  const stopRecording = () => {
    setRecording(false);
    stopAll();
  };

  const finishRecording = async (blob: Blob) => {
    setSaving(true);
    try {
      if (serverMode) {
        let sendBlob = blob;
        let fname = 'thought.webm';
        try {
          const conv = await convertBlobToWav16k(blob);
          sendBlob = conv.wavBlob;
          fname = 'thought.wav';
        } catch {}
        const created = await learningApi.createAudioNote({ audioBlob: sendBlob, filename: fname, topicId });
        notify(created.transcript ? 'Мысль записана и расшифрована' : 'Аудио сохранено (расшифровка недоступна)');
      } else {
        const text = (liveTranscriptRef.current || transcript).trim();
        if (!text) {
          notify('Офлайн-режим: распознанный текст пуст — введите мысль текстом ниже.');
        } else {
          await learningApi.createAudioNoteOffline({ topic_id: topicId, transcript: text });
          notify('Мысль записана (офлайн, текстом)');
        }
      }
      setTranscript('');
      load();
    } catch (e: any) {
      notify(e.message || 'Не удалось сохранить аудиомысль');
    } finally {
      setSaving(false);
    }
  };

  const saveTextOnly = async () => {
    const text = transcript.trim();
    if (!text) return;
    setSaving(true);
    try {
      await learningApi.createAudioNoteOffline({ topic_id: topicId, transcript: text });
      notify('Мысль записана текстом');
      setTranscript('');
      load();
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await finishRecording(file);
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить аудиомысль?')) return;
    await learningApi.deleteAudio(id);
    notify('Удалено');
    load();
  };

  const fmtTime = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="h-full flex flex-col lg:flex-row gap-5 overflow-hidden">
      <div className="lg:w-80 shrink-0 flex flex-col gap-3">
        <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] space-y-3">
          <div className="text-sm font-semibold text-white">Записать мысль</div>
          <div className="flex items-center gap-2">
            {!recording ? (
              <button onClick={startRecording} className="flex items-center gap-2 px-4 py-2 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-sm font-medium shadow-lg transition">
                <Mic className="w-4 h-4" /> Начать запись
              </button>
            ) : (
              <button onClick={stopRecording} className="flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#11141a] text-sm font-semibold animate-pulse transition">
                <Square className="w-3.5 h-3.5 fill-current" /> Стоп · {fmtTime(elapsed)}
              </button>
            )}
            <label className="cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1c212b] hover:bg-[#252c39] text-xs text-[#cfd6e2] border border-white/10">
              <Upload className="w-3.5 h-3.5" /> Файл
              <input type="file" accept="audio/*" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
          {micError && <p className="text-[11.5px] text-amber-300/90">{micError}</p>}
          <textarea
            rows={3}
            value={transcript}
            onChange={(e) => { setTranscript(e.target.value); liveTranscriptRef.current = e.target.value; }}
            placeholder={serverMode ? 'Расшифровка появится автоматически после записи (или введите мысль текстом)…' : 'Офлайн-режим: напиши мысль текстом…'}
            className="w-full bg-[#0e1116] border border-white/10 rounded-xl p-2.5 text-xs text-white placeholder-[#5a6273] focus:outline-none"
          />
          {!serverMode && (
            <button disabled={saving || !transcript.trim()} onClick={saveTextOnly} className="w-full py-2 rounded-xl bg-[#9ad1c9] disabled:opacity-40 text-[#06110c] text-xs font-semibold">
              Сохранить текстом
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0 overflow-y-auto space-y-2">
        {notes.length === 0 ? (
          <div className="text-center py-16 text-[#6b7383] text-sm">Пока нет аудиомыслей по этой теме.</div>
        ) : (
          notes.map((n) => (
            <div key={n.id} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 group relative">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-[10.5px] text-[#767f91] mb-1">{fmtDateTime(n.created_at)} {n.duration_sec > 0 && `· ${Math.round(n.duration_sec)} сек`}</div>
                  {n.audio_url && <audio controls src={n.audio_url} className="w-full h-8 mb-1.5" />}
                  <div className="text-sm text-[#dfe4ee] whitespace-pre-wrap">{n.transcript || <span className="text-[#6b7383] italic">без расшифровки</span>}</div>
                </div>
                <button onClick={() => remove(n.id)} className="p-1 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400 opacity-0 group-hover:opacity-100 transition shrink-0">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
