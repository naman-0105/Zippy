import mongoose from "mongoose";
import Address, { AddressType } from "./address.model.js";
import TryCatch from "../../shared/middlewares/tryCatch.js";
import { AuthenticatedRequest } from "../../shared/middlewares/isAuth.js";
import { runInTransaction } from "../../shared/utils/transaction.js";

const DUPLICATE_OTHER_MSG =
  "An address with this name already exists. Please choose a different name.";

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeAddressPayload = (body: any) => {
  const {
    mobile,
    formattedAddress,
    latitude,
    longitude,
    houseNo,
    street,
    landmark,
    city,
    state,
    pincode,
    addressType,
    label,
  } = body;

  const lat = Number(latitude);
  const lng = Number(longitude);

  if (!mobile || !formattedAddress) {
    return {
      ok: false as const,
      status: 400,
      message: "Mobile number and formatted address are required",
    };
  }

  if (
    latitude === undefined ||
    latitude === null ||
    longitude === undefined ||
    longitude === null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return {
      ok: false as const,
      status: 400,
      message: "Valid delivery coordinates are required",
    };
  }

  const allowedTypes: AddressType[] = ["home", "work", "other"];
  const normalizedType: AddressType = allowedTypes.includes(addressType)
    ? addressType
    : "home";

  const trimmedLabel = typeof label === "string" ? label.trim() : "";

  if (normalizedType === "other" && !trimmedLabel) {
    return {
      ok: false as const,
      status: 400,
      message: "Please enter a name for this address.",
    };
  }

  const finalLabel = normalizedType === "other" ? trimmedLabel : "";
  const normalizedLabel =
    normalizedType === "other" ? trimmedLabel.toLowerCase() : "";

  return {
    ok: true as const,
    data: {
      mobile: Number(mobile),
      formattedAddress: String(formattedAddress).trim(),
      houseNo: typeof houseNo === "string" ? houseNo.trim() : "",
      street: typeof street === "string" ? street.trim() : "",
      landmark: typeof landmark === "string" ? landmark.trim() : "",
      city: typeof city === "string" ? city.trim() : "",
      state: typeof state === "string" ? state.trim() : "",
      pincode: typeof pincode === "string" ? pincode.trim() : "",
      addressType: normalizedType,
      label: finalLabel,
      normalizedLabel,
      location: {
        type: "Point" as const,
        coordinates: [lng, lat] as [number, number],
      },
    },
  };
};

const findDuplicateOtherLabel = async (
  userId: string,
  normalizedLabel: string,
  session: mongoose.ClientSession,
  excludeId?: string
) => {
  const filter: Record<string, unknown> = {
    userId,
    addressType: "other",
    $or: [
      { normalizedLabel },
      {
        label: {
          $regex: `^\\s*${escapeRegex(normalizedLabel)}\\s*$`,
          $options: "i",
        },
      },
    ],
  };

  if (excludeId) {
    filter._id = { $ne: excludeId };
  }

  return Address.findOne(filter).session(session);
};

export const addAddress = TryCatch(async (req: AuthenticatedRequest, res) => {
  const user = req.user;
  if (!user) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  const parsed = normalizeAddressPayload(req.body);
  if (!parsed.ok) {
    return res.status(parsed.status).json({ message: parsed.message });
  }

  const userId = user._id.toString();
  const replaceExisting = req.body.replaceExisting === true;
  const payload = parsed.data;

  const outcome = await runInTransaction(async (session) => {
    if (payload.addressType === "home" || payload.addressType === "work") {
      const existing = await Address.findOne({
        userId,
        addressType: payload.addressType,
      })
        .sort({ updatedAt: -1 })
        .session(session);

      if (existing) {
        if (!replaceExisting) {
          const categoryName =
            payload.addressType === "home" ? "Home" : "Work";
          return {
            status: 409,
            body: {
              code: "ADDRESS_TYPE_EXISTS",
              message: `A ${categoryName} address already exists. Do you want to replace it?`,
              existingAddress: existing,
            },
          };
        }

        const updated = await Address.findOneAndUpdate(
          { _id: existing._id, userId },
          { $set: payload },
          { new: true, session }
        );

        return {
          status: 200,
          body: {
            message: "Address updated successfully",
            address: updated,
            replaced: true,
          },
        };
      }
    } else {
      const duplicate = await findDuplicateOtherLabel(
        userId,
        payload.normalizedLabel,
        session
      );
      if (duplicate) {
        return {
          status: 409,
          body: {
            code: "DUPLICATE_LABEL",
            message: DUPLICATE_OTHER_MSG,
          },
        };
      }
    }

    const [created] = await Address.create([{ userId, ...payload }], {
      session,
    });

    return {
      status: 200,
      body: {
        message: "Address Added successfully",
        address: created,
        replaced: false,
      },
    };
  });

  return res.status(outcome.status).json(outcome.body);
});

export const updateAddress = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { id } = req.params;
    if (!id || typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Valid address id is required" });
    }

    const parsed = normalizeAddressPayload(req.body);
    if (!parsed.ok) {
      return res.status(parsed.status).json({ message: parsed.message });
    }

    const userId = user._id.toString();
    const payload = parsed.data;

    const outcome = await runInTransaction(async (session) => {
      const target = await Address.findOne({ _id: id, userId }).session(session);
      if (!target) {
        return { status: 404, body: { message: "Address not found" } };
      }

      if (payload.addressType === "home" || payload.addressType === "work") {
        const conflict = await Address.findOne({
          userId,
          addressType: payload.addressType,
          _id: { $ne: id },
        }).session(session);

        if (conflict) {
          const categoryName =
            payload.addressType === "home" ? "Home" : "Work";
          return {
            status: 409,
            body: {
              code: "ADDRESS_TYPE_EXISTS",
              message: `You already have a ${categoryName} address. Edit or replace that address instead.`,
            },
          };
        }
      } else {
        const duplicate = await findDuplicateOtherLabel(
          userId,
          payload.normalizedLabel,
          session,
          id
        );
        if (duplicate) {
          return {
            status: 409,
            body: {
              code: "DUPLICATE_LABEL",
              message: DUPLICATE_OTHER_MSG,
            },
          };
        }
      }

      const updated = await Address.findOneAndUpdate(
        { _id: id, userId },
        { $set: payload },
        { new: true, session }
      );

      return {
        status: 200,
        body: {
          message: "Address updated successfully",
          address: updated,
        },
      };
    });

    return res.status(outcome.status).json(outcome.body);
  }
);

export const deleteAddress = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const user = req.user;

    if (!user) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const { id } = req.params;

    if (!id) {
      return res.status(400).json({
        message: "id is required",
      });
    }

    const address = await Address.findOne({
      _id: id,
      userId: user._id.toString(),
    });

    if (!address) {
      return res.status(404).json({
        message: "Address not found",
      });
    }

    await address.deleteOne();

    res.json({
      message: "Address deleted Successfully",
    });
  }
);

export const getMyAddresses = TryCatch(
  async (req: AuthenticatedRequest, res) => {
    const user = req.user;

    if (!user) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const addresses = await Address.find({
      userId: user._id.toString(),
    }).sort({ createdAt: -1 });

    res.json(addresses);
  }
);
