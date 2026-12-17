import {
  sqliteTable,
  text,
  integer,
  uniqueIndex,
  index,
  primaryKey,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

export const associations = sqliteTable("associations", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  createdAt: text("created_at").notNull(),
});

export const terms = sqliteTable(
  "terms",
  {
    id: text("id").primaryKey(),
    associationId: text("association_id")
      .notNull()
      .references(() => associations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    startDate: text("start_date").notNull(),
    endDate: text("end_date"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("terms_assoc_idx").on(table.associationId)]
);

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  fullName: text("full_name").notNull(),
  email: text("email").notNull().default(""),
  avatarColor: text("avatar_color").notNull().default("#254EDB"),
  mustChangePassword: integer("must_change_password", { mode: "boolean" })
    .notNull()
    .default(false),
  createdAt: text("created_at").notNull(),
});

export const associationMemberships = sqliteTable(
  "association_memberships",
  {
    id: text("id").primaryKey(),
    associationId: text("association_id")
      .notNull()
      .references(() => associations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["secretary", "core_member", "member"] })
      .notNull()
      .default("member"),
    joinedAt: text("joined_at").notNull(),
  },
  (table) => [
    uniqueIndex("assoc_member_uniq").on(table.associationId, table.userId),
    index("assoc_member_user_idx").on(table.userId),
  ]
);

