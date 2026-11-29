import { useMemo, useRef } from 'react';
import { AlertCircle, CheckCircle2, Copy, Download, Upload } from 'lucide-react';
import { ModalShell } from './ModalShell';

export interface ImportExportModalProps {
  importMode: 'import' | 'export';
  importJsonText: string;
  setImportJsonText: (value: string) => void;
  onClose: () => void;
  onImport: () => void;
  showToast: (msg: string) => void;
}

export function ImportExportModal({
  importMode,
  importJsonText,
  setImportJsonText,
  onClose,
  onImport,
  showToast,
}: ImportExportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => {
    const trimmed = importJsonText.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return { ok: true as const, apps: parsed.length, refs: 0, asmts: 0 };
      }
      if (parsed && typeof parsed === 'object') {
        const apps = Array.isArray(parsed.applications) ? parsed.applications.length : 0;
        const refs = Array.isArray(parsed.referrals) ? parsed.referrals.length : 0;
        const asmts = Array.isArray(parsed.assessments) ? parsed.assessments.length : 0;
        return { ok: true as const, apps, refs, asmts };
      }
      return { ok: false as const, error: 'JSON must be an array or an object.' };
    } catch {
      return { ok: false as const, error: 'Invalid JSON syntax — check commas and quotes.' };
    }
  }, [importJsonText]);

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportJsonText(reader.result);
        showToast(`Loaded ${file.name}`);
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([importJsonText || '{}'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jobradar-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded JSON backup file.');
  };

  return (
    <ModalShell
      title={importMode === 'export' ? 'Export JSON Backup' : 'Import Job-Hunt JSON Data'}
      subtitle={
        importMode === 'export'
          ? 'Download or copy your complete tracker snapshot'
          : 'Upload a .json file or paste JSON — duplicates are skipped automatically'
      }
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <div className="p-5 space-y-3.5 overflow-y-auto min-h-0 jr-scroll">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-stone-600 flex-1 min-w-[220px]">
            Accepts an array of applications or{' '}
            <code className="text-emerald-700 font-mono">
              {'{ applications, referrals, assessments }'}
            </code>
            .
          </p>
          {importMode === 'import' && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="jr-btn jr-btn-soft jr-btn-sm"
              >
                <Upload className="w-3.5 h-3.5" />
                Choose .json File
              </button>
            </>
          )}
        </div>

        <textarea
          rows={10}
          value={importJsonText}
          onChange={(e) => setImportJsonText(e.target.value)}
          placeholder='{"applications": [...], "referrals": [...], "assessments": [...]}'
          className="jr-input font-mono !text-xs leading-relaxed"
        />

        {preview && (
          <div
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold border ${
              preview.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-700'
            }`}
          >
            {preview.ok ? (
              <>
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Valid JSON · {preview.apps} applications, {preview.refs} referrals, {preview.asmts} assessments
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{preview.error}</span>
              </>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-200">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                try {
                  navigator.clipboard.writeText(importJsonText);
                  showToast('Copied JSON to clipboard.');
                } catch {
                  showToast('Select and copy the JSON text.');
                }
              }}
              className="jr-btn jr-btn-ghost jr-btn-sm"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy JSON
            </button>
            {importMode === 'export' && (
              <button
                type="button"
                onClick={handleDownloadJson}
                className="jr-btn jr-btn-soft jr-btn-sm"
              >
                <Download className="w-3.5 h-3.5" />
                Download .json
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="jr-btn jr-btn-ghost jr-btn-sm !h-9 !px-4"
            >
              Close
            </button>
            {importMode === 'import' && (
              <button
                type="button"
                onClick={onImport}
                disabled={preview !== null && !preview.ok}
                className="jr-btn jr-btn-primary jr-btn-sm !h-9 !px-4 disabled:opacity-50"
              >
                Import JSON Data
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
