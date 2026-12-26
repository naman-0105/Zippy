import TryCatch from "../../shared/middlewares/tryCatch.js";
import { AuthenticatedRequest } from "../../shared/middlewares/isAuth.js";
import { uploadFileToCloudinary } from "../../shared/services/upload.service.js";
import { runInTransaction } from "../../shared/utils/transaction.js";
import { Rider } from "./rider.model.js";
import { RiderMatch } from "./riderMatch.model.js";
import {
  assignRiderToOrder,
  emitOrderAssigned,
  emitOrderDelivered,
  getCurrentOrderForRider,
  updateOrderStatusByRider,
  verifyDeliveryOtp as verifyOrderDeliveryOtp,
} from "../order/order.service.js";
import { enqueueNextMatchingRound } from "../../workers/riderMatching.worker.js";
import { IOrder } from "../order/order.model.js";

class TransactionAbortError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
  }
}

export const addRiderProfile = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const user = req.user;

    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    if (user.role !== "rider") {
      return res
        .status(403)
        .json({ message: "Only riders can create rider profile" });
    }

    const file = req.file;
    if (!file) {
      return res.status(400).json({ message: "Rider Image is required" });
    }

    const {
      phoneNumber,
      aadharNumber,
      drivingLicenseNumber,
      latitude,
      longitude,
    } = req.body;

    if (
      !phoneNumber ||
      !aadharNumber ||
      !drivingLicenseNumber ||
      latitude === undefined ||
      longitude === undefined
    ) {
      return res.status(400).json({ message: "All fields are required" });
    }

    const existingProfile = await Rider.findOne({ userId: user._id });
    if (existingProfile) {
      return res.status(400).json({ message: "Rider profile already exists" });
    }

    const imageUrl = await uploadFileToCloudinary(file);

    const riderProfile = await Rider.create({
      userId: user._id,
      picture: imageUrl,
      phoneNumber,
      aadharNumber,
      drivingLicenseNumber,
      location: {
        type: "Point",
        coordinates: [Number(longitude), Number(latitude)],
      },
      isAvailble: false,
      isVerified: false,
    });

    return res.status(201).json({
      message: "Rider profile created successfully",
      riderProfile,
    });
  }
);

export const fetchMyProfile = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const user = req.user;

    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const account = await Rider.findOne({ userId: user._id });
    res.json(account);
  }
);

export const toggleRiderAvailablity = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const user = req.user;

    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    if (user.role !== "rider") {
      return res
        .status(403)
        .json({ message: "Only riders can create rider profile" });
    }

    const { isAvailble, latitude, longitude } = req.body;

    if (typeof isAvailble !== "boolean") {
      return res.status(400).json({ message: "isAvailble must be boolean" });
    }

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ message: "location is required" });
    }

    const rider = await Rider.findOne({ userId: user._id });

    if (!rider) {
      return res.status(404).json({ message: "Rider profile not found" });
    }

    if (isAvailble && !rider.isVerified) {
      return res.status(403).json({ message: "Rider is not verified" });
    }

    rider.isAvailble = isAvailble;
    rider.location = {
      type: "Point",
      coordinates: [Number(longitude), Number(latitude)],
    };
    rider.lastActiveAt = new Date();

    await rider.save();

    res.json({
      message: isAvailble ? "Rider is now online" : "Rider is now offline",
      rider,
    });
  }
);

export const updateRiderLocation = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const user = req.user;

    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    if (user.role !== "rider") {
      return res
        .status(403)
        .json({ message: "Only riders can update location" });
    }

    const { latitude, longitude } = req.body;

    if (latitude === undefined || longitude === undefined) {
      return res
        .status(400)
        .json({ message: "Latitude and longitude are required" });
    }

    const rider = await Rider.findOneAndUpdate(
      { userId: user._id },
      {
        $set: {
          location: {
            type: "Point",
            coordinates: [Number(longitude), Number(latitude)],
          },
          lastActiveAt: new Date(),
        },
      },
      { new: true }
    );

    if (!rider) {
      return res.status(404).json({ message: "Rider profile not found" });
    }

    return res.status(200).json({
      message: "Location updated successfully",
      location: rider.location,
    });
  }
);

