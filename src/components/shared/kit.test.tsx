// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CapMeter,
  ClaimStatusBadge,
  claimStatuses,
  DateInput,
  DeadlineChip,
  EntityPicker,
  FileDrop,
  FormField,
  ListRow,
  Money,
  MoneyInput,
  MoneyTrio,
  OfflineBanner,
  ProgressSteps,
  SectionList,
  SegmentedChoice,
  SourceCitation,
  Timeline,
  UnknownAmount,
  claimStatusMeta,
  maskDisplayDate,
} from "./index";
import { computeScaledSize, matchesAccept } from "./image-utils";
import { useState } from "react";

/** Minimal stand-in for user-event (not installed): types char by char and fires key events on the focused element. */
const user = {
  click: (el: Element) => fireEvent.click(el),
  type: (el: HTMLElement, text: string) => {
    (el as HTMLInputElement).focus();
    for (const ch of text) {
      const input = el as HTMLInputElement;
      fireEvent.change(input, { target: { value: input.value + ch } });
    }
  },
  key: (key: string, el: Element | null = document.activeElement) => {
    if (el) fireEvent.keyDown(el, { key });
  },
  blur: (el: HTMLElement) => {
    fireEvent.blur(el);
    fireEvent.focusOut(el);
  },
};

afterEach(cleanup);

describe("Money", () => {
  it("renders shekels and falls back to the unknown text (never a made-up number)", () => {
    const { rerender, container } = render(<Money agorot={170718} />);
    expect(container.textContent).toContain("1,707.18");
    rerender(<Money agorot={null} />);
    expect(container.textContent).toContain("לא פורסם באתר הרשמי");
    rerender(<UnknownAmount reason="עוד לא ידוע" />);
    expect(screen.getByText("עוד לא ידוע")).toBeInTheDocument();
  });
  it("MoneyTrio shows labels, computed gap and reason", () => {
    render(<MoneyTrio requested={240000} expected={262400} received={238100} gapReason="תקרת תעריף" />);
    expect(screen.getByText("ביקשתי")).toBeInTheDocument();
    expect(screen.getByText("צפוי")).toBeInTheDocument();
    expect(screen.getByText("התקבל")).toBeInTheDocument();
    expect(screen.getByText("תקרת תעריף")).toBeInTheDocument();
    expect(screen.getByText(/פער/)).toBeInTheDocument();
  });
  it("MoneyTrio says there is no gap when equal", () => {
    render(<MoneyTrio requested={100} expected={100} received={100} />);
    expect(screen.getByText("אין פער")).toBeInTheDocument();
  });
});

describe("ClaimStatusBadge", () => {
  it("has a Hebrew label for every status", () => {
    for (const s of claimStatuses) {
      expect(claimStatusMeta[s].label.length).toBeGreaterThan(0);
    }
    render(<ClaimStatusBadge status="partially_paid" />);
    expect(screen.getByText("שולמה חלקית")).toBeInTheDocument();
  });
});

describe("meters", () => {
  it("CapMeter exposes an accessible progressbar", () => {
    render(<CapMeter label="קייטנה" used={120000} cap={240000} />);
    const bar = screen.getByRole("progressbar", { name: "קייטנה" });
    expect(bar).toHaveAttribute("aria-valuenow", "50");
    expect(bar.getAttribute("aria-valuetext")).toContain("מתוך");
  });
  it("CapMeter handles an unknown cap", () => {
    render(<CapMeter label="תקרה" used={1000} cap={null} />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText(/לא פורסמה/)).toBeInTheDocument();
  });
  it("ProgressSteps announces the step", () => {
    render(<ProgressSteps current={2} total={4} />);
    expect(screen.getByText("שלב 2 מתוך 4")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "שלב 2 מתוך 4");
  });
  it("DeadlineChip shows relative text and the exact date for screen readers", () => {
    render(<DeadlineChip date="2026-11-25" now={new Date(2026, 10, 18)} />);
    expect(screen.getByText("בעוד 7 ימים")).toBeInTheDocument();
    expect(screen.getByText(/25\.11\.2026/)).toHaveClass("sr-only");
  });
});

