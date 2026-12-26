import mongoose, { Schema, Document } from "mongoose";

export interface IOrder extends Document {
  userId: string;
  restaurantId: string;
  restaurantName: string;
  riderId?: string | null;
  riderPhone: number | null;
  riderName: string | null;
  distance: number;
  deliveryDistanceKm?: number;
  riderAmount: number;

  items: {
    itemId: string;
    name: string;
    price: number;
    quauntity: number;
  }[];

  subtotal: number;
  deliveryFee: number;
  platfromFee: number;
  totalAmount: number;

  addressId: string;

  deliveryAddress: {
    fromattedAddress: string;
    mobile: number;
    latitude: number;
    longitude: number;
  };

  status:
    | "placed"
    | "accepted"
    | "preparing"
    | "ready_for_rider"
    | "rider_assigned"
    | "picked_up"
    | "delivered"
    | "cancelled"
    | "delayed";

  paymentMethod: "razorpay" | "cod";
  paymentStatus: "pending" | "paid" | "failed";
  razorpayOrderId?: string | null;

  deliveryOtp: string;
  deliveryOtpVerified: boolean;
  deliveryOtpVerifiedAt: Date | null;
  deliveredAt: Date | null;

  expiresAt?: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

const OrderSchema = new Schema<IOrder>(
  {
    userId: {
      type: String,
      required: true,
    },
    restaurantId: {
      type: String,
      required: true,
    },
    restaurantName: {
      type: String,
      required: true,
    },
    riderId: {
      type: String,
      default: null,
    },
    riderName: {
      type: String,
      default: null,
    },
    riderPhone: {
      type: Number,
      default: null,
    },
    riderAmount: {
      type: Number,
      required: true,
    },
    distance: {
      type: Number,
      required: true,
    },
    deliveryDistanceKm: {
      type: Number,
    },

    items: [
      {
        itemId: String,
        name: String,
        price: Number,
        quauntity: Number,
      },
    ],

    subtotal: Number,
    deliveryFee: Number,
    platfromFee: Number,
    totalAmount: Number,

    addressId: {
      type: String,
      required: true,
    },

    deliveryAddress: {
      fromattedAddress: { type: String, required: true },
      mobile: { type: Number, required: true },
      latitude: Number,
      longitude: Number,
    },

    status: {
      type: String,
      enum: [
        "placed",
        "accepted",
        "preparing",
        "ready_for_rider",
        "rider_assigned",
        "picked_up",
        "delivered",
        "cancelled",
        "delayed",
      ],
      default: "placed",
    },

    paymentMethod: {
      type: String,
      enum: ["razorpay", "cod"],
      default: "razorpay",
      required: true,
    },
    razorpayOrderId: {
      type: String,
      default: null,
    },

    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed"],
      default: "pending",
    },

    deliveryOtp: {
      type: String,
      required: true,
    },
    deliveryOtpVerified: {
      type: Boolean,
      default: false,
    },
    deliveryOtpVerifiedAt: {
      type: Date,
      default: null,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },

    expiresAt: {
      type: Date,
      index: { expireAfterSeconds: 0 },
    },
  },
  {
    timestamps: true,
  }
);

OrderSchema.index(
  { riderId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      riderId: { $type: "string" },
      status: { $in: ["rider_assigned", "picked_up"] },
    },
  }
);

export default mongoose.model<IOrder>("Order", OrderSchema);
