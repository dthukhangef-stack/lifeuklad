import { OFFLINE_SEED } from './offlineSeed';
import {
  AudioNote,
  Book,
  Chapter,
  Flashcard,
  Highlight,
  Paragraph,
  ReadingStats,
  VoiceOption,
} from './types';

interface OfflineState {
  books: Book[];
  chapters: Chapter[];
  paragraphs: (Paragraph & { book_id: string })[];
  highlights: Highlight[];
  cards: Flashcard[];
  audio_notes: AudioNote[];
  stats: ReadingStats;
  agent_settings: { api_key: string; base_url: string; model: string };
  agent_messages: Record<string, { id: number; role: string; content: string; created_at: string }[]>;
}

const DB_NAME = 'chitalka_client_brain_db';
const STORE_NAME = 'app_state';
const STATE_KEY = 'v1';

let memState: OfflineState | null = null;

function uid(prefix = ''): string {
  const hex = Math.random().toString(16).slice(2, 10).padEnd(8, '0');
  return prefix ? `${prefix}_${hex.slice(0, 6)}` : hex;
}

const SEED_DEFAULT_FOOTNOTES: Record<string, Record<string, string>> = {
  omuty_hollis: {
    '1': 'К. Г. Юнг называл индивидуацией процесс становления целостной личности, в ходе которого сознательное Эго вступает в живую связь с Самостью (Собр. соч., т. 9).',
    '2': 'Блез Паскаль, «Мысли» (фр. 206): «Вечное безмолвие этих бесконечных пространств ужасает меня».',
    '84': 'Дитрих Бонхёффер, «Следование Христу» (Nachfolge, 1937). Под «дешёвой благодатью» Бонхёффер понимал утешение без внутреннего покаяния, цены и личной трансформации — в противоположность «дорогой благодати», выстраданной честной встречей с испытанием.',
    '85': 'Джерард Мэнли Хопкинс (1844–1889), из цикла «Ужасных сонетов» (No worst, there is none, 1885): «O the mind, mind has mountains; cliffs of fall / Frightful, sheer, no-man-fathomed…».',
  },
  freud_mourning: {
    '1': 'З. Фрейд, «Печаль и меланхолия» (Trauer und Melancholie, 1915/1917) — классическая работа метапсихологии об утрате объекта.',
  },
  marcus_aurelius: {
    '1': 'Hegemonikon (ἡγεμονικόν) — в стоической философии «ведущее начало» души, внутренняя цитадель разума.',
  },
};

