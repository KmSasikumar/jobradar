import React from 'react';
import { Trash2 } from 'lucide-react';
import { ReferralStage } from '../../types/jobradar';
import { REFERRAL_STAGES } from '../../constants/jobradar';
import { ModalShell } from './ModalShell';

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
    <ModalShell
      title={editingRefId ? 'Edit Referral Contact' : 'Add Referral Contact'}
      subtitle="Contacts stuck 3+ days automatically surface a Nudge reminder"
      onClose={onClose}
      maxWidthClass="max-w-lg"
    >
      <form
        onSubmit={onSubmit}
        className="p-5 space-y-3.5 overflow-y-auto min-h-0 jr-scroll"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Contact Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={refForm.name}
              onChange={(e) =>
                setRefForm({ ...refForm, name: e.target.value })
              }
              className="jr-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Company *
            </label>
            <input
              type="text"
              required
              value={refForm.company}
              onChange={(e) =>
                setRefForm({ ...refForm, company: e.target.value })
              }
              className="jr-input"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-stone-600 mb-1.5">
            Role They Can Refer For *
          </label>
          <input
            type="text"
            required
            value={refForm.role}
            onChange={(e) =>
              setRefForm({ ...refForm, role: e.target.value })
            }
            className="jr-input"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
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
              className="jr-input"
            >
              {REFERRAL_STAGES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Date of Last Contact *
            </label>
            <input
              type="date"
              required
              value={refForm.dateLastContact}
              onChange={(e) =>
                setRefForm({ ...refForm, dateLastContact: e.target.value })
              }
              className="jr-input"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-stone-600 mb-1.5">
            LinkedIn / Contact Link
          </label>
          <input
            type="url"
            placeholder="https://linkedin.com/in/..."
            value={refForm.contactLink}
            onChange={(e) =>
              setRefForm({ ...refForm, contactLink: e.target.value })
            }
            className="jr-input"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-stone-600 mb-1.5">
            Notes
          </label>
          <textarea
            rows={2}
            value={refForm.notes}
            onChange={(e) =>
              setRefForm({ ...refForm, notes: e.target.value })
            }
            className="jr-input"
          />
        </div>
        <div className="flex items-center justify-between pt-3 border-t border-stone-200">
          {editingRefId ? (
            <button
              type="button"
              onClick={() => onDelete(editingRefId)}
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
              Save Contact
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}
