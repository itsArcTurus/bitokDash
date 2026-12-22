import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

// V2 schema. The old schema remains isolated until its UI and API routes are replaced.
export const systemUsers = sqliteTable("system_users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  fullName: text("full_name").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  isCoreMember: integer("is_core_member", { mode: "boolean" }).notNull().default(false),
  onboardingCompleted: integer("onboarding_completed", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
});

export const systemTerms = sqliteTable("system_terms", {
 id:text("id").primaryKey(),name:text("name").notNull().unique(),
 startDate:text("start_date").notNull(),endDate:text("end_date"),
 isActive:integer("is_active",{mode:"boolean"}).notNull().default(true),
},t=>[uniqueIndex("one_current_term").on(t.isActive).where(sql`${t.isActive}=1`)]);

export const systemInvites = sqliteTable("system_invites", {
  id: text("id").primaryKey(),
  associationId: text("association_id").notNull().references(() => circles.id),
  createdById: text("created_by_id").notNull().references(() => systemUsers.id),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  revokedAt: text("revoked_at"),
  redeemedAt: text("redeemed_at"),
  redeemedById: text("redeemed_by_id").references(() => systemUsers.id),
}, (table) => [
  index("system_invites_creator_idx").on(table.associationId, table.createdById, table.createdAt),
]);

export const circles = sqliteTable("circles", {
  id: text("id").primaryKey(),
  parentId: text("parent_id").references((): AnySQLiteColumn => circles.id),
  kind: text("kind", { enum: ["association", "bit", "event", "workgroup"] }).notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  slug: text("slug"),
  termId:text("term_id").references(()=>systemTerms.id),
  depth: integer("depth").notNull(),
  ownerId: text("owner_id").notNull().references(() => systemUsers.id),
  status: text("status", { enum: ["active", "completed", "archived"] }).notNull().default("active"),
  createdAt: text("created_at").notNull(),
  completedAt: text("completed_at"),
  archivedAt: text("archived_at"),
}, (table) => [
  index("circles_parent_idx").on(table.parentId),
  index("circles_owner_idx").on(table.ownerId),
  uniqueIndex("circles_parent_slug_uniq").on(table.parentId, table.slug),
  uniqueIndex("circles_one_root_uniq").on(table.kind).where(sql`${table.kind} = 'association'`),
  check("circles_depth_ck", sql`${table.depth} between 1 and 3`),
  check("circles_root_shape_ck", sql`(${table.kind} = 'association' and ${table.parentId} is null and ${table.depth} = 1) or (${table.kind} != 'association' and ${table.parentId} is not null and ${table.depth} > 1)`),
  check("circles_event_dates_ck", sql`(${table.status} != 'archived' or ${table.archivedAt} is not null)`),
  check("circles_bit_active_ck", sql`(${table.kind} != 'bit' or ${table.status} = 'active')`),
]);

export const circleMemberships = sqliteTable("circle_memberships", {
  id: text("id").primaryKey(),
  circleId: text("circle_id").notNull().references(() => circles.id),
  userId: text("user_id").notNull().references(() => systemUsers.id),
  joinedAt: text("joined_at").notNull(),
  leftAt: text("left_at"),
}, (table) => [
  index("circle_members_circle_idx").on(table.circleId),
  index("circle_members_user_idx").on(table.userId),
  uniqueIndex("circle_members_active_uniq").on(table.circleId, table.userId).where(sql`${table.leftAt} is null`),
  check("circle_members_dates_ck", sql`${table.leftAt} is null or ${table.leftAt} >= ${table.joinedAt}`),
]);

