import { Rider } from "./rider.model.js";
import { RiderMatch, IRiderMatch } from "./riderMatch.model.js";
import { calculateRoadDistancesForCandidates } from "./googleRoutes.js";
import {
  getOrderMatchingEligibility,
  getOrderOfferPreview,
  markOrderDelayed,
} from "../order/order.service.js";
import { emitToUser } from "../../realtime/socket.js";

export const OFFER_TIMEOUT_MS = 20_000;
export const MAX_RADIUS_METERS = 5_000;
export const CANDIDATE_LIMIT = 10;

export interface RiderMatchingJobData {
  orderId: string;
  restaurantId: string;
  location: {
    type?: "Point";
    coordinates: [number, number];
  };
  round: number;
}

export type ScheduleNextRoundFn = (
  data: RiderMatchingJobData,
  delayMs: number,
  jobId: string
) => Promise<void>;

const extractCoords = (location: any): [number, number] | null => {
  const raw = Array.isArray(location)
    ? location
    : Array.isArray(location?.coordinates)
    ? location.coordinates
    : null;

  if (!raw || raw.length < 2) {
    return null;
  }

  const lng = Number(raw[0]);
  const lat = Number(raw[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    return null;
  }

  return [lng, lat];
};

/**
 * Processes one non-blocking step of the sequential 5 km rider matching workflow.
 * All state lives in MongoDB (RiderMatch + Order), so restarts never lose progress
 * and stale jobs exit safely without assigning riders to ineligible orders.
 */
export const processRiderMatchingRound = async (
  data: RiderMatchingJobData,
  scheduleNextRound: ScheduleNextRoundFn
): Promise<{ action: string }> => {
  const { orderId, restaurantId, location } = data;
  const restaurantCoords = extractCoords(location);

  if (!orderId || !restaurantCoords) {
    console.error("[Matching] Invalid job data for rider matching:", data);
    return { action: "invalid_data" };
  }

  const eligibility = await getOrderMatchingEligibility(orderId);
  if (!eligibility) {
    await RiderMatch.findOneAndUpdate(
      { orderId, status: { $in: ["pending", "offering"] } },
      { $set: { status: "cancelled", currentRiderId: null, offerExpiresAt: null } }
    );
    return { action: "order_not_found" };
  }

  if (eligibility.riderId) {
    await RiderMatch.findOneAndUpdate(
      { orderId, status: { $in: ["pending", "offering"] } },
      { $set: { status: "assigned", currentRiderId: null, offerExpiresAt: null } }
    );
    return { action: "already_assigned" };
  }

  if (eligibility.status !== "ready_for_rider") {
    await RiderMatch.findOneAndUpdate(
      { orderId, status: { $in: ["pending", "offering"] } },
      { $set: { status: "cancelled", currentRiderId: null, offerExpiresAt: null } }
    );
    return { action: "order_ineligible" };
  }

  let match: IRiderMatch | null = await RiderMatch.findOne({ orderId });

  if (!match) {
    const nearbyRiders = await Rider.find({
      isAvailble: true,
      isVerified: true,
      location: {
        $near: {
          $geometry: {
            type: "Point",
            coordinates: restaurantCoords,
          },
          $maxDistance: MAX_RADIUS_METERS,
        },
      },
    }).limit(CANDIDATE_LIMIT);

    if (!nearbyRiders || nearbyRiders.length === 0) {
      await RiderMatch.findOneAndUpdate(
        { orderId },
        {
          $setOnInsert: {
            orderId,
            restaurantId,
            restaurantLocation: { type: "Point", coordinates: restaurantCoords },
            candidates: [],
            currentIndex: 0,
            currentRiderId: null,
            offerExpiresAt: null,
            rejectedRiderIds: [],
            status: "delayed",
          },
        },
        { upsert: true, new: true }
      );
      await markOrderDelayed(orderId);
      return { action: "delayed_no_riders" };
    }

    const ranked = await calculateRoadDistancesForCandidates(
      restaurantCoords,
      nearbyRiders
    );

    const candidates = ranked.map((item) => ({
      riderId: item.candidate._id.toString(),
      userId: item.candidate.userId,
      roadDistanceMeters: item.roadDistanceMeters,
      durationSeconds: item.durationSeconds,
      isFallback: item.isFallback,
    }));

    match = await RiderMatch.findOneAndUpdate(
      { orderId },
      {
        $setOnInsert: {
          orderId,
          restaurantId,
          restaurantLocation: { type: "Point", coordinates: restaurantCoords },
          candidates,
          currentIndex: 0,
          currentRiderId: null,
          offerExpiresAt: null,
          rejectedRiderIds: [],
          status: "pending",
        },
      },
      { upsert: true, new: true }
    );
  }

  if (
    !match ||
    match.status === "assigned" ||
    match.status === "delayed" ||
    match.status === "cancelled"
  ) {
    return { action: `terminal_${match?.status || "missing"}` };
  }

  // 3. Recovery guard: if an offer is still active and unexpired, wait for its remaining time.
  const now = Date.now();
  if (
    match.status === "offering" &&
    match.currentRiderId &&
    match.offerExpiresAt &&
    match.offerExpiresAt.getTime() > now
  ) {
    const remainingMs = Math.max(500, match.offerExpiresAt.getTime() - now);
    await scheduleNextRound(
      { orderId, restaurantId, location, round: match.currentIndex },
      remainingMs,
      `match-${orderId}-retry-${match.currentIndex}`
    );
    return { action: "offer_still_active" };
  }

  const rejectedSet = new Set(match.rejectedRiderIds);

  for (let i = match.currentIndex; i < match.candidates.length; i++) {
    const candidate = match.candidates[i];
    if (!candidate) continue;
    if (rejectedSet.has(candidate.riderId)) continue;

    const freshRider = await Rider.findById(candidate.riderId);
    if (!freshRider || !freshRider.isAvailble || !freshRider.isVerified) {
      continue;
    }

    const offerExpiresAt = new Date(Date.now() + OFFER_TIMEOUT_MS);
    const nextIndex = i + 1;

    // Atomic state update guarded against concurrent accept/cancel.
    const claimed = await RiderMatch.findOneAndUpdate(
      {
        orderId,
        status: { $in: ["pending", "offering"] },
        currentIndex: match.currentIndex,
      },
      {
        $set: {
          status: "offering",
          currentRiderId: candidate.riderId,
          currentIndex: nextIndex,
          offerExpiresAt,
        },
      },
      { new: true }
    );

    if (!claimed) {
      return { action: "state_changed_concurrently" };
    }

    const preview = await getOrderOfferPreview(orderId);

    emitToUser(candidate.userId, "order:available", {
      orderId,
      restaurantId,
      offerExpiresAt: offerExpiresAt.toISOString(),
      ...(preview ?? {}),
      ...(!candidate.isFallback
        ? {
            pickupDistanceKm: +(candidate.roadDistanceMeters / 1000).toFixed(2),
            pickupDurationMin: Math.max(
              1,
              Math.round(candidate.durationSeconds / 60)
            ),
          }
        : {}),
    });

    await scheduleNextRound(
      { orderId, restaurantId, location, round: nextIndex },
      OFFER_TIMEOUT_MS,
      `match-${orderId}-${nextIndex}`
    );

    return { action: `offered_${candidate.riderId}` };
  }

  const finalized = await RiderMatch.findOneAndUpdate(
    { orderId, status: { $in: ["pending", "offering"] } },
    {
      $set: {
        status: "delayed",
        currentRiderId: null,
        currentIndex: match.candidates.length,
        offerExpiresAt: null,
      },
    },
    { new: true }
  );

  if (finalized) {
    await markOrderDelayed(orderId);
  }

  return { action: "delayed_exhausted" };
};
