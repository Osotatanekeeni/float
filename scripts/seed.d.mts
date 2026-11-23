import type { Pool } from "pg";

export function seedTolu(
  pool: Pool,
  today: string,
  options?: { reset?: boolean },
): Promise<{ status: "seeded" | "already_seeded"; userId: string; accounts: number; transactions: number }>;
