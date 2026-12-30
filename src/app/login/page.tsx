"use client";

import React, { useState } from "react";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import { Shield, Lock, User, AlertCircle, ArrowRight, Eye, EyeOff, Smartphone, KeyRound, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";

type OfficerCard = {
  id: string;
  pno?: string;
  idLabel?: string;
  name: string;
  roleDisplay: string;
  district: string;
  stationName: string;
};

export default function LoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, sessionUser, enterViewAs } = useAuth();
  const [pickerEnabled, setPickerEnabled] = useState(false);
  const [localAutoAdmin, setLocalAutoAdmin] = useState(false);
  const [officers, setOfficers] = useState<OfficerCard[]>([]);
  const [loadingOfficers, setLoadingOfficers] = useState(true);
  const [officerLoadError, setOfficerLoadError] = useState(false);
  const [selectedStation, setSelectedStation] = useState("");
  const [officerSearch, setOfficerSearch] = useState("");
  const pinInput = React.useRef<HTMLInputElement>(null);
  const isDeveloper = isAuthenticated && sessionUser.id === "cms_developer_admin";
  const showOfficerPicker = pickerEnabled || (localAutoAdmin && isDeveloper);
  React.useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" }).then(response => response.json()).then(data => {
      setPickerEnabled(data.officerPickerEnabled === true);
      setLocalAutoAdmin(data.localAutoAdmin === true);
    }).catch(() => {});
  }, []);
  React.useEffect(() => {
    if (!showOfficerPicker) return;
    const controller = new AbortController();
    fetch("/api/admin/accounts?view=officer-switcher", { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Could not load officer accounts.");
        const data = await response.json();
        if (!controller.signal.aborted) setOfficers(data.officers);
      })
      .catch(() => { if (!controller.signal.aborted) setOfficerLoadError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoadingOfficers(false); });
    return () => controller.abort();
  }, [isDeveloper, showOfficerPicker]);
  const [pno, setPno] = useState("");
  const [pin, setPin] = useState("");
  const [rememberDevice, setRememberDevice] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // OTP Login & Forgot Password (no Role/Individual toggle)
  const [authTab, setAuthTab] = useState<"password" | "otp">("password");
  const [step, setStep] = useState<"creds" | "otp" | "forgot" | "reset" | "done">("creds");
  const [otpIdentifier, setOtpIdentifier] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [challenge, setChallenge] = useState<{
    challengeId: string;
    mobileMasked: string;
    expiresInMinutes: number;
    dryRun?: boolean;
  } | null>(null);

  const [selectedDistrict, setSelectedDistrict] = useState<string>("Panipat");
  const officerDistricts = [...new Set(officers.map(officer => officer.district))];
  const officerDistrict = officerDistricts.includes(selectedDistrict) ? selectedDistrict : officerDistricts[0];
  const districtOfficers = officers.filter(officer => officer.district === officerDistrict);
  const stations = [...new Set(districtOfficers.map(officer => officer.stationName))];
  const station = stations.includes(selectedStation) ? selectedStation : stations.length === 1 ? stations[0] : "";
  const searchTerm = officerSearch.trim().toLowerCase();
