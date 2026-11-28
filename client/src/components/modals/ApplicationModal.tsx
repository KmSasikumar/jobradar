import React from 'react';
import { X } from 'lucide-react';
import {
  ApplicationStatus,
  AssessmentType,
  PlatformType,
  WorkType,
} from '../../types/jobradar';
import {
  ALL_STATUSES,
  ASSESSMENT_TYPES,
  PLATFORMS,
  PREP_SNIPPETS,
  WORK_TYPES,
} from '../../constants/jobradar';

export interface ApplicationFormState {
  company: string;
  role: string;
  location: string;
  workType: WorkType | null;
  platform: PlatformType;
  status: ApplicationStatus;
  dateApplied: string;
  salary: string;
  link: string;
  notes: string;
  prepNotes: string;
  nextStepType: AssessmentType | '';
  nextStepDatetime: string;
  nextStepLink: string;
  nextStepDone: boolean;
}

export interface ApplicationModalProps {
  editingAppId: string | null;
  appForm: ApplicationFormState;
  setAppForm: React.Dispatch<React.SetStateAction<ApplicationFormState>>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onDelete: (id: string) => void;
}

export function ApplicationModal({
  editingAppId,
  appForm,
  setAppForm,
  onClose,
  onSubmit,
  onDelete,
}: ApplicationModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-stone-300 rounded-2xl w-full max-w-2xl my-auto overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 bg-stone-200/80 border-b border-stone-300">
          <h2 className="text-base font-bold text-stone-900">
            {editingAppId
              ? 'Edit Application & Prep Notes'
              : 'Add Real Application'}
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
          className="p-5 space-y-4 max-h-[82vh] overflow-y-auto"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Company Name *
              </label>
              <input
                type="text"
                required
                value={appForm.company}
                onChange={(e) =>
                  setAppForm({ ...appForm, company: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Role Title *
              </label>
              <input
                type="text"
                required
                value={appForm.role}
                onChange={(e) =>
                  setAppForm({ ...appForm, role: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Location *
              </label>
              <input
                type="text"
                required
                value={appForm.location}
                onChange={(e) =>
                  setAppForm({ ...appForm, location: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Work Type
              </label>
              <select
                value={appForm.workType ?? ''}
                onChange={(e) =>
                  setAppForm({
                    ...appForm,
                    workType: (e.target.value || null) as WorkType | null,
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              >
                <option value="">Not specified</option>
                {WORK_TYPES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Platform *
              </label>
              <select
                value={appForm.platform}
                onChange={(e) =>
                  setAppForm({
                    ...appForm,
                    platform: e.target.value as PlatformType,
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Status *
              </label>
              <select
                value={appForm.status}
                onChange={(e) =>
                  setAppForm({
                    ...appForm,
                    status: e.target.value as ApplicationStatus,
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              >
                {ALL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Date Applied *
              </label>
              <input
                type="date"
                required
                value={appForm.dateApplied}
                onChange={(e) =>
                  setAppForm({ ...appForm, dateApplied: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Salary / CTC (if known)
              </label>
              <input
                type="text"
                value={appForm.salary}
                onChange={(e) =>
                  setAppForm({ ...appForm, salary: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Application Link
            </label>
            <input
              type="url"
              value={appForm.link}
              onChange={(e) =>
                setAppForm({ ...appForm, link: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-sky-50/20 border border-sky-600/30 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-sky-700">
                Next Step + Deadline (Optional)
              </span>
              <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={appForm.nextStepDone}
                  onChange={(e) =>
                    setAppForm({ ...appForm, nextStepDone: e.target.checked })
                  }
                />
                Mark Done
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={appForm.nextStepType}
                onChange={(e) =>
                  setAppForm({
                    ...appForm,
                    nextStepType: e.target.value as AssessmentType | '',
                  })
                }
                className="px-2.5 py-1.5 rounded bg-stone-50 border border-stone-200 text-xs text-stone-900"
              >
                <option value="">None</option>
                {ASSESSMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                type="datetime-local"
                value={appForm.nextStepDatetime}
                onChange={(e) =>
                  setAppForm({ ...appForm, nextStepDatetime: e.target.value })
                }
                className="px-2.5 py-1.5 rounded bg-stone-50 border border-stone-200 text-xs text-stone-900"
              />
              <input
                type="url"
                placeholder="Assessment / Meet link"
                value={appForm.nextStepLink}
                onChange={(e) =>
                  setAppForm({ ...appForm, nextStepLink: e.target.value })
                }
                className="px-2.5 py-1.5 rounded bg-stone-50 border border-stone-200 text-xs text-stone-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={appForm.notes}
              onChange={(e) =>
                setAppForm({ ...appForm, notes: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-purple-50/20 border border-purple-700/30 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-purple-800">
                Interview Prep Notes
              </span>
              <div className="flex flex-wrap gap-1">
                {Object.keys(PREP_SNIPPETS).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() =>
                      setAppForm((prev) => ({
                        ...prev,
                        prepNotes: prev.prepNotes
                          ? `${prev.prepNotes}\n${PREP_SNIPPETS[k]}`
                          : PREP_SNIPPETS[k],
                      }))
                    }
                    className="px-2 py-0.5 rounded text-[11px] font-semibold bg-purple-700/20 text-purple-800 hover:bg-purple-700/30"
                  >
                    + {k}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              rows={3}
              value={appForm.prepNotes}
              onChange={(e) =>
                setAppForm({ ...appForm, prepNotes: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-xs text-stone-900"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-stone-200">
            {editingAppId ? (
              <button
                type="button"
                onClick={() => onDelete(editingAppId)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600/20 text-rose-700"
              >
                Delete Application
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
                Save Application
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
