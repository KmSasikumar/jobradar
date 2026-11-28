import { Copy, X } from 'lucide-react';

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
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-stone-300 rounded-2xl w-full max-w-2xl my-auto max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 bg-stone-200/80 border-b border-stone-300">
          <h2 className="text-base font-bold text-stone-900">
            {importMode === 'export'
              ? 'Export JSON Backup'
              : 'Bulk Import Real Job-Hunt JSON Data'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-stone-500 hover:text-stone-900 p-2 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-3.5 overflow-y-auto min-h-0">
          <p className="text-xs text-stone-600">
            Paste either a JSON array of applications OR an object with{' '}
            <code className="text-emerald-700">
              {'{ "applications": [...], "referrals": [...], "assessments": [...] }'}
            </code>
            . Existing records are preserved and duplicates (same{' '}
            <strong>company + role + dateApplied</strong>) are skipped
            automatically.
          </p>

          <textarea
            rows={10}
            value={importJsonText}
            onChange={(e) => setImportJsonText(e.target.value)}
            placeholder='{"applications": [...], "referrals": [...], "assessments": [...]}'
            className="w-full p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono text-stone-900"
          />

          <div className="flex items-center justify-between pt-2 border-t border-stone-200">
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-stone-200 text-stone-800"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy JSON
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-stone-200 text-stone-600"
              >
                Close
              </button>
              {importMode === 'import' && (
                <button
                  type="button"
                  onClick={onImport}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-800 hover:bg-emerald-800 text-white"
                >
                  Import JSON Data
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
