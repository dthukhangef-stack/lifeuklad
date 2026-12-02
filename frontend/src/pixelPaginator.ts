import { Paragraph, ReaderAppearance } from './types';

export interface ParagraphSlice {
  para_index: number;
  chapter_id: string | null;
  kind: Paragraph['kind'];
  fullText: string;
  sliceStart: number;
  sliceEnd: number;
  isContinuation: boolean;
  isCutAtEnd: boolean;
}

export interface PixelSpreadPage {
  col1: ParagraphSlice[];
  col2: ParagraphSlice[];
  startPara: number;
  startChar: number;
  endPara: number;
  endChar: number;
}

export interface PaginateGeometry {
  colWidth: number;
  colHeight: number;
  effectiveCols: 1 | 2;
  blockGap: number;
  appearance: ReaderAppearance;
}

interface WordSpan {
  end: number; // character index in fullText after this word/line
}

function buildSplitCandidates(fullText: string, sliceStart: number, isVerse: boolean): WordSpan[] {
  const sub = fullText.slice(sliceStart);
  const out: WordSpan[] = [];
  if (isVerse) {
    let pos = 0;
    const lines = sub.split('\n');
    for (let i = 0; i < lines.length; i++) {
      pos += lines[i].length;
      out.push({ end: sliceStart + pos });
      if (i < lines.length - 1) pos += 1; // '\n'
    }
    return out;
  }

  const re = /\S+\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sub)) !== null) {
    out.push({ end: sliceStart + m.index + m[0].length });
  }
  if (out.length === 0 && sub.length > 0) {
    out.push({ end: fullText.length });
  }
  return out;
}

function applyParaStyles(
  el: HTMLElement,
  kind: Paragraph['kind'],
  isContinuation: boolean,
  appearance: ReaderAppearance
) {
  el.style.margin = '0';
  el.style.padding = '0';
  el.style.whiteSpace = kind === 'verse' ? 'pre-line' : 'normal';
  el.style.fontStyle =
    kind === 'verse' || kind === 'quote' || kind === 'epigraph' ? 'italic' : 'normal';
  el.style.fontWeight = kind === 'h1' ? '700' : kind === 'h2' ? '600' : '400';
  el.style.fontSize =
    kind === 'h1'
      ? `${appearance.fontSize * 1.32}px`
      : kind === 'h2'
      ? `${appearance.fontSize * 1.12}px`
      : `${appearance.fontSize}px`;
  el.style.lineHeight =
    kind === 'h1' || kind === 'h2' ? '1.32' : String(appearance.lineHeight);
  el.style.paddingTop = kind === 'h1' || kind === 'h2' ? '6px' : '0px';
  el.style.paddingBottom = kind === 'h1' ? '4px' : '0px';
  el.style.paddingLeft =
    kind === 'verse' ? '24px' : kind === 'quote' || kind === 'epigraph' ? '20px' : '0px';
  el.style.borderLeft =
    kind === 'quote' || kind === 'epigraph' ? '2px solid transparent' : 'none';
  el.style.textIndent =
    kind === 'p' && !isContinuation ? '1.35em' : '0px';
  el.style.textAlign =
    kind === 'p' && appearance.justify ? 'justify' : 'left';
  el.style.wordBreak = 'normal';
  el.style.overflowWrap = 'break-word';
}

export function getReaderFontStack(fontFamily: ReaderAppearance['fontFamily']): string {
  if (fontFamily === 'sans') {
    return 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  }
  if (fontFamily === 'mono') {
    return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  }
  return 'Georgia, "Times New Roman", Cambria, serif';
}

