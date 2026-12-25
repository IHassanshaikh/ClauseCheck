import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { config } from "@/lib/config";
import { RuleFileSchema } from "@/lib/validate/schemas";

let _client: Client | null = null;
let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;
let _initPromise: Promise<void> | null = null;

function ensureLocalDir(url: string) {
  if (!url.startsWith("file:")) return;
  const filePath = url.replace(/^file:/, "");
  const dir = path.dirname(path.resolve(filePath));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function getClient(): Client {
  if (!_client) {
    ensureLocalDir(config.databaseUrl);
    _client = createClient({
      url: config.databaseUrl,
      authToken: config.databaseAuthToken,
    });
  }
  return _client;
}

export function getDb() {
  if (!_db) {
    _db = drizzle(getClient(), { schema });
  }
  return _db;
}

const SCHEMA_SQL = [
  `PRAGMA foreign_keys = ON`,
  `CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    content_hash TEXT NOT NULL,
    full_text TEXT NOT NULL,
    page_count INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sections (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    heading TEXT,
    page INTEGER,
    start_char INTEGER NOT NULL,
    end_char INTEGER NOT NULL,
    text TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sections_doc_ord ON sections(document_id, ordinal)`,
  `CREATE TABLE IF NOT EXISTS section_vectors (
    section_id TEXT PRIMARY KEY REFERENCES sections(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    embedding_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_section_vectors_doc ON section_vectors(document_id)`,
  `CREATE TABLE IF NOT EXISTS rule_sets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    version TEXT NOT NULL,
    description TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS rules (
    id TEXT PRIMARY KEY,
    rule_set_id TEXT NOT NULL REFERENCES rule_sets(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    retrieval_query TEXT NOT NULL,
    severity TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rules_set ON rules(rule_set_id, ordinal)`,
  `CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    rule_set_id TEXT NOT NULL REFERENCES rule_sets(id),
    status TEXT NOT NULL,
    progress INTEGER NOT NULL DEFAULT 0,
    total_rules INTEGER NOT NULL DEFAULT 0,
    model TEXT,
    error_message TEXT,
    delete_after_review INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    completed_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS findings (
    id TEXT PRIMARY KEY,
    review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
    rule_id TEXT NOT NULL REFERENCES rules(id),
    status TEXT NOT NULL,
    verified INTEGER NOT NULL DEFAULT 0,
    confidence REAL,
    rationale TEXT,
    unverified_reason TEXT,
    searched_section_ids_json TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_findings_review ON findings(review_id)`,
  `CREATE TABLE IF NOT EXISTS citations (
    id TEXT PRIMARY KEY,
    finding_id TEXT NOT NULL REFERENCES findings(id) ON DELETE CASCADE,
    section_id TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
    quote TEXT NOT NULL,
    match_start INTEGER,
    match_end INTEGER,
    accepted INTEGER NOT NULL DEFAULT 0,
    reject_reason TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_citations_finding ON citations(finding_id)`,
  `CREATE TABLE IF NOT EXISTS llm_calls (
    id TEXT PRIMARY KEY,
    review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
    rule_id TEXT NOT NULL,
    attempt INTEGER NOT NULL,
    model TEXT NOT NULL,
    latency_ms INTEGER NOT NULL,
    http_status INTEGER,
    input_tokens INTEGER,
    output_tokens INTEGER,
    outcome TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_llm_calls_review ON llm_calls(review_id)`,
];

export async function seedRuleSetsFromDisk() {
  const client = getClient();
  const rulesDir = path.join(process.cwd(), "rules");
  if (!fs.existsSync(rulesDir)) return;

  const files = fs.readdirSync(rulesDir).filter((f) => f.endsWith(".json")).sort();
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(rulesDir, file), "utf8"));
    const parsed = RuleFileSchema.parse(raw);

    await client.execute({
      sql: `INSERT INTO rule_sets (id, name, version, description)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              name = excluded.name,
              version = excluded.version,
              description = excluded.description`,
      args: [parsed.id, parsed.name, parsed.version, parsed.description ?? null],
    });

    for (let i = 0; i < parsed.rules.length; i++) {
      const r = parsed.rules[i];
      await client.execute({
        sql: `INSERT INTO rules (id, rule_set_id, ordinal, title, description, retrieval_query, severity)
              VALUES (?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(id) DO UPDATE SET
                rule_set_id = excluded.rule_set_id,
                ordinal = excluded.ordinal,
                title = excluded.title,
                description = excluded.description,
                retrieval_query = excluded.retrieval_query,
                severity = excluded.severity`,
        args: [r.id, parsed.id, i, r.title, r.description, r.retrieval_query, r.severity],
      });
    }
  }
}

export async function ensureDbReady() {
  if (!_initPromise) {
    _initPromise = (async () => {
      const client = getClient();
      for (const sql of SCHEMA_SQL) {
        await client.execute(sql);
      }
      await seedRuleSetsFromDisk();
    })().catch((err) => {
      _initPromise = null;
      throw err;
    });
  }
  await _initPromise;
  return getDb();
}
