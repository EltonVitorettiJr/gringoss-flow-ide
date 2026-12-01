import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { AppointmentsController } from "../controllers/appointmentsController.js";
import { RulesController } from "../controllers/rulesController.js";
import { ServiceController } from "../controllers/servicesController.js";
import {
  createAppointmentSchema,
  deleteAppointmentSchema,
  editAppointmentBodySchema,
  editAppointmentParamsSchema,
  listAppointmentsSchema,
} from "../schemas/appointmentsSchema.js";
import {
  createRuleSchema,
  deleteRuleSchema,
  editRuleBodySchema,
  editRuleParamsSchema,
} from "../schemas/rulesSchema.js";
import {
  createServiceSchema,
  deleteServiceSchema,
  editServiceBodySchema,
  editServiceParamsSchema,
} from "../schemas/servicesSchema.js";
import { requireAdmin, requireClientOrAdmin } from "../utils/auth.js";

export const appRoutes = async (fastify: FastifyInstance) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Instanciando os controllers
  const rulesController = new RulesController();
  const serviceController = new ServiceController();
  const appointmentsController = new AppointmentsController();

  // Rota de health check
  app.get("/", async () => "Servidor rodando!");

  // Rotas das regras
  // 1 - Listar regras (público)
  app.get(
    "/rules",
    {
      schema: {
        description: "Lista regras de negócio",
        tags: ["Regras"],
      },
    },
    (req, reply) => rulesController.listRules(req, reply),
  );

  // 2 - Criar regra (admin)
  app.post(
    "/rules",
    {
      onRequest: requireAdmin,
      schema: {
        description: "Cria uma nova regra de negócio (requer ADMIN_API_KEY)",
        tags: ["Regras"],
        body: createRuleSchema,
      },
    },
    (req, reply) => rulesController.createRule(req, reply),
  );

  // 3 - Editar regra (admin)
  app.put(
    "/rules/:id",
    {
      onRequest: requireAdmin,
      schema: {
        description: "Edita uma regra de negócio (requer ADMIN_API_KEY)",
        tags: ["Regras"],
        body: editRuleBodySchema,
        params: editRuleParamsSchema,
      },
    },
    (req, reply) => rulesController.updateRule(req, reply),
  );

  // 4 - Deletar regra (admin)
  app.delete(
    "/rules/:id",
    {
      onRequest: requireAdmin,
      schema: {
        description: "Deleta uma regra de negócio (requer ADMIN_API_KEY)",
        tags: ["Regras"],
        params: deleteRuleSchema,
      },
    },
    (req, reply) => rulesController.deleteRule(req, reply),
  );

  // Rotas dos serviços
  // 1 - Listar serviços (público)
  app.get(
    "/services",
    {
      schema: {
        description: "Lista serviços",
        tags: ["Serviços"],
      },
    },
    (req, reply) => serviceController.listServices(req, reply),
  );

  // 2 - Criar serviço (admin)
  app.post(
    "/services",
    {
      onRequest: requireAdmin,
      schema: {
        description: "Cria um novo serviço (requer ADMIN_API_KEY)",
        tags: ["Serviços"],
        body: createServiceSchema,
      },
    },
    (req, reply) => serviceController.createService(req, reply),
  );

  // 3 - Editar serviço (admin)
  app.put(
    "/services/:id",
    {
      onRequest: requireAdmin,
      schema: {
        description: "Edita um serviço (requer ADMIN_API_KEY)",
        tags: ["Serviços"],
        body: editServiceBodySchema,
        params: editServiceParamsSchema,
      },
    },
    (req, reply) => serviceController.updateService(req, reply),
  );

  // 4 - Deletar serviço (admin)
  app.delete(
    "/services/:id",
    {
      onRequest: requireAdmin,
      schema: {
        description: "Deleta um serviço (requer ADMIN_API_KEY)",
        tags: ["Serviços"],
        params: deleteServiceSchema,
      },
    },
    (req, reply) => serviceController.deleteService(req, reply),
  );

  // Rotas dos agendamentos
  // 1 - Listar agendamentos (público sem PII; com ADMIN_API_KEY retorna dados completos)
  app.get(
    "/appointments",
    {
      schema: {
        description:
          "Lista agendamentos paginados (público retorna apenas horários ocupados sem PII; com ADMIN_API_KEY retorna nome/telefone do cliente)",
        tags: ["Agendamentos"],
        querystring: listAppointmentsSchema,
      },
    },
    (req, reply) => appointmentsController.listAppointments(req, reply),
  );

  // 2 - Criar agendamento (cliente ou admin)
  app.post(
    "/appointments",
    {
      onRequest: requireClientOrAdmin,
      schema: {
        description:
          "Cria um novo agendamento (aceita CLIENT_API_KEY ou ADMIN_API_KEY)",
        tags: ["Agendamentos"],
        body: createAppointmentSchema,
      },
    },
    (req, reply) => appointmentsController.createAppointment(req, reply),
  );

  // 3 - Editar agendamento (admin)
  app.put(
    "/appointments/:id",
    {
      onRequest: requireAdmin,
      schema: {
        description: "Edita um agendamento (requer ADMIN_API_KEY)",
        tags: ["Agendamentos"],
        body: editAppointmentBodySchema,
        params: editAppointmentParamsSchema,
      },
    },
    (req, reply) => appointmentsController.updateAppointment(req, reply),
  );

  // 4 - Cancelar agendamento (admin)
  app.delete(
    "/appointments/:id",
    {
      onRequest: requireAdmin,
      schema: {
        description: "Cancela um agendamento (requer ADMIN_API_KEY)",
        tags: ["Agendamentos"],
        params: deleteAppointmentSchema,
      },
    },
    (req, reply) => appointmentsController.deleteAppointment(req, reply),
  );
};
