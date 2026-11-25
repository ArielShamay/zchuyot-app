"use client";

import { ArrowRight, Plus, Trash2, UsersRound } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DateInput, FormField, formatDate, notify, ProgressSteps, SegmentedChoice } from "@/components/shared";
import {
  addFamilyMemberAction,
  addProviderAction,
  countRelevantEntitlementsAction,
  removeFamilyMemberAction,
  removeProviderAction,
} from "@/server/actions/onboarding";
import { ProfileForm, type ProfileInitial } from "./profile-form";

export type OnboardingMember = { id: string; name: string; relation: string; birthDate: string | null };
export type OnboardingProvider = { id: string; name: string; kind: string };

const STEP_LABELS = ["הפרופיל שלי", "המשפחה", "ספקים קבועים", "סיום"];

export const PROVIDER_KIND_LABELS: Record<string, string> = {
  therapist: "מטפל/ת",
  daycare: "מעון או גן",
  afterschool: "צהרון",
  camp: "קייטנה",
  clinic: "מרפאה",
  pharmacy: "בית מרקחת",
  supplier: "ספק ציוד",
  other: "אחר",
};
const RELATION_LABELS: Record<string, string> = { spouse: "בן/בת זוג", child: "ילד/ה", parent: "הורה", sibling: "אח/ות", other: "אחר" };

type Props = { profile: ProfileInitial; members: OnboardingMember[]; providers: OnboardingProvider[] };

