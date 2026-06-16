import { z } from "zod";

// FieldType enum — six supported input types for form fields
export const FieldType = {
  text: "text",
  email: "email",
  number: "number",
  textarea: "textarea",
  radio: "radio",
  checkbox: "checkbox",
} as const;

export type FieldType = (typeof FieldType)[keyof typeof FieldType];

// Zod schema for FieldType
export const FieldTypeSchema = z.enum([
  "text",
  "email",
  "number",
  "textarea",
  "radio",
  "checkbox",
]);

// Field definition (builder model)
export const FieldSchema = z.object({
  id: z.string().uuid(),
  formId: z.string().uuid(),
  type: FieldTypeSchema,
  label: z.string().min(1).max(255),
  required: z.boolean().default(false),
  options: z.array(z.string()).nullable().optional(), // for radio/checkbox
  position: z.number().int().min(0),
  createdAt: z.date().optional(),
});

export type Field = z.infer<typeof FieldSchema>;

// Field input (for creation/update within a form PUT)
export const FieldInputSchema = FieldSchema.omit({
  id: true,
  formId: true,
  createdAt: true,
}).partial({ position: true });

export type FieldInput = z.infer<typeof FieldInputSchema>;
