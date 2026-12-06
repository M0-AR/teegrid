import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant } from "../db/client.js";
import {
  posOrderItems,
  posOrders,
  products,
  type PaymentMethod,
  type ProductCategory,
} from "../db/schema.js";
import { writeAudit } from "../lib/audit.js";
import { postLedger, type LedgerLine } from "../lib/ledger.js";
import { badRequest, notFound } from "../lib/errors.js";
import {
  beginIdempotent,
  completeIdempotent,
  idempotencyRequest,
} from "../lib/idempotency.js";
import { orderNumber } from "../lib/ids.js";
import { authOf, authenticate, requireRole } from "../plugins/auth.js";

const createBody = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        qty: z.number().int().min(1).max(99),
      }),
    )
    .min(1)
    .max(50),
  customerId: z.string().uuid().nullable().optional(),
  bookingId: z.string().uuid().nullable().optional(),
  paymentMethod: z
    .enum(["card", "cash", "apple_pay", "stc_pay", "bank_transfer", "house_account"])
    .default("card"),
  notes: z.string().max(500).nullable().optional(),
});

const listQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const revenueAccount: Record<ProductCategory, string> = {
  green_fee: "4000",
  cart: "4100",
  fnb: "4200",
  retail: "4300",
  service: "4500",
  membership: "4500",
};

