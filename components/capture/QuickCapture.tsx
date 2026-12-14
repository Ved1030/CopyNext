import { TextSelect, Camera, FileUp, ClipboardPaste } from 'lucide-react';
import { cn } from '../ui/primitives';
import { Button } from '../ui/primitives';

interface QuickCaptureProps {
  onSaveSelection: () => void;
  onScreenshot: () => void;
  onAddFiles: (files: FileList | File[]) => void;
  onPasteContent: () => void;
  onFileInputClick: () => void;
  disabled?: {
    saveSelection?: boolean;
    screenshot?: boolean;
    addFiles?: boolean;
    pasteContent?: boolean;
  };
  titles?: {
    saveSelection?: string;
    screenshot?: string;
    addFiles?: string;
    pasteContent?: string;
  };
  capturing?: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

export function QuickCapture({
  onSaveSelection,
  onScreenshot,
  onAddFiles,
  onPasteContent,
  onFileInputClick,
  disabled = {},
  titles = {},
  capturing,
  fileInputRef,
}: QuickCaptureProps) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button
        variant="secondary"
        size="sm"
        onClick={onSaveSelection}
        disabled={disabled.saveSelection}
        className="h-9 justify-center"
        title={titles.saveSelection}
      >
        <TextSelect size={13} />Save selection
      </Button>
      <Button
        variant="secondary"
        size="sm"
        onClick={onScreenshot}
        disabled={disabled.screenshot || capturing}
        className="h-9 justify-center"
        title={titles.screenshot}
      >
        <Camera size={13} />{capturing ? 'Capturing…' : 'Screenshot'}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        onClick={onFileInputClick}
        disabled={disabled.addFiles}
        className="h-9 justify-center"
        title={titles.addFiles}
      >
        <FileUp size={13} />Add files
      </Button>
      <Button
        variant="secondary"
        size="sm"
        onClick={onPasteContent}
        disabled={disabled.pasteContent}
        className="h-9 justify-center"
        title={titles.pasteContent}
      >
        <ClipboardPaste size={13} />Paste content
      </Button>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => { if (e.target.files) onAddFiles(e.target.files); e.target.value = ''; }}
      />
    </div>
  );
}