import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, KeyRound, Lock, MapPin, PackageCheck, RefreshCw, Store } from "lucide-react";
import { apiRequest, ApiError } from "../lib/api";
import {
  type ActiveDelivery,
  getNextUnverifiedStop,
  getReadinessBadge,
  isHandoverAllowed,
  isPickupAllowed,
  parseReadinessState,
  shouldAcceptPolledDelivery,
  validateCustomerOtp,
  validatePickupCode,
} from "../lib/deliveryReadiness";
import { useAuthStore } from "../store/auth.store";

const POLL_INTERVAL_MS = 8000;

export const DeliveriesPage: React.FC = () => {
  const rider = useAuthStore((s) => s.rider);
  const [loading, setLoading] = useState(true);
  const [delivery, setDelivery] = useState<ActiveDelivery | null>(null);
  const [v4Tasks, setV4Tasks] = useState<
    Array<{
      taskId: string;
      taskType: "NGO_PICKUP" | "LAB_COURIER";
      opaqueRef: string;
      state: string;
      revision: number;
      zone: string;
      windowLabel: string;
      packageCount: number;
      handlingCode: string;
    }>
  >([]);
  const [pickupCode, setPickupCode] = useState("");
  const [customerOtp, setCustomerOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const inFlightMutationRef = useRef(false);
  const inFlightRefreshRef = useRef(false);
  const refreshSeqRef = useRef(0);
  const deliveryRef = useRef<ActiveDelivery | null>(null);
  deliveryRef.current = delivery;

  const loadDelivery = useCallback(async (options?: { silent?: boolean }) => {
    if (rider?.status !== "approved") {
      setLoading(false);
      return;
    }
    if (inFlightRefreshRef.current || inFlightMutationRef.current) {
      return;
    }
    inFlightRefreshRef.current = true;
    const seq = ++refreshSeqRef.current;

    if (!options?.silent && !deliveryRef.current) {
      setLoading(true);
    }

    try {
      const [delRes, v4Res] = await Promise.all([
        apiRequest<{ active: ActiveDelivery | null }>("/deliveries"),
        apiRequest<{ tasks: typeof v4Tasks }>("/v4/tasks").catch(() => ({ tasks: [] })),
      ]);

      if (seq !== refreshSeqRef.current || inFlightMutationRef.current) {
        return;
      }

      setDelivery((prev) => {
        if (!shouldAcceptPolledDelivery(prev, delRes.active)) {
          return prev;
        }
        return delRes.active;
      });
      setV4Tasks(v4Res.tasks ?? []);
      setError(null);
      setRefreshError(null);
    } catch (err) {
      if (seq !== refreshSeqRef.current) return;
      const msg = err instanceof ApiError ? err.message : "Unable to load deliveries.";
      if (deliveryRef.current) {
        setRefreshError(msg);
      } else {
        setError(msg);
      }
    } finally {
      inFlightRefreshRef.current = false;
      setLoading(false);
    }
  }, [rider?.status]);

  useEffect(() => {
    if (rider?.status === "approved") {
      void loadDelivery();
    } else {
      setDelivery(null);
      setLoading(false);
    }
  }, [rider?.status, loadDelivery]);

  useEffect(() => {
    if (rider?.status !== "approved" || !delivery) return;

    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void loadDelivery({ silent: true });
      }
    }, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (!document.hidden) {
        void loadDelivery({ silent: true });
      }
    };
    const handleFocus = () => {
      void loadDelivery({ silent: true });
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
    };
  }, [rider?.status, delivery?.deliveryId, loadDelivery]);

  const handleTransition = async (nextState: string) => {
    if (!delivery || inFlightMutationRef.current) return;
    inFlightMutationRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiRequest<ActiveDelivery>(
        `/deliveries/${delivery.deliveryId}/transition`,
        {
          method: "POST",
          body: JSON.stringify({ state: nextState, version: delivery.version }),
        }
      );
      setDelivery(updated);
      setRefreshError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Transition failed.");
    } finally {
      inFlightMutationRef.current = false;
      setBusy(false);
    }
  };

  const handlePickupVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightMutationRef.current) return;
    if (!isPickupAllowed(delivery)) {
      setError("Pickup is not allowed in the current readiness or delivery state.");
      return;
    }
    const nextStop = getNextUnverifiedStop(delivery?.stops);
    if (!delivery || !nextStop) return;

    const validation = validatePickupCode(pickupCode);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    inFlightMutationRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiRequest<ActiveDelivery>(
        `/deliveries/${delivery.deliveryId}/pickup-verify`,
        {
          method: "POST",
          body: JSON.stringify({ stopIndex: nextStop.stopIndex, code: validation.code }),
        }
      );
      setDelivery(updated);
      setPickupCode("");
      setRefreshError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Invalid pickup code.");
    } finally {
      inFlightMutationRef.current = false;
      setBusy(false);
    }
  };

  const handleDeliverOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightMutationRef.current) return;
    if (!delivery || !isHandoverAllowed(delivery)) {
      setError("Handover is blocked until all pickups are verified and readiness is valid.");
      return;
    }

    const validation = validateCustomerOtp(customerOtp);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    inFlightMutationRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/deliveries/${delivery.deliveryId}/deliver`, {
        method: "POST",
        body: JSON.stringify({ otp: validation.otp }),
      });
      setDelivery(null);
      setCustomerOtp("");
      setRefreshError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Invalid customer OTP.");
    } finally {
      inFlightMutationRef.current = false;
      setBusy(false);
    }
  };

  if (rider?.status !== "approved") {
    return (
      <div className="card p-6 text-center space-y-3 animate-fade-in">
        <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-lg font-bold">Deliveries Locked</h1>
        <p className="text-sm text-muted-foreground">
          Only approved Delivery Partners can access active delivery assignments.
        </p>
      </div>
    );
  }

  const readiness = delivery ? parseReadinessState(delivery.readinessState) : "UNKNOWN";
  const readinessBadge = getReadinessBadge(readiness);
  const stops = Array.isArray(delivery?.stops) ? delivery.stops : [];
  const pickupAllowed = isPickupAllowed(delivery);
  const handoverAllowed = isHandoverAllowed(delivery);

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Assigned Deliveries</h1>
        <button
          type="button"
          onClick={() => void loadDelivery({ silent: true })}
          disabled={busy}
          className="btn-secondary inline-flex items-center gap-1.5 text-xs px-3 py-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {busy && (
        <div role="status" className="card p-3 border-info/30 bg-info/10 text-xs text-info font-medium">
          Awaiting server confirmation...
        </div>
      )}

      {error && (
        <div role="alert" className="card p-3 border-danger/30 bg-danger/10 text-xs text-danger">
          {error}
        </div>
      )}

      {refreshError && (
        <div role="alert" className="card p-3 border-warning/30 bg-warning/10 text-xs text-warning flex items-center justify-between gap-2">
          <span>Readiness refresh failed: {refreshError}</span>
          <button
            type="button"
            onClick={() => void loadDelivery({ silent: true })}
            className="underline font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {v4Tasks.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
            Delegated Logistics Tasks
          </h2>
          {v4Tasks.map((task) => (
            <div key={task.taskId} className="card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-muted-foreground">{task.opaqueRef}</span>
                <span className="badge-info">{String(task.state ?? "").replace(/_/g, " ")}</span>
              </div>
              <div className="text-sm font-semibold">
                {task.taskType === "NGO_PICKUP" ? "NGO Sealed Pickup" : "Lab Sealed Courier"} ·{" "}
                {task.packageCount} pkg
              </div>
              <div className="text-xs text-muted-foreground">
                Zone {task.zone} · {task.windowLabel} · Handling: {task.handlingCode}
              </div>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="card p-6 text-center text-sm text-muted-foreground">Loading...</div>
      ) : !delivery ? (
        <div className="card p-6 text-center space-y-3">
          <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
            <PackageCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold">No active deliveries</h2>
          <p className="text-xs text-muted-foreground">
            Go online on your Dashboard to receive delivery offers.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-muted-foreground">
                Order #{(delivery.orderId ?? "").slice(0, 10)} · {delivery.packageCount ?? 1} pkg
              </span>
              <span className={readinessBadge.className}>{readinessBadge.label}</span>
            </div>
            {delivery.handlingInstructions && (
              <div className="text-xs text-muted-foreground">
                Handling: {delivery.handlingInstructions}
              </div>
            )}
            {readiness === "UNKNOWN" && (
              <div role="alert" className="rounded-button bg-danger/15 border border-danger/30 px-3 py-2 text-xs text-danger font-medium flex items-center justify-between gap-2">
                <span>Unknown readiness state. Pickup and handover are blocked until refreshed.</span>
                <button
                  type="button"
                  onClick={() => void loadDelivery({ silent: true })}
                  className="underline font-semibold"
                >
                  Retry
                </button>
              </div>
            )}
            {(readiness === "PREPARING" || readiness === "ON_HOLD" || readiness === "DELAYED" || readiness === "CANCELLED") && (
              <div role="alert" className="rounded-button bg-warning/15 border border-warning/30 px-3 py-2 text-xs text-warning font-medium">
                {delivery.state === "PICKED_UP" || delivery.state === "OUT_FOR_DELIVERY" || delivery.state === "AT_CUSTOMER"
                  ? "Delivery is on hold or cancelled. Contact dispatch support or return package to pharmacy."
                  : "Pharmacy preparation is pending or held; pickup is blocked."}
              </div>
            )}
            <div className="text-sm font-mono tabular-nums">
              {delivery.codAmountPaise > 0
                ? `COD Due: ₹${(delivery.codAmountPaise / 100).toFixed(2)}`
                : "Prepaid Order"}
            </div>
          </div>

          <div className="card p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Store className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Stage A — Pharmacy Pickup</span>
            </div>
            {stops.map((s) => (
              <div key={s.stopIndex} className="text-xs text-muted-foreground flex justify-between">
                <span>
                  {s.storeName} ({s.pickupZone})
                </span>
                {s.pickupVerified && (
                  <span className="text-primary font-semibold inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Verified
                  </span>
                )}
              </div>
            ))}

            {delivery.state === "ASSIGNED" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleTransition("TRAVELLING_TO_PHARMACY")}
                className="btn-primary w-full min-h-[48px]"
              >
                Start Trip to Pharmacy
              </button>
            )}

            {delivery.state === "TRAVELLING_TO_PHARMACY" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleTransition("AT_PHARMACY")}
                className="btn-primary w-full min-h-[48px]"
              >
                Arrived at Pharmacy
              </button>
            )}

            {pickupAllowed && (
              <form onSubmit={handlePickupVerify} className="space-y-3 pt-1">
                <input
                  type="text"
                  value={pickupCode}
                  onChange={(e) => setPickupCode(e.target.value)}
                  placeholder="Enter pharmacy pickup code (4-12 chars)"
                  minLength={4}
                  maxLength={12}
                  className="input-base font-mono"
                  required
                />
                <button type="submit" disabled={busy} className="btn-primary w-full min-h-[48px]">
                  Verify Pickup Code
                </button>
              </form>
            )}
          </div>

          <div className="card p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Stage B — Customer Drop ({delivery.dropZone})</span>
            </div>
            {delivery.dropInstructions && (
              <p className="text-xs text-muted-foreground">{delivery.dropInstructions}</p>
            )}

            {delivery.state === "PICKED_UP" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleTransition("OUT_FOR_DELIVERY")}
                className="btn-primary w-full min-h-[48px]"
              >
                Confirm Out for Delivery
              </button>
            )}

            {delivery.state === "OUT_FOR_DELIVERY" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleTransition("AT_CUSTOMER")}
                className="btn-primary w-full min-h-[48px]"
              >
                Arrived at Customer
              </button>
            )}

            {delivery.state === "AT_CUSTOMER" && (
              <form onSubmit={handleDeliverOtp} className="space-y-3 pt-1">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Enter 6-digit customer handover OTP</span>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={customerOtp}
                  onChange={(e) => setCustomerOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="6-digit OTP"
                  className="input-base font-mono text-center text-lg tracking-widest"
                  required
                />
                <button
                  type="submit"
                  disabled={busy || !handoverAllowed}
                  className="btn-primary w-full min-h-[48px]"
                >
                  Complete Delivery
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
