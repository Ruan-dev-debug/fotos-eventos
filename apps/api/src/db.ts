import { PrismaClient } from "@prisma/client";

let client: PrismaClient | undefined;

/** Cria o cliente do Prisma só quando for necessário. */
export function getPrisma(): PrismaClient {
  client ??= new PrismaClient();
  return client;
}
