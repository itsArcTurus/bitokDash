"use client";

import { useEffect, useState } from "react";
import { Copy, Link2 } from "lucide-react";
import { useToast } from "@/components/ui/toast";

type Invite = {
  id: string;
  expiresAt: string;
  redeemedAt: string | null;
  revokedAt: string | null;
  creatorName: string;
};

function status(invite: Invite) {
  if (invite.revokedAt) return "لغوشده";
  if (invite.redeemedAt) return "استفاده‌شده";
  if (Date.parse(invite.expiresAt) <= Date.now()) return "منقضی";
  return "فعال";
}

export function AssociationInvites({ isSecretary }: { isSecretary: boolean }) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [created, setCreated] = useState<{ id: string; url: string } | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch("/api/invites", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setInvites(data.invites);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("دریافت دعوت‌نامه‌ها انجام نشد.");
      });
    return () => controller.abort();
  }, [open, version]);

  async function change(id?: string) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(id ? "/api/invites?id=" + encodeURIComponent(id) : "/api/invites", {
        method: id ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "عملیات انجام نشد.");
        return;
      }
      if (id) {
        if (created?.id === id) setCreated(null);
        showToast("لینک دعوت لغو شد.", "success");
      } else {
        setCreated({ id: data.id, url: new URL(data.path, window.location.origin).href });
      }
      setVersion(value => value + 1);
    } catch {
      setError("ارتباط با سامانه برقرار نشد. دوباره تلاش کنید.");
    } finally {
      setPending(false);
    }
  }

  async function copyLink() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      showToast("لینک دعوت کپی شد.", "success");
    } catch {
      showToast("لینک را از کادر انتخاب و کپی کنید.", "info");
    }
  }

  return (
    <section>
      <details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>
          <span className="row"><Link2 size={18} /> دعوت به انجمن</span>
        </summary>
        <p>هر لینک تا ۷ روز اعتبار دارد و یک نفر را به‌عنوان عضو انجمن اضافه می‌کند. لینک را پس از ساخت کپی کنید.</p>
        <button className="primary" disabled={pending} onClick={() => void change()}>ساخت لینک دعوت</button>
        {error && <p role="alert">{error}</p>}
        {created && (
          <div className="row mt-3">
            <input className="min-w-0 flex-1" aria-label="لینک ساخته‌شده" dir="ltr" readOnly value={created.url}
              onFocus={event => event.currentTarget.select()} />
            <button onClick={() => void copyLink()}><Copy size={16} /> کپی لینک</button>
          </div>
        )}
        {invites?.length ? (
          <ul className="mt-3">
            {invites.map(invite => {
              const label = status(invite);
              return (
                <li className="line" key={invite.id}>
                  <span>{label}{isSecretary ? " · " + invite.creatorName : ""}</span>
                  <small>اعتبار تا {new Date(invite.expiresAt).toLocaleDateString("fa-IR")}</small>
                  {label === "فعال" && (
                    <button disabled={pending} onClick={() => {
                      if (confirm("این لینک دعوت لغو شود؟")) void change(invite.id);
                    }}>لغو لینک</button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : invites && <p>هنوز لینک دعوتی ساخته نشده است.</p>}
      </details>
    </section>
  );
}
