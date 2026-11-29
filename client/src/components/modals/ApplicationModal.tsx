import React from 'react';
import { Trash2 } from 'lucide-react';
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
import { ModalShell } from './ModalShell';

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
    <ModalShell
      title={editingAppId ? 'Edit Application & Prep Notes' : 'Add Real Application'}
      subtitle={editingAppId ? `${appForm.company} · ${appForm.role}` : 'Track a role, next step deadline, and interview prep'}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <form
        onSubmit={onSubmit}
        className="p-5 space-y-4 overflow-y-auto min-h-0 jr-scroll"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Company Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={appForm.company}
              onChange={(e) =>
                setAppForm({ ...appForm, company: e.target.value })
              }
              className="jr-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Role Title *
            </label>
            <input
              type="text"
              required
              value={appForm.role}
              onChange={(e) =>
                setAppForm({ ...appForm, role: e.target.value })
              }
              className="jr-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Location *
            </label>
            <input
              type="text"
              required
              value={appForm.location}
              onChange={(e) =>
                setAppForm({ ...appForm, location: e.target.value })
              }
              className="jr-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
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
              className="jr-input"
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
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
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
              className="jr-input"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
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
              className="jr-input"
            >
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Date Applied *
            </label>
            <input
              type="date"
              required
              value={appForm.dateApplied}
              onChange={(e) =>
                setAppForm({ ...appForm, dateApplied: e.target.value })
              }
              className="jr-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Salary / CTC (if known)
            </label>
            <input
              type="text"
              placeholder="e.g. 8–12 LPA"
              value={appForm.salary}
              onChange={(e) =>
                setAppForm({ ...appForm, salary: e.target.value })
              }
              className="jr-input"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-600 mb-1.5">
            Application Link
          </label>
          <input
            type="url"
            placeholder="https://..."
            value={appForm.link}
            onChange={(e) =>
              setAppForm({ ...appForm, link: e.target.value })
            }
            className="jr-input"
          />
        </div>

        <div className="p-3.5 rounded-xl bg-sky-50/40 border border-sky-600/30 space-y-3">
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
                className="accent-emerald-600"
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
              className="jr-input !py-2 !text-xs"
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
              className="jr-input !py-2 !text-xs"
            />
            <input
              type="url"
              placeholder="Assessment / Meet link"
              value={appForm.nextStepLink}
              onChange={(e) =>
                setAppForm({ ...appForm, nextStepLink: e.target.value })
              }
              className="jr-input !py-2 !text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-600 mb-1.5">
            Notes
          </label>
          <textarea
            rows={2}
            value={appForm.notes}
            onChange={(e) =>
              setAppForm({ ...appForm, notes: e.target.value })
            }
            className="jr-input"
          />
        </div>

        <div className="p-3.5 rounded-xl bg-violet-50/40 border border-violet-500/30 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-violet-700">
              Interview Prep Notes
            </span>
            <div className="flex flex-wrap gap-1.5">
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
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-violet-500/15 text-violet-700 hover:bg-violet-500/25 border border-violet-500/25 transition-colors"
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
            className="jr-input !text-xs"
          />
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-stone-200">
          {editingAppId ? (
            <button
              type="button"
              onClick={() => onDelete(editingAppId)}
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
              Save Application
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}
