import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { Prisma } from "../prisma/index.js";
import type {
  createAppointmentSchema,
  deleteAppointmentSchema,
  editAppointmentBodySchema,
  editAppointmentParamsSchema,
  listAppointmentsSchema,
} from "../schemas/appointmentsSchema.js";
import { isAdminRequest } from "../utils/auth.js";
import { isPrismaErrorCode } from "../utils/prismaError.js";
import { sundayAvailable } from "../utils/sundayAvailability.js";

type ListAppointmentsQuery = z.infer<typeof listAppointmentsSchema>;
type CreateAppointmentBody = z.infer<typeof createAppointmentSchema>;
type DeleteAppointmentParams = z.infer<typeof deleteAppointmentSchema>;
type EditAppointmentParams = z.infer<typeof editAppointmentParamsSchema>;
type EditAppointmentBody = z.infer<typeof editAppointmentBodySchema>;

const MAX_SERIALIZATION_RETRIES = 3;

async function runSerializableTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_SERIALIZATION_RETRIES; attempt++) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error: unknown) {
      if (isPrismaErrorCode(error, "P2034")) {
        if (attempt < MAX_SERIALIZATION_RETRIES) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 25));
          continue;
        }
        throw new Error("SERIALIZATION_CONFLICT");
      }

      throw error;
    }
  }

  throw new Error("SERIALIZATION_CONFLICT");
}

function getSaoPauloDayBounds(date: string): {
  startOfDay: Date;
  endOfDay: Date;
} {
  return {
    startOfDay: new Date(`${date}T00:00:00.000-03:00`),
    endOfDay: new Date(`${date}T23:59:59.999-03:00`),
  };
}

