import axios from "axios";
import mongoose from "mongoose";
import { AuthenticatedRequest } from "../middlewares/isAuth.js";
import TryCatch from "../middlewares/trycatch.js";
import Address from "../models/Address.js";
import Cart from "../models/Cart.js";
import { IMenuItem } from "../models/MenuItems.js";
import Order from "../models/Order.js";
import Restaurant, { IRestaurant } from "../models/Restaurant.js";
import { publishEvent } from "../config/order.publisher.js";

export const createOrder = TryCatch(async (req: AuthenticatedRequest, res) => {
  const user = req.user;
  if (!user) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  const { paymentMethod = "razorpay", addressId } = req.body;

  if (!addressId) {
    return res.status(400).json({
      message: "Address is required",
    });
  }

  const address = await Address.findOne({
    _id: addressId,
    userId: user._id,
  });

  if (!address) {
    return res.status(404).json({
      message: "Address Not found",
    });
  }

  const getDistanceKm = (
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number => {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return +(R * c).toFixed(2);
  };

  const cartItems = await Cart.find({ userId: user._id })
    .populate<{ itemId: IMenuItem }>("itemId")
    .populate<{ restaurantId: IRestaurant }>("restaurantId");

  if (cartItems.length === 0) {
    return res.status(400).json({ message: "Cart is empty" });
  }

  const firstCartItem = cartItems[0];

  if (!firstCartItem || !firstCartItem.restaurantId) {
    return res.status(400).json({
      message: "Invailid Cart Data",
    });
  }

  const restaurantId = firstCartItem.restaurantId._id;

  const restaurant = await Restaurant.findById(restaurantId);

  if (!restaurant) {
    return res.status(404).json({
      message: "No restaurant with this id",
    });
  }

  if (!restaurant.isOpen) {
    return res.status(404).json({
      message: "Sorry this restaurant is closed for now",
    });
  }

  const distance = getDistanceKm(
    address.location.coordinates[1],
    address.location.coordinates[0],
    restaurant.autoLocation.coordinates[1],
    restaurant.autoLocation.coordinates[0]
  );

  let subtotal = 0;

  const orderItems = cartItems.map((cart) => {
    const item = cart.itemId;

    if (!item) {
      throw new Error("Invalid cart item");
    }

    const itemTotal = item.price * cart.quauntity;

    subtotal += itemTotal;

    return {
      itemId: item._id.toString(),
      name: item.name,
      price: item.price,
      quauntity: cart.quauntity,
    };
  });

  const deliveryFee = subtotal < 250 ? 49 : 0;
  const platfromFee = 7;
  const totalAmount = subtotal + deliveryFee + platfromFee;

  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  const [longitude, latitude] = address.location.coordinates;

  const riderAmount = Math.ceil(distance) * 17;

  const deliveryOtp = Math.floor(1000 + Math.random() * 9000).toString();

  const isCod = paymentMethod === "cod";

  if (!isCod) {
    const existingPendingOrder = await Order.findOne({
      userId: user._id.toString(),
      restaurantId: restaurantId.toString(),
      addressId: address._id.toString(),
      paymentStatus: "pending",
      status: "placed",
      totalAmount,
      expiresAt: { $gt: new Date() },
    });

    if (existingPendingOrder) {
      const isSameItems =
        existingPendingOrder.items.length === orderItems.length &&
        existingPendingOrder.items.every((it, idx) => {
          const item = orderItems[idx];
          return (
            item &&
            it.itemId.toString() === item.itemId.toString() &&
            it.quauntity === item.quauntity &&
            it.price === item.price
          );
        });

      if (isSameItems) {
        existingPendingOrder.expiresAt = expiresAt;
        await existingPendingOrder.save();

        return res.json({
          message: "Order created successfully",
          orderId: existingPendingOrder._id.toString(),
          amount: existingPendingOrder.totalAmount,
        });
      }
    }
  }

  const order = await Order.create({
    userId: user._id.toString(),
    restaurantId: restaurantId.toString(),
    restaurantName: restaurant.name,
    riderId: null,
    distance,
    riderAmount,
    items: orderItems,
    subtotal,
    deliveryFee,
    platfromFee,
    totalAmount,
    addressId: address._id.toString(),
    deliveryAddress: {
      fromattedAddress: address.formattedAddress,
      mobile: address.mobile,
      latitude,
      longitude,
    },

    paymentMethod,
    paymentStatus: "pending",
    status: "placed",
    deliveryOtp,
    deliveryOtpVerified: false,
    deliveryOtpVerifiedAt: null,
    deliveredAt: null,
    expiresAt: isCod ? null : expiresAt,
  });

  if (isCod) {
    for (const item of orderItems) {
      const userObjectId = mongoose.Types.ObjectId.isValid(user._id)
        ? new mongoose.Types.ObjectId(user._id)
        : user._id;
      const itemObjectId = mongoose.Types.ObjectId.isValid(item.itemId)
        ? new mongoose.Types.ObjectId(item.itemId)
        : item.itemId;

      const cartItem = await Cart.findOne({
        $or: [
          { userId: userObjectId, itemId: itemObjectId },
          { userId: user._id, itemId: item.itemId },
        ],
      });

      if (cartItem) {
        if (cartItem.quauntity <= item.quauntity) {
          await Cart.deleteOne({ _id: cartItem._id });
        } else {
          cartItem.quauntity -= item.quauntity;
          await cartItem.save();
        }
      }
    }

    try {
      await axios.post(
        `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
        {
          event: "order:new",
          room: `restaurant:${order.restaurantId}`,
          payload: {
            orderId: order._id,
          },
        },
        {
          headers: {
            "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
          },
        }
      );
    } catch (err: any) {
      console.error("Socket emit error for COD order:", err?.message);
    }
  }

  // NOTE: For online payment (Razorpay), do NOT clear cart here.
  // The cart is preserved until payment is verified and confirmed.

  res.json({
    message: "Order created successfully",
    orderId: order._id.toString(),
    amount: totalAmount,
  });
});

export const markOrderAsPaidAndClearCart = async (orderId: string) => {
  const existingOrder = await Order.findById(orderId);
  if (!existingOrder) {
    return { success: false, notFound: true, alreadyPaid: false };
  }

  if (existingOrder.paymentStatus === "paid") {
    return { success: true, alreadyPaid: true, order: existingOrder };
  }

  const order = await Order.findOneAndUpdate(
    {
      _id: orderId,
      paymentStatus: { $ne: "paid" },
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
    { new: true }
  );

  if (!order) {
    const updated = await Order.findById(orderId);
    return { success: true, alreadyPaid: true, order: updated };
  }

  console.log("✅ Order marked as paid and confirmed:", order._id);

  if (order.items && order.items.length > 0) {
    for (const item of order.items) {
      const userObjectId = mongoose.Types.ObjectId.isValid(order.userId)
        ? new mongoose.Types.ObjectId(order.userId)
        : order.userId;
      const itemObjectId = mongoose.Types.ObjectId.isValid(item.itemId)
        ? new mongoose.Types.ObjectId(item.itemId)
        : item.itemId;

      const cartItem = await Cart.findOne({
        $or: [
          { userId: userObjectId, itemId: itemObjectId },
          { userId: order.userId, itemId: item.itemId },
        ],
      });

      if (cartItem) {
        if (cartItem.quauntity <= item.quauntity) {
          await Cart.deleteOne({ _id: cartItem._id });
        } else {
          cartItem.quauntity -= item.quauntity;
          await cartItem.save();
        }
      }
    }
  }

  try {
    await axios.post(
      `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
      {
        event: "order:new",
        room: `restaurant:${order.restaurantId}`,
        payload: {
          orderId: order._id,
        },
      },
      {
        headers: {
          "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
        },
      }
    );
  } catch (err: any) {
    console.error("Socket emit error for paid order:", err?.message);
  }

  return { success: true, alreadyPaid: false, order };
};

export const fetchOrderForPayment = TryCatch(async (req, res) => {
  if (req.headers["x-internal-key"] !== process.env.INTERNAL_SERVICE_KEY) {
    return res.status(403).json({
      message: "Forbidden",
    });
  }

  const order = await Order.findById(req.params.id);

  if (!order) {
    return res.status(404).json({
      message: "Order not found",
    });
  }

  if (order.paymentStatus !== "pending") {
    return res.status(400).json({
      message: "Order already paid",
    });
  }

  res.json({
    orderId: order._id,
    amount: order.totalAmount,
    currency: "INR",
    razorpayOrderId: order.razorpayOrderId || null,
  });
});

export const storeRazorpayOrderId = TryCatch(async (req, res) => {
  if (req.headers["x-internal-key"] !== process.env.INTERNAL_SERVICE_KEY) {
    return res.status(403).json({
      message: "Forbidden",
    });
  }

  const { razorpayOrderId } = req.body;
  const order = await Order.findByIdAndUpdate(
    req.params.orderId,
    { razorpayOrderId },
    { new: true }
  );

  if (!order) {
    return res.status(404).json({ message: "Order not found" });
  }

  res.json({ success: true, orderId: order._id, razorpayOrderId });
});

export const internalPaymentSuccess = TryCatch(async (req, res) => {
  if (req.headers["x-internal-key"] !== process.env.INTERNAL_SERVICE_KEY) {
    return res.status(403).json({
      message: "Forbidden",
    });
  }

  const { orderId } = req.body;
  if (!orderId) {
    return res.status(400).json({ message: "orderId is required" });
  }

  const order = await markOrderAsPaidAndClearCart(orderId);

  res.json({
    success: true,
    message: "Payment processed and cart updated",
    order,
  });
});

export const fetchRestaurantOrders = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const user = req.user;

    const { restaurantId } = req.params;

    if (!user) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    if (!restaurantId) {
      return res.status(400).json({
        message: "Restaurant id is required",
      });
    }

    const limit = req.query.limit ? Number(req.query.limit) : 0;

    const orders = await Order.find({
      restaurantId,
      paymentStatus: "paid",
    })
      .sort({ createdAt: -1 })
      .limit(limit);

    return res.json({
      success: true,
      count: orders.length,
      orders,
    });
  }
);

const ALLOWED_STATUSES = ["accepted", "preparing", "ready_for_rider"] as const;

export const updateOrderStatus = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const user = req.user;

    const { orderId } = req.params;
    const { status } = req.body;

    if (!user) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({
        message: "Invalid order status",
      });
    }

    const order = await Order.findById(orderId);

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    if (order.paymentStatus !== "paid") {
      return res.status(404).json({
        message: "Order not completed",
      });
    }

    const restaurant = await Restaurant.findById(order.restaurantId);

    if (!restaurant) {
      return res.status(404).json({
        message: "Restaurant not found",
      });
    }

    if (restaurant.ownerId !== user._id.toString()) {
      return res.status(401).json({
        message: "You are not allowed to update this order",
      });
    }

    order.status = status;

    await order.save();

    await axios.post(
      `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
      {
        event: "order:update",
        room: `user:${order.userId}`,
        payload: {
          orderId: order._id,
          status: order.status,
        },
      },
      {
        headers: {
          "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
        },
      }
    );

    await axios.post(
      `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
      {
        event: "order:update",
        room: `restaurant:${order.restaurantId}`,
        payload: {
          orderId: order._id,
          status: order.status,
        },
      },
      {
        headers: {
          "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
        },
      }
    );


    // now assign riders
    if (status === "ready_for_rider") {
      console.log(
        "Publishing Order ready for rider event for order",
        order._id
      );

      await publishEvent("ORDER_READY_FOR_RIDER", {
        orderId: order._id.toString(),
        restaurantId: restaurant._id.toString(),
        location: restaurant.autoLocation,
      });

      console.log("Event Published successfully");
    }

    res.json({
      message: "order status updated successfully",
      order,
    });
  }
);

