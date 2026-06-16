/**
 * SubmitSuccess — shown after a successful form submission.
 *
 * Replaces the form content after a 201 response from the API.
 * No redirect is performed — the page stays in place.
 */
export function SubmitSuccess() {
  return (
    <div className="text-center py-12" role="status" aria-live="polite">
      <div className="mb-4">
        <svg
          className="mx-auto h-12 w-12 text-green-500"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      </div>
      <h2 className="text-xl font-semibold text-gray-900 mb-2">Thank you!</h2>
      <p className="text-gray-600">Your response has been recorded.</p>
    </div>
  );
}
