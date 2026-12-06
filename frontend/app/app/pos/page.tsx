"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  Coffee,
  Flag,
  Minus,
  Plus,
  ReceiptText,
  Search,
  Shirt,
  ShoppingCart,
  Trash2,
  Wrench,
} from "lucide-react";
import { useMemo, useState, type ComponentType } from "react";
import { useLocale, useSession, useToast } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { api, ApiError } from "@/lib/api";
import {
  formatCurrency,
  formatDateTime,
  formatNumber,
  todayIso,
} from "@/lib/format";
import type {
  CustomerRow,
  PaymentMethod,
  PosOrder,
  Product,
  ProductCategory,
} from "@/lib/types";

type CartLine = { product: Product; qty: number };

const categoryKeys: Record<ProductCategory, string> = {
  green_fee: "pos.green_fee",
  cart: "pos.carts",
  retail: "pos.retail",
  fnb: "pos.fnb",
  service: "pos.service",
  membership: "pos.membership",
};

const categoryIcons: Record<ProductCategory, ComponentType<{ className?: string }>> = {
  green_fee: Flag,
  cart: ShoppingCart,
  retail: Shirt,
  fnb: Coffee,
  service: Wrench,
  membership: BadgeCheck,
};

const paymentMethods: { id: PaymentMethod; labelKey: string }[] = [
  { id: "card", labelKey: "pos.card" },
  { id: "cash", labelKey: "pos.cash" },
  { id: "apple_pay", labelKey: "pos.apple_pay" },
  { id: "stc_pay", labelKey: "pos.stc_pay" },
  { id: "bank_transfer", labelKey: "pos.bank_transfer" },
  { id: "house_account", labelKey: "pos.house_account" },
];

