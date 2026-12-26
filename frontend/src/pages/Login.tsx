import axios from "axios";
import { useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { authService } from "../main";
import toast from "react-hot-toast";
import { useGoogleLogin } from "@react-oauth/google";
import { FcGoogle } from "react-icons/fc";
import { useAppData } from "../context/AppContext";

const Login = () => {
  const [loading, setLoading] = useState(false);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const { setUser, setIsAuth, setDemoLocation } = useAppData();

  const roleParam = searchParams.get("role");
  const targetRole =
    roleParam === "seller" || roleParam === "rider" || roleParam === "customer"
      ? roleParam
      : "customer";

  const getTitle = () => {
    if (targetRole === "seller") return "Restaurant Partner Login";
    if (targetRole === "rider") return "Rider Login";
    return "Login to Zippy";
  };

  const getSubtitle = () => {
    if (targetRole === "seller")
      return "Sign in to manage your restaurant, menu and orders.";
    if (targetRole === "rider")
      return "Sign in to start receiving delivery orders.";
    return "Log in or sign up to order your favorite food.";
  };

  const responseGoogle = async (authResult: any) => {
    setLoading(true);
    try {
      const result = await axios.post(`${authService}/api/auth/login`, {
        code: authResult["code"],
      });

      let loggedInUser = result.data.user;

      if (!loggedInUser.role) {
        try {
          const roleRes = await axios.put(
            `${authService}/api/auth/add/role`,
            { role: targetRole }
          );
          loggedInUser = roleRes.data.user;
        } catch (roleErr) {
          console.error("Failed to assign role:", roleErr);
        }
      }

      toast.success(result.data.message || "Logged in successfully");
      setUser(loggedInUser);
      setIsAuth(true);
      navigate("/");
    } catch (error) {
      console.error(error);
      toast.error("Problem while logging in");
    } finally {
      setLoading(false);
    }
  };

  const loginAsDemo = async () => {
    setLoading(true);
    try {
      const result = await axios.post(`${authService}/api/auth/demo-login`, {
        role: targetRole,
      });

      const loggedInUser = result.data.user;
      toast.success(result.data.message || "Logged in as Demo User");
      setUser(loggedInUser);
      setIsAuth(true);
      if (targetRole === "customer") {
        setDemoLocation();
      }
      navigate("/");
    } catch (error) {
      console.error(error);
      toast.error("Problem with demo login");
    } finally {
      setLoading(false);
    }
  };

  const googleLogin = useGoogleLogin({
    onSuccess: responseGoogle,
    onError: () => {
      toast.error("Google Login Failed");
    },
    flow: "auth-code",
  });

  return (
    <div className="flex min-h-[calc(100vh-65px)] items-center justify-center bg-[#fafaf9] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-xs sm:p-10">
        <div className="mb-8 flex flex-col items-center text-center">
          <Link
            to="/"
            className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-orange-600 text-xl font-bold text-white shadow-xs transition hover:bg-orange-700"
          >
            Z
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">
            {getTitle()}
          </h1>
          <p className="mt-2 text-sm text-stone-500">{getSubtitle()}</p>
        </div>

        <button
          onClick={() => googleLogin()}
          disabled={loading}
          className="flex w-full items-center justify-center gap-3 rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 shadow-xs transition-colors hover:bg-stone-50 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <FcGoogle size={20} />
          {loading ? "Signing in..." : "Continue with Google"}
        </button>

        <div className="my-4 flex items-center gap-2">
          <div className="h-px flex-1 bg-stone-200"></div>
          <span className="text-[11px] font-semibold uppercase text-stone-400">
            or preview
          </span>
          <div className="h-px flex-1 bg-stone-200"></div>
        </div>

        <button
          type="button"
          onClick={loginAsDemo}
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-50 border border-orange-200 px-4 py-3 text-sm font-bold text-orange-700 shadow-xs transition-colors hover:bg-orange-100 disabled:opacity-60"
        >
          Demo Login ({targetRole})
        </button>

        {targetRole !== "customer" && (
          <div className="mt-6 text-center text-xs">
            <Link
              to="/login?role=customer"
              className="font-medium text-stone-500 hover:text-orange-600"
            >
              ← Back to customer login
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};

export default Login;
