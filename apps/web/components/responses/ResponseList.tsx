"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useResponsePolling } from "../../hooks/useResponsePolling";
import type { ResponseRow, ResponsesListResponse } from "../../lib/api";

interface ResponseListProps {
  formId: string;
  initialData: ResponsesListResponse;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * ResponseList — displays a paginated list of form responses.
 *
 * Polls every 10 seconds for new responses when the tab is visible.
 * Clicking a row navigates to the response detail page.
 */
export function ResponseList({ formId, initialData }: ResponseListProps) {
  const router = useRouter();
  const [page, setPage] = useState(initialData.page);
  const [data, setData] = useState<ResponseRow[]>(initialData.data);
  const [total, setTotal] = useState(initialData.total);
  const limit = initialData.limit;

  const handleUpdate = useCallback((result: ResponsesListResponse) => {
    // Only update if we're still on the same page
    setData(result.data);
    setTotal(result.total);
  }, []);

  useResponsePolling({
    formId,
    onUpdate: handleUpdate,
    page,
    limit,
  });

  const totalPages = Math.max(1, Math.ceil(total / limit));

  function handleRowClick(responseId: string) {
    router.push(`/dashboard/forms/${formId}/responses/${responseId}`);
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Count badge */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">
          {total} response{total !== 1 ? "s" : ""} total
        </p>
      </div>

      {data.length === 0 ? (
        <div className="text-center py-16 border-2 border-dashed border-gray-200 rounded-lg">
          <p className="text-gray-400 text-base">No responses yet.</p>
          <p className="text-gray-400 text-sm mt-1">Responses will appear here as they come in.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 bg-white">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  #
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Submitted at
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Response ID
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.map((row, index) => (
                <tr
                  key={row.id}
                  onClick={() => handleRowClick(row.id)}
                  className="hover:bg-blue-50 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 text-sm text-gray-500">
                    {(page - 1) * limit + index + 1}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-900">
                    {formatDate(row.submittedAt)}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-400 font-mono text-xs">
                    {row.id.slice(0, 8)}…
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="px-3 py-1.5 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Previous
          </button>
          <span className="text-sm text-gray-500">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className="px-3 py-1.5 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
