"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, ShieldAlert, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

interface InviteInfo {
  invite: {
    associationName: string;
    expiresAt: string;
  };
  currentUser: { fullName: string } | null;
}

export default function InviteAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { showToast } = useToast();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch(`/api/auth/register-invite?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) setError(data.error || "لینک دعوت معتبر نیست.");
        else setInfo(data);
      })
      .catch(() => setError("خطا در بررسی لینک دعوت."));
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          account: info?.currentUser ? undefined : { fullName, username, password },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "ثبت عضویت ناموفق بود.", "error");
        return;
      }
      showToast(data.alreadyMember ? "قبلاً عضو انجمن شده‌اید." : "عضویت انجام شد.", "success");
      router.replace("/");
    } catch {
      showToast("ارتباط با سامانه برقرار نشد. دوباره تلاش کنید.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-lg">
        {error ? (
          <div className="text-center py-6 space-y-3">
            <ShieldAlert className="h-10 w-10 text-rose-600 mx-auto" strokeWidth={1.75} />
            <h1 className="text-base font-bold text-[var(--ink-primary)]">
              لینک دعوت نامعتبر است
            </h1>
            <p className="text-xs text-[var(--ink-muted)]">{error}</p>
            <Button variant="outline" onClick={() => router.replace("/login")}>
              بازگشت به صفحه ورود
            </Button>
          </div>
        ) : !info ? (
          <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
            در حال بررسی دعوت‌نامه...
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Sparkles className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <div>
                <h1 className="text-base font-bold text-[var(--ink-primary)]">
                  دعوت به {info.invite.associationName}
                </h1>
                <p className="text-xs text-[var(--ink-muted)]">
                  معتبر تا {new Date(info.invite.expiresAt).toLocaleDateString("fa-IR")}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[var(--ink-muted)]">سطح دسترسی</span>
                <span className="font-semibold">عضو انجمن</span>
              </div>
            </div>

            {info.currentUser ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-800 p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>
                  با حساب فعلی <strong>{info.currentUser.fullName}</strong> عضو خواهید شد.
                </span>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="invite-name" className="block text-xs font-medium mb-1">نام و نام خانوادگی</label>
                  <input
                    required
                    id="invite-name"
                    minLength={2}
                    maxLength={80}
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="مثلاً: سارا محمدی"
                    className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label htmlFor="invite-username" className="block text-xs font-medium mb-1">نام کاربری (انگلیسی)</label>
                  <input
                    required
                    dir="ltr"
                    id="invite-username"
                    minLength={2}
                    maxLength={40}
                    pattern={"[a-zA-Z0-9_.\\-]+"}
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="sara_m"
                    className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label htmlFor="invite-password" className="block text-xs font-medium mb-1">رمز عبور دلخواه (حداقل ۸ کاراکتر)</label>
                  <input
                    required
                    type="password"
                    id="invite-password"
                    autoComplete="new-password"
                    minLength={8}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <Link className="text-sm text-[var(--accent)] underline" href={"/login?invite=" + encodeURIComponent(token)}>
                  حساب دارم و می‌خواهم وارد شوم
                </Link>
              </>
            )}

            <Button type="submit" size="lg" loading={submitting} className="w-full">
              تایید عضویت و ورود
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
