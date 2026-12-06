import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db, withTenant } from "../db/client.js";
import {
  auditLog,
  customFields,
  users,
  tenants,
  workflows,
  workspaceLayouts,
  type UserRole,
} from "../db/schema.js";
import { writeAudit } from "../lib/audit.js";
import { isValidTimeZone } from "../lib/dates.js";
import { forbidden, notFound } from "../lib/errors.js";
import { hashPassword } from "../lib/password.js";
import { authOf, authenticate, requireRole } from "../plugins/auth.js";

const brandSchema = z
  .object({
    primary: z.string().max(20),
    accent: z.string().max(20),
    surface: z.string().max(20),
    logoUrl: z.string().max(500),
  })
  .partial();

const tenantSettingsSchema = z
  .object({
    vatRateBps: z.number().int().min(0).max(10000),
    bookingWindowDays: z.number().int().min(1).max(365),
    requirePayment: z.boolean(),
    enable3d: z.boolean(),
    familyAccountsEnabled: z.boolean(),
    waitlistEnabled: z.boolean(),
    dynamicPricingEnabled: z.boolean(),
    dynamicPricingMaxAdjustmentBps: z.number().int().min(0).max(10000),
    dynamicPricingMemberFloorBps: z.number().int().min(0).max(10000),
    cancellationWindowHours: z.number().int().min(0).max(720),
    noShowFeeCents: z.number().int().min(0),
    depositPercentBps: z.number().int().min(0).max(10000),
  })
  .partial();

const settingsBody = z.object({
  name: z.string().min(1).max(120).optional(),
  timezone: z
    .string()
    .min(1)
    .max(60)
    .refine(isValidTimeZone, "Choose a valid IANA timezone")
    .optional(),
  currency: z.string().length(3).optional(),
  locale: z.enum(["en", "ar"]).optional(),
  brand: brandSchema.optional(),
  settings: tenantSettingsSchema.optional(),
});

const teamBody = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(120),
  role: z.enum(["owner", "manager", "assistant", "booking_agent", "starter", "viewer", "limited_viewer"]),
  password: z.string().min(8).max(200),
});

const teamPatchBody = z.object({
  name: z.string().min(1).max(120).optional(),
  role: z.enum(["owner", "manager", "assistant", "booking_agent", "starter", "viewer", "limited_viewer"]).optional(),
  status: z.enum(["active", "invited", "disabled"]).optional(),
  password: z.string().min(8).max(200).optional(),
});

const customFieldBody = z.object({
  entity: z.enum(["customer", "booking", "course"]),
  key: z.string().min(1).max(60).regex(/^[a-z][a-z0-9_]*$/),
  label: z.string().min(1).max(120),
  fieldType: z.enum(["text", "number", "date", "select", "boolean"]),
  options: z.array(z.string().max(80)).max(30).default([]),
  required: z.boolean().default(false),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
});

const workflowBody = z.object({
  name: z.string().min(1).max(160),
  trigger: z.string().min(1).max(80),
  conditions: z.array(z.record(z.string(), z.unknown())).max(20).default([]),
  actions: z.array(z.record(z.string(), z.unknown())).max(20).default([]),
  active: z.boolean().default(true),
});

const workspaceBody = z.object({
  name: z.string().min(1).max(120),
  layout: z.record(z.string(), z.unknown()),
  isDefault: z.boolean().default(false),
});

