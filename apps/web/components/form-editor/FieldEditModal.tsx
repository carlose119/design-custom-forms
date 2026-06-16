"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { updateField } from "../../lib/api";
import type { FieldData } from "../../lib/api";

interface FieldEditModalProps {
  formId: string;
  field: FieldData;
  onSaved: (updated: FieldData) => void;
  onClose: () => void;
}

/**
 * FieldEditModal — dialog for editing a single field's properties.
 * Handles: label, required toggle, options (radio/checkbox).
 */
export function FieldEditModal({
  formId,
  field,
  onSaved,
  onClose,
}: FieldEditModalProps) {
  const [label, setLabel] = useState(field.label);
  const [required, setRequired] = useState(field.required);
  const [options, setOptions] = useState<string[]>(field.options ?? ["Option 1"]);
  const [saving, setSaving] = useState(false);

  const hasOptions = field.type === "radio" || field.type === "checkbox";

  // Reset state when the field changes
  useEffect(() => {
    setLabel(field.label);
    setRequired(field.required);
    setOptions(field.options ?? ["Option 1"]);
  }, [field]);

  async function handleSave() {
    if (!label.trim()) {
      toast.error("Label cannot be empty.");
      return;
    }

    setSaving(true);
    try {
      const { field: updated } = await updateField(formId, field.id, {
        label: label.trim(),
        required,
        options: hasOptions ? options.filter((o) => o.trim()) : null,
      });
      onSaved(updated);
      toast.success("Field updated");
      onClose();
    } catch {
      toast.error("Failed to update field. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function addOption() {
    setOptions((prev) => [...prev, `Option ${prev.length + 1}`]);
  }

  function removeOption(index: number) {
    setOptions((prev) => prev.filter((_, i) => i !== index));
  }

  function updateOption(index: number, value: string) {
    setOptions((prev) => prev.map((o, i) => (i === index ? value : o)));
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-label="Edit field"
    >
      <div className="bg-white rounded-lg shadow-xl p-6 max-w-md w-full mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-gray-900">Edit field</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4">
          {/* Label */}
          <div>
            <label
              htmlFor="field-label"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Label
            </label>
            <input
              id="field-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          {/* Required toggle */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={required}
              onClick={() => setRequired((prev) => !prev)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                required ? "bg-blue-600" : "bg-gray-300"
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                  required ? "translate-x-5" : "translate-x-1"
                }`}
              />
            </button>
            <span className="text-sm text-gray-700">Required</span>
          </div>

          {/* Options (radio / checkbox only) */}
          {hasOptions && (
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Options</p>
              <div className="space-y-2">
                {options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) => updateOption(idx, e.target.value)}
                      className="flex-1 px-3 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => removeOption(idx)}
                      disabled={options.length <= 1}
                      className="text-red-500 hover:text-red-700 disabled:opacity-30 transition-colors"
                      aria-label={`Remove option ${idx + 1}`}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={addOption}
                className="mt-2 text-sm text-blue-600 hover:text-blue-800 transition-colors"
              >
                + Add option
              </button>
            </div>
          )}
        </div>

        <div className="flex gap-3 justify-end mt-6">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-md transition-colors"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
