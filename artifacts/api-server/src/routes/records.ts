import { randomUUID } from "node:crypto";
import { getAuth } from "@clerk/express";
import { CreatePersonalRecordBody, UpdatePersonalRecordBody } from "@workspace/api-zod";
import { db, personalRecords } from "@workspace/db";
import { and, desc, eq, ilike, inArray, not, or } from "drizzle-orm";
import { Router, type Request } from "express";
import { requireUser } from "../middlewares/auth";

const router = Router();

function toApiRecord(record: typeof personalRecords.$inferSelect) {
  return {
    id: record.id,
    kind: record.kind,
    title: record.title,
    description: record.description,
    ...(record.date ? { date: record.date } : {}),
    ...(record.category ? { category: record.category } : {}),
    status: record.status,
    ...(record.parentId ? { parentId: record.parentId } : {}),
    ...(record.goalId ? { goalId: record.goalId } : {}),
    ...(record.habitId ? { habitId: record.habitId } : {}),
    tags: record.tags,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function getUserId(req: Request): string {
  return getAuth(req).userId ?? "";
}

function getRecordId(req: Request): string {
  const value = req.params.id;
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function normalizeDate(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

// Tipos de registro do módulo financeiro removido. POST/PATCH já os
// rejeitam; o GET também os exclui, para registros antigos não voltarem
// a aparecer nas listagens nem no contexto da IA.
const REMOVED_FINANCIAL_KINDS = ["finance_income", "finance_expense"];

function isRemovedFinancialKind(kind: string): boolean {
  // O módulo financeiro foi removido do Sr.Marechal. Os tipos de registro
  // já não incluem esses valores, mas registros antigos ainda podem chegar
  // aqui — rejeitados de forma explícita em vez de aceitos em silêncio.
  return REMOVED_FINANCIAL_KINDS.includes(kind);
}

async function hasValidParent(
  userId: string,
  kind: string,
  parentId: string | undefined,
): Promise<boolean> {
  if (!parentId) return true;
  const expectedParentKind =
    kind === "task" ? "project" : kind === "study" ? "discipline" : null;
  if (!expectedParentKind) return false;

  const [parent] = await db
    .select({ id: personalRecords.id, kind: personalRecords.kind })
    .from(personalRecords)
    .where(and(eq(personalRecords.id, parentId), eq(personalRecords.userId, userId)))
    .limit(1);

  return parent?.kind === expectedParentKind;
}

router.get("/records", requireUser, async (req, res) => {
  const userId = getUserId(req);
  const queryValue = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const kindValue = typeof req.query.kind === "string" ? req.query.kind : "";

  if (queryValue.length > 120) {
    res.status(400).json({ error: "A pesquisa pode ter até 120 caracteres." });
    return;
  }

  const conditions = [
    eq(personalRecords.userId, userId),
    not(inArray(personalRecords.kind, REMOVED_FINANCIAL_KINDS)),
  ];
  if (kindValue) conditions.push(eq(personalRecords.kind, kindValue));
  if (queryValue) {
    const escapedQuery = queryValue.replace(/[\\%_]/g, "\\$&");
    const pattern = `%${escapedQuery}%`;
    const textMatch = or(
      ilike(personalRecords.title, pattern),
      ilike(personalRecords.description, pattern),
      ilike(personalRecords.category, pattern),
    );
    if (textMatch) conditions.push(textMatch);
  }

  const records = await db
    .select()
    .from(personalRecords)
    .where(and(...conditions))
    .orderBy(desc(personalRecords.date), desc(personalRecords.createdAt))
    .limit(200);

  res.json({ records: records.map(toApiRecord) });
});

router.post("/records", requireUser, async (req, res) => {
  const parsed = CreatePersonalRecordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Confira os campos do registro e tente novamente." });
    return;
  }

  const input = parsed.data;
  const userId = getUserId(req);
  if (isRemovedFinancialKind(input.kind)) {
    res.status(400).json({ error: "Registros financeiros foram removidos do Sr.Marechal." });
    return;
  }
  if (!(await hasValidParent(userId, input.kind, input.parentId))) {
    res.status(400).json({ error: "O vínculo informado não existe ou não é compatível." });
    return;
  }

  const [created] = await db
    .insert(personalRecords)
    .values({
      id: randomUUID(),
      userId,
      kind: input.kind,
      title: input.title.trim(),
      description: input.description?.trim() ?? "",
      date: normalizeDate(input.date),
      category: input.category?.trim() || null,
      status: input.status ?? "open",
      parentId: input.parentId || null,
      goalId: input.goalId || null,
      habitId: input.habitId || null,
      tags: input.tags ?? [],
    })
    .returning();

  res.status(201).json(toApiRecord(created));
});

router.patch("/records/:id", requireUser, async (req, res) => {
  const parsed = UpdatePersonalRecordBody.safeParse(req.body);
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    res.status(400).json({ error: "Informe pelo menos um campo válido para atualizar." });
    return;
  }

  const userId = getUserId(req);
  const recordId = getRecordId(req);
  if (!recordId) {
    res.status(404).json({ error: "Registro não encontrado." });
    return;
  }
  const [existing] = await db
    .select()
    .from(personalRecords)
    .where(and(eq(personalRecords.id, recordId), eq(personalRecords.userId, userId)))
    .limit(1);
  if (!existing) {
    res.status(404).json({ error: "Registro não encontrado." });
    return;
  }

  const input = parsed.data;
  const nextKind = input.kind ?? existing.kind;
  const nextParentId = input.parentId === undefined ? existing.parentId ?? undefined : input.parentId;
  if (isRemovedFinancialKind(nextKind)) {
    res.status(400).json({ error: "Registros financeiros foram removidos do Sr.Marechal." });
    return;
  }
  if (!(await hasValidParent(userId, nextKind, nextParentId))) {
    res.status(400).json({ error: "O vínculo informado não existe ou não é compatível." });
    return;
  }

  const updates: Partial<typeof personalRecords.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.kind !== undefined) updates.kind = input.kind;
  if (input.title !== undefined) updates.title = input.title.trim();
  if (input.description !== undefined) updates.description = input.description.trim();
  if (input.date !== undefined) updates.date = normalizeDate(input.date);
  if (input.category !== undefined) updates.category = input.category.trim() || null;
  if (input.status !== undefined) updates.status = input.status;
  if (input.parentId !== undefined) updates.parentId = input.parentId.trim() || null;
  if (input.goalId !== undefined) updates.goalId = input.goalId.trim() || null;
  if (input.habitId !== undefined) updates.habitId = input.habitId.trim() || null;
  if (input.tags !== undefined) updates.tags = input.tags;

  const [updated] = await db
    .update(personalRecords)
    .set(updates)
    .where(and(eq(personalRecords.id, existing.id), eq(personalRecords.userId, userId)))
    .returning();

  res.json(toApiRecord(updated));
});

router.delete("/records/:id", requireUser, async (req, res) => {
  const userId = getUserId(req);
  const recordId = getRecordId(req);
  if (!recordId) {
    res.status(404).json({ error: "Registro não encontrado." });
    return;
  }
  const [existing] = await db
    .select({ id: personalRecords.id, kind: personalRecords.kind })
    .from(personalRecords)
    .where(and(eq(personalRecords.id, recordId), eq(personalRecords.userId, userId)))
    .limit(1);
  if (!existing) {
    res.status(404).json({ error: "Registro não encontrado." });
    return;
  }

  await db.transaction(async (tx) => {
    if (existing.kind === "project" || existing.kind === "discipline") {
      await tx
        .update(personalRecords)
        .set({ parentId: null, updatedAt: new Date() })
        .where(
          and(
            eq(personalRecords.userId, userId),
            eq(personalRecords.parentId, existing.id),
          ),
        );
    }
    await tx
      .delete(personalRecords)
      .where(and(eq(personalRecords.id, existing.id), eq(personalRecords.userId, userId)));
  });

  res.status(204).end();
});

export default router;
