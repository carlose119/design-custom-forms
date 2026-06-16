"use client";

import { toast } from "sonner";
import { createField } from "../../lib/api";
import type { FieldData } from "../../lib/api";

const FIELD_TYPES = [
  { type: "text", label: "Text", icon: "T" },
  { type: "email", label: "Email", icon: "@" },
  { type: "number", label: "Number", icon: "#" },
  { type: "textarea", label: "Textarea", icon: "¶" },
  { type: "radio", label: "Radio", icon: "◉" },
  { type: "checkbox", label: "Checkbox", icon: "☑" },
] as const;

const DEFAULT_LABELS: Record<string, string> = {
  text: "Text field",
  email: "Email field",
  number: "Number field",
  textarea: "Long text field",
  radio: "Multiple choice field",
  checkbox: "Checkbox field",
};

interface FieldPaletteProps {
  formId: string;
  onFieldAdded: (field: FieldData) => void;
  currentFieldCount: number;
}

/**
 * FieldPalette — 6 field type buttons.
 * Clicking a type creates a new field with a default label via POST API.
 * Uses optimistic response to update parent state immediately.
 */
export function FieldPalette({
  formId,
  onFieldAdded,
  currentFieldCount,
}: FieldPaletteProps) {
  async function handleAddField(type: string) {
    const label = DEFAULT_LABELS[type] ?? `${type} field`;
    try {
      const { field } = await createField(formId, {
        type,
        label,
        required: false,
        options: type === "radio" || type === "checkbox" ? ["Option 1"] : null,
        position: currentFieldCount,
      });
      onFieldAdded(field);
      toast.success(`${label} added`);
    } catch {
      toast.error(`Failed to add ${type} field. Please try again.`);
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4">
      <h3 className="text-sm font-semibold text-gray-700 mb-3 uppercase tracking-wide">
        Field types
      </h3>
      <div className="grid grid-cols-2 gap-2">
        {FIELD_TYPES.map(({ type, label, icon }) => (
          <button
            key={type}
            type="button"
            onClick={() => handleAddField(type)}
            className="flex items-center gap-2 px-3 py-2 text-sm border border-gray-200 rounded-md hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 transition-colors text-left"
            aria-label={`Add ${label} field`}
          >
            <span className="text-base w-5 text-center shrink-0">{icon}</span>
            <span>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
