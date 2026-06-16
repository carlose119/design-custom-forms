import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "../../../../../../lib/session";
import { getResponses, getExportUrl, ApiError } from "../../../../../../lib/api";
import { ResponseList } from "../../../../../../components/responses/ResponseList";
import { ExportButton } from "../../../../../../components/responses/ExportButton";

interface ResponsesPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Responses list page — server component.
 *
 * Fetches the first page of responses server-side and passes them to the
 * ResponseList client component which handles polling and pagination.
 */
export default async function ResponsesPage({ params }: ResponsesPageProps) {
  const { id: formId } = await params;
  const session = await requireSession();

  let initialData;
  try {
    initialData = await getResponses(formId, 1, 20, session);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 401)) {
      notFound();
    }
    // On other errors, show empty state rather than crashing
    initialData = { data: [], total: 0, page: 1, limit: 20 };
  }

  return (
    <div>
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-6 text-sm text-gray-500">
        <Link href="/dashboard" className="hover:text-gray-900 transition-colors">
          My Forms
        </Link>
        <span>/</span>
        <Link
          href={`/dashboard/forms/${formId}/edit`}
          className="hover:text-gray-900 transition-colors"
        >
          Edit
        </Link>
        <span>/</span>
        <span className="text-gray-900">Responses</span>
      </div>

      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Responses</h1>
        <div className="flex items-center gap-3">
          <ExportButton exportUrl={getExportUrl(formId)} />
          <Link
            href={`/dashboard/forms/${formId}/edit`}
            className="text-sm text-gray-500 hover:text-gray-900 transition-colors"
          >
            Back to editor
          </Link>
        </div>
      </div>

      <ResponseList formId={formId} initialData={initialData} />
    </div>
  );
}
