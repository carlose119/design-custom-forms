import { z } from "zod";
import type { Field } from "./field.js";
import { FieldType } from "./field.js";

/**
 * Builds a dynamic Zod schema for a form submission based on the form's fields.
 * Used by both the API (server-side validation, mandatory) and the web client
 * (react-hook-form resolver, UX-only). The same schema instance enforces both.
 *
 * Required field handling:
 * - required: true  → value must be non-empty string (or array for checkbox)
 * - required: false → value may be empty/null/undefined
 */
export function buildSubmissionSchema(
  fields: Field[]
): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const shape: Record<string, z.ZodTypeAny> = {};

  for (const field of fields) {
    let valueSchema: z.ZodTypeAny;

    switch (field.type) {
      case FieldType.email:
        valueSchema = z.string().email("Must be a valid email address");
        break;

      case FieldType.number:
        // Coerce string input to number (HTML inputs always return strings)
        valueSchema = z.coerce.number({ invalid_type_error: "Must be a number" });
        break;

      case FieldType.checkbox:
        // Checkbox returns an array of selected option strings
        valueSchema = z.array(z.string()).min(field.required ? 1 : 0, "At least one option must be selected");
        break;

      case FieldType.radio:
        // Radio returns a single selected string
        valueSchema = z.string();
        break;

      case FieldType.text:
      case FieldType.textarea:
      default:
        valueSchema = z.string();
        break;
    }

    if (field.required) {
      if (field.type !== FieldType.checkbox && field.type !== FieldType.number) {
        valueSchema = (valueSchema as z.ZodString).min(1, `${field.label} is required`);
      }
    } else {
      if (field.type !== FieldType.checkbox) {
        valueSchema = valueSchema.optional();
      }
    }

    shape[field.id] = valueSchema;
  }

  return z.object(shape);
}

// Submission values payload (fieldId → value)
export const SubmissionValuesSchema = z.record(
  z.string().uuid(),
  z.union([z.string(), z.number(), z.array(z.string())])
);

export type SubmissionValues = z.infer<typeof SubmissionValuesSchema>;
