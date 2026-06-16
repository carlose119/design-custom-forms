"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import type { FieldData } from "../../lib/api";
import { submitPublicForm, ApiError } from "../../lib/api";
import { SubmitSuccess } from "./SubmitSuccess";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PublicFormClientProps {
  slug: string;
  title: string;
  description?: string | null;
  fields: FieldData[];
}

// ── Client-side validation helpers ────────────────────────────────────────────

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(
  fields: FieldData[],
  values: Record<string, string | string[]>
): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const field of fields) {
    const raw = values[field.id];

    if (field.type === "checkbox") {
      const selected = Array.isArray(raw) ? raw : [];
      if (field.required && selected.length === 0) {
        errors[field.id] = `${field.label} is required`;
      }
      continue;
    }

    const str = typeof raw === "string" ? raw.trim() : "";

    if (field.required && str === "") {
      errors[field.id] = `${field.label} is required`;
      continue;
    }

    if (str === "") continue;

    if (field.type === "email" && !EMAIL_REGEX.test(str)) {
      errors[field.id] = "Must be a valid email address";
    }

    if (field.type === "number" && isNaN(Number(str))) {
      errors[field.id] = "Must be a number";
    }
  }

  return errors;
}

// ── Component ─────────────────────────────────────────────────────────────────

/**
 * PublicFormClient — interactive client component for submitting a public form.
 *
 * Uses react-hook-form for controlled input management and handles:
 * - Dynamic field rendering by field type
 * - Client-side validation with inline error messages
 * - POST /public/forms/:slug/submit
 * - Success state: renders <SubmitSuccess /> replacing the form
 * - Mobile-first single-column layout with large touch targets
 */
