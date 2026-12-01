import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { prisma } from "../lib/prisma.js";
import type { BusinessRule } from "../prisma/index.js";
import type {
  createRuleSchema,
  deleteRuleSchema,
  editRuleBodySchema,
  editRuleParamsSchema,
} from "../schemas/rulesSchema.js";
import { formatTime, mapTimeResponse } from "../utils/formatTime.js";
import { isPrismaErrorCode } from "../utils/prismaError.js";

// Inferência estrita de tipos direto dos schemas do Zod
type CreateRuleBody = z.infer<typeof createRuleSchema>;
type EditRuleBody = z.infer<typeof editRuleBodySchema>;
type EditRuleParams = z.infer<typeof editRuleParamsSchema>;
type DeleteRuleParams = z.infer<typeof deleteRuleSchema>;

interface RuleValidationInput {
  dayOfWeek: number;
  exceptionDate: string | null;
  openTime: string | null;
  closeTime: string | null;
  breakStart: string | null;
  breakEnd: string | null;
}

function validateRuleIntegrity(input: RuleValidationInput): string | null {
  const open = formatTime(input.openTime);
  const close = formatTime(input.closeTime);
  const breakStart = formatTime(input.breakStart);
  const breakEnd = formatTime(input.breakEnd);

  if (!open || !close || open >= close) {
    return "O horário de abertura deve ser anterior ao horário de fechamento.";
  }

  if (input.dayOfWeek === 0 && !input.exceptionDate) {
    return "Domingo exige uma data excepcional.";
  }

  if (input.exceptionDate) {
    if (input.dayOfWeek !== 0 || breakStart || breakEnd) {
      return "A exceção deve ser de domingo e ter uma janela válida, sem pausa.";
    }
    return null;
  }

  if ((breakStart && !breakEnd) || (!breakStart && breakEnd)) {
    return "Informe tanto breakStart quanto breakEnd para definir uma pausa.";
  }

  if (breakStart && breakEnd) {
    if (breakStart >= breakEnd) {
      return "O início da pausa deve ser anterior ao fim da pausa.";
    }
    if (breakStart <= open || breakEnd >= close) {
      return "O horário de pausa deve estar estritamente dentro do horário de funcionamento.";
    }
  }

  return null;
}

