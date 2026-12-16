import { getPrisma } from "../../db.js";

export interface SqlStatement {
  sql: string;
  params?: unknown[];
}

/**
 * Executa SQL puro. Existe porque o Prisma não entende a coluna `vector` do pgvector,
 * então a parte de rostos usa SQL direto (com parâmetros `$1, $2...`, nunca concatenação).
 *
 * Em produção quem executa é o Prisma; nos testes de banco, o driver `pg`.
 */
export interface SqlRunner {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Executa vários comandos numa única transação: ou todos funcionam, ou nenhum. */
  transaction(statements: SqlStatement[]): Promise<void>;
}

export function prismaSqlRunner(): SqlRunner {
  return {
    query: <T>(sql: string, params: unknown[] = []) => getPrisma().$queryRawUnsafe<T[]>(sql, ...params),

    async transaction(statements) {
      const db = getPrisma();
      await db.$transaction(statements.map((s) => db.$executeRawUnsafe(s.sql, ...(s.params ?? []))));
    },
  };
}
