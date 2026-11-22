import { yearOf } from "@/lib/engines";
import { createExpense, deleteExpense, getExpense, updateExpense, type ExpenseInput } from "@/server/dal/expenses";
import type { TenantContext } from "@/server/dal/_shared";
import { recomputeExpectedRefunds } from "./expectations";

/** Create an expense and compute its expected refund (and everything after it in the same year) with the engine. */
export async function createExpenseWithExpectation(ctx: TenantContext, input: ExpenseInput, opts: { allowDuplicate?: boolean } = {}) {
  const created = await createExpense(ctx, input, opts);
  await recomputeExpectedRefunds(ctx, { year: yearOf(created.serviceDate) });
  return (await getExpense(ctx, created.id)) ?? created;
}

export async function updateExpenseWithExpectation(ctx: TenantContext, id: string, input: Partial<ExpenseInput>) {
  const before = await getExpense(ctx, id);
  const updated = await updateExpense(ctx, id, input);
  const years = new Set([updated.serviceDate, before?.serviceDate].filter((d): d is string => !!d).map(yearOf));
  for (const year of years) await recomputeExpectedRefunds(ctx, { year });
  return (await getExpense(ctx, id)) ?? updated;
}

export async function deleteExpenseWithRecompute(ctx: TenantContext, id: string) {
  const before = await getExpense(ctx, id);
  await deleteExpense(ctx, id);
  if (before) await recomputeExpectedRefunds(ctx, { year: yearOf(before.serviceDate) });
}
