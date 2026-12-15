import { isWritableEditor, setNativeInputValue } from './composer-resolver';
import type { InsertMode } from '@/types';

function readText(editor: HTMLElement): string {
  if (/^(INPUT|TEXTAREA)$/.test(editor.tagName)) return (editor as HTMLInputElement | HTMLTextAreaElement).value;
  // contenteditable: innerText preserves visible line breaks better than textContent
  return editor.innerText ?? editor.textContent ?? '';
}

function normalizeText(value: string): string {
  return (value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function expectedText(existing: string, addition: string, mode: InsertMode): string {
  if (mode === 'replace') return addition;
  if (!existing) return addition;
  const sep = existing.endsWith('\n') ? '\n' : '\n\n';
  return `${existing}${sep}${addition}`;
}

function textLooksInserted(current: string, expected: string, addition: string, mode: InsertMode): boolean {
  const nCurrent = normalizeText(current);
  const nExpected = normalizeText(expected);
  const nAddition = normalizeText(addition);
  if (!nCurrent) return false;
  if (nCurrent === nExpected) return true;
  if (nAddition && nCurrent.includes(nAddition)) {
    if (mode === 'replace') return true;
    return true;
  }
  // Some editors normalize aggressively; accept if >=80% of addition tokens appear in order as a loose fallback.
  const tokens = nAddition.split(/\s+/).filter((t) => t.length >= 3).slice(0, 12);
  if (tokens.length >= 4) {
    let idx = 0; let hits = 0;
    for (const t of tokens) { const found = nCurrent.indexOf(t.toLowerCase(), idx); if (found >= 0) { hits++; idx = found + t.length; } }
    if (hits / tokens.length >= 0.8) return true;
  }
  return false;
}

async function waitForComposerSettle(resolve: () => HTMLElement | null, expected: string, addition: string, mode: InsertMode) {
  const deadline = Date.now() + 1800;
  let last: HTMLElement | null = null;
  let lastValue = '';
  let stableCount = 0;
  while (Date.now() < deadline) {
    const current = resolve();
    if (current && isWritableEditor(current, { allowSearchFields: true })) {
      const value = readText(current);
      if (textLooksInserted(value, expected, addition, mode)) return { editor: current, value, ok: true, stable: true };
      if (last === current && value === lastValue) stableCount++; else stableCount = 0;
      last = current; lastValue = value;
      // If DOM has settled for a bit but not matched, keep waiting briefly for framework hydration.
      if (stableCount >= 4 && normalizeText(value).includes(normalizeText(addition))) return { editor: current, value, ok: true, stable: true };
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  const current = resolve();
  if (current && isWritableEditor(current, { allowSearchFields: true })) {
    const value = readText(current);
    return { editor: current, value, ok: textLooksInserted(value, expected, addition, mode), stable: stableCount >= 2 };
  }
  return { editor: last, value: lastValue || (last ? readText(last) : ''), ok: false, stable: false };
}

export type InsertComposerResult = {
  ok: boolean;
  verified?: boolean;
  textPresent?: boolean;
  reason?: string;
  error?: string;
  warning?: string;
};

export async function insertComposerText(resolve: () => HTMLElement | null, text: string, mode: InsertMode): Promise<InsertComposerResult> {
  const editor = resolve();
  if (!editor) return { ok: false, reason: 'no-editor', textPresent: false, error: 'No writable field was found. Click the destination field and try again.' };
  if (!isWritableEditor(editor, { allowSearchFields: true })) return { ok: false, reason: 'changed', textPresent: false, error: 'Destination field changed before insertion. Nothing was inserted.' };

  const existing = readText(editor);
  const addition = text;
  const expected = expectedText(existing, addition, mode);
  const insertPayload = mode === 'append' && existing.trim() ? ((existing.endsWith('\n') ? '\n' : '\n\n') + addition) : addition;
  const nAddition = normalizeText(addition);
  if (!nAddition) return { ok: true, verified: true, textPresent: false };

  editor.focus();
  if (/^(INPUT|TEXTAREA)$/.test(editor.tagName)) {
    setNativeInputValue(editor as HTMLInputElement | HTMLTextAreaElement, expected);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    const selection = editor.ownerDocument.defaultView?.getSelection();
    if (!selection) return { ok: false, reason: 'no-selection', textPresent: false, error: 'Browser editing is unavailable. Copy and paste manually.' };
    const range = editor.ownerDocument.createRange();
    range.selectNodeContents(editor);
    if (mode === 'append') range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    let inserted = false;
    try {
      inserted = editor.ownerDocument.execCommand('insertText', false, insertPayload);
    } catch {
      inserted = false;
    }
    if (!inserted) {
      try {
        if (mode === 'replace') {
          editor.textContent = expected;
        } else {
          const sep = existing.endsWith('\n') ? '\n' : '\n\n';
          editor.appendChild(editor.ownerDocument.createTextNode((existing ? sep : '') + addition));
        }
        editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: insertPayload, inputType: 'insertText' }));
        editor.dispatchEvent(new Event('change', { bubbles: true }));
        inserted = true;
      } catch {
        return { ok: false, reason: 'insert-failed', textPresent: false, error: 'The destination rejected text insertion. Copy and paste manually.' };
      }
    }
  }

  const settled = await waitForComposerSettle(resolve, expected, addition, mode);
  if (settled.ok) return { ok: true, verified: true, textPresent: true };
  const visible = normalizeText(settled.value);
  const textPresent = !!nAddition && visible.includes(nAddition);
  if (settled.editor && isWritableEditor(settled.editor, { allowSearchFields: true }) && textPresent) {
    return { ok: true, verified: false, textPresent: true, warning: 'Text inserted, but the page reformatted it.' };
  }
  return {
    ok: false,
    verified: false,
    textPresent,
    reason: 'unverified',
    error: textPresent
      ? 'Text appears in the destination, but insertion could not be fully verified. Review before sending.'
      : 'Text insertion could not be verified in the destination field. Review the page before retrying.',
  };
}
