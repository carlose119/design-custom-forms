import type { ReactNode } from "react";
import { requireSession } from "../../lib/session";

/**
 * Dashboard layout — server component.
 * Guards all dashboard routes: redirects to /login if no session cookie.
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // This triggers a redirect to /login if not authenticated
  await requireSession();

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <a href="/dashboard" className="text-lg font-semibold text-gray-900">
            Form Builder
          </a>
          <form method="POST" action="/api/logout">
            <button
              type="submit"
              className="text-sm text-gray-600 hover:text-gray-900 transition-colors"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-6 py-8">{children}</main>
    </div>
  );
}
