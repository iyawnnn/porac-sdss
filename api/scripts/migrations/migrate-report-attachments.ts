import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Sql } from 'postgres';

const base = join(__dirname, '../../drizzle/0051_report_attachments');
const migration = readFileSync(base + '.sql', 'utf8');
const check = readFileSync(base + '.check.sql', 'utf8');

export async function migrateReportAttachments(sql: Sql) {
  await sql.begin(async (tx) => {
    await tx.unsafe(migration);
    const violations = await tx.unsafe(check);
    if (violations.length) {
      throw new Error(
        `0051 inconsistent evidence on ${violations.length} reports`,
      );
    }
  });
}

if (require.main === module) {
  void (async () => {
    const { sql } = await import('../db.js');
    try {
      await migrateReportAttachments(sql);
      console.log('0051 report attachments verified');
    } finally {
      await sql.end();
    }
  })().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
