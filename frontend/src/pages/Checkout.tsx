import { useEffect, useState } from "react";
import { useAppData } from "../context/AppContext";
import axios from "axios";
import { restaurantService, utilsService } from "../main";
import { useNavigate } from "react-router-dom";
import type { ICart, IMenuItem, IRestaurant } from "../types";
import toast from "react-hot-toast";
import { BiCheckCircle, BiCreditCard, BiLoader } from "react-icons/bi";

interface Address {
  _id: string;
  formattedAddress: string;
  mobile: number;
}

const Checkout = () => {
  const { cart, subTotal, quauntity, fetchCart } = useAppData();

  const [addresses, setAddresses] = useState<Address[]>([]);

  const [selectedAddressId, setselectedAddressId] = useState<string | null>(
    null,
  );

  const [paymentMethod, setPaymentMethod] = useState<"razorpay" | "cod">(
    "razorpay",
  );
  const [loadingAddress, setLoadingAddress] = useState(true);
  const [loadingRazorpay, setLoadingRazorpay] = useState(false);
  const [creatingOrder, setCreatingOrder] = useState(false);

  useEffect(() => {
    const fetchAddresses = async () => {
      if (!cart || cart.length === 0) {
        setLoadingAddress(false);
        return;
      }

      try {
        const { data } = await axios.get(
          `${restaurantService}/api/address/all`,
        );

        setAddresses(data || []);
        if (data && data.length > 0) {
          setselectedAddressId((prev) => prev || data[0]._id);
        }
      } catch (error) {
        console.log(error);
      } finally {
        setLoadingAddress(false);
      }
    };

    fetchAddresses();
  }, [cart]);

  const useDemoAddressHandler = async () => {
    try {
      setLoadingAddress(true);
      await axios.post(`${restaurantService}/api/address/new`, {
        formattedAddress: "Gnan Marg, Sri City, Andhra Pradesh 517646, India",
        mobile: 9876543210,
        latitude: 13.5558,
        longitude: 80.0272,
      });
      const { data } = await axios.get(`${restaurantService}/api/address/all`);
      setAddresses(data || []);
      if (data && data.length > 0) {
        setselectedAddressId(data[data.length - 1]._id);
      }
      toast.success("Demo address selected");
    } catch {
      toast.error("Failed to add demo address");
    } finally {
      setLoadingAddress(false);
    }
  };

  const navigate = useNavigate();

  if (!cart || cart.length === 0) {
    return (
      <div className="flex min-h-[60vh] item-center justify-center">
        <p className="text-gray-500 text-lg">Your cart is empty</p>
      </div>
    );
  }

  const restaurant = cart[0].restaurantId as IRestaurant;

  const deliveryFee = subTotal < 250 ? 49 : 0;

  const platformFee = 7;

  const grandTotal = subTotal + deliveryFee + platformFee;

  const createOrder = async () => {
    if (!selectedAddressId) return null;

    setCreatingOrder(true);
    try {
      const { data } = await axios.post(`${restaurantService}/api/order/new`, {
        paymentMethod: "razorpay",
        addressId: selectedAddressId,
      });

      return data;
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to create Order");
      return null;
    } finally {
      setCreatingOrder(false);
    }
  };

  const payWithRazorpay = async () => {
    if (!selectedAddressId) {
      toast.error("Please select a delivery address");
      return;
    }

    try {
      setLoadingRazorpay(true);

      const order = await createOrder();
      if (!order) {
        setLoadingRazorpay(false);
        return;
      }

      const { orderId, amount } = order;

      const { data } = await axios.post(`${utilsService}/api/payment/create`, {
        orderId,
      });

      const { razorpayOrderId, key } = data;

      const options = {
        key,
        amount: Math.round(amount * 100),
        currency: "INR",
        name: "Zippy",
        description: "Food Order Payment",
        order_id: razorpayOrderId,

        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await axios.post(`${utilsService}/api/payment/verify`, {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              orderId,
            });

            await fetchCart();
            toast.success("Payment successful 🎉");
            navigate("/paymentsuccess/" + response.razorpay_payment_id);
          } catch {
            toast.error(
              "Payment verification failed. If money was deducted, your order will update shortly.",
            );
          } finally {
            setLoadingRazorpay(false);
          }
        },
        modal: {
          ondismiss: () => {
            setLoadingRazorpay(false);
            toast(
              "Payment cancelled. Your cart is saved. You can try again whenever you're ready.",
              { icon: "🛒" },
            );
          },
        },
        theme: {
          color: "#ea580c",
        },
      };

      const razorpay = new (window as any).Razorpay(options);

      razorpay.on("payment.failed", (response: any) => {
        setLoadingRazorpay(false);
        const failureReason =
          response?.error?.description ||
          response?.error?.reason ||
          "Payment failed. Your cart is saved, please try again.";
        toast.error(failureReason);
      });

      razorpay.open();
    } catch (error: any) {
      console.error("Razorpay initiation error:", error);
      toast.error(
        error?.response?.data?.message ||
          "Payment initiation failed. Please try again.",
      );
      setLoadingRazorpay(false);
    }
  };

  const placeCodOrder = async () => {
    if (!selectedAddressId) {
      toast.error("Please select a delivery address");
      return;
    }

    setCreatingOrder(true);
    try {
      const { data } = await axios.post(`${restaurantService}/api/order/new`, {
        paymentMethod: "cod",
        addressId: selectedAddressId,
      });

      await fetchCart();
      toast.success("Order placed successfully 🎉");
      navigate(`/order/${data.orderId}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to place COD order");
    } finally {
      setCreatingOrder(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
        Checkout
      </h1>

      <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
        <h2 className="text-xl font-bold text-slate-800">{restaurant.name}</h2>
        <p className="mt-1 text-sm font-medium text-slate-500">
          {restaurant.autoLocation.formattedAddress}
        </p>
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-100 bg-white p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-800">Delivery Address</h3>
          {addresses.length > 0 && (
            <button
              type="button"
              onClick={() => navigate("/address")}
              className="text-xs font-bold text-orange-600 hover:text-orange-700"
            >
              + Add New
            </button>
          )}
        </div>

        {loadingAddress ? (
          <p className="text-sm font-medium text-slate-500">
            Loading addresses...
          </p>
        ) : addresses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center sm:text-left sm:flex sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-slate-800">
                No delivery address saved yet
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose a delivery address within the restaurant area to
                continue.
              </p>
            </div>
            <div className="mt-3 sm:mt-0 flex flex-wrap gap-2 justify-center sm:justify-start">
              <button
                type="button"
                onClick={useDemoAddressHandler}
                className="rounded-lg bg-orange-50 border border-orange-200 px-3.5 py-2 text-xs font-bold text-orange-700 hover:bg-orange-100"
              >
                Use Demo Address
              </button>
              <button
                type="button"
                onClick={() => navigate("/address")}
                className="rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                + Add Custom Address
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {addresses.map((add) => (
              <label
                key={add._id}
                className={`flex cursor-pointer gap-4 rounded-xl border p-4 transition-all duration-200 ${
                  selectedAddressId === add._id
                    ? "border-orange-500 bg-orange-50/50 shadow-sm ring-1 ring-orange-500"
                    : "border-slate-200 hover:border-orange-200 hover:bg-stone-50"
                }`}
              >
                <div className="flex h-5 items-center">
                  <input
                    type="radio"
                    className="h-4 w-4 text-orange-600 focus:ring-orange-500"
                    checked={selectedAddressId === add._id}
                    onChange={() => setselectedAddressId(add._id)}
                  />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    {add.formattedAddress}
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    {add.mobile}
                  </p>
                </div>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-5 rounded-2xl border border-slate-100 bg-white p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
        <h3 className="text-lg font-bold text-slate-800">Order Summary</h3>

        <div className="space-y-3">
          {cart.map((cartItem: ICart) => {
            const item = cartItem.itemId as IMenuItem;
            return (
              <div
                className="flex justify-between text-sm font-medium text-slate-700"
                key={cartItem._id}
              >
                <span>
                  {item.name}{" "}
                  <span className="text-slate-400">x {cartItem.quauntity}</span>
                </span>
                <span className="font-bold text-slate-800">
                  ₹{item.price * cartItem.quauntity}
                </span>
              </div>
            );
          })}
        </div>

        <hr className="border-slate-100" />

        <div className="space-y-2">
          <div className="flex justify-between text-sm font-medium text-slate-600">
            <span>Items ({quauntity})</span>
            <span>₹{subTotal}</span>
          </div>
          <div className="flex justify-between text-sm font-medium text-slate-600">
            <span>Delivery Fee</span>
            <span
              className={deliveryFee === 0 ? "font-bold text-emerald-500" : ""}
            >
              {deliveryFee === 0 ? "Free" : `₹${deliveryFee}`}
            </span>
          </div>
          <div className="flex justify-between text-sm font-medium text-slate-600">
            <span>Platform Fee</span>
            <span>₹{platformFee}</span>
          </div>
        </div>

        {subTotal < 250 && (
          <div className="rounded-lg bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-700">
            Add items worth ₹{250 - subTotal} more to get Free delivery
          </div>
        )}

        <div className="flex justify-between border-t border-slate-100 pt-4 text-lg font-extrabold text-slate-900">
          <span>Grand Total</span>
          <span>₹{grandTotal}</span>
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-100 bg-white p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
        <h3 className="text-lg font-bold text-slate-800">Payment Method</h3>

        <div className="grid gap-3 sm:grid-cols-2">
          <label
            className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition-all ${
              paymentMethod === "razorpay"
                ? "border-orange-500 bg-orange-50/50 shadow-sm ring-1 ring-orange-500"
                : "border-slate-200 hover:border-orange-200 hover:bg-stone-50"
            }`}
          >
            <input
              type="radio"
              name="paymentMethod"
              className="h-4 w-4 text-orange-600 focus:ring-orange-500"
              checked={paymentMethod === "razorpay"}
              onChange={() => setPaymentMethod("razorpay")}
            />
            <div>
              <p className="text-sm font-bold text-slate-800">Online Payment</p>
              <p className="text-xs text-slate-500">
                UPI, Cards, NetBanking via Razorpay
              </p>
            </div>
          </label>

          <label
            className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition-all ${
              paymentMethod === "cod"
                ? "border-orange-500 bg-orange-50/50 shadow-sm ring-1 ring-orange-500"
                : "border-slate-200 hover:border-orange-200 hover:bg-stone-50"
            }`}
          >
            <input
              type="radio"
              name="paymentMethod"
              className="h-4 w-4 text-orange-600 focus:ring-orange-500"
              checked={paymentMethod === "cod"}
              onChange={() => setPaymentMethod("cod")}
            />
            <div>
              <p className="text-sm font-bold text-slate-800">
                Cash on Delivery
              </p>
              <p className="text-xs text-slate-500">Pay cash upon delivery</p>
            </div>
          </label>
        </div>

        <div>
          {paymentMethod === "razorpay" ? (
            <button
              disabled={!selectedAddressId || loadingRazorpay || creatingOrder}
              onClick={payWithRazorpay}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3.5 text-sm font-bold text-white shadow-md shadow-orange-200 transition-all hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingRazorpay || creatingOrder ? (
                <BiLoader size={18} className="animate-spin" />
              ) : (
                <BiCreditCard size={18} />
              )}
              Pay With Razorpay
            </button>
          ) : (
            <button
              disabled={!selectedAddressId || creatingOrder}
              onClick={placeCodOrder}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3.5 text-sm font-bold text-white shadow-md shadow-orange-200 transition-all hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creatingOrder ? (
                <BiLoader size={18} className="animate-spin" />
              ) : (
                <BiCheckCircle size={18} />
              )}
              Place Cash on Delivery Order
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Checkout;
