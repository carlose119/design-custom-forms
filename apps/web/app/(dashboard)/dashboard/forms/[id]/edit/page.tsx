import { notFound } from "next/navigation";
import { requireSession } from "../../../../../../lib/session";
import { getForm } from "../../../../../../lib/api";
import { FormEditor } from "../../../../../../components/form-editor/FormEditor";
import { ApiError } from "../../../../../../lib/api";

interface EditFormPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Form editor page — server component shell.
 * Loads form + fields server-side, then hands off to the FormEditor client component.
 */
export default async function EditFormPage({ params }: EditFormPageProps) {
  const { id } = await params;
  const session = await requireSession();

  let form;
  let fields;
  try {
    const data = await getForm(id, session);
    form = data.form;
    fields = data.fields;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 401)) {
      notFound();
    }
    throw err;
  }

  return (
    <div>
      <div className="mb-6">
        <a
          href="/dashboard"
          className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
        >
          ← Back to dashboard
        </a>
      </div>
      <FormEditor initialForm={form} initialFields={fields} />
    </div>
  );
}
