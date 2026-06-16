"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { toast } from "sonner";
import { updateForm, publishForm, closeForm } from "../../lib/api";
import type { FormData, FieldData } from "../../lib/api";
import { FieldPalette } from "./FieldPalette";
import { FieldCard } from "./FieldCard";
import { useFieldReorder } from "../../hooks/useFieldReorder";

interface FormEditorProps {
  initialForm: FormData;
  initialFields: FieldData[];
}

const STATUS_BADGE: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700",
  published: "bg-green-100 text-green-700",
  closed: "bg-red-100 text-red-700",
};

/**
 * FormEditor — main client component for the form builder.
 *
 * Manages:
 * - Inline title editing
 * - Field add / edit / delete via child components
 * - Drag & drop reorder via @dnd-kit
 * - Publish / Close actions
 */
export function FormEditor({ initialForm, initialFields }: FormEditorProps) {
  const [form, setForm] = useState<FormData>(initialForm);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(initialForm.title);
  const [savingTitle, setSavingTitle] = useState(false);

  const handleReorderError = useCallback((msg: string) => toast.error(msg), []);
  const { fields, setFields, handleDragEnd } = useFieldReorder(
    form.id,
    initialFields,
    handleReorderError
  );

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // ── Title editing ──────────────────────────────────────────────────────────

  async function saveTitle() {
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === form.title) {
      setEditingTitle(false);
      return;
    }

    setSavingTitle(true);
    try {
      const { form: updated } = await updateForm(form.id, { title: trimmed });
      setForm(updated);
      setTitleDraft(updated.title);
      toast.success("Title saved");
    } catch {
      toast.error("Failed to save title.");
      setTitleDraft(form.title);
    } finally {
      setSavingTitle(false);
      setEditingTitle(false);
    }
  }

  // ── Field management ───────────────────────────────────────────────────────

  function handleFieldAdded(field: FieldData) {
    setFields((prev) => [...prev, field]);
  }

  function handleFieldUpdated(updated: FieldData) {
    setFields((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
  }

  function handleFieldDeleted(fieldId: string) {
    setFields((prev) => prev.filter((f) => f.id !== fieldId));
  }

  // ── Publish / Close ────────────────────────────────────────────────────────

  async function handlePublish() {
    try {
      const { form: updated } = await publishForm(form.id);
      setForm(updated);
      toast.success(
        `Form published! Public URL: ${window.location.origin}/f/${updated.slug}`,
        { duration: 5000 }
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to publish. Add at least one field.";
      toast.error(msg);
    }
  }

  async function handleClose() {
    try {
      const { form: updated } = await closeForm(form.id);
      setForm(updated);
      toast.success("Form closed. No new responses will be accepted.");
    } catch {
      toast.error("Failed to close form.");
    }
  }

  // ── Drag end wrapper ───────────────────────────────────────────────────────

  function onDragEnd(event: DragEndEvent) {
    void handleDragEnd(event);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header bar */}
      <div className="flex items-center gap-4 flex-wrap">
        {/* Inline title */}
        <div className="flex-1 min-w-0">
          {editingTitle ? (
            <input
              autoFocus
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") void saveTitle();
                if (e.key === "Escape") {
                  setTitleDraft(form.title);
                  setEditingTitle(false);
                }
              }}
              disabled={savingTitle}
              className="text-xl font-bold text-gray-900 bg-white border border-blue-500 rounded px-2 py-1 w-full focus:outline-none focus:ring-2 focus:ring-blue-500"
              aria-label="Form title"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              className="text-xl font-bold text-gray-900 hover:text-blue-600 transition-colors text-left truncate max-w-full"
              title="Click to edit title"
            >
              {form.title}
            </button>
          )}
        </div>

        {/* Status badge */}
        <span
          className={`inline-flex items-center px-2.5 py-1 rounded text-xs font-semibold capitalize shrink-0 ${
            STATUS_BADGE[form.status] ?? STATUS_BADGE.draft
          }`}
        >
          {form.status}
        </span>

        {/* Action buttons */}
        <div className="flex items-center gap-2 shrink-0">
          {form.status === "draft" && (
            <button
              type="button"
              onClick={() => void handlePublish()}
              className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-md transition-colors"
            >
              Publish
            </button>
          )}

          {form.status === "published" && (
            <>
              <Link
                href={`/f/${form.slug}`}
                target="_blank"
                className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              >
                Preview
              </Link>
              <button
                type="button"
                onClick={() => void handleClose()}
                className="px-4 py-2 text-sm border border-red-300 text-red-600 rounded-md hover:bg-red-50 transition-colors"
              >
                Close
              </button>
            </>
          )}

          {form.status === "closed" && (
            <span className="text-sm text-gray-500">Form is closed</span>
          )}
        </div>
      </div>

      {/* Published URL notice */}
      {form.status === "published" && form.slug && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-md text-sm text-green-800">
          Public URL:{" "}
          <a
            href={`/f/${form.slug}`}
            target="_blank"
            className="font-mono underline hover:no-underline"
          >
            {form.slug}
          </a>
        </div>
      )}

      {/* Main layout: palette + field list */}
      <div className="flex gap-6 flex-wrap lg:flex-nowrap">
        {/* Left: field palette */}
        <div className="w-full lg:w-56 shrink-0">
          <FieldPalette
            formId={form.id}
            onFieldAdded={handleFieldAdded}
            currentFieldCount={fields.length}
          />
        </div>

        {/* Center: field list */}
        <div className="flex-1 min-w-0">
          {fields.length === 0 ? (
            <div className="border-2 border-dashed border-gray-200 rounded-lg p-12 text-center">
              <p className="text-gray-400 text-sm">
                No fields yet — click a type from the palette to add one.
              </p>
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onDragEnd}
            >
              <SortableContext
                items={fields.map((f) => f.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="flex flex-col gap-2">
                  {fields.map((field) => (
                    <FieldCard
                      key={field.id}
                      formId={form.id}
                      field={field}
                      onUpdated={handleFieldUpdated}
                      onDeleted={handleFieldDeleted}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>
      </div>
    </div>
  );
}
