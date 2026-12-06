import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { config } from "../config.js";
import { addDays, todayInRiyadh } from "../lib/dates.js";
import { postLedger } from "../lib/ledger.js";
import { hashPassword } from "../lib/password.js";
import { hashToken } from "../lib/ids.js";
import * as schema from "./schema.js";

const adminUrl = config.DATABASE_ADMIN_URL;

if (!adminUrl) {
  throw new Error("DATABASE_ADMIN_URL is required to seed");
}

const client = postgres(adminUrl, { max: 1, onnotice: () => undefined });
const db = drizzle(client, { schema });
const password = "TeeGrid!2026";
const today = todayInRiyadh();

const customerSeeds = [
  ["Faisal", "Al-Harbi", "faisal.alharbi@example.sa", "+966501110001", "M-1001"],
  ["Sara", "Al-Qahtani", "sara.alqahtani@example.sa", "+966501110002", "M-1002"],
  ["Omar", "Al-Otaibi", "omar.alotaibi@example.sa", "+966501110003", "M-1003"],
  ["Nora", "Al-Zahrani", "nora.alzahrani@example.sa", "+966501110004", "M-1004"],
  ["Khalid", "Al-Ghamdi", "khalid.alghamdi@example.sa", "+966501110005", "M-1005"],
  ["Lama", "Al-Dosari", "lama.aldosari@example.sa", "+966501110006", "M-1006"],
  ["Abdullah", "Al-Mutairi", "abdullah.almutairi@example.sa", "+966501110007", "M-1007"],
  ["Hessa", "Al-Shehri", "hessa.alshehri@example.sa", "+966501110008", "M-1008"],
  ["Turki", "Al-Anazi", "turki.alanazi@example.sa", "+966501110009", "M-1009"],
  ["Maha", "Al-Juhani", "maha.aljuhani@example.sa", "+966501110010", "M-1010"],
  ["Yousef", "Al-Subaie", "yousef.alsubaie@example.sa", "+966501110011", "M-1011"],
  ["Reem", "Al-Shammari", "reem.alshammari@example.sa", "+966501110012", "M-1012"],
  ["Majed", "Al-Amri", "majed.alamri@example.sa", "+966501110013", "M-1013"],
  ["Dana", "Al-Malki", "dana.almalki@example.sa", "+966501110014", "M-1014"],
  ["Saud", "Al-Yami", "saud.alyami@example.sa", "+966501110015", "M-1015"],
  ["Jood", "Al-Rashidi", "jood.alrashidi@example.sa", "+966501110016", "M-1016"],
  ["Bader", "Al-Khaldi", "bader.alkhaldi@example.sa", "+966501110017", "M-1017"],
  ["Aseel", "Al-Harthi", "aseel.alharthi@example.sa", "+966501110018", "M-1018"],
  ["Nawaf", "Al-Saud", "nawaf.alsaud@example.sa", "+966501110019", "M-1019"],
  ["Rana", "Al-Faraj", "rana.alfaraj@example.sa", "+966501110020", "M-1020"],
  ["Hassan", "Al-Ahmad", "hassan.alahmad@example.sa", "+966501110021", "M-1021"],
  ["Dalal", "Al-Nasser", "dalal.alnasser@example.sa", "+966501110022", "M-1022"],
  ["Ziad", "Al-Rashed", "ziad.alrashed@example.sa", "+966501110023", "M-1023"],
  ["Lina", "Al-Tamimi", "lina.altamimi@example.sa", "+966501110024", "M-1024"],
] as const;

