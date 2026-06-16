"use client";

interface ExportButtonProps {
  exportUrl: string;
}

/**
 * ExportButton — triggers a browser download of the form's XLSX export.
 *
 * Uses window.location.href to navigate to the export endpoint, which causes
 * the browser to download the file directly. Session cookie is forwarded
 * automatically because the request is same-origin and credentials are included.
 *
 * No fetch() is needed — the API streams the xlsx directly as a file attachment.
 */
export function ExportButton({ exportUrl }: ExportButtonProps) {
  function handleExport() {
    window.location.href = exportUrl;
  }

  return (
    <button
      onClick={handleExport}
      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2"
      type="button"
    >
      Export to Excel
    </button>
  );
}
