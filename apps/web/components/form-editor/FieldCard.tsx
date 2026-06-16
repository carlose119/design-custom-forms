"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import { deleteField } from "../../lib/api";
import { FieldEditModal } from "./FieldEditModal";
import type { FieldData } from "../../lib/api";

const TYPE_COLORS: Record<string, string> = {
  text: "bg-blue-50 text-blue-700",
  email: "bg-purple-50 text-purple-700",
  number: "bg-green-50 text-green-700",
  textarea: "bg-yellow-50 text-yellow-700",
  radio: "bg-orange-50 text-orange-700",
  checkbox: "bg-pink-50 text-pink-700",
};

interface FieldCardProps {
  formId: string;
  field: FieldData;
  onUpdated: (updated: FieldData) => void;
  onDeleted: (fieldId: string) => void;
}

/**
 * FieldCard — represents a single field in the form editor list.
 * Provides drag handle, edit button, and delete with confirm.
 */
export function FieldCard({ formId, field, onUpdated, onDeleted }: FieldCardProps) {
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: field.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteField(formId, field.id);
      onDeleted(field.id);
      toast.success("Field deleted");
    } catch {
      toast.error("Failed to delete field. Please try again.");
      setDeleting(false);
    }
  }

  return (
    <>
      <div
        ref={setNodeRef}
        style={style}
        className="bg-white border border-gray-200 rounded-lg p-4 flex items-center gap-3 shadow-sm"
      >
        {/* Drag handle */}
        <button
          type="button"
          className="text-gray-400 hover:text-gray-600 cursor-grab active:cursor-grabbing touch-none"
          aria-label="Drag to reorder"
          {...attributes}
          {...listeners}
        >
          ⠿
        </button>

        {/* Field info */}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-900 truncate">{field.label}</p>
          <div className="flex items-center gap-2 mt-0.5">
            <span
              className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium capitalize ${
                TYPE_COLORS[field.type] ?? "bg-gray-100 text-gray-700"
              }`}
            >
              {field.type}
            </span>
            {field.required && (
              <span className="text-xs text-red-500 font-medium">Required</span>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowEditModal(true)}
            className="text-xs px-2.5 py-1 border border-gray-300 rounded hover:bg-gray-50 transition-colors"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="text-xs px-2.5 py-1 border border-red-200 text-red-600 rounded hover:bg-red-50 transition-colors"
            aria-label={`Delete field: ${field.label}`}
          >
            Delete
          </button>
        </div>
      </div>

      {/* Edit modal */}
      {showEditModal && (
        <FieldEditModal
          formId={formId}
          field={field}
          onSaved={onUpdated}
          onClose={() => setShowEditModal(false)}
        />
      )}

      {/* Delete confirm */}
      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-lg shadow-xl p-6 max-w-sm w-full mx-4">
            <h4 className="text-base font-semibold text-gray-900 mb-2">Delete field?</h4>
            <p className="text-sm text-gray-600 mb-5">
              Remove &ldquo;{field.label}&rdquo; from this form?
            </p>
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white rounded-md transition-colors"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
