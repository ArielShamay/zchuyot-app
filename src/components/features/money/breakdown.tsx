"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, formatMoney, Money, SegmentedChoice, UnknownAmount } from "@/components/shared";

export type BreakdownRow = { key: string; name: string; count: number; paidAgorot: number; expectedAgorot: number; unknownCount: number; selfParticipationAgorot: number };

type Props = { byProvider: BreakdownRow[]; byBeneficiary: BreakdownRow[]; year: number };

/** Paid vs. expected refund per provider / beneficiary: a simple bar chart plus the same numbers as a table. */
export function Breakdown({ byProvider, byBeneficiary, year }: Props) {
  const [by, setBy] = useState<"provider" | "beneficiary">("provider");
  const rows = by === "provider" ? byProvider : byBeneficiary;
  const data = useMemo(() => rows.map((r) => ({ name: r.name, paid: r.paidAgorot / 100, expected: r.expectedAgorot / 100 })), [rows]);
  const height = Math.max(180, rows.length * 56 + 70);
  const summaryText = rows.map((r) => `${r.name}: שולם ${formatMoney(r.paidAgorot)}, החזר צפוי ${formatMoney(r.expectedAgorot)}`).join("; ");

  return (
    <div className="flex flex-col gap-4">
      <SegmentedChoice
        variant="pill"
        aria-label="חלוקה לפי"
        value={by}
        onValueChange={setBy}
        options={[
          { value: "provider", label: "לפי ספק" },
          { value: "beneficiary", label: "לפי מי שקיבל את השירות" },
        ]}
      />
      {rows.length === 0 ? (
        <EmptyState title={`אין הוצאות ב-${year}`} description="כשיתווספו קבלות הן יופיעו כאן." />
      ) : (
        <>
          <div role="img" aria-label={`תרשים עמודות של שולם מול החזר צפוי. הנתונים המלאים בטבלה שמתחת. ${summaryText}`} className="rounded-[12px] bg-card p-3 ring-1 ring-border" style={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} layout="vertical" margin={{ top: 8, right: 8, bottom: 8, left: 8 }} barGap={4}>
                <CartesianGrid horizontal={false} stroke="var(--border)" />
                <XAxis type="number" reversed tickFormatter={(v: number) => `${v.toLocaleString("he-IL")} ₪`} stroke="var(--muted-foreground)" fontSize={13} />
                <YAxis type="category" dataKey="name" orientation="right" width={96} stroke="var(--muted-foreground)" fontSize={14} />
                <Tooltip formatter={(v) => formatMoney(Math.round(Number(v) * 100))} cursor={{ fill: "var(--muted)" }} />
                <Legend />
                <Bar dataKey="paid" name="שולם" fill="var(--chart-4)" isAnimationActive={false} radius={4} />
                <Bar dataKey="expected" name="החזר צפוי" fill="var(--chart-2)" isAnimationActive={false} radius={4} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div tabIndex={0} role="region" aria-label="טבלה, אפשר לגלול הצידה" className="relative overflow-x-auto rounded-[12px] bg-card ring-1 ring-border">
            <table className="w-full min-w-[32rem] text-start text-base" data-testid="breakdown-table">
              <caption className="sr-only">פירוט לפי {by === "provider" ? "ספק" : "מוטב"} ב-{year}</caption>
              <thead>
                <tr className="border-b bg-muted text-[13px] font-semibold text-muted-foreground">
                  <th scope="col" className="px-4 py-3 text-start font-semibold">{by === "provider" ? "ספק" : "מוטב"}</th>
                  <th scope="col" className="px-4 py-3 text-start font-semibold">קבלות</th>
                  <th scope="col" className="px-4 py-3 text-start font-semibold">שולם</th>
                  <th scope="col" className="px-4 py-3 text-start font-semibold">החזר צפוי</th>
                  <th scope="col" className="px-4 py-3 text-start font-semibold">השתתפות עצמית</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="h-14 border-b last:border-0">
                    <th scope="row" className="px-4 py-3 text-start font-medium">{r.name}</th>
                    <td className="px-4 py-3">{r.count}</td>
                    <td className="px-4 py-3 font-bold text-brand-navy"><Money agorot={r.paidAgorot} /></td>
                    <td className="px-4 py-3 font-bold text-brand-navy">
                      <Money agorot={r.expectedAgorot} />
                      {r.unknownCount > 0 ? <span className="block text-sm font-normal text-muted-foreground">ועוד {r.unknownCount} ללא סכום ידוע</span> : null}
                    </td>
                    <td className="px-4 py-3">{r.expectedAgorot === 0 && r.unknownCount === r.count ? <UnknownAmount reason="עוד לא ידוע" /> : <Money agorot={r.selfParticipationAgorot} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
