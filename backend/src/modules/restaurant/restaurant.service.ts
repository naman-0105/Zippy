import mongoose from "mongoose";
import Restaurant from "./restaurant.model.js";

export const isOwnerOfRestaurant = async (
  userId: string,
  restaurantId: string
): Promise<boolean> => {
  if (!mongoose.Types.ObjectId.isValid(restaurantId)) {
    return false;
  }

  const exists = await Restaurant.exists({
    _id: restaurantId,
    ownerId: userId,
  });

  return Boolean(exists);
};

export const findPendingRestaurants = async () => {
  return Restaurant.find({ isVerified: false }).lean();
};

export const verifyRestaurantById = async (id: string) => {
  return Restaurant.findByIdAndUpdate(
    id,
    { $set: { isVerified: true } },
    { new: true }
  );
};