describe("lists", () => {
  it("ListRow as button is a focusable native control", () => {
    const onClick = vi.fn();
    render(
      <SectionList title="ספקים">
        <ListRow title="אודי דוד" onClick={onClick} />
      </SectionList>,
    );
    const btn = screen.getByRole("button", { name: /אודי דוד/ });
    expect(btn.tagName).toBe("BUTTON"); // native button: Tab focus + Enter/Space activation for free
    btn.focus();
    expect(btn).toHaveFocus();
    user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it("Timeline renders an ordered list with state text for assistive tech", () => {
    render(
      <Timeline
        events={[
          { id: "a", title: "הוגשה" },
          { id: "b", title: "תשלום 2", state: "upcoming" },
        ]}
      />,
    );
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText(/בהמשך/)).toBeInTheDocument();
  });
});

describe("SourceCitation", () => {
  it("links to the source safely and toggles the quote", () => {
    render(<SourceCitation url="https://www.shikum.mod.gov.il/x" fetchedAt="2026-11-18" quote="ציטוט לדוגמה" />);
    const link = screen.getByRole("link", { name: /shikum\.mod\.gov\.il/ });
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(screen.getByText(/18\.11\.2026/)).toBeInTheDocument();
    expect(screen.queryByText("ציטוט לדוגמה")).toBeNull();
    const toggle = screen.getByRole("button", { name: /הצגת הציטוט/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("ציטוט לדוגמה")).toBeInTheDocument();
  });
});

describe("FormField", () => {
  it("wires label, description and error to the control", () => {
    render(
      <FormField label="סכום" description="בשקלים" error="אפשר להשלים את הסכום" required>
        {(p) => <input {...p} />}
      </FormField>,
    );
    const input = screen.getByLabelText(/סכום/);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-required", "true");
    const described = input.getAttribute("aria-describedby")!.split(" ");
    expect(described).toHaveLength(2);
    expect(document.getElementById(described[1])).toHaveTextContent("אפשר להשלים את הסכום");
  });
  it("group mode renders a fieldset with a legend", () => {
    render(
      <FormField label="סוג" group>
        {() => <span>x</span>}
      </FormField>,
    );
    expect(screen.getByRole("group", { name: "סוג" })).toBeInTheDocument();
  });
});

describe("MoneyInput", () => {
  function Harness() {
    const [v, setV] = useState<number | null>(null);
    return (
      <>
        <MoneyInput aria-label="סכום" value={v} onValueChange={setV} />
        <output data-testid="out">{v === null ? "null" : v}</output>
        <button onClick={() => setV(38700)}>set</button>
      </>
    );
  }
  it("reports agorot, uses a numeric keyboard and ignores letters", () => {
    render(<Harness />);
    const input = screen.getByLabelText("סכום");
    expect(input).toHaveAttribute("inputmode", "decimal");
    user.type(input, "1,524.5abc");
    expect(screen.getByTestId("out")).toHaveTextContent("152450");
    expect(input).toHaveValue("1,524.5");
    user.blur(input);
    expect(input).toHaveValue("1,524.50");
  });
  it("syncs when the value changes from outside", () => {
    render(<Harness />);
    user.click(screen.getByText("set"));
    expect(screen.getByLabelText("סכום")).toHaveValue("387");
  });
});

describe("DateInput", () => {
  it("masks typing as dd.mm.yyyy and emits an ISO date", () => {
    expect(maskDisplayDate("18112026")).toBe("18.11.2026");
    const onValueChange = vi.fn();
    function Harness() {
      const [v, setV] = useState("");
      return (
        <DateInput
          aria-label="תאריך"
          value={v}
          onValueChange={(iso) => {
            onValueChange(iso);
            setV(iso);
          }}
        />
      );
    }
    render(<Harness />);
    const input = screen.getByLabelText("תאריך");
    user.type(input, "18112026");
    expect(input).toHaveValue("18.11.2026");
    expect(onValueChange).toHaveBeenLastCalledWith("2026-11-18");
  });
  it("flags an impossible date after blur without red or alarm", () => {
    render(<DateInput aria-label="תאריך" value="" onValueChange={() => {}} />);
    const input = screen.getByLabelText("תאריך");
    user.type(input, "31022026"); // 31.02 does not exist
    user.blur(input);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/אפשר להקליד תאריך/)).toBeInTheDocument();
  });
  it("has a labelled calendar button", () => {
    render(<DateInput aria-label="תאריך" value="2026-11-18" onValueChange={() => {}} />);
    expect(screen.getByRole("button", { name: "בחירת תאריך מלוח שנה" })).toBeInTheDocument();
    expect(screen.getByLabelText("תאריך")).toHaveValue("18.11.2026");
  });
});

