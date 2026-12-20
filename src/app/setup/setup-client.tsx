"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowLeft, Building2, Layers, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

const BITS_CONFIG = [
  { slug: "bitmedia", title: "BitMedia", desc: "رسانه، گرافیک و اطلاع‌رسانی" },
  { slug: "bitchallenge", title: "BitChallenge", desc: "مسابقات الگوریتمی و رویدادهای رقابتی" },
  { slug: "bitlearn", title: "BitLearn", desc: "کارگاه‌ها و دوره‌های آموزشی" },
  { slug: "bitroad", title: "BitRoad", desc: "بوت‌کمپ‌ها و مسیر یادگیری" },
  { slug: "bitalk", title: "BiTalk", desc: "نشست‌های تخصصی و ارائه‌ها" },
  { slug: "zerobit", title: "ZeroBit", desc: "زیرساخت فنی، وب و نرم‌افزار" },
] as const;

type BitSlug = (typeof BITS_CONFIG)[number]["slug"];

interface HeadDraft {
  mode: "secretary" | "new";
  fullName: string;
  username: string;
  password: string;
}

export function SetupClient() {
  const router = useRouter();
  const { showToast } = useToast();

  const [associationTitle, setAssociationTitle] = useState(
    "انجمن علمی مهندسی کامپیوتر"
  );
  const [termName, setTermName] = useState("نیم‌سال اول ۱۴۰۵");
  const [secFullName, setSecFullName] = useState("");
  const [secUsername, setSecUsername] = useState("");
  const [secPassword, setSecPassword] = useState("");

  const [heads, setHeads] = useState<Record<BitSlug, HeadDraft>>({
    bitmedia: { mode: "secretary", fullName: "", username: "", password: "" },
    bitchallenge: { mode: "secretary", fullName: "", username: "", password: "" },
    bitlearn: { mode: "secretary", fullName: "", username: "", password: "" },
    bitroad: { mode: "secretary", fullName: "", username: "", password: "" },
    bitalk: { mode: "secretary", fullName: "", username: "", password: "" },
    zerobit: { mode: "secretary", fullName: "", username: "", password: "" },
  });

  const [submitting, setSubmitting] = useState(false);

  const updateHead = (slug: BitSlug, patch: Partial<HeadDraft>) => {
    setHeads((prev) => ({
      ...prev,
      [slug]: { ...prev[slug], ...patch },
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secFullName.trim() || !secUsername.trim() || secPassword.length < 6) {
      showToast("لطفاً مشخصات دبیر انجمن را کامل (رمز حداقل ۶ کاراکتر) وارد کنید.", "error");
      return;
    }

    const headPayload: Record<string, unknown> = {};
    for (const bit of BITS_CONFIG) {
      const h = heads[bit.slug];
      if (h.mode === "secretary") {
        headPayload[bit.slug] = { sameAsSecretary: true };
      } else {
        if (!h.fullName.trim() || !h.username.trim() || h.password.length < 6) {
          showToast(
            `لطفاً اطلاعات هد بیت ${bit.title} را کامل وارد کنید یا موقتاً به دبیر بسپارید.`,
            "error"
          );
          return;
        }
        headPayload[bit.slug] = {
          fullName: h.fullName.trim(),
          username: h.username.trim(),
          password: h.password,
        };
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/system/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          associationTitle: associationTitle.trim(),
          termName: termName.trim(),
          secretary: {
            fullName: secFullName.trim(),
            username: secUsername.trim(),
            password: secPassword,
          },
          heads: headPayload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "راه‌اندازی اولیه ناموفق بود.", "error");
        return;
      }
      showToast("انجمن با موفقیت راه‌اندازی شد! خوش آمدید.", "success");
      router.replace("/");
    } catch {
      showToast("خطا در ارتباط با سرور.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] py-8 px-4">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="mx-auto max-w-3xl rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-lg space-y-6"
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-hairline)] pb-4">
          <span className="bitok-logo" style={{ width: 48, height: 48 }} />
          <div>
            <h1 className="text-lg font-bold text-[var(--ink-primary)]">
              راه‌اندازی رسمی سامانه بیتوک
            </h1>
            <p className="text-xs text-[var(--ink-muted)]">
              این فرم فقط یک‌بار اجرا می‌شود و پس از ثبت دبیر و ۶ بیت، برای همیشه قفل خواهد شد.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
              <Building2 className="h-4 w-4 text-[var(--accent)]" />
              <span>۱. اطلاعات انجمن و دوره فعال اولیه</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-secondary)] mb-1">
                  نام انجمن
                </label>
                <input
                  value={associationTitle}
                  onChange={(e) => setAssociationTitle(e.target.value)}
                  required
                  className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-secondary)] mb-1">
                  نام دوره اولیه
                </label>
                <input
                  value={termName}
                  onChange={(e) => setTermName(e.target.value)}
                  required
                  className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
          </section>

          <section className="space-y-3 border-t border-[var(--border-hairline)] pt-5">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
              <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
              <span>۲. حساب دبیر انجمن (مالک اصلی)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-secondary)] mb-1">
                  نام و نام خانوادگی
                </label>
                <input
                  value={secFullName}
                  onChange={(e) => setSecFullName(e.target.value)}
                  placeholder="مثلاً: علی بخشی"
                  required
                  className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-secondary)] mb-1">
                  نام کاربری (انگلیسی)
                </label>
                <input
                  value={secUsername}
                  onChange={(e) => setSecUsername(e.target.value)}
                  dir="ltr"
                  placeholder="secretary"
                  pattern="[a-zA-Z0-9._-]+"
                  required
                  className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-secondary)] mb-1">
                  رمز عبور (حداقل ۶ کاراکتر)
                </label>
                <input
                  type="password"
                  value={secPassword}
                  onChange={(e) => setSecPassword(e.target.value)}
                  dir="ltr"
                  minLength={6}
                  required
                  className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
          </section>

          <section className="space-y-3 border-t border-[var(--border-hairline)] pt-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
                <Layers className="h-4 w-4 text-[var(--accent)]" />
                <span>۳. تعیین هد (Head) برای ۶ بیت رسمی</span>
              </div>
              <span className="text-[11px] text-[var(--ink-muted)]">
                در بخش «بیت‌ها» همواره قابل تغییر است
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {BITS_CONFIG.map((bit) => {
                const h = heads[bit.slug];
                return (
                  <div
                    key={bit.slug}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/40 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[var(--ink-primary)]">
                          {bit.title}
                        </div>
                        <div className="text-[10px] text-[var(--ink-muted)]">
                          {bit.desc}
                        </div>
                      </div>
                      <select
                        aria-label={`نحوه تعیین هد ${bit.title}`}
                        value={h.mode}
                        onChange={(e) =>
                          updateHead(bit.slug, {
                            mode: e.target.value as "secretary" | "new",
                          })
                        }
                        className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] outline-none"
                      >
                        <option value="secretary">موقتاً با دبیر انجمن</option>
                        <option value="new">تعریف حساب هد بیت</option>
                      </select>
                    </div>

                    {h.mode === "new" && (
                      <div className="space-y-2 pt-1">
                        <input
                          value={h.fullName}
                          onChange={(e) =>
                            updateHead(bit.slug, { fullName: e.target.value })
                          }
                          placeholder="نام و نام خانوادگی هد بیت"
                          required
                          className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            value={h.username}
                            onChange={(e) =>
                              updateHead(bit.slug, { username: e.target.value })
                            }
                            dir="ltr"
                            placeholder="username"
                            pattern="[a-zA-Z0-9._-]+"
                            required
                            className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                          />
                          <input
                            type="password"
                            value={h.password}
                            onChange={(e) =>
                              updateHead(bit.slug, { password: e.target.value })
                            }
                            dir="ltr"
                            placeholder="رمز (۶+ کاراکتر)"
                            minLength={6}
                            required
                            className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <div className="flex justify-end pt-2 border-t border-[var(--border-hairline)]">
            <Button type="submit" size="lg" loading={submitting}>
              <span>تکمیل راه‌اندازی و ورود به سامانه</span>
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
