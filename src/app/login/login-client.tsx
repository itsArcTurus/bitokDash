"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowLeft, KeyRound, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export function LoginClient({ inviteToken }: { inviteToken?: string }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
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

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg overflow-hidden"
      >
        <div className="p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 mb-6">
              <span className="bitok-logo" style={{ width: 56, height: 56 }} />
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
                    required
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
                    required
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
            برای عضویت جدید از لینک دعوت ارسالی دبیر یا مسئول بیت خود استفاده کنید.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
