"use client";

import { useEffect, useRef, useCallback } from "react";
import { getResponses } from "../lib/api";
import type { ResponsesListResponse } from "../lib/api";

interface UseResponsePollingOptions {
  formId: string;
  intervalMs?: number;
  onUpdate: (result: ResponsesListResponse) => void;
  page?: number;
  limit?: number;
}

/**
 * useResponsePolling — polls GET /forms/:formId/responses on a fixed interval.
 *
 * - Only polls when the tab is visible (document.visibilityState === 'visible')
 * - Stops polling on component unmount
 * - Default interval: 10 seconds
 * - Calls onUpdate with the latest paginated result whenever the fetch succeeds
 */
export function useResponsePolling({
  formId,
  intervalMs = 10_000,
  onUpdate,
  page = 1,
  limit = 20,
}: UseResponsePollingOptions): void {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onUpdateRef = useRef(onUpdate);

  // Keep ref current without triggering effect re-runs
  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  const poll = useCallback(async () => {
    // Skip if tab is hidden
    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return;
    }
    try {
      const result = await getResponses(formId, page, limit);
      onUpdateRef.current(result);
    } catch {
      // Silently ignore fetch errors — next poll will retry
    }
  }, [formId, page, limit]);

  useEffect(() => {
    // Start polling
    intervalRef.current = setInterval(poll, intervalMs);

    // Also poll immediately when tab becomes visible again
    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        poll();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [poll, intervalMs]);
}