export const circleRoles = sqliteTable("circle_roles", {
  id: text("id").primaryKey(),
  circleId: text("circle_id").notNull().references(() => circles.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  mentorId: text("mentor_id").references(() => systemUsers.id),
  createdAt: text("created_at").notNull(),
}, (table) => [index("circle_roles_circle_idx").on(table.circleId)]);

export const roleMembers = sqliteTable("role_members", {
  id: text("id").primaryKey(),
  roleId: text("role_id").notNull().references(() => circleRoles.id),
  userId: text("user_id").notNull().references(() => systemUsers.id),
  joinedAt: text("joined_at").notNull(),
  leftAt: text("left_at"),
}, (table) => [
  index("role_members_role_idx").on(table.roleId),
  index("role_members_user_idx").on(table.userId),
  uniqueIndex("role_members_active_uniq").on(table.roleId, table.userId).where(sql`${table.leftAt} is null`),
  check("role_members_dates_ck", sql`${table.leftAt} is null or ${table.leftAt} >= ${table.joinedAt}`),
]);

export const taskAssignments = sqliteTable("task_assignments", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull().references(() => eventTasks.id),
  assigneeId: text("assignee_id").notNull().references(() => systemUsers.id),
  assignedById: text("assigned_by_id").notNull().references(() => systemUsers.id),
  assignedAt: text("assigned_at").notNull(),
  endedAt: text("ended_at"),
}, (table) => [index("task_assignments_task_idx").on(table.taskId)]);

