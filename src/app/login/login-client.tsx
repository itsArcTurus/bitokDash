"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowLeft, KeyRound, ShieldCheck, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

const DEMO_ACCOUNTS = [
  {
    username: "mahdi",
    name: "مهدی کریمی",
    role: "دبیر انجمن",
    desc: "دسترسی کامل به تمام بیت‌ها، آمار کل اعضا، دوره‌ها و دعوت‌نامه",
    color: "#254EDB",
  },
  {
    username: "sara",
    name: "سارا محمدی",
    role: "کوردینیتور BitChallenge + عضو BitMedia",
    desc: "مدیریت بیت‌چلنج، آمار اعضای بیت خودش، و اجرای تسک در رسانه",
    color: "#0D9488",
  },
  {
    username: "ali",
    name: "علی رضایی",
    role: "عضو بیت (BitChallenge + BitRoad)",
    desc: "اجرای تسک‌های محول‌شده، درخواست وقفه و مشاهده تسک‌های من",
    color: "#D97706",
  },
  {
    username: "hamedi",
    name: "دکتر حامدی",
    role: "منتور تخصصی",
    desc: "مشاهده روند پیشرفت و ثبت بازخورد و کامنت تخصصی",
    color: "#4F46E5",
  },
  {
    username: "niloofar",
    name: "نیلوفر راد",
    role: "عضو انجمن (پایه)",
    desc: "مشاهده کلی تمام بیت‌ها و تسک‌ها بدون دسترسی به آمار عملکرد فردی",
    color: "#64748B",
  },
];

export function LoginClient({
  demoSwitcherEnabled,
  inviteToken,
}: {
  demoSwitcherEnabled: boolean;
  inviteToken?: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [username, setUsername] = useState(demoSwitcherEnabled ? "mahdi" : "");
  const [password, setPassword] = useState(
    demoSwitcherEnabled ? "Bitok@1405" : ""
  );
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "ورود ناموفق بود.", "error");
        return;
      }
      router.replace(inviteToken ? "/invite/" + inviteToken : "/");
    } catch {
      showToast("ارتباط با سامانه برقرار نشد. دوباره تلاش کنید.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const quickDemoLogin = async (uname: string) => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/demo-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: uname }),
      });
      if (res.ok) {
        router.replace(inviteToken ? "/invite/" + inviteToken : "/");
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || "ورود دمو در این محیط فعال نیست.", "error");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className={
          demoSwitcherEnabled
            ? "w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg overflow-hidden"
            : "w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg overflow-hidden"
        }
      >
        <div
          className={
            demoSwitcherEnabled
              ? "md:col-span-5 p-6 sm:p-8 flex flex-col justify-between border-b md:border-b-0 md:border-l border-[var(--border-hairline)]"
              : "p-6 sm:p-8 flex flex-col justify-between"
          }
        >
          <div>
            <div className="flex items-center gap-2.5 mb-6">
              <span className="bitok-logo" style={{width:56,height:56}}/>
              <div>
                <h1 className="text-lg font-bold text-[var(--ink-primary)]">
                  سامانه مدیریت انجمن بیتوک
                </h1>
                <p className="text-xs text-[var(--ink-muted)]">
                  هماهنگی شفاف، بیت‌محور و بدون پیچیدگی اداری
                </p>
              </div>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
                  نام کاربری
                </label>
                <div className="relative">
                  <User
                    className="absolute right-3 top-2.5 h-4 w-4 text-[var(--ink-muted)]"
                    strokeWidth={1.75}
                  />
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    dir="ltr"
                    autoComplete="username"
                    placeholder="username"
                    className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pr-9 pl-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
                  رمز عبور
                </label>
                <div className="relative">
                  <KeyRound
                    className="absolute right-3 top-2.5 h-4 w-4 text-[var(--ink-muted)]"
                    strokeWidth={1.75}
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    dir="ltr"
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pr-9 pl-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <Button
                type="submit"
                size="lg"
                loading={submitting}
                className="w-full"
              >
                <span>ورود به سامانه</span>
                <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </form>
          </div>

          <p className="mt-6 text-[11px] leading-5 text-[var(--ink-muted)]">
            برای عضویت جدید از لینک دعوت ارسالی دبیر انجمن استفاده کنید.
            {demoSwitcherEnabled && (
              <>
                {" "}
                رمز عبور پیش‌فرض دمو:{" "}
                <code dir="ltr" className="font-mono">
                  Bitok@1405
                </code>
              </>
            )}
          </p>
        </div>

        {demoSwitcherEnabled && (
          <div className="md:col-span-7 bg-[var(--bg-recessed)]/70 p-6 sm:p-8">
            <div className="flex items-center gap-2 mb-4">
              <ShieldCheck
                className="h-4 w-4 text-[var(--accent)]"
                strokeWidth={1.75}
              />
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                ورود سریع با نقش‌های نمونه (دمو)
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-muted)] mb-4">
              برای بررسی سطوح دسترسی تجمعی، محرمانگی آمار و داشبوردها، روی هر نقش کلیک کنید:
            </p>
            <div className="space-y-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  disabled={submitting}
                  onClick={() => quickDemoLogin(acc.username)}
                  className="flex w-full items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-right hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/25 transition-colors cursor-pointer"
                >
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: acc.color }}
                  >
                    {acc.name.slice(0, 1)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                      <span className="text-xs font-bold text-[var(--ink-primary)] whitespace-nowrap">
                        {acc.name}
                      </span>
                      <span className="text-[11px] font-medium text-[var(--accent)]">
                        {acc.role}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--ink-muted)] truncate">
                      {acc.desc}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
