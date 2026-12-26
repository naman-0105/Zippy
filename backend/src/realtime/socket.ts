import { Server } from "socket.io";
import http from "http";
import jwt, { JwtPayload } from "jsonwebtoken";
import { env } from "../config/env.js";
import { AuthUser } from "../shared/middlewares/isAuth.js";

export interface SocketAuthGuards {
  verifyRestaurantOwner?: (
    userId: string,
    restaurantId: string
  ) => Promise<boolean>;

  getOrderCustomerForAssignedRider?: (
    orderId: string,
    riderUserId: string
  ) => Promise<string | null>;
}

let io: Server | null = null;
let socketGuards: SocketAuthGuards = {};

const parseCookies = (cookieHeader?: string): Record<string, string> => {
  if (!cookieHeader) return {};

  return Object.fromEntries(
    cookieHeader
      .split(";")
      .map((c) => c.trim())
      .filter(Boolean)
      .map((c) => {
        const [key, ...v] = c.split("=");
        return [key, decodeURIComponent(v.join("="))];
      })
  );
};

export const initSocket = (
  server: http.Server,
  guards?: SocketAuthGuards
): Server => {
  if (guards) {
    socketGuards = { ...socketGuards, ...guards };
  }

  io = new Server(server, {
    cors: {
      origin: env.frontendUrl,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const token = cookies.accessToken;

      if (!token) {
        return next(new Error("Unauthorized"));
      }

      if (!env.jwtSecret) {
        return next(new Error("Server configuration error"));
      }

      const decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;

      if (!decoded || !decoded.user) {
        return next(new Error("Unauthorized"));
      }

      socket.data.user = decoded.user as AuthUser;
      next();
    } catch (error) {
      console.error("Socket auth failed:", error);
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user as AuthUser | undefined;

    if (!user?._id) {
      socket.disconnect();
      return;
    }

    const userId = String(user._id);
    socket.join(`user:${userId}`);

    if (user.restaurantId) {
      socket.join(`restaurant:${String(user.restaurantId)}`);
    }

    console.log(`User connected: ${userId}`);

    socket.on("join:restaurant", async (restaurantId: unknown) => {
      if (typeof restaurantId !== "string" || !restaurantId.trim()) {
        return;
      }

      const targetId = restaurantId.trim();

      try {
        const tokenRestaurantId = user.restaurantId
          ? String(user.restaurantId)
          : null;

        let allowed = tokenRestaurantId === targetId;

        if (!allowed && socketGuards.verifyRestaurantOwner) {
          allowed = await socketGuards.verifyRestaurantOwner(userId, targetId);
        }

        if (!allowed) {
          console.warn(
            `Blocked unauthorized join:restaurant by user ${userId} for restaurant ${targetId}`
          );
          socket.emit("socket:error", {
            event: "join:restaurant",
            message: "Forbidden: not the owner of this restaurant",
          });
          return;
        }

        socket.join(`restaurant:${targetId}`);
        console.log(`User ${userId} joined room: restaurant:${targetId}`);
      } catch (error) {
        console.error("join:restaurant ownership check failed:", error);
      }
    });

    socket.on(
      "rider:location",
      async (data: {
        orderId?: unknown;
        latitude?: unknown;
        longitude?: unknown;
      }) => {
        try {
          if (user.role !== "rider") {
            return;
          }

          const orderId =
            typeof data?.orderId === "string" ? data.orderId.trim() : "";
          const latitude = Number(data?.latitude);
          const longitude = Number(data?.longitude);

          if (
            !orderId ||
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180
          ) {
            return;
          }

          if (!socketGuards.getOrderCustomerForAssignedRider) {
            return;
          }

          const customerUserId =
            await socketGuards.getOrderCustomerForAssignedRider(
              orderId,
              userId
            );

          if (!customerUserId) {
            console.warn(
              `Blocked unauthorized rider:location by user ${userId} for order ${orderId}`
            );
            return;
          }

          io?.to(`user:${customerUserId}`).emit("rider:location", {
            latitude,
            longitude,
          });
        } catch (error) {
          console.error("rider:location handler failed:", error);
        }
      }
    );

    socket.on("disconnect", () => {
      console.log(`User disconnected: ${userId}`);
    });
  });

  return io;
};

export const getIO = (): Server => {
  if (!io) {
    throw new Error("Socket.io not initialized");
  }

  return io;
};

export const emitToRoom = (
  room: string,
  event: string,
  payload: unknown = {}
): void => {
  if (!io) {
    console.warn(`Socket.io not initialized; skipped emit ${event} -> ${room}`);
    return;
  }

  io.to(room).emit(event, payload);
};

export const emitToUser = (
  userId: string,
  event: string,
  payload: unknown = {}
): void => {
  emitToRoom(`user:${userId}`, event, payload);
};

export const emitToRestaurant = (
  restaurantId: string,
  event: string,
  payload: unknown = {}
): void => {
  emitToRoom(`restaurant:${restaurantId}`, event, payload);
};
