const ALLOWED_TAGS = new Set([
  'p', 'br', 'div', 'span', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's',
  'ul', 'ol', 'li', 'blockquote', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'figure', 'figcaption', 'img', 'a', 'svg', 'g', 'rect', 'line', 'polyline', 'circle', 'text', 'title',
]);
const VOID_TAGS = new Set(['br', 'hr', 'img', 'line', 'rect', 'polyline', 'circle']);
const SVG_TAGS = new Set(['svg', 'g', 'rect', 'line', 'polyline', 'circle', 'text', 'title']);

function safeColor(value: string): boolean {
  return /^(#[0-9a-f]{3,8}|none|currentColor|black|white|transparent)$/i.test(value.trim());
}

function cleanElement(element: Element): Node | null {
  const tag = element.tagName.toLowerCase();
  if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed') return null;
  if (!ALLOWED_TAGS.has(tag)) return document.createTextNode(element.textContent || '');

  const clean = document.createElement(tag);
  const allowed = new Set(['title', 'alt', 'width', 'height', 'colspan', 'rowspan', 'scope', 'class', 'role', 'aria-label']);
  if (SVG_TAGS.has(tag)) {
    ['viewBox', 'x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'x2', 'y1', 'y2', 'points', 'fill', 'stroke', 'stroke-width', 'font-size', 'text-anchor', 'transform'].forEach((name) => allowed.add(name.toLowerCase()));
  }
  if (tag === 'a') allowed.add('href');
  if (tag === 'img') allowed.add('src');

  for (const attr of Array.from(element.attributes)) {
    const name = attr.name.toLowerCase();
    const value = attr.value.trim();
    if (name.startsWith('on') || name === 'style' || !allowed.has(name)) continue;
    if (name === 'href') {
      try {
        const url = new URL(value, window.location.href);
        if (!['http:', 'https:'].includes(url.protocol)) continue;
        clean.setAttribute('href', url.href);
        clean.setAttribute('target', '_blank');
        clean.setAttribute('rel', 'noopener noreferrer');
      } catch { /* skip malformed links */ }
      continue;
    }
    if (name === 'src') {
      const safeImage = /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(value)
        || /^https:\/\//i.test(value);
      if (safeImage) clean.setAttribute('src', value);
      continue;
    }
    if (['fill', 'stroke'].includes(name) && !safeColor(value)) continue;
    if (['width', 'height', 'x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'x2', 'y1', 'y2', 'stroke-width', 'font-size'].includes(name) && !/^-?[\d.]+(px|%)?$/.test(value)) continue;
    if (name === 'colspan' || name === 'rowspan') {
      const num = Number(value);
      if (!Number.isInteger(num) || num < 1 || num > 12) continue;
    }
    if (name === 'points' && !/^[\d.,\s-]+$/.test(value)) continue;
    if (name === 'transform' && !/^(translate|scale|rotate)\([\d.,\s-]+\)$/.test(value)) continue;
    if (name === 'class' && !/^(learning-chart|learning-chart-svg)$/.test(value)) continue;
    clean.setAttribute(attr.name, value);
  }
  if (tag === 'img' && !clean.getAttribute('src')) return null;
  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) clean.appendChild(document.createTextNode(child.textContent || ''));
    else if (child instanceof Element) {
      const sanitized = cleanElement(child);
      if (sanitized) clean.appendChild(sanitized);
    }
  }
  return clean;
}

export function sanitizeLearningHtml(html: string): string {
  if (typeof document === 'undefined' || typeof DOMParser === 'undefined') return '';
  const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';
  const holder = document.createElement('div');
  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) holder.appendChild(document.createTextNode(child.textContent || ''));
    else if (child instanceof Element) {
      const sanitized = cleanElement(child);
      if (sanitized) holder.appendChild(sanitized);
    }
  }
  return holder.innerHTML;
}

export function escapeLearningHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function plainTextFromLearningHtml(html: string): string {
  if (typeof document === 'undefined' || typeof DOMParser === 'undefined') return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const safe = sanitizeLearningHtml(html);
  const doc = new DOMParser().parseFromString(`<div>${safe}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';
  const blocks = new Set(['p', 'div', 'h2', 'h3', 'h4', 'li', 'blockquote', 'tr', 'figure']);
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
    if (!(node instanceof Element)) return '';
    if (node.tagName.toLowerCase() === 'br') return '\n';
    const inner = Array.from(node.childNodes).map(walk).join('');
    return blocks.has(node.tagName.toLowerCase()) ? `${inner}\n` : inner;
  };
  return walk(root).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function plainTextAsLearningHtml(text: string): string {
  return text.split(/\n{2,}/).map((paragraph) => `<p>${escapeLearningHtml(paragraph).replace(/\n/g, '<br>')}</p>`).join('');
}

export function createBarChartSvg(title: string, labels: string[], values: number[]): string {
  const width = 560;
  const height = 300;
  const pad = { left: 44, right: 18, top: 42, bottom: 52 };
  const maxValue = Math.max(1, ...values);
  const chartWidth = width - pad.left - pad.right;
  const chartHeight = height - pad.top - pad.bottom;
  const gap = 12;
  const barWidth = Math.max(12, (chartWidth - gap * Math.max(0, values.length - 1)) / values.length);
  const esc = (value: string) => escapeLearningHtml(value.slice(0, 28));
  const bars = values.map((value, index) => {
    const barHeight = (value / maxValue) * chartHeight;
    const x = pad.left + index * (barWidth + gap);
    const y = pad.top + chartHeight - barHeight;
    const label = labels[index] || `Точка ${index + 1}`;
    return `<g><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="6" fill="#6fae8f"/><text x="${(x + barWidth / 2).toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle" font-size="12" fill="#cfd6e2">${value}</text><text x="${(x + barWidth / 2).toFixed(1)}" y="${height - 20}" text-anchor="middle" font-size="11" fill="#9aa3b2">${esc(label)}</text></g>`;
  }).join('');
  return `<figure class="learning-chart"><svg class="learning-chart-svg" role="img" aria-label="${esc(title || 'Столбчатый график')}" viewBox="0 0 ${width} ${height}" width="100%" height="300"><title>${esc(title || 'График')}</title><text x="${pad.left}" y="24" font-size="16" fill="#e6e9ef">${esc(title || 'График')}</text><line x1="${pad.left}" y1="${pad.top + chartHeight}" x2="${width - pad.right}" y2="${pad.top + chartHeight}" stroke="#667085" stroke-width="1"/>${bars}</svg></figure>`;
}
