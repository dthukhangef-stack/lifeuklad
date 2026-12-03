import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2, Upload, Save, X } from 'lucide-react';
import { learningApi } from '../../learningApi';
import { LearnAudioNote } from '../../learningTypes';
import { convertBlobToWav16k } from '../../audioUtils';
import { fmtDateTime } from '../biohacking/shared';

type PendingAudio = { blob: Blob; filename: string };

export function LearnAudioView({ topicId, notify }: { topicId: string; notify: (m: string) => void }) {
  const [notes, setNotes] = useState<LearnAudioNote[]>([]);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [pendingAudio, setPendingAudio] = useState<PendingAudio | null>(null);
  const [draftMessage, setDraftMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [localAudioUrls, setLocalAudioUrls] = useState<Record<string, string>>({});

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<any>(null);
  const liveTranscriptRef = useRef('');

  const load = () => learningApi.listAudio({ topic_id: topicId }).then((result) => setNotes(result.audio_notes));
  useEffect(() => { void load(); }, [topicId]);
  useEffect(() => () => stopAll(), []);

  useEffect(() => {
    const urls: Record<string, string> = {};
    for (const note of notes) {
      if (!note.audio_url && note.audio_blob instanceof Blob) {
        urls[note.id] = URL.createObjectURL(note.audio_blob);
      }
    }
    setLocalAudioUrls(urls);
    return () => Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
  }, [notes]);

  const stopAll = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop(); } catch {}
    }
  };

  const startRecording = async () => {
    if (pendingAudio) {
      notify('Сначала сохраните или сбросьте готовую запись.');
      return;
    }
    setMicError(null);
    setDraftMessage('');
    setTranscript('');
    liveTranscriptRef.current = '';
    setTitle('');
    setComment('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      mr.ondataavailable = (event) => { if (event.data.size > 0) chunksRef.current.push(event.data); };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        stream.getTracks().forEach((track) => track.stop());
        const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
        setPendingAudio({ blob, filename: `thought.${ext}` });
        setRecording(false);
        setDraftMessage('Запись готова. Проверьте расшифровку, добавьте название и комментарий, затем сохраните.');
        if (timerRef.current !== null) window.clearInterval(timerRef.current);
        timerRef.current = null;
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
            const text = event.results[i][0].transcript;
            if (event.results[i].isFinal) finalTranscript += `${text} `;
            else interim += text;
          }
          const combined = (finalTranscript + interim).trim();
          liveTranscriptRef.current = combined;
          setTranscript(combined);
        };
        try { rec.start(); recognitionRef.current = rec; } catch {}
      } else {
        setDraftMessage('Речь не расшифровывается автоматически в этом браузере — после записи можно ввести её вручную.');
      }

      mr.start(250);
      setRecording(true);
      setElapsed(0);
      timerRef.current = window.setInterval(() => setElapsed((seconds) => seconds + 1), 1000);
    } catch {
      setMicError('Микрофон недоступен — введите мысль текстом ниже или выберите аудиофайл.');
    }
  };

  const stopRecording = () => {
    setRecording(false);
    stopAll();
  };

  const clearDraft = () => {
    setPendingAudio(null);
    setTitle('');
    setTranscript('');
    setComment('');
    liveTranscriptRef.current = '';
    setElapsed(0);
    setDraftMessage('');
    setMicError(null);
  };

  const saveNote = async () => {
    const speech = (liveTranscriptRef.current || transcript).trim();
    const noteComment = comment.trim();
    const fallbackTitle = (speech || noteComment || 'Аудиомысль').replace(/\s+/g, ' ').slice(0, 72);
    const noteTitle = title.trim() || fallbackTitle;
    if (!pendingAudio && !speech && !noteComment && !title.trim()) return;

    setSaving(true);
    setDraftMessage('');
    try {
      const serverMode = await learningApi.ensureServerMode();
      const payload = {
        topic_id: topicId,
        title: noteTitle,
        transcript: speech,
        comment: noteComment,
      };
      if (pendingAudio && serverMode) {
        let audioBlob = pendingAudio.blob;
        let filename = pendingAudio.filename;
        try {
          const converted = await convertBlobToWav16k(audioBlob);
          audioBlob = converted.wavBlob;
          filename = 'thought.wav';
        } catch {}
        await learningApi.createAudioNote({
          audioBlob,
          filename,
          topicId,
          title: noteTitle,
          comment: noteComment,
        });
      } else if (pendingAudio) {
        await learningApi.createAudioNoteOffline({ ...payload, audioBlob: pendingAudio.blob, duration_sec: elapsed });
      } else {
        await learningApi.createAudioTextNote(payload);
      }
      notify('Аудиомысль сохранена');
      clearDraft();
      await load();
    } catch (error: any) {
      notify(error.message || 'Не удалось сохранить аудиомысль');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (pendingAudio) {
      notify('Сначала сохраните или сбросьте готовую запись.');
      return;
    }
    setPendingAudio({ blob: file, filename: file.name });
    setElapsed(0);
    setDraftMessage('Файл добавлен. Дайте записи название, добавьте комментарий и сохраните.');
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить аудиомысль?')) return;
    await learningApi.deleteAudio(id);
    notify('Аудиомысль удалена');
    void load();
  };

  const fmtTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const canSave = !!(pendingAudio || transcript.trim() || comment.trim() || title.trim());

  return (
    <div className="h-full min-h-0 flex flex-col lg:flex-row gap-5 overflow-hidden">
      <div className="lg:w-96 max-h-[48vh] lg:max-h-none shrink-0 flex flex-col gap-3 overflow-y-auto pr-1">
        <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] space-y-3">
          <div>
            <div className="text-sm font-semibold text-white">Новая аудиомысль</div>
            <p className="mt-1 text-[11px] text-[#9aa3b2]">Запишите голос, назовите мысль и добавьте текстовый комментарий.</p>
          </div>
          <label className="block text-[11px] font-semibold text-[#9aa3b2]">
            Название
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              placeholder="Например: Идея для следующего занятия"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0e1116] px-3 py-2.5 text-sm text-white placeholder-[#5a6273] focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
            />
          </label>
          <div className="flex items-center gap-2">
            {!recording ? (
              <button type="button" onClick={() => void startRecording()} disabled={saving || !!pendingAudio} className="flex items-center gap-2 px-4 py-2 rounded-full bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white text-sm font-medium shadow-lg transition">
                <Mic className="w-4 h-4" /> Начать запись
              </button>
            ) : (
              <button type="button" onClick={stopRecording} className="flex items-center gap-2 px-4 py-2 rounded-full bg-white text-[#11141a] text-sm font-semibold animate-pulse transition">
                <Square className="w-3.5 h-3.5 fill-current" /> Стоп · {fmtTime(elapsed)}
              </button>
            )}
            <label className={`cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1c212b] hover:bg-[#252c39] text-xs text-[#cfd6e2] border border-white/10 ${pendingAudio || recording ? 'opacity-50 pointer-events-none' : ''}`}>
              <Upload className="w-3.5 h-3.5" /> Аудиофайл
              <input type="file" accept="audio/*" onChange={handleFileUpload} className="hidden" disabled={!!pendingAudio || recording || saving} />
            </label>
          </div>
          {micError && <p role="alert" className="text-[11.5px] text-amber-300/90">{micError}</p>}
          <label className="block text-[11px] font-semibold text-[#9aa3b2]">
            Расшифровка голоса
            <textarea
              rows={4}
              value={transcript}
              onChange={(event) => { setTranscript(event.target.value); liveTranscriptRef.current = event.target.value; }}
              placeholder="Расшифровка появится здесь. Её можно поправить или ввести вручную…"
              className="mt-1.5 w-full resize-y rounded-xl border border-white/10 bg-[#0e1116] p-3 text-xs leading-relaxed text-white placeholder-[#5a6273] focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
            />
          </label>
          <label className="block text-[11px] font-semibold text-[#9aa3b2]">
            Комментарий к мысли
            <textarea
              rows={3}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Что это значит, почему важно или какой следующий шаг?"
              className="mt-1.5 w-full resize-y rounded-xl border border-white/10 bg-[#0e1116] p-3 text-xs leading-relaxed text-white placeholder-[#5a6273] focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
            />
          </label>
          {draftMessage && <p role="status" className="text-[11px] leading-relaxed text-emerald-300">{draftMessage}</p>}
          <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
            <button type="button" disabled={!canSave || saving} onClick={() => void saveNote()} className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#9ad1c9] px-3 py-2.5 text-xs font-bold text-[#06110c] hover:brightness-110 disabled:opacity-40">
              <Save className="w-3.5 h-3.5" />{saving ? 'Сохраняю…' : 'Сохранить мысль'}
            </button>
            {(pendingAudio || transcript || title || comment) && <button type="button" onClick={clearDraft} disabled={saving || recording} className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2.5 text-xs text-[#cfd6e2] hover:bg-white/5 disabled:opacity-50"><X className="h-3.5 w-3.5" />Сбросить</button>}
          </div>
        </div>
      </div>

      <div className="flex-1 min-w-0 min-h-0 overflow-y-auto space-y-3">
        {notes.length === 0 ? (
          <div className="text-center py-16 text-[#6b7383] text-sm">Пока нет аудиомыслей по этой теме.</div>
        ) : (
          notes.map((note) => (
            <article key={note.id} className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 group relative">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-[#767f91]">
                    <span>{fmtDateTime(note.created_at)}</span>
                    {note.duration_sec > 0 && <span>· {Math.round(note.duration_sec)} сек</span>}
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-white">{note.title || 'Аудиомысль'}</h3>
                </div>
                <button type="button" onClick={() => void remove(note.id)} aria-label={`Удалить аудиомысль: ${note.title || 'без названия'}`} className="p-1.5 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400 shrink-0">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {(note.audio_url || localAudioUrls[note.id]) && <audio controls src={note.audio_url || localAudioUrls[note.id]} className="w-full h-9 mt-3" />}
              {note.transcript && (
                <div className="mt-3 rounded-xl border border-white/10 bg-black/10 p-3">
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[#7e8796]">Расшифровка</div>
                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#dfe4ee]">{note.transcript}</div>
                </div>
              )}
              {note.comment && (
                <div className="mt-2 rounded-xl border border-emerald-500/15 bg-emerald-500/[0.06] p-3">
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700">Комментарий</div>
                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#cfd6e2]">{note.comment}</div>
                </div>
              )}
              {!note.title && !note.transcript && !note.comment && !note.audio_url && !localAudioUrls[note.id] && <div className="mt-2 text-xs italic text-[#6b7383]">Пустая запись</div>}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
