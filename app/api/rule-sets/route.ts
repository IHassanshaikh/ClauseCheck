import { asc } from "drizzle-orm";
import { ulid } from "ulid";
import { ensureDbReady } from "@/lib/db/client";
import { rules, ruleSets } from "@/lib/db/schema";
import { apiError, CreateRuleSetBodySchema } from "@/lib/validate/schemas";

export async function GET() {
  try {
    const db = await ensureDbReady();
    const [sets, allRules] = await Promise.all([
      db.select().from(ruleSets),
      db.select().from(rules).orderBy(asc(rules.ordinal)),
    ]);

    const rulesBySet = new Map<string, typeof allRules>();
    for (const r of allRules) {
      const list = rulesBySet.get(r.ruleSetId) ?? [];
      list.push(r);
      rulesBySet.set(r.ruleSetId, list);
    }

    return Response.json({
      ruleSets: sets.map((s) => ({
        id: s.id,
        name: s.name,
        version: s.version,
        description: s.description,
        isCustom: s.id.startsWith("custom-"),
        ruleCount: (rulesBySet.get(s.id) ?? []).length,
        rules: (rulesBySet.get(s.id) ?? []).map((r) => ({
          id: r.id,
          title: r.title,
          description: r.description,
          severity: r.severity,
        })),
      })),
    });
  } catch (err) {
    return apiError(
      "rule_sets_error",
      err instanceof Error ? err.message : "Failed to load rule sets",
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const db = await ensureDbReady();
    const json = await request.json().catch(() => null);
    const parsed = CreateRuleSetBodySchema.safeParse(json);

    if (!parsed.success) {
      return apiError(
        "invalid_request",
        parsed.error.issues
          .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
          .join("; "),
        400
      );
    }

    const { name, description, rules: inputRules } = parsed.data;
    const shortId = ulid().slice(-8).toUpperCase();
    const ruleSetId = `custom-${shortId.toLowerCase()}`;

    await db.insert(ruleSets).values({
      id: ruleSetId,
      name,
      version: "1.0.0",
      description:
        description?.trim() ||
        `Custom checklist with ${inputRules.length} user-defined rule${
          inputRules.length === 1 ? "" : "s"
        }.`,
    });

    const createdRules = [];
    for (let i = 0; i < inputRules.length; i++) {
      const r = inputRules[i];
      const ruleId = `CUST-${shortId.slice(-4)}-${String(i + 1).padStart(2, "0")}`;
      const query =
        r.retrieval_query && r.retrieval_query.trim().length > 0
          ? r.retrieval_query.trim()
          : `${r.title} ${r.description}`.slice(0, 280);

      await db.insert(rules).values({
        id: ruleId,
        ruleSetId,
        ordinal: i,
        title: r.title,
        description: r.description,
        retrievalQuery: query,
        severity: r.severity,
      });

      createdRules.push({
        id: ruleId,
        title: r.title,
        description: r.description,
        severity: r.severity,
      });
    }

    return Response.json(
      {
        ruleSet: {
          id: ruleSetId,
          name,
          version: "1.0.0",
          description:
            description?.trim() ||
            `Custom checklist with ${inputRules.length} user-defined rule${
              inputRules.length === 1 ? "" : "s"
            }.`,
          isCustom: true,
          ruleCount: createdRules.length,
          rules: createdRules,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(
      "rule_set_create_error",
      err instanceof Error ? err.message : "Failed to create rule set",
      500
    );
  }
}
