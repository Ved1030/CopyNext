import { TextSelect, Camera, FileUp, ClipboardPaste } from 'lucide-react';
import { Button } from '../ui/primitives';

interface QuickCaptureProps {
  onSavePrompt: () => void;
  onSaveSelection: () => void;
  onScreenshot: () => void;
  onAddFiles: (files: FileList | File[]) => void;
  onPasteContent: () => void;
  onFileInputClick: () => void;
  disabled?: { savePrompt?: boolean; saveSelection?: boolean; screenshot?: boolean; addFiles?: boolean; pasteContent?: boolean; };
  titles?: { savePrompt?: string; saveSelection?: string; screenshot?: string; addFiles?: string; pasteContent?: string; };
  capturing?: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

export function QuickCapture({ onSavePrompt, onSaveSelection, onScreenshot, onAddFiles, onPasteContent, onFileInputClick, disabled = {}, titles = {}, capturing, fileInputRef }: QuickCaptureProps) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="secondary" size="sm" onClick={onSavePrompt} disabled={disabled.savePrompt} className="justify-start" title={titles.savePrompt}>
        Save prompt
      </Button>
      <Button variant="secondary" size="sm" onClick={onSaveSelection} disabled={disabled.saveSelection} className="justify-start" title={titles.saveSelection}>
        <TextSelect size={14} className="text-[var(--color-text-secondary)]" />Save selection
      </Button>
      <Button variant="secondary" size="sm" onClick={onScreenshot} disabled={disabled.screenshot || capturing} className="justify-start" title={titles.screenshot}>
        <Camera size={14} className="text-[var(--color-text-secondary)]" />{capturing ? 'Capturing...' : 'Screenshot'}
      </Button>
      <Button variant="secondary" size="sm" onClick={onFileInputClick} disabled={disabled.addFiles} className="justify-start" title={titles.addFiles}>
        <FileUp size={14} className="text-[var(--color-text-secondary)]" />Add files
      </Button>
      <Button variant="secondary" size="sm" onClick={onPasteContent} disabled={disabled.pasteContent} className="justify-start" title={titles.pasteContent}>
        <ClipboardPaste size={14} className="text-[var(--color-text-secondary)]" />Paste content
      </Button>
      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(e) => { if (e.target.files) onAddFiles(e.target.files); e.target.value = ''; }} />
    </div>
  );
}
