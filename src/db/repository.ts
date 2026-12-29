import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import {
  documentsTable,
  memoryTable,
  reviewsTable,
  runEventsTable,
  runsTable,
} from './schema.ts';
import type {
  KnowledgeDoc,
  MemoryItem,
  ReviewItem,
  RunEvent,
  RunRecord,
} from '../types.ts';

function wrapDbError(context: string, error: unknown): never {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const summary = error instanceof Error ? error.message : 'unknown error';
  console.error(`Database error (${context})${code ? ` [${code}]` : ''}: ${summary.slice(0, 200)}`);
  throw new Error('Unable to complete database request right now. Please try again.', {
    cause: error,
  });
}

export async function dbHasUserData(userId: number): Promise<boolean> {
  try {
    const [runs, mem, docs] = await Promise.all([
      db.select({ id: runsTable.id }).from(runsTable).where(eq(runsTable.userId, userId)).limit(1),
      db.select({ id: memoryTable.id }).from(memoryTable).where(eq(memoryTable.userId, userId)).limit(1),
      db
        .select({ id: documentsTable.id })
        .from(documentsTable)
        .where(eq(documentsTable.userId, userId))
        .limit(1),
    ]);
    return runs.length > 0 || mem.length > 0 || docs.length > 0;
  } catch (error) {
    wrapDbError('check user data', error);
  }
}

export async function dbListRuns(userId: number, limit = 50, offset = 0): Promise<RunRecord[]> {
  try {
    const safeLimit = Math.min(100, Math.max(1, limit));
    const safeOffset = Math.max(0, offset);
    const rows = await db
      .select()
      .from(runsTable)
      .where(eq(runsTable.userId, userId))
      .orderBy(desc(runsTable.createdAt))
      .limit(safeLimit)
      .offset(safeOffset);
    return rows
      .map((r) => r.payload as unknown as RunRecord)
      .filter((r): r is RunRecord => Boolean(r && r.id));
  } catch (error) {
    wrapDbError('list runs', error);
  }
}

export async function dbGetRun(userId: number, runId: string): Promise<RunRecord | null> {
  try {
    const rows = await db
      .select()
      .from(runsTable)
      .where(and(eq(runsTable.userId, userId), eq(runsTable.id, runId)))
      .limit(1);
    return (rows[0]?.payload as unknown as RunRecord) ?? null;
  } catch (error) {
    wrapDbError('get run', error);
  }
}

export async function dbFindRunByIdempotencyKey(
  userId: number,
  idemKey: string,
): Promise<RunRecord | null> {
  try {
    const rows = await db
      .select()
      .from(runsTable)
      .where(and(eq(runsTable.userId, userId), eq(runsTable.idempotencyKey, idemKey)))
      .limit(1);
    return (rows[0]?.payload as unknown as RunRecord) ?? null;
  } catch (error) {
    wrapDbError('find run by idempotency key', error);
  }
}

export async function dbUpsertRun(userId: number, run: RunRecord): Promise<void> {
  try {
    const payload = run as unknown as Record<string, unknown>;
    await db
      .insert(runsTable)
      .values({
        id: run.id,
        userId,
        task: run.task,
        status: run.status,
        provider: run.provider,
        model: run.model,
        finalResult: run.final_result,
        idempotencyKey: run.idempotency_key,
        payload,
        createdAt: new Date(run.created_at),
      })
      .onConflictDoUpdate({
        target: runsTable.id,
        set: {
          task: run.task,
          status: run.status,
          provider: run.provider,
          model: run.model,
          finalResult: run.final_result,
          idempotencyKey: run.idempotency_key,
          payload,
        },
        setWhere: eq(runsTable.userId, userId),
      });
  } catch (error) {
    wrapDbError('upsert run', error);
  }
}

export async function dbListEvents(userId: number, runId: string, limit = 500): Promise<RunEvent[]> {
  try {
    const safeLimit = Math.min(1000, Math.max(1, limit));
    const rows = await db
      .select()
      .from(runEventsTable)
      .where(and(eq(runEventsTable.userId, userId), eq(runEventsTable.runId, runId)))
      .orderBy(runEventsTable.sequence)
      .limit(safeLimit);
    return rows.map((r) => r.payload as unknown as RunEvent);
  } catch (error) {
    wrapDbError('list run events', error);
  }
}

export async function dbInsertEvent(userId: number, runId: string, event: RunEvent): Promise<void> {
  try {
    await db
      .insert(runEventsTable)
      .values({
        id: event.id,
        runId,
        userId,
        sequence: event.sequence,
        payload: event as unknown as Record<string, unknown>,
        createdAt: new Date(event.created_at),
      })
      .onConflictDoNothing();
  } catch (error) {
    wrapDbError('insert run event', error);
  }
}

export async function dbListReviews(
  userId: number,
  state = 'all',
  limit = 50,
  offset = 0,
): Promise<ReviewItem[]> {
  try {
    const safeLimit = Math.min(100, Math.max(1, limit));
    const safeOffset = Math.max(0, offset);
    const condition =
      state !== 'all'
        ? and(eq(reviewsTable.userId, userId), eq(reviewsTable.state, state))
        : eq(reviewsTable.userId, userId);
    const rows = await db
      .select()
      .from(reviewsTable)
      .where(condition)
      .orderBy(desc(reviewsTable.createdAt))
      .limit(safeLimit)
      .offset(safeOffset);
    return rows.map((r) => r.payload as unknown as ReviewItem);
  } catch (error) {
    wrapDbError('list reviews', error);
  }
}

