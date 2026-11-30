import { z } from "zod";

export const MAX_CSV_BYTES = 2_000_000;

const column = z.number().int().min(0).max(200);

export const mappingSchema = z.object({
  date: column,
  description: column.optional(),
  amount: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("signed"), column }),
    z.object({ kind: z.literal("split"), debit: column, credit: column }),
  ]),
  dateFormat: z.enum(["YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY"]),
});

// Only the file text and the column mapping are accepted. Rows are always re-derived on the server.
export const importInputSchema = z.object({
  csv: z.string().min(1, "Choose a CSV file").max(MAX_CSV_BYTES, "The file is larger than 2 MB"),
  mapping: mappingSchema.optional(),
});

export type ImportInput = z.infer<typeof importInputSchema>;
