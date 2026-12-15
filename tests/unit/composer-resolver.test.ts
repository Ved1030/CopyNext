import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { resolveComposerForPlatform, resolveFileInputForComposer } from '@/adapters/composer-resolver';
import { chatgptAdapter } from '@/adapters/site-adapters';

function docFrom(body: string) {
  return parseHTML(`<!doctype html><html><body>${body}</body></html>`).document as unknown as Document;
}

describe('safe destination composer resolution', () => {
  it('chooses the semantic ChatGPT prompt over an earlier editable writing block', () => {
    const doc = docFrom('<article data-chatgpt-assistant-response="true"><div contenteditable="true" aria-label="Writing block">Do not edit me</div></article><form><div id="prompt-textarea" contenteditable="true" data-testid="prompt-textarea"><button type="submit" aria-label="Send message">Send</button></div><input type="file" /></form>');
    const composer = resolveComposerForPlatform('chatgpt', doc);
    expect(composer?.id).toBe('prompt-textarea');
    expect(doc.querySelector('[aria-label="Writing block"]')?.textContent).toBe('Do not edit me');
    expect(resolveFileInputForComposer(composer)?.type).toBe('file');
  });

  it('excludes hidden, disabled, read-only and message-editing fields', () => {
    const doc = docFrom('<input id="hidden" aria-label="Message" type="text" hidden><textarea id="disabled" aria-label="Message" disabled></textarea><textarea id="readonly" aria-label="Message" readonly></textarea><article data-chatgpt-assistant-response="true"><div id="editing" contenteditable="true" aria-label="Message">Existing response edit</div></article><form><textarea id="valid" aria-label="Message"></textarea></form>');
    expect(resolveComposerForPlatform('chatgpt', doc)?.id).toBe('valid');
  });

  it('fails safely when generic candidates are ambiguous', () => {
    const doc = docFrom('<textarea aria-label="Message one"></textarea><textarea aria-label="Message two"></textarea>');
    expect(resolveComposerForPlatform('generic', doc)).toBeNull();
  });

  it('scopes Claude file inputs to the resolved composer', () => {
    const doc = docFrom('<input id="unrelated" type="file"><fieldset><div contenteditable="true" data-testid="composer"><input id="composer-file" type="file"></div></fieldset>');
    const composer = resolveComposerForPlatform('claude', doc);
    expect(composer?.getAttribute('data-testid')).toBe('composer');
    expect(resolveFileInputForComposer(composer)?.id).toBe('composer-file');
  });

  it('returns no composer when only broad editors are present', () => {
    const doc = docFrom('<div contenteditable="true" class="ProseMirror">Document editor</div><input type="search" value="Search">');
    expect(resolveComposerForPlatform('generic', doc)).toBeNull();
  });

  it('uses the shared Generic fallback when a platform hint has no matching selector', () => {
    const doc = docFrom('<div contenteditable="true" aria-label="Build prompt"></div>');
    expect(resolveComposerForPlatform('lovable', doc)?.getAttribute('aria-label')).toBe('Build prompt');
  });

  it('inserts into the verified composer while leaving a response writing block unchanged', async () => {
    const doc = docFrom('<article data-chatgpt-assistant-response="true"><div id="writing" contenteditable="true" aria-label="Writing block">Do not edit me</div></article><form><div id="prompt-textarea" contenteditable="true" data-testid="prompt-textarea">Existing prompt</div></form>');
    const page = doc.defaultView as any;
    // Linkedom's innerText does not model Chromium's rendered line breaks.
    const prompt = doc.querySelector('#prompt-textarea')!;
    Object.defineProperty(prompt, 'innerText', { get: () => prompt.textContent });
    const globals = globalThis as any;
    const previous = { document: globals.document, window: globals.window, HTMLElement: globals.HTMLElement, HTMLInputElement: globals.HTMLInputElement, HTMLTextAreaElement: globals.HTMLTextAreaElement, InputEvent: globals.InputEvent };
    Object.assign(globals, { document: doc, window: page, HTMLElement: page.HTMLElement, HTMLInputElement: page.HTMLInputElement, HTMLTextAreaElement: page.HTMLTextAreaElement, InputEvent: page.InputEvent });
    (doc as any).execCommand = (_command: string, _ui: boolean, value: string) => {
      const target = doc.querySelector('#prompt-textarea')!;
      target.textContent = appendMode ? target.textContent + value : value;
      return true;
    };
    let appendMode = true;
    (page as any).getSelection = () => ({ removeAllRanges() {}, addRange() {} });
    (doc as any).createRange = () => ({ selectNodeContents() {}, collapse() {} });
    try {
      const append = await chatgptAdapter.insertText('Added text', 'append');
      expect(append.ok).toBe(true);
      expect(doc.querySelector('#writing')?.textContent).toBe('Do not edit me');
      expect(doc.querySelector('#prompt-textarea')?.textContent).toContain('Existing prompt\n\nAdded text');
      appendMode = false;
      const replace = await chatgptAdapter.insertText('Replacement', 'replace');
      expect(replace.ok).toBe(true);
      expect(doc.querySelector('#prompt-textarea')?.textContent).toBe('Replacement');
    } finally {
      Object.assign(globals, previous);
    }
  });
});
