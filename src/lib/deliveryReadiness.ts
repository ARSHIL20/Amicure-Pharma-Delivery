export const KNOWN_READINESS_STATES = [
  "PREPARING",
  "READY_FOR_PICKUP",
  "ON_HOLD",
  "DELAYED",
  "CANCELLED",
] as const;

export type KnownReadinessState = (typeof KNOWN_READINESS_STATES)[number];
export type ParsedReadinessState = KnownReadinessState | "UNKNOWN";

export interface DeliveryStop {
  stopIndex: number;
  storeName: string;
  pickupZone: string;
  pickupVerified: boolean;
}

export interface ActiveDelivery {
  deliveryId: string;
  orderId: string;
  state: string;
  readinessState?: unknown;
  readinessRevision?: number;
  packageCount?: number;
  handlingInstructions?: string | null;
  holdReasonCategory?: string | null;
  version: number;
  dropZone: string;
  dropInstructions: string | null;
  codAmountPaise: number;
  customerOtpLocked: boolean;
  stops?: DeliveryStop[];
}

export function parseReadinessState(value: unknown): ParsedReadinessState {
  if (typeof value === "string" && (KNOWN_READINESS_STATES as readonly string[]).includes(value)) {
    return value as KnownReadinessState;
  }
  return "UNKNOWN";
}

export function getReadinessBadge(state: ParsedReadinessState): { label: string; className: string } {
  switch (state) {
    case "READY_FOR_PICKUP":
      return { label: "READY FOR PICKUP", className: "badge-success" };
    case "ON_HOLD":
      return { label: "ON HOLD", className: "badge-danger" };
    case "CANCELLED":
      return { label: "CANCELLED", className: "badge-danger" };
    case "PREPARING":
      return { label: "PREPARING", className: "badge-rx" };
    case "DELAYED":
      return { label: "DELAYED", className: "badge-rx" };
    case "UNKNOWN":
    default:
      return { label: "Unknown readiness", className: "badge-danger" };
  }
}

export function getNextUnverifiedStop(stops: DeliveryStop[] | undefined | null): DeliveryStop | null {
  if (!Array.isArray(stops) || stops.length === 0) return null;
  const unverified = [...stops]
    .filter((s) => s && !s.pickupVerified)
    .sort((a, b) => a.stopIndex - b.stopIndex);
  return unverified[0] ?? null;
}

export function areAllStopsVerified(stops: DeliveryStop[] | undefined | null): boolean {
  if (!Array.isArray(stops) || stops.length === 0) return false;
  return stops.every((s) => Boolean(s?.pickupVerified));
}

export function isPickupAllowed(delivery: ActiveDelivery | null): boolean {
  if (!delivery) return false;
  if (delivery.state !== "AT_PHARMACY") return false;
  if (parseReadinessState(delivery.readinessState) !== "READY_FOR_PICKUP") return false;
  return getNextUnverifiedStop(delivery.stops) !== null;
}

export function isHandoverAllowed(delivery: ActiveDelivery | null): boolean {
  if (!delivery) return false;
  if (delivery.state !== "AT_CUSTOMER") return false;
  if (delivery.customerOtpLocked) return false;
  if (!areAllStopsVerified(delivery.stops)) return false;
  const readiness = parseReadinessState(delivery.readinessState);
  return readiness !== "ON_HOLD" && readiness !== "CANCELLED" && readiness !== "UNKNOWN";
}

export function validatePickupCode(
  raw: string
): { valid: true; code: string } | { valid: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed.length < 4 || trimmed.length > 12) {
    return { valid: false, error: "Pickup code must be between 4 and 12 characters." };
  }
  return { valid: true, code: trimmed };
}

export function validateCustomerOtp(
  raw: string
): { valid: true; otp: string } | { valid: false; error: string } {
  if (!/^\d{6}$/.test(raw)) {
    return { valid: false, error: "Customer OTP must be exactly 6 digits." };
  }
  return { valid: true, otp: raw };
}

export function shouldAcceptPolledDelivery(
  current: ActiveDelivery | null,
  incoming: ActiveDelivery | null
): boolean {
  if (!current || !incoming) return true;
  if (current.deliveryId !== incoming.deliveryId) return true;
  if (incoming.version < current.version) return false;
  if (
    incoming.version === current.version &&
    typeof incoming.readinessRevision === "number" &&
    typeof current.readinessRevision === "number" &&
    incoming.readinessRevision < current.readinessRevision
  ) {
    return false;
  }
  return true;
}
