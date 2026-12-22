import crypto from "crypto";
import { env } from "../../config/env.js";

const safeCompareHex = (expectedHex: string, receivedHex: string): boolean => {
  if (typeof receivedHex !== "string" || !receivedHex) {
    return false;
  }

  const expected = Buffer.from(expectedHex, "utf8");
  const received = Buffer.from(receivedHex, "utf8");

  if (expected.length !== received.length) {
    return false;
  }

  return crypto.timingSafeEqual(expected, received);
};

export const verifyRazorpaySignature = (
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string = env.razorpayKeySecret
): boolean => {
  if (!orderId || !paymentId || !signature || !secret) {
    return false;
  }

  const body = `${orderId}|${paymentId}`;
  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(body)
    .digest("hex");

  return safeCompareHex(expectedSignature, signature);
};

export const verifyRazorpayWebhookSignature = (
  rawBody: Buffer | string,
  signature: string,
  secret: string = env.razorpayWebhookSecret
): boolean => {
  if (!rawBody || !signature || !secret) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  return safeCompareHex(expectedSignature, signature);
};
