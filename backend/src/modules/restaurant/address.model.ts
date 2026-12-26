import mongoose, { Schema, Document } from "mongoose";

export type AddressType = "home" | "work" | "other";

export interface IAddress extends Document {
  userId: string;
  mobile: number;
  formattedAddress: string;
  houseNo?: string;
  street?: string;
  landmark?: string;
  city?: string;
  state?: string;
  pincode?: string;
  addressType?: AddressType;
  label?: string;
  normalizedLabel?: string;
  location: {
    type: "Point";
    coordinates: [number, number];
  };
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IAddress>(
  {
    userId: {
      type: String,
      required: true,
    },
    mobile: {
      type: Number,
      required: true,
    },
    formattedAddress: {
      type: String,
      required: true,
    },
    houseNo: {
      type: String,
      trim: true,
      default: "",
    },
    street: {
      type: String,
      trim: true,
      default: "",
    },
    landmark: {
      type: String,
      trim: true,
      default: "",
    },
    city: {
      type: String,
      trim: true,
      default: "",
    },
    state: {
      type: String,
      trim: true,
      default: "",
    },
    pincode: {
      type: String,
      trim: true,
      default: "",
    },
    addressType: {
      type: String,
      enum: ["home", "work", "other"],
      default: "home",
    },
    label: {
      type: String,
      trim: true,
      default: "",
    },
    normalizedLabel: {
      type: String,
      trim: true,
      default: "",
    },
    location: {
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
  },
  {
    timestamps: true,
  }
);

schema.index({ location: "2dsphere" });
schema.index({ userId: 1, addressType: 1, normalizedLabel: 1 });

export default mongoose.model<IAddress>("Address", schema);
