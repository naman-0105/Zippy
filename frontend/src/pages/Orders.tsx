import { useEffect, useState } from "react";
import type { IOrder } from "../types";
import { useNavigate } from "react-router-dom";
import { useSocket } from "../context/SocketContext";
import axios from "axios";
import { restaurantService } from "../main";
import { BiReceipt } from "react-icons/bi";

const ACTIVE_STATUSES = [
  "placed",
  "accepted",
  "preparing",
  "ready_for_rider",
  "rider_assigned",
  "picked_up",
  "delayed",
];

type OrderTab = "active" | "completed";

const Orders = () => {
  const [orders, setOrders] = useState<IOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<OrderTab>("active");
  const navigate = useNavigate();
  const { socket } = useSocket();

  const fetchOrders = async () => {
    try {
      const { data } = await axios.get(
        `${restaurantService}/api/order/myorder`
      );

      setOrders(data.orders || []);
    } catch (error) {
      console.log(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  useEffect(() => {
    if (!socket) return;

    const onOrderUpdate = () => {
      fetchOrders();
    };

    socket.on("order:update", onOrderUpdate);
    socket.on("order:rider_assigned", onOrderUpdate);

    return () => {
      socket.off("order:update", onOrderUpdate);
      socket.off("order:rider_assigned", onOrderUpdate);
    };
  }, [socket]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-stone-200 border-t-orange-600"></div>
        <p className="text-sm font-semibold tracking-wide text-stone-500">
          Loading orders...
        </p>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 text-center">
        <div className="w-full rounded-2xl border border-stone-200 bg-white px-6 py-10 shadow-xs">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-stone-100 text-stone-500">
            <BiReceipt className="h-6 w-6" />
          </div>
          <p className="text-lg font-bold text-stone-900">No orders yet</p>
          <p className="mt-1.5 text-sm text-stone-500">
            Looks like you haven&apos;t placed any orders yet.
          </p>
        </div>
      </div>
    );
  }

  const activeOrders = orders.filter((o) => ACTIVE_STATUSES.includes(o.status));
  const completedOrders = orders.filter((o) => o.status === "delivered");
  const cancelledOrders = orders.filter((o) => o.status === "cancelled");

  const visibleOrders =
    activeTab === "active" ? activeOrders : completedOrders;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl">
          My Orders
        </h1>

        <div
          role="tablist"
          aria-label="Order status tabs"
          className="inline-flex w-full rounded-xl border border-stone-200 bg-stone-100 p-1 sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "active"}
            onClick={() => setActiveTab("active")}
            className={`flex-1 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer transition sm:flex-none sm:text-sm ${
              activeTab === "active"
                ? "bg-white text-orange-600 shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            Active Orders ({activeOrders.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "completed"}
            onClick={() => setActiveTab("completed")}
            className={`flex-1 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer transition sm:flex-none sm:text-sm ${
              activeTab === "completed"
                ? "bg-white text-orange-600 shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            Completed Orders ({completedOrders.length})
          </button>
        </div>
      </div>

      {visibleOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-200 bg-stone-50/50 px-6 py-10 text-center">
          <p className="text-sm font-semibold text-stone-700">
            {activeTab === "active"
              ? "No active orders"
              : "No completed orders yet"}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {activeTab === "active"
              ? "Orders currently being prepared or delivered will appear here."
              : "Your delivered orders will appear here once completed."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {visibleOrders.map((order) => (
            <OrderRow
              key={order._id}
              order={order}
              onClick={() => navigate(`/order/${order._id}`)}
            />
          ))}
        </div>
      )}

      {cancelledOrders.length > 0 && (
        <section className="space-y-3 border-t border-stone-200 pt-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-stone-500">
            Cancelled Orders ({cancelledOrders.length})
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {cancelledOrders.map((order) => (
              <OrderRow
                key={order._id}
                order={order}
                onClick={() => navigate(`/order/${order._id}`)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default Orders;

const OrderRow = ({
  order,
  onClick,
}: {
  order: IOrder;
  onClick: () => void;
}) => {
  const statusBadgeClass = ACTIVE_STATUSES.includes(order.status)
    ? "bg-orange-50 text-orange-700"
    : order.status === "cancelled"
    ? "bg-red-50 text-red-600"
    : "bg-stone-100 text-stone-600";

  return (
    <div
      className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-xs transition-all duration-200 hover:border-orange-200 hover:bg-stone-50"
      onClick={onClick}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-stone-800 transition-colors group-hover:text-orange-600">
            Order #{order._id.slice(-6)}
          </p>
          <span
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${statusBadgeClass}`}
          >
            {order.status.replaceAll("_", " ")}
          </span>
        </div>

        <div className="mt-3 text-sm font-medium leading-relaxed text-stone-600 line-clamp-2">
          {order.items.map((item, i) => (
            <span key={i}>
              {item.name}{" "}
              <span className="text-stone-400">x {item.quauntity}</span>
              {i < order.items.length - 1 && ", "}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-4 text-sm">
        <span className="font-semibold text-stone-500">Total</span>
        <span className="text-base font-extrabold text-stone-900">
          ₹{order.totalAmount}
        </span>
      </div>
    </div>
  );
};