function generateCanvasSumiGoldArt(quoteText: string, customPrompt = ''): string {
  if (typeof document === 'undefined') return (OFFLINE_SEED.artPool || [])[0] || '';
  const str = `${customPrompt}::${quoteText}::${Math.random().toString(36).slice(2, 6)}`;
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const rng = () => {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    return ((hash >>> 0) % 10000) / 10000;
  };

  const W = 800;
  const H = 500;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return (OFFLINE_SEED.artPool || [])[0] || '';

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#181c24');
  g.addColorStop(0.52, '#2e3542');
  g.addColorStop(1, '#12151b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Atmospheric ink mist clouds
  for (let i = 0; i < 14; i++) {
    const cx = rng() * W;
    const cy = 60 + rng() * (H - 120);
    const r = 90 + rng() * 190;
    const rg = ctx.createRadialGradient(cx, cy, 8, cx, cy, r);
    rg.addColorStop(0, 'rgba(92,102,118,0.16)');
    rg.addColorStop(1, 'rgba(18,21,27,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Moon / luminous halo
  const mx = W * (0.28 + rng() * 0.44);
  const my = H * (0.22 + rng() * 0.16);
  const mr = 42 + rng() * 28;
  ctx.fillStyle = 'rgba(240,232,212,0.16)';
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.fill();

  // Sumi-e mountain / water ridges
  for (let l = 0; l < 3; l++) {
    const baseY = H * (0.52 + l * 0.14);
    const amp = (28 - l * 6) * (0.7 + rng() * 0.7);
    const phase = rng() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) {
      const y = baseY - Math.sin((x / W) * Math.PI * 2.4 + phase) * amp - Math.cos((x / W) * 5.2 + phase) * (amp * 0.35);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = `rgba(11,13,18,${0.48 + l * 0.22})`;
    ctx.fill();
  }

  // Contemplative figure silhouette
  const fx = W * (0.36 + rng() * 0.28);
  const fy = H * 0.69;
  ctx.fillStyle = '#0a0c10';
  ctx.beginPath();
  ctx.arc(fx, fy - 38, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(fx - 8, fy - 30);
  ctx.lineTo(fx + 8, fy - 30);
  ctx.lineTo(fx + 14, fy + 14);
  ctx.lineTo(fx - 13, fy + 14);
  ctx.closePath();
  ctx.fill();

  // Glowing golden Kintsugi thread
  ctx.save();
  ctx.shadowColor = 'rgba(235,194,108,0.85)';
  ctx.shadowBlur = 14;
  ctx.strokeStyle = '#e7be6c';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-10, H * (0.35 + rng() * 0.35));
  ctx.bezierCurveTo(W * 0.28, H * (0.2 + rng() * 0.4), fx - 20, fy - 24, fx, fy - 20);
  ctx.bezierCurveTo(fx + 40, fy - 16, W * 0.74, H * (0.18 + rng() * 0.42), W + 10, H * (0.25 + rng() * 0.35));
  ctx.stroke();
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.86);
}

function createInitialState(): OfflineState {
  const clone = JSON.parse(JSON.stringify(OFFLINE_SEED));
  return {
    books: (clone.books || []).map((b: Book) => ({
      ...b,
      footnotes: b.footnotes && Object.keys(b.footnotes).length ? b.footnotes : SEED_DEFAULT_FOOTNOTES[b.id] || {},
    })),
    chapters: clone.chapters || [],
    paragraphs: clone.paragraphs || [],
    highlights: clone.highlights || [],
    cards: clone.cards || [],
    audio_notes: (clone.audio_notes || []).map((a: AudioNote) => ({
      ...a,
      // Mark demo notes with speech:// fallback when no /media server is running
      audio_url: a.audio_url?.startsWith('data:') ? a.audio_url : `speech://${encodeURIComponent(a.transcript || '')}`,
    })),
    stats: {
      today_seconds: 43 * 60,
      week_seconds: 43 * 60,
      month_seconds: 259 * 60,
    },
    agent_settings: {
      api_key: '',
      base_url: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
    },
    agent_messages: {},
  };
}

async function idbLoad(): Promise<OfflineState | null> {
  try {
    if (typeof indexedDB === 'undefined') return null;
    return await new Promise((resolve) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction(STORE_NAME, 'readonly');
          const getReq = tx.objectStore(STORE_NAME).get(STATE_KEY);
          getReq.onsuccess = () => resolve(getReq.result || null);
          getReq.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

function idbSave(state: OfflineState): void {
  try {
    if (typeof indexedDB === 'undefined') return;
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(state, STATE_KEY);
      } catch {}
    };
  } catch {}
}

async function getState(): Promise<OfflineState> {
  if (memState) return memState;
  const loaded = await idbLoad();
  memState = loaded || createInitialState();
  for (const b of memState.books) {
    if (!b.footnotes || !Object.keys(b.footnotes).length) {
      if (SEED_DEFAULT_FOOTNOTES[b.id]) b.footnotes = SEED_DEFAULT_FOOTNOTES[b.id];
    }
  }
  return memState;
}

function persist(): void {
  if (memState) idbSave(memState);
}

// ---------- Pure Browser ZIP Decompressor (for .fb2.zip & .epub on Android!) ----------

async function unzipEntries(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  const entries = new Map<string, Uint8Array>();

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return entries;

  const totalEntries = view.getUint16(eocd + 10, true);
  let cdOffset = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder('utf-8');

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const name = dec.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      entries.set(name, rawSlice);
    } else if (method === 8 && typeof DecompressionStream !== 'undefined') {
      try {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(rawSlice);
        writer.close();
        const outBuf = await new Response(ds.readable).arrayBuffer();
        entries.set(name, new Uint8Array(outBuf));
      } catch {}
    }
  }
  return entries;
}

function decodeSmartText(u8: Uint8Array): string {
  const asciiHead = new TextDecoder('ascii').decode(u8.subarray(0, 400));
  if (/windows-1251|cp1251/i.test(asciiHead)) {
    try {
      return new TextDecoder('windows-1251').decode(u8);
    } catch {}
  }
  try {
    const utf = new TextDecoder('utf-8', { fatal: true }).decode(u8);
    return utf;
  } catch {
    try {
      return new TextDecoder('windows-1251').decode(u8);
    } catch {
      return new TextDecoder('utf-8').decode(u8);
    }
  }
}

function cleanStr(s: string): string {
  return s.replace(/[ \t\r\f\v]+/g, ' ').trim();
}

function parseFB2String(xmlStr: string, fallbackTitle: string) {
  const doc = new DOMParser().parseFromString(xmlStr, 'text/xml');
  const parserError = doc.querySelector('parsererror');
  const root = parserError
    ? new DOMParser().parseFromString(xmlStr, 'text/html')
    : doc;

  let title = fallbackTitle;
  let author = 'Неизвестный автор';
  let coverUrl: string | null = null;

  const bt = root.querySelector('title-info book-title, book-title');
  if (bt?.textContent?.trim()) title = cleanStr(bt.textContent);

  const au = root.querySelector('title-info author, author');
  if (au) {
    const parts = ['first-name', 'middle-name', 'last-name']
      .map((t) => cleanStr(au.querySelector(t)?.textContent || ''))
      .filter(Boolean);
    if (parts.length) author = parts.join(' ');
  }

  const coverImg = root.querySelector('coverpage image');
  if (coverImg) {
    const href =
      coverImg.getAttribute('l:href') ||
      coverImg.getAttribute('xlink:href') ||
      coverImg.getAttribute('href') ||
      '';
    if (href.startsWith('#')) {
      const id = href.slice(1);
      const bin = Array.from(root.querySelectorAll('binary')).find(
        (b) => b.getAttribute('id') === id
      );
      if (bin?.textContent?.trim()) {
        const mime = bin.getAttribute('content-type') || 'image/jpeg';
        coverUrl = `data:${mime};base64,${bin.textContent.replace(/\s+/g, '')}`;
      }
    }
  }

  const chapters: Omit<Chapter, 'book_id'>[] = [];
  const paragraphs: Paragraph[] = [];

  const addPara = (text: string, kind: Paragraph['kind'], chId: string | null) => {
    const c = cleanStr(text);
    if (c) {
      paragraphs.push({ para_index: paragraphs.length, chapter_id: chId, kind, text: c });
    }
  };

  const processSection = (sec: Element, level: number, parentId: string | null) => {
    const titleEl = Array.from(sec.children).find((el) => el.tagName.toLowerCase() === 'title');
    let secTitle = '';
    if (titleEl) {
      const pTexts = Array.from(titleEl.querySelectorAll('p'))
        .map((p) => cleanStr(p.textContent || ''))
        .filter(Boolean);
      secTitle = pTexts.join('. ') || cleanStr(titleEl.textContent || '');
    }

    let chId: string | null = null;
    const startIdx = paragraphs.length;
    if (secTitle) {
      chId = uid('ch');
      chapters.push({
        id: chId,
        parent_id: parentId,
        order_index: chapters.length,
        title: secTitle,
        level: Math.min(level, 1),
        start_paragraph: startIdx,
        end_paragraph: startIdx,
      });
      addPara(secTitle, level === 0 ? 'h1' : 'h2', chId);
    }
    const activeCh = chId || parentId;

    for (const child of Array.from(sec.children)) {
      const tag = child.tagName.toLowerCase();
      if (tag === 'title') continue;
      if (tag === 'section') {
        processSection(child, level + 1, level === 0 ? activeCh : parentId);
      } else if (tag === 'epigraph') {
        addPara(child.textContent || '', 'epigraph', activeCh);
      } else if (tag === 'poem') {
        const lines = Array.from(child.querySelectorAll('v, p'))
          .map((v) => cleanStr(v.textContent || ''))
          .filter(Boolean);
        if (lines.length) {
          paragraphs.push({
            para_index: paragraphs.length,
            chapter_id: activeCh,
            kind: 'verse',
            text: lines.join('\n'),
          });
        }
      } else if (tag === 'cite') {
        addPara(child.textContent || '', 'quote', activeCh);
      } else if (tag === 'subtitle') {
        addPara(child.textContent || '', 'h2', activeCh);
      } else if (tag === 'p') {
        addPara(child.textContent || '', 'p', activeCh);
      }
    }

    if (chId) {
      const found = chapters.find((c) => c.id === chId);
      if (found) found.end_paragraph = Math.max(startIdx, paragraphs.length - 1);
    }
  };

  const body = root.querySelector('body') || root.documentElement;
  const topSections = Array.from(body.children).filter(
    (el) => el.tagName.toLowerCase() === 'section'
  );
  if (topSections.length) {
    topSections.forEach((s) => processSection(s, 0, null));
  } else {
    const chId = uid('ch');
    chapters.push({
      id: chId,
      parent_id: null,
      order_index: 0,
      title: 'Текст книги',
      level: 0,
      start_paragraph: 0,
      end_paragraph: 0,
    });
    Array.from(body.querySelectorAll('p')).forEach((p) => addPara(p.textContent || '', 'p', chId));
    chapters[0].end_paragraph = Math.max(0, paragraphs.length - 1);
  }

  return { title, author, coverUrl, chapters, paragraphs, format: 'fb2' };
}

async function parseEPUBBuffer(buf: ArrayBuffer, fallbackTitle: string) {
  const entries = await unzipEntries(buf);
  const dec = new TextDecoder('utf-8');

  let opfPath = '';
  const containerBytes = entries.get('META-INF/container.xml');
  if (containerBytes) {
    const cDoc = new DOMParser().parseFromString(dec.decode(containerBytes), 'text/xml');
    opfPath = cDoc.querySelector('rootfile')?.getAttribute('full-path') || '';
  }
  if (!opfPath) {
    opfPath = Array.from(entries.keys()).find((k) => k.endsWith('.opf')) || '';
  }

  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  let title = fallbackTitle;
  let author = 'Неизвестный автор';
  let coverUrl: string | null = null;
  let spinePaths: string[] = [];

  if (opfPath && entries.has(opfPath)) {
    const opfDoc = new DOMParser().parseFromString(dec.decode(entries.get(opfPath)!), 'text/xml');
    const tEl = opfDoc.getElementsByTagNameNS('*', 'title')[0];
    if (tEl?.textContent?.trim()) title = cleanStr(tEl.textContent);
    const cEl = opfDoc.getElementsByTagNameNS('*', 'creator')[0];
    if (cEl?.textContent?.trim()) author = cleanStr(cEl.textContent);

    const manifest = new Map<string, { href: string; type: string; props: string }>();
    Array.from(opfDoc.getElementsByTagNameNS('*', 'item')).forEach((it) => {
      const id = it.getAttribute('id') || '';
      const href = it.getAttribute('href') || '';
      manifest.set(id, {
        href: opfDir + decodeURIComponent(href),
        type: it.getAttribute('media-type') || '',
        props: it.getAttribute('properties') || '',
      });
    });

    // Cover lookup
    for (const [, val] of manifest) {
      if (
        val.type.startsWith('image/') &&
        (val.props.includes('cover') || val.href.toLowerCase().includes('cover'))
      ) {
        const imgData = entries.get(val.href);
        if (imgData) {
          let bin = '';
          for (let i = 0; i < imgData.length; i++) bin += String.fromCharCode(imgData[i]);
          coverUrl = `data:${val.type};base64,${btoa(bin)}`;
          break;
        }
      }
    }

    Array.from(opfDoc.getElementsByTagNameNS('*', 'itemref')).forEach((ref) => {
      const idref = ref.getAttribute('idref') || '';
      const m = manifest.get(idref);
      if (m) spinePaths.push(m.href);
    });
  }

  if (!spinePaths.length) {
    spinePaths = Array.from(entries.keys())
      .filter((k) => /\.(xhtml|html|htm)$/i.test(k))
      .sort();
  }

  const chapters: Omit<Chapter, 'book_id'>[] = [];
  const paragraphs: Paragraph[] = [];

  for (const sp of spinePaths) {
    const raw = entries.get(sp);
    if (!raw) continue;
    const hDoc = new DOMParser().parseFromString(dec.decode(raw), 'text/html');
    const hEl = hDoc.querySelector('h1, h2, h3');
    const chTitle = cleanStr(hEl?.textContent || '') || `Раздел ${chapters.length + 1}`;
    const blocks = Array.from(hDoc.querySelectorAll('h1, h2, h3, p, blockquote'));
    const startIdx = paragraphs.length;
    const chId = uid('ch');

    for (const blk of blocks) {
      const txt = cleanStr(blk.textContent || '');
      if (!txt) continue;
      const tag = blk.tagName.toLowerCase();
      const kind: Paragraph['kind'] =
        tag === 'h1' ? 'h1' : tag === 'h2' || tag === 'h3' ? 'h2' : tag === 'blockquote' ? 'quote' : 'p';
      paragraphs.push({ para_index: paragraphs.length, chapter_id: chId, kind, text: txt });
    }

    if (paragraphs.length > startIdx) {
      chapters.push({
        id: chId,
        parent_id: null,
        order_index: chapters.length,
        title: chTitle.slice(0, 110),
        level: 0,
        start_paragraph: startIdx,
        end_paragraph: paragraphs.length - 1,
      });
    }
  }

  return { title, author, coverUrl, chapters, paragraphs, format: 'epub' };
}

function parsePlainText(text: string, fallbackTitle: string, format = 'txt') {
  const lines = text.split(/\r?\n/);
  const chapters: Omit<Chapter, 'book_id'>[] = [];
  const paragraphs: Paragraph[] = [];
  let chId = uid('ch');
  let chTitle = 'Начало';
  let chStart = 0;
  let buf: string[] = [];

  const flush = () => {
    if (!buf.length) return;
    const joined = cleanStr(buf.join(' '));
    buf = [];
    if (joined) {
      paragraphs.push({ para_index: paragraphs.length, chapter_id: chId, kind: 'p', text: joined });
    }
  };

  const headRe = /^(#{1,3}\s+.+|(?:Глава|ГЛАВА|Часть|ЧАСТЬ|Раздел|Chapter)\s+[\dIVXLCDM]+.*)$/;
  for (const line of lines) {
    const s = line.trim();
    if (!s) {
      flush();
      continue;
    }
    if (headRe.test(s) && s.length < 120) {
      flush();
      if (paragraphs.length > chStart) {
        chapters.push({
          id: chId,
          parent_id: null,
          order_index: chapters.length,
          title: chTitle,
          level: s.startsWith('##') && !s.startsWith('# ') ? 1 : 0,
          start_paragraph: chStart,
          end_paragraph: paragraphs.length - 1,
        });
      }
      chId = uid('ch');
      chTitle = s.replace(/^#{1,3}\s+/, '');
      chStart = paragraphs.length;
      paragraphs.push({
        para_index: paragraphs.length,
        chapter_id: chId,
        kind: s.startsWith('##') ? 'h2' : 'h1',
        text: chTitle,
      });
    } else {
      buf.push(s);
    }
  }
  flush();
  if (paragraphs.length > chStart) {
    chapters.push({
      id: chId,
      parent_id: null,
      order_index: chapters.length,
      title: chTitle,
      level: 0,
      start_paragraph: chStart,
      end_paragraph: paragraphs.length - 1,
    });
  }

  return { title: fallbackTitle, author: 'Импортированная книга', coverUrl: null, chapters, paragraphs, format };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

const OFFLINE_VOICES: VoiceOption[] = [
  { id: 'ru-RU-SvetlanaNeural', label: 'Русский голос · Android / Браузер', lang: 'ru-RU', gender: 'female' },
  { id: 'en-US-AvaMultilingualNeural', label: 'English / Multi · Браузер', lang: 'en-US', gender: 'female' },
];

export const offlineApi = {
  async getStats(): Promise<ReadingStats> {
    const st = await getState();
    return { ...st.stats };
  },

  async tickReadingTime(seconds = 15): Promise<ReadingStats> {
    const st = await getState();
    st.stats.today_seconds += seconds;
    st.stats.week_seconds += seconds;
    st.stats.month_seconds += seconds;
    persist();
    return { ...st.stats };
  },

  async listBooks(): Promise<{ books: Book[]; voices: VoiceOption[] }> {
    const st = await getState();
    const books = st.books
      .map((b) => ({
        ...b,
        highlights_count: st.highlights.filter((h) => h.book_id === b.id).length,
        cards_count: st.cards.filter((c) => c.book_id === b.id).length,
        audio_notes_count: st.audio_notes.filter((a) => a.book_id === b.id).length,
      }))
      .sort((a, b) => (b.last_opened_at || '').localeCompare(a.last_opened_at || ''));
    return { books, voices: OFFLINE_VOICES };
  },

  async importBookFile(file: File): Promise<{ book: Book }> {
    const st = await getState();
    const buf = await file.arrayBuffer();
    const lower = file.name.toLowerCase();
    const stem = file.name.replace(/\.[^.]+$/, '').replace(/\.fb2$/i, '');

    let parsed: {
      title: string;
      author: string;
      coverUrl: string | null;
      chapters: Omit<Chapter, 'book_id'>[];
      paragraphs: Paragraph[];
      format: string;
    };

    if (lower.endsWith('.epub')) {
      parsed = await parseEPUBBuffer(buf, stem);
    } else if (lower.endsWith('.zip')) {
      const entries = await unzipEntries(buf);
      const fb2Entry = Array.from(entries.entries()).find(([k]) => k.toLowerCase().endsWith('.fb2'));
      if (fb2Entry) {
        parsed = parseFB2String(decodeSmartText(fb2Entry[1]), stem);
      } else {
        throw new Error('В архиве не найден файл .fb2');
      }
    } else if (lower.endsWith('.fb2')) {
      parsed = parseFB2String(decodeSmartText(new Uint8Array(buf)), stem);
    } else {
      parsed = parsePlainText(decodeSmartText(new Uint8Array(buf)), stem, lower.endsWith('.md') ? 'md' : 'txt');
    }

    if (!parsed.paragraphs.length) {
      throw new Error('Не удалось извлечь текст книги');
    }

    const now = new Date().toISOString();
    const bookId = uid('bk');
    const newBook: Book = {
      id: bookId,
      title: parsed.title,
      author: parsed.author,
      subtitle: '',
      cover_url: parsed.coverUrl,
      status: 'reading',
      tags: [],
      total_paragraphs: parsed.paragraphs.length,
      current_paragraph: 0,
      progress_pct: 0,
      file_format: parsed.format,
      created_at: now,
      last_opened_at: now,
      highlights_count: 0,
      cards_count: 0,
      audio_notes_count: 0,
    };

    st.books.unshift(newBook);
    parsed.chapters.forEach((ch) => st.chapters.push({ ...ch, book_id: bookId }));
    parsed.paragraphs.forEach((p) => st.paragraphs.push({ ...p, book_id: bookId }));
    persist();
    return { book: newBook };
  },

  async createTextBook(payload: { title: string; author: string; text: string; tags: string[] }) {
    const st = await getState();
    const parsed = parsePlainText(payload.text, payload.title, 'md');
    const now = new Date().toISOString();
    const bookId = uid('bk');
    const newBook: Book = {
      id: bookId,
      title: payload.title,
      author: payload.author || 'Автор не указан',
      subtitle: '',
      cover_url: null,
      status: 'reading',
      tags: payload.tags || [],
      total_paragraphs: parsed.paragraphs.length,
      current_paragraph: 0,
      progress_pct: 0,
      file_format: 'md',
      created_at: now,
      last_opened_at: now,
      highlights_count: 0,
      cards_count: 0,
      audio_notes_count: 0,
    };
    st.books.unshift(newBook);
    parsed.chapters.forEach((ch) => st.chapters.push({ ...ch, book_id: bookId }));
    parsed.paragraphs.forEach((p) => st.paragraphs.push({ ...p, book_id: bookId }));
    persist();
    return { book: newBook };
  },

  async getBookDetail(bookId: string) {
    const st = await getState();
    const book = st.books.find((b) => b.id === bookId);
    if (!book) throw new Error('Книга не найдена');
    book.last_opened_at = new Date().toISOString();
    persist();
    return {
      book: { ...book },
      chapters: st.chapters.filter((c) => c.book_id === bookId),
      paragraphs: st.paragraphs.filter((p) => p.book_id === bookId),
      highlights: st.highlights.filter((h) => h.book_id === bookId),
      audio_notes: st.audio_notes.filter((a) => a.book_id === bookId),
      cards: st.cards.filter((c) => c.book_id === bookId),
      voices: OFFLINE_VOICES,
    };
  },

  async updateBook(bookId: string, patch: Partial<Book>) {
    const st = await getState();
    const book = st.books.find((b) => b.id === bookId);
    if (!book) throw new Error('Книга не найдена');
    Object.assign(book, patch);
    persist();
    return { book: { ...book } };
  },

  async deleteBook(bookId: string) {
    const st = await getState();
    st.books = st.books.filter((b) => b.id !== bookId);
    st.chapters = st.chapters.filter((c) => c.book_id !== bookId);
    st.paragraphs = st.paragraphs.filter((p) => p.book_id !== bookId);
    st.highlights = st.highlights.filter((h) => h.book_id !== bookId);
    st.cards = st.cards.filter((c) => c.book_id !== bookId);
    st.audio_notes = st.audio_notes.filter((a) => a.book_id !== bookId);
    persist();
    return { ok: true };
  },

  async listAllHighlights() {
    const st = await getState();
    const items = st.highlights.map((h) => {
      const bk = st.books.find((b) => b.id === h.book_id);
      return {
        ...h,
        book_title: bk?.title || '',
        book_author: bk?.author || '',
        has_audio: st.audio_notes.some((a) => a.highlight_id === h.id),
      };
    });
    return { highlights: items };
  },

  async createHighlight(bookId: string, payload: any) {
    const st = await getState();
    const hl: Highlight = {
      id: uid(),
      book_id: bookId,
      para_index: payload.para_index,
      start_offset: payload.start_offset || 0,
      end_offset: payload.end_offset || payload.selected_text.length,
      selected_text: payload.selected_text,
      color: payload.color || 'blue',
      note: payload.note || '',
      tags: payload.tags || [],
      client_code: payload.client_code || '',
      created_at: new Date().toISOString(),
    };
    st.highlights.unshift(hl);
    persist();
    return { highlight: hl };
  },

  async updateHighlight(highlightId: string, patch: Partial<Highlight>) {
    const st = await getState();
    const hl = st.highlights.find((h) => h.id === highlightId);
    if (!hl) throw new Error('Не найдено');
    Object.assign(hl, patch);
    persist();
    return { highlight: { ...hl } };
  },

  async deleteHighlight(highlightId: string) {
    const st = await getState();
    st.highlights = st.highlights.filter((h) => h.id !== highlightId);
    persist();
    return { ok: true };
  },

  async listAllCards() {
    const st = await getState();
    const cards = st.cards.map((c) => {
      const bk = st.books.find((b) => b.id === c.book_id);
      return {
        ...c,
        book_title: bk?.title || '',
        book_subtitle: bk?.subtitle || '',
        book_author: bk?.author || '',
      };
    });
    return { cards };
  },

  async createCard(bookId: string, payload: any) {
    const st = await getState();
    const shouldGen = payload.style !== 'dark' && (payload.generate_ai_art !== false || !payload.artwork_url);
    const art =
      payload.style === 'dark'
        ? null
        : shouldGen
        ? generateCanvasSumiGoldArt(payload.text, payload.custom_art_prompt || '')
        : payload.artwork_url;
    const card: Flashcard = {
      id: uid('crd'),
      book_id: bookId,
      highlight_id: payload.highlight_id || null,
      para_index: payload.para_index ?? null,
      text: payload.text,
      back_note: payload.back_note || '',
      style: payload.style || 'poster',
      artwork_url: art,
      tags: payload.tags || [],
      created_at: new Date().toISOString(),
    };
    st.cards.unshift(card);
    persist();
    return { card };
  },

  async generateCardArt(text: string, customPrompt = '') {
    return {
      artwork_url: generateCanvasSumiGoldArt(text, customPrompt),
      engine: 'canvas-sumi-gold',
    };
  },

  async regenerateCardArt(cardId: string, customPrompt = '') {
    const st = await getState();
    const card = st.cards.find((c) => c.id === cardId);
    if (!card) throw new Error('Карточка не найдена');
    card.style = 'poster';
    card.artwork_url = generateCanvasSumiGoldArt(card.text, customPrompt);
    persist();
    return { card: { ...card }, engine: 'canvas-sumi-gold' };
  },

  async updateCard(cardId: string, patch: Partial<Flashcard>) {
    const st = await getState();
    const card = st.cards.find((c) => c.id === cardId);
    if (!card) throw new Error('Не найдено');
    Object.assign(card, patch);
    if (card.style === 'poster' && !card.artwork_url) {
      card.artwork_url = (OFFLINE_SEED.artPool || [])[0] || null;
    }
    persist();
    return { card: { ...card } };
  },

  async deleteCard(cardId: string) {
    const st = await getState();
    st.cards = st.cards.filter((c) => c.id !== cardId);
    persist();
    return { ok: true };
  },

  async listAllAudioNotes() {
    const st = await getState();
    const items = st.audio_notes.map((a) => {
      const bk = st.books.find((b) => b.id === a.book_id);
      const hl = a.highlight_id ? st.highlights.find((h) => h.id === a.highlight_id) : null;
      return {
        ...a,
        book_title: bk?.title || '',
        book_author: bk?.author || '',
        highlight_text: hl?.selected_text || '',
      };
    });
    return { audio_notes: items };
  },

  async createAudioNote(bookId: string, opts: any) {
    const st = await getState();
    let audioUrl = `speech://${encodeURIComponent(opts.transcript || '')}`;
    if (opts.audioBlob) {
      try {
        audioUrl = await blobToDataUrl(opts.audioBlob);
      } catch {}
    }
    const note: AudioNote = {
      id: uid('an'),
      book_id: bookId,
      highlight_id: opts.highlightId || null,
      para_index: opts.paraIndex || 0,
      audio_url: audioUrl,
      duration_sec: opts.durationSec || 8,
      transcript: opts.transcript || '',
      created_at: new Date().toISOString(),
    };
    st.audio_notes.unshift(note);
    persist();
    return { audio_note: note };
  },

  async deleteAudioNote(noteId: string) {
    const st = await getState();
    st.audio_notes = st.audio_notes.filter((a) => a.id !== noteId);
    persist();
    return { ok: true };
  },

  async exportBookMarkdown(bookId: string): Promise<string> {
    const st = await getState();
    const book = st.books.find((b) => b.id === bookId);
    if (!book) return '';
    const hls = st.highlights.filter((h) => h.book_id === bookId);
    const crds = st.cards.filter((c) => c.book_id === bookId);
    const notes = st.audio_notes.filter((a) => a.book_id === bookId);

    const lines = [
      `# ${book.title}`,
      `**Автор:** ${book.author}`,
      `**Прогресс:** ${book.progress_pct}%`,
      '',
      '## Карточки мыслей',
      ...crds.map((c) => `- **${c.text}**${c.back_note ? `\n  - *Примечание:* ${c.back_note}` : ''}`),
      '',
      '## Выделения и заметки',
      ...hls.map(
        (h) =>
          `### #${h.id}${h.client_code ? ` · Клиент ${h.client_code}` : ''}\n> ${h.selected_text}\n${
            h.note ? `\n**Комментарий:** ${h.note}\n` : ''
          }`
      ),
      '',
      '## Аудиоразмышления',
      ...notes.map((a) => `- **${a.id}** (${Math.round(a.duration_sec)} сек): ${a.transcript}`),
    ];
    return lines.join('\n');
  },

  async getAgentSettings() {
    const st = await getState();
    const k = st.agent_settings.api_key || '';
    return {
      has_key: Boolean(k),
      masked_key: k.length > 10 ? `${k.slice(0, 5)}...${k.slice(-4)}` : '',
      base_url: st.agent_settings.base_url,
      model: st.agent_settings.model,
    };
  },

  async saveAgentSettings(payload: { api_key: string; base_url: string; model: string }) {
    const st = await getState();
    st.agent_settings = {
      api_key: payload.api_key.trim(),
      base_url: payload.base_url.trim().replace(/\/$/, ''),
      model: payload.model.trim() || 'gpt-4o-mini',
    };
    persist();
    return { ok: true, has_key: Boolean(st.agent_settings.api_key) };
  },

  async getAgentMessages(bookId: string) {
    const st = await getState();
    return { messages: st.agent_messages[bookId] || [] };
  },

  async sendAgentMessage(bookId: string, message: string, currentParagraph: number) {
    const st = await getState();
    const book = st.books.find((b) => b.id === bookId);
    if (!book) throw new Error('Книга не найдена');
    const paras = st.paragraphs
      .filter(
        (p) =>
          p.book_id === bookId &&
          p.para_index >= Math.max(0, currentParagraph - 1) &&
          p.para_index <= currentParagraph + 4
      )
      .map((p) => p.text)
      .join('\n\n');
    const hls = st.highlights.filter((h) => h.book_id === bookId);
    const notes = st.audio_notes.filter((a) => a.book_id === bookId);
    const crds = st.cards.filter((c) => c.book_id === bookId);

    const list = (st.agent_messages[bookId] = st.agent_messages[bookId] || []);
    list.push({ id: Date.now(), role: 'user', content: message, created_at: new Date().toISOString() });

    let createdCard: Flashcard | null = null;
    const low = message.toLowerCase();
    if (low.includes('карточ')) {
      const txt = hls[0]?.selected_text || paras.split('\n\n')[0]?.slice(0, 260) || message;
      const res = await offlineApi.createCard(bookId, {
        para_index: currentParagraph,
        text: txt,
        back_note: 'Создано агентом по запросу читателя',
        style: 'poster',
      });
      createdCard = res.card;
    }

    let reply = '';
    if (createdCard) {
      reply = `Создал новую карточку мысли по книге «${book.title}»:\n\n> ${createdCard.text}\n\nОткройте раздел **Карточки** сверху, чтобы посмотреть её в виде постера.`;
    } else if (low.includes('конспект') || low.includes('выделен')) {
      const hlList =
        hls
          .slice(0, 5)
          .map((h) => `- «${h.selected_text.slice(0, 140)}…»${h.note ? ` *(${h.note})*` : ''}`)
          .join('\n') || '- Пока нет сохранённых выделений.';
      reply = `**Конспект по книге «${book.title}»:**\n\n**Текущий фрагмент:**\n${paras.slice(
        0,
        240
      )}…\n\n**Ваши выделения (${hls.length}):**\n${hlList}`;
    } else if (low.includes('аудио') || low.includes('размышл')) {
      reply = notes.length
        ? `Ваши голосовые размышления (${notes.length}):\n\n` +
          notes.map((n) => `- 🎙 «${n.transcript}»`).join('\n\n')
        : 'Пока нет записанных аудиомыслей. Выделите текст и нажмите «Записать аудиозаметку».';
    } else {
      reply = `Вижу контекст книги **«${book.title}»**: выделений — **${hls.length}**, карточек — **${crds.length}**, аудиомыслей — **${notes.length}**.\n\nПопробуйте написать:\n- *«Собери конспект по моим выделениям»*\n- *«Сделай карточку из последней мысли»*\n- *«Разбери мои аудиоразмышления»*`;
    }

    list.push({
      id: Date.now() + 1,
      role: 'assistant',
      content: reply,
      created_at: new Date().toISOString(),
    });
    persist();
    return { reply, created_card: createdCard };
  },
};
