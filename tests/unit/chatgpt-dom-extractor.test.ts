import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { extractChatGPTConversation, extractChatGPTMessage } from '@/adapters/chatgpt.adapter';

function docFrom(html: string) {
  const { document } = parseHTML(`<!doctype html><html><head><title>ChatGPT Conversation</title></head><body>${html}</body></html>`);
  return document as unknown as Document;
}

describe('ChatGPT DOM extraction', () => {
  it('extracts one assistant message without surrounding transcript content', () => {
    const document = docFrom('<div data-chatgpt-assistant-response="true" data-chatgpt-selection-message-id="a-one"><div data-response-body><div data-markdown-text-style="assistant-message"><h2>Only this answer</h2><pre><code class="language-ts">const answer = 1;</code></pre></div></div></div><div data-chatgpt-assistant-response="true"><div data-response-body><p>Other answer</p></div></div>');
    const node = document.querySelector('[data-chatgpt-selection-message-id="a-one"]') as HTMLElement;
    const result = extractChatGPTMessage(node, 'https://chatgpt.com/c/1');
    expect(result?.id).toBe('a-one');
    expect(result?.markdown).toContain('Only this answer');
    expect(result?.markdown).toContain('const answer = 1');
    expect(result?.markdown).not.toContain('Other answer');
  });

  it('captures a verified legacy user message individually', () => {
    const document = docFrom('<article data-message-author-role="user" data-message-id="u-one"><div class="whitespace-pre-wrap"><p>User-only prompt</p></div></article>');
    const node = document.querySelector('[data-message-author-role="user"]') as HTMLElement;
    const result = extractChatGPTMessage(node, 'https://chatgpt.com/c/1');
    expect(result).toMatchObject({ id: 'u-one', role: 'user', markdown: 'User-only prompt' });
  });
  it('extracts legacy role-based messages and preserves content', () => {
    const document = docFrom(`
      <nav>Sidebar</nav>
      <main>
        <article data-message-author-role="user" data-message-id="u1">
          <div class="whitespace-pre-wrap"><p>Hello</p><p>How do I do X?</p></div>
        </article>
        <article data-message-author-role="assistant" data-message-id="a1">
          <div class="markdown">
            <p>Use this:</p>
            <pre><code class="language-ts">const x: number = 1
console.log(x)</code></pre>
            <ul><li>One</li><li>Two</li></ul>
            <table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>
            <img src="https://cdn.example.com/image.png" alt="diagram" width="256" height="256" />
            <a href="https://cdn.example.com/report.pdf">report.pdf</a>
          </div>
        </article>
        <article data-message-author-role="assistant" data-message-id="a1"><div class="markdown">Duplicate nested copy</div></article>
        <button>Copy</button>
      </main>
    `);
    const res = extractChatGPTConversation(document, 'https://chatgpt.com/c/123');
    expect(res.ok).toBe(true);
    expect(res.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(res.messages[0]?.markdown).toContain('Hello');
    expect(res.messages[1]?.markdown).toContain('```ts');
    expect(res.messages[1]?.markdown).toContain('const x: number = 1');
    expect(res.messages[1]?.markdown).toContain('- One');
    expect(res.messages[1]?.markdown).toMatch(/A\s*\|/);
    expect(res.messages[1]?.attachments.some((a) => a.kind === 'image')).toBe(true);
    expect(res.messages[1]?.attachments.some((a) => a.filename.includes('report.pdf'))).toBe(true);
    expect(res.messages.some((m) => m.markdown.includes('Sidebar'))).toBe(false);
    expect(res.messages.filter((m) => m.id === 'a1').length).toBe(1);
  });

  it('extracts current ChatGPT assistant structure and dedupes nested response wrappers', () => {
    const document = docFrom(`
      <main>
        <div data-virtualized-turn="1">
          <article data-turn-key="turn-1" data-content-search-turn-key="conv:turn-1">
            <div data-turn-transcript="live" data-talvt-turn-state="complete">
              <div data-transcript-key="assistant-item">
                <section data-local-conversation-final-assistant="true" data-turn-response="answer">
                  <div data-chatgpt-assistant-response="true"
                       data-content-search-unit-key="unit-1"
                       data-chatgpt-search-message-ids="msg-1"
                       data-final-response="true">
                    <div data-response-body>
                      <div data-markdown-text-style="assistant-message"
                           data-dil-response="true"
                           data-dil-message-id="msg-1"
                           data-dil-source-message-id="msg-1-src"
                           data-markdown-copy="contents"
                           data-chatgpt-selection-message-id="msg-1">
                        <h2>Title</h2>
                        <p>Hello <strong>world</strong>.</p>
                        <ul><li>Item A</li><li>Item B</li></ul>
                        <pre><code class="language-js">console.log('ok')</code></pre>
                      </div>
                    </div>
                  </div>
                  <div data-chatgpt-assistant-response="true"><div data-response-body><div data-markdown-text-style="assistant-message" data-chatgpt-selection-message-id="msg-1"><p>Hello world.</p></div></div></div>
                </section>
              </div>
            </div>
          </article>
        </div>
        <form><textarea>composer</textarea></form>
      </main>
    `);
    const res = extractChatGPTConversation(document, 'https://chatgpt.com/c/456');
    expect(res.ok).toBe(true);
    expect(res.messages).toHaveLength(1);
    expect(res.messages[0]?.role).toBe('assistant');
    expect(res.messages[0]?.id).toBe('msg-1');
    expect(res.messages[0]?.markdown).toContain('## Title');
    expect(res.messages[0]?.markdown).toContain('Hello');
    expect(res.messages[0]?.markdown).toContain('Item A');
    expect(res.messages[0]?.markdown).toContain('```js');
    expect(res.messages.some((m) => m.markdown.includes('composer'))).toBe(false);
    expect(res.warnings.some((w) => w.toLowerCase().includes('virtualized'))).toBe(true);
    expect(res.partial).toBe(true);
  });

  it('merges legacy user and current assistant without duplicating, preserves order', () => {
    const document = docFrom(`
      <main>
        <article data-message-author-role="user" data-message-id="u-1"><div class="whitespace-pre-wrap">User question</div></article>
        <article data-turn-key="turn-a">
          <div data-chatgpt-assistant-response="true" data-chatgpt-selection-message-id="a-1">
            <div data-response-body><div data-markdown-text-style="assistant-message"><p>Assistant answer</p></div></div>
          </div>
        </article>
      </main>
    `);
    const res = extractChatGPTConversation(document, 'https://chatgpt.com/c/789');
    expect(res.ok).toBe(true);
    expect(res.messages.map((m) => [m.role, m.id])).toEqual([['user', 'u-1'], ['assistant', 'a-1']]);
  });

  it('detects a user turn only when an explicit user transcript hint exists', () => {
    const document = docFrom(`
      <main>
        <article data-turn-key="turn-u">
          <div data-turn-transcript="live">
            <div data-transcript-key="user-item"><div class="whitespace-pre-wrap">Synthetic user question</div></div>
          </div>
        </article>
        <article data-turn-key="turn-a">
          <div data-chatgpt-assistant-response="true" data-chatgpt-selection-message-id="a-live">
            <div data-response-body><div data-markdown-text-style="assistant-message"><p>Synthetic assistant answer</p></div></div>
          </div>
        </article>
        <article data-turn-key="turn-unknown">
          <div data-turn-transcript="live"><div>Ambiguous turn without role hint</div></div>
        </article>
      </main>
    `);
    const res = extractChatGPTConversation(document, 'https://chatgpt.com/c/1');
    expect(res.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(res.messages[0]?.markdown).toContain('Synthetic user question');
    expect(res.messages[1]?.markdown).toContain('Synthetic assistant answer');
    expect(res.messages.some((m) => m.markdown.includes('Ambiguous turn'))).toBe(false);
  });

  it('extracts multiple assistant response containers in order', () => {
    const document = docFrom(`
      <main>
        <div data-chatgpt-assistant-response="true" data-chatgpt-selection-message-id="a1">
          <div data-response-body><div data-markdown-text-style="assistant-message"><p>First</p></div></div>
        </div>
        <div data-chatgpt-assistant-response="true" data-chatgpt-selection-message-id="a2">
          <div data-response-body><div data-markdown-text-style="assistant-message"><p>Second</p></div></div>
        </div>
      </main>
    `);
    const res = extractChatGPTConversation(document, 'https://chatgpt.com/c/2');
    expect(res.messages.map((m) => m.id)).toEqual(['a1', 'a2']);
    expect(res.messages.map((m) => m.role)).toEqual(['assistant', 'assistant']);
  });

  it('returns empty result when no messages exist', () => {
    const document = docFrom('<main><div>No chat here</div></main>');
    const res = extractChatGPTConversation(document, 'https://chatgpt.com/');
    expect(res.ok).toBe(false);
    expect(res.messages).toHaveLength(0);
  });

  it('preserves ordered lists, blockquotes and detects attachments in the current structure', () => {
    const document = docFrom(`
      <main>
        <div data-chatgpt-assistant-response="true" data-chatgpt-selection-message-id="a-format">
          <div data-response-body>
            <div data-markdown-text-style="assistant-message">
              <p>Steps:</p>
              <ol><li>First</li><li>Second</li></ol>
              <blockquote>Quoted guidance</blockquote>
              <img src="https://cdn.example.com/diagram.png" alt="diagram" width="320" height="200" />
              <a href="https://cdn.example.com/notes.pdf" download>notes.pdf</a>
              <button>Copy</button>
            </div>
          </div>
        </div>
      </main>
    `);
    const res = extractChatGPTConversation(document, 'https://chatgpt.com/c/3');
    expect(res.messages).toHaveLength(1);
    const md = res.messages[0]?.markdown ?? '';
    expect(md).toContain('1. First');
    expect(md).toContain('2. Second');
    expect(md).toContain('> Quoted guidance');
    expect(md).not.toContain('Copy');
    expect(res.messages[0]?.attachments.some((a) => a.kind === 'image' && a.filename.includes('diagram'))).toBe(true);
    expect(res.messages[0]?.attachments.some((a) => a.filename.includes('notes.pdf'))).toBe(true);
  });
});
