"use client";

import type { ResponseWithData } from "../../lib/api";

interface ResponseDetailProps {
  response: ResponseWithData;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * ResponseDetail — displays a full response with all field values.
 *
 * Fields are ordered by fieldPosition ASC (enforced by the API).
 * Checkbox values stored as JSON arrays are pretty-printed as comma-separated.
 */
export function ResponseDetail({ response }: ResponseDetailProps) {
  function renderValue(value: string | null): string {
    if (value === null || value === "") return "(no answer)";
    // Attempt to parse JSON arrays (checkbox multi-select)
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed.join(", ");
      }
    } catch {
      // Not JSON — use as-is
    }
    return value;
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Meta */}
      <div className="bg-gray-50 rounded-lg p-4">
        <p className="text-xs text-gray-500 mb-1">Response ID</p>
        <p className="font-mono text-sm text-gray-700">{response.id}</p>
        <p className="text-xs text-gray-500 mt-3 mb-1">Submitted at</p>
        <p className="text-sm text-gray-900">{formatDate(response.submittedAt)}</p>
      </div>

      {/* Field values */}
      {response.data.length === 0 ? (
        <p className="text-gray-400 text-sm">No field data recorded for this response.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {response.data.map((field, index) => (
            <div key={index} className="border border-gray-200 rounded-lg p-4">
              <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                {field.fieldLabel}
              </p>
              <p className="text-sm text-gray-900 whitespace-pre-wrap">
                {renderValue(field.value)}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