describe("SegmentedChoice", () => {
  it("is a radiogroup of native radios", () => {
    const onChange = vi.fn();
    render(
      <SegmentedChoice
        aria-label="סוג"
        value="a"
        onValueChange={onChange}
        options={[
          { value: "a", label: "טיפול" },
          { value: "b", label: "קייטנה" },
        ]}
      />,
    );
    expect(screen.getByRole("radiogroup", { name: "סוג" })).toBeInTheDocument();
    const a = screen.getByRole("radio", { name: "טיפול" });
    expect(a).toBeChecked();
    expect(a).toHaveAttribute("type", "radio"); // arrow keys / Space are handled natively by the browser
    user.click(screen.getByRole("radio", { name: "קייטנה" }));
    expect(onChange).toHaveBeenCalledWith("b");
  });
});

describe("EntityPicker (combobox)", () => {
  const options = [
    { id: "1", label: "אודי דוד" },
    { id: "2", label: "אלי סבן" },
  ];
  it("filters, navigates with the keyboard, selects and supports add-new", () => {
    const onValueChange = vi.fn();
    const onAddNew = vi.fn();
    render(<EntityPicker aria-describedby="x" id="prov" options={options} value={null} onValueChange={onValueChange} onAddNew={onAddNew} />);
    const combo = screen.getByRole("combobox");
    expect(combo).toHaveAttribute("aria-expanded", "false");
    user.click(combo);
    expect(combo).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("option")).toHaveLength(3); // 2 + add new
    user.key("ArrowDown", combo);
    user.key("Enter", combo);
    expect(onValueChange).toHaveBeenCalledWith("2");
    expect(combo).toHaveAttribute("aria-expanded", "false");

    user.click(combo);
    user.type(combo, "אלי");
    expect(screen.getAllByRole("option")).toHaveLength(2);
    user.key("Escape", combo);
    expect(combo).toHaveAttribute("aria-expanded", "false");

    user.click(combo);
    user.type(combo, "חדש");
    const add = screen.getByRole("option", { name: /הוספת "חדש"/ });
    user.click(add);
    expect(onAddNew).toHaveBeenCalledWith("חדש");
  });
  it("shows the selected label when closed", () => {
    render(<EntityPicker options={options} value="2" onValueChange={() => {}} />);
    expect(screen.getByRole("combobox")).toHaveValue("אלי סבן");
  });
});

describe("FileDrop", () => {
  it("accepts images/PDF and gently rejects other types", async () => {
    const onFiles = vi.fn();
    render(<FileDrop onFiles={onFiles} aria-describedby="h" />);
    const input = screen.getByLabelText(/בחירת קובץ/, { selector: "input" }) as HTMLInputElement;
    expect(input).toHaveAttribute("accept", "image/*,application/pdf");
    const pdf = new File(["x"], "a.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [pdf] } });
    await vi.waitFor(() => expect(onFiles).toHaveBeenCalledWith([pdf]));
    const exe = new File(["x"], "a.exe", { type: "application/x-msdownload" });
    fireEvent.change(input, { target: { files: [exe] } });
    expect(await screen.findByRole("status")).toHaveTextContent("לא הצלחנו להוסיף");
  });
  it("helpers", () => {
    expect(computeScaledSize(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500, scaled: true });
    expect(computeScaledSize(800, 600, 2000).scaled).toBe(false);
    expect(matchesAccept({ name: "a.heic", type: "" }, "image/*,.heic")).toBe(true);
    expect(matchesAccept({ name: "a.txt", type: "text/plain" }, "image/*,application/pdf")).toBe(false);
  });
});

describe("OfflineBanner", () => {
  it("is announced politely and hidden while online", () => {
    const { rerender } = render(<OfflineBanner online={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("אין חיבור");
    rerender(<OfflineBanner online />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