export class AppointmentsController {
  public async listAppointments(
    request: FastifyRequest<{ Querystring: ListAppointmentsQuery }>,
    reply: FastifyReply,
  ): Promise<FastifyReply> {
    try {
      const { date, page, limit } = request.query;
      const whereClause: Prisma.AppointmentWhereInput = {};

      if (date) {
        const { startOfDay, endOfDay } = getSaoPauloDayBounds(date);
        whereClause.startTime = { gte: startOfDay, lte: endOfDay };
      }

      const skip = (page - 1) * limit;
      const isAdmin = isAdminRequest(request);

      const [total, appointments] = await Promise.all([
        prisma.appointment.count({ where: whereClause }),
        isAdmin
          ? prisma.appointment.findMany({
            where: whereClause,
            include: { service: true },
            orderBy: { startTime: "asc" },
            skip,
            take: limit,
          })
          : prisma.appointment.findMany({
            where: whereClause,
            select: {
              id: true,
              startTime: true,
              endTime: true,
              serviceId: true,
              service: true,
            },
            orderBy: { startTime: "asc" },
            skip,
            take: limit,
          }),
      ]);

      return reply.status(200).send({
        data: appointments,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (error) {
      request.log.error(error);
      return reply
        .status(500)
        .send({ error: "Erro interno ao buscar os agendamentos." });
    }
  }

  public async createAppointment(
    request: FastifyRequest<{ Body: CreateAppointmentBody }>,
    reply: FastifyReply,
  ): Promise<FastifyReply> {
    try {
      const data = request.body;

      const newAppointment = await runSerializableTransaction(async (tx) => {
        const service = await tx.service.findUnique({
          where: { id: data.serviceId },
        });

        if (!service) {
          throw new Error("SERVICE_NOT_FOUND");
        }

        const startDateTime = data.startTime;
        const endDateTime = new Date(
          startDateTime.getTime() + service.durationMinutes * 60000,
        );

        if (!(await sundayAvailable(startDateTime, endDateTime, tx))) {
          throw new Error("SUNDAY_CLOSED");
        }

        // 1. Checa a disponibilidade já dentro do contexto da transação
        const conflictingAppointment = await tx.appointment.findFirst({
          where: {
            startTime: { lt: endDateTime },
            endTime: { gt: startDateTime },
          },
        });

        // 2. Se encontrar conflito, disparamos um erro para forçar o ROLLBACK do banco
        if (conflictingAppointment) {
          throw new Error("CONFLICT");
        }

        // 3. Se estiver livre, cria o agendamento de forma segura
        return await tx.appointment.create({
          data: {
            customerName: data.customerName,
            customerPhone: data.customerPhone,
            startTime: startDateTime,
            endTime: endDateTime,
            serviceId: data.serviceId,
          },
          include: { service: true },
        });
      });

      return reply.status(201).send(newAppointment);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "";

      if (message === "SERVICE_NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: "Serviço não encontrado na base de dados." });
      }
      if (message === "SUNDAY_CLOSED") {
        return reply
          .status(409)
          .send({ error: "Data fechada ou domingo sem horário autorizado." });
      }
      if (message === "CONFLICT") {
        return reply
          .status(409)
          .send({
            error:
              "Horário indisponível. Já existe um agendamento neste período.",
          });
      }
      if (message === "SERIALIZATION_CONFLICT") {
        return reply
          .status(409)
          .send({
            error:
              "Conflito de concorrência ao processar o agendamento. Tente novamente.",
          });
      }

      request.log.error(error);
      return reply
        .status(500)
        .send({ error: "Erro interno ao processar o agendamento." });
    }
  }

  public async deleteAppointment(
    request: FastifyRequest<{ Params: DeleteAppointmentParams }>,
    reply: FastifyReply,
  ): Promise<FastifyReply> {
    try {
      const { id } = request.params;

      const appointment = await prisma.appointment.findUnique({
        where: { id },
      });

      if (!appointment) {
        return reply
          .status(404)
          .send({ error: "Agendamento não encontrado na base de dados." });
      }

      await prisma.appointment.delete({
        where: { id },
      });

      return reply.status(204).send();
    } catch (error) {
      request.log.error(error);
      return reply
        .status(500)
        .send({ error: "Erro interno ao cancelar o agendamento." });
    }
  }

  public async updateAppointment(
    request: FastifyRequest<{
      Params: EditAppointmentParams;
      Body: EditAppointmentBody;
    }>,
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

      const editedAppointment = await runSerializableTransaction(async (tx) => {
        const appointment = await tx.appointment.findUnique({
          where: { id },
        });

        if (!appointment) {
          throw new Error("APPOINTMENT_NOT_FOUND");
        }

        let newEndTime = appointment.endTime;

        if (data.startTime || data.serviceId) {
          const targetServiceId = data.serviceId || appointment.serviceId;
          const targetStartTime = data.startTime || appointment.startTime;

          const service = await tx.service.findUnique({
            where: { id: targetServiceId },
          });

          if (!service) {
            throw new Error("SERVICE_NOT_FOUND");
          }

          newEndTime = new Date(
            targetStartTime.getTime() + service.durationMinutes * 60000,
          );

          if (!(await sundayAvailable(targetStartTime, newEndTime, tx))) {
            throw new Error("SUNDAY_CLOSED");
          }

          const conflictingAppointment = await tx.appointment.findFirst({
            where: {
              id: { not: id },
              startTime: { lt: newEndTime },
              endTime: { gt: targetStartTime },
            },
          });

          if (conflictingAppointment) {
            throw new Error("CONFLICT");
          }
        }

        return await tx.appointment.update({
          where: { id },
          data: {
            ...data,
            endTime: newEndTime,
          },
          include: { service: true },
        });
      });

      return reply.status(200).send(editedAppointment);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "";

      if (message === "APPOINTMENT_NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: "Agendamento não encontrado na base de dados." });
      }
      if (message === "SERVICE_NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: "Serviço não encontrado na base de dados." });
      }
      if (message === "SUNDAY_CLOSED") {
        return reply
          .status(409)
          .send({ error: "Data fechada ou domingo sem horário autorizado." });
      }
      if (message === "CONFLICT") {
        return reply
          .status(409)
          .send({
            error:
              "Horário indisponível. Já existe um agendamento neste período.",
          });
      }
      if (message === "SERIALIZATION_CONFLICT") {
        return reply
          .status(409)
          .send({
            error:
              "Conflito de concorrência ao atualizar o agendamento. Tente novamente.",
          });
      }

      request.log.error(error);
      return reply
        .status(500)
        .send({ error: "Erro interno ao atualizar o agendamento." });
    }
  }
}
