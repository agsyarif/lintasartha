// DIHASILKAN oleh `pnpm db:pull` (drizzle-kit pull) dari db/migrations/. Jangan diedit tangan.
// Uang: bigint mode number (rupiah utuh). Timestamp: string ISO dari pg.
import { pgTable, foreignKey, unique, pgPolicy, check, uuid, text, bigint, smallint, date, boolean, timestamp, index, primaryKey } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"



export const goals = pgTable("goals", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").default(sql`app_user_id()`).notNull(),
	name: text().notNull(),
	color: text().default('#0A5FC2').notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	targetAmount: bigint("target_amount", { mode: "number" }),
	targetMonths: smallint("target_months"),
	dueDate: date("due_date"),
	isCommitted: boolean("is_committed").default(false).notNull(),
	sortOrder: smallint("sort_order").default(0).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "goals_user_id_fkey"
		}).onDelete("cascade"),
	unique("goals_id_user_id_key").on(table.id, table.userId),
	unique("goals_user_id_name_key").on(table.userId, table.name),
	pgPolicy("own_rows", { as: "permissive", for: "all", to: ["app_user"], using: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`, withCheck: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`  }),
	check("goals_target_amount_check", sql`target_amount > 0`),
	check("goals_target_months_check", sql`target_months > 0`),
	check("goals_check", sql`(target_amount IS NULL) OR (target_months IS NULL)`),
]);

export const pockets = pgTable("pockets", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").default(sql`app_user_id()`).notNull(),
	goalId: uuid("goal_id").notNull(),
	platform: text().notNull(),
	name: text().notNull(),
	pocketGroup: text("pocket_group").notNull(),
	kind: text().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	monthlyLimit: bigint("monthly_limit", { mode: "number" }),
	sortOrder: smallint("sort_order").default(0).notNull(),
	archivedAt: timestamp("archived_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "pockets_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId, table.goalId],
			foreignColumns: [goals.id, goals.userId],
			name: "pockets_goal_id_user_id_fkey"
		}),
	unique("pockets_id_user_id_key").on(table.id, table.userId),
	unique("pockets_user_id_platform_name_key").on(table.userId, table.platform, table.name),
	pgPolicy("own_rows", { as: "permissive", for: "all", to: ["app_user"], using: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`, withCheck: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`  }),
	check("pockets_pocket_group_check", sql`pocket_group = ANY (ARRAY['personal'::text, 'business'::text])`),
	check("pockets_kind_check", sql`kind = ANY (ARRAY['daily'::text, 'cash'::text, 'investment'::text])`),
	check("pockets_monthly_limit_check", sql`monthly_limit > 0`),
	check("pockets_check", sql`(kind = 'cash'::text) OR (pocket_group = 'personal'::text)`),
]);

export const userSettings = pgTable("user_settings", {
	userId: uuid("user_id").default(sql`app_user_id()`).primaryKey().notNull(),
	paydayDay: smallint("payday_day").default(25).notNull(),
	timezone: text().default('Asia/Jakarta').notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "user_settings_user_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("own_rows", { as: "permissive", for: "all", to: ["app_user"], using: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`, withCheck: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`  }),
	check("user_settings_payday_day_check", sql`(payday_day >= 1) AND (payday_day <= 28)`),
]);

export const allocationRules = pgTable("allocation_rules", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").default(sql`app_user_id()`).notNull(),
	step: smallint().notNull(),
	fromPocketId: uuid("from_pocket_id").notNull(),
	toPocketId: uuid("to_pocket_id").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	amount: bigint({ mode: "number" }),
	isTopup: boolean("is_topup").default(false).notNull(),
	sortOrder: smallint("sort_order").default(0).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "allocation_rules_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId, table.fromPocketId],
			foreignColumns: [pockets.id, pockets.userId],
			name: "allocation_rules_from_pocket_id_user_id_fkey"
		}),
	foreignKey({
			columns: [table.userId, table.toPocketId],
			foreignColumns: [pockets.id, pockets.userId],
			name: "allocation_rules_to_pocket_id_user_id_fkey"
		}),
	unique("allocation_rules_id_user_id_key").on(table.id, table.userId),
	unique("allocation_rules_user_id_from_pocket_id_to_pocket_id_key").on(table.userId, table.fromPocketId, table.toPocketId),
	pgPolicy("own_rows", { as: "permissive", for: "all", to: ["app_user"], using: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`, withCheck: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`  }),
	check("allocation_rules_step_check", sql`step = ANY (ARRAY[1, 2])`),
	check("allocation_rules_amount_check", sql`amount > 0`),
	check("allocation_rules_check", sql`from_pocket_id <> to_pocket_id`),
	check("allocation_rules_check1", sql`is_topup = (amount IS NULL)`),
]);

export const allocationItems = pgTable("allocation_items", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").default(sql`app_user_id()`).notNull(),
	period: date().notNull(),
	ruleId: uuid("rule_id"),
	step: smallint().notNull(),
	fromPocketId: uuid("from_pocket_id").notNull(),
	toPocketId: uuid("to_pocket_id").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	amount: bigint({ mode: "number" }).notNull(),
	sortOrder: smallint("sort_order").default(0).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "allocation_items_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId, table.ruleId],
			foreignColumns: [allocationRules.id, allocationRules.userId],
			name: "allocation_items_rule_id_user_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userId, table.fromPocketId],
			foreignColumns: [pockets.id, pockets.userId],
			name: "allocation_items_from_pocket_id_user_id_fkey"
		}),
	foreignKey({
			columns: [table.userId, table.toPocketId],
			foreignColumns: [pockets.id, pockets.userId],
			name: "allocation_items_to_pocket_id_user_id_fkey"
		}),
	unique("allocation_items_id_user_id_key").on(table.id, table.userId),
	unique("allocation_items_user_id_period_from_pocket_id_to_pocket_id_key").on(table.userId, table.period, table.fromPocketId, table.toPocketId),
	pgPolicy("own_rows", { as: "permissive", for: "all", to: ["app_user"], using: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`, withCheck: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`  }),
	check("allocation_items_period_check", sql`EXTRACT(day FROM period) = (1)::numeric`),
	check("allocation_items_step_check", sql`step = ANY (ARRAY[1, 2])`),
	check("allocation_items_amount_check", sql`amount > 0`),
	check("allocation_items_check", sql`from_pocket_id <> to_pocket_id`),
]);

