import { Request, Response, NextFunction } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import { env } from "../../config/env.js";

export interface AuthUser {
  _id: string;
  role: string | null;
  restaurantId?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser | null;
}

export const isAuth = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  try {
    const token = req.cookies?.accessToken;

    if (!token) {
      res.status(401).json({
        message: "Authentication required",
      });
      return;
    }

    if (!env.jwtSecret) {
      console.error("JWT_SEC environment variable is not set");
      res.status(500).json({
        message: "Server configuration error",
      });
      return;
    }

    const decodedValue = jwt.verify(token, env.jwtSecret) as JwtPayload;

    if (!decodedValue || !decodedValue.user) {
      res.status(401).json({
        message: "Invalid Token",
      });
      return;
    }

    req.user = decodedValue.user as AuthUser;
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      res.status(401).json({
        message: "Token expired - Please login again",
      });
    } else if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({
        message: "Invalid token - Please login again",
      });
    } else {
      res.status(401).json({
        message: "Authentication error",
      });
    }
  }
};

export const isSeller = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user) {
    res.status(401).json({
      message: "Authentication required",
    });
    return;
  }

  if (req.user.role !== "seller") {
    res.status(401).json({
      message: "You are not authorized seller",
    });
    return;
  }

  next();
};

export const isAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user) {
    res.status(401).json({
      message: "Please Login",
    });
    return;
  }

  if (req.user.role !== "admin") {
    res.status(403).json({
      message: "Access denied",
    });
    return;
  }

  next();
};
