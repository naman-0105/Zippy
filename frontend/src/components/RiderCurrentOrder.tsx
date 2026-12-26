import axios from "axios";
import { useState } from "react";
import type { IOrder, IRestaurant } from "../types";
import { riderService } from "../main";
import toast from "react-hot-toast";
import {
  BiCheckCircle,
  BiMapPin,
  BiPackage,
  BiPhone,
  BiShoppingBag,
  BiStore,
} from "react-icons/bi";

interface Props {
  order: IOrder;
  onStatusUpdate: () => void;
}

const RiderCurrentOrder = ({ order, onStatusUpdate }: Props) => {
  const [otp, setOtp] = useState("");
  const [cashCollected, setCashCollected] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [itemsExpanded, setItemsExpanded] = useState(false);

  const isAssigned = order.status === "rider_assigned";
  const isPickedUp = order.status === "picked_up";
  const isCod = order.paymentMethod === "cod";

  const restaurantObj =
    typeof order.restaurantId === "object" && order.restaurantId !== null
      ? (order.restaurantId as IRestaurant)
      : null;

  const restaurantAddress =
    restaurantObj?.autoLocation?.formattedAddress ||
    order.restaurantName ||
    "Restaurant Hub";

  const customerDropAddress =
    order.deliveryAddress?.fromattedAddress ||
    (order.deliveryAddress as any)?.formattedAddress ||
    "Customer Address";

  const updateStatus = async () => {
    if (updatingStatus || !isAssigned) return;
    try {
      setUpdatingStatus(true);
      await axios.put(
        `${riderService}/api/rider/order/update/${order._id}`,
        {}
      );

      toast.success("Order marked as picked up");
      onStatusUpdate();
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Failed to update status");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const verifyDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPickedUp) return;

    if (!otp || otp.trim().length !== 4) {
      toast.error("Please enter the 4-digit OTP");
      return;
    }

    if (isCod && !cashCollected) {
      toast.error("Please confirm cash collection first");
      return;
    }

    try {
      setVerifying(true);
      await axios.post(
        `${riderService}/api/rider/order/verify-delivery/${order._id}`,
        isCod ? { otp: otp.trim(), cashCollected: true } : { otp: otp.trim() }
      );

      toast.success("Delivery completed");
      setOtp("");
      setCashCollected(false);
      onStatusUpdate();
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Invalid delivery OTP");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-5 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            Order #{order._id.slice(-6).toUpperCase()}
          </p>
          <h3 className="text-base font-bold text-stone-900">
            {isAssigned
              ? "Head to restaurant for pickup"
              : "Deliver order to customer"}
          </h3>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            isAssigned
              ? "bg-amber-50 text-amber-700"
              : "bg-orange-50 text-orange-700"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isAssigned ? "bg-amber-500" : "bg-orange-600"
            }`}
          />
          {isAssigned ? "Pickup Required" : "Picked Up"}
        </span>
      </div>

      <div className="divide-y divide-stone-100 px-5 py-4 text-xs">
        <div className="flex items-start justify-between gap-3 pb-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-stone-600">
              <BiStore className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Pickup
              </p>
              <p className="text-sm font-bold text-stone-900">
                {order.restaurantName}
              </p>
              <p className="mt-0.5 text-stone-500 leading-relaxed">
                {restaurantAddress}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {restaurantObj?.phone && (
              <a
                href={`tel:${restaurantObj.phone}`}
                aria-label="Call restaurant"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 hover:text-orange-600 transition"
              >
                <BiPhone className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>

        <div className="flex items-start justify-between gap-3 pt-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
              <BiMapPin className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Drop-off
              </p>
              <p className="text-sm font-bold text-stone-900">
                Customer Address
              </p>
              <p className="mt-0.5 text-stone-500 leading-relaxed">
                {customerDropAddress}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {order.deliveryAddress?.mobile && (
              <a
                href={`tel:${order.deliveryAddress.mobile}`}
                aria-label="Call customer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 hover:text-orange-600 transition"
              >
                <BiPhone className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-stone-100 bg-stone-50/50 px-5 py-4 space-y-3">
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between ${
            isCod
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <span>
            {isCod ? "Cash on Delivery · Collect from customer" : "Online Payment · Already Paid"}
          </span>
          {isCod && (
            <span className="text-sm font-extrabold">₹{order.totalAmount}</span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
          <div className="rounded-lg border border-stone-200 bg-white px-3 py-2">
            <span className="text-[11px] text-stone-400">Your Payout</span>
            <p className="text-sm font-bold text-stone-900">
              ₹{order.riderAmount}
            </p>
          </div>
          <div className="rounded-lg border border-stone-200 bg-white px-3 py-2">
            <span className="text-[11px] text-stone-400">Order Total</span>
            <p className="text-sm font-bold text-stone-900">
              ₹{order.totalAmount}
            </p>
          </div>
          {typeof order.deliveryDistanceKm === "number" && (
            <div className="rounded-lg border border-stone-200 bg-white px-3 py-2">
              <span className="text-[11px] text-stone-400">Delivery Dist.</span>
              <p className="text-sm font-bold text-stone-900">
                {order.deliveryDistanceKm} km
              </p>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-stone-200 bg-white px-3 py-2.5">
          <button
            type="button"
            onClick={() => setItemsExpanded(!itemsExpanded)}
            className="flex w-full items-center justify-between text-xs font-semibold text-stone-700"
          >
            <span className="inline-flex items-center gap-1.5">
              <BiShoppingBag className="h-4 w-4 text-stone-400" />
              Items ({order.items?.length || 0})
            </span>
            <span className="text-[11px] text-stone-500">
              {itemsExpanded ? "Hide" : "Show"}
            </span>
          </button>

          {itemsExpanded && order.items && order.items.length > 0 && (
            <div className="mt-2.5 space-y-1.5 border-t border-stone-100 pt-2 text-xs text-stone-600">
              {order.items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between">
                  <span>
                    {item.quauntity}x {item.name}
                  </span>
                  <span className="font-semibold text-stone-800">
                    ₹{item.price * item.quauntity}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-stone-100 bg-white px-5 py-4">
        {isAssigned && (
          <button
            type="button"
            onClick={updateStatus}
            disabled={updatingStatus}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-50"
          >
            <BiPackage className="h-4 w-4" />
            {updatingStatus ? "Updating..." : "Mark as Picked Up"}
          </button>
        )}

        {isPickedUp && (
          <form onSubmit={verifyDelivery} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Customer 4-Digit Delivery OTP
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="Enter 4-digit OTP"
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-center text-base font-bold tracking-widest text-stone-900 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-100"
              />
            </div>

            {isCod && (
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                <input
                  type="checkbox"
                  checked={cashCollected}
                  onChange={(e) => setCashCollected(e.target.checked)}
                  className="h-4 w-4 rounded border-amber-300 text-orange-600 focus:ring-orange-500"
                />
                <span>
                  I have collected ₹{order.totalAmount} cash from the customer
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={verifying || otp.length !== 4 || (isCod && !cashCollected)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <BiCheckCircle className="h-4 w-4" />
              {verifying ? "Verifying..." : "Verify & Complete Delivery"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default RiderCurrentOrder;