export async function posRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/pos/products", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);

    return withTenant(auth.tenantId, async (tx) => {
      return tx
        .select()
        .from(products)
        .where(and(eq(products.tenantId, auth.tenantId), eq(products.active, true)))
        .orderBy(products.category, products.name);
    });
  });

  app.get("/api/pos/orders", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const query = listQuery.parse(request.query);

    return withTenant(auth.tenantId, async (tx) => {
      const filters = [eq(posOrders.tenantId, auth.tenantId)];

      if (query.date) {
        filters.push(
          sql`(${posOrders.createdAt} at time zone 'Asia/Riyadh')::date = ${query.date}` as ReturnType<
            typeof eq
          >,
        );
      }

      const rows = await tx
        .select()
        .from(posOrders)
        .where(and(...filters))
        .orderBy(desc(posOrders.createdAt))
        .limit(query.limit);

      return { orders: rows };
    });
  });

  app.get("/api/pos/orders/:id", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const params = z.object({ id: z.string().uuid() }).parse(request.params);

    return withTenant(auth.tenantId, async (tx) => {
      const [order] = await tx
        .select()
        .from(posOrders)
        .where(and(eq(posOrders.tenantId, auth.tenantId), eq(posOrders.id, params.id)))
        .limit(1);

      if (!order) {
        throw notFound("Order not found");
      }

      const items = await tx
        .select()
        .from(posOrderItems)
        .where(
          and(
            eq(posOrderItems.tenantId, auth.tenantId),
            eq(posOrderItems.orderId, order.id),
          ),
        );

      return { ...order, items };
    });
  });

  app.post(
    "/api/pos/orders",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "starter")] },
    async (request, reply) => {
      const auth = authOf(request);
      const body = createBody.parse(request.body);
      const idempotency = idempotencyRequest(
        request.headers,
        request.method,
        request.routeOptions.url ?? request.url,
        body,
      );

      return withTenant(auth.tenantId, async (tx) => {
        const outcome = await beginIdempotent(tx, auth.tenantId, idempotency);

        if (outcome.kind === "replay") {
          return reply
            .header("idempotent-replay", "true")
            .code(outcome.status)
            .send(outcome.body);
        }

        const productIds = [...new Set(body.items.map((item) => item.productId))];
        const productRows = await tx
          .select()
          .from(products)
          .where(
            and(
              eq(products.tenantId, auth.tenantId),
              inArray(products.id, productIds),
              eq(products.active, true),
            ),
          );

        if (productRows.length !== productIds.length) {
          throw badRequest("One or more products are unavailable");
        }

        const productById = new Map(productRows.map((product) => [product.id, product]));
        const items = [];
        const revenueByAccount = new Map<string, number>();
        let subtotalCents = 0;
        let taxCents = 0;

        for (const item of body.items) {
          const product = productById.get(item.productId);

          if (!product) {
            throw badRequest("One or more products are unavailable");
          }

          const lineTotalCents = product.priceCents * item.qty;
          const lineTaxCents = Math.round((lineTotalCents * product.taxRateBps) / 10000);
          const accountCode = revenueAccount[product.category];

          subtotalCents += lineTotalCents;
          taxCents += lineTaxCents;
          revenueByAccount.set(
            accountCode,
            (revenueByAccount.get(accountCode) ?? 0) + lineTotalCents,
          );

          items.push({
            tenantId: auth.tenantId,
            orderId: "",
            productId: product.id,
            name: product.name,
            qty: item.qty,
            unitPriceCents: product.priceCents,
            taxRateBps: product.taxRateBps,
            lineTotalCents,
          });
        }

        const totalCents = subtotalCents + taxCents;
        const [order] = await tx
          .insert(posOrders)
          .values({
            tenantId: auth.tenantId,
            customerId: body.customerId ?? null,
            bookingId: body.bookingId ?? null,
            orderNo: orderNumber(),
            status: "paid",
            subtotalCents,
            taxCents,
            totalCents,
            paymentMethod: body.paymentMethod as PaymentMethod,
            createdBy: auth.sub,
          })
          .returning();

        const orderItems = items.map((item) => ({ ...item, orderId: order.id }));
        await tx.insert(posOrderItems).values(orderItems);

        const paymentAccount = body.paymentMethod === "house_account" ? "1100" : "1000";
        const ledgerLines: LedgerLine[] = [
          { accountCode: paymentAccount, debitCents: totalCents },
        ];

        for (const [accountCode, amount] of revenueByAccount) {
          ledgerLines.push({ accountCode, creditCents: amount });
        }

        if (taxCents > 0) {
          ledgerLines.push({ accountCode: "2100", creditCents: taxCents });
        }

        await postLedger(tx, {
          tenantId: auth.tenantId,
          transactionId: randomUUID(),
          memo: `POS ${order.orderNo}`,
          referenceType: "pos_order",
          referenceId: order.id,
          lines: ledgerLines,
        });

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "pos.order.create",
          entityType: "pos_order",
          entityId: order.id,
          after: {
            orderNo: order.orderNo,
            totalCents: order.totalCents,
            paymentMethod: order.paymentMethod,
          },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        const result = { ...order, items: orderItems };
        await completeIdempotent(tx, auth.tenantId, idempotency, 201, result);

        return reply.code(201).send(result);
      });
    },
  );

  app.post(
    "/api/pos/orders/:id/void",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const [order] = await tx
          .select()
          .from(posOrders)
          .where(and(eq(posOrders.tenantId, auth.tenantId), eq(posOrders.id, params.id)))
          .limit(1);

        if (!order) {
          throw notFound("Order not found");
        }

        if (order.status === "void") {
          return order;
        }

        const items = await tx
          .select()
          .from(posOrderItems)
          .where(
            and(
              eq(posOrderItems.tenantId, auth.tenantId),
              eq(posOrderItems.orderId, order.id),
            ),
          );

        const revenueByAccount = new Map<string, number>();

        for (const item of items) {
          const product = item.productId
            ? await tx
                .select({ category: products.category })
                .from(products)
                .where(and(eq(products.tenantId, auth.tenantId), eq(products.id, item.productId)))
                .limit(1)
            : [];
          const accountCode = product[0] ? revenueAccount[product[0].category] : "4500";
          revenueByAccount.set(
            accountCode,
            (revenueByAccount.get(accountCode) ?? 0) + item.lineTotalCents,
          );
        }

        const [updated] = await tx
          .update(posOrders)
          .set({ status: "void", updatedAt: new Date() })
          .where(and(eq(posOrders.tenantId, auth.tenantId), eq(posOrders.id, order.id)))
          .returning();

        const paymentAccount = order.paymentMethod === "house_account" ? "1100" : "1000";
        const ledgerLines: LedgerLine[] = [
          { accountCode: paymentAccount, creditCents: order.totalCents },
        ];

        for (const [accountCode, amount] of revenueByAccount) {
          ledgerLines.push({ accountCode, debitCents: amount });
        }

        if (order.taxCents > 0) {
          ledgerLines.push({ accountCode: "2100", debitCents: order.taxCents });
        }

        await postLedger(tx, {
          tenantId: auth.tenantId,
          transactionId: randomUUID(),
          memo: `Void POS ${order.orderNo}`,
          referenceType: "pos_order_void",
          referenceId: order.id,
          lines: ledgerLines,
        });

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "pos.order.void",
          entityType: "pos_order",
          entityId: order.id,
          before: { status: order.status },
          after: { status: "void" },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return updated;
      });
    },
  );
}
