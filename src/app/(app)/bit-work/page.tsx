"use client";

import Link from "next/link";
import { useApp } from "@/components/providers/app-context";
import { BitWorkSection } from "@/components/tasks/bit-work-section";

export default function BitWorkPage() {
  const { me, selectedTermId } = useApp();
  const bits = (me?.bits ?? []).filter(bit =>
    me?.permissions.isSecretary || me?.permissions.coordinatedBitIds.includes(bit.id)
  );
  const writable = !me?.terms.length || selectedTermId === me.activeTerm?.id;
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href="/events" className="text-sm text-[var(--accent)]">بازگشت به رویدادها</Link>
      <BitWorkSection bits={bits} termId={selectedTermId} canCreate={writable} />
    </div>
  );
}
