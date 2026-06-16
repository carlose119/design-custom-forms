import { z } from "zod";
import { FieldSchema } from "./field.js";

// FormStatus enum
export const FormStatus = {
  draft: "draft",
  published: "published",
  closed: "closed",
} as const;

export type FormStatus = (typeof FormStatus)[keyof typeof FormStatus];

export const FormStatusSchema = z.enum(["draft", "published", "closed"]);

// Form model
export const FormSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  title: z.string().min(1).max(255),
  description: z.string().max(2000).nullable().optional(),
  slug: z.string().max(100).nullable().optional(),
  status: FormStatusSchema.default("draft"),
  closedMessage: z.string().max(500).nullable().optional(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type Form = z.infer<typeof FormSchema>;

// Public-facing form (strips user_id and internal fields)
export const PublicFormSchema = FormSchema.pick({
  id: true,
  title: true,
  description: true,
  slug: true,
  status: true,
  closedMessage: true,
});

export type PublicForm = z.infer<typeof PublicFormSchema>;

// Form summary for list view (includes responseCount)
export const FormSummarySchema = FormSchema.extend({
  responseCount: z.number().int().min(0).default(0),
});

export type FormSummary = z.infer<typeof FormSummarySchema>;

// Form + fields combined
export const FormWithFieldsSchema = z.object({
  form: FormSchema,
  fields: z.array(FieldSchema),
});

export type FormWithFields = z.infer<typeof FormWithFieldsSchema>;

// Create/update input
export const CreateFormSchema = z.object({
  title: z.string().min(1, "Title is required").max(255),
  description: z.string().max(2000).optional(),
});

export type CreateFormInput = z.infer<typeof CreateFormSchema>;

export const UpdateFormSchema = CreateFormSchema.extend({
  fields: z.array(FieldSchema).optional(),
});

export type UpdateFormInput = z.infer<typeof UpdateFormSchema>;