export const getMyOrders = TryCatch(async (req: AuthenticatedRequest, res) => {
  if (!req.user) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  const orders = await Order.find({
    userId: req.user._id.toString(),
    paymentStatus: "paid",
  }).sort({ createdAt: -1 });

  res.json({ orders });
});

export const fetchSingleOrder = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    if (!req.user) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    if (order.userId !== req.user._id.toString()) {
      return res.status(401).json({
        message: "You are not allowed to view this order",
      });
    }

    res.json(order);
  }
);

export const assignRiderToOrder = TryCatch(async (req, res) => {
  if (req.headers["x-internal-key"] !== process.env.INTERNAL_SERVICE_KEY) {
    return res.status(403).json({
      message: "Forbidden",
    });
  }

  const { orderId, riderId, riderName, riderPhone } = req.body;

  if (!orderId || !riderId) {
    return res.status(400).json({
      message: "Order ID and Rider ID are required",
    });
  }

  const existingActiveOrder = await Order.findOne({
    riderId,
    status: { $in: ["rider_assigned", "picked_up"] },
  });

  if (existingActiveOrder) {
    return res.status(409).json({
      message: "Rider already has an active order",
    });
  }

  let orderUpdated;
  try {
    orderUpdated = await Order.findOneAndUpdate(
      { _id: orderId, riderId: null },
      {
        riderId,
        riderName,
        riderPhone,
        status: "rider_assigned",
      },
      { new: true }
    );
  } catch (error: any) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Rider already has an active order",
      });
    }
    throw error;
  }

  if (!orderUpdated) {
    return res.status(400).json({
      message: "Order already taken or not found",
    });
  }

  console.log(
    "Publishing ORDER_ASSIGNED_TO_RIDER event for order",
    orderUpdated._id
  );

  await publishEvent("ORDER_ASSIGNED_TO_RIDER", {
    orderId: orderUpdated._id.toString(),
    riderId: orderUpdated.riderId,
    userId: orderUpdated.userId,
    restaurantId: orderUpdated.restaurantId,
  });

  await axios.post(
    `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
    {
      event: "order:rider_assigned",
      room: `user:${orderUpdated.userId}`,
      payload: orderUpdated,
    },
    {
      headers: {
        "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
      },
    }
  );
  await axios.post(
    `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
    {
      event: "order:rider_assigned",
      room: `restaurant:${orderUpdated.restaurantId}`,
      payload: orderUpdated,
    },
    {
      headers: {
        "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
      },
    }
  );

  const orderResponse = orderUpdated.toObject();
  delete (orderResponse as any).deliveryOtp;

  res.json({
    message: "Rider Assigned Successfully",
    success: true,
    order: orderResponse,
  });
});