export async function dbGetReview(userId: number, reviewId: string): Promise<ReviewItem | null> {
  try {
    const rows = await db
      .select()
      .from(reviewsTable)
      .where(and(eq(reviewsTable.userId, userId), eq(reviewsTable.id, reviewId)))
      .limit(1);
    return (rows[0]?.payload as unknown as ReviewItem) ?? null;
  } catch (error) {
    wrapDbError('get review', error);
  }
}

export async function dbUpsertReview(userId: number, review: ReviewItem): Promise<void> {
  try {
    const payload = review as unknown as Record<string, unknown>;
    await db
      .insert(reviewsTable)
      .values({
        id: review.id,
        runId: review.run_id,
        userId,
        state: review.state,
        payload,
        createdAt: new Date(review.created_at),
      })
      .onConflictDoUpdate({
        target: reviewsTable.id,
        set: {
          state: review.state,
          payload,
        },
        setWhere: eq(reviewsTable.userId, userId),
      });
  } catch (error) {
    wrapDbError('upsert review', error);
  }
}

function mapMemoryRow(row: typeof memoryTable.$inferSelect, ownerUid: string): MemoryItem {
  return {
    id: row.id,
    owner_id: ownerUid,
    scope: row.scope,
    category: row.category as MemoryItem['category'],
    content: row.content,
    source_run_id: row.sourceRunId ?? null,
    vector_sync_state: (row.vectorSyncState ?? 'synced') as MemoryItem['vector_sync_state'],
    created_at: row.createdAt ? row.createdAt.toISOString() : new Date().toISOString(),
    deleted_at: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

export async function dbListMemory(
  userId: number,
  ownerUid: string,
  scope = 'all',
  q = '',
  limit = 100,
): Promise<MemoryItem[]> {
  try {
    const safeLimit = Math.min(200, Math.max(1, limit));
    const condition =
      scope !== 'all'
        ? and(
            eq(memoryTable.userId, userId),
            eq(memoryTable.scope, scope),
            isNull(memoryTable.deletedAt),
          )
        : and(eq(memoryTable.userId, userId), isNull(memoryTable.deletedAt));
    const rows = await db
      .select()
      .from(memoryTable)
      .where(condition)
      .orderBy(desc(memoryTable.createdAt))
      .limit(safeLimit);
    const mapped = rows.map((r) => mapMemoryRow(r, ownerUid));
    const term = q.trim().slice(0, 200).toLowerCase();
    return term ? mapped.filter((m) => m.content.toLowerCase().includes(term)) : mapped;
  } catch (error) {
    wrapDbError('list memory', error);
  }
}

export async function dbInsertMemory(
  userId: number,
  item: MemoryItem,
  opts: { ignoreConflict?: boolean } = {},
): Promise<void> {
  try {
    const inserted = await db
      .insert(memoryTable)
      .values({
        id: item.id,
        userId,
        scope: item.scope,
        category: item.category,
        content: item.content,
        sourceRunId: item.source_run_id,
        vectorSyncState: item.vector_sync_state,
        deletedAt: item.deleted_at ? new Date(item.deleted_at) : null,
        createdAt: new Date(item.created_at),
      })
      .onConflictDoNothing()
      .returning({ id: memoryTable.id });
    if (!opts.ignoreConflict && inserted.length === 0) {
      throw new Error('Memory record ID conflict.');
    }
  } catch (error) {
    wrapDbError('insert memory', error);
  }
}

export async function dbSoftDeleteMemory(userId: number, memoryId: string): Promise<boolean> {
  try {
    const updated = await db
      .update(memoryTable)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(memoryTable.id, memoryId),
          eq(memoryTable.userId, userId),
          isNull(memoryTable.deletedAt),
        ),
      )
      .returning({ id: memoryTable.id });
    return updated.length > 0;
  } catch (error) {
    wrapDbError('delete memory', error);
  }
}

export async function dbClearMemoryScope(userId: number, scope: string): Promise<number> {
  try {
    const updated = await db
      .update(memoryTable)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(memoryTable.userId, userId),
          eq(memoryTable.scope, scope),
          isNull(memoryTable.deletedAt),
        ),
      )
      .returning({ id: memoryTable.id });
    return updated.length;
  } catch (error) {
    wrapDbError('clear memory scope', error);
  }
}

export async function dbListDocuments(
  userId: number,
  ownerUid: string,
  scope = 'all',
  limit = 100,
): Promise<KnowledgeDoc[]> {
  try {
    const safeLimit = Math.min(200, Math.max(1, limit));
    const condition =
      scope !== 'all'
        ? and(eq(documentsTable.userId, userId), eq(documentsTable.scope, scope))
        : eq(documentsTable.userId, userId);
    const rows = await db
      .select()
      .from(documentsTable)
      .where(condition)
      .orderBy(desc(documentsTable.createdAt))
      .limit(safeLimit);
    return rows.map((r) => ({
      id: r.id,
      owner_id: ownerUid,
      scope: r.scope,
      title: r.title,
      content: r.content,
      created_at: r.createdAt ? r.createdAt.toISOString() : new Date().toISOString(),
    }));
  } catch (error) {
    wrapDbError('list documents', error);
  }
}

export async function dbInsertDocument(
  userId: number,
  doc: KnowledgeDoc,
  opts: { ignoreConflict?: boolean } = {},
): Promise<void> {
  try {
    const inserted = await db
      .insert(documentsTable)
      .values({
        id: doc.id,
        userId,
        scope: doc.scope,
        title: doc.title,
        content: doc.content,
        createdAt: new Date(doc.created_at),
      })
      .onConflictDoNothing()
      .returning({ id: documentsTable.id });
    if (!opts.ignoreConflict && inserted.length === 0) {
      throw new Error('Document record ID conflict.');
    }
  } catch (error) {
    wrapDbError('insert document', error);
  }
}
