/**
 * API client for apps/web → apps/api communication.
 *
 * All requests use credentials: 'include' to forward the session cookie.
 * Server components pass the session cookie explicitly via the Cookie header.
 * Throws ApiError (with .status) on non-2xx responses.
 */

// ── Error type ─────────────────────────────────────────────────────────────

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// ── Base fetch wrapper ─────────────────────────────────────────────────────

function getApiBase(): string {
  return process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:3001";
}

/**
 * Core fetch wrapper. Attaches credentials and throws ApiError on non-2xx.
 * @param path   API path starting with '/' (e.g. '/forms')
 * @param options Standard RequestInit options
 * @param sessionCookie Optional session cookie value for server-side calls
 */
export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
  sessionCookie?: string
): Promise<T> {
  const url = `${getApiBase()}${path}`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  // Forward session cookie for server-side requests
  if (sessionCookie) {
    headers["Cookie"] = `auth_session=${sessionCookie}`;
  }

  const res = await fetch(url, {
    credentials: "include",
    ...options,
    headers,
  });

  // 204 No Content — return null cast to T
  if (res.status === 204) {
    return null as unknown as T;
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const envelope = body as { error?: { code?: string; message?: string } } | null;
    const message =
      envelope?.error?.message ?? `Request failed with status ${res.status}`;
    const code = envelope?.error?.code;
    throw new ApiError(message, res.status, code);
  }

  return body as T;
}

// ── Forms ──────────────────────────────────────────────────────────────────

export interface FormData {
  id: string;
  userId: string;
  title: string;
  description?: string | null;
  slug?: string | null;
  status: "draft" | "published" | "closed";
  closedMessage?: string | null;
  createdAt?: string;
  updatedAt?: string;
  /** Included when responseRepo is wired — count of all submissions for this form */
  responseCount?: number;
}

export interface FieldData {
  id: string;
  formId: string;
  type: "text" | "email" | "number" | "textarea" | "radio" | "checkbox";
  label: string;
  required: boolean;
  options?: string[] | null;
  position: number;
}

export interface FormsListResponse {
  forms: FormData[];
}

export interface FormResponse {
  form: FormData;
}

export interface FormWithFieldsResponse {
  form: FormData;
  fields: FieldData[];
}

export interface FieldResponse {
  field: FieldData;
}

export interface FieldsResponse {
  fields: FieldData[];
}

export function getForms(sessionCookie?: string): Promise<FormsListResponse> {
  return apiFetch<FormsListResponse>("/forms", { method: "GET" }, sessionCookie);
}

export function createForm(
  data: { title: string; description?: string },
  sessionCookie?: string
): Promise<FormResponse> {
  return apiFetch<FormResponse>(
    "/forms",
    { method: "POST", body: JSON.stringify(data) },
    sessionCookie
  );
}

export function getForm(
  id: string,
  sessionCookie?: string
): Promise<FormWithFieldsResponse> {
  return apiFetch<FormWithFieldsResponse>(
    `/forms/${id}`,
    { method: "GET" },
    sessionCookie
  );
}

export function updateForm(
  id: string,
  data: { title?: string; description?: string },
  sessionCookie?: string
): Promise<FormWithFieldsResponse> {
  return apiFetch<FormWithFieldsResponse>(
    `/forms/${id}`,
    { method: "PUT", body: JSON.stringify(data) },
    sessionCookie
  );
}

export function deleteForm(
  id: string,
  sessionCookie?: string
): Promise<null> {
  return apiFetch<null>(
    `/forms/${id}`,
    { method: "DELETE" },
    sessionCookie
  );
}

export function publishForm(
  id: string,
  sessionCookie?: string
): Promise<FormResponse> {
  return apiFetch<FormResponse>(
    `/forms/${id}/publish`,
    { method: "POST" },
    sessionCookie
  );
}

export function closeForm(
  id: string,
  sessionCookie?: string
): Promise<FormResponse> {
  return apiFetch<FormResponse>(
    `/forms/${id}/close`,
    { method: "POST" },
    sessionCookie
  );
}

// ── Fields ─────────────────────────────────────────────────────────────────

