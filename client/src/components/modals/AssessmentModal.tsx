import React from 'react';
import { X } from 'lucide-react';
import { AssessmentType } from '../../types/jobradar';
import { ASSESSMENT_TYPES } from '../../constants/jobradar';

export interface AssessmentFormState {
  title: string;
  company: string;
  role: string;
  type: AssessmentType;
  deadline: string;
  link: string;
  done: boolean;
  notes: string;
}

export interface AssessmentModalProps {
  editingAsmtId: string | null;
  asmtForm: AssessmentFormState;
  setAsmtForm: React.Dispatch<React.SetStateAction<AssessmentFormState>>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onDelete: (id: string) => void;
}

export function AssessmentModal({
  editingAsmtId,
  asmtForm,
  setAsmtForm,
  onClose,
  onSubmit,
  onDelete,
}: AssessmentModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-stone-300 rounded-2xl w-full max-w-lg my-auto max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 bg-stone-200/80 border-b border-stone-300">
          <h2 className="text-base font-bold text-stone-900">
            {editingAsmtId
              ? 'Edit Assessment / Deadline'
              : 'Add Assessment / Deadline'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-stone-500 hover:text-stone-900 p-2 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <form
          onSubmit={onSubmit}
          className="p-5 space-y-3.5 overflow-y-auto min-h-0"
        >
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Title *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., HackerRank Coding OA / Technical Round 1"
              value={asmtForm.title}
              onChange={(e) =>
                setAsmtForm({ ...asmtForm, title: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Company *
              </label>
              <input
                type="text"
                required
                value={asmtForm.company}
                onChange={(e) =>
                  setAsmtForm({ ...asmtForm, company: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Type *
              </label>
              <select
                value={asmtForm.type}
                onChange={(e) =>
                  setAsmtForm({
                    ...asmtForm,
                    type: e.target.value as AssessmentType,
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              >
                {ASSESSMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Deadline Date &amp; Time *
            </label>
            <input
              type="datetime-local"
              required
              value={asmtForm.deadline}
              onChange={(e) =>
                setAsmtForm({ ...asmtForm, deadline: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Link (Optional)
            </label>
            <input
              type="url"
              value={asmtForm.link}
              onChange={(e) =>
                setAsmtForm({ ...asmtForm, link: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
            />
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-stone-200">
            {editingAsmtId ? (
              <button
                type="button"
                onClick={() => onDelete(editingAsmtId)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600/20 text-rose-700"
              >
                Delete
              </button>
            ) : (
              <div />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-stone-200 text-stone-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-800 hover:bg-emerald-800 text-white"
              >
                Save Deadline
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
