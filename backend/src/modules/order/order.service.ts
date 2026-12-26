import mongoose, { ClientSession } from "mongoose";
import Order, { IOrder } from "./order.model.js";
import Cart from "../restaurant/cart.model.js";
import Restaurant from "../restaurant/restaurant.model.js";
import { emitToRestaurant, emitToUser } from "../../realtime/socket.js";

export interface OrderReadyPayload {
  orderId: string;
  restaurantId: string;
  location: {
    type: "Point";
    coordinates: [number, number];
    formattedAddress?: string;
  };
}

type OrderReadyHandler = (payload: OrderReadyPayload) => Promise<void>;

let orderReadyHandler: OrderReadyHandler | null = null;

export const registerOrderReadyHandler = (handler: OrderReadyHandler): void => {
  orderReadyHandler = handler;
};

export const notifyOrderReadyForRider = async (
  payload: OrderReadyPayload
): Promise<void> => {
  if (!orderReadyHandler) {
    console.warn(
      `No order-ready handler registered yet; skipping rider matching for order ${payload.orderId}`
    );
    return;
  }

  await orderReadyHandler(payload);
};

export const buildVisibleOrdersFilter = () => ({
  $or: [
    { paymentStatus: "paid" as const },
    { paymentMethod: "cod" as const },
  ],
});

export const clearPurchasedItemsFromCart = async (
  userId: string,
  items: Array<{ itemId: string; quauntity: number }>,
  session?: ClientSession
): Promise<void> => {
  for (const item of items) {
    const userObjectId = mongoose.Types.ObjectId.isValid(userId)
      ? new mongoose.Types.ObjectId(userId)
      : userId;
    const itemObjectId = mongoose.Types.ObjectId.isValid(item.itemId)
      ? new mongoose.Types.ObjectId(item.itemId)
      : item.itemId;

    const findQuery = Cart.findOne({
      $or: [
        { userId: userObjectId, itemId: itemObjectId },
        { userId, itemId: item.itemId },
      ],
    });
    if (session) findQuery.session(session);

    const cartItem = await findQuery;

    if (cartItem) {
      if (cartItem.quauntity <= item.quauntity) {
        const delQuery = Cart.deleteOne({ _id: cartItem._id });
        if (session) delQuery.session(session);
        await delQuery;
      } else {
        cartItem.quauntity -= item.quauntity;
        await cartItem.save(session ? { session } : undefined);
      }
    }
  }
};

export const emitOrderNew = (order: Pick<IOrder, "_id" | "restaurantId">) => {
  emitToRestaurant(order.restaurantId, "order:new", {
    orderId: order._id,
  });
};

export const emitOrderAssigned = (order: IOrder) => {
  emitToUser(order.userId, "order:rider_assigned", order);
  emitToRestaurant(order.restaurantId, "order:rider_assigned", order);
};

export const emitOrderDelivered = (order: IOrder) => {
  emitToRestaurant(order.restaurantId, "order:rider_assigned", order);
  emitToUser(order.userId, "order:rider_assigned", order);
  emitToUser(order.userId, "order:update", {
    orderId: order._id,
    status: order.status,
  });
};

export const getOrderForPayment = async (orderId: string) => {
  const order = await Order.findById(orderId);

  if (!order) {
    return { ok: false as const, status: 404, message: "Order not found" };
  }

  if (order.paymentMethod === "cod") {
    return {
      ok: false as const,
      status: 400,
      message: "Razorpay payment is not available for COD orders",
    };
  }

  if (order.paymentStatus !== "pending") {
    return { ok: false as const, status: 400, message: "Order already paid" };
  }

  return {
    ok: true as const,
    data: {
      orderId: order._id,
      userId: order.userId,
      amount: order.totalAmount,
      currency: "INR",
      razorpayOrderId: order.razorpayOrderId || null,
    },
  };
};

export const getOrderMetaForPaymentVerification = async (orderId: string) => {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    return null;
  }

  return Order.findById(orderId)
    .select("userId paymentMethod paymentStatus razorpayOrderId")
    .lean();
};

export const storeRazorpayOrderId = async (
  orderId: string,
  razorpayOrderId: string
) => {
  return Order.findByIdAndUpdate(orderId, { razorpayOrderId }, { new: true });
};

