import type { ConversationCaptureResult, ExtractedConversationAttachment, ExtractedConversationMessage, MessageRole, PlatformId } from '@/types';

export function normalizeRole(raw: string | null | undefined): MessageRole {
  const v = (raw || '').toLowerCase();
  if (v.includes('user') || v === 'human') return 'user';
  if (v.includes('assistant') || v.includes('ai') || v === 'model' || v === 'bot') return 'assistant';
  if (v.includes('system')) return 'system';
  return 'unknown';
}

export function dedupeMessages(messages: ExtractedConversationMessage[]): ExtractedConversationMessage[] {
  const seen = new Set<string>();
  const out: ExtractedConversationMessage[] = [];
  for (const m of messages) {
    const key = m.id || `${m.role}|${m.markdown.trim()}|${m.position}`;
    if (!key.trim()) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(m);
  }
  return out.map((m, i) => ({ ...m, position: i }));
}

export function normalizeExtractedConversation(platform: PlatformId, sourceUrl: string, title: string | undefined, messages: ExtractedConversationMessage[], warnings: string[] = []): ConversationCaptureResult {
  const cleaned = dedupeMessages(messages.filter((m) => m.markdown.trim() || m.attachments.length > 0));
  return {
    ok: cleaned.length > 0,
    platform,
    sourceUrl,
    title,
    messages: cleaned,
    warnings,
    partial: warnings.some((w) => /partial|visible|accessible/i.test(w)),
    error: cleaned.length > 0 ? undefined : 'No conversation messages found on this page.',
  };
}

export function inferFilenameFromUrl(url: string, fallback = 'attachment'): string {
  try {
    const base = typeof location !== 'undefined' ? location.href : 'https://example.com';
    const u = new URL(url, base);
    const name = decodeURIComponent(u.pathname.split('/').pop() || '').trim();
    return name || fallback;
  } catch {
    return fallback;
  }
}

export function guessMimeFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.csv')) return 'text/csv';
  return 'application/octet-stream';
}

export function isLikelyUiAsset(img: HTMLImageElement): boolean {
  const alt = (img.getAttribute('alt') || '').toLowerCase();
  const src = (img.getAttribute('src') || '').toLowerCase();
  if (alt.includes('avatar') || alt.includes('profile') || alt.includes('icon')) return true;
  if (src.includes('avatar') || src.includes('icon') || src.includes('logo')) return true;
  const w = img.naturalWidth || img.width || Number(img.getAttribute('width') || 0) || 0;
  const h = img.naturalHeight || img.height || Number(img.getAttribute('height') || 0) || 0;
  if (w > 0 && h > 0 && (w < 48 || h < 48)) return true;
  return false;
}

export function collectMessageAttachments(root: HTMLElement, sourceUrl: string): ExtractedConversationAttachment[] {
  const out: ExtractedConversationAttachment[] = [];
  const seen = new Set<string>();
  for (const img of Array.from(root.querySelectorAll('img'))) {
    if (isLikelyUiAsset(img as HTMLImageElement)) continue;
    const src = (img as HTMLImageElement).currentSrc || (img as HTMLImageElement).src || img.getAttribute('src') || '';
    if (!src || src.startsWith('data:image/svg')) continue;
    const key = `img|${src}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const filename = inferFilenameFromUrl(src, 'image');
    out.push({
      id: `att_${simpleHash(src)}`,
      filename: filename.includes('.') ? filename : `${filename}.png`,
      mimeType: guessMimeFromName(filename),
      sourceUrl,
      originalUrl: src,
      kind: 'image',
      status: 'available',
    });
  }
  for (const a of Array.from(root.querySelectorAll('a[href]'))) {
    const href = (a as HTMLAnchorElement).href || a.getAttribute('href') || '';
    if (!href) continue;
    const text = (a.textContent || '').trim();
    const looksFile = /download|attachment|file|pdf|\.pdf($|\?)|\.docx?($|\?)|\.txt($|\?)|\.csv($|\?)|\.zip($|\?)/i.test(href + ' ' + text + ' ' + (a.getAttribute('download') || ''));
    if (!looksFile) continue;
    const key = `file|${href}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const filename = a.getAttribute('download') || inferFilenameFromUrl(href, 'attachment');
    out.push({
      id: `att_${simpleHash(href)}`,
      filename,
      mimeType: guessMimeFromName(filename),
      sourceUrl,
      originalUrl: href,
      kind: 'file',
      status: 'available',
      note: 'Original bytes may require an authenticated browser request.',
    });
  }
  return out;
}

function simpleHash(value: string): string {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = ((h << 5) - h) + value.charCodeAt(i) | 0;
  return Math.abs(h).toString(36);
}

export function elementToMarkdown(el: HTMLElement): string {
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('button, [role="button"], svg, nav, menu').forEach((n) => n.remove());
  const parts: string[] = [];

  function walk(node: Node) {
    if (node.nodeType === 3) { // TEXT_NODE
      const t = node.textContent ?? '';
      if (t) parts.push(t);
      return;
    }
    if (!(node.nodeType === 1)) return; // ELEMENT_NODE
    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();
    if (tag === 'br') { parts.push('\n'); return; }
    if (tag === 'pre') {
      const code = element.querySelector('code');
      const lang = (code?.className?.match(/language-([a-z0-9_+-]+)/i)?.[1] || '').trim();
      const text = (code?.textContent ?? element.textContent ?? '').replace(/\n$/, '');
      parts.push(`\n\`\`\`${lang}\n${text}\n\`\`\`\n`);
      return;
    }
    if (tag === 'code' && element.parentElement?.tagName.toLowerCase() !== 'pre') {
      parts.push('`' + (element.textContent ?? '') + '`');
      return;
    }
    if (tag === 'li') {
      const parent = element.parentElement;
      if (parent?.tagName.toLowerCase() === 'ol') {
        const index = Array.from(parent.children).filter((c) => c.tagName.toLowerCase() === 'li').indexOf(element) + 1;
        parts.push(`\n${index}. `);
      } else {
        parts.push('\n- ');
      }
      Array.from(element.childNodes).forEach(walk); parts.push('\n'); return;
    }
    if (/^h[1-6]$/.test(tag)) { parts.push('\n' + '#'.repeat(Number(tag[1])) + ' '); Array.from(element.childNodes).forEach(walk); parts.push('\n'); return; }
    if (tag === 'blockquote') {
      const inner: string[] = [];
      const prev = parts.length;
      Array.from(element.childNodes).forEach(walk);
      for (let i = prev; i < parts.length; i++) inner.push(parts[i] ?? '');
      parts.length = prev;
      const quoted = inner.join('').trim().split('\n').map((l) => `> ${l}`).join('\n');
      parts.push(`\n${quoted}\n`);
      return;
    }
    if (tag === 'hr') { parts.push('\n\n---\n\n'); return; }
    if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article' || tag === 'ul' || tag === 'ol' || tag === 'table' || tag === 'thead' || tag === 'tbody' || tag === 'tr') {
      parts.push('\n');
      Array.from(element.childNodes).forEach(walk);
      parts.push('\n');
      return;
    }
    if (tag === 'a') {
      const href = element.getAttribute('href') || '';
      const text = (element.textContent || '').trim();
      parts.push(href ? `[${text || href}](${href})` : text);
      return;
    }
    if (tag === 'td' || tag === 'th') { Array.from(element.childNodes).forEach(walk); parts.push(' | '); return; }
    Array.from(element.childNodes).forEach(walk);
  }

  walk(clone);
  return parts.join('')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
