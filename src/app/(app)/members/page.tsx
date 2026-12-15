"use client";

import React from "react";
import Link from "next/link";
import { Link2, Settings } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { AssociationMembersTable } from "@/components/members/association-members-table";

export default function MembersPage() {
  const { me } = useApp();

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            اعضای {me?.association.name ?? "انجمن"}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            مشاهده و مدیریت اعضای انجمن، نقش‌ها، بیت‌های فعال و ارسال پیام مستقیم
          </p>
        </div>

        {me?.permissions.isSecretary && (
          <div className="flex items-center gap-2">
            <Link href="/settings">
              <Button size="sm" variant="outline">
                <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>ساخت لینک دعوت</span>
              </Button>
            </Link>
            <Link href="/settings#association-info">
              <Button size="sm" variant="secondary">
                <Settings className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>اطلاعات انجمن</span>
              </Button>
            </Link>
          </div>
        )}
      </div>

      <AssociationMembersTable />
    </div>
  );
}
