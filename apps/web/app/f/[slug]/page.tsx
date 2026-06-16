import { notFound } from "next/navigation";
import { getPublicForm, ApiError } from "../../../lib/api";
import { PublicFormClient } from "../../../components/public-form/PublicFormClient";
import { ClosedFormPage } from "../../../components/public-form/ClosedFormPage";

interface PublicFormPageProps {
  params: Promise<{ slug: string }>;
}

/**
 * Public form page — server component.
 *
 * Routes:
 *   /f/[slug] → fetches GET /public/forms/:slug
 *
 * Outcomes:
 *   - 404 from API (draft or not found) → next/navigation notFound()
 *   - closed form → renders <ClosedFormPage>
 *   - published form → renders <PublicFormClient> with form + fields
 *
 * No authentication required.
 */
export default async function PublicFormPage({ params }: PublicFormPageProps) {
  const { slug } = await params;

  let result;
  try {
    result = await getPublicForm(slug);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      notFound();
    }
    throw err;
  }

  // Closed form — render the closed state (no submit button)
  if ("status" in result && result.status === "closed") {
    return (
      <ClosedFormPage
        title={result.title}
        closedMessage={result.closedMessage}
      />
    );
  }

  // Published form — render the interactive form
  const { form, fields } = result as { form: any; fields: any[] };

  return (
    <PublicFormClient
      slug={slug}
      title={form.title}
      description={form.description}
      fields={fields}
    />
  );
}