export const eventTasks = sqliteTable("event_tasks", {
  id: text("id").primaryKey(),
  eventId: text("event_id").notNull().references(() => circles.id),
  parentTaskId: text("parent_task_id").references((): AnySQLiteColumn => eventTasks.id),
  roleId: text("role_id").references(() => circleRoles.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  assigneeId: text("assignee_id").references(() => systemUsers.id),
  status: text("status", { enum: ["in_progress", "paused", "completed", "cancelled", "unassigned"] }).notNull().default("in_progress"),
  position: integer("position"),
  durationDays:integer("duration_days"),
  deletedAt:text("deleted_at"),
  dueAt: text("due_at"),
  createdById: text("created_by_id").notNull().references(() => systemUsers.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  completedAt: text("completed_at"),
}, (table) => [
  index("event_tasks_event_idx").on(table.eventId),
  index("event_tasks_parent_idx").on(table.parentTaskId),
  index("event_tasks_assignee_idx").on(table.assigneeId),
  check("event_tasks_assignee_status_ck", sql`(${table.status} = 'unassigned' and ${table.assigneeId} is null) or (${table.status} != 'unassigned' and ${table.assigneeId} is not null)`),
]);

export const taskRequests = sqliteTable("task_requests", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull().references(() => eventTasks.id),
  requesterId: text("requester_id").notNull().references(() => systemUsers.id),
  reviewerId: text("reviewer_id").notNull().references(() => systemUsers.id),
  kind: text("kind", { enum: ["pause", "withdrawal"] }).notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected", "reassigned"] }).notNull().default("pending"),
  reason: text("reason").notNull(),
  decisionNote: text("decision_note"),
  createdAt: text("created_at").notNull(),
  resolvedAt: text("resolved_at"),
}, (table) => [index("task_requests_task_idx").on(table.taskId), index("task_requests_reviewer_idx").on(table.reviewerId, table.status)]);

export const collaborations = sqliteTable("collaborations", {
  id: text("id").primaryKey(),
  eventId: text("event_id").notNull().references(() => circles.id),
  requestingBitId: text("requesting_bit_id").notNull().references(() => circles.id),
  providingBitId: text("providing_bit_id").notNull().references(() => circles.id),
  mode: text("mode", { enum: ["outsourcing", "mentorship"] }).notNull(),
  representativeId: text("representative_id").references(() => systemUsers.id),
  description: text("description").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("collaborations_event_idx").on(table.eventId)]);

export const systemNotifications = sqliteTable("system_notifications", {
  id: text("id").primaryKey(),
  recipientId: text("recipient_id").notNull().references(() => systemUsers.id),
  circleId: text("circle_id").references(() => circles.id),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  readAt: text("read_at"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("system_notifications_recipient_idx").on(table.recipientId, table.readAt)]);

export const systemAudit = sqliteTable("system_audit", {
  id: text("id").primaryKey(),
  circleId: text("circle_id").references(() => circles.id),
  actorId: text("actor_id").notNull().references(() => systemUsers.id),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  action: text("action").notNull(),
  beforeJson: text("before_json"),
  afterJson: text("after_json"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("system_audit_circle_idx").on(table.circleId, table.createdAt)]);

export const systemAiSettings = sqliteTable("system_ai_settings", {
  id: text("id").primaryKey(),
  provider: text("provider", { enum: ["gemini", "openai"] }).notNull().default("gemini"),
  apiKey: text("api_key").notNull().default(""),
  baseUrl: text("base_url").notNull().default(""),
  model: text("model").notNull().default(""),
  updatedById: text("updated_by_id").references(() => systemUsers.id),
  updatedAt: text("updated_at").notNull(),
});

export const systemMeetings = sqliteTable("system_meetings", {
  id: text("id").primaryKey(),
  circleId: text("circle_id").references(() => circles.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  location: text("location").notNull().default(""),
  startsAt: text("starts_at").notNull(),
  durationMinutes: integer("duration_minutes").notNull().default(60),
  audienceType: text("audience_type", {
    enum: ["association", "core_circle", "circle", "custom"],
  }).notNull().default("association"),
  createdById: text("created_by_id").notNull().references(() => systemUsers.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("system_meetings_starts_idx").on(table.startsAt),
  index("system_meetings_circle_idx").on(table.circleId),
]);

export const systemMeetingAttendees = sqliteTable("system_meeting_attendees", {
  meetingId: text("meeting_id").notNull().references(() => systemMeetings.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => systemUsers.id),
  status: text("status", { enum: ["invited", "accepted", "declined"] }).notNull().default("invited"),
}, (table) => [
  primaryKey({ columns: [table.meetingId, table.userId] }),
  index("system_meeting_att_user_idx").on(table.userId),
]);

export const systemDirectMessages = sqliteTable("system_direct_messages", {
  id: text("id").primaryKey(),
  senderId: text("sender_id").notNull().references(() => systemUsers.id),
  recipientId: text("recipient_id").notNull().references(() => systemUsers.id),
  content: text("content").notNull(),
  isRead: integer("is_read", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("system_dm_pair_idx").on(table.senderId, table.recipientId, table.createdAt),
  index("system_dm_recipient_read_idx").on(table.recipientId, table.isRead),
]);
export const prerequisites=sqliteTable("prerequisites",{
 taskId:text("task_id").notNull().references(()=>eventTasks.id),
 requiresId:text("requires_id").notNull().references(()=>eventTasks.id)
},t=>[uniqueIndex("unique_dependency").on(t.taskId,t.requiresId),check("no_self_dependency",sql`${t.taskId} != ${t.requiresId}`)])

export const standaloneTasks = sqliteTable("standalone_tasks", {
  position: integer("position"),
  steps: text("steps", { mode: "json" }).$type<Array<{ id: string; title: string; assigneeId: string; completed: boolean; completedAt?: string | null; requiresId?: string | null }>>(),
  id: text("id").primaryKey(),
  bitId: text("bit_id").references(() => circles.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  assigneeId: text("assignee_id").references(() => systemUsers.id),
  status: text("status", {
    enum: ["in_progress", "paused", "completed", "cancelled", "unassigned"],
  })
    .notNull()
    .default("in_progress"),
  dueAt: text("due_at"),
  createdById: text("created_by_id")
    .notNull()
    .references(() => systemUsers.id),
  deletedAt: text("deleted_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  completedAt: text("completed_at"),
}, (table) => [
  index("standalone_tasks_bit_idx").on(table.bitId),
  index("standalone_tasks_assignee_idx").on(table.assigneeId),
  check(
    "standalone_tasks_assignee_status_ck",
    sql`(${table.status} = 'unassigned' and ${table.assigneeId} is null) or (${table.status} != 'unassigned' and ${table.assigneeId} is not null)`
  ),
]);

export const telegramConnections = sqliteTable("telegram_connections", {
  userId: text("user_id").primaryKey().references(() => systemUsers.id),
  chatId: text("chat_id").unique(),
  connectedAt: text("connected_at"),
  tokenHash: text("token_hash").unique(),
  tokenExpiresAt: text("token_expires_at"),
});

export const telegramDeliveries = sqliteTable("telegram_deliveries", {
  notificationId: text("notification_id").primaryKey().references(() => systemNotifications.id),
  chatId: text("chat_id").notNull(),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: text("next_attempt_at").notNull(),
  deliveredAt: text("delivered_at"),
  stoppedAt: text("stopped_at"),
  lastError: text("last_error"),
}, table => [index("telegram_delivery_pending").on(table.nextAttemptAt)
  .where(sql`${table.deliveredAt} IS NULL AND ${table.stoppedAt} IS NULL`)]);

export const integrationState = sqliteTable("integration_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  leaseUntil: text("lease_until"),
});