export function paginateParagraphsExact(
  paragraphs: Paragraph[],
  geom: PaginateGeometry
): {
  spreads: PixelSpreadPage[];
  paraToFirstPage: Record<number, number>;
} {
  if (!paragraphs.length || typeof document === 'undefined') {
    return { spreads: [], paraToFirstPage: {} };
  }

  const { colWidth, colHeight, effectiveCols, blockGap, appearance } = geom;
  const safeColWidth = Math.max(200, Math.floor(colWidth));
  const safeColHeight = Math.max(160, Math.floor(colHeight));
  const linePx = appearance.fontSize * appearance.lineHeight;
  const minOrphanPx = Math.min(safeColHeight * 0.45, Math.ceil(linePx * 1.95));

  const fontStack = getReaderFontStack(appearance.fontFamily);

  // Single offscreen layout sandbox matching visible column pixel-for-pixel
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = [
    'position:fixed',
    'left:-99999px',
    'top:0',
    `width:${safeColWidth}px`,
    'visibility:hidden',
    'pointer-events:none',
    'z-index:-1',
    'box-sizing:border-box',
    'contain:layout style',
    `font-family:${fontStack}`,
    `font-size:${appearance.fontSize}px`,
    `line-height:${appearance.lineHeight}`,
  ].join(';');

  // Batch-measure full heights of all paragraphs in ONE layout pass!
  const nodes: HTMLElement[] = new Array(paragraphs.length);
  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    const el = document.createElement('div');
    applyParaStyles(el, p.kind, false, appearance);
    el.textContent = p.text;
    host.appendChild(el);
    nodes[i] = el;
  }
  document.body.appendChild(host);

  const fullHeights: number[] = new Array(paragraphs.length);
  for (let i = 0; i < paragraphs.length; i++) {
    fullHeights[i] = nodes[i].offsetHeight;
  }

  // Reusable single probe node for splitting column-straddling paragraphs
  host.innerHTML = '';
  const probe = document.createElement('div');
  host.appendChild(probe);

  const measureSliceHeight = (
    kind: Paragraph['kind'],
    isCont: boolean,
    txt: string
  ): number => {
    applyParaStyles(probe, kind, isCont, appearance);
    probe.textContent = txt;
    return probe.offsetHeight;
  };

  const columns: ParagraphSlice[][] = [];
  let curCol: ParagraphSlice[] = [];
  let usedHeight = 0;

  const pushCurrentCol = () => {
    if (curCol.length > 0) {
      columns.push(curCol);
      curCol = [];
      usedHeight = 0;
    }
  };

  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    const isHeading = p.kind === 'h1' || p.kind === 'h2';

    // Start major chapter h1 on a fresh column for clean book aesthetics
    if (p.kind === 'h1' && curCol.length > 0) {
      pushCurrentCol();
    }

    let sliceStart = 0;
    let isCont = false;

    while (sliceStart < p.text.length) {
      const gapBefore = curCol.length > 0 ? blockGap : 0;
      const availHeight = safeColHeight - usedHeight - gapBefore;

      const remFullHeight =
        sliceStart === 0
          ? fullHeights[i]
          : measureSliceHeight(p.kind, true, p.text.slice(sliceStart));

      // Prevent orphaned heading at the bottom of a column without room for 2 lines of body text
      if (isHeading && curCol.length > 0) {
        const neededWithNext = remFullHeight + blockGap + minOrphanPx;
        if (neededWithNext > availHeight) {
          pushCurrentCol();
          continue;
        }
      }

      // Case 1: Entire remaining paragraph fits cleanly in the current column!
      if (remFullHeight <= availHeight) {
        curCol.push({
          para_index: p.para_index,
          chapter_id: p.chapter_id,
          kind: p.kind,
          fullText: p.text,
          sliceStart,
          sliceEnd: p.text.length,
          isContinuation: isCont,
          isCutAtEnd: false,
        });
        usedHeight += gapBefore + remFullHeight;
        break;
      }

      // Case 2: Doesn't fit, and remaining space is less than 2 lines (or it's a heading) -> move to next column
      if (curCol.length > 0 && (isHeading || availHeight < minOrphanPx)) {
        pushCurrentCol();
        continue;
      }

      // Case 3: Split paragraph across column break at exact word/line boundary via binary search!
      const candidates = buildSplitCandidates(p.text, sliceStart, p.kind === 'verse');
      if (candidates.length <= 1) {
        if (curCol.length > 0) {
          pushCurrentCol();
          continue;
        }
        curCol.push({
          para_index: p.para_index,
          chapter_id: p.chapter_id,
          kind: p.kind,
          fullText: p.text,
          sliceStart,
          sliceEnd: p.text.length,
          isContinuation: isCont,
          isCutAtEnd: false,
        });
        pushCurrentCol();
        break;
      }

      applyParaStyles(probe, p.kind, isCont, appearance);
      let lo = 0;
      let hi = candidates.length - 1;
      let bestIdx = -1;

      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const candEnd = candidates[mid].end;
        probe.textContent = p.text.slice(sliceStart, candEnd).trimEnd();
        const h = probe.offsetHeight;
        if (h <= availHeight) {
          bestIdx = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }

      if (bestIdx < 0) {
        if (curCol.length > 0) {
          pushCurrentCol();
          continue;
        }
        bestIdx = 0; // Guarantee forward progress if column is empty
      }

      let chosenEnd = candidates[bestIdx].end;

      // Widow guard: avoid leaving just 1–2 orphan words on the top of the next column if we can step back 1 line
      const remainingWords = candidates.length - 1 - bestIdx;
      if (remainingWords === 1 && bestIdx >= 5 && curCol.length > 0) {
        chosenEnd = candidates[bestIdx - 3].end;
      }

      const trimSliceEnd = chosenEnd;
      if (trimSliceEnd <= sliceStart) {
        if (curCol.length > 0) {
          pushCurrentCol();
          continue;
        }
        break;
      }

      curCol.push({
        para_index: p.para_index,
        chapter_id: p.chapter_id,
        kind: p.kind,
        fullText: p.text,
        sliceStart,
        sliceEnd: trimSliceEnd,
        isContinuation: isCont,
        isCutAtEnd: trimSliceEnd < p.text.length,
      });

      pushCurrentCol();
      sliceStart = trimSliceEnd;
      // Advance past any leading spaces/newlines for the continuation top of next column
      while (sliceStart < p.text.length && /[ \t]/.test(p.text[sliceStart])) {
        sliceStart++;
      }
      if (p.kind === 'verse' && p.text[sliceStart] === '\n') {
        sliceStart++;
      }
      isCont = true;
    }
  }

  pushCurrentCol();
  document.body.removeChild(host);

  const spreads: PixelSpreadPage[] = [];
  const paraToFirstPage: Record<number, number> = {};
  const step = effectiveCols === 2 ? 2 : 1;

  for (let c = 0; c < columns.length; c += step) {
    const col1 = columns[c] || [];
    const col2 = effectiveCols === 2 ? columns[c + 1] || [] : [];
    const all = [...col1, ...col2];
    const pgIdx = spreads.length;

    for (const sl of all) {
      if (paraToFirstPage[sl.para_index] === undefined) {
        paraToFirstPage[sl.para_index] = pgIdx;
      }
    }

    const first = all[0];
    const last = all[all.length - 1];
    spreads.push({
      col1,
      col2,
      startPara: first?.para_index ?? 0,
      startChar: first?.sliceStart ?? 0,
      endPara: last?.para_index ?? 0,
      endChar: last?.sliceEnd ?? 0,
    });
  }

  return { spreads, paraToFirstPage };
}

export function findSpreadForPosition(
  spreads: PixelSpreadPage[],
  paraToFirstPage: Record<number, number>,
  paraIndex: number,
  charOffset = 0
): number {
  const firstPg = paraToFirstPage[paraIndex];
  if (firstPg === undefined) {
    // Fallback to nearest preceding paragraph
    for (let i = 0; i < spreads.length; i++) {
      if (paraIndex >= spreads[i].startPara && paraIndex <= spreads[i].endPara) {
        return i;
      }
    }
    return 0;
  }
  if (charOffset <= 0) return firstPg;

  // Check firstPg and subsequent spreads in case this paragraph split across spreads!
  for (let pg = firstPg; pg < Math.min(spreads.length, firstPg + 6); pg++) {
    const sp = spreads[pg];
    const slices = [...sp.col1, ...sp.col2];
    for (const sl of slices) {
      if (
        sl.para_index === paraIndex &&
        charOffset >= sl.sliceStart &&
        charOffset < sl.sliceEnd
      ) {
        return pg;
      }
    }
  }
  return firstPg;
}