export default function PosPage() {
  const { t, locale } = useLocale();
  const { user, tenant } = useSession();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const currency = tenant?.currency ?? "SAR";
  const timeZone = tenant?.timezone ?? "Asia/Riyadh";
  const role = user?.role ?? "viewer";
  const canSell = ["owner", "manager", "assistant", "starter"].includes(role);
  const canVoid = ["owner", "manager"].includes(role);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<ProductCategory | "all">("all");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("card");
  const [customerId, setCustomerId] = useState("");
  const [notes, setNotes] = useState("");
  const [orderDate, setOrderDate] = useState(todayIso(timeZone));
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const productsQuery = useQuery({
    queryKey: ["pos-products"],
    queryFn: () => api.get<Product[]>("/api/pos/products"),
  });

  const customersQuery = useQuery({
    queryKey: ["customers", "picker"],
    queryFn: () => api.get<{ customers: CustomerRow[] }>("/api/customers?pageSize=100"),
  });

  const ordersQuery = useQuery({
    queryKey: ["pos-orders", orderDate],
    queryFn: () => api.get<{ orders: PosOrder[] }>(`/api/pos/orders?date=${orderDate}&limit=50`),
  });

  const orderQuery = useQuery({
    queryKey: ["pos-order", selectedOrderId],
    queryFn: () => api.get<PosOrder>(`/api/pos/orders/${selectedOrderId}`),
    enabled: selectedOrderId !== null,
  });

  const createOrder = useMutation({
    mutationFn: (payload: {
      items: { productId: string; qty: number }[];
      customerId?: string;
      paymentMethod: PaymentMethod;
      notes?: string;
    }) =>
      api.post<PosOrder>(
        "/api/pos/orders",
        payload,
        { headers: { "Idempotency-Key": crypto.randomUUID() } },
      ),
    onSuccess: (order) => {
      toast({ title: t("pos.orderPlaced"), description: `${order.orderNo} · ${formatCurrency(order.totalCents, currency, locale)}` });
      setCart([]);
      setCustomerId("");
      setNotes("");
      setPaymentMethod("card");
      setSelectedOrderId(order.id);
      void queryClient.invalidateQueries({ queryKey: ["pos-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      void queryClient.invalidateQueries({ queryKey: ["trial-balance"] });
    },
    onError: (error) => {
      toast({
        title: "Could not charge the order",
        description: error instanceof ApiError ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const voidOrder = useMutation({
    mutationFn: (id: string) => api.post<PosOrder>(`/api/pos/orders/${id}/void`),
    onSuccess: () => {
      toast({ title: t("pos.orderVoided") });
      setSelectedOrderId(null);
      void queryClient.invalidateQueries({ queryKey: ["pos-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      void queryClient.invalidateQueries({ queryKey: ["trial-balance"] });
    },
    onError: (error) => {
      toast({
        title: "Could not void order",
        description: error instanceof ApiError ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const orders = useMemo(() => ordersQuery.data?.orders ?? [], [ordersQuery.data]);

  const visibleProducts = useMemo(() => {
    const term = search.trim().toLowerCase();

    return products.filter((product) => {
      if (category !== "all" && product.category !== category) return false;
      if (!term) return true;
      return `${product.name} ${product.sku} ${product.category}`.toLowerCase().includes(term);
    });
  }, [products, category, search]);

  const subtotalCents = cart.reduce((sum, line) => sum + line.product.priceCents * line.qty, 0);
  const taxCents = cart.reduce(
    (sum, line) =>
      sum + Math.round((line.product.priceCents * line.qty * line.product.taxRateBps) / 10000),
    0,
  );
  const totalCents = subtotalCents + taxCents;

  function addProduct(product: Product) {
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id);
      if (existing) {
        return current.map((line) =>
          line.product.id === product.id ? { ...line, qty: Math.min(99, line.qty + 1) } : line,
        );
      }
      return [...current, { product, qty: 1 }];
    });
  }

  function changeQty(productId: string, delta: number) {
    setCart((current) =>
      current
        .map((line) =>
          line.product.id === productId
            ? { ...line, qty: Math.min(99, Math.max(0, line.qty + delta)) }
            : line,
        )
        .filter((line) => line.qty > 0),
    );
  }

  function clearCart() {
    setCart([]);
    setCustomerId("");
    setNotes("");
  }

  function charge() {
    if (cart.length === 0) return;
    createOrder.mutate({
      items: cart.map((line) => ({ productId: line.product.id, qty: line.qty })),
      ...(customerId ? { customerId } : {}),
      paymentMethod,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Front desk"
        title={t("pos.title")}
        subtitle={t("pos.subtitle")}
        actions={
          <Button
            variant="secondary"
            icon={<Plus className="size-4" />}
            onClick={clearCart}
            disabled={cart.length === 0}
          >
            {t("pos.newOrder")}
          </Button>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card className="overflow-hidden">
          <div className="border-b border-line p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-soft/40" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t("pos.search")}
                  className="h-10 w-full rounded-xl border border-line bg-paper-soft/70 ps-10 pe-3 text-xs text-ink outline-none transition placeholder:text-ink-soft/40 focus:border-pine/30 focus:bg-paper-soft"
                />
              </div>
              <p className="text-[10px] font-semibold text-ink-soft/55">
                {formatNumber(products.length, locale)} {t("pos.products").toLowerCase()}
              </p>
            </div>
            <div className="no-scrollbar mt-3 flex gap-1 overflow-x-auto">
              {[
                { id: "all" as const, label: t("pos.products") },
                ...Object.entries(categoryKeys).map(([id, labelKey]) => ({
                  id: id as ProductCategory,
                  label: t(labelKey),
                })),
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={
                    category === item.id
                      ? "h-8 shrink-0 rounded-lg bg-pine px-3 text-[10px] font-bold text-paper-soft"
                      : "h-8 shrink-0 rounded-lg px-3 text-[10px] font-semibold text-ink-soft transition hover:bg-ink/5"
                  }
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {productsQuery.isError ? (
            <div className="p-6">
              <ErrorState
                title="The shelf did not load"
                description="Check the API connection and try again."
                action={<Button onClick={() => void productsQuery.refetch()}>Try again</Button>}
              />
            </div>
          ) : productsQuery.isLoading ? (
            <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 9 }).map((_, index) => (
                <Skeleton key={index} className="h-36" />
              ))}
            </div>
          ) : visibleProducts.length === 0 ? (
            <div className="p-8">
              <EmptyState
                icon={<Coffee className="size-7" />}
                title={t("pos.noProducts")}
                description="Try another category or clear the search."
              />
            </div>
          ) : (
            <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {visibleProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryLabel={t(categoryKeys[product.category])}
                  currency={currency}
                  locale={locale}
                  inCart={cart.find((line) => line.product.id === product.id)?.qty ?? 0}
                  onAdd={() => addProduct(product)}
                />
              ))}
            </div>
          )}
        </Card>

        <Card className="h-fit xl:sticky xl:top-24">
          <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
            <div className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-lg bg-pine/8 text-pine">
                <ReceiptText className="size-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-ink">{t("pos.cart")}</p>
                <p className="text-[10px] text-ink-soft/50">
                  {cart.reduce((sum, line) => sum + line.qty, 0)} {t("pos.items").toLowerCase()}
                </p>
              </div>
            </div>
            {cart.length > 0 ? (
              <Button variant="ghost" size="sm" className="h-8" onClick={clearCart}>
                {t("pos.clear")}
              </Button>
            ) : null}
          </div>

          {cart.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-paper-deep text-ink-soft/40">
                <ShoppingCart className="size-5" />
              </span>
              <p className="mt-3 text-xs font-medium text-ink-soft/60">{t("pos.emptyCart")}</p>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {cart.map((line) => (
                <div key={line.product.id} className="flex items-start gap-2.5 px-4 py-3">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-paper-deep text-ink-soft">
                    <CategoryGlyph category={line.product.category} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">{line.product.name}</p>
                    <p className="mt-0.5 text-[10px] text-ink-soft/50">
                      {formatCurrency(line.product.priceCents, currency, locale)} each
                    </p>
                    <div className="mt-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => changeQty(line.product.id, -1)}
                        className="grid size-6 place-items-center rounded-md border border-line text-ink-soft transition hover:bg-paper-soft"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="size-3" />
                      </button>
                      <span className="w-7 text-center text-[11px] font-semibold text-ink">{line.qty}</span>
                      <button
                        type="button"
                        onClick={() => changeQty(line.product.id, 1)}
                        className="grid size-6 place-items-center rounded-md border border-line text-ink-soft transition hover:bg-paper-soft"
                        aria-label="Increase quantity"
                      >
                        <Plus className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => changeQty(line.product.id, -line.qty)}
                        className="ms-1 grid size-6 place-items-center rounded-md text-ink-soft/45 transition hover:bg-clay/8 hover:text-clay"
                        aria-label={t("pos.remove")}
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs font-semibold text-ink">
                    {formatCurrency(line.product.priceCents * line.qty, currency, locale)}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3 border-t border-line p-4">
            <Field label={t("pos.customer")} hint={t("common.optional")}>
              <Select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
                <option value="">{t("pos.walkIn")}</option>
                {customersQuery.data?.customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.firstName} {customer.lastName} · {customer.ref}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label={t("common.notes")}>
              <Textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={2}
                placeholder="Allergies, delivery, special instructions…"
              />
            </Field>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-ink-soft">{t("pos.paymentMethod")}</p>
              <div className="grid grid-cols-3 gap-1.5">
                {paymentMethods.map((method) => (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => setPaymentMethod(method.id)}
                    className={
                      paymentMethod === method.id
                        ? "rounded-lg border border-pine/30 bg-pine/8 px-1.5 py-2 text-[9px] font-bold text-pine"
                        : "rounded-lg border border-line px-1.5 py-2 text-[9px] font-semibold text-ink-soft transition hover:bg-paper-soft"
                    }
                  >
                    {t(method.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl border border-line bg-paper/45 p-3 text-xs">
              <div className="flex justify-between text-ink-soft">
                <span>{t("pos.subtotal")}</span>
                <span>{formatCurrency(subtotalCents, currency, locale)}</span>
              </div>
              <div className="flex justify-between text-ink-soft">
                <span>{t("pos.tax")}</span>
                <span>{formatCurrency(taxCents, currency, locale)}</span>
              </div>
              <div className="flex justify-between border-t border-line pt-1.5 text-sm font-semibold text-ink">
                <span>{t("pos.total")}</span>
                <span>{formatCurrency(totalCents, currency, locale)}</span>
              </div>
            </div>

            <Button
              className="w-full"
              size="lg"
              loading={createOrder.isPending}
              disabled={cart.length === 0 || !canSell}
              onClick={charge}
            >
              {canSell ? `${t("pos.charge")} ${formatCurrency(totalCents, currency, locale)}` : "No permission to charge"}
            </Button>
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <CardHeader
            eyebrow={t("common.today")}
            title={t("pos.recent")}
            description={`${orders.length} ${t("pos.orders").toLowerCase()} · ${formatCurrency(
              orders.filter((order) => order.status === "paid").reduce((sum, order) => sum + order.totalCents, 0),
              currency,
              locale,
            )} collected`}
          />
          <input
            type="date"
            value={orderDate}
            onChange={(event) => setOrderDate(event.target.value)}
            className="h-9 rounded-xl border border-line bg-paper-soft/70 px-3 text-xs font-semibold text-ink outline-none"
          />
        </div>

        {ordersQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-12" />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<ReceiptText className="size-7" />}
              title={t("pos.noOrders")}
              description="Charge the first order to see it here."
            />
          </div>
        ) : (
          <div className="divide-y divide-line">
            <div className="hidden grid-cols-[100px_1fr_140px_120px_100px_24px] gap-3 border-b border-line bg-paper-deep/25 px-5 py-2 text-[9px] font-bold uppercase tracking-[0.13em] text-moss sm:grid">
              <span>{t("pos.orderNo")}</span>
              <span>{t("common.time")}</span>
              <span>{t("pos.paymentMethod")}</span>
              <span>{t("pos.total")}</span>
              <span>{t("common.status")}</span>
              <span />
            </div>
            {orders.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => setSelectedOrderId(order.id)}
                className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 text-start transition hover:bg-paper/55 sm:grid-cols-[100px_1fr_140px_120px_100px_24px] sm:px-5"
              >
                <span className="font-mono text-[10px] font-semibold text-ink">{order.orderNo}</span>
                <span className="hidden text-[11px] text-ink-soft sm:block">
                  {formatDateTime(order.createdAt, locale, timeZone)}
                </span>
                <span className="hidden text-[11px] capitalize text-ink-soft sm:block">
                  {t(`pos.${order.paymentMethod}`)}
                </span>
                <span className="text-xs font-semibold text-ink">
                  {formatCurrency(order.totalCents, currency, locale)}
                </span>
                <span className="hidden sm:block">
                  <OrderStatusBadge status={order.status} />
                </span>
              </button>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={selectedOrderId !== null}
        onClose={() => setSelectedOrderId(null)}
        title={orderQuery.data ? `${t("pos.receipt")} ${orderQuery.data.orderNo}` : t("pos.receipt")}
        description={
          orderQuery.data
            ? `${formatDateTime(orderQuery.data.createdAt, locale, timeZone)} · ${t(`pos.${orderQuery.data.paymentMethod}`)}`
            : undefined
        }
        size="md"
        footer={
          orderQuery.data ? (
            <>
              {canVoid && orderQuery.data.status === "paid" ? (
                <Button
                  variant="ghost"
                  className="me-auto text-clay hover:bg-clay/8 hover:text-clay"
                  loading={voidOrder.isPending}
                  onClick={() => {
                    if (!window.confirm(t("pos.voidConfirm"))) return;
                    voidOrder.mutate(orderQuery.data!.id);
                  }}
                >
                  {t("pos.voidOrder")}
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => setSelectedOrderId(null)}>
                {t("common.close")}
              </Button>
            </>
          ) : null
        }
      >
        {orderQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-24" />
          </div>
        ) : orderQuery.data ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-line bg-paper/45 p-3.5">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-xl bg-pine/8 text-pine">
                  <ReceiptText className="size-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-ink">{t("pos.cashier")}</p>
                  <p className="text-[10px] text-ink-soft/55">
                    {orderQuery.data.createdBy ? `#${orderQuery.data.createdBy.slice(0, 8)}` : "—"}
                  </p>
                </div>
              </div>
              <OrderStatusBadge status={orderQuery.data.status} />
            </div>

            <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {orderQuery.data.items?.map((item) => (
                <div key={item.id} className="flex items-center gap-3 bg-paper-soft/50 px-3 py-2.5">
                  <span className="w-6 text-center text-[10px] font-bold text-ink-soft/50">{item.qty}×</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">{item.name}</p>
                    <p className="text-[9px] text-ink-soft/50">
                      {formatCurrency(item.unitPriceCents, currency, locale)} each
                    </p>
                  </div>
                  <p className="text-xs font-semibold text-ink">
                    {formatCurrency(item.lineTotalCents, currency, locale)}
                  </p>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 rounded-xl border border-line bg-paper/45 p-3.5 text-xs">
              <div className="flex justify-between text-ink-soft">
                <span>{t("pos.subtotal")}</span>
                <span>{formatCurrency(orderQuery.data.subtotalCents, currency, locale)}</span>
              </div>
              <div className="flex justify-between text-ink-soft">
                <span>{t("pos.tax")}</span>
                <span>{formatCurrency(orderQuery.data.taxCents, currency, locale)}</span>
              </div>
              <div className="flex justify-between border-t border-line pt-2 text-sm font-semibold text-ink">
                <span>{t("pos.total")}</span>
                <span>{formatCurrency(orderQuery.data.totalCents, currency, locale)}</span>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function ProductCard({
  product,
  categoryLabel,
  currency,
  locale,
  inCart,
  onAdd,
}: {
  product: Product;
  categoryLabel: string;
  currency: string;
  locale: "en" | "ar";
  inCart: number;
  onAdd: () => void;
}) {
  const Icon = categoryIcons[product.category];
  const { t } = useLocale();

  return (
    <button
      type="button"
      onClick={onAdd}
      className="group relative flex flex-col rounded-2xl border border-line bg-paper-soft/50 p-3 text-start transition hover:-translate-y-0.5 hover:border-pine/25 hover:bg-paper-soft hover:shadow-soft"
    >
      {inCart > 0 ? (
        <span className="absolute end-2.5 top-2.5 grid size-5 place-items-center rounded-full bg-pine text-[9px] font-bold text-paper-soft">
          {inCart}
        </span>
      ) : null}
      <span className="grid size-9 place-items-center rounded-xl bg-paper-deep text-pine transition group-hover:bg-pine group-hover:text-brass-soft">
        <Icon className="size-4" />
      </span>
      <p className="mt-2.5 line-clamp-2 min-h-8 text-xs font-semibold leading-snug text-ink">
        {product.name}
      </p>
      <p className="mt-0.5 text-[9px] font-medium text-ink-soft/50">{categoryLabel}</p>
      <div className="mt-2 flex items-center justify-between">
        <p className="text-xs font-bold text-ink">{formatCurrency(product.priceCents, currency, locale)}</p>
        <span className="flex items-center gap-1 text-[9px] text-ink-soft/45">
          {product.stockQty !== null ? `${product.stockQty} ${t("pos.stock").toLowerCase()}` : "∞"}
        </span>
      </div>
    </button>
  );
}

function CategoryGlyph({ category }: { category: ProductCategory }) {
  const Icon = categoryIcons[category];
  return <Icon className="size-3.5" />;
}

function OrderStatusBadge({ status }: { status: PosOrder["status"] }) {
  const { t } = useLocale();
  const config = {
    paid: { tone: "moss" as const, dot: "bg-moss", label: t("pos.paid") },
    open: { tone: "brass" as const, dot: "bg-brass", label: t("pos.open") },
    void: { tone: "clay" as const, dot: "bg-clay", label: t("pos.void") },
    refunded: { tone: "neutral" as const, dot: "bg-ink/30", label: t("pos.refunded") },
  }[status];

  return (
    <Badge tone={config.tone} dot={config.dot}>
      {config.label}
    </Badge>
  );
}
