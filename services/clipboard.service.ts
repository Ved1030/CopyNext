import { createSelectionConverter } from '@/utils/selection-markdown';
import { saveCaptureToCollection, saveFilesToCollection } from './capture.service';

export async function saveClipboard(collectionId: string, items: ClipboardItem[]) {
  for (const item of items) {
    const binaryTypes = item.types.filter((type) => !['text/html', 'text/plain'].includes(type));
    for (const type of binaryTypes) {
      const blob = await item.getType(type);
      await saveFilesToCollection(collectionId, [new File([blob], `clipboard-${Date.now()}.${type.split('/')[1] || 'bin'}`, { type })]);
    }
    const type = item.types.includes('text/html') ? 'text/html' : item.types.includes('text/plain') ? 'text/plain' : null;
    if (type) {
      const text = await (await item.getType(type)).text();
      await savePastedText(collectionId, type === 'text/html' ? text : '', type === 'text/plain' ? text : '');
    }
  }
}

export async function savePastedText(collectionId: string, html: string, plain: string) {
  const converter = createSelectionConverter();
  const content = html ? converter.turndown(html) : plain;
  if (content) await saveCaptureToCollection(collectionId, { type: html ? 'markdown' : 'text', content });
}