export const getCurrentOrderForRider = TryCatch(async (req, res) => {
  if (req.headers["x-internal-key"] !== process.env.INTERNAL_SERVICE_KEY) {
    return res.status(403).json({
      message: "Forbidden",
    });
  }

  const riderId = req.query.riderId;

  if (!riderId || typeof riderId !== "string") {
    return res.status(400).json({
      message: "Rider id is required",
    });
  }

  const order = await Order.findOne({
    riderId,
    status: { $in: ["rider_assigned", "picked_up"] },
  })
    .populate("restaurantId")
    .select("-deliveryOtp");

  res.json(order || null);
});

export const updateOrderStatusRider = TryCatch(async (req, res) => {
  if (req.headers["x-internal-key"] !== process.env.INTERNAL_SERVICE_KEY) {
    return res.status(403).json({
      message: "Forbidden",
    });
  }

  const { orderId } = req.body;

  const order = await Order.findById(orderId);

  if (!order) {
    return res.status(404).json({
      message: "Order not found",
    });
  }

  if (order.status === "rider_assigned") {
    order.status = "picked_up";

    await order.save();

    await axios.post(
      `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
      {
        event: "order:rider_assigned",
        room: `restaurant:${order.restaurantId}`,
        payload: order,
      },
      {
        headers: {
          "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
        },
      }
    );

    await axios.post(
      `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
      {
        event: "order:rider_assigned",
        room: `user:${order.userId}`,
        payload: order,
      },
      {
        headers: {
          "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
        },
      }
    );

    await axios.post(
      `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
      {
        event: "order:update",
        room: `user:${order.userId}`,
        payload: {
          orderId: order._id,
          status: order.status,
        },
      },
      {
        headers: {
          "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
        },
      }
    );

    return res.json({
      message: "Order updated Successfully",
    });
  }

  if (order.status === "picked_up") {
    return res.status(400).json({
      message: "Delivery OTP verification is required to complete delivery",
    });
  }

  return res.status(400).json({
    message: "Invalid order status for update",
  });
});

export const verifyDeliveryOtp = TryCatch(async (req, res) => {
  if (req.headers["x-internal-key"] !== process.env.INTERNAL_SERVICE_KEY) {
    return res.status(403).json({
      message: "Forbidden",
    });
  }

  const { orderId, riderId, otp } = req.body;

  if (!orderId || !riderId || !otp) {
    return res.status(400).json({
      message: "Order ID, rider ID, and OTP are required",
    });
  }

  const order = await Order.findById(orderId);

  if (!order) {
    return res.status(404).json({
      message: "Order not found",
    });
  }

  if (order.riderId !== riderId) {
    return res.status(403).json({
      message: "You are not assigned to this order",
    });
  }

  if (order.status === "delivered") {
    return res.status(400).json({
      message: "Order is already delivered",
    });
  }

  if (order.status !== "picked_up") {
    return res.status(400).json({
      message: "Order must be picked up before delivery verification",
    });
  }

  if (order.deliveryOtp !== otp.toString().trim()) {
    return res.status(400).json({
      message: "Invalid delivery OTP",
    });
  }

  order.deliveryOtpVerified = true;
  order.deliveryOtpVerifiedAt = new Date();
  order.deliveredAt = new Date();
  order.status = "delivered";

  await order.save();

  await axios.post(
    `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
    {
      event: "order:rider_assigned",
      room: `restaurant:${order.restaurantId}`,
      payload: order,
    },
    {
      headers: {
        "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
      },
    }
  );

  await axios.post(
    `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
    {
      event: "order:rider_assigned",
      room: `user:${order.userId}`,
      payload: order,
    },
    {
      headers: {
        "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
      },
    }
  );

  await axios.post(
    `${process.env.REALTIME_SERVICE}/api/v1/internal/emit`,
    {
      event: "order:update",
      room: `user:${order.userId}`,
      payload: {
        orderId: order._id,
        status: order.status,
      },
    },
    {
      headers: {
        "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
      },
    }
  );

  const orderResponse = order.toObject();
  delete (orderResponse as any).deliveryOtp;

  res.json({
    message: "Delivery verified successfully",
    order: orderResponse,
  });
});

export const getOrderInternalStatus = TryCatch(async (req, res) => {
  if (req.headers["x-internal-key"] !== process.env.INTERNAL_SERVICE_KEY) {
    return res.status(403).json({
      message: "Forbidden",
    });
  }

  const { orderId } = req.params;

  if (!orderId || typeof orderId !== "string") {
    return res.status(400).json({
      message: "Order ID is required",
    });
  }

  const order = await Order.findById(orderId);

  if (!order) {
    return res.status(404).json({
      message: "Order not found",
    });
  }

  res.json({
    orderId: order._id.toString(),
    isAssigned: Boolean(order.riderId),
    riderId: order.riderId,
    userId: order.userId,
    restaurantId: order.restaurantId,
    status: order.status,
  });
});

export const markOrderDelayed = TryCatch(async (req, res) => {
  if (req.headers["x-internal-key"] !== process.env.INTERNAL_SERVICE_KEY) {
    return res.status(403).json({
      message: "Forbidden",
    });
  }

  const { orderId } = req.params;

  if (!orderId || typeof orderId !== "string") {
    return res.status(400).json({
      message: "Order ID is required",
    });
  }

  const order = await Order.findById(orderId);

  if (!order) {
    return res.status(404).json({
      message: "Order not found",
    });
  }

  if (order.riderId) {
    return res.status(400).json({
      message: "Order already assigned to rider",
    });
  }

  order.status = "delayed";
  await order.save();

  const realtimeUrl =
    process.env.REALTIME_SERVICE ||
    process.env.VITE_REALTIME_SERVICE ||
    "http://localhost:5004";

  await axios.post(
    `${realtimeUrl}/api/v1/internal/emit`,
    {
      event: "order:update",
      room: `user:${order.userId}`,
      payload: {
        orderId: order._id,
        status: "delayed",
        message:
          "Delivery is taking longer than expected. We are currently searching for nearby riders.",
      },
    },
    {
      headers: {
        "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
      },
    }
  );

  await axios.post(
    `${realtimeUrl}/api/v1/internal/emit`,
    {
      event: "order:update",
      room: `restaurant:${order.restaurantId}`,
      payload: {
        orderId: order._id,
        status: "delayed",
      },
    },
    {
      headers: {
        "x-internal-key": process.env.INTERNAL_SERVICE_KEY,
      },
    }
  );

  res.json({
    message: "Order marked as delayed and customer notified",
    order,
  });
});

