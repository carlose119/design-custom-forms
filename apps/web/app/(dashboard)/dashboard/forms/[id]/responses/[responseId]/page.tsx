import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "../../../../../../../lib/session";
import { getResponse, ApiError } from "../../../../../../../lib/api";
import { ResponseDetail } from "../../../../../../../components/responses/ResponseDetail";

interface ResponseDetailPageProps {
  params: Promise<{ id: string; responseId: string }>;
}

/**
 * Response detail page — server component.
 *
 * Fetches the full response (with all field values) server-side and
 * renders the ResponseDetail client component.
 */
export default async function ResponseDetailPage({ params }: ResponseDetailPageProps) {
  const { id: formId, responseId } = await params;
  const session = await requireSession();

  let responseData;
  try {
    const result = await getResponse(formId, responseId, session);
    responseData = result.response;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 401)) {
      notFound();
    }
    notFound();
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
        <Link
          href={`/dashboard/forms/${formId}/responses`}
          className="hover:text-gray-900 transition-colors"
        >
          Responses
        </Link>
        <span>/</span>
        <span className="text-gray-900">Detail</span>
      </div>

      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Response Detail</h1>
        <Link
          href={`/dashboard/forms/${formId}/responses`}
          className="text-sm text-gray-500 hover:text-gray-900 transition-colors"
        >
          Back to responses
        </Link>
      </div>

      <div className="max-w-2xl">
        <ResponseDetail response={responseData} />
      </div>
    </div>
  );
}
