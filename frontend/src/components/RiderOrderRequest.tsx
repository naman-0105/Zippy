import { useEffect, useState } from "react";
import { riderService } from "../main";
import axios from "axios";
import toast from "react-hot-toast";
import {
  BiCheck,
  BiMapPin,
  BiShoppingBag,
  BiStore,
  BiTime,
  BiX,
} from "react-icons/bi";

export interface IncomingOffer {
  orderId: string;
  restaurantId?: string;
  offerExpiresAt?: string;
  restaurantName?: string;
  restaurantAddress?: string;
  deliveryArea?: string;
  riderAmount?: number;
  deliveryDistanceKm?: number;
  itemCount?: number;
  paymentMethod?: "razorpay" | "cod";
  codAmount?: number;
  pickupDistanceKm?: number;
  pickupDurationMin?: number;
}

interface Props {
  offer: IncomingOffer;
  onAccepted: () => void;
  onDeclined: () => void;
}

const getInitialSeconds = (offerExpiresAt?: string) => {
  if (!offerExpiresAt) return 20;
  const remaining = Math.ceil((new Date(offerExpiresAt).getTime() - Date.now()) / 1000);
  return Math.max(1, Math.min(20, remaining));
};

const RiderOrderRequest = ({ offer, onAccepted, onDeclined }: Props) => {
  const { orderId } = offer;
  const [accepting, setAccepting] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    getInitialSeconds(offer.offerExpiresAt)
  );

  useEffect(() => {
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onDeclined();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [onDeclined]);

  const acceptOrder = async () => {
    if (accepting || rejecting) return;
    try {
      setAccepting(true);
      await axios.post(`${riderService}/api/rider/accept/${orderId}`, {});

      toast.success("Delivery offer accepted");
      onAccepted();
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Failed to accept order");
      onDeclined();
    } finally {
      setAccepting(false);
    }
  };

  const rejectOrder = async () => {
    if (accepting || rejecting) return;
    try {
      setRejecting(true);
      await axios.post(`${riderService}/api/rider/reject/${orderId}`, {});

      toast("Offer declined");
      onDeclined();
    } catch {
      onDeclined();
    } finally {
      setRejecting(false);
    }
  };

  const progressPercent = (secondsLeft / 20) * 100;
  const isCod = offer.paymentMethod === "cod";

  return (
    <div className="relative overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
      <div className="h-1 w-full bg-stone-100">
        <div
          className="h-full bg-orange-600 transition-all duration-1000"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Your Earnings
            </p>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <span className="text-xl font-extrabold text-stone-900">
                {offer.riderAmount !== undefined ? `₹${offer.riderAmount}` : "—"}
              </span>
              {offer.deliveryDistanceKm !== undefined && (
                <span className="text-xs font-medium text-stone-600">
                  · Est. distance: {offer.deliveryDistanceKm} km
                </span>
              )}
            </div>
            {offer.pickupDistanceKm !== undefined && (
              <p className="mt-0.5 text-[11px] text-stone-400">
                {offer.pickupDistanceKm} km to pickup
                {offer.pickupDurationMin ? ` (~${offer.pickupDurationMin} min)` : ""}
              </p>
            )}
          </div>

          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-700 tabular-nums">
            <BiTime className="h-3.5 w-3.5 text-orange-600" />
            {secondsLeft}s
          </span>
        </div>

        <div className="space-y-2.5 border-y border-stone-100 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-stone-600">
              <BiStore className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Pickup
              </p>
              <p className="font-bold text-stone-900 text-sm truncate">
                {offer.restaurantName || `Order #${orderId.slice(-6).toUpperCase()}`}
              </p>
              {offer.restaurantAddress && (
                <p className="mt-0.5 text-stone-500 line-clamp-1">
                  {offer.restaurantAddress}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
              <BiMapPin className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Delivery Area
              </p>
              <p className="font-semibold text-stone-800 text-xs line-clamp-1">
                {offer.deliveryArea || "Shown after acceptance"}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {offer.itemCount !== undefined && offer.itemCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-2.5 py-1 font-semibold text-stone-700">
              <BiShoppingBag className="h-3.5 w-3.5 text-stone-500" />
              {offer.itemCount} {offer.itemCount === 1 ? "item" : "items"}
            </span>
          )}

          {offer.paymentMethod && (
            <span
              className={`rounded-md px-2.5 py-1 font-semibold ${
                isCod
                  ? "bg-amber-50 text-amber-800 border border-amber-200"
                  : "bg-emerald-50 text-emerald-700 border border-emerald-200"
              }`}
            >
              {isCod
                ? `COD${offer.codAmount !== undefined ? ` · Collect ₹${offer.codAmount}` : ""}`
                : "Online · Paid"}
            </span>
          )}

          <span className="ml-auto font-mono text-[11px] text-stone-400">
            #{orderId.slice(-6).toUpperCase()}
          </span>
        </div>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            disabled={accepting || rejecting}
            onClick={rejectOrder}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white py-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50 transition"
          >
            <BiX className="h-4 w-4" />
            {rejecting ? "Rejecting..." : "Reject"}
          </button>

          <button
            type="button"
            disabled={accepting || rejecting}
            onClick={acceptOrder}
            className="flex-[2] inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-orange-700 disabled:opacity-50 transition"
          >
            <BiCheck className="h-4 w-4" />
            {accepting ? "Accepting..." : "Accept Delivery"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default RiderOrderRequest;
