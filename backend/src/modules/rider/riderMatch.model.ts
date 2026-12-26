import mongoose, { Schema, Document } from "mongoose";

export interface IMatchCandidate {
  riderId: string;
  userId: string;
  roadDistanceMeters: number;
  durationSeconds: number;
  isFallback: boolean;
}

export type RiderMatchStatus =
  | "pending"
  | "offering"
  | "assigned"
  | "delayed"
  | "cancelled";

export interface IRiderMatch extends Document {
  orderId: string;
  restaurantId: string;
  restaurantLocation: {
    type: "Point";
    coordinates: [number, number];
  };
  candidates: IMatchCandidate[];
  currentIndex: number;
  currentRiderId: string | null;
  offerExpiresAt: Date | null;
  rejectedRiderIds: string[];
  status: RiderMatchStatus;
  createdAt: Date;
  updatedAt: Date;
}

const MatchCandidateSchema = new Schema<IMatchCandidate>(
  {
    riderId: { type: String, required: true },
    userId: { type: String, required: true },
    roadDistanceMeters: { type: Number, required: true },
    durationSeconds: { type: Number, required: true },
    isFallback: { type: Boolean, default: false },
  },
  { _id: false }
);

const RiderMatchSchema = new Schema<IRiderMatch>(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    restaurantId: {
      type: String,
      required: true,
    },
    restaurantLocation: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },
      coordinates: {
        type: [Number],
        required: true,
      },
    },
    candidates: {
      type: [MatchCandidateSchema],
      default: [],
    },
    currentIndex: {
      type: Number,
      default: 0,
    },
    currentRiderId: {
      type: String,
      default: null,
    },
    offerExpiresAt: {
      type: Date,
      default: null,
    },
    rejectedRiderIds: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ["pending", "offering", "assigned", "delayed", "cancelled"],
      default: "pending",
    },
  },
  {
    timestamps: true,
  }
);

export const RiderMatch = mongoose.model<IRiderMatch>(
  "RiderMatch",
  RiderMatchSchema
);
export default RiderMatch;
