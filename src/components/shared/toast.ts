import { toast } from "sonner";

/**
 * Calm toast helpers (client-side only; <Toaster/> is already mounted in the root layout).
 * Copy rules: short, no blame, say what happened and what to do next. No red: errors are neutral toasts.
 */
export const notify = {
  /** "נשמר ✓" */
  saved: (message = "נשמר ✓") => toast.success(message),
  success: (message: string) => toast.success(message),
  info: (message: string) => toast(message),
  /** Gentle heads-up (amber icon from the Toaster theme), e.g. a duplicate receipt. */
  attention: (message: string) => toast.warning(message),
  /** Calm failure with an optional retry. */
  error: (message = "לא הצלחנו לשמור. אפשר לנסות שוב.", retry?: () => void) =>
    toast(message, retry ? { action: { label: "ניסיון נוסף", onClick: retry } } : undefined),
  /** "נמחק. אפשר לבטל" - everything is reversible. */
  undo: (message: string, onUndo: () => void, label = "ביטול") =>
    toast(message, { action: { label, onClick: onUndo }, duration: 8000 }),
  dismiss: (id?: string | number) => toast.dismiss(id),
};
