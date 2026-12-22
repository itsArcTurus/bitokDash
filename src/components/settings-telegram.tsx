"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
export function TelegramSettings() {
  const { showToast } = useToast();
  const [status, setStatus] = useState<{available: boolean; connected: boolean}>();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    try {
      const response = await fetch("/api/settings/telegram", { cache: "no-store" });
      if (response.ok) setStatus(await response.json());
    } catch { /* The rest of settings remains usable while offline. */ }
  }
  useEffect(() => {
    void refresh();
    const update = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  async function change(method: "POST" | "DELETE") {
    setBusy(true);
    try {
      const response = await fetch("/api/settings/telegram", { method });
      const result = await response.json();
      if (!response.ok) throw Error(result.error ?? "ارتباط با تلگرام انجام نشد.");
      setLink(result.url ?? "");
      await refresh();
    } catch(error) { showToast(error instanceof Error ? error.message : "خطای ارتباط", "error"); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
    <h2 className="font-bold">اعلان‌های تلگرام</h2>
    <p className="text-sm text-[var(--ink-muted)]">{!status ? "در حال دریافت وضعیت اتصال…" : status.connected ? "حساب تلگرام متصل است. اعلان‌های جدید برای شما ارسال می‌شوند." : status.available ? "برای دریافت اعلان‌ها، بات انجمن را به حساب خود متصل کنید." : "اتصال تلگرام هنوز توسط مدیر سامانه فعال نشده است."}</p>
    {status?.connected ? <Button disabled={busy} variant="outline" onClick={() => void change("DELETE")}>قطع اتصال</Button> :
      status?.available && <Button disabled={busy} onClick={() => void change("POST")}>دریافت لینک اتصال</Button>}
    {link && !status?.connected && <div className="space-y-2 text-sm"><a className="text-[var(--accent)] underline" href={link} target="_blank" rel="noreferrer">باز کردن بات و زدن Start</a>
      <p className="text-[var(--ink-muted)]">لینک ۱۰ دقیقه اعتبار دارد. پس از شروع بات، وضعیت اتصال را بررسی کنید.</p>
      <Button variant="outline" onClick={() => void refresh()}>بررسی اتصال</Button></div>}
  </section>;
}