export const acceptOrder = TryCatch(async (req: AuthenticatedRequest, res) => {
  const riderUserId = req.user?._id;
  const { orderId } = req.params;

  if (!riderUserId) {
    return res.status(400).json({ message: "Please Login" });
  }

  if (!orderId || typeof orderId !== "string") {
    return res.status(400).json({ message: "Order ID is required" });
  }

  const rider = await Rider.findOne({ userId: riderUserId, isAvailble: true });
  if (!rider) {
    return res.status(404).json({ message: "rider not found" });
  }

  const riderId = rider._id.toString();

  try {
    const assignedOrder: IOrder = await runInTransaction(async (session) => {
      const match = await RiderMatch.findOneAndUpdate(
        {
          orderId,
          status: "offering",
          currentRiderId: riderId,
          offerExpiresAt: { $gt: new Date() },
          rejectedRiderIds: { $ne: riderId },
        },
        {
          $set: {
            status: "assigned",
            currentRiderId: null,
            offerExpiresAt: null,
          },
        },
        { new: true, session }
      );

      if (!match) {
        throw new TransactionAbortError(
          400,
          "This delivery offer is no longer available or was declined"
        );
      }

      const assignResult = await assignRiderToOrder(
        {
          orderId,
          riderId,
          riderName: rider.picture,
          riderPhone: rider.phoneNumber,
        },
        session
      );

      if (!assignResult.ok) {
        throw new TransactionAbortError(
          assignResult.status,
          assignResult.message
        );
      }

      const updatedRider = await Rider.findOneAndUpdate(
        { _id: rider._id, isAvailble: true },
        { $set: { isAvailble: false } },
        { new: true, session }
      );

      if (!updatedRider) {
        throw new TransactionAbortError(
          409,
          "Rider is no longer available"
        );
      }

      return assignResult.order;
    });

    emitOrderAssigned(assignedOrder);

    return res.json({ message: "Order accepted" });
  } catch (error: any) {
    if (error instanceof TransactionAbortError) {
      return res.status(error.status).json({ message: error.message });
    }
    const status = error?.code === 11000 ? 409 : 400;
    const message =
      error?.code === 11000
        ? "Rider already has an active order"
        : error?.message || "Order already taken or unavailable";
    return res.status(status).json({ message });
  }
});

export const fetchMyCurrentOrder = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const riderUserId = req.user?._id;

    if (!riderUserId) {
      return res.status(401).json({ message: "Please Login" });
    }

    const rider = await Rider.findOne({ userId: riderUserId });
    if (!rider) {
      return res.status(404).json({ message: "Rider profile not found" });
    }

    const order = await getCurrentOrderForRider(rider._id.toString());
    res.json({ order: order || null });
  }
);

export const updateOrderStatus = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const userId = req.user?._id;

    if (!userId) {
      return res.status(401).json({ message: "Please Login" });
    }

    const rider = await Rider.findOne({ userId });
    if (!rider) {
      return res.status(404).json({ message: "Please Login" });
    }

    const { orderId } = req.params;
    if (!orderId || typeof orderId !== "string") {
      return res.status(400).json({ message: "Order ID is required" });
    }

    const result = await updateOrderStatusByRider(orderId);
    if (!result.ok) {
      return res.status(result.status).json({ message: result.message });
    }

    res.json({ message: result.message });
  }
);

export const verifyDeliveryOtp = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const userId = req.user?._id;

    if (!userId) {
      return res.status(401).json({ message: "Please Login" });
    }

    const rider = await Rider.findOne({ userId });
    if (!rider) {
      return res.status(404).json({ message: "Rider profile not found" });
    }

    const { orderId } = req.params;
    const { otp } = req.body;

    if (!orderId || typeof orderId !== "string") {
      return res.status(400).json({ message: "Order ID is required" });
    }

    if (!otp) {
      return res.status(400).json({ message: "Delivery OTP is required" });
    }

    try {
      const outcome = await runInTransaction(async (session) => {
        // Verify OTP & mark order delivered (does NOT alter COD paymentStatus).
        const verifyResult = await verifyOrderDeliveryOtp(
          {
            orderId,
            riderId: rider._id.toString(),
            otp,
          },
          session
        );

        if (!verifyResult.ok) {
          throw new TransactionAbortError(
            verifyResult.status,
            verifyResult.message
          );
        }

        await Rider.findByIdAndUpdate(
          rider._id,
          { $set: { isAvailble: true } },
          { session }
        );

        return verifyResult;
      });

      emitOrderDelivered(outcome.order);

      return res.json({
        message: "Delivery verified successfully",
        order: outcome.orderResponse,
      });
    } catch (error: any) {
      if (error instanceof TransactionAbortError) {
        return res.status(error.status).json({ message: error.message });
      }
      return res.status(500).json({
        message: error?.message || "Delivery verification failed",
      });
    }
  }
);

export const rejectOrder = TryCatch(async (req: AuthenticatedRequest, res) => {
  const userId = req.user?._id;

  if (!userId) {
    return res.status(401).json({ message: "Please Login" });
  }

  const rider = await Rider.findOne({ userId });
  if (!rider) {
    return res.status(404).json({ message: "Rider profile not found" });
  }

  const { orderId } = req.params;
  if (!orderId || typeof orderId !== "string") {
    return res.status(400).json({ message: "Order ID is required" });
  }

  const riderId = rider._id.toString();

  const updatedMatch = await RiderMatch.findOneAndUpdate(
    {
      orderId,
      status: "offering",
      currentRiderId: riderId,
    },
    {
      $addToSet: { rejectedRiderIds: riderId },
      $set: {
        status: "pending",
        currentRiderId: null,
        offerExpiresAt: null,
      },
    },
    { new: true }
  );

  if (updatedMatch) {
    try {
      await enqueueNextMatchingRound(
        {
          orderId,
          restaurantId: updatedMatch.restaurantId,
          location: updatedMatch.restaurantLocation,
          round: updatedMatch.currentIndex,
        },
        riderId
      );
    } catch (err: any) {
      console.error(
        `[Matching] Failed to enqueue immediate advance after reject for order ${orderId}:`,
        err?.message || err
      );
    }
  }

  res.json({
    message: "Order offer rejected",
  });
});
