import { z } from "zod";

// Response (a single form submission)
export const ResponseSchema = z.object({
  id: z.string().uuid(),
  formId: z.string().uuid(),
  submittedAt: z.date(),
});

export type Response = z.infer<typeof ResponseSchema>;

// ResponseData — one row per field per response, with label snapshot (C4)
export const ResponseDataSchema = z.object({
  id: z.string().uuid(),
  responseId: z.string().uuid(),
  fieldId: z.string().uuid(),
  fieldLabel: z.string().max(255), // snapshot at submit time (C4)
  fieldPosition: z.number().int().min(0).optional(), // snapshot of position
  value: z.string().nullable().optional(),
});

export type ResponseData = z.infer<typeof ResponseDataSchema>;

// Item as rendered in the detail view
export const ResponseDataItemSchema = ResponseDataSchema.pick({
  fieldId: true,
  fieldLabel: true,
  fieldPosition: true,
  value: true,
});

export type ResponseDataItem = z.infer<typeof ResponseDataItemSchema>;

// Summary row for the list view
export const ResponseSummarySchema = ResponseSchema.extend({
  dataCount: z.number().int().min(0).default(0),
});

export type ResponseSummary = z.infer<typeof ResponseSummarySchema>;
