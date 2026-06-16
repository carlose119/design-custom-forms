"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { deleteForm } from "../../lib/api";
import type { FormData } from "../../lib/api";

interface FormCardProps {
  form: FormData & { responseCount?: number };
}

const STATUS_COLORS = {
  draft: "bg-gray-100 text-gray-700",
  published: "bg-green-100 text-green-700",
  closed: "bg-red-100 text-red-700",
} as const;

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function FormCard({ form }: FormCardProps) {
  const [showConfirm, setShowConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteForm(form.id);
      toast.success("Form deleted");
      // Refresh the page to remove the deleted card
      window.location.reload();
    } catch {
      toast.error("Failed to delete form");
      setDeleting(false);
    }
  }

  function handleCopyLink() {
    const url = `${window.location.origin}/f/${form.slug}`;
    navigator.clipboard.writeText(url).then(() => {
      toast.success("Link copied!", { duration: 2000 });
    });
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-5 flex flex-col gap-3 shadow-sm hover:shadow-md transition-shadow">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold text-gray-900 truncate flex-1">{form.title}</h3>
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium capitalize shrink-0 ${
            STATUS_COLORS[form.status] ?? STATUS_COLORS.draft
          }`}
        >
          {form.status}
        </span>
      </div>

      {/* Meta */}
      <div className="flex items-center gap-4 text-xs text-gray-500">
        {typeof form.responseCount === "number" && (
          <span>{form.responseCount} response{form.responseCount !== 1 ? "s" : ""}</span>
        )}
        {form.createdAt && <span>Created {formatDate(form.createdAt)}</span>}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 mt-auto pt-2 border-t border-gray-100">
        <Link
          href={`/dashboard/forms/${form.id}/edit`}
          className="flex-1 text-center py-1.5 px-3 text-sm border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
        >
          Edit
        </Link>

        <Link
          href={`/dashboard/forms/${form.id}/responses`}
          className="py-1.5 px-3 text-sm border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
        >
          Responses
        </Link>

        {form.status === "published" && form.slug && (
          <button
            type="button"
            onClick={handleCopyLink}
            className="py-1.5 px-3 text-sm border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
          >
            Copy link
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowConfirm(true)}
          className="py-1.5 px-3 text-sm border border-red-200 text-red-600 rounded-md hover:bg-red-50 transition-colors"
          aria-label="Delete form"
        >
          Delete
        </button>
      </div>

      {/* Delete confirm dialog */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete"
        >
          <div className="bg-white rounded-lg shadow-xl p-6 max-w-sm w-full mx-4">
            <h4 className="text-base font-semibold text-gray-900 mb-2">Delete form?</h4>
            <p className="text-sm text-gray-600 mb-5">
              This will permanently delete &ldquo;{form.title}&rdquo; and all its responses.
              This action cannot be undone.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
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
    </div>
  );
}