const productSeeds = [
  ["GF-CHAMP", "Championship Green Fee", "green_fee", 35000, 1500, null],
  ["GF-ACADEMY", "Academy Green Fee", "green_fee", 15000, 1500, null],
  ["CART-18", "18-Hole Cart", "cart", 8000, 1500, null],
  ["CART-9", "9-Hole Cart", "cart", 5000, 1500, null],
  ["BALL-PROV", "Pro V1 Sleeve", "retail", 22000, 1500, 80],
  ["GLOVE-TG", "TeeGrid Tour Glove", "retail", 9500, 1500, 45],
  ["HAT-TG", "TeeGrid Performance Cap", "retail", 7500, 1500, 60],
  ["WATER", "Cold Water", "fnb", 500, 1500, 240],
  ["COFFEE", "Arabic Coffee", "fnb", 1800, 1500, 120],
  ["SANDWICH", "Clubhouse Club Sandwich", "fnb", 4200, 1500, 40],
  ["RANGE-BUCKET", "Range Bucket", "service", 3000, 1500, null],
  ["COACHING-1H", "1-Hour Coaching", "service", 25000, 1500, null],
] as const;

const ledgerSeeds = [
  ["1000", "Cash", "asset", "debit"],
  ["1100", "Accounts Receivable", "asset", "debit"],
  ["1200", "Inventory", "asset", "debit"],
  ["2000", "House Account Liability", "liability", "credit"],
  ["2100", "VAT Payable", "liability", "credit"],
  ["3000", "Owner Equity", "equity", "credit"],
  ["4000", "Green Fees Revenue", "revenue", "credit"],
  ["4100", "Cart Revenue", "revenue", "credit"],
  ["4200", "F&B Revenue", "revenue", "credit"],
  ["4300", "Retail Revenue", "revenue", "credit"],
  ["4500", "Other Revenue", "revenue", "credit"],
  ["5000", "Cost of Goods Sold", "expense", "debit"],
  ["5100", "Payroll", "expense", "debit"],
  ["5200", "Utilities", "expense", "debit"],
  ["5300", "Course Maintenance", "expense", "debit"],
  ["5400", "Marketing", "expense", "debit"],
] as const;

function timeLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:00`;
}

const passwordHash = await hashPassword(password);

try {
  const [tenant] = await db
    .insert(schema.tenants)
    .values({
      slug: "riyadh-golf-club",
      name: "Riyadh Golf Club",
      timezone: "Asia/Riyadh",
      currency: "SAR",
      locale: "en",
      brand: {
        primary: "#0E5A43",
        accent: "#D8B56A",
        surface: "#F7F5EF",
      },
      settings: {
        vatRateBps: 1500,
        bookingWindowDays: 14,
        requirePayment: false,
        enable3d: true,
        familyAccountsEnabled: true,
        waitlistEnabled: true,
        dynamicPricingEnabled: false,
        dynamicPricingMaxAdjustmentBps: 1500,
        dynamicPricingMemberFloorBps: 0,
        cancellationWindowHours: 24,
        noShowFeeCents: 0,
        depositPercentBps: 0,
      },
    })
    .onConflictDoUpdate({
      target: schema.tenants.slug,
      set: {
        name: "Riyadh Golf Club",
        timezone: "Asia/Riyadh",
        currency: "SAR",
        brand: {
          primary: "#0E5A43",
          accent: "#D8B56A",
          surface: "#F7F5EF",
        },
        settings: {
          vatRateBps: 1500,
          bookingWindowDays: 14,
          requirePayment: false,
          enable3d: true,
          familyAccountsEnabled: true,
          waitlistEnabled: true,
          dynamicPricingEnabled: false,
          dynamicPricingMaxAdjustmentBps: 1500,
          dynamicPricingMemberFloorBps: 0,
          cancellationWindowHours: 24,
          noShowFeeCents: 0,
          depositPercentBps: 0,
        },
        updatedAt: new Date(),
      },
    })
    .returning();

  const userSeeds = [
    ["owner@riyadhgolf.sa", "Faisal Al-Harbi", "owner"],
    ["manager@riyadhgolf.sa", "Sara Al-Qahtani", "manager"],
    ["assistant@riyadhgolf.sa", "Omar Al-Otaibi", "assistant"],
    ["starter@riyadhgolf.sa", "Nora Al-Zahrani", "starter"],
  ] as const;

  for (const [email, name, role] of userSeeds) {
    await db
      .insert(schema.users)
      .values({
        tenantId: tenant.id,
        email,
        passwordHash,
        name,
        role,
      })
      .onConflictDoUpdate({
        target: [schema.users.tenantId, schema.users.email],
        set: {
          name,
          role,
          passwordHash,
          status: "active",
          updatedAt: new Date(),
        },
      });
  }

  const courseSeeds = [
    ["Championship Course", 18, 72, 0],
    ["Academy Course", 9, 36, 1],
  ] as const;

  const courses: (typeof schema.courses.$inferSelect)[] = [];

  for (const [name, holes, par, sortOrder] of courseSeeds) {
    const [existing] = await db
      .select()
      .from(schema.courses)
      .where(and(eq(schema.courses.tenantId, tenant.id), eq(schema.courses.name, name)))
      .limit(1);

    if (existing) {
      courses.push(existing);
      continue;
    }

    const [created] = await db
      .insert(schema.courses)
      .values({
        tenantId: tenant.id,
        name,
        holes,
        par,
        sortOrder,
      })
      .returning();

    courses.push(created);
  }

  if (courses[0] && courses[1]) {
    await client`
      insert into course_pairings (tenant_id, course_id, return_course_id, active)
      values (${tenant.id}, ${courses[1].id}, ${courses[0].id}, true)
      on conflict (tenant_id, course_id) do update set
        return_course_id = excluded.return_course_id, active = true, updated_at = now()
    `;
  }

  const products: (typeof schema.products.$inferSelect)[] = [];

  for (const [sku, name, category, priceCents, taxRateBps, stockQty] of productSeeds) {
    const [product] = await db
      .insert(schema.products)
      .values({
        tenantId: tenant.id,
        sku,
        name,
        category,
        priceCents,
        taxRateBps,
        stockQty,
      })
      .onConflictDoUpdate({
        target: [schema.products.tenantId, schema.products.sku],
        set: {
          name,
          category,
          priceCents,
          taxRateBps,
          stockQty,
          active: true,
          updatedAt: new Date(),
        },
      })
      .returning();

    products.push(product);
  }

  const customers: (typeof schema.customers.$inferSelect)[] = [];

  for (const [firstName, lastName, email, phone, memberNo] of customerSeeds) {
    const [customer] = await db
      .insert(schema.customers)
      .values({
        tenantId: tenant.id,
        firstName,
        lastName,
        email,
        phone,
        memberNo,
        tags: memberNo ? ["member"] : [],
        marketingConsent: true,
      })
      .onConflictDoUpdate({
        target: [schema.customers.tenantId, schema.customers.email],
        set: {
          firstName,
          lastName,
          phone,
          memberNo,
          updatedAt: new Date(),
        },
      })
      .returning();

    customers.push(customer);
  }

  for (const [index, customer] of customers.slice(0, 3).entries()) {
    const plan = index === 0 ? "Platinum Annual" : "Fairway Monthly";
    const startsOn = addDays(today, -30 - index * 10);
    const endsOn = index === 0 ? addDays(today, 335) : addDays(today, 30);

    await client`
      insert into subscriptions (
        tenant_id, customer_id, plan_name, plan_code, status, starts_on, ends_on,
        next_billing_on, price_cents, currency, billing_interval, entitlements
      )
      select ${tenant.id}, ${customer.id}, ${plan},
        ${index === 0 ? "PLATINUM-ANNUAL" : "FAIRWAY-MONTHLY"}, 'active',
        ${startsOn}::date, ${endsOn}::date,
        ${index === 0 ? addDays(startsOn, 365) : addDays(startsOn, 30)}::date,
        ${index === 0 ? 1200000 : 95000}, 'SAR',
        ${index === 0 ? "year" : "month"},
        ${JSON.stringify(index === 0 ? { tee_time_discount_bps: 2000, guest_passes: 4 } : { tee_time_discount_bps: 1000 })}::jsonb
      where not exists (
        select 1 from subscriptions
        where tenant_id = ${tenant.id} and customer_id = ${customer.id} and plan_name = ${plan}
      )
    `;
  }

  const slotRows: (typeof schema.teeSlots.$inferInsert)[] = [];

  for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
    const playDate = addDays(today, dayOffset);

    for (const course of courses) {
      for (let minutes = 6 * 60; minutes < 18 * 60; minutes += 10) {
        const startTime = timeLabel(minutes);
        const blocked = (minutes / 10 + dayOffset) % 17 === 0;

        slotRows.push({
          tenantId: tenant.id,
          courseId: course.id,
          playDate,
          startTime,
          capacity: 4,
          status: blocked ? "blocked" : "open",
          priceCents: course.name === "Championship Course" ? 35000 : 15000,
        });
      }
    }
  }

  for (let offset = 0; offset < slotRows.length; offset += 500) {
    await db
      .insert(schema.teeSlots)
      .values(slotRows.slice(offset, offset + 500))
      .onConflictDoNothing();
  }

  const eventDate = addDays(today, 1);
  const existingEvent = await client`
    select id from events where tenant_id = ${tenant.id} and name = 'Academy Junior Clinic' limit 1
  `;
  let eventId = existingEvent[0]?.id;
  if (eventId) {
    await client`
      update events set
        course_id = ${courses[1].id},
        starts_at = timezone(${tenant.timezone}, ${eventDate}::date + time '10:00'),
        ends_at = timezone(${tenant.timezone}, ${eventDate}::date + time '11:00'),
        description = 'Junior clinic on the Academy nine.',
        event_type = 'clinic', start_type = 'tee_times', holes = 9, nine = 'front',
        capacity = 20, registration_required = true, organizer = 'Academy',
        status = 'scheduled', updated_at = now()
      where id = ${eventId}
    `;
  } else {
    eventId = (
      await client`
        insert into events (
          tenant_id, course_id, name, starts_at, ends_at, description, event_type,
          start_type, holes, nine, capacity, registration_required, organizer
        )
        values (
          ${tenant.id}, ${courses[1].id}, 'Academy Junior Clinic',
          timezone(${tenant.timezone}, ${eventDate}::date + time '10:00'),
          timezone(${tenant.timezone}, ${eventDate}::date + time '11:00'),
          'Junior clinic on the Academy nine.', 'clinic', 'tee_times', 9, 'front',
          20, true, 'Academy'
        )
        returning id
      `
    )[0]?.id;
  }

  if (eventId) {
    await client`
      update tee_slots set status = 'event', event_id = ${eventId}, updated_at = now()
      where tenant_id = ${tenant.id} and course_id = ${courses[1].id}
        and play_date = ${eventDate}::date
        and start_time >= time '10:00' and start_time < time '11:00'
    `;
  }

  if (eventId && customers[0]) {
    await client`
      insert into event_registrations (
        tenant_id, event_id, customer_id, player_name, email, phone, cart
      )
      select ${tenant.id}, ${eventId}, ${customers[0].id},
        ${customers[0].firstName + " " + customers[0].lastName},
        ${customers[0].email}, ${customers[0].phone}, false
      where not exists (
        select 1 from event_registrations
        where tenant_id = ${tenant.id} and event_id = ${eventId}
          and customer_id = ${customers[0].id}
      )
    `;
  }

  const bookingSlots = await db
    .select()
    .from(schema.teeSlots)
    .where(
      and(
        eq(schema.teeSlots.tenantId, tenant.id),
        eq(schema.teeSlots.playDate, today),
        eq(schema.teeSlots.status, "open"),
      ),
    )
    .orderBy(schema.teeSlots.startTime)
    .limit(14);

  for (let index = 0; index < bookingSlots.length; index += 1) {
    const slot = bookingSlots[index];
    const customer = customers[index % customers.length];
    const playerCount = 2 + (index % 3);
    const bookingRef = `DEMO-${today.replaceAll("-", "")}-${String(index + 1).padStart(4, "0")}`;

    const [booking] = await db
      .insert(schema.bookings)
      .values({
        tenantId: tenant.id,
        slotId: slot.id,
        customerId: customer.id,
        bookingRef,
        status: index === 0 ? "checked_in" : "confirmed",
        source: index % 2 === 0 ? "front_desk" : "online",
        totalCents: slot.priceCents * playerCount,
        notes: index % 4 === 0 ? "VIP guest — welcome amenity requested" : null,
      })
      .onConflictDoNothing({ target: [schema.bookings.tenantId, schema.bookings.bookingRef] })
      .returning();

    if (!booking) {
      continue;
    }

    const players = Array.from({ length: playerCount }, (_, playerIndex) => {
      const linked = playerIndex === 0 ? customer : customers[(index + playerIndex) % customers.length];

      return {
        tenantId: tenant.id,
        bookingId: booking.id,
        customerId: linked.id,
        firstName: linked.firstName,
        lastName: linked.lastName,
        playerType: linked.memberNo ? ("member" as const) : ("public" as const),
        greenFeeCents: slot.priceCents,
        cartFeeCents: playerIndex % 2 === 0 ? 8000 : 0,
        checkedInAt: booking.status === "checked_in" ? new Date() : null,
      };
    });

    await db.insert(schema.bookingPlayers).values(players);
  }

  for (const [code, name, type, normalBalance] of ledgerSeeds) {
    await db
      .insert(schema.ledgerAccounts)
      .values({
        tenantId: tenant.id,
        code,
        name,
        type,
        normalBalance,
      })
      .onConflictDoUpdate({
        target: [schema.ledgerAccounts.tenantId, schema.ledgerAccounts.code],
        set: { name, type, normalBalance },
      });
  }

  const [{ ledgerCount }] = await db
    .select({ ledgerCount: sql<number>`count(*)::int` })
    .from(schema.ledgerEntries)
    .where(eq(schema.ledgerEntries.tenantId, tenant.id));

  if (ledgerCount === 0) {
    await db.transaction(async (tx) => {
      await postLedger(tx, {
        tenantId: tenant.id,
        transactionId: randomUUID(),
        memo: "Opening balance",
        referenceType: "seed",
        lines: [
          { accountCode: "1000", debitCents: 50000000 },
          { accountCode: "3000", creditCents: 50000000 },
        ],
      });

      await postLedger(tx, {
        tenantId: tenant.id,
        transactionId: randomUUID(),
        memo: "Demo operating revenue",
        referenceType: "seed",
        lines: [
          { accountCode: "1000", debitCents: 18000000 },
          { accountCode: "4000", creditCents: 10000000 },
          { accountCode: "4100", creditCents: 2500000 },
          { accountCode: "4200", creditCents: 3000000 },
          { accountCode: "4300", creditCents: 1500000 },
          { accountCode: "2100", creditCents: 1000000 },
        ],
      });
    });
  }

  const posSeeds: (typeof schema.posOrders.$inferInsert)[] = [];
  const posItemSeeds: (typeof schema.posOrderItems.$inferInsert)[] = [];

  for (let index = 0; index < 30; index += 1) {
    const orderProducts = [
      products[(index * 3) % products.length],
      products[(index * 5 + 2) % products.length],
    ];
    const quantities = [1, (index % 2) + 1];
    let subtotalCents = 0;
    let taxCents = 0;
    const orderId = randomUUID();

    const items = orderProducts.map((product, productIndex) => {
      const qty = quantities[productIndex];
      const lineTotalCents = product.priceCents * qty;
      const lineTax = Math.round((lineTotalCents * product.taxRateBps) / 10000);
      subtotalCents += lineTotalCents;
      taxCents += lineTax;

      return {
        tenantId: tenant.id,
        orderId,
        productId: product.id,
        name: product.name,
        qty,
        unitPriceCents: product.priceCents,
        taxRateBps: product.taxRateBps,
        lineTotalCents,
      };
    });

    posSeeds.push({
      id: orderId,
      tenantId: tenant.id,
      orderNo: `DEMO-POS-${String(index + 1).padStart(4, "0")}`,
      status: "paid",
      subtotalCents,
      taxCents,
      totalCents: subtotalCents + taxCents,
      paymentMethod: (["card", "apple_pay", "cash", "stc_pay"] as const)[index % 4],
      customerId: customers[index % customers.length].id,
      createdAt: new Date(Date.now() - index * 6 * 60 * 60 * 1000),
    });
    posItemSeeds.push(...items);
  }

  for (const order of posSeeds) {
    const [created] = await db
      .insert(schema.posOrders)
      .values(order)
      .onConflictDoNothing({ target: [schema.posOrders.tenantId, schema.posOrders.orderNo] })
      .returning();

    if (created) {
      const items = posItemSeeds.filter((item) => item.orderId === created.id);
      await db.insert(schema.posOrderItems).values(items);
    }
  }

  const customFieldSeeds = [
    ["customer", "handicap", "Handicap", "number", false],
    ["customer", "shirt_size", "Shirt size", "select", false],
    ["customer", "dietary", "Dietary notes", "text", false],
  ] as const;

  for (const [entity, key, label, fieldType, required] of customFieldSeeds) {
    await db
      .insert(schema.customFields)
      .values({
        tenantId: tenant.id,
        entity,
        key,
        label,
        fieldType,
        options: fieldType === "select" ? ["S", "M", "L", "XL", "XXL"] : [],
        required,
      })
      .onConflictDoUpdate({
        target: [schema.customFields.tenantId, schema.customFields.entity, schema.customFields.key],
        set: { label, fieldType, options: fieldType === "select" ? ["S", "M", "L", "XL", "XXL"] : [] },
      });
  }

  const [{ workflowCount }] = await db
    .select({ workflowCount: sql<number>`count(*)::int` })
    .from(schema.workflows)
    .where(eq(schema.workflows.tenantId, tenant.id));

  if (workflowCount === 0) {
    await db.insert(schema.workflows).values([
      {
        tenantId: tenant.id,
        name: "VIP arrival brief",
        trigger: "booking.created",
        conditions: [{ field: "customer.tags", operator: "contains", value: "vip" }],
        actions: [
          { type: "notify", channel: "in_app", message: "VIP arriving — prepare welcome amenity" },
          { type: "task", title: "Stage cart and range balls" },
        ],
        active: true,
      },
      {
        tenantId: tenant.id,
        name: "Rain check follow-up",
        trigger: "booking.cancelled",
        conditions: [{ field: "cancellation.reason", operator: "equals", value: "weather" }],
        actions: [{ type: "notify", channel: "email", message: "Offer a complimentary range bucket" }],
        active: true,
      },
    ]);
  }

  const owner = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.tenantId, tenant.id), eq(schema.users.email, "owner@riyadhgolf.sa")))
    .limit(1);

  const [{ layoutCount }] = await db
    .select({ layoutCount: sql<number>`count(*)::int` })
    .from(schema.workspaceLayouts)
    .where(eq(schema.workspaceLayouts.tenantId, tenant.id));

  if (layoutCount === 0) {
    await db.insert(schema.workspaceLayouts).values([
      {
        tenantId: tenant.id,
        userId: null,
        name: "Operations command",
        isDefault: true,
        layout: {
          density: "comfortable",
          widgets: ["tee-sheet", "arrivals", "revenue", "pace", "weather"],
        },
      },
      {
        tenantId: tenant.id,
        userId: owner[0]?.id ?? null,
        name: "Owner lens",
        isDefault: false,
        layout: {
          density: "executive",
          widgets: ["revenue", "occupancy", "membership", "ledger", "workflows"],
        },
      },
    ]);
  }

  await client`
    update tenants set
      online_booking_enabled = true,
      tax_inclusive = false,
      updated_at = now()
    where id = ${tenant.id}
  `;

  const playerTypes = await client`
    insert into player_types (tenant_id, name, code, default_player_role, booking_range)
    values
      (${tenant.id}, 'Member', 'member', 'member', 14),
      (${tenant.id}, 'Public', 'public', 'public', 7),
      (${tenant.id}, 'Guest', 'guest', 'guest', 7),
      (${tenant.id}, 'Junior', 'junior', 'junior', 10),
      (${tenant.id}, 'Senior', 'senior', 'senior', 14)
    on conflict (tenant_id, code) do update set
      name = excluded.name, default_player_role = excluded.default_player_role,
      booking_range = excluded.booking_range, active = true, updated_at = now()
    returning id, code
  `;

  const memberType = playerTypes.find((row) => row.code === 'member') ?? playerTypes[0];
  if (memberType) {
    await client`update tenants set default_player_type_id = ${memberType.id} where id = ${tenant.id}`;
    await client`update customers set default_player_type_id = ${memberType.id} where tenant_id = ${tenant.id}`;
  }

  await client`
    update products set bookable_holes = case
      when sku = 'GF-CHAMP' then 18
      when sku = 'GF-ACADEMY' then 9
      else null end,
      partner_state = 'active'
    where tenant_id = ${tenant.id}
  `;

  for (const course of courses) {
    for (const product of products.filter((row) => ['green_fee', 'cart'].includes(row.category))) {
      await client`
        insert into product_courses (tenant_id, product_id, course_id)
        values (${tenant.id}, ${product.id}, ${course.id})
        on conflict do nothing
      `;
    }
  }

  if (memberType && courses[0]) {
    const champ = products.find((row) => row.sku === 'GF-CHAMP');
    await client`delete from price_overrides where tenant_id = ${tenant.id} and product_id = ${champ?.id ?? null}`;
    if (champ) {
      await client`
        insert into price_overrides (tenant_id, course_id, player_type_id, product_id, price_cents)
        values (${tenant.id}, ${courses[0].id}, ${memberType.id}, ${champ.id}, 30000)
      `;
    }
  }

  await client`
    insert into promo_codes (
      tenant_id, code, state, start_date, end_date, translations, rules,
      available_periods, course_ids, player_type_ids
    )
    select ${tenant.id}, 'SUMMER25', 'enabled', current_date, current_date + 90,
      ${JSON.stringify({ en: { name: 'Summer 25% off' } })}::jsonb,
      ${JSON.stringify([{ type: 'percentage', value: 25 }])}::jsonb,
      '[]'::jsonb, '{}'::uuid[], '{}'::uuid[]
    where not exists (
      select 1 from promo_codes where tenant_id = ${tenant.id} and upper(code) = 'SUMMER25'
    )
  `;

  await client`
    insert into deals (tenant_id, name, deal_type, state, start_date, end_date, rules, course_ids)
    select ${tenant.id}, 'Twilight 10%', 'club', 'enabled', current_date, current_date + 120,
      ${JSON.stringify([{ type: 'percentage', value: 10 }])}::jsonb, '{}'::uuid[]
    where not exists (
      select 1 from deals where tenant_id = ${tenant.id} and name = 'Twilight 10%'
    )
  `;

  const accountCustomers = customers.slice(0, 4);
  for (const customer of accountCustomers) {
    await client`
      insert into house_accounts (
        tenant_id, holder_type, customer_id, holder_name, name, pos_account_id,
        currency_code, credit_limit_cents, activated_at, fnb_minimum_cents,
        fnb_period_start, fnb_period_end
      )
      select ${tenant.id}, 'customer', ${customer.id},
        ${customer.firstName + ' ' + customer.lastName}, ${customer.firstName + ' ' + customer.lastName},
        ${'HA-' + (customer.memberNo ?? customer.id.slice(0, 6))}, 'SAR', 500000, now(), 100000,
        date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month - 1 day')::date
      where not exists (
        select 1 from house_accounts where tenant_id = ${tenant.id} and customer_id = ${customer.id}
      )
    `;
  }

  const houseAccounts = await client`
    select id, customer_id from house_accounts where tenant_id = ${tenant.id} and customer_id is not null order by created_at limit 4
  `;

  await client`
    update customers c set house_account_id = ha.id
    from house_accounts ha
    where ha.tenant_id = ${tenant.id} and ha.customer_id = c.id and c.house_account_id is null
  `;

  for (const [index, account] of houseAccounts.entries()) {
    await client`
      insert into house_account_transactions (tenant_id, house_account_id, amount_cents, pos_category, receipt_ref, occurred_at)
      select ${tenant.id}, ${account.id}, ${-(4500 + index * 1500)}, 'retail', ${'R-200' + index}, now() - (${index + 2} || ' days')::interval
      where not exists (
        select 1 from house_account_transactions where tenant_id = ${tenant.id} and house_account_id = ${account.id} and receipt_ref = ${'R-200' + index}
      )
    `;
    await client`
      insert into house_account_transactions (tenant_id, house_account_id, amount_cents, pos_category, receipt_ref, occurred_at)
      select ${tenant.id}, ${account.id}, ${-(2200 + index * 700)}, 'fnb', ${'F-300' + index}, now() - (${index + 1} || ' days')::interval
      where not exists (
        select 1 from house_account_transactions where tenant_id = ${tenant.id} and house_account_id = ${account.id} and receipt_ref = ${'F-300' + index}
      )
    `;
    await client`
      insert into house_account_payments (
        tenant_id, house_account_id, amount_cents, state, origin, pos_category,
        is_family_account_payment, note, paid_at
      )
      select ${tenant.id}, ${account.id}, ${10000 + index * 2500}, 'paid', 'chronogolf', 'retail',
        false, 'Demo payment', now() - (${index + 1} || ' days')::interval
      where not exists (
        select 1 from house_account_payments where tenant_id = ${tenant.id} and house_account_id = ${account.id} and note = 'Demo payment'
      )
    `;
  }

  if (accountCustomers.length >= 2) {
    const primary = accountCustomers[0];
    const members = accountCustomers.slice(0, 2);
    const [family] = await client`
      insert into family_accounts (tenant_id, name, primary_customer_id)
      select ${tenant.id}, 'Al-Harbi Family', ${primary.id}
      where not exists (
        select 1 from family_accounts where tenant_id = ${tenant.id} and name = 'Al-Harbi Family'
      )
      returning id
    `;
    const familyId =
      family?.id ??
      (
        await client`select id from family_accounts where tenant_id = ${tenant.id} and name = 'Al-Harbi Family' limit 1`
      )[0]?.id;

    if (familyId) {
      for (const customer of members) {
        await client`
          insert into family_account_members (tenant_id, family_account_id, customer_id)
          values (${tenant.id}, ${familyId}, ${customer.id}) on conflict do nothing
        `;
        await client`
          update customers set family_account_primary_customer_id = ${primary.id}
          where tenant_id = ${tenant.id} and id = ${customer.id}
        `;
        await client`
          update house_accounts set family_account_id = ${familyId}
          where tenant_id = ${tenant.id} and customer_id = ${customer.id}
        `;
      }
    }
  }

  const demoClientSecret = 'teegrid-demo-secret';
  await client`
    insert into oauth_clients (tenant_id, client_id, client_secret_hash, name, active, shared_fields)
    values (
      ${tenant.id}, 'teegrid-demo', ${hashToken(demoClientSecret)}, 'TeeGrid Demo Partner', true,
      '{gender,date_of_birth,email,phone,address,tags,extended_data}'::text[]
    )
    on conflict (client_id) do update set
      tenant_id = excluded.tenant_id, client_secret_hash = excluded.client_secret_hash, active = true,
      shared_fields = excluded.shared_fields
  `;

  await client`
    insert into oauth_client_organizations (client_id, tenant_id)
    values ('teegrid-demo', ${tenant.id})
    on conflict do nothing
  `;

  const demoRefreshToken = 'teegrid-demo-refresh-token';
  await client`
    insert into oauth_refresh_tokens (tenant_id, client_id, token_hash, expires_at)
    values (${tenant.id}, 'teegrid-demo', ${hashToken(demoRefreshToken)}, now() + interval '100 years')
    on conflict (token_hash) do update set
      revoked_at = null, expires_at = now() + interval '100 years'
  `;

  process.stdout.write(`Seeded ${tenant.name}\n`);
  process.stdout.write(`Login: owner@riyadhgolf.sa / ${password}\n`);
  process.stdout.write(`Partner: client_id=teegrid-demo client_secret=${demoClientSecret} refresh_token=${demoRefreshToken}\n`);
} finally {
  await client.end();
}
