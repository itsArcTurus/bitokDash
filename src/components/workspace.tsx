"use client";
import { useState, useEffect, type FormEvent } from "react";
import { useToast } from "@/components/ui/toast";
import Link from "next/link";
import { usePathname, useParams } from "next/navigation";
import { useApp } from "@/components/providers/app-context";
import { AssociationInvites } from "@/components/members/association-invites";
import { ArrowUpLeft, CalendarDays, Layers, CheckCircle2 } from "lucide-react";
import type {
  eventTasks,
  taskRequests,
  collaborations,
} from "@/db/system-schema";
import { eventPlan, type Edge } from "@/lib/event-plan";
type Task = typeof eventTasks.$inferSelect & {
  eventTitle: string;
  assigneeName: string | null;
};
type RequestRow = typeof taskRequests.$inferSelect & {
  eventId: string;
  taskTitle: string;
};
type Partner = typeof collaborations.$inferSelect & {
  termId: string | null;
  eventTitle: string;
  providingBitTitle: string;
  requestingBitTitle: string;
};
type Person = { userId: string; fullName: string; leftAt: string | null };
type Data = {
  summaries: {
    bitId: string;
    active: number;
    vacant: number;
    pending: number;
  }[];
  edges: Edge[];
  incomplete: boolean;
  removed: Task[];
  users: { id: string; fullName: string }[];
  tasks: Task[];
  requests: RequestRow[];
  collaborations: Partner[];
  members: Person[];
  roles: { id: string; title: string; mentorName: string; members: Person[] }[];
  logs: { id: string; action: string; createdAt: string; actorName: string }[];
  items: {
    id: string;
    kind: string;
    title: string;
    date: string;
    entityId: string;
    location: string;
  }[];
};
const titles: Record<string, string> = {
  dashboard: "داشبورد",
  tasks: "ایونت‌ها و تسک‌ها",
  events: "ایونت‌ها",
  bits: "بیت‌ها و تیم‌ها",
  members: "اعضا و نقش‌ها",
  tags: "زیربخش‌ها و منتورها",
  requests: "درخواست‌ها",
  reports: "تاریخچه و لاگ",
  settings: "تنظیمات و پروفایل",
  trash: "حذف‌شده‌ها",
  calendar: "تقویم انجمن",
  meetings: "تقویم و جلسات",
};
const labels = {
  in_progress: "در حال انجام",
  paused: "متوقف",
  completed: "تکمیل‌شده",
  cancelled: "لغوشده",
  unassigned: "بدون مسئول",
};
const num = (n: number) => n.toLocaleString("fa-IR");
const date = (v: string) =>
  new Date(v).toLocaleDateString("fa-IR", {
    month: "long",
    day: "numeric",
    weekday: "short",
  });
const openTask = (t: Task) => !["completed", "cancelled"].includes(t.status);
const late = (t: Task) =>
  openTask(t) && t.dueAt && Date.parse(t.dueAt) < Date.now();
