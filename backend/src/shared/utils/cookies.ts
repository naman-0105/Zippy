import { CookieOptions } from "express";
import { env } from "../../config/env.js";

export const getCookieOptions = (): CookieOptions => {
  const options: CookieOptions = {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    path: "/",
    maxAge: 15 * 24 * 60 * 60 * 1000, // 15 days
  };

  if (env.isProduction) {
    options.domain = env.cookieDomain || ".zippy.namangoyal.dev";
  }

  return options;
};
