import { File as FileIcon, FolderOpen, Send, UploadCloud, X } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { formatBytes, getFileCategory } from '../utils/format';

interface FileDropZoneProps {
  connected: boolean;
  peerName: string | null;
  onSendFiles: (files: File[]) => void;
}

export function FileDropZone({ connected, peerName, onSendFiles }: FileDropZoneProps) {
  const [dragging, setDragging] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const addFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming).filter((f) => f.size >= 0);
    if (!arr.length) return;
    setStagedFiles((prev) => [...prev, ...arr]);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const removeStaged = (index: number) => {
    setStagedFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSend = () => {
    if (!stagedFiles.length || !connected) return;
    onSendFiles(stagedFiles);
    setStagedFiles([]);
  };

  const totalStagedBytes = stagedFiles.reduce((sum, f) => sum + f.size, 0);

  return (
    <section
      aria-label="File selection"
      className="rounded-2xl border border-[#E6E6E1] bg-white p-5 sm:p-6 dark:border-[#2E2E2B] dark:bg-[#1C1C1A]"
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors ${
          dragging
            ? 'border-[#141413] bg-[#F4F4F2] dark:border-[#F2F2EE] dark:bg-[#252522]'
            : 'border-[#D4D4CE] bg-[#FAFAF8] hover:border-[#A8A8A0] dark:border-[#40403C] dark:bg-[#141413]/60 dark:hover:border-[#575752]'
        }`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#E6E6E1] bg-white text-[#141413] dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#F2F2EE]">
          <UploadCloud className="h-5 w-5 stroke-[1.7]" />
        </div>

        <p className="mt-4 text-base font-semibold text-[#141413] dark:text-[#F2F2EE]">
          Drop files to send
        </p>
        <p className="mt-1 text-xs text-[#787872] dark:text-[#808078]">
          {connected && peerName
            ? `Sending directly to ${peerName}`
            : 'Videos, photos, archives — any size'}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer rounded-lg bg-[#141413] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#2C2C29] dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
          >
            Choose files
          </button>
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E6E6E1] bg-white px-4 py-2.5 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F4F4F2] dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#F2F2EE] dark:hover:bg-[#2E2E2B]"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Choose folder
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          webkitdirectory=""
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {stagedFiles.length > 0 && (
        <div className="mt-5 space-y-3 border-t border-[#E6E6E1] pt-5 dark:border-[#2E2E2B]">
          <div className="flex items-center justify-between text-xs text-[#787872] dark:text-[#808078]">
            <span>
              {stagedFiles.length} {stagedFiles.length === 1 ? 'file' : 'files'} ·{' '}
              <span className="font-mono tabular-nums text-[#141413] dark:text-[#F2F2EE]">
                {formatBytes(totalStagedBytes)}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setStagedFiles([])}
              className="cursor-pointer transition-colors hover:text-[#141413] dark:hover:text-[#F2F2EE]"
            >
              Clear
            </button>
          </div>

          <ul className="max-h-48 divide-y divide-[#E6E6E1] overflow-y-auto rounded-xl border border-[#E6E6E1] dark:divide-[#2E2E2B] dark:border-[#2E2E2B]">
            {stagedFiles.map((file, idx) => (
              <li
                key={`${file.name}-${file.size}-${idx}`}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileIcon className="h-4 w-4 shrink-0 text-[#787872] dark:text-[#808078]" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[#141413] dark:text-[#F2F2EE]">
                      {file.name}
                    </p>
                    <p className="text-[11px] text-[#787872] dark:text-[#808078]">
                      {getFileCategory(file.name, file.type)} ·{' '}
                      <span className="font-mono tabular-nums">{formatBytes(file.size)}</span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeStaged(idx)}
                  aria-label={`Remove ${file.name}`}
                  className="shrink-0 cursor-pointer rounded p-1 text-[#787872] hover:bg-[#F4F4F2] hover:text-[#141413] dark:text-[#808078] dark:hover:bg-[#252522] dark:hover:text-[#F2F2EE]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={handleSend}
            disabled={!connected}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#141413] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-[#2C2C29] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
          >
            <Send className="h-4 w-4" />
            {connected && peerName
              ? `Send ${stagedFiles.length === 1 ? 'file' : `${stagedFiles.length} files`}`
              : 'Connect a device to send'}
          </button>
        </div>
      )}
    </section>
  );
}
