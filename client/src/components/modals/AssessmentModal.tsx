import React from 'react';
import { Trash2 } from 'lucide-react';
import { AssessmentType } from '../../types/jobradar';
import { ASSESSMENT_TYPES } from '../../constants/jobradar';
import { ModalShell } from './ModalShell';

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
    <ModalShell
      title={editingAsmtId ? 'Edit Assessment / Deadline' : 'Add Assessment / Deadline'}
      subtitle="Live countdowns appear automatically on your dashboard"
      onClose={onClose}
      maxWidthClass="max-w-lg"
    >
      <form
        onSubmit={onSubmit}
        className="p-5 space-y-3.5 overflow-y-auto min-h-0 jr-scroll"
      >
        <div>
          <label className="block text-xs font-semibold text-stone-600 mb-1.5">
            Title *
          </label>
          <input
            type="text"
            required
            autoFocus
            placeholder="e.g., HackerRank Coding OA / Technical Round 1"
            value={asmtForm.title}
            onChange={(e) =>
              setAsmtForm({ ...asmtForm, title: e.target.value })
            }
            className="jr-input"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Company *
            </label>
            <input
              type="text"
              required
              value={asmtForm.company}
              onChange={(e) =>
                setAsmtForm({ ...asmtForm, company: e.target.value })
              }
              className="jr-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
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
              className="jr-input"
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
          <label className="block text-xs font-semibold text-stone-600 mb-1.5">
            Deadline Date &amp; Time *
          </label>
          <input
            type="datetime-local"
            required
            value={asmtForm.deadline}
            onChange={(e) =>
              setAsmtForm({ ...asmtForm, deadline: e.target.value })
            }
            className="jr-input"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-stone-600 mb-1.5">
            Link (Optional)
          </label>
          <input
            type="url"
            placeholder="https://..."
            value={asmtForm.link}
            onChange={(e) =>
              setAsmtForm({ ...asmtForm, link: e.target.value })
            }
            className="jr-input"
          />
        </div>
        <div className="flex items-center justify-between pt-3 border-t border-stone-200">
          {editingAsmtId ? (
            <button
              type="button"
              onClick={() => onDelete(editingAsmtId)}
              className="jr-btn jr-btn-danger jr-btn-sm"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="jr-btn jr-btn-ghost jr-btn-sm !h-9 !px-4"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="jr-btn jr-btn-primary jr-btn-sm !h-9 !px-4"
            >
              Save Deadline
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}
