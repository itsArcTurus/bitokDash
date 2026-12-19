export const DEMO_ACCOUNTS = [
  { username: "mahdi", name: "مهدی کریمی", role: "دبیر انجمن", desc: "مرور وضعیت انجمن و همهٔ بیت‌ها", color: "#254EDB" },
  { username: "reyhane", name: "ریحانه شریفی", role: "هد بیت", desc: "مدیریت بیت‌های تحت مسئولیت و رویدادهای آن‌ها", color: "#7C3AED" },
  { username: "sara", name: "سارا محمدی", role: "کوردینیتور", desc: "مدیریت رویدادها و پیگیری تسک‌های تیم", color: "#0D9488" },
  { username: "hamedi", name: "دکتر حامدی", role: "منتور", desc: "بررسی درخواست‌ها و بار کاری اعضای نقش‌های تحت مسئولیت", color: "#4F46E5" },
  { username: "ali", name: "علی رضایی", role: "عضو بیت", desc: "انجام تسک‌های شخصی و پیگیری درخواست‌ها", color: "#D97706" },
  { username: "demo_member", name: "رها نوری", role: "عضو انجمن", desc: "عضویت در انجمن بدون عضویت در بیت یا رویداد", color: "#64748B" },
];

export function isDemoAccount(id: string, username: string) {
  return id === "u-" + username && DEMO_ACCOUNTS.some(account => account.username === username);
}
