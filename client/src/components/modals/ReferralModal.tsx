import React from 'react';
import { X } from 'lucide-react';
import { ReferralStage } from '../../types/jobradar';
import { REFERRAL_STAGES } from '../../constants/jobradar';

export interface ReferralFormState {
  name: string;
  company: string;
  role: string;
  stage: ReferralStage;
  dateLastContact: string;
  contactLink: string;
  notes: string;
}

export interface ReferralModalProps {
  editingRefId: string | null;
  refForm: ReferralFormState;
  setRefForm: React.Dispatch<React.SetStateAction<ReferralFormState>>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onDelete: (id: string) => void;
}

export function ReferralModal({
  editingRefId,
  refForm,
  setRefForm,
  onClose,
  onSubmit,
  onDelete,
}: ReferralModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-stone-300 rounded-2xl w-full max-w-lg my-auto max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 bg-stone-200/80 border-b border-stone-300">
          <h2 className="text-base font-bold text-stone-900">
            {editingRefId ? 'Edit Referral Contact' : 'Add Referral Contact'}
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Contact Name *
              </label>
              <input
                type="text"
                required
                value={refForm.name}
                onChange={(e) =>
                  setRefForm({ ...refForm, name: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Company *
              </label>
              <input
                type="text"
                required
                value={refForm.company}
                onChange={(e) =>
                  setRefForm({ ...refForm, company: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Role They Can Refer For *
            </label>
            <input
              type="text"
              required
              value={refForm.role}
              onChange={(e) =>
                setRefForm({ ...refForm, role: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Pipeline Stage *
              </label>
              <select
                value={refForm.stage}
                onChange={(e) =>
                  setRefForm({
                    ...refForm,
                    stage: e.target.value as ReferralStage,
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              >
                {REFERRAL_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Date of Last Contact *
              </label>
              <input
                type="date"
                required
                value={refForm.dateLastContact}
                onChange={(e) =>
                  setRefForm({ ...refForm, dateLastContact: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              LinkedIn / Contact Link
            </label>
            <input
              type="url"
              value={refForm.contactLink}
              onChange={(e) =>
                setRefForm({ ...refForm, contactLink: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={refForm.notes}
              onChange={(e) =>
                setRefForm({ ...refForm, notes: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
            />
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-stone-200">
            {editingRefId ? (
              <button
                type="button"
                onClick={() => onDelete(editingRefId)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600/20 text-rose-700"
              >
                Delete Contact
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
                Save Contact
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
