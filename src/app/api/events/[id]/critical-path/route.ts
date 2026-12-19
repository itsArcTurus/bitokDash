import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import {
  buildArchifyWorkflowJson,
  computeEventCriticalPath,
  type CriticalPathTaskInput,
} from "@/lib/critical-path";
import { DEMO_TAGS } from "@/lib/legacy-demo-data";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  const { id } = await context.params;
  const tag = DEMO_TAGS.find((t) => t.id === id) ?? DEMO_TAGS[0];
  const now = new Date();
  const iso = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();

  const tasks: CriticalPathTaskInput[] = [
    {
      id: "t-2",
      title: "راه‌اندازی سرور داوری DOMjudge و تست بار",
      bitId: "c-bitchallenge",
      bitName: "BitChallenge",
      bitColor: "#254EDB",
      status: "completed",
      priority: "high",
      assigneeName: "سارا محمدی",
      deadline: iso(-2),
      createdAt: iso(-10),
      isOverdue: false,
    },
    {
      id: "t-1",
      title: "طراحی و بازبینی بانک سوالات سطح متوسط و سخت",
      bitId: "c-bitchallenge",
      bitName: "BitChallenge",
      bitColor: "#254EDB",
      status: "in_progress",
      priority: "high",
      assigneeName: "علی رضایی",
      deadline: iso(1),
      createdAt: iso(-8),
      isOverdue: false,
    },
    {
      id: "t-3",
      title: "ترجمه و یکدست‌سازی صورت سوالات به فارسی",
      bitId: "c-bitchallenge",
      bitName: "BitChallenge",
      bitColor: "#254EDB",
      status: "pause_requested",
      priority: "normal",
      assigneeName: "نیلوفر راد",
      deadline: iso(-1),
      createdAt: iso(-6),
      isOverdue: true,
      pauseReason: "نیاز به بازبینی لاتک",
    },
    {
      id: "t-7",
      title: "طراحی پوستر اصلی و تیزر معرفی",
      bitId: "c-bitmedia",
      bitName: "BitMedia",
      bitColor: "#EC4899",
      status: "in_progress",
      priority: "normal",
      assigneeName: "امیرحسین مرادی",
      deadline: iso(2),
      createdAt: iso(-5),
      isOverdue: false,
    },
  ];

  const edges = [
    { fromTaskId: "t-2", toTaskId: "t-1" },
    { fromTaskId: "t-1", toTaskId: "t-3" },
    { fromTaskId: "t-1", toTaskId: "t-7" },
  ];

  const analysis = computeEventCriticalPath({
    event: {
      id: tag.id,
      name: tag.name,
      color: tag.color,
      description: tag.description,
      targetDate: tag.targetDate ?? null,
    },
    tasks,
    edges,
    now,
  });

  return jsonOk({
    analysis,
    archifyWorkflow: buildArchifyWorkflowJson(analysis),
    availableTasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      bitName: t.bitName,
      status: t.status,
    })),
  });
}