export function getFields(
  formId: string,
  sessionCookie?: string
): Promise<FieldsResponse> {
  return apiFetch<FieldsResponse>(
    `/forms/${formId}/fields`,
    { method: "GET" },
    sessionCookie
  );
}

export function createField(
  formId: string,
  data: {
    type: string;
    label: string;
    required?: boolean;
    options?: string[] | null;
    position?: number;
  },
  sessionCookie?: string
): Promise<FieldResponse> {
  return apiFetch<FieldResponse>(
    `/forms/${formId}/fields`,
    { method: "POST", body: JSON.stringify(data) },
    sessionCookie
  );
}

export function updateField(
  formId: string,
  fieldId: string,
  data: {
    label?: string;
    required?: boolean;
    options?: string[] | null;
    position?: number;
  },
  sessionCookie?: string
): Promise<FieldResponse> {
  return apiFetch<FieldResponse>(
    `/forms/${formId}/fields/${fieldId}`,
    { method: "PUT", body: JSON.stringify(data) },
    sessionCookie
  );
}

export function deleteField(
  formId: string,
  fieldId: string,
  sessionCookie?: string
): Promise<null> {
  return apiFetch<null>(
    `/forms/${formId}/fields/${fieldId}`,
    { method: "DELETE" },
    sessionCookie
  );
}

export function reorderFields(
  formId: string,
  orderedIds: string[],
  sessionCookie?: string
): Promise<null> {
  return apiFetch<null>(
    `/forms/${formId}/fields/reorder`,
    { method: "PUT", body: JSON.stringify({ orderedIds }) },
    sessionCookie
  );
}

// ── Public form (no auth) ──────────────────────────────────────────────────────

/** Response when the form is published (includes fields) */
export interface PublicFormResponse {
  form: Omit<FormData, "userId">;
  fields: FieldData[];
}

/** Response when the form is closed */
export interface ClosedFormResponse {
  status: "closed";
  title: string;
  closedMessage: string;
}

/** Union of possible responses from GET /public/forms/:slug */
export type PublicFormResult = PublicFormResponse | ClosedFormResponse;

/** Fetch a public form by slug — no auth required */
export function getPublicForm(slug: string): Promise<PublicFormResult> {
  return apiFetch<PublicFormResult>(`/public/forms/${slug}`, { method: "GET" });
}

/** Submit a public form response */
export function submitPublicForm(
  slug: string,
  responses: Array<{ fieldId: string; value: string | string[] }>
): Promise<{ responseId: string }> {
  return apiFetch<{ responseId: string }>(
    `/public/forms/${slug}/submit`,
    { method: "POST", body: JSON.stringify({ responses }) }
  );
}

// ── Responses (authenticated) ──────────────────────────────────────────────────

export interface ResponseRow {
  id: string;
  formId: string;
  submittedAt: string;
}

export interface ResponseDataRow {
  fieldLabel: string;
  fieldPosition: number;
  value: string | null;
}

export interface ResponseWithData extends ResponseRow {
  data: ResponseDataRow[];
}

export interface ResponsesListResponse {
  data: ResponseRow[];
  total: number;
  page: number;
  limit: number;
}

export interface ResponseDetailResponse {
  response: ResponseWithData;
}

/** Fetch paginated list of responses for a form */
export function getResponses(
  formId: string,
  page = 1,
  limit = 20,
  sessionCookie?: string
): Promise<ResponsesListResponse> {
  return apiFetch<ResponsesListResponse>(
    `/forms/${formId}/responses?page=${page}&limit=${limit}`,
    { method: "GET" },
    sessionCookie
  );
}

/** Fetch a single response with full data */
export function getResponse(
  formId: string,
  responseId: string,
  sessionCookie?: string
): Promise<ResponseDetailResponse> {
  return apiFetch<ResponseDetailResponse>(
    `/forms/${formId}/responses/${responseId}`,
    { method: "GET" },
    sessionCookie
  );
}

// ── Export ─────────────────────────────────────────────────────────────────────

/**
 * getExportUrl — returns the full URL for downloading a form's XLSX export.
 *
 * Usage: `window.location.href = getExportUrl(formId)` — triggers a browser
 * download directly. Session cookie is sent automatically by the browser.
 */
export function getExportUrl(formId: string): string {
  return `${getApiBase()}/forms/${formId}/export`;
}
