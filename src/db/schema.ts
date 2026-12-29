import { integer, jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const runsTable = pgTable('runs_table', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  task: text('task').notNull(),
  status: text('status').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  finalResult: text('final_result'),
  idempotencyKey: text('idempotency_key'),
  payload: jsonb('payload').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const runEventsTable = pgTable('run_events_table', {
  id: text('id').primaryKey(),
  runId: text('run_id')
    .references(() => runsTable.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  sequence: integer('sequence').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const reviewsTable = pgTable('reviews_table', {
  id: text('id').primaryKey(),
  runId: text('run_id')
    .references(() => runsTable.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  state: text('state').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const memoryTable = pgTable('memory_table', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  scope: text('scope').notNull(),
  category: text('category').notNull(),
  content: text('content').notNull(),
  sourceRunId: text('source_run_id'),
  vectorSyncState: text('vector_sync_state').default('synced'),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const documentsTable = pgTable('documents_table', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  scope: text('scope').notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});
