export type UserRole =
  | "owner"
  | "manager"
  | "assistant"
  | "booking_agent"
  | "starter"
  | "viewer"
  | "limited_viewer";

export type BookingStatus = "confirmed" | "checked_in" | "cancelled" | "no_show";
export type PlayerType = "member" | "public" | "guest" | "junior" | "senior";
export type PaymentMethod =
  | "card"
  | "cash"
  | "apple_pay"
  | "stc_pay"
  | "bank_transfer"
  | "house_account";
export type ProductCategory =
  | "green_fee"
  | "cart"
  | "retail"
  | "fnb"
  | "service"
  | "membership";
export type SlotStatus = "open" | "blocked" | "event" | "frozen";

export type TenantBrand = {
  primary?: string;
  accent?: string;
  surface?: string;
  logoUrl?: string;
};

export type TenantSettings = {
  vatRateBps?: number;
  bookingWindowDays?: number;
  requirePayment?: boolean;
  enable3d?: boolean;
};

export type Tenant = {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  locale: string;
  brand: TenantBrand;
  settings?: TenantSettings;
  status?: "active" | "suspended";
  createdAt?: string;
  updatedAt?: string;
};

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl?: string | null;
};

export type Session = {
  tenant: Tenant;
  user: SessionUser;
};

export type Course = {
  id: string;
  tenantId: string;
  name: string;
  holes: number;
  par: number | null;
  onlineBookingEnabled: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type TeeBooking = {
  id: string;
  ref: string;
  status: BookingStatus;
  totalCents: number;
  notes: string | null;
  customerName: string | null;
  players: {
    id: string;
    firstName: string;
    lastName: string;
    playerType: PlayerType;
    checkedInAt: string | null;
  }[];
};

export type TeeSlot = {
  id: string;
  courseId: string;
  courseName: string;
  playDate: string;
  startTime: string;
  capacity: number;
  status: SlotStatus;
  priceCents: number;
  notes: string | null;
  booking: TeeBooking | null;
};

export type TeeSheet = {
  date: string;
  courses: Course[];
  slots: TeeSlot[];
  stats: {
    slots: number;
    openSlots: number;
    bookedPlayers: number;
    revenueCents: number;
    occupancyPct: number;
  };
};

export type BookingListRow = {
  id: string;
  ref: string;
  status: BookingStatus;
  source: string;
  totalCents: number;
  createdAt: string;
  playDate: string;
  startTime: string;
  courseName: string;
  customerName: string;
  playerCount: number;
};

export type BookingDetail = {
  id: string;
  ref: string;
  status: BookingStatus;
  source: string;
  notes: string | null;
  totalCents: number;
  createdAt: string;
  slotId: string;
  playDate: string;
  startTime: string;
  capacity: number;
  courseId: string;
  courseName: string;
  customerId: string | null;
  customerFirst: string | null;
  customerLast: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  players: {
    id: string;
    firstName: string;
    lastName: string;
    playerType: PlayerType;
    greenFeeCents: number;
    cartFeeCents: number;
    checkedInAt: string | null;
    createdAt: string;
  }[];
};

export type CustomerRow = {
  id: string;
  ref: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  memberNo: string | null;
  tags: string[];
  marketingConsent: boolean;
  archivedAt: string | null;
  createdAt: string;
  rounds: number;
  lifetimeCents: number;
};

export type CustomerDetail = CustomerRow & {
  notes: string | null;
  updatedAt: string;
  history: {
    id: string;
    ref: string;
    status: BookingStatus;
    totalCents: number;
    playDate: string;
    startTime: string;
  }[];
};

export type Product = {
  id: string;
  tenantId: string;
  sku: string;
  name: string;
  category: ProductCategory;
  priceCents: number;
  taxRateBps: number;
  stockQty: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PosOrder = {
  id: string;
  tenantId: string;
  bookingId: string | null;
  customerId: string | null;
  orderNo: string;
  status: "open" | "paid" | "void" | "refunded";
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  paymentMethod: PaymentMethod;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  items?: {
    id: string;
    name: string;
    qty: number;
    unitPriceCents: number;
    taxRateBps: number;
    lineTotalCents: number;
  }[];
};

export type Analytics = {
  range: { from: string; to: string };
  revenue: {
    posCents: number;
    taxCents: number;
    collectedCents: number;
    bookingCents: number;
    totalCents: number;
  };
  operations: {
    orders: number;
    bookings: number;
    players: number;
    slots: number;
    bookedSlots: number;
    occupancyPct: number;
  };
  dailyRevenue: { date: string; revenueCents: number; orders: number }[];
  dailyRounds: { date: string; players: number }[];
  topProducts: { name: string; qty: number; revenueCents: number }[];
  paymentMix: { method: PaymentMethod; totalCents: number; orders: number }[];
};

export type TrialBalance = {
  accounts: {
    code: string;
    name: string;
    type: string;
    normalBalance: "debit" | "credit";
    debitCents: number;
    creditCents: number;
    balanceCents: number;
  }[];
  totals: { debitCents: number; creditCents: number };
};

export type Bootstrap = {
  date: string;
  tenant: Tenant | null;
  user: SessionUser | null;
  courses: Course[];
  metrics: {
    todayBookings: number;
    todayRevenueCents: number;
    yesterdayBookings: number;
    yesterdayRevenueCents: number;
    customers: number;
    newCustomers7d: number;
    todaySlots: number;
    todayBookedSlots: number;
    yesterdaySlots: number;
    yesterdayBookedSlots: number;
    products: number;
  };
  recentBookings: {
    id: string;
    ref: string;
    status: BookingStatus;
    totalCents: number;
    createdAt: string;
    playDate: string;
    startTime: string;
    customerFirst: string | null;
    customerLast: string | null;
  }[];
};

export type TeamMember = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  status: "active" | "invited" | "disabled";
  phone: string | null;
  lastLoginAt: string | null;
  createdAt: string;
};

export type CustomField = {
  id: string;
  tenantId: string;
  entity: "customer" | "booking" | "course";
  key: string;
  label: string;
  fieldType: "text" | "number" | "date" | "select" | "boolean";
  options: string[];
  required: boolean;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type Workflow = {
  id: string;
  tenantId: string;
  name: string;
  trigger: string;
  conditions: Record<string, unknown>[];
  actions: Record<string, unknown>[];
  active: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type WorkspaceLayout = {
  id: string;
  tenantId: string;
  userId: string | null;
  name: string;
  isDefault: boolean;
  layout: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type AuditEntry = {
  id: number;
  tenantId: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
};

export type ApiErrorBody = {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
  errors?: { message?: string; detail?: string }[];
};
