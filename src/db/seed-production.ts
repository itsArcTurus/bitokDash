import bcrypt from "bcryptjs";
import { db } from "./index";
import {
  associations,
  associationMemberships,
  bitMemberships,
  bits,
  terms,
  users,
} from "./schema";

interface ProdUserSeed {
  id: string;
  username: string;
  fullName: string;
  avatarColor: string;
  associationRole: "secretary" | "member";
  bitMembership?: {
    bitId: string;
    role: "coordinator" | "member" | "mentor";
  };
}

const ASSOCIATION_ID = "assoc-bitok";
const TERM_ID = "term-bitok-1405-fall";

const PROD_BITS = [
  {
    id: "bit-challenge",
    name: "BitChallenge",
    slug: "bitchallenge",
    description: "طراحی مسابقات الگوریتمی، باگ‌بانتی و رویدادهای رقابتی",
    color: "#254EDB",
    icon: "Trophy",
  },
  {
    id: "bit-road",
    name: "BitRoad",
    slug: "bitroad",
    description: "نقشه راه یادگیری، بوت‌کمپ‌ها و کارگاه‌های مهارتی",
    color: "#0D9488",
    icon: "Compass",
  },
  {
    id: "bit-zerobit",
    name: "ZeroBit",
    slug: "zerobit",
    description: "زیرساخت فنی، سرورها، وب‌سایت و پروژه‌های متن‌باز انجمن",
    color: "#7C3AED",
    icon: "Cpu",
  },
  {
    id: "bit-learn",
    name: "BitLearn",
    slug: "bitlearn",
    description: "دوره‌های آموزشی، محتوای علمی و یادگیری تخصصی",
    color: "#0284C7",
    icon: "BookOpen",
  },
  {
    id: "bit-talk",
    name: "BitTalk",
    slug: "bittalk",
    description: "نشست‌های تخصصی، ارائه‌ها و گفت‌وگوهای علمی",
    color: "#D97706",
    icon: "Mic",
  },
  {
    id: "bit-media",
    name: "BitMedia",
    slug: "bitmedia",
    description: "تولید محتوا، طراحی گرافیک، تیزر و اطلاع‌رسانی رویدادها",
    color: "#DB2777",
    icon: "Megaphone",
  },
  {
    id: "bit-general",
    name: "عمومی انجمن",
    slug: "general",
    description: "امور ستادی، مجوزهای دانشگاه و هماهنگی جلسات شورا",
    color: "#475569",
    icon: "Building2",
  },
] as const;

const PROD_USERS: ProdUserSeed[] = [
  {
    id: "user-admin",
    username: "admin",
    fullName: "Manager",
    avatarColor: "#9333EA",
    associationRole: "secretary",
  },
  {
    id: "user-arcturus",
    username: "arcturus",
    fullName: "علی بخشی",
    avatarColor: "#2563EB",
    associationRole: "secretary",
    bitMembership: { bitId: "bit-challenge", role: "mentor" },
  },
  {
    id: "user-amin",
    username: "amin",
    fullName: "امین علیان",
    avatarColor: "#4F46E5",
    associationRole: "member",
    bitMembership: { bitId: "bit-challenge", role: "coordinator" },
  },
  {
    id: "user-imfami",
    username: "imfami",
    fullName: "فاطمه میرجلیلی",
    avatarColor: "#9333EA",
    associationRole: "member",
    bitMembership: { bitId: "bit-road", role: "coordinator" },
  },
  {
    id: "user-ali",
    username: "ali",
    fullName: "علی نصیری",
    avatarColor: "#7C3AED",
    associationRole: "member",
    bitMembership: { bitId: "bit-zerobit", role: "coordinator" },
  },
  {
    id: "user-reyhane",
    username: "reyhane",
    fullName: "ریحانه میرنامی",
    avatarColor: "#6D28D9",
    associationRole: "member",
    bitMembership: { bitId: "bit-learn", role: "coordinator" },
  },
  {
    id: "user-radan",
    username: "radan",
    fullName: "رادان روشن راد",
    avatarColor: "#0284C7",
    associationRole: "member",
    bitMembership: { bitId: "bit-talk", role: "coordinator" },
  },
  {
    id: "user-40435263",
    username: "40435263",
    fullName: "فهیمه طامهری",
    avatarColor: "#0D9488",
    associationRole: "member",
  },
  {
    id: "user-melika",
    username: "melika",
    fullName: "ملیکا نادری زاد",
    avatarColor: "#6366F1",
    associationRole: "member",
    bitMembership: { bitId: "bit-media", role: "coordinator" },
  },
  {
    id: "user-zeynabdi",
    username: "zeynabdi",
    fullName: "زینب عبدی",
    avatarColor: "#7E22CE",
    associationRole: "member",
    bitMembership: { bitId: "bit-media", role: "member" },
  },
];

export async function seedProductionDatabase(forceReset = false) {
  const targetUrl =
    process.env.TURSO_DATABASE_URL ||
    process.env.DATABASE_URL ||
    "file:./local.db";
  console.log(`Target database: ${targetUrl}`);

  if (forceReset) {
    console.log("Resetting existing data (--reset)...");
    await db.delete(associations);
    await db.delete(users);
  }

  const now = new Date().toISOString();

  await db
    .insert(associations)
    .values({
      id: ASSOCIATION_ID,
      slug: "bitok",
      name: "انجمن علمی بیتوک",
      description:
        "فضای هماهنگی یکپارچه بیت‌های تخصصی، رویدادها و پیگیری کارهای انجمن",
      createdAt: now,
    })
    .onConflictDoNothing();

  await db
    .insert(terms)
    .values({
      id: TERM_ID,
      associationId: ASSOCIATION_ID,
      name: "پاییز ۱۴۰۵",
      startDate: now,
      endDate: null,
      isActive: true,
      createdAt: now,
    })
    .onConflictDoNothing();

  for (const bit of PROD_BITS) {
    await db
      .insert(bits)
      .values({
        id: bit.id,
        associationId: ASSOCIATION_ID,
        name: bit.name,
        slug: bit.slug,
        description: bit.description,
        color: bit.color,
        icon: bit.icon,
        isArchived: false,
        createdAt: now,
      })
      .onConflictDoNothing();
  }

  for (const u of PROD_USERS) {
    const normalizedUsername = u.username.toLowerCase();
    const passwordHash = await bcrypt.hash(normalizedUsername, 10);

    await db
      .insert(users)
      .values({
        id: u.id,
        username: normalizedUsername,
        passwordHash,
        fullName: u.fullName,
        email: "",
        avatarColor: u.avatarColor,
        mustChangePassword: false,
        createdAt: now,
      })
      .onConflictDoNothing();

    await db
      .insert(associationMemberships)
      .values({
        id: `am-${normalizedUsername}`,
        associationId: ASSOCIATION_ID,
        userId: u.id,
        role: u.associationRole,
        joinedAt: now,
      })
      .onConflictDoNothing();

    if (u.bitMembership) {
      await db
        .insert(bitMemberships)
        .values({
          id: `bm-${normalizedUsername}-${u.bitMembership.bitId}`,
          bitId: u.bitMembership.bitId,
          userId: u.id,
          role: u.bitMembership.role,
          joinedAt: now,
        })
        .onConflictDoNothing();
    }
  }

  console.log(
    `Production seed complete: 1 association, 1 active term, ${PROD_BITS.length} bits, ${PROD_USERS.length} users.`
  );
}

if (require.main === module) {
  const force = process.argv.includes("--reset");
  seedProductionDatabase(force)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Production seed failed:", err);
      process.exit(1);
    });
}