export const movements = pgTable("movements", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").default(sql`app_user_id()`).notNull(),
	fromPocketId: uuid("from_pocket_id"),
	toPocketId: uuid("to_pocket_id"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	amount: bigint({ mode: "number" }).notNull(),
	incomeSource: text("income_source"),
	allocationItemId: uuid("allocation_item_id"),
	occurredAt: timestamp("occurred_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	note: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("movements_user_time").using("btree", table.userId.asc().nullsLast().op("timestamptz_ops"), table.occurredAt.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "movements_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId, table.fromPocketId],
			foreignColumns: [pockets.id, pockets.userId],
			name: "movements_from_pocket_id_user_id_fkey"
		}),
	foreignKey({
			columns: [table.userId, table.toPocketId],
			foreignColumns: [pockets.id, pockets.userId],
			name: "movements_to_pocket_id_user_id_fkey"
		}),
	foreignKey({
			columns: [table.userId, table.allocationItemId],
			foreignColumns: [allocationItems.id, allocationItems.userId],
			name: "movements_allocation_item_id_user_id_fkey"
		}),
	unique("movements_allocation_item_id_key").on(table.allocationItemId),
	pgPolicy("own_rows", { as: "permissive", for: "all", to: ["app_user"], using: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`, withCheck: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`  }),
	check("movements_amount_check", sql`amount > 0`),
	check("movements_income_source_check", sql`income_source = ANY (ARRAY['salary'::text, 'freelance'::text, 'arisan'::text, 'other'::text])`),
	check("movements_check", sql`(from_pocket_id IS NOT NULL) OR (to_pocket_id IS NOT NULL)`),
	check("movements_check1", sql`from_pocket_id IS DISTINCT FROM to_pocket_id`),
	check("movements_check2", sql`(from_pocket_id IS NULL) = (income_source IS NOT NULL)`),
]);

export const checkins = pgTable("checkins", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").default(sql`app_user_id()`).notNull(),
	kind: text().notNull(),
	takenAt: timestamp("taken_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	note: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("checkins_user_time").using("btree", table.userId.asc().nullsLast().op("timestamptz_ops"), table.takenAt.desc().nullsFirst().op("uuid_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "checkins_user_id_fkey"
		}).onDelete("cascade"),
	unique("checkins_id_user_id_key").on(table.id, table.userId),
	pgPolicy("own_rows", { as: "permissive", for: "all", to: ["app_user"], using: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`, withCheck: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`  }),
	check("checkins_kind_check", sql`kind = ANY (ARRAY['opening'::text, 'full'::text, 'quick'::text])`),
]);

export const user = pgTable("user", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	name: text().notNull(),
	email: text().notNull(),
	emailVerified: boolean().notNull(),
	image: text(),
	createdAt: timestamp({ withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	unique("user_email_key").on(table.email),
]);

export const session = pgTable("session", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	expiresAt: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
	token: text().notNull(),
	createdAt: timestamp({ withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
	ipAddress: text(),
	userAgent: text(),
	userId: uuid().notNull(),
}, (table) => [
	index("session_userId_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "session_userId_fkey"
		}).onDelete("cascade"),
	unique("session_token_key").on(table.token),
]);

export const account = pgTable("account", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	accountId: text().notNull(),
	providerId: text().notNull(),
	userId: uuid().notNull(),
	accessToken: text(),
	refreshToken: text(),
	idToken: text(),
	accessTokenExpiresAt: timestamp({ withTimezone: true, mode: 'string' }),
	refreshTokenExpiresAt: timestamp({ withTimezone: true, mode: 'string' }),
	scope: text(),
	password: text(),
	createdAt: timestamp({ withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
}, (table) => [
	index("account_userId_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "account_userId_fkey"
		}).onDelete("cascade"),
]);

export const verification = pgTable("verification", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	identifier: text().notNull(),
	value: text().notNull(),
	expiresAt: timestamp({ withTimezone: true, mode: 'string' }).notNull(),
	createdAt: timestamp({ withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ withTimezone: true, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	index("verification_identifier_idx").using("btree", table.identifier.asc().nullsLast().op("text_ops")),
]);

export const balances = pgTable("balances", {
	checkinId: uuid("checkin_id").notNull(),
	pocketId: uuid("pocket_id").notNull(),
	userId: uuid("user_id").default(sql`app_user_id()`).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	balance: bigint({ mode: "number" }).notNull(),
}, (table) => [
	index("balances_pocket").using("btree", table.pocketId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "balances_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.checkinId, table.userId],
			foreignColumns: [checkins.id, checkins.userId],
			name: "balances_checkin_id_user_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.pocketId, table.userId],
			foreignColumns: [pockets.id, pockets.userId],
			name: "balances_pocket_id_user_id_fkey"
		}),
	primaryKey({ columns: [table.checkinId, table.pocketId], name: "balances_pkey"}),
	pgPolicy("own_rows", { as: "permissive", for: "all", to: ["app_user"], using: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`, withCheck: sql`(user_id = ( SELECT app_user_id() AS app_user_id))`  }),
	check("balances_balance_check", sql`balance >= 0`),
]);
