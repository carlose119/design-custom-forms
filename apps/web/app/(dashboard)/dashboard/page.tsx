import Link from "next/link";
import { requireSession } from "../../../lib/session";
import { getForms } from "../../../lib/api";
import { FormCard } from "../../../components/dashboard/FormCard";

/**
 * Dashboard home — server component.
 * Lists all forms owned by the authenticated user.
 */
export default async function DashboardPage() {
  const session = await requireSession();
  const { forms } = await getForms(session).catch(() => ({ forms: [] }));

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-bold text-gray-900">My Forms</h1>
        <Link
          href="/dashboard/forms/new"
          className="inline-flex items-center px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-md transition-colors"
        >
          + New form
        </Link>
      </div>

      {forms.length === 0 ? (
        <div className="text-center py-20 border-2 border-dashed border-gray-200 rounded-lg">
          <p className="text-gray-500 text-lg mb-4">You haven&apos;t created any forms yet.</p>
          <Link
            href="/dashboard/forms/new"
            className="inline-flex items-center px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-md transition-colors"
          >
            Create your first form
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {forms.map((form) => (
            <FormCard key={form.id} form={form} />
          ))}
        </div>
      )}
    </div>
  );
}
