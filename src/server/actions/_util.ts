import { z } from "zod";
import { isIsoDate } from "@/lib/engines";
import { DomainError } from "@/server/dal/errors";

/** Shared zod pieces for the receipts / providers / family / documents server actions. */
export const uuid = z.uuid({ message: "הבחירה לא תקינה." });
export const isoDate = z.string().refine(isIsoDate, "התאריך לא תקין.");
export const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "החודש לא תקין.");
export const agorotSchema = z.number().int("הסכום לא תקין.").min(0, "הסכום לא יכול להיות שלילי.").max(10_000_000_000, "הסכום גדול מדי.");

/** Trimmed text that becomes null when empty. */
export const optText = (max = 500) =>
  z
    .string()
    .max(max, `הטקסט ארוך מדי (עד ${max} תווים).`)
    .nullish()
    .transform((v) => {
      const t = (v ?? "").trim();
      return t === "" ? null : t;
    });

/** Turns a zod failure into one calm Hebrew sentence. */
export function firstIssue(error: z.ZodError): DomainError {
  return new DomainError("invalid", error.issues[0]?.message ?? "חלק מהפרטים לא תקינים. אפשר לבדוק ולנסות שוב.");
}

export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw firstIssue(r.error);
  return r.data;
}
