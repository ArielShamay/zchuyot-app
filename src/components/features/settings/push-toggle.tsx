"use client";

import { BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import { notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { getVapidPublicKeyAction, subscribePushAction, unsubscribePushAction } from "@/server/actions/notifications";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

type State = "loading" | "unsupported" | "no-sw" | "denied" | "off" | "on";

/** Subscribe / unsubscribe this device for push notifications (service worker + VAPID). */
export function PushToggle({ onChange }: { onChange?: (on: boolean) => void }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const set = (s: State) => {
      if (!cancelled) setState(s);
    };
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return set("unsupported");
      if (Notification.permission === "denied") return set("denied");
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return set("no-sw");
      const sub = await reg.pushManager.getSubscription();
      set(sub ? "on" : "off");
    })().catch(() => set("unsupported"));
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return setState("no-sw");
      const keyRes = await getVapidPublicKeyAction();
      if (!keyRes.ok || !keyRes.data.key) {
        notify.info("שליחת התראות למכשיר עדיין לא הוגדרה בשרת. ההתראות באפליקציה ובמייל ממשיכות לעבוד.");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(keyRes.data.key) });
      const json = sub.toJSON();
      const res = await subscribePushAction({
        endpoint: sub.endpoint,
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
        userAgent: navigator.userAgent.slice(0, 250),
      });
      if (!res.ok) {
        await sub.unsubscribe();
        notify.error(res.error);
        return;
      }
      setState("on");
      onChange?.(true);
      notify.saved("המכשיר הזה יקבל התראות ✓");
    } catch {
      notify.error("לא הצלחנו להפעיל התראות במכשיר. אפשר לנסות שוב.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribePushAction(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
      onChange?.(false);
      notify.saved("ההתראות למכשיר הזה כבויות ✓");
    } catch {
      notify.error("לא הצלחנו לכבות. אפשר לנסות שוב.");
    } finally {
      setBusy(false);
    }
  }

  const note: Record<State, string> = {
    loading: "בודקים את המכשיר…",
    unsupported: "הדפדפן הזה לא תומך בהתראות למכשיר.",
    "no-sw": "התראות למכשיר זמינות באפליקציה המותקנת (גרסת ייצור). בינתיים ההתראות מופיעות באפליקציה ובמייל.",
    denied: "ההתראות חסומות בדפדפן. אפשר לאפשר אותן בהגדרות האתר ולחזור לכאן.",
    off: "המכשיר הזה לא מקבל התראות כרגע.",
    on: "המכשיר הזה מקבל התראות.",
  };

  return (
    <div className="flex flex-col gap-2" data-testid="push-toggle">
      <p className="text-base text-muted-foreground" role="status">
        {note[state]}
      </p>
      {state === "off" ? (
        <Button onClick={enable} disabled={busy} className="w-fit">
          <BellRing aria-hidden="true" />
          הפעלת התראות במכשיר
        </Button>
      ) : null}
      {state === "on" ? (
        <Button variant="outline" onClick={disable} disabled={busy} className="w-fit">
          כיבוי התראות במכשיר
        </Button>
      ) : null}
    </div>
  );
}