function assertOwnerChange(authRole: UserRole, nextRole: UserRole): void {
  if (nextRole === "owner" && authRole !== "owner") {
    throw forbidden("Only an owner can assign the owner role");
  }
}

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/public/tenant/:slug", async (request, reply) => {
    const params = z.object({ slug: z.string().min(1).max(120) }).parse(request.params);
    const rows = (await db.execute(sql`
      select * from teegrid_public_tenant(${params.slug})
    `)) as unknown as {
      id: string;
      slug: string;
      name: string;
      timezone: string;
      currency: string;
      locale: string;
      brand: Record<string, unknown>;
    }[];

    const tenant = rows[0];

    if (!tenant) {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Club not found" } });
    }

    return tenant;
  });

  app.get("/api/settings", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);

    return withTenant(auth.tenantId, async (tx) => {
      const [tenant] = await tx
        .select()
        .from(tenants)
        .where(eq(tenants.id, auth.tenantId))
        .limit(1);

      return tenant;
    });
  });

  app.patch(
    "/api/settings",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const body = settingsBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(tenants)
          .where(eq(tenants.id, auth.tenantId))
          .limit(1);

        if (!existing) {
          throw notFound("Club not found");
        }

        const [updated] = await tx
          .update(tenants)
          .set({
            ...(body.name !== undefined ? { name: body.name } : {}),
            ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
            ...(body.currency !== undefined ? { currency: body.currency } : {}),
            ...(body.locale !== undefined ? { locale: body.locale } : {}),
            ...(body.brand !== undefined
              ? { brand: { ...existing.brand, ...body.brand } }
              : {}),
            ...(body.settings !== undefined
              ? { settings: { ...existing.settings, ...body.settings } }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(tenants.id, auth.tenantId))
          .returning();

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "settings.update",
          entityType: "tenant",
          entityId: auth.tenantId,
          before: { name: existing.name, brand: existing.brand, settings: existing.settings },
          after: { name: updated.name, brand: updated.brand, settings: updated.settings },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return updated;
      });
    },
  );

  app.get(
    "/api/team",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant")] },
    async (request) => {
      const auth = authOf(request);

      return withTenant(auth.tenantId, async (tx) => {
        return tx
          .select({
            id: users.id,
            email: users.email,
            name: users.name,
            role: users.role,
            status: users.status,
            phone: users.phone,
            lastLoginAt: users.lastLoginAt,
            createdAt: users.createdAt,
          })
          .from(users)
          .where(eq(users.tenantId, auth.tenantId))
          .orderBy(desc(users.createdAt));
      });
    },
  );

  app.post(
    "/api/team",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request, reply) => {
      const auth = authOf(request);
      const body = teamBody.parse(request.body);
      assertOwnerChange(auth.role, body.role);

      return withTenant(auth.tenantId, async (tx) => {
        const passwordHash = await hashPassword(body.password);
        const [user] = await tx
          .insert(users)
          .values({
            tenantId: auth.tenantId,
            email: body.email,
            name: body.name,
            role: body.role,
            passwordHash,
            status: "active",
          })
          .returning({
            id: users.id,
            email: users.email,
            name: users.name,
            role: users.role,
            status: users.status,
          });

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "team.create",
          entityType: "user",
          entityId: user.id,
          after: { email: user.email, role: user.role },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return reply.code(201).send(user);
      });
    },
  );

  app.patch(
    "/api/team/:id",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = teamPatchBody.parse(request.body);

      if (body.role) {
        assertOwnerChange(auth.role, body.role);
      }

      return withTenant(auth.tenantId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(users)
          .where(and(eq(users.tenantId, auth.tenantId), eq(users.id, params.id)))
          .limit(1);

        if (!existing) {
          throw notFound("Team member not found");
        }

        if (existing.role === "owner" && auth.role !== "owner") {
          throw forbidden("Only an owner can change an owner account");
        }

        const passwordHash = body.password ? await hashPassword(body.password) : undefined;
        const [updated] = await tx
          .update(users)
          .set({
            ...(body.name !== undefined ? { name: body.name } : {}),
            ...(body.role !== undefined ? { role: body.role } : {}),
            ...(body.status !== undefined ? { status: body.status } : {}),
            ...(passwordHash ? { passwordHash } : {}),
            updatedAt: new Date(),
          })
          .where(and(eq(users.tenantId, auth.tenantId), eq(users.id, params.id)))
          .returning({
            id: users.id,
            email: users.email,
            name: users.name,
            role: users.role,
            status: users.status,
          });

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "team.update",
          entityType: "user",
          entityId: params.id,
          before: { name: existing.name, role: existing.role, status: existing.status },
          after: { name: updated.name, role: updated.role, status: updated.status },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return updated;
      });
    },
  );

  app.delete(
    "/api/team/:id",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        if (params.id === auth.sub) {
          throw forbidden("You cannot disable your own account");
        }

        const [existing] = await tx
          .select()
          .from(users)
          .where(and(eq(users.tenantId, auth.tenantId), eq(users.id, params.id)))
          .limit(1);

        if (!existing) {
          throw notFound("Team member not found");
        }

        if (existing.role === "owner" && auth.role !== "owner") {
          throw forbidden("Only an owner can disable an owner account");
        }

        await tx
          .update(users)
          .set({ status: "disabled", updatedAt: new Date() })
          .where(and(eq(users.tenantId, auth.tenantId), eq(users.id, params.id)));

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "team.disable",
          entityType: "user",
          entityId: params.id,
          before: { status: existing.status },
          after: { status: "disabled" },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return { ok: true };
      });
    },
  );

  app.get("/api/custom-fields", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);

    return withTenant(auth.tenantId, async (tx) => {
      return tx
        .select()
        .from(customFields)
        .where(eq(customFields.tenantId, auth.tenantId))
        .orderBy(customFields.entity, customFields.sortOrder);
    });
  });

  app.post(
    "/api/custom-fields",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request, reply) => {
      const auth = authOf(request);
      const body = customFieldBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const [field] = await tx
          .insert(customFields)
          .values({ tenantId: auth.tenantId, ...body })
          .returning();

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "custom_field.create",
          entityType: "custom_field",
          entityId: field.id,
          after: { entity: field.entity, key: field.key },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return reply.code(201).send(field);
      });
    },
  );

  app.patch(
    "/api/custom-fields/:id",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = customFieldBody.partial().parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const [updated] = await tx
          .update(customFields)
          .set({ ...body, updatedAt: new Date() })
          .where(and(eq(customFields.tenantId, auth.tenantId), eq(customFields.id, params.id)))
          .returning();

        if (!updated) {
          throw notFound("Custom field not found");
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "custom_field.update",
          entityType: "custom_field",
          entityId: params.id,
          after: { key: updated.key, active: updated.active },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return updated;
      });
    },
  );

  app.delete(
    "/api/custom-fields/:id",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const [deleted] = await tx
          .delete(customFields)
          .where(and(eq(customFields.tenantId, auth.tenantId), eq(customFields.id, params.id)))
          .returning({ id: customFields.id });

        if (!deleted) {
          throw notFound("Custom field not found");
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "custom_field.delete",
          entityType: "custom_field",
          entityId: params.id,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return { ok: true };
      });
    },
  );

  app.get("/api/workflows", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);

    return withTenant(auth.tenantId, async (tx) => {
      return tx
        .select()
        .from(workflows)
        .where(eq(workflows.tenantId, auth.tenantId))
        .orderBy(desc(workflows.updatedAt));
    });
  });

  app.post(
    "/api/workflows",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request, reply) => {
      const auth = authOf(request);
      const body = workflowBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const [workflow] = await tx
          .insert(workflows)
          .values({ tenantId: auth.tenantId, ...body })
          .returning();

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "workflow.create",
          entityType: "workflow",
          entityId: workflow.id,
          after: { name: workflow.name, trigger: workflow.trigger },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return reply.code(201).send(workflow);
      });
    },
  );

  app.patch(
    "/api/workflows/:id",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = workflowBody.partial().parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const [updated] = await tx
          .update(workflows)
          .set({
            ...body,
            ...(body.conditions !== undefined
              ? { conditions: body.conditions as Record<string, unknown>[] }
              : {}),
            ...(body.actions !== undefined
              ? { actions: body.actions as Record<string, unknown>[] }
              : {}),
            version: sql`${workflows.version} + 1`,
            updatedAt: new Date(),
          })
          .where(and(eq(workflows.tenantId, auth.tenantId), eq(workflows.id, params.id)))
          .returning();

        if (!updated) {
          throw notFound("Workflow not found");
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "workflow.update",
          entityType: "workflow",
          entityId: params.id,
          after: { name: updated.name, active: updated.active, version: updated.version },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return updated;
      });
    },
  );

  app.delete(
    "/api/workflows/:id",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const [deleted] = await tx
          .delete(workflows)
          .where(and(eq(workflows.tenantId, auth.tenantId), eq(workflows.id, params.id)))
          .returning({ id: workflows.id });

        if (!deleted) {
          throw notFound("Workflow not found");
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "workflow.delete",
          entityType: "workflow",
          entityId: params.id,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return { ok: true };
      });
    },
  );

  app.get("/api/workspace", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);

    return withTenant(auth.tenantId, async (tx) => {
      return tx
        .select()
        .from(workspaceLayouts)
        .where(
          and(
            eq(workspaceLayouts.tenantId, auth.tenantId),
            or(isNull(workspaceLayouts.userId), eq(workspaceLayouts.userId, auth.sub)),
          ),
        )
        .orderBy(desc(workspaceLayouts.isDefault), workspaceLayouts.name);
    });
  });

  app.post("/api/workspace", { preHandler: [authenticate] }, async (request, reply) => {
    const auth = authOf(request);
    const body = workspaceBody.parse(request.body);

    return withTenant(auth.tenantId, async (tx) => {
      const [layout] = await tx
        .insert(workspaceLayouts)
        .values({
          tenantId: auth.tenantId,
          userId: auth.sub,
          name: body.name,
          layout: body.layout,
          isDefault: body.isDefault,
        })
        .returning();

      await writeAudit(tx, {
        tenantId: auth.tenantId,
        actorId: auth.sub,
        action: "workspace.create",
        entityType: "workspace_layout",
        entityId: layout.id,
        after: { name: layout.name },
        ip: request.ip,
        userAgent: request.headers["user-agent"] ?? null,
      });

      return reply.code(201).send(layout);
    });
  });

  app.put("/api/workspace/:id", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const params = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = workspaceBody.partial().parse(request.body);

    return withTenant(auth.tenantId, async (tx) => {
      const [existing] = await tx
        .select()
        .from(workspaceLayouts)
        .where(
          and(
            eq(workspaceLayouts.tenantId, auth.tenantId),
            eq(workspaceLayouts.id, params.id),
          ),
        )
        .limit(1);

      if (!existing) {
        throw notFound("Workspace layout not found");
      }

      if (existing.userId !== auth.sub && auth.role !== "owner" && auth.role !== "manager") {
        throw forbidden("You can only change your own workspace");
      }

      const [updated] = await tx
        .update(workspaceLayouts)
        .set({
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.layout !== undefined ? { layout: body.layout } : {}),
          ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(workspaceLayouts.tenantId, auth.tenantId),
            eq(workspaceLayouts.id, params.id),
          ),
        )
        .returning();

      await writeAudit(tx, {
        tenantId: auth.tenantId,
        actorId: auth.sub,
        action: "workspace.update",
        entityType: "workspace_layout",
        entityId: params.id,
        before: { name: existing.name, layout: existing.layout },
        after: { name: updated.name, layout: updated.layout },
        ip: request.ip,
        userAgent: request.headers["user-agent"] ?? null,
      });

      return updated;
    });
  });

  app.delete("/api/workspace/:id", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const params = z.object({ id: z.string().uuid() }).parse(request.params);

    return withTenant(auth.tenantId, async (tx) => {
      const [existing] = await tx
        .select()
        .from(workspaceLayouts)
        .where(
          and(
            eq(workspaceLayouts.tenantId, auth.tenantId),
            eq(workspaceLayouts.id, params.id),
          ),
        )
        .limit(1);

      if (!existing) {
        throw notFound("Workspace layout not found");
      }

      if (existing.userId !== auth.sub && auth.role !== "owner" && auth.role !== "manager") {
        throw forbidden("You can only remove your own workspace");
      }

      await tx
        .delete(workspaceLayouts)
        .where(
          and(
            eq(workspaceLayouts.tenantId, auth.tenantId),
            eq(workspaceLayouts.id, params.id),
          ),
        );

      await writeAudit(tx, {
        tenantId: auth.tenantId,
        actorId: auth.sub,
        action: "workspace.delete",
        entityType: "workspace_layout",
        entityId: params.id,
        ip: request.ip,
        userAgent: request.headers["user-agent"] ?? null,
      });

      return { ok: true };
    });
  });

  app.get(
    "/api/audit",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const query = z
        .object({
          limit: z.coerce.number().int().min(1).max(200).default(50),
          entityType: z.string().max(80).optional(),
        })
        .parse(request.query);

      return withTenant(auth.tenantId, async (tx) => {
        const filters = [eq(auditLog.tenantId, auth.tenantId)];

        if (query.entityType) {
          filters.push(eq(auditLog.entityType, query.entityType));
        }

        const entries = await tx
          .select()
          .from(auditLog)
          .where(and(...filters))
          .orderBy(desc(auditLog.id))
          .limit(query.limit);

        return { entries };
      });
    },
  );
}
