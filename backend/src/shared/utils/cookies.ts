import { CookieOptions } from "express";
import { env } from "../../config/env.js";

export const ACCESS_TOKEN_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes
export const REFRESH_TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const buildBaseCookieOptions = (path: string): CookieOptions => {
  const options: CookieOptions = {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax",
    path,
  };

  if (env.isProduction) {
    options.domain = env.cookieDomain || ".zippy.namangoyal.dev";
  }

  return options;
};

export const getAccessCookieOptions = (): CookieOptions => ({
  ...buildBaseCookieOptions("/"),
  maxAge: ACCESS_TOKEN_MAX_AGE_MS,
});

export const getRefreshCookieOptions = (): CookieOptions => ({
  ...buildBaseCookieOptions("/api/auth"),
  maxAge: REFRESH_TOKEN_MAX_AGE_MS,
});

export const getClearAccessCookieOptions = (): CookieOptions =>
  buildBaseCookieOptions("/");

export const getClearRefreshCookieOptions = (): CookieOptions =>
  buildBaseCookieOptions("/api/auth");

export const getCookieOptions = getAccessCookieOptions;
