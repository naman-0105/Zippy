import mongoose from "mongoose";
import TryCatch from "../../shared/middlewares/tryCatch.js";
import {
  findPendingRestaurants,
  verifyRestaurantById,
} from "../restaurant/restaurant.service.js";
import {
  findPendingRiders,
  verifyRiderById,
} from "../rider/rider.service.js";

export const getPendingRestaurant = TryCatch(async (_req, res) => {
  const restaurants = await findPendingRestaurants();

  res.json({
    count: restaurants.length,
    restaurants,
  });
});

export const getPendingRiders = TryCatch(async (_req, res) => {
  const riders = await findPendingRiders();

  res.json({
    count: riders.length,
    riders,
  });
});

export const verifyRestaurant = TryCatch(async (req, res) => {
  const { id } = req.params;

  if (typeof id !== "string") {
    return res.status(400).json({ message: "invalid restaurant id" });
  }

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid object id" });
  }

  const updated = await verifyRestaurantById(id);

  if (!updated) {
    return res.status(404).json({ message: "Restaurant not found" });
  }

  res.json({ message: "Restaurant verified successfully" });
});

export const verifyRider = TryCatch(async (req, res) => {
  const { id } = req.params;

  if (typeof id !== "string") {
    return res.status(400).json({ message: "invalid rider id" });
  }

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid object id" });
  }

  const updated = await verifyRiderById(id);

  if (!updated) {
    return res.status(404).json({ message: "rider not found" });
  }

  res.json({ message: "rider verified successfully" });
});