export const markOrderAsPaidAndClearCart = async (
  orderId: string,
  session?: ClientSession
) => {
  const existingQuery = Order.findById(orderId);
  if (session) existingQuery.session(session);
  const existingOrder = await existingQuery;

  if (!existingOrder) {
    return {
      success: false,
      notFound: true,
      alreadyPaid: false,
      isCod: false,
      order: null,
    };
  }

  if (existingOrder.paymentMethod === "cod") {
    return {
      success: false,
      notFound: false,
      alreadyPaid: false,
      isCod: true,
      order: existingOrder,
    };
  }

  if (existingOrder.paymentStatus === "paid") {
    return {
      success: true,
      notFound: false,
      alreadyPaid: true,
      isCod: false,
      order: existingOrder,
    };
  }

  const order = await Order.findOneAndUpdate(
    {
      _id: orderId,
      paymentStatus: { $ne: "paid" },
      paymentMethod: { $ne: "cod" },
    },
    {
      $set: {
        paymentStatus: "paid",
        status: "placed",
      },
      $unset: {
        expiresAt: 1,
      },
    },
    {
      new: true,
      ...(session ? { session } : {}),
    }
  );

  if (!order) {
    const updatedQuery = Order.findById(orderId);
    if (session) updatedQuery.session(session);
    const updated = await updatedQuery;
    return {
      success: true,
      notFound: false,
      alreadyPaid: true,
      isCod: false,
      order: updated,
    };
  }

  if (order.items && order.items.length > 0) {
    await clearPurchasedItemsFromCart(order.userId, order.items, session);
  }

  if (!session) {
    emitOrderNew(order);
  }

  return {
    success: true,
    notFound: false,
    alreadyPaid: false,
    isCod: false,
    order,
  };
};

export const assignRiderToOrder = async (
  params: {
    orderId: string;
    riderId: string;
    riderName: string;
    riderPhone: string | number;
  },
  session?: ClientSession
) => {
  const { orderId, riderId, riderName, riderPhone } = params;

  if (!orderId || !riderId) {
    return {
      ok: false as const,
      status: 400,
      message: "Order ID and Rider ID are required",
    };
  }

  const activeQuery = Order.findOne({
    riderId,
    status: { $in: ["rider_assigned", "picked_up"] },
  });
  if (session) activeQuery.session(session);
  const existingActiveOrder = await activeQuery;

  if (existingActiveOrder) {
    return {
      ok: false as const,
      status: 409,
      message: "Rider already has an active order",
    };
  }

  let orderUpdated: IOrder | null;
  try {
    orderUpdated = await Order.findOneAndUpdate(
      { _id: orderId, riderId: null },
      {
        riderId,
        riderName,
        riderPhone: Number(riderPhone),
        status: "rider_assigned",
      },
      {
        new: true,
        ...(session ? { session } : {}),
      }
    );
  } catch (error: any) {
    if (error?.code === 11000) {
      return {
        ok: false as const,
        status: 409,
        message: "Rider already has an active order",
      };
    }
    throw error;
  }

  if (!orderUpdated) {
    return {
      ok: false as const,
      status: 400,
      message: "Order already taken or not found",
    };
  }

  if (!session) {
    emitOrderAssigned(orderUpdated);
  }

  const { deliveryOtp: _otp, ...orderResponse } = orderUpdated.toObject();

  return {
    ok: true as const,
    order: orderUpdated,
    orderResponse,
  };
};

export const getCurrentOrderForRider = async (riderId: string) => {
  const order = await Order.findOne({
    riderId,
    status: { $in: ["rider_assigned", "picked_up"] },
  })
    .select("-deliveryOtp")
    .lean();

  if (!order) {
    return null;
  }

  // Order.restaurantId is stored as a String without a Mongoose ref;
  // hydrate it directly to preserve the populated shape expected by the frontend.
  const restaurant = mongoose.Types.ObjectId.isValid(order.restaurantId)
    ? await Restaurant.findById(order.restaurantId).lean()
    : null;

  return {
    ...order,
    restaurantId: restaurant || order.restaurantId,
  };
};

export const updateOrderStatusByRider = async (orderId: string) => {
  const order = await Order.findById(orderId);

  if (!order) {
    return { ok: false as const, status: 404, message: "Order not found" };
  }

  if (order.status === "rider_assigned") {
    order.status = "picked_up";
    await order.save();

    emitToRestaurant(order.restaurantId, "order:rider_assigned", order);
    emitToUser(order.userId, "order:rider_assigned", order);
    emitToUser(order.userId, "order:update", {
      orderId: order._id,
      status: order.status,
    });

    return { ok: true as const, message: "Order updated Successfully" };
  }

  if (order.status === "picked_up") {
    return {
      ok: false as const,
      status: 400,
      message: "Delivery OTP verification is required to complete delivery",
    };
  }

  return {
    ok: false as const,
    status: 400,
    message: "Invalid order status for update",
  };
};

