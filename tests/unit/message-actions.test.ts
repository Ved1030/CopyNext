import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { collectAffectedMessageContainers, collectInitialMessageContainers, isCopyNextOwnedNode, MAX_MESSAGE_ACTION_BATCH } from '@/adapters/message-actions';

function docFrom(body: string) {
  return parseHTML(`<!doctype html><html><body>${body}</body></html>`).document as unknown as Document;
}

describe('incremental message action discovery', () => {
  it('bounds initial processing for large synthetic conversations', () => {
    const document = docFrom(Array.from({ length: 100 }, (_, i) => `<article data-chatgpt-assistant-response="true" data-chatgpt-selection-message-id="a-${i}"><div data-response-body>Answer ${i}</div></article>`).join(''));
    expect(collectInitialMessageContainers(document)).toHaveLength(MAX_MESSAGE_ACTION_BATCH);
  });

  it('processes only a newly added message and ignores CopyNext-owned mutations', () => {
    const document = docFrom('<main><article data-chatgpt-assistant-response="true"><div data-response-body>Existing</div></article></main>');
    const added = document.createElement('article');
    added.setAttribute('data-chatgpt-assistant-response', 'true');
    const owned = document.createElement('button');
    owned.dataset.copynextOwned = 'true';
    added.appendChild(owned);
    const affected = collectAffectedMessageContainers([added]);
    expect(affected).toHaveLength(1);
    expect(affected[0]).toBe(added);
    expect(isCopyNextOwnedNode(owned)).toBe(true);
    expect(collectAffectedMessageContainers([owned])).toHaveLength(0);
  });

  it('does not return nested assistant wrappers twice', () => {
    const document = docFrom('<article data-chatgpt-assistant-response="true"><div data-chatgpt-assistant-response="true"><div data-response-body>Answer</div></div></article>');
    expect(collectInitialMessageContainers(document)).toHaveLength(1);
  });
});
