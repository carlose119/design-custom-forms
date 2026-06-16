"use client";

import { useState, useCallback } from "react";
import { type DragEndEvent } from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { reorderFields } from "../lib/api";
import type { FieldData } from "../lib/api";

interface UseFieldReorderReturn {
  fields: FieldData[];
  setFields: React.Dispatch<React.SetStateAction<FieldData[]>>;
  handleDragEnd: (event: DragEndEvent) => void;
}

/**
 * useFieldReorder — manages DnD field reorder state.
 *
 * On drag end: optimistically reorders local state → calls PUT /reorder API.
 * On error: reverts to the pre-drag order and reports via onError callback.
 */
export function useFieldReorder(
  formId: string,
  initialFields: FieldData[],
  onError?: (message: string) => void
): UseFieldReorderReturn {
  const [fields, setFields] = useState<FieldData[]>(initialFields);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const oldIndex = fields.findIndex((f) => f.id === active.id);
      const newIndex = fields.findIndex((f) => f.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;

      // Optimistic update
      const reordered = arrayMove(fields, oldIndex, newIndex);
      const previousFields = fields;
      setFields(reordered);

      try {
        await reorderFields(formId, reordered.map((f) => f.id));
      } catch {
        // Revert on error
        setFields(previousFields);
        onError?.("Failed to save field order. Please try again.");
      }
    },
    [fields, formId, onError]
  );

  return { fields, setFields, handleDragEnd };
}