function Summary({ rows, ring = false }: { rows: Task[]; ring?: boolean }) {
  if (!rows.length) return <small>هنوز تسکی ثبت نشده است.</small>;
  const done = rows.filter((t) => t.status === "completed").length;
  let angle = 0;
  const groups = Object.entries(labels)
    .map(([key, label], i) => ({
      label,
      n: rows.filter((t) => t.status === key).length,
      color: ["#7460d5", "#d48a31", "#169b90", "#9598aa", "#cd5377"][i],
    }))
    .filter((g) => g.n);
  return ring ? (
    <div className="row">
      <div
        className="ring"
        style={{
          background:
            "conic-gradient(" +
            groups
              .map(
                (g) =>
                  g.color +
                  " " +
                  angle +
                  "deg " +
                  (angle += (360 * g.n) / rows.length) +
                  "deg",
              )
              .join(",") +
            ")",
        }}
      >
        <b>{num(rows.length)}</b>
      </div>
      <div>
        {groups.map((g) => (
          <div key={g.label}>
            <span style={{ color: g.color }}>●</span> {g.label} · {num(g.n)}
          </div>
        ))}
      </div>
    </div>
  ) : (
    <>
      <div className="meter">
        <i style={{ width: (done * 100) / rows.length + "%" }} />
      </div>
      <small>{groups.map((g) => g.label + " " + num(g.n)).join("　·　")}</small>
    </>
  );
}
export default function Workspace() {
  const { showToast } = useToast();
  const { me, refreshMe, selectedTermId, setSelectedTermId } = useApp(),
    path = usePathname(),
    params = useParams(),
    page = path.split("/")[1];
  const [scope, choose] = useState(""),
    [q, search] = useState(""),
    [rev, reload] = useState(0),
    [error, fail] = useState(""),
    [data, set] = useState<Partial<Data>>({}),
    [busy, wait] = useState(false);
  const term = me?.terms.find((t) => t.id === selectedTermId);
  const cs = (me?.circles ?? []).filter(
      (c) =>
        !term ||
        !["event", "workgroup"].includes(c.kind) ||
        (c.termId ?? "legacy") === term.id,
    ),
    available = cs.filter((c) => c.permissions.canView),
    bits = cs.filter((c) => c.kind === "bit"),
    events = available.filter((c) => c.kind === "event");
  const current = cs.find((c) => c.id === (params.id ?? params.slug ?? scope)),
    group = ["members", "tags", "reports"].includes(page);
  const options = available.filter(
    (c) => page !== "reports" || c.permissions.canManageCircle,
  );
  const circle = current ?? (group ? options[0] : undefined),
    id = circle?.id,
    manage = circle?.permissions.canManageCircle;
  const calendar = ["meetings", "calendar"].includes(page);
  const query =
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search);
  const mine = query?.get("mine") === "true",
    focus = query?.get("focus");
  useEffect(() => {
    const update = () => reload((n) => n + 1);
    window.addEventListener("bitok:data-changed", update);
    return () => window.removeEventListener("bitok:data-changed", update);
  }, []);
  const isHead = bits.some((b) => b.isDirectOwner && b.status === "active");
  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    if (page === "bits" && isHead)
      urls.push("bit-summary?term=" + (selectedTermId ?? ""));
    if (page === "trash") urls.push("planning");
    if (page === "events" && id && (manage || circle?.mentoredRoleIds.length))
      urls.push("planning?eventId=" + id);
    if (calendar || ["", "dashboard", "tasks", "events", "bits"].includes(page))
      urls.push("tasks");
    if (["events", "bits", "dashboard"].includes(page))
      urls.push("collaborations");
    if (
      ["tasks", "bits", "members", "events"].includes(page) &&
      me?.circles.some((c) => c.permissions.canManageCircle)
    )
      urls.push("users");
    if (calendar || !page) urls.push("calendar");
    if (page === "requests") urls.push("requests");
    if (id && circle?.permissions.canView) {
      if (page === "reports") urls.push("circles/" + id + "/audit");
      else urls.push("circles/" + id + "/members", "circles/" + id + "/roles");
    }
    set({});
    fail("");
    Promise.all(
      urls.map(async (u) => {
        const r = await fetch("/api/" + u);
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        return u === "calendar" ? { items: d.items } : d;
      }),
    )
      .then((parts) => {
        if (active) set(Object.assign({ tasks: [] }, ...parts));
      })
      .catch((err) => {
        if (active) fail(err.message);
      });
    return () => {
      active = false;
    };
  }, [
    isHead,
    manage,
    circle?.mentoredRoleIds.length,
    page,
    id,
    rev,
    calendar,
    circle?.permissions.canView,
    me,
    selectedTermId,
  ]);
  if (!me) return null;
  const uid = me.user.id;
  const controls = (t: Task) => {
    const c = events.find((c) => c.id === t.eventId);
    return (
      c?.permissions.canManageCircle ||
      !!(t.roleId && c?.mentoredRoleIds.includes(t.roleId))
    );
  };
  const tasks = (data.tasks ?? []).filter(
    (t) =>
      events.some((c) => c.id === t.eventId) &&
      (controls(t) || t.assigneeId === uid),
  );
  const personal = tasks.filter((t) => t.assigneeId === uid);
  const scoped = tasks.filter(
    (t) =>
      t.eventId === id ||
      events.some((e) => e.id === t.eventId && e.parentId === id),
  );
  const requests = data.requests?.filter(
    (r) => !term || events.some((c) => c.id === r.eventId),
  );
  const jobs = scoped.filter((t) => controls(t) && t.status !== "cancelled");
  const plan =
    data.edges &&
    !data.incomplete &&
    data.edges.every(
      (e) =>
        jobs.some((j) => j.id === e.taskId) &&
        jobs.some((j) => j.id === e.requiresId),
    )
      ? eventPlan(jobs, data.edges)
      : null;
  const members = data.members?.filter((m) => !m.leftAt) ?? [];
  async function send(url: string, body: object = {}, method = "POST") {
    if (busy) return;
    wait(true);
    fail("");
    try {
      const r = await fetch("/api/" + url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error((await r.json()).error);
      showToast("تغییرات ثبت شد.", "success");
      await refreshMe();
      if (url === "terms") setSelectedTermId((await r.json()).id);
      reload((n) => n + 1);
    } catch (err) {
      fail(err instanceof Error ? err.message : "خطای ارتباط");
    } finally {
      wait(false);
    }
  }
  function submit(url: string, extra: object = {}, method = "POST") {
    return (ev: FormEvent<HTMLFormElement>) => {
      ev.preventDefault();
      const fields: Record<string, FormDataEntryValue | null> =
        Object.fromEntries(
          [...new FormData(ev.currentTarget)].filter(([, v]) => v),
        );
      if (url.endsWith("/assign") && !fields.assigneeId)
        fields.assigneeId = null;
      if (fields.startsAt)
        fields.startsAt = new Date(String(fields.startsAt)).toISOString();
      void send(url, { ...fields, ...extra }, method);
    };
  }
  const people = (
    <select name="assigneeId" aria-label="مسئول">
      <option value="">بدون مسئول</option>
      {members.map((m) => (
        <option key={m.userId} value={m.userId}>
          {m.fullName}
        </option>
      ))}
    </select>
  );
  function list(rows: Task[]) {
    return rows.length ? (
      rows.map((t) => (
        <details
          id={"job-" + t.id}
          key={t.id}
          open={focus === t.id || undefined}
        >
          <summary>
            <span>
              {t.parentTaskId ? "↳ " : ""}
              {t.title}
              <small>
                {t.eventTitle} · {t.assigneeName ?? "بدون مسئول"}{" "}
                {t.dueAt && " · " + date(t.dueAt)}
              </small>
            </span>
            <span className="chip">
              {late(t) ? "موعد گذشته · " : ""}
              {labels[t.status]}
            </span>
          </summary>
          <p>{t.description}</p>
          {page === "events" && manage && current?.status === "active" && (
            <>
              {t.status !== "cancelled" && (
                <form
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    const f = new FormData(ev.currentTarget);
                    void send("planning", {
                      action: "plan",
                      id: t.id,
                      durationDays: f.get("days"),
                      dueAt: new Date(String(f.get("due"))).toISOString(),
                      requires: f.getAll("requires"),
                    });
                  }}
                >
                  <label>
                    مدت (روز){" "}
                    <input
                      required
                      type="number"
                      min="1"
                      max="3650"
                      name="days"
                      defaultValue={t.durationDays ?? ""}
                    />
                  </label>
                  <label>
                    موعد{" "}
                    <input
                      required
                      type="datetime-local"
                      name="due"
                      defaultValue={
                        t.dueAt && Number.isFinite(Date.parse(t.dueAt))
                          ? new Date(
                              Date.parse(t.dueAt) -
                                new Date(t.dueAt).getTimezoneOffset() * 60000,
                            )
                              .toISOString()
                              .slice(0, 16)
                          : ""
                      }
                    />
                  </label>
                  {jobs.length > 1 && (
                    <fieldset>
                      <legend>پیش‌نیازها</legend>
                      {jobs
                        .filter((j) => j.id !== t.id)
                        .map((j) => (
                          <label key={j.id}>
                            <input
                              type="checkbox"
                              name="requires"
                              value={j.id}
                              defaultChecked={data.edges?.some(
                                (e) =>
                                  e.taskId === t.id && e.requiresId === j.id,
                              )}
                            />{" "}
                            {j.title}{" "}
                          </label>
                        ))}
                    </fieldset>
                  )}
                  <button className="primary">ذخیره برنامه</button>
                </form>
              )}
              <button
                onClick={() =>
                  confirm("تسک به حذف‌شده‌ها منتقل شود؟") &&
                  send("planning", { id: t.id, action: "remove" })
                }
              >
                انتقال به حذف‌شده‌ها
              </button>
            </>
          )}

          {events.find((c) => c.id === t.eventId)?.status === "active" && (
            <div className="row">
              <Link href={"/events/" + t.eventId}>مشاهده ایونت ↖</Link>
              {manage &&
                page === "events" &&
                current?.status === "active" &&
                openTask(t) && (
                  <button
                    onClick={() =>
                      confirm("تسک لغو شود؟") &&
                      send("tasks/" + t.id + "/cancel")
                    }
                  >
                    لغو تسک
                  </button>
                )}
              {t.status === "in_progress" && (
                <button onClick={() => send("tasks/" + t.id + "/complete")}>
                  تکمیل
                </button>
              )}
              {controls(t) &&
                id === t.eventId &&
                !t.parentTaskId &&
                openTask(t) && (
                  <form onSubmit={submit("tasks/" + t.id + "/subtasks")}>
                    <input name="title" required placeholder="عنوان زیرتسک" />
                    {people}
                    <button>افزودن زیرتسک</button>
                  </form>
                )}
              {controls(t) && t.status === "paused" && (
                <button onClick={() => send("tasks/" + t.id + "/resume")}>
                  ازسرگیری
                </button>
              )}
              {controls(t) &&
                t.status !== "paused" &&
                openTask(t) &&
                id === t.eventId && (
                  <form onSubmit={submit("tasks/" + t.id + "/assign", {})}>
                    {people}
                    <button>واگذاری</button>
                  </form>
                )}
              {t.assigneeId === uid && t.status === "in_progress" && (
                <form onSubmit={submit("tasks/" + t.id + "/requests")}>
                  <select name="kind">
                    <option value="pause">وقفه</option>
                    <option value="withdrawal">انصراف</option>
                  </select>
                  <input required name="reason" placeholder="دلیل درخواست" />
                  <button>ثبت درخواست</button>
                </form>
              )}
            </div>
          )}
        </details>
      ))
    ) : (
      <small>موردی برای نمایش وجود ندارد.</small>
    );
  }
  const userOptions = data.users?.map((u) => (
    <option key={u.id} value={u.id}>
      {u.fullName}
    </option>
  ));
  const parents = available.filter(
    (c) =>
      c.permissions.canManageCircle &&
      (c.kind === "association" || (page !== "bits" && c.kind === "bit")),
  );
  const picker = (
    <select
      aria-label="انتخاب محدوده"
      value={id ?? ""}
      onChange={(ev) => choose(ev.target.value)}
    >
      {options.map((c) => (
        <option value={c.id} key={c.id}>
          {c.title}
        </option>
      ))}
    </select>
  );
  const partners = (data.collaborations ?? []).filter(
    (p) =>
      (!term || (p.termId ?? "legacy") === term.id) &&
      (!id || [p.eventId, p.providingBitId, p.requestingBitId].includes(id)),
  );
  const collab = partners.length > 0 && (
    <section>
      <h2>همکاری بین‌بیتی</h2>
      {partners.map((p) => (
        <details key={p.id}>
          <summary>
            {p.requestingBitTitle} ← {p.providingBitTitle}
            <small>
              {p.eventTitle} ·{" "}
              {p.mode === "outsourcing" ? "برون‌سپاری" : "منتورینگ"}
            </small>
          </summary>
          {p.description}
        </details>
      ))}
    </section>
  );
  function peerSummary(bitId: string) {
    if (
      !data.summaries ||
      bits.find((b) => b.id === bitId)?.permissions.canManageCircle
    )
      return null;
    const row = data.summaries.find((r) => r.bitId === bitId);
    return (
      <small>
        {num(row?.active ?? 0)} فعال · {num(row?.vacant ?? 0)} بدون مسئول ·{" "}
        {num(row?.pending ?? 0)} درخواست باز
      </small>
    );
  }
  const cards = (items: typeof cs) => (
    <div className="gridbox">
      {items.map((c) => (
        <Link
          className="tile"
          href={(c.kind === "bit" ? "/bits/" : "/events/") + c.id}
          key={c.id}
        >
          <div className="row">
            <Layers size={18} color="var(--accent)" />
            <b className="flex-1">{c.title}</b>
            <ArrowUpLeft size={17} />
          </div>
          <small>
            {c.isDirectOwner
              ? "مسئول اصلی"
              : c.mentoredRoleIds.length
                ? "منتور"
                : c.isMember
                  ? "عضو"
                  : c.description}
          </small>
          {c.kind === "bit" && peerSummary(c.id)}
          {c.kind === "event" && (
            <Summary rows={tasks.filter((t) => t.eventId === c.id)} />
          )}
        </Link>
      ))}
    </div>
  );
  const agenda = (data.items ?? [])
    .filter((i) =>
      i.kind === "meeting"
        ? !term ||
          (term.startDate
            ? i.date >= term.startDate &&
              (!term.endDate || i.date < term.endDate)
            : !me.terms.some((t) => t.startDate && i.date >= t.startDate))
        : tasks.some((t) => t.id === i.entityId),
    )
    .filter((i) => calendar || Date.parse(i.date) >= Date.now())
    .slice(0, calendar ? undefined : 4);
  const schedule = (
    <section>
      <h2>
        <CalendarDays className="inline" size={18} />{" "}
        {calendar ? "جلسه‌ها و موعدها" : "برنامه پیش رو"}
      </h2>
      {!agenda.length && <small>برنامه‌ای ثبت نشده است.</small>}
      {agenda.map((i) => (
        <div className="line" key={i.id}>
          {i.kind === "meeting" ? (
            <span>
              {i.title}
              <small>
                {i.location} ·{" "}
                {new Date(i.date).toLocaleTimeString("fa-IR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </small>
            </span>
          ) : (
            <Link href={"/tasks?focus=" + i.entityId}>{i.title}</Link>
          )}
          <small>{date(i.date)}</small>
        </div>
      ))}
    </section>
  );

  const owned = tasks.filter(controls),
    work = owned.filter(openTask);
  const matches = (title: string) =>
    title.toLowerCase().includes(q.toLowerCase());
  return (
    <div className="bk" aria-busy={busy}>
      {!page ? (
        <div className="welcome">
          <div>
            <small>{date(new Date().toISOString())}</small>
            <h1>سلام، {me.user.fullName}</h1>
            <p>
              {personal.filter(openTask).length
                ? num(personal.filter(openTask).length) + " کار باز دارید"
                : "همهٔ کارهای شما به‌روز است"}
            </p>
          </div>
          <span className="bitok-logo" />
        </div>
      ) : (
        <div className="row">
          <h1 className="flex-1">
            {mine
              ? "تسک‌های من"
              : current && !group
                ? current.title
                : titles[page]}
          </h1>
          {group && options.length > 0 && picker}
          {!id && ["bits", "tasks", "events"].includes(page) && (
            <input
              placeholder="جست‌وجو…"
              value={q}
              onChange={(ev) => search(ev.target.value)}
            />
          )}
        </div>
      )}
      {page === "events" && params.id && !current && (
        <section>
          این ایونت در دورهٔ انتخابی در دسترس نیست.{" "}
          <Link href="/events">ایونت‌های این دوره</Link>
        </section>
      )}
      {error && (
        <section role="alert">
          {error} <button onClick={() => reload(rev + 1)}>تلاش دوباره</button>
        </section>
      )}
      {!data.tasks ? (
        !error && <section>در حال دریافت اطلاعات…</section>
      ) : (
        <>
          {!page && (
            <>
              <div className="gridbox">
                <section>
                  <h2>
                    <CheckCircle2 className="inline" size={18} /> کارهای من
                  </h2>
                  {list(personal.filter(openTask).slice(0, 5))}
                  <Link className="primary" href="/tasks?mine=true">
                    همهٔ تسک‌های من ←
                  </Link>
                </section>
                {schedule}
              </div>
              {events.length > 0 && (
                <>
                  <h2 className="mt-6">ایونت‌های فعال</h2>
                  {cards(events.filter((e) => e.status === "active"))}
                </>
              )}
            </>
          )}
          {page === "dashboard" && (
            <>
              <section>
                <h2>نیازمند توجه</h2>
                {list(
                  tasks.filter(
                    (t) =>
                      late(t) ||
                      t.status === "unassigned" ||
                      t.status === "paused",
                  ),
                )}
              </section>
              {owned.length > 0 && (
                <section>
                  <h2>بار کاری اعضا</h2>
                  {events.map((c) => {
                    const rows = work.filter((t) => t.eventId === c.id);
                    return rows.length ? (
                      <details key={c.id}>
                        <summary>
                          {c.title}
                          <small>{num(rows.length)} کار باز</small>
                        </summary>
                        {Array.from(new Set(rows.map((t) => t.assigneeId))).map(
                          (a) => {
                            const group = rows.filter(
                              (t) => t.assigneeId === a,
                            );
                            return (
                              <div className="line" key={a ?? "none"}>
                                {group[0].assigneeName ?? "بدون مسئول"}
                                <small>
                                  {group.map((t) => t.title).join("، ")}
                                </small>
                              </div>
                            );
                          },
                        )}
                      </details>
                    ) : null;
                  })}
                </section>
              )}
              <section>
                <h2>مسئولیت‌های من</h2>
                {list(personal.filter(openTask))}
              </section>
              {cards(bits.filter((b) => b.permissions.canManageCircle))}
              {collab}
            </>
          )}
          {!id &&
            (!term || term.isActive || page === "bits") &&
            !mine &&
            !focus &&
            ["bits", "events", "tasks"].includes(page) &&
            parents.length > 0 && (
              <section>
                <details>
                  <summary>
                    {page === "bits" ? "افزودن بیت" : "ساخت ایونت"}
                  </summary>
                  <form
                    onSubmit={submit("circles", {
                      kind: page === "bits" ? "bit" : "event",
                    })}
                  >
                    <input name="title" required placeholder="عنوان" />
                    <select name="parentId">
                      {parents.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <select name="ownerId" required>
                      <option value="">انتخاب مسئول</option>
                      {userOptions}
                    </select>
                    <button className="primary">ایجاد</button>
                  </form>
                </details>
              </section>
            )}
          {page === "bits" &&
            !id &&
            cards(bits.filter((b) => matches(b.title)))}
          {current && (
            <>
              <section>
                <small>
                  {cs.find((c) => c.id === current.parentId)?.title}
                  {members.find((m) => m.userId === current.ownerId)
                    ?.fullName &&
                    " · " +
                      members.find((m) => m.userId === current.ownerId)
                        ?.fullName}{" "}
                  ·{" "}
                  {current.status === "active"
                    ? "فعال"
                    : current.status === "completed"
                      ? "تکمیل‌شده"
                      : "آرشیو"}
                </small>
                <p>{current.description}</p>
                {page === "events" &&
                  manage &&
                  current.status !== "archived" && (
                    <button
                      onClick={() => {
                        const complete = current.status === "active";
                        if (
                          confirm(
                            complete
                              ? "ایونت تکمیل شود؟ ویرایش تسک‌ها متوقف می‌شود."
                              : "ایونت آرشیو شود؟",
                          )
                        )
                          void send(
                            "circles/" +
                              id +
                              (complete ? "/complete" : "/archive"),
                          );
                      }}
                    >
                      {current.status === "active"
                        ? "تکمیل ایونت"
                        : "آرشیو ایونت"}
                    </button>
                  )}
                {page === "bits" && peerSummary(current.id)}
                {(page === "events" || manage) && (
                  <Summary rows={scoped} ring={page === "bits"} />
                )}
              </section>
              {page === "bits" ? (
                cards(events.filter((c) => c.parentId === id))
              ) : (
                <>
                  {(manage || current.mentoredRoleIds.length > 0) && (
                    <section>
                      {manage && scoped.length > 0 && (
                        <details>
                          <summary>ایجاد و تکمیل در ۷ روز گذشته</summary>
                          {Array.from({ length: 7 }, (_, i) => {
                            const day = new Date();
                            day.setDate(day.getDate() - 6 + i);
                            const sameDay = (v: string | null) =>
                              v &&
                              new Date(v).toDateString() === day.toDateString();
                            const added = scoped.filter((t) =>
                                sameDay(t.createdAt),
                              ).length,
                              done = scoped.filter((t) =>
                                sameDay(t.completedAt),
                              ).length;
                            return (
                              <div key={i} className="line">
                                <small>{date(day.toISOString())}</small>
                                <span>
                                  ایجاد {num(added)}{" "}
                                  <meter
                                    min={0}
                                    max={scoped.length}
                                    value={added}
                                  />
                                </span>
                                <span>
                                  تکمیل {num(done)}{" "}
                                  <meter
                                    min={0}
                                    max={scoped.length}
                                    value={done}
                                  />
                                </span>
                              </div>
                            );
                          })}
                        </details>
                      )}
                      <h2>مسیر بحرانی {manage ? "ایونت" : "نقش من"}</h2>
                      {plan ? (
                        <>
                          <small>
                            مدت برنامه {num(plan.total)} روز · بنفش یعنی بدون
                            زمان شناور. برای دیدن جزئیات روی تسک بزنید.
                          </small>
                          {plan.nodes.map((n) => {
                            const job = jobs.find((j) => j.id === n.id)!;
                            return (
                              <button
                                key={n.id}
                                style={{
                                  display: "block",
                                  width: "100%",
                                  textAlign: "right",
                                  height: "auto",
                                  padding: "10px 0",
                                }}
                                onClick={() => {
                                  const el = document.getElementById(
                                    "job-" + n.id,
                                  ) as HTMLDetailsElement;
                                  if (el) {
                                    el.open = true;
                                    el.scrollIntoView({ block: "center" });
                                  }
                                }}
                              >
                                {job.title} · {num(n.days)} روز ·{" "}
                                {n.slack
                                  ? num(n.slack) + " روز شناور"
                                  : "بحرانی"}{" "}
                                · {date(job.dueAt!)}
                                <span
                                  style={{
                                    display: "block",
                                    background: "#edeaf6",
                                    borderRadius: 8,
                                    marginTop: 5,
                                  }}
                                >
                                  <span
                                    style={{
                                      display: "block",
                                      height: 9,
                                      borderRadius: 8,
                                      marginInlineStart:
                                        (n.start * 100) / plan.total + "%",
                                      width: (n.days * 100) / plan.total + "%",
                                      background: n.slack
                                        ? "#267388"
                                        : "linear-gradient(90deg,#47338b,#711ca2)",
                                    }}
                                  />
                                </span>
                              </button>
                            );
                          })}
                        </>
                      ) : (
                        <small>
                          {data.incomplete
                            ? "بخشی از پیش‌نیازها خارج از دسترس یا لغوشده‌اند."
                            : "برای نمایش مسیر، مدت و موعد همهٔ کارها و حداقل یک وابستگی را در جزئیات تسک‌ها ثبت کنید."}
                        </small>
                      )}
                    </section>
                  )}
                  <section>
                    <h2>تسک‌ها و زیرتسک‌ها</h2>
                    {manage && current.status === "active" && (
                      <form onSubmit={submit("circles/" + id + "/tasks")}>
                        <input
                          name="title"
                          required
                          placeholder="عنوان تسک جدید"
                        />
                        {people}
                        <select name="roleId" aria-label="نقش">
                          <option value="">بدون نقش</option>
                          {data.roles?.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.title}
                            </option>
                          ))}
                        </select>
                        <button className="primary">افزودن تسک</button>
                      </form>
                    )}
                    {list(scoped)}
                    {manage &&
                      current.status === "active" &&
                      bits.some((b) => b.id === current.parentId) && (
                        <details>
                          <summary>ثبت همکاری بین‌بیتی</summary>
                          <form
                            onSubmit={submit("collaborations", {
                              eventId: id,
                              requestingBitId: current.parentId,
                            })}
                          >
                            <select
                              required
                              name="providingBitId"
                              aria-label="بیت همکار"
                            >
                              {bits
                                .filter((b) => b.id !== current.parentId)
                                .map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.title}
                                  </option>
                                ))}
                            </select>
                            <select name="mode" aria-label="نوع همکاری">
                              <option value="mentorship">منتورینگ</option>
                              <option value="outsourcing">برون‌سپاری</option>
                            </select>
                            <select
                              required
                              name="representativeId"
                              aria-label="نماینده"
                            >
                              {members.map((m) => (
                                <option key={m.userId} value={m.userId}>
                                  {m.fullName}
                                </option>
                              ))}
                            </select>
                            <input
                              required
                              minLength={2}
                              name="description"
                              placeholder="شرح همکاری"
                            />
                            <button>ثبت همکاری</button>
                          </form>
                        </details>
                      )}
                  </section>
                </>
              )}
              {collab}
            </>
          )}
          {(page === "tasks" || page === "events") && !id && (
            <>
              {!mine &&
                !focus &&
                ["active", "completed", "archived"].map((status, i) => {
                  const rows = events.filter(
                    (c) => c.status === status && matches(c.title),
                  );
                  return rows.length ? (
                    <div key={status}>
                      <h2 className="mt-5">
                        {["فعال", "تکمیل‌شده", "آرشیو"][i]}
                      </h2>
                      {cards(rows)}
                    </div>
                  ) : null;
                })}
              <section>
                <h2>{focus ? "جزئیات تسک" : "تسک‌ها"}</h2>
                {list(
                  (mine ? personal : tasks).filter((t) =>
                    focus ? t.id === focus : matches(t.title),
                  ),
                )}
              </section>
            </>
          )}
          {calendar && (
            <>
              {available.some((c) => c.permissions.canManageCircle) && (
                <section>
                  <details>
                    <summary>جلسه جدید</summary>
                    <form
                      onSubmit={submit("meetings", { audienceType: "circle" })}
                    >
                      <input required name="title" placeholder="موضوع" />
                      <select name="circleId">
                        {available
                          .filter((c) => c.permissions.canManageCircle)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title}
                            </option>
                          ))}
                      </select>
                      <input required type="datetime-local" name="startsAt" />
                      <button className="primary">ثبت جلسه</button>
                    </form>
                  </details>
                </section>
              )}
              {schedule}
            </>
          )}
          {page === "members" && me.permissions.canManageInvites && (
            <AssociationInvites isSecretary={me.permissions.isSecretary} />
          )}
          {group && (
            <section>
              {manage && page === "members" && (
                <form onSubmit={submit("circles/" + id + "/members")}>
                  <select required name="userId">
                    <option value="">انتخاب عضو</option>
                    {userOptions}
                  </select>
                  <button>افزودن عضو</button>
                </form>
              )}
              {manage && page === "tags" && (
                <form onSubmit={submit("circles/" + id + "/roles")}>
                  <input required name="title" placeholder="نام نقش" />
                  <select name="mentorId">
                    <option value="">بدون منتور</option>
                    {members
                      .filter((m) => m.userId !== circle?.ownerId)
                      .map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.fullName}
                        </option>
                      ))}
                  </select>
                  <button>تعریف نقش</button>
                </form>
              )}
              {!id && <small>محدودهٔ قابل مشاهده ندارید.</small>}
              {page === "reports" ? (
                data.logs
                  ?.filter(
                    (l) =>
                      !term ||
                      circle?.kind === "event" ||
                      (term.startDate
                        ? l.createdAt >= term.startDate &&
                          (!term.endDate || l.createdAt < term.endDate)
                        : !me.terms.some(
                            (t) => t.startDate && l.createdAt >= t.startDate,
                          )),
                  )
                  .map((l) => (
                    <div key={l.id} className="line">
                      {l.actorName} · {l.action}
                      <small>{date(l.createdAt)}</small>
                    </div>
                  ))
              ) : (
                <>
                  {page === "members" &&
                    members.map((m) => (
                      <div className="line" key={m.userId}>
                        {m.fullName}
                        <small>
                          {m.userId === circle?.ownerId
                            ? "مسئول"
                            : data.roles
                                ?.filter((r) =>
                                  r.members.some((p) => p.userId === m.userId),
                                )
                                .map((r) => r.title)
                                .join("، ") || "عضو"}
                        </small>
                      </div>
                    ))}
                  {data.roles?.map((r) => (
                    <details key={r.id}>
                      <summary>
                        {r.title}
                        <small>{r.mentorName}</small>
                      </summary>
                      {r.members.map((m) => m.fullName).join("، ")}
                    </details>
                  ))}
                  {!data.roles?.length && <small>نقشی ثبت نشده است.</small>}
                </>
              )}
            </section>
          )}
          {page === "requests" && (
            <section>
              {!requests?.length && <small>درخواستی ندارید.</small>}
              {requests?.map((r) => (
                <div className="line" key={r.id}>
                  <span>
                    {r.taskTitle} · {r.kind === "pause" ? "وقفه" : "انصراف"}
                    <small>{r.reason}</small>
                  </span>
                  {r.status === "pending" && r.reviewerId === uid ? (
                    <div className="row">
                      {["approved", "rejected"].map((decision, i) => (
                        <button
                          key={decision}
                          onClick={() =>
                            send("requests/" + r.id + "/resolve", { decision })
                          }
                        >
                          {i ? "رد" : "تأیید"}
                        </button>
                      ))}
                    </div>
                  ) : (
                    {
                      approved: "تأیید",
                      rejected: "رد",
                      pending: "منتظر تصمیم",
                      reassigned: "واگذار شد",
                    }[r.status]
                  )}
                </div>
              ))}
            </section>
          )}
          {page === "trash" && (
            <section>
              <h2>تسک‌های حذف‌شده</h2>
              {data.removed
                ?.filter((t) => events.some((c) => c.id === t.eventId))
                .map((t) => (
                  <div className="line" key={t.id}>
                    {t.title}
                    <button
                      onClick={() =>
                        send("planning", { id: t.id, action: "restore" })
                      }
                    >
                      بازیابی
                    </button>
                  </div>
                ))}
              <h2>آرشیو ایونت‌ها</h2>
              {cards(events.filter((c) => c.status === "archived"))}
            </section>
          )}
          {page === "settings" && (
            <>
              {" "}
              <section>
                <h2>دوره‌های انجمن</h2>
                {me.terms
                  .filter((t) => t.startDate)
                  .map((t) => (
                    <div key={t.id} className="line">
                      {t.name}
                      <small>
                        {date(t.startDate)} تا{" "}
                        {t.endDate ? date(t.endDate) : "اکنون"}
                      </small>
                    </div>
                  ))}
                {me.permissions.isSecretary && (
                  <form
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      if (
                        confirm(
                          "دورهٔ فعلی پایان می‌یابد و ایونت‌های قبلی در دورهٔ خود باقی می‌مانند. ادامه می‌دهید؟",
                        )
                      )
                        submit("terms")(ev);
                    }}
                  >
                    <input
                      required
                      name="name"
                      placeholder="نام دوره جدید"
                      maxLength={80}
                    />
                    <button className="primary">شروع دوره</button>
                  </form>
                )}
              </section>
              <section>
                <h2>
                  {me.user.fullName} · {me.user.username}
                </h2>
                <form onSubmit={submit("auth/password")}>
                  <input
                    type="password"
                    name="currentPassword"
                    required
                    placeholder="رمز فعلی"
                  />
                  <input
                    type="password"
                    name="newPassword"
                    required
                    minLength={6}
                    placeholder="رمز جدید"
                  />
                  <button className="primary">تغییر رمز</button>
                </form>
              </section>
              {me.permissions.isSecretary && (
                <section>
                  <h2>مدل هوش مصنوعی</h2>
                  <form onSubmit={submit("settings/ai", {}, "PUT")}>
                    <select name="provider" defaultValue={me.aiStatus.provider}>
                      <option value="gemini">Gemini</option>
                      <option value="openai">OpenAI</option>
                    </select>
                    <input
                      type="password"
                      name="apiKey"
                      required
                      placeholder="کلید API"
                    />
                    <input name="model" placeholder="مدل" />
                    <input name="baseUrl" placeholder="آدرس سرویس" />
                    <button className="primary">ذخیره</button>
                  </form>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
