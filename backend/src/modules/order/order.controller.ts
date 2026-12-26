import Order from "./order.model.js";
import Address from "../restaurant/address.model.js";
import Cart from "../restaurant/cart.model.js";
import { IMenuItem } from "../restaurant/menuItem.model.js";
import Restaurant, { IRestaurant } from "../restaurant/restaurant.model.js";
import TryCatch from "../../shared/middlewares/tryCatch.js";
import { AuthenticatedRequest } from "../../shared/middlewares/isAuth.js";
import { emitToRestaurant, emitToUser } from "../../realtime/socket.js";
import { calculateRoadDistance } from "../rider/googleRoutes.js";
import {
  buildVisibleOrdersFilter,
  clearPurchasedItemsFromCart,
  emitOrderNew,
  notifyOrderReadyForRider,
} from "./order.service.js";

const isValidCoordinatePair = (
  lng: unknown,
  lat: unknown
): lng is number =>
  typeof lng === "number" &&
  typeof lat === "number" &&
  Number.isFinite(lng) &&
  Number.isFinite(lat) &&
  lat >= -90 &&
  lat <= 90 &&
  lng >= -180 &&
  lng <= 180;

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

  const [longitude, latitude] = address.location.coordinates;
  const [restLongitude, restLatitude] = restaurant.autoLocation.coordinates;

  if (
    !isValidCoordinatePair(longitude, latitude) ||
    !isValidCoordinatePair(restLongitude, restLatitude)
  ) {
    return res.status(400).json({
      message: "Invalid restaurant or delivery coordinates",
    });
  }

  let subtotal = 0;

  const orderItems = cartItems.map((cart) => {
    const item = cart.itemId;

    if (!item) {
      throw new Error("Invalid cart item");
    }

    subtotal += item.price * cart.quauntity;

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

  const routeResult = await calculateRoadDistance({
    origin: { latitude: restLatitude, longitude: restLongitude },
    destination: { latitude, longitude },
  });

  if (
    routeResult.isFallback ||
    routeResult.status !== "OK" ||
    !Number.isFinite(routeResult.distanceMeters) ||
    routeResult.distanceMeters < 0
  ) {
    return res.status(503).json({
      message:
        "Unable to calculate delivery road distance right now. Please try again.",
    });
  }

  const deliveryDistanceKm = +(routeResult.distanceMeters / 1000).toFixed(2);
  const riderAmount = Math.ceil(deliveryDistanceKm) * 17;

  const order = await Order.create({
    userId: user._id.toString(),
    restaurantId: restaurantId.toString(),
    restaurantName: restaurant.name,
    riderId: null,
    distance: deliveryDistanceKm,
    deliveryDistanceKm,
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
    await clearPurchasedItemsFromCart(user._id.toString(), orderItems);
    emitOrderNew(order);
  }

  res.json({
    message: "Order created successfully",
    orderId: order._id.toString(),
    amount: totalAmount,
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

    if (!restaurantId || typeof restaurantId !== "string") {
      return res.status(400).json({
        message: "Restaurant id is required",
      });
    }

    const limit = req.query.limit ? Number(req.query.limit) : 0;

    const orders = await Order.find({
      restaurantId,
      ...buildVisibleOrdersFilter(),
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

const VALID_TRANSITIONS: Record<string, readonly string[]> = {
  placed: ["accepted"],
  accepted: ["preparing"],
  preparing: ["ready_for_rider"],
  ready_for_rider: ["ready_for_rider"],
};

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

    // COD orders stay paymentStatus: "pending" until cash collection, so allow them to progress.
    if (order.paymentStatus !== "paid" && order.paymentMethod !== "cod") {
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

    const allowedNext = VALID_TRANSITIONS[order.status] || [];
    if (!allowedNext.includes(status)) {
      return res.status(400).json({
        message: `Cannot change order status from ${order.status} to ${status}`,
      });
    }

    order.status = status;
    await order.save();

    emitToUser(order.userId, "order:update", {
      orderId: order._id,
      status: order.status,
    });

    emitToRestaurant(order.restaurantId, "order:update", {
      orderId: order._id,
      status: order.status,
    });

    if (status === "ready_for_rider") {
      await notifyOrderReadyForRider({
        orderId: order._id.toString(),
        restaurantId: restaurant._id.toString(),
        location: restaurant.autoLocation,
      });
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
    ...buildVisibleOrdersFilter(),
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
