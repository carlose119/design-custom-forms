/**
 * ClosedFormPage — shown when a form's status is 'closed'.
 *
 * Displays the form title and the closed message from the API.
 * No submit button is shown (form is not accepting responses).
 */
interface ClosedFormPageProps {
  title: string;
  closedMessage: string;
}

export function ClosedFormPage({ title, closedMessage }: ClosedFormPageProps) {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full bg-white rounded-lg shadow-sm border border-gray-200 p-8 text-center">
        <div className="mb-4">
          <svg
            className="mx-auto h-12 w-12 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
            />
          </svg>
        </div>
        <h1 className="text-xl font-semibold text-gray-900 mb-3">{title}</h1>
        <p className="text-gray-600">{closedMessage}</p>
      </div>
    </div>
  );
}
