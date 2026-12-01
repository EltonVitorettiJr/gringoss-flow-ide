import { Prisma } from '../prisma/index.js';

export function isPrismaKnownRequestError(
  error: unknown
): error is Prisma.PrismaClientKnownRequestError & { code: string } {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    (typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof (error as { code: unknown }).code === 'string' &&
      'clientVersion' in error)
  );
}

export function isPrismaErrorCode(error: unknown, code: string): boolean {
  return isPrismaKnownRequestError(error) && error.code === code;
}