export const bits = sqliteTable(
  "bits",
  {
    id: text("id").primaryKey(),
    associationId: text("association_id")
      .notNull()
      .references(() => associations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description").notNull().default(""),
    color: text("color").notNull().default("#254EDB"),
    icon: text("icon").notNull().default("Layers"),
    isArchived: integer("is_archived", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("bits_assoc_slug_uniq").on(table.associationId, table.slug),
    index("bits_assoc_idx").on(table.associationId),
  ]
);

export const bitMemberships = sqliteTable(
  "bit_memberships",
  {
    id: text("id").primaryKey(),
    bitId: text("bit_id")
      .notNull()
      .references(() => bits.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["coordinator", "member", "mentor"] }).notNull(),
    joinedAt: text("joined_at").notNull(),
  },
  (table) => [
    uniqueIndex("bit_member_uniq").on(table.bitId, table.userId),
    index("bit_member_user_idx").on(table.userId),
  ]
);

export const inviteLinks = sqliteTable(
  "invite_links",
  {
    id: text("id").primaryKey(),
    associationId: text("association_id")
      .notNull()
      .references(() => associations.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    label: text("label").notNull().default("دعوت‌نامه عمومی"),
    bitId: text("bit_id").references(() => bits.id, { onDelete: "set null" }),
    bitRole: text("bit_role", { enum: ["coordinator", "member", "mentor"] }),
    createdById: text("created_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: text("expires_at"),
    maxUses: integer("max_uses"),
    usedCount: integer("used_count").notNull().default(0),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("invite_assoc_idx").on(table.associationId)]
);

export const tags = sqliteTable(
  "tags",
  {
    id: text("id").primaryKey(),
    associationId: text("association_id")
      .notNull()
      .references(() => associations.id, { onDelete: "cascade" }),
    bitId: text("bit_id").references(() => bits.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("#0D9488"),
    description: text("description").notNull().default(""),
    targetDate: text("target_date"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("tags_assoc_idx").on(table.associationId),
    index("tags_bit_idx").on(table.bitId),
  ]
);

export const tagMentors = sqliteTable(
  "tag_mentors",
  {
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assignedAt: text("assigned_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tagId, table.userId] }),
    index("tag_mentors_user_idx").on(table.userId),
  ]
);

export const tagMembers = sqliteTable(
  "tag_members",
  {
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addedAt: text("added_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tagId, table.userId] }),
    index("tag_members_user_idx").on(table.userId),
  ]
);

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    associationId: text("association_id")
      .notNull()
      .references(() => associations.id, { onDelete: "cascade" }),
    termId: text("term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    bitId: text("bit_id")
      .notNull()
      .references(() => bits.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    status: text("status", {
      enum: [
        "in_progress",
        "pause_requested",
        "blocked",
        "completed",
        "cancelled",
      ],
    })
      .notNull()
      .default("in_progress"),
    priority: text("priority", { enum: ["low", "normal", "high"] })
      .notNull()
      .default("normal"),
    assigneeId: text("assignee_id").references(() => users.id, {
      onDelete: "set null",
    }),
    creatorId: text("creator_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deadline: text("deadline"),
    completedAt: text("completed_at"),
    blockedByTaskId: text("blocked_by_task_id").references(
      (): AnySQLiteColumn => tasks.id,
      { onDelete: "set null" }
    ),
    blockCategory: text("block_category"),
    blockReason: text("block_reason"),
    pauseCategory: text("pause_category"),
    pauseReason: text("pause_reason"),
    cancelCategory: text("cancel_category"),
    cancelReason: text("cancel_reason"),
    position: integer("position").notNull().default(0),
    deletedAt: text("deleted_at"),
    deletedById: text("deleted_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("tasks_assoc_term_idx").on(table.associationId, table.termId),
    index("tasks_bit_idx").on(table.bitId),
    index("tasks_status_idx").on(table.status),
    index("tasks_assignee_idx").on(table.assigneeId),
    index("tasks_deleted_idx").on(table.deletedAt),
    index("tasks_blocker_idx").on(table.blockedByTaskId),
  ]
);

export const taskTags = sqliteTable(
  "task_tags",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.taskId, table.tagId] })]
);

export const subtasks = sqliteTable(
  "subtasks",
  {
    id: text("id").primaryKey(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    isCompleted: integer("is_completed", { mode: "boolean" })
      .notNull()
      .default(false),
    position: integer("position").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("subtasks_task_idx").on(table.taskId)]
);

export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    kind: text("kind", {
      enum: [
        "comment",
        "progress",
        "pause_request",
        "blocker",
        "cancel",
        "system",
      ],
    })
      .notNull()
      .default("comment"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("comments_task_idx").on(table.taskId)]
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    associationId: text("association_id")
      .notNull()
      .references(() => associations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type", {
      enum: [
        "assigned",
        "comment",
        "pause_requested",
        "request_resolved",
        "unblocked",
        "overdue",
        "meeting",
      ],
    }).notNull(),
    taskId: text("task_id").references(() => tasks.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    isRead: integer("is_read", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("notifications_user_idx").on(table.userId, table.isRead),
    index("notifications_assoc_idx").on(table.associationId),
  ]
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    associationId: text("association_id")
      .notNull()
      .references(() => associations.id, { onDelete: "cascade" }),
    actorId: text("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action").notNull(),
    metadataJson: text("metadata_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("audit_assoc_idx").on(table.associationId, table.createdAt),
  ]
);

export const aiSettings = sqliteTable("ai_settings", {
  associationId: text("association_id")
    .primaryKey()
    .references(() => associations.id, { onDelete: "cascade" }),
  provider: text("provider", { enum: ["gemini", "openai"] })
    .notNull()
    .default("gemini"),
  apiKey: text("api_key").notNull().default(""),
  baseUrl: text("base_url").notNull().default(""),
  model: text("model").notNull().default(""),
  updatedById: text("updated_by_id").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedAt: text("updated_at").notNull(),
});

export const directMessages = sqliteTable(
  "direct_messages",
  {
    id: text("id").primaryKey(),
    associationId: text("association_id")
      .notNull()
      .references(() => associations.id, { onDelete: "cascade" }),
    senderId: text("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    isRead: integer("is_read", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("dm_assoc_pair_idx").on(
      table.associationId,
      table.senderId,
      table.recipientId,
      table.createdAt
    ),
    index("dm_recipient_read_idx").on(
      table.associationId,
      table.recipientId,
      table.isRead
    ),
  ]
);

export const taskDependencies = sqliteTable(
  "task_dependencies",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    dependsOnTaskId: text("depends_on_task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.taskId, table.dependsOnTaskId] }),
    index("task_deps_task_idx").on(table.taskId),
    index("task_deps_prereq_idx").on(table.dependsOnTaskId),
  ]
);

export const meetings = sqliteTable(
  "meetings",
  {
    id: text("id").primaryKey(),
    associationId: text("association_id")
      .notNull()
      .references(() => associations.id, { onDelete: "cascade" }),
    termId: text("term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    bitId: text("bit_id").references(() => bits.id, { onDelete: "set null" }),
    tagId: text("tag_id").references(() => tags.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    location: text("location").notNull().default(""),
    startsAt: text("starts_at").notNull(),
    durationMinutes: integer("duration_minutes").notNull().default(60),
    audienceType: text("audience_type", {
      enum: ["association", "core_circle", "bit", "custom"],
    })
      .notNull()
      .default("association"),
    createdById: text("created_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("meetings_assoc_term_start_idx").on(
      table.associationId,
      table.termId,
      table.startsAt
    ),
    index("meetings_bit_idx").on(table.bitId),
  ]
);

export const meetingAttendees = sqliteTable(
  "meeting_attendees",
  {
    meetingId: text("meeting_id")
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["invited", "accepted", "declined"] })
      .notNull()
      .default("invited"),
  },
  (table) => [
    primaryKey({ columns: [table.meetingId, table.userId] }),
    index("meeting_att_user_idx").on(table.userId),
  ]
);
