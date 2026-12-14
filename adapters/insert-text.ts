import { isWritableEditor, setNativeInputValue } from './composer-resolver';
import type { InsertMode } from '@/types';

function readText(editor: HTMLElement): string {
  return /^(INPUT|TEXTAREA)$/.test(editor.tagName)
    ? (editor as HTMLInputElement).value : editor.innerText ?? editor.textContent ?? '';
}

export async function insertComposerText(resolve: () => HTMLElement | null, text: string, mode: InsertMode) {
  const editor = resolve();
  if (!editor) return { ok: false, error: 'No unique writable prompt composer identified. Copy the selected text and paste it manually.' };
  if (resolve() !== editor || !isWritableEditor(editor)) return { ok: false, error: 'Composer changed before insertion. Nothing was inserted.' };
  const existing = readText(editor);
  const addition = mode === 'append' && existing ? `\n\n${text}` : text;
  const expected = mode === 'append' ? existing + addition : text;
  editor.focus();
  if (/^(INPUT|TEXTAREA)$/.test(editor.tagName)) {
    setNativeInputValue(editor as HTMLInputElement, expected);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    const selection = editor.ownerDocument.defaultView?.getSelection();
    if (!selection) return { ok: false, error: 'Browser editing is unavailable. Copy and paste manually.' };
    const range = editor.ownerDocument.createRange();
    range.selectNodeContents(editor);
    if (mode === 'append') range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    try {
      if (!editor.ownerDocument.execCommand('insertText', false, addition)) return { ok: false, error: 'The destination rejected browser text insertion. Copy and paste manually.' };
    } catch {
      return { ok: false, error: 'The destination does not support browser text insertion. Copy and paste manually.' };
    }
  }
  // Allow the site's state update/render to settle; never repeat an insertion.
  await new Promise((resolve) => setTimeout(resolve, 150));
  const current = resolve();
  // Chromium may expose an extra visual blank line between inserted block nodes.
  // Compare the entire content, allowing paragraph-spacing differences only.
  const normalize = (value: string) => value.replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').replace(/\n{2,}/g, '\n\n');
  const ok = !!current && isWritableEditor(current) && normalize(readText(current)) === normalize(expected);
  return { ok, error: ok ? undefined : 'Inserted text did not persist in the intended composer. Inspect the page before retrying or pasting manually.' };
}