const getRoleSeniority = (roleDisplay: string): number => {
  const r = roleDisplay.toUpperCase();
  if (r.includes("SP") || r.includes("ASP") || r.includes("DSP")) return 1;
  if (r.includes("SHO") || r.includes("INSPECTOR")) return 2;
  if (r.includes("IO") || r.includes("INVESTIGATING") || r.includes("EO")) return 3;
  if (r.includes("MHC")) return 4;
  if (r === "MM" || r.includes("MALKHANA") || r.includes("MM ")) return 5;
  return 99;
};

  const visibleOfficers = districtOfficers
    .filter(officer =>
      (!station || officer.stationName === station) &&
      (!searchTerm ||
        officer.name.toLowerCase().includes(searchTerm) ||
        officer.roleDisplay.toLowerCase().includes(searchTerm) ||
        (officer.stationName || "").toLowerCase().includes(searchTerm))
    )
    .sort((a, b) => getRoleSeniority(a.roleDisplay) - getRoleSeniority(b.roleDisplay) || a.name.localeCompare(b.name));

  const signIn = async (username: string, password: string) => {
    setError(null);
    setIsLoading(true);
    const ok = await login(username, password, undefined, rememberDevice);
    setIsLoading(false);
    if(ok){
      setPin("");
      // A successful sign-in always opens the CMS; without this the DEV-ADMIN
      // password login appeared to do nothing while the officer picker was on.
      router.push('/');
    }else setError((window as any).__lastLoginError || 'Invalid UPC or PIN. Please verify your credentials.');
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void signIn(String(fields.get("username") ?? ""), String(fields.get("password") ?? ""));
  };

  const resetToSignIn = (nextTab: "password" | "otp" = "password") => {
    setAuthTab(nextTab);
    setStep("creds");
    setError(null);
    setNotice(null);
    setOtpCode("");
    setNewPassword("");
    setConfirmPassword("");
    setChallenge(null);
  };

  const handleSendOtp = async (event: React.FormEvent<HTMLFormElement>, purpose: "login" | "reset") => {
    event.preventDefault();
    const id = otpIdentifier.trim();
    if (!id) {
      setError("Enter your UPC or mobile number.");
      return;
    }
    setError(null);
    setNotice(null);
    setIsLoading(true);
    try {
      const endpoint = purpose === "reset" ? "/api/auth/forgot/start" : "/api/auth/otp/start";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not send OTP.");
        return;
      }
      setChallenge({
        challengeId: data.challengeId,
        mobileMasked: data.mobileMasked,
        expiresInMinutes: data.expiresInMinutes || 5,
        dryRun: Boolean(data.dryRun),
      });
      setOtpCode("");
      setStep(purpose === "reset" ? "reset" : "otp");
    } catch {
      setError("Network error while sending OTP.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!challenge) return;
    if (otpCode.replace(/\D/g, "").length !== 6) {
      setError("Enter the 6-digit code.");
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, code: otpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid verification code.");
        return;
      }
      window.location.href = "/";
    } catch {
      setError("Network error while verifying OTP.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!challenge) return;
    setError(null);
    setNotice(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/auth/otp/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not resend OTP.");
        return;
      }
      setChallenge({
        challengeId: data.challengeId,
        mobileMasked: data.mobileMasked,
        expiresInMinutes: data.expiresInMinutes || 5,
        dryRun: Boolean(data.dryRun),
      });
      setOtpCode("");
      setNotice(`A fresh 6-digit code was sent to ${data.mobileMasked}.`);
    } catch {
      setError("Network error while resending OTP.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotVerify = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!challenge) return;
    if (otpCode.replace(/\D/g, "").length !== 6) {
      setError("Enter the 6-digit code.");
      return;
    }
    if (newPassword.length < 4) {
      setError("Password must be at least 4 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The two passwords do not match.");
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/auth/forgot/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: challenge.challengeId,
          code: otpCode,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not reset password.");
        return;
      }
      setStep("done");
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setIsLoading(false);
    }
  };

  const quickLogin = async (quickLoginId: string, errorMessage: string) => {
    setError(null);
    setIsLoading(true);
    try {
      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quickLoginId }),
      });
      if (!response.ok) {
        setError(errorMessage);
        setIsLoading(false);
        return;
      }
      window.location.href = "/";
    } catch {
      setError(errorMessage);
      setIsLoading(false);
    }
  };

  const handleOfficerView = async (officer: OfficerCard) => {
    await quickLogin(officer.id, "Officer account could not be opened.");
  };

  const getInitials = (name: string) => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "HP";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  };

  const getRoleBadgeClass = (roleDisplay: string) => {
    const r = roleDisplay.toUpperCase();
    if (r.includes("SP") || r.includes("ASP") || r.includes("DSP")) return "bg-emerald-50 text-emerald-700 border-emerald-200/80";
    if (r.includes("SHO") || r.includes("INSPECTOR")) return "bg-indigo-50 text-indigo-700 border-indigo-200/80";
    if (r.includes("IO") || r.includes("INVESTIGATING") || r.includes("EO")) return "bg-sky-50 text-sky-700 border-sky-200/80";
    if (r.includes("MHC")) return "bg-amber-50 text-amber-800 border-amber-200/80";
    return "bg-slate-100 text-slate-700 border-slate-200";
  };

  const inputClass =
    "w-full pl-10 pr-3.5 py-2.5 text-xs sm:text-sm bg-white border border-slate-200/90 text-slate-900 placeholder:text-slate-400 rounded-xl shadow-2xs hover:border-slate-300 focus:outline-none focus:ring-4 focus:ring-[#203c88]/10 focus:border-[#203c88] font-mono transition";

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between"
      style={{
        backgroundImage: "radial-gradient(rgba(32, 60, 136, 0.08) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
      }}
    >
      {/* Top Authority Hairline + Slim Civic Header */}
      <div>
        <div className="h-1 w-full bg-gradient-to-r from-[#102a63] via-[#203c88] to-[#c59b27]" />
        <header className="bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-5 sm:px-8 py-3">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/cms-haryana-logo.png"
                alt="CMS Case Management System - Haryana Police"
                className="h-10 sm:h-11 w-auto object-contain shrink-0"
              />
              <div className="hidden sm:block border-l border-slate-200 pl-3">
                <div className="text-sm font-bold text-slate-900 tracking-tight leading-tight">Haryana Police · CMS</div>
                <div className="text-xs text-slate-500">Case Management &amp; General Diary System</div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-medium border border-emerald-200/70">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                ICJS Synced
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold border border-slate-200/70">
                RESTRICTED
              </span>
            </div>
          </div>
        </header>
      </div>

      {/* Open Editorial Workspace */}
      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-7 sm:py-10">
        <div className={`w-full ${showOfficerPicker ? "max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start" : "max-w-sm mx-auto"}`}>
          {/* Left: Police Personnel Authentication */}
          <section className={showOfficerPicker ? "lg:col-span-5" : ""}>
            <div className="mb-5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#203c88]">
                <Shield className="w-3.5 h-3.5" />
                <span>Personnel Portal</span>
              </div>
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight mt-1">
                {step === "otp"
                  ? "Enter verification code"
                  : step === "forgot"
                    ? "Reset your password"
                    : step === "reset"
                      ? "Set a new password"
                      : step === "done"
                        ? "Password updated"
                        : "Sign in to CMS"}
              </h1>
              <p className="text-xs text-slate-500 mt-1.5">
                {step === "otp" && challenge
                  ? `A 6-digit code was sent to ${challenge.mobileMasked}.`
                  : step === "forgot"
                    ? "Enter your UPC or registered mobile number to receive a reset code."
                    : step === "reset" && challenge
                      ? `Enter the code sent to ${challenge.mobileMasked}, then choose a new password.`
                      : step === "done"
                        ? "You can now sign in with your new password."
                        : authTab === "otp"
                          ? "Sign in with your UPC or registered mobile number using a 6-digit OTP."
                          : "Enter your assigned UPC and PIN to continue."}
              </p>
            </div>

            {step === "creds" && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100/90 border border-slate-200/60 p-1 mb-5" role="tablist" aria-label="Sign in method">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === "password"}
                  onClick={() => resetToSignIn("password")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                    authTab === "password"
                      ? "bg-white text-[#18337a] shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Password
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === "otp"}
                  onClick={() => resetToSignIn("otp")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                    authTab === "otp"
                      ? "bg-white text-[#18337a] shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  UPC / Mobile OTP
                </button>
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                <span>{notice}</span>
              </div>
            )}

            {step === "creds" && authTab === "password" && (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-pno" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Permanent Police Number (UPC)
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      id="login-pno"
                      name="username"
                      autoComplete="username"
                      type="text"
                      value={pno}
                      onChange={(e) => setPno(e.target.value)}
                      placeholder="e.g. HR-04291882"
                      required
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                      Security PIN / Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setOtpIdentifier(pno);
                        setStep("forgot");
                      }}
                      className="text-xs font-semibold text-[#203c88] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      ref={pinInput}
                      id="login-password"
                      name="password"
                      autoComplete="current-password"
                      type={showPassword ? "text" : "password"}
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      placeholder="••••••"
                      required
                      className={`${inputClass} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      tabIndex={-1}
                      className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-700 focus:outline-none cursor-pointer"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      title={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={event => setRememberDevice(event.target.checked)}
                    className="rounded border-slate-300 accent-[#18337a]"
                  />
                  Remember this device for 7 days
                </label>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={isLoading}
                  className="w-full font-semibold text-xs sm:text-sm bg-[#18337a] hover:bg-[#102459] text-white rounded-xl shadow-sm cursor-pointer"
                >
                  Sign In to CMS Portal
                </Button>
              </form>
            )}

            {step === "creds" && authTab === "otp" && (
              <form onSubmit={(e) => void handleSendOtp(e, "login")} className="space-y-4">
                <div>
                  <label htmlFor="otp-identifier" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    UPC or Mobile Number
                  </label>
                  <div className="relative">
                    <Smartphone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      id="otp-identifier"
                      type="text"
                      value={otpIdentifier}
                      onChange={(e) => setOtpIdentifier(e.target.value)}
                      placeholder="Enter your UPC or 10-digit mobile"
                      required
                      className={inputClass}
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={isLoading}
                  className="w-full font-semibold text-xs sm:text-sm bg-[#18337a] hover:bg-[#102459] text-white rounded-xl shadow-sm cursor-pointer"
                >
                  Send OTP
                </Button>
              </form>
            )}

            {step === "otp" && challenge && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                {challenge.dryRun && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                    Test mode: OTP is printed in the server console &amp; <span className="font-mono">.otp-dryrun.log</span> (no SMS sent).
                  </div>
                )}
                <div className="flex items-center justify-between text-xs bg-white border border-slate-200/90 rounded-xl px-3.5 py-2.5">
                  <span className="text-slate-600">
                    Sent to <strong className="font-mono text-slate-900">{challenge.mobileMasked}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => { setStep("creds"); setOtpCode(""); setError(null); setNotice(null); }}
                    className="text-[#203c88] font-semibold hover:underline cursor-pointer"
                  >
                    Change
                  </button>
                </div>

                <div>
                  <label htmlFor="otp-code" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Verification code (6 digits)
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      id="otp-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="000000"
                      required
                      className={`${inputClass} tracking-[0.25em]`}
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={isLoading}
                  className="w-full font-semibold text-xs sm:text-sm bg-[#18337a] hover:bg-[#102459] text-white rounded-xl shadow-sm cursor-pointer"
                >
                  Verify &amp; sign in
                </Button>

                <div className="flex items-center justify-between text-xs pt-1">
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={isLoading}
                    className="font-semibold text-[#203c88] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    Resend code
                  </button>
                  <button
                    type="button"
                    onClick={() => resetToSignIn("password")}
                    className="text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Use password instead
                  </button>
                </div>
              </form>
            )}

            {step === "forgot" && (
              <form onSubmit={(e) => void handleSendOtp(e, "reset")} className="space-y-4">
                <div>
                  <label htmlFor="forgot-identifier" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    UPC or Mobile Number
                  </label>
                  <div className="relative">
                    <Smartphone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      id="forgot-identifier"
                      type="text"
                      value={otpIdentifier}
                      onChange={(e) => setOtpIdentifier(e.target.value)}
                      placeholder="Enter your UPC or 10-digit mobile"
                      required
                      className={inputClass}
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={isLoading}
                  className="w-full font-semibold text-xs sm:text-sm bg-[#18337a] hover:bg-[#102459] text-white rounded-xl shadow-sm cursor-pointer"
                >
                  Send code
                </Button>

                <button
                  type="button"
                  onClick={() => resetToSignIn("password")}
                  className="w-full text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Back to sign in
                </button>
              </form>
            )}

            {step === "reset" && challenge && (
              <form onSubmit={handleForgotVerify} className="space-y-3">
                {challenge.dryRun && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                    Test mode: OTP is printed in the server console &amp; <span className="font-mono">.otp-dryrun.log</span>.
                  </div>
                )}
                <div className="flex items-center justify-between text-xs bg-white border border-slate-200/90 rounded-xl px-3.5 py-2.5">
                  <span className="text-slate-600">
                    Code sent to <strong className="font-mono text-slate-900">{challenge.mobileMasked}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={isLoading}
                    className="text-[#203c88] font-semibold hover:underline cursor-pointer"
                  >
                    Resend
                  </button>
                </div>

                <div>
                  <label htmlFor="reset-otp" className="block text-xs font-semibold text-slate-700 mb-1">
                    Verification code (6 digits)
                  </label>
                  <input
                    id="reset-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    required
                    className="w-full px-3.5 py-2 text-sm tracking-[0.25em] bg-white border border-slate-200/90 rounded-xl focus:ring-4 focus:ring-[#203c88]/10 focus:border-[#203c88] focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="new-pw" className="block text-xs font-semibold text-slate-700 mb-1">
                    New password
                  </label>
                  <input
                    id="new-pw"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 4 characters"
                    required
                    className="w-full px-3.5 py-2 text-xs sm:text-sm bg-white border border-slate-200/90 rounded-xl focus:ring-4 focus:ring-[#203c88]/10 focus:border-[#203c88] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="confirm-pw" className="block text-xs font-semibold text-slate-700 mb-1">
                    Confirm new password
                  </label>
                  <input
                    id="confirm-pw"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    required
                    className="w-full px-3.5 py-2 text-xs sm:text-sm bg-white border border-slate-200/90 rounded-xl focus:ring-4 focus:ring-[#203c88]/10 focus:border-[#203c88] focus:outline-none"
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={isLoading}
                  className="w-full font-semibold text-xs sm:text-sm bg-[#18337a] hover:bg-[#102459] text-white rounded-xl shadow-sm cursor-pointer"
                >
                  Save new password
                </Button>

                <button
                  type="button"
                  onClick={() => resetToSignIn("password")}
                  className="w-full text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Back to sign in
                </button>
              </form>
            )}

            {step === "done" && (
              <div className="space-y-4 py-2 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                <p className="text-xs text-slate-600">
                  Your password has been updated. Sign in with your new password.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  onClick={() => resetToSignIn("password")}
                  className="w-full font-semibold text-xs sm:text-sm bg-[#18337a] hover:bg-[#102459] text-white rounded-xl shadow-sm cursor-pointer"
                >
                  Back to sign in
                </Button>
              </div>
            )}
          </section>

          {/* Right: Hairline-Divided Officer Login by District */}
          {showOfficerPicker && (
            <section className="lg:col-span-7 lg:border-l lg:border-slate-200/90 lg:pl-12 pt-6 lg:pt-0 border-t lg:border-t-0 border-slate-200/90">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Officer Login by District</h2>
                  <p className="text-xs text-slate-500">Select District &amp; Police Station for 1-Click Login</p>
                </div>
                <span className="rounded-full bg-emerald-50 border border-emerald-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 shrink-0">
                  1-Click Login
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 mb-2.5">
                {officerDistricts.length > 0 && (
                  <div className="sm:col-span-5">
                    <label htmlFor="officer-district" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                      District
                    </label>
                    <select
                      id="officer-district"
                      aria-label="District"
                      value={officerDistrict || ""}
                      onChange={event => { setSelectedDistrict(event.target.value); setSelectedStation(""); }}
                      className="w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-2xs focus:border-[#203c88] focus:ring-2 focus:ring-[#203c88]/10 focus:outline-none cursor-pointer"
                    >
                      {officerDistricts.map(district => (
                        <option key={district} value={district}>{district}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className={officerDistricts.length > 0 ? "sm:col-span-7" : "sm:col-span-12"}>
                  <label htmlFor="officer-search" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    Search Officer
                  </label>
                  <input
                    id="officer-search"
                    type="search"
                    aria-label="Search officer accounts"
                    value={officerSearch}
                    onChange={event => setOfficerSearch(event.target.value)}
                    placeholder="Search officer, role or station..."
                    className="w-full rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 shadow-2xs focus:border-[#203c88] focus:ring-2 focus:ring-[#203c88]/10 focus:outline-none"
                  />
                </div>
              </div>

              {stations.length > 0 && (
                <select
                  aria-label="Police station"
                  value={station}
                  onChange={event => setSelectedStation(event.target.value)}
                  className="mb-3 w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs focus:border-[#203c88] focus:outline-none cursor-pointer"
                >
                  {stations.length > 1 && <option value="">All police stations ({districtOfficers.length})</option>}
                  {stations.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              )}

              <div aria-label="Officer accounts" className="divide-y divide-slate-200/70 border-y border-slate-200/70 max-h-72 overflow-y-auto">
                {visibleOfficers.map(officer => (
                  <button
                    key={officer.id}
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleOfficerView(officer)}
                    className="flex w-full items-center justify-between gap-3 px-2 py-2.5 text-left hover:bg-white/95 transition disabled:opacity-60 cursor-pointer group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-slate-200/80 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0 group-hover:bg-[#18337a] group-hover:text-white transition">
                        {getInitials(officer.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{officer.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {officer.stationName || officer.district}
                          {officer.idLabel || officer.pno ? <span className="font-mono"> · {officer.idLabel || officer.pno}</span> : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getRoleBadgeClass(officer.roleDisplay)}`}>
                        {officer.roleDisplay}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-[#18337a] transition" />
                    </div>
                  </button>
                ))}
              </div>

              {(loadingOfficers || officerLoadError || visibleOfficers.length === 0) && (
                <p role="status" className="text-xs text-slate-500 py-4 text-center">
                  {loadingOfficers ? "Loading officer accounts…" : officerLoadError ? "Could not load officer accounts. Refresh to try again." : "No officer accounts found."}
                </p>
              )}
            </section>
          )}
        </div>
      </main>

      {/* Slim Civic Footer */}
      <footer className="border-t border-slate-200/80 bg-white/75 px-5 sm:px-8 py-3">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Authorized Haryana Police Personnel Only. Unauthorized access is punishable under IT Act 2000.</span>
          <span className="text-slate-400 font-medium">CMS / ICJS Integrated</span>
        </div>
      </footer>
    </div>
  );
}