export const verifyDeliveryOtp = async (
  params: {
    orderId: string;
    riderId: string;
    otp: string | number;
    cashCollected?: boolean;
  },
  session?: ClientSession
) => {
  const { orderId, riderId, otp, cashCollected } = params;

  const findQuery = Order.findById(orderId);
  if (session) findQuery.session(session);
  const order = await findQuery;

  if (!order) {
    return { ok: false as const, status: 404, message: "Order not found" };
  }

  if (order.riderId !== riderId) {
    return {
      ok: false as const,
      status: 403,
      message: "You are not assigned to this order",
    };
  }

  if (order.status === "delivered") {
    return {
      ok: false as const,
      status: 400,
      message: "Order is already delivered",
    };
  }

  if (order.status !== "picked_up") {
    return {
      ok: false as const,
      status: 400,
      message: "Order must be picked up before delivery verification",
    };
  }

  if (order.deliveryOtp !== otp.toString().trim()) {
    return {
      ok: false as const,
      status: 400,
      message: "Invalid delivery OTP",
    };
  }

  if (order.paymentMethod === "cod" && cashCollected !== true) {
    return {
      ok: false as const,
      status: 400,
      message: "Please confirm cash collection before completing COD delivery",
    };
  }

  order.deliveryOtpVerified = true;
  order.deliveryOtpVerifiedAt = new Date();
  order.deliveredAt = new Date();
  order.status = "delivered";

  if (order.paymentMethod === "cod" && cashCollected === true) {
    order.paymentStatus = "paid";
  }

  await order.save(session ? { session } : undefined);

  if (!session) {
    emitOrderDelivered(order);
  }

  const { deliveryOtp: _otp, ...orderResponse } = order.toObject();

  return {
    ok: true as const,
    order,
    orderResponse,
  };
};

export const markOrderDelayed = async (orderId: string) => {
  const order = await Order.findById(orderId);

  if (!order) {
    return { ok: false as const, status: 404, message: "Order not found" };
  }

  if (order.riderId) {
    return {
      ok: false as const,
      status: 400,
      message: "Order already assigned to rider",
    };
  }

  order.status = "delayed";
  await order.save();

  emitToUser(order.userId, "order:update", {
    orderId: order._id,
    status: "delayed",
    message:
      "Delivery is taking longer than expected. We are currently searching for nearby riders.",
  });

  emitToRestaurant(order.restaurantId, "order:update", {
    orderId: order._id,
    status: "delayed",
  });

  return { ok: true as const, order };
};

export const getOrderOfferPreview = async (orderId: string) => {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    return null;
  }

  const order = await Order.findById(orderId)
    .select(
      "restaurantId restaurantName riderAmount deliveryDistanceKm items paymentMethod totalAmount deliveryAddress.fromattedAddress"
    )
    .lean();

  if (!order) {
    return null;
  }

  const restaurant = mongoose.Types.ObjectId.isValid(order.restaurantId)
    ? await Restaurant.findById(order.restaurantId)
        .select("autoLocation.formattedAddress")
        .lean()
    : null;

  const fullAddress = order.deliveryAddress?.fromattedAddress || "";
  const addressParts = fullAddress
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  const deliveryArea =
    addressParts.length > 2
      ? addressParts.slice(-3).join(", ")
      : addressParts.slice(-2).join(", ") || "";

  const itemCount = Array.isArray(order.items)
    ? order.items.reduce((sum, item) => sum + (Number(item.quauntity) || 0), 0)
    : 0;

  return {
    restaurantName: order.restaurantName,
    restaurantAddress: restaurant?.autoLocation?.formattedAddress || "",
    deliveryArea,
    riderAmount: order.riderAmount,
    ...(typeof order.deliveryDistanceKm === "number"
      ? { deliveryDistanceKm: order.deliveryDistanceKm }
      : {}),
    itemCount,
    paymentMethod: order.paymentMethod,
    ...(order.paymentMethod === "cod" ? { codAmount: order.totalAmount } : {}),
  };
};

export const getOrderMatchingEligibility = async (orderId: string) => {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    return null;
  }

  return Order.findById(orderId).select("status riderId").lean();
};

export const getOrderCustomerIfAssignedToRider = async (
  orderId: string,
  riderId: string
): Promise<string | null> => {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    return null;
  }

  const order = await Order.findOne({
    _id: orderId,
    riderId,
    status: { $in: ["rider_assigned", "picked_up"] },
  })
    .select("userId")
    .lean();

  return order ? order.userId : null;
};