export function PublicFormClient({
  slug,
  title,
  description,
  fields,
}: PublicFormClientProps) {
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [checkboxValues, setCheckboxValues] = useState<Record<string, string[]>>({});

  const { register, handleSubmit, getValues } = useForm<Record<string, string>>({
    defaultValues: fields.reduce<Record<string, string>>((acc, f) => {
      acc[f.id] = "";
      return acc;
    }, {}),
  });

  // Checkbox values are managed separately (react-hook-form handles strings well
  // but multi-select checkbox needs an array)
  const toggleCheckbox = (fieldId: string, option: string) => {
    setCheckboxValues((prev) => {
      const current = prev[fieldId] ?? [];
      const next = current.includes(option)
        ? current.filter((v) => v !== option)
        : [...current, option];
      return { ...prev, [fieldId]: next };
    });
  };

  const onSubmit = async (stringValues: Record<string, string>) => {
    setServerError(null);

    // Merge string values with checkbox arrays for validation
    const merged: Record<string, string | string[]> = { ...stringValues };
    for (const field of fields) {
      if (field.type === "checkbox") {
        merged[field.id] = checkboxValues[field.id] ?? [];
      }
    }

    // Client-side validation
    const errors = validate(fields, merged);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    // Build responses array
    const responses = fields.map((f) => ({
      fieldId: f.id,
      value: f.type === "checkbox" ? (checkboxValues[f.id] ?? []) : (stringValues[f.id] ?? ""),
    }));

    try {
      await submitPublicForm(slug, responses);
      setSubmitted(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError("An unexpected error occurred. Please try again.");
      }
    }
  };

  if (submitted) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="max-w-lg w-full bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <SubmitSuccess />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-8">
      <div className="max-w-lg mx-auto bg-white rounded-lg shadow-sm border border-gray-200 p-8">
        {/* Form header */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
          {description && (
            <p className="mt-2 text-gray-600">{description}</p>
          )}
        </div>

        {/* Server error banner */}
        {serverError && (
          <div
            role="alert"
            className="mb-6 p-4 bg-red-50 border border-red-200 rounded-md text-red-700 text-sm"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
          {fields.map((field) => (
            <div key={field.id}>
              <FieldRenderer
                field={field}
                register={register}
                error={fieldErrors[field.id]}
                checkboxValues={checkboxValues[field.id] ?? []}
                onCheckboxToggle={(option) => toggleCheckbox(field.id, option)}
              />
            </div>
          ))}

          <div className="pt-2">
            <button
              type="submit"
              className="w-full py-3 px-6 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-medium rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 text-base"
            >
              Submit
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Field renderer ────────────────────────────────────────────────────────────

interface FieldRendererProps {
  field: FieldData;
  register: ReturnType<typeof useForm<Record<string, string>>>["register"];
  error?: string;
  checkboxValues: string[];
  onCheckboxToggle: (option: string) => void;
}

function FieldRenderer({
  field,
  register,
  error,
  checkboxValues,
  onCheckboxToggle,
}: FieldRendererProps) {
  const labelEl = (
    <label
      htmlFor={field.id}
      className="block text-sm font-medium text-gray-700 mb-1.5"
    >
      {field.label}
      {field.required && (
        <span className="ml-1 text-red-500" aria-hidden="true">
          *
        </span>
      )}
    </label>
  );

  const errorEl = error ? (
    <p role="alert" className="mt-1.5 text-sm text-red-600">
      {error}
    </p>
  ) : null;

  const inputClass = `block w-full rounded-lg border px-4 py-3 text-base text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors ${
    error ? "border-red-400 bg-red-50" : "border-gray-300 bg-white"
  }`;

  switch (field.type) {
    case "text":
      return (
        <div>
          {labelEl}
          <input
            id={field.id}
            type="text"
            className={inputClass}
            aria-invalid={!!error}
            aria-describedby={error ? `${field.id}-error` : undefined}
            {...register(field.id)}
          />
          {errorEl}
        </div>
      );

    case "email":
      return (
        <div>
          {labelEl}
          <input
            id={field.id}
            type="email"
            className={inputClass}
            aria-invalid={!!error}
            aria-describedby={error ? `${field.id}-error` : undefined}
            {...register(field.id)}
          />
          {errorEl}
        </div>
      );

    case "number":
      return (
        <div>
          {labelEl}
          <input
            id={field.id}
            type="number"
            className={inputClass}
            aria-invalid={!!error}
            aria-describedby={error ? `${field.id}-error` : undefined}
            {...register(field.id)}
          />
          {errorEl}
        </div>
      );

    case "textarea":
      return (
        <div>
          {labelEl}
          <textarea
            id={field.id}
            rows={4}
            className={inputClass}
            aria-invalid={!!error}
            aria-describedby={error ? `${field.id}-error` : undefined}
            {...register(field.id)}
          />
          {errorEl}
        </div>
      );

    case "radio":
      return (
        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-2">
            {field.label}
            {field.required && (
              <span className="ml-1 text-red-500" aria-hidden="true">
                *
              </span>
            )}
          </legend>
          <div className="space-y-2">
            {(field.options ?? []).map((option) => (
              <label
                key={option}
                className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors"
              >
                <input
                  type="radio"
                  value={option}
                  className="h-4 w-4 text-blue-600 border-gray-300 focus:ring-blue-500"
                  aria-invalid={!!error}
                  {...register(field.id)}
                />
                <span className="text-base text-gray-700">{option}</span>
              </label>
            ))}
          </div>
          {errorEl}
        </fieldset>
      );

    case "checkbox":
      return (
        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-2">
            {field.label}
            {field.required && (
              <span className="ml-1 text-red-500" aria-hidden="true">
                *
              </span>
            )}
          </legend>
          <div className="space-y-2">
            {(field.options ?? []).map((option) => (
              <label
                key={option}
                className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors"
              >
                <input
                  type="checkbox"
                  value={option}
                  checked={checkboxValues.includes(option)}
                  onChange={() => onCheckboxToggle(option)}
                  className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                  aria-invalid={!!error}
                />
                <span className="text-base text-gray-700">{option}</span>
              </label>
            ))}
          </div>
          {errorEl}
        </fieldset>
      );

    default:
      return null;
  }
}
