import { Request, Response } from "express";
import { getRazorpay } from "../../config/razorpay.js";
import { env } from "../../config/env.js";
import { AuthenticatedRequest } from "../../shared/middlewares/isAuth.js";
import { runInTransaction } from "../../shared/utils/transaction.js";
import {
  emitOrderNew,
  getOrderForPayment,
  getOrderMetaForPaymentVerification,
  markOrderAsPaidAndClearCart,
  storeRazorpayOrderId,
} from "../order/order.service.js";
import {
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from "./payment.verify.js";
import PaymentEvent from "./paymentEvent.model.js";
import { IOrder } from "../order/order.model.js";

export const createRazorpayOrder = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const userId = req.user?._id?.toString();
    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const { orderId } = req.body;
    if (!orderId || typeof orderId !== "string") {
      return res.status(400).json({ message: "orderId is required" });
    }

    const orderResult = await getOrderForPayment(orderId);
    if (!orderResult.ok) {
      return res
        .status(orderResult.status)
        .json({ message: orderResult.message });
    }

    if (orderResult.data.userId !== userId) {
      return res
        .status(403)
        .json({ message: "You are not allowed to pay for this order" });
    }

    const razorpay = getRazorpay();
    const razorpayOrder = await razorpay.orders.create({
      amount: Math.round(orderResult.data.amount * 100),
      currency: "INR",
      receipt: orderId,
      notes: { orderId },
    });

    await storeRazorpayOrderId(orderId, razorpayOrder.id);

    return res.json({
      razorpayOrderId: razorpayOrder.id,
      key: env.razorpayKeyId,
    });
  } catch (error: any) {
    console.error("Failed to create Razorpay order:", error?.message || error);
    return res.status(500).json({
      message: "Failed to create Razorpay order",
    });
  }
};

export const verifyRazorpayPayment = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const userId = req.user?._id?.toString();
    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      orderId,
    } = req.body;

    if (!orderId || typeof orderId !== "string") {
      return res.status(400).json({ message: "orderId is required" });
    }

    const orderMeta = await getOrderMetaForPaymentVerification(orderId);
    if (!orderMeta) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (orderMeta.userId !== userId) {
      return res
        .status(403)
        .json({ message: "You are not allowed to verify this order" });
    }

    if (orderMeta.paymentMethod === "cod") {
      return res
        .status(400)
        .json({ message: "Razorpay payment is not available for COD orders" });
    }

    if (
      orderMeta.razorpayOrderId &&
      orderMeta.razorpayOrderId !== razorpay_order_id
    ) {
      return res.status(400).json({ message: "Payment verification failed" });
    }

    const isValid = verifyRazorpaySignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    );

    if (!isValid) {
      return res.status(400).json({
        message: "Payment verification failed",
      });
    }

    const result = await runInTransaction((session) =>
      markOrderAsPaidAndClearCart(orderId, session)
    );

    if (result.notFound) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (result.isCod) {
      return res
        .status(400)
        .json({ message: "Razorpay payment is not available for COD orders" });
    }

    if (result.success && !result.alreadyPaid && result.order) {
      emitOrderNew(result.order);
    }

    return res.json({
      message: "Payment verified successfully",
    });
  } catch (error: any) {
    console.error("Payment verification error:", error?.message || error);
    return res.status(500).json({
      message: "Payment verification error",
    });
  }
};

export const razorpayWebhook = async (req: Request, res: Response) => {
  try {
    const signature = req.headers["x-razorpay-signature"] as string | undefined;
    const webhookSecret = env.razorpayWebhookSecret;

    if (!signature || !webhookSecret) {
      return res.status(400).json({
        message: "Missing webhook signature or secret",
      });
    }

    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({
        message: "Raw webhook body is required for signature verification",
      });
    }

    const isValid = verifyRazorpayWebhookSignature(
      req.body,
      signature,
      webhookSecret
    );

    if (!isValid) {
      return res.status(400).json({
        message: "Invalid webhook signature",
      });
    }

    let body: any;
    try {
      body = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.status(400).json({
        message: "Invalid JSON webhook payload",
      });
    }

    const event: string | undefined = body.event;
    const paymentEntity = body.payload?.payment?.entity;
    const orderEntity = body.payload?.order?.entity;

    const eventId =
      (req.headers["x-razorpay-event-id"] as string | undefined) ||
      body.event_id ||
      body.id ||
      (paymentEntity?.id || orderEntity?.id
        ? `${event || "unknown"}:${paymentEntity?.id || orderEntity?.id}`
        : "");

    if (!eventId) {
      return res.status(400).json({
        message: "Missing webhook event identifier",
      });
    }

    let duplicate = false;
    let paidOrder: IOrder | null = null;

    try {
      await runInTransaction(async (session) => {
        const existingEvent = await PaymentEvent.findOne({ eventId }).session(
          session
        );
        if (existingEvent) {
          duplicate = true;
          return;
        }

        await PaymentEvent.create(
          [
            {
              eventId,
              eventType: event || "unknown",
              provider: "razorpay",
              processedAt: new Date(),
            },
          ],
          { session }
        );

        switch (event) {
          case "payment.captured":
          case "order.paid": {
            const orderId =
              paymentEntity?.notes?.orderId ||
              paymentEntity?.receipt ||
              orderEntity?.notes?.orderId ||
              orderEntity?.receipt;

            if (orderId && typeof orderId === "string") {
              const result = await markOrderAsPaidAndClearCart(
                orderId,
                session
              );

              if (result.isCod) {
                console.warn(
                  `Ignoring Razorpay webhook ${eventId} for COD order ${orderId}`
                );
                return;
              }

              if (result.success && !result.alreadyPaid && result.order) {
                paidOrder = result.order;
              }
            }
            break;
          }

          case "payment.failed": {
            break;
          }

          default:
            break;
        }
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        return res.status(200).json({
          message: "Webhook already processed",
        });
      }
      throw err;
    }

    if (duplicate) {
      return res.status(200).json({
        message: "Webhook already processed",
      });
    }

    if (paidOrder) {
      emitOrderNew(paidOrder);
    }

    return res.status(200).json({
      message: "Webhook processed successfully",
    });
  } catch (error: any) {
    console.error("Webhook processing error:", error?.message || error);
    return res.status(500).json({
      message: "Webhook processing error",
    });
  }
};