export class RulesController {
  public async listRules(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<FastifyReply> {
    try {
      const rules = await prisma.businessRule.findMany({
        orderBy: { dayOfWeek: "asc" },
      });

      const formattedRules = rules.map((rule: BusinessRule) =>
        mapTimeResponse(rule),
      );

      return reply.status(200).send(formattedRules);
    } catch (error) {
      request.log.error(error);
      return reply
        .status(500)
        .send({ error: "Erro interno ao listar as regras." });
    }
  }

  public async createRule(
    // Injetando o tipo no Request
    request: FastifyRequest<{ Body: CreateRuleBody }>,
    reply: FastifyReply,
  ): Promise<FastifyReply> {
    try {
      const data = request.body;
      const openTimeIso = data.openTime.toISOString();
      const closeTimeIso = data.closeTime.toISOString();
      const breakStartIso = data.breakStart?.toISOString() ?? null;
      const breakEndIso = data.breakEnd?.toISOString() ?? null;
      const exceptionDate = data.exceptionDate ?? null;

      const validationError = validateRuleIntegrity({
        dayOfWeek: data.dayOfWeek,
        exceptionDate,
        openTime: openTimeIso,
        closeTime: closeTimeIso,
        breakStart: breakStartIso,
        breakEnd: breakEndIso,
      });

      if (validationError) {
        return reply.status(400).send({ error: validationError });
      }

      if (!exceptionDate) {
        const existingWeeklyRule = await prisma.businessRule.findFirst({
          where: { dayOfWeek: data.dayOfWeek, exceptionDate: null },
        });
        if (existingWeeklyRule) {
          return reply
            .status(409)
            .send({
              error:
                "Já existe uma regra semanal cadastrada para este dia da semana.",
            });
        }
      }

      const newRule = await prisma.businessRule.create({
        data: {
          dayOfWeek: data.dayOfWeek,
          exceptionDate,
          openTime: openTimeIso,
          closeTime: closeTimeIso,
          breakStart: breakStartIso,
          breakEnd: breakEndIso,
        },
      });

      return reply.status(201).send(mapTimeResponse(newRule));
    } catch (error) {
      if (isPrismaErrorCode(error, "P2002")) {
        return reply
          .status(409)
          .send({
            error: "Já existe uma regra cadastrada para esta data excepcional.",
          });
      }

      request.log.error(error);
      return reply
        .status(500)
        .send({ error: "Erro interno ao criar a regra." });
    }
  }

  public async updateRule(
    // Injetando Params e Body simultaneamente
    request: FastifyRequest<{ Params: EditRuleParams; Body: EditRuleBody }>,
    reply: FastifyReply,
  ): Promise<FastifyReply> {
    try {
      const { id } = request.params;
      const data = request.body;

      if (!data || Object.keys(data).length === 0) {
        return reply
          .status(400)
          .send({ error: "Nenhum dado fornecido para atualização." });
      }

      const ruleExists = await prisma.businessRule.findUnique({
        where: { id },
      });

      if (!ruleExists) {
        return reply
          .status(404)
          .send({ error: "Regra não encontrada na base de dados." });
      }

      const targetDayOfWeek = data.dayOfWeek ?? ruleExists.dayOfWeek;
      const targetExceptionDate =
        data.exceptionDate === undefined
          ? ruleExists.exceptionDate
          : data.exceptionDate;
      const targetOpenTime = data.openTime
        ? data.openTime.toISOString()
        : ruleExists.openTime;
      const targetCloseTime = data.closeTime
        ? data.closeTime.toISOString()
        : ruleExists.closeTime;
      const targetBreakStart =
        data.breakStart === undefined
          ? ruleExists.breakStart
          : data.breakStart
            ? data.breakStart.toISOString()
            : null;
      const targetBreakEnd =
        data.breakEnd === undefined
          ? ruleExists.breakEnd
          : data.breakEnd
            ? data.breakEnd.toISOString()
            : null;

      const validationError = validateRuleIntegrity({
        dayOfWeek: targetDayOfWeek,
        exceptionDate: targetExceptionDate,
        openTime: targetOpenTime,
        closeTime: targetCloseTime,
        breakStart: targetBreakStart,
        breakEnd: targetBreakEnd,
      });

      if (validationError) {
        return reply.status(400).send({ error: validationError });
      }

      if (!targetExceptionDate) {
        const duplicateWeeklyRule = await prisma.businessRule.findFirst({
          where: {
            id: { not: id },
            dayOfWeek: targetDayOfWeek,
            exceptionDate: null,
          },
        });
        if (duplicateWeeklyRule) {
          return reply
            .status(409)
            .send({
              error:
                "Já existe uma regra semanal cadastrada para este dia da semana.",
            });
        }
      }

      const updatedRule = await prisma.businessRule.update({
        where: { id },
        data: {
          dayOfWeek: targetDayOfWeek,
          exceptionDate: targetExceptionDate,
          openTime: targetOpenTime,
          closeTime: targetCloseTime,
          breakStart: targetBreakStart,
          breakEnd: targetBreakEnd,
        },
      });

      return reply.status(200).send(mapTimeResponse(updatedRule));
    } catch (error) {
      if (isPrismaErrorCode(error, "P2002")) {
        return reply
          .status(409)
          .send({
            error: "Já existe uma regra cadastrada para esta data excepcional.",
          });
      }

      request.log.error(error);
      return reply
        .status(500)
        .send({ error: "Erro interno ao atualizar a regra." });
    }
  }

  public async deleteRule(
    request: FastifyRequest<{ Params: DeleteRuleParams }>,
    reply: FastifyReply,
  ): Promise<FastifyReply> {
    try {
      const { id } = request.params;

      const ruleExists = await prisma.businessRule.findUnique({
        where: { id },
      });

      if (!ruleExists) {
        return reply
          .status(404)
          .send({ error: "Regra não encontrada na base de dados." });
      }

      await prisma.businessRule.delete({ where: { id } });

      return reply.status(204).send();
    } catch (error) {
      request.log.error(error);
      return reply
        .status(500)
        .send({ error: "Erro interno ao deletar a regra." });
    }
  }
}
