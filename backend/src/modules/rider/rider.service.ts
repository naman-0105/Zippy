import { Rider } from "./rider.model.js";

export const findRiderByUserId = async (userId: string) => {
  return Rider.findOne({ userId }).lean();
};

export const findPendingRiders = async () => {
  return Rider.find({ isVerified: false }).lean();
};

export const verifyRiderById = async (id: string) => {
  return Rider.findByIdAndUpdate(
    id,
    { $set: { isVerified: true } },
    { new: true }
  );
};
