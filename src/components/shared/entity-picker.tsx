"use client";

import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type PickerOption = {
  id: string;
  label: string;
  description?: string;
};

type BaseProps = {
  options: PickerOption[];
  /** Selected option id, or null. */
  value: string | null;
  onValueChange: (id: string | null) => void;
  /**
   * Called when the user picks "add new". Receives what they typed (may be ""). Open your add dialog/sheet here;
   * call onValueChange yourself once the new entity exists.
   */
  onAddNew?: (typed: string) => void;
  placeholder?: string;
  addNewLabel?: (typed: string) => string;
  emptyText?: string;
  id?: string;
  disabled?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  className?: string;
};

const ADD_KEY = "__add__";

/**
 * Accessible editable combobox (ARIA 1.2 "list autocomplete"): type to filter, arrows to move, Enter to choose,
 * Escape to close. The list renders inline (no portal) so it works with mobile keyboards and screen readers.
 */
export function EntityPicker({
  options,
  value,
  onValueChange,
  onAddNew,
  placeholder = "בחירה",
  addNewLabel = (t) => (t ? `הוספת "${t}"` : "הוספה חדשה"),
  emptyText = "לא נמצאו תוצאות",
  id,
  disabled,
  className,
  ...aria
}: BaseProps) {
  const autoId = useId().replace(/:/g, "");
  const inputId = id ?? `cb${autoId}`;
  const listId = `${inputId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.id === value) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => `${o.label} ${o.description ?? ""}`.toLowerCase().includes(q)) : options;
  }, [options, query]);

  const rows: { key: string; kind: "option" | "add"; option?: PickerOption }[] = [
    ...filtered.map((o) => ({ key: o.id, kind: "option" as const, option: o })),
    ...(onAddNew ? [{ key: ADD_KEY, kind: "add" as const }] : []),
  ];
  const optionId = (key: string) => `${listId}-${key}`;
  const activeRow = rows[Math.min(active, rows.length - 1)];

  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const choose = (row: (typeof rows)[number]) => {
    if (row.kind === "add") onAddNew?.(query.trim());
    else if (row.option) onValueChange(row.option.id);
    close();
  };

  return (
    <div
      ref={wrapRef}
      data-slot="entity-picker"
      className={cn("relative", className)}
      onBlur={(e) => {
        if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <input
        id={inputId}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && activeRow ? optionId(activeRow.key) : undefined}
        aria-describedby={aria["aria-describedby"]}
        aria-invalid={aria["aria-invalid"]}
        autoComplete="off"
        disabled={disabled}
        type="text"
        placeholder={selected ? undefined : placeholder}
        value={open ? query : (selected?.label ?? "")}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open) setOpen(true);
            else setActive((i) => Math.min(i + 1, rows.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Home" && open) {
            e.preventDefault();
            setActive(0);
          } else if (e.key === "End" && open) {
            e.preventDefault();
            setActive(rows.length - 1);
          } else if (e.key === "Enter" && open && activeRow) {
            e.preventDefault();
            choose(activeRow);
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
        className="h-12 w-full min-w-0 rounded-lg border border-input bg-transparent ps-3 pe-10 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-attention dark:bg-input/30"
      />
      <ChevronsUpDown
        className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-40 mt-1 max-h-72 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
        >
          {filtered.length === 0 && !onAddNew ? (
            <li role="presentation" className="px-3 py-3 text-base text-muted-foreground">
              {emptyText}
            </li>
          ) : null}
          {rows.map((row, i) => {
            const isActive = i === Math.min(active, rows.length - 1);
            const isSelected = row.kind === "option" && row.option?.id === value;
            return (
              <li
                key={row.key}
                id={optionId(row.key)}
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(row)}
                className={cn(
                  "flex min-h-12 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-base",
                  isActive && "bg-accent text-accent-foreground",
                  row.kind === "add" && "font-medium text-primary",
                )}
              >
                {row.kind === "add" ? (
                  <>
                    <Plus className="size-4 shrink-0" aria-hidden="true" />
                    <span>{addNewLabel(query.trim())}</span>
                  </>
                ) : (
                  <>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span>{row.option?.label}</span>
                      {row.option?.description ? (
                        <span className="text-sm text-muted-foreground">{row.option.description}</span>
                      ) : null}
                    </span>
                    {isSelected ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
                  </>
                )}
              </li>
            );
          })}
          {filtered.length === 0 && onAddNew ? (
            <li role="presentation" className="sr-only">
              {emptyText}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

export type PersonOption = { id: string; name: string; relation?: string };
export type ProviderOption = { id: string; name: string; kind?: string };

type PersonPickerProps = Omit<BaseProps, "options" | "addNewLabel"> & { people: PersonOption[] };
type ProviderPickerProps = Omit<BaseProps, "options" | "addNewLabel"> & { providers: ProviderOption[] };

/** Family member picker (the "מוטב"). Includes "הוספת אדם חדש" when `onAddNew` is given. */
export function PersonPicker({ people, ...rest }: PersonPickerProps) {
  return (
    <EntityPicker
      placeholder="בחירת בן משפחה"
      addNewLabel={(t) => (t ? `הוספת "${t}" כבן משפחה` : "הוספת בן משפחה חדש")}
      emptyText="לא נמצא בן משפחה בשם הזה"
      options={people.map((p) => ({ id: p.id, label: p.name, description: p.relation }))}
      {...rest}
    />
  );
}

/** Provider picker (מטפל / ספק). Includes "הוספת ספק חדש" when `onAddNew` is given. */
export function ProviderPicker({ providers, ...rest }: ProviderPickerProps) {
  return (
    <EntityPicker
      placeholder="בחירת ספק"
      addNewLabel={(t) => (t ? `הוספת "${t}" כספק חדש` : "הוספת ספק חדש")}
      emptyText="לא נמצא ספק בשם הזה"
      options={providers.map((p) => ({ id: p.id, label: p.name, description: p.kind }))}
      {...rest}
    />
  );
}
