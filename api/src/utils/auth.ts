/** biome-ignore-all assist/source/organizeImports: <Falso positivo na organização de importações do biome> */
import type { FastifyReply, FastifyRequest } from "fastify";
import { createHash, timingSafeEqual } from "node:crypto";

function safeKeyEquals(provided: string, expected: string): boolean {
  const providedHash = createHash("sha256").update(provided).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

function getHeaderApiKey(request: FastifyRequest): string | null {
  const raw = request.headers["x-api-key"];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function getAdminApiKey(): string | null {
  const key = (process.env.ADMIN_API_KEY || process.env.API_KEY || "").trim();
  return key.length > 0 ? key : null;
}

function getClientApiKey(): string | null {
  const key = (process.env.CLIENT_API_KEY || "").trim();
  return key.length > 0 ? key : null;
}

export function isAdminRequest(request: FastifyRequest): boolean {
  const provided = getHeaderApiKey(request);
  const adminKey = getAdminApiKey();
  if (!provided || !adminKey) return false;
  return safeKeyEquals(provided, adminKey);
}

export function isClientRequest(request: FastifyRequest): boolean {
  const provided = getHeaderApiKey(request);
  const clientKey = getClientApiKey();
  if (!provided || !clientKey) return false;
  return safeKeyEquals(provided, clientKey);
}

export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply | undefined> {
  if (!isAdminRequest(request)) {
    return reply.status(401).send({
      error:
        "Acesso negado. Chave de administrador (x-api-key) inválida ou ausente.",
    });
  }
}

export async function requireClientOrAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply | undefined> {
  if (!isAdminRequest(request) && !isClientRequest(request)) {
    return reply.status(401).send({
      error: "Acesso negado. Chave de API (x-api-key) inválida ou ausente.",
    });
  }
}
