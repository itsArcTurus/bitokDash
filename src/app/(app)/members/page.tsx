"use client";

import React from "react";
import Link from "next/link";
import { Settings } from "lucide-react";
import { AssociationInvites } from "@/components/members/association-invites";
import { useToast } from "@/components/ui/toast";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { AssociationMembersTable } from "@/components/members/association-members-table";

export default function MembersPage() {
  const { me } = useApp();
  const {showToast}=useToast();
  const [busy,setBusy]=React.useState(false);
  const scopes=me?.circles.filter(c=>c.permissions.canManageCircle && c.status==="active" &&
    (!c.termId || c.termId===me.activeTerm?.id))??[];

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            اعضای {me?.association.name ?? "انجمن"}
          </h1>
        </div>

        {me?.permissions.isSecretary && (
          <div className="flex items-center gap-2">

            <Link href="/settings#association-info">
              <Button size="sm" variant="secondary">
                <Settings className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>اطلاعات انجمن</span>
              </Button>
            </Link>
          </div>
        )}
      </div>

      {me?.permissions.canManageInvites && <AssociationInvites key={me.user.id} isSecretary={me.permissions.isSecretary} />}
      {scopes.length>0 && <details className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs">
        <summary className="cursor-pointer font-bold">ارسال اعلان</summary>
        <form className="mt-4 flex flex-wrap items-center gap-3" onSubmit={async e=>{
          e.preventDefault();
          const form=e.currentTarget, data=new FormData(form);
          if(!confirm("اعلان برای اعضای محدوده انتخابی ارسال شود؟"))return;
          setBusy(true);
          try{
            const res=await fetch("/api/circles/"+encodeURIComponent(String(data.get("circle")))+"/notifications",{
              method:"POST",headers:{"Content-Type":"application/json"},
              body:JSON.stringify({title:data.get("title"),body:data.get("body"),includeDescendants:data.has("children")})
            });
            const d=await res.json();
            if(!res.ok)return showToast(d.error,"error");
            showToast("تعداد گیرندگان "+d.sentCount,"success");form.reset();
          }catch{showToast("ارسال اعلان ناموفق بود.","error")}finally{setBusy(false)}
        }}>
          <select name="circle" aria-label="محدوده اعلان" required defaultValue="" className="rounded-xl bg-[var(--bg-canvas)] p-3">
            <option value="" disabled>انتخاب دایره</option>
            {scopes.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <input required name="title" placeholder="عنوان اعلان" maxLength={160} className="rounded-xl bg-[var(--bg-canvas)] p-3"/>
          <input name="body" placeholder="متن اعلان" maxLength={1500} className="flex-1 rounded-xl bg-[var(--bg-canvas)] p-3"/>
          <label><input type="checkbox" name="children"/> شامل زیرمجموعه‌ها</label>
          <Button size="sm" type="submit" disabled={busy}>ارسال</Button>
        </form></details>}
      <AssociationMembersTable />
    </div>
  );
}