export function OnboardingWizard({ profile, members: initialMembers, providers: initialProviders }: Props) {
  const [step, setStep] = useState(1);
  const [members, setMembers] = useState(initialMembers);
  const [providers, setProviders] = useState(initialProviders);
  const [count, setCount] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

  const next = () => setStep((s) => Math.min(4, s + 1));
  const back = () => setStep((s) => Math.max(1, s - 1));

  function finish() {
    startTransition(async () => {
      const res = await countRelevantEntitlementsAction();
      setCount(res.ok ? res.data.count : null);
      setStep(4);
    });
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-8" data-testid="onboarding-wizard">
      <ProgressSteps current={step} total={4} labels={STEP_LABELS} />

      {step === 1 ? (
        <section aria-labelledby="ob-h" className="flex flex-col gap-5">
          <div>
            <h2 id="ob-h" className="text-xl font-bold text-brand-ink md:text-2xl">
              כמה פרטים עליי
            </h2>
            <p className="text-base text-muted-foreground">הפרטים עוזרים לנו להציג את הזכויות שכנראה רלוונטיות אליך. הכול אופציונלי, ואפשר לשנות בכל שלב.</p>
          </div>
          <ProfileForm initial={profile} submitLabel="שמירה והמשך" onSaved={next} />
          <Button variant="ghost" size="lg" onClick={next} className="self-start">
            אדלג בינתיים
          </Button>
        </section>
      ) : null}

      {step === 2 ? (
        <section aria-labelledby="ob-h" className="flex flex-col gap-5">
          <div>
            <h2 id="ob-h" className="text-xl font-bold text-brand-ink md:text-2xl">
              מי עוד במשפחה
            </h2>
            <p className="text-base text-muted-foreground">ילדים ובן/בת זוג, כדי שנדע לאיזה גיל ולאיזו כיתה מתאימות זכויות. כל אדם נשמר ברגע שמוסיפים אותו.</p>
          </div>
          <FamilyStep members={members} setMembers={setMembers} />
          <NavRow onBack={back} onNext={next} nextLabel="המשך" />
        </section>
      ) : null}

      {step === 3 ? (
        <section aria-labelledby="ob-h" className="flex flex-col gap-5">
          <div>
            <h2 id="ob-h" className="text-xl font-bold text-brand-ink md:text-2xl">
              ספקים שאתם משלמים להם בקביעות
            </h2>
            <p className="text-base text-muted-foreground">מטפלים, צהרון, קייטנה ועוד. מספיק שם וסוג. את השאר אפשר להשלים בעת הוספת קבלה.</p>
          </div>
          <ProvidersStep providers={providers} setProviders={setProviders} />
          <NavRow onBack={back} onNext={finish} nextLabel={pending ? "בודק…" : "סיום"} disabled={pending} />
        </section>
      ) : null}

      {step === 4 ? (
        <div className="flex flex-col gap-4">
          <section aria-labelledby="ob-h" className="flex flex-col items-center gap-4 rounded-[12px] bg-card p-8 text-center ring-1 ring-border">
            <h2 id="ob-h" className="text-xl font-bold text-brand-ink md:text-2xl">
              מוכנים
            </h2>
            {count !== null && count > 0 ? (
              <p className="text-lg" data-testid="onboarding-found">
                מצאנו {count === 1 ? "זכות אחת" : `${count} זכויות`} שאולי רלוונטיות עבורך.
              </p>
            ) : (
              <p className="text-lg text-muted-foreground">אפשר לראות את כל הזכויות במפה, ולסמן מה כבר מנוצל.</p>
            )}
            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link href="/rights">לצפייה בזכויות</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/">לדף הבית</Link>
            </Button>
          </section>

          <section aria-labelledby="ob-share-h" className="flex flex-col gap-3 rounded-[12px] bg-card p-5 ring-1 ring-border sm:flex-row sm:items-center" data-testid="onboarding-share">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl surface-accent text-primary">
              <UsersRound className="size-6" aria-hidden="true" />
            </span>
            <div className="flex flex-1 flex-col gap-1">
              <h3 id="ob-share-h" className="text-lg font-bold text-brand-ink">
                לשתף עם בן/בת הזוג?
              </h3>
              <p className="text-base text-muted-foreground">אפשר להזמין בן משפחה או מלווה לראות ולעדכן יחד איתך.</p>
            </div>
            <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
              <Link href="/settings/helpers">להזמנה</Link>
            </Button>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function NavRow({ onBack, onNext, nextLabel, disabled }: { onBack: () => void; onNext: () => void; nextLabel: string; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <Button size="lg" onClick={onNext} disabled={disabled} className="w-full sm:w-auto">
        {nextLabel}
      </Button>
      <div className="flex gap-2">
        <Button variant="ghost" size="lg" onClick={onBack}>
          <ArrowRight aria-hidden="true" className="ltr:rotate-180" />
          חזרה
        </Button>
        <Button variant="ghost" size="lg" onClick={onNext} disabled={disabled}>
          אדלג בינתיים
        </Button>
      </div>
    </div>
  );
}

function FamilyStep({ members, setMembers }: { members: OnboardingMember[]; setMembers: (m: OnboardingMember[]) => void }) {
  const [name, setName] = useState("");
  const [relation, setRelation] = useState<"child" | "spouse">("child");
  const [birth, setBirth] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function add() {
    if (!name.trim()) {
      setError("כדאי להזין שם.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await addFamilyMemberAction({ name, relation, birthDate: birth || null });
      if (res.ok) {
        setMembers([...members, res.data]);
        setName("");
        setBirth("");
        notify.saved("נוסף ✓");
      } else setError(res.error);
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      const res = await removeFamilyMemberAction(id);
      if (res.ok) setMembers(members.filter((m) => m.id !== id));
      else notify.error(res.error);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {members.length > 0 ? (
        <ul className="divide-y rounded-[12px] bg-card ring-1 ring-border" aria-label="בני משפחה שנוספו">
          {members.map((m) => (
            <li key={m.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <span className="flex-1">
                <span className="block text-base font-medium">{m.name}</span>
                <span className="text-sm text-muted-foreground">
                  {RELATION_LABELS[m.relation] ?? m.relation}
                  {m.birthDate ? ` · נולד/ה ${formatDate(m.birthDate)}` : ""}
                </span>
              </span>
              <Button variant="ghost" size="icon" aria-label={`הסרת ${m.name}`} onClick={() => remove(m.id)} disabled={pending}>
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-col gap-4 rounded-[12px] bg-card p-5 ring-1 ring-border">
        <FormField label="קרבה" group>
          <SegmentedChoice
            aria-label="קרבה"
            options={[
              { value: "child", label: "ילד/ה" },
              { value: "spouse", label: "בן/בת זוג" },
            ]}
            value={relation}
            onValueChange={setRelation}
          />
        </FormField>
        <FormField label="שם" required>
          {(p) => <Input {...p} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />}
        </FormField>
        <FormField label="תאריך לידה" showOptional>
          {(p) => <DateInput {...p} value={birth} onValueChange={setBirth} max="2100-01-01" />}
        </FormField>
        {error ? (
          <p role="alert" className="text-base text-attention">
            {error}
          </p>
        ) : null}
        <Button variant="secondary" size="lg" onClick={add} disabled={pending}>
          <Plus aria-hidden="true" />
          הוספה
        </Button>
      </div>
    </div>
  );
}

function ProvidersStep({ providers, setProviders }: { providers: OnboardingProvider[]; setProviders: (p: OnboardingProvider[]) => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("therapist");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function add() {
    if (!name.trim()) {
      setError("כדאי להזין שם של ספק.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await addProviderAction({ name, kind });
      if (res.ok) {
        setProviders([...providers, res.data]);
        setName("");
        notify.saved("נוסף ✓");
      } else setError(res.error);
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      const res = await removeProviderAction(id);
      if (res.ok) setProviders(providers.filter((p) => p.id !== id));
      else notify.error(res.error);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {providers.length > 0 ? (
        <ul className="divide-y rounded-[12px] bg-card ring-1 ring-border" aria-label="ספקים שנוספו">
          {providers.map((p) => (
            <li key={p.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <span className="flex-1">
                <span className="block text-base font-medium">{p.name}</span>
                <span className="text-sm text-muted-foreground">{PROVIDER_KIND_LABELS[p.kind] ?? p.kind}</span>
              </span>
              <Button variant="ghost" size="icon" aria-label={`הסרת ${p.name}`} onClick={() => remove(p.id)} disabled={pending}>
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-col gap-4 rounded-[12px] bg-card p-5 ring-1 ring-border">
        <FormField label="שם הספק" required>
          {(p) => <Input {...p} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />}
        </FormField>
        <FormField label="סוג">
          {(p) => (
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger id={p.id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PROVIDER_KIND_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        {error ? (
          <p role="alert" className="text-base text-attention">
            {error}
          </p>
        ) : null}
        <Button variant="secondary" size="lg" onClick={add} disabled={pending}>
          <Plus aria-hidden="true" />
          הוספה
        </Button>
      </div>
    </div>
  );
}
