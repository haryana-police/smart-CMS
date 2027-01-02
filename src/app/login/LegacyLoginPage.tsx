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

export default function LegacyLoginPage() {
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
  const tabTouchedRef = React.useRef(false);
  const isDeveloper = isAuthenticated && sessionUser.id === "cms_developer_admin";
  const showOfficerPicker = pickerEnabled || (localAutoAdmin && isDeveloper);
  React.useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" }).then(response => response.json()).then(data => {
      const hasPicker = data.officerPickerEnabled === true;
      const hasLocalAuto = data.localAutoAdmin === true;
      setPickerEnabled(hasPicker);
      setLocalAutoAdmin(hasLocalAuto);
      // Local & Test VM default to Password tab; Live VM stays on UPC / Mobile OTP.
      if ((hasPicker || hasLocalAuto) && !tabTouchedRef.current) {
        setAuthTab("password");
      }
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

  // OTP Login & Forgot Password (default to UPC / Mobile OTP)
  const [authTab, setAuthTab] = useState<"password" | "otp">("otp");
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
    tabTouchedRef.current = true;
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

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center p-4 sm:p-6 text-slate-100">
      <div className="w-full max-w-5xl">
        {/* Header Insignia with Official CMS Haryana Police Logo */}
        <div className="text-center mb-6 flex flex-col items-center">
          <div className="bg-white/95 rounded-2xl p-3 shadow-lg border border-slate-200/40 inline-flex items-center justify-center max-w-[340px] w-full">
            <img
              src="/cms-haryana-logo.png"
              alt="CMS Case Management System - Haryana Police"
              className="h-20 sm:h-22 w-auto object-contain drop-shadow-xs"
            />
          </div>
        </div>

        {/* Two-Column Split Layout: Half Left (Login Form) & Half Right (Demo Personas) */}
        <div className={`grid grid-cols-1 ${showOfficerPicker ? 'lg:grid-cols-2' : 'max-w-md mx-auto'} gap-6 items-stretch`}>
          {/* Half Left: Police Personnel Login Card */}
          <div className="bg-white rounded-xl shadow-lg border border-slate-200 p-6 sm:p-7 text-slate-900 flex flex-col justify-between">
            <div>
              <div className="border-b border-slate-100 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <Shield className="w-5 h-5 text-[#203c88]" />
                  <h2 className="text-base font-bold text-slate-900">
                    {step === "otp"
                      ? "Enter verification code"
                      : step === "forgot"
                        ? "Reset your password"
                        : step === "reset"
                          ? "Set a new password"
                          : step === "done"
                            ? "Password updated"
                            : "Police Personnel Login"}
                  </h2>
                </div>
                <p className="hidden sm:block text-xs text-slate-500 mt-1">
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
                            : "Sign in with your assigned UPC and PIN."}
                </p>
              </div>

              {step === "creds" && (
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 mb-4" role="tablist" aria-label="Sign in method">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === "password"}
                    onClick={() => resetToSignIn("password")}
                    className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition cursor-pointer ${
                      authTab === "password"
                        ? "bg-white text-[#203c88] shadow-xs"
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
                    className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition cursor-pointer ${
                      authTab === "otp"
                        ? "bg-white text-[#203c88] shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    UPC / Mobile OTP
                  </button>
                </div>
              )}

              {error && (
                <div className="mb-4 p-2.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-lg flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="mb-4 p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-lg flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                  <span>{notice}</span>
                </div>
              )}

              {step === "creds" && authTab === "password" && (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] font-medium text-blue-900">
                    Password sign-in is for <strong>Developer Admin</strong> &amp; <strong>SP</strong>. Other police officers should use <strong>UPC / Mobile OTP</strong>.
                  </div>
                  <div>
                    <label htmlFor="login-pno" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      UPC / Login ID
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
                        placeholder="DEV-ADMIN or SP-PANIPAT"
                        required
                        className="w-full pl-10 pr-3 py-2.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#18337a]/20 focus:border-[#18337a] focus:outline-none font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                        Password
                      </label>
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
                        className="w-full pl-10 pr-10 py-2.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#18337a]/20 focus:border-[#18337a] focus:outline-none font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        tabIndex={-1}
                        className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-700 focus:outline-none cursor-pointer"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        title={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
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
                    className="w-full font-semibold text-xs sm:text-sm bg-[#203c88] hover:bg-[#1a3170] text-white mt-3 cursor-pointer"
                  >
                    Sign In to CMS Portal
                  </Button>
                </form>
              )}

              {step === "creds" && authTab === "otp" && (
                <form onSubmit={(e) => void handleSendOtp(e, "login")} className="space-y-4">
                  <div>
                    <label htmlFor="otp-identifier" className="block text-xs font-semibold text-slate-700 mb-1">
                      UPC or Mobile Number
                    </label>
                    <div className="relative">
                      <Smartphone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        id="otp-identifier"
                        type="text"
                        value={otpIdentifier}
                        onChange={(e) => setOtpIdentifier(e.target.value)}
                        placeholder="Enter your UPC or 10-digit mobile"
                        required
                        className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-800 focus:outline-none font-mono"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    isLoading={isLoading}
                    className="w-full font-semibold text-xs sm:text-sm bg-[#203c88] hover:bg-[#1a3170] text-white cursor-pointer"
                  >
                    Send OTP
                  </Button>
                </form>
              )}

              {step === "otp" && challenge && (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  {challenge.dryRun && (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                      Test mode: OTP is printed in the server console &amp; <span className="font-mono">.otp-dryrun.log</span> (no SMS sent).
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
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
                    <label htmlFor="otp-code" className="block text-xs font-semibold text-slate-700 mb-1">
                      Verification code (6 digits)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        id="otp-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="000000"
                        required
                        className="w-full pl-9 pr-3 py-2 text-sm tracking-[0.25em] bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-800 focus:outline-none font-mono"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    isLoading={isLoading}
                    className="w-full font-semibold text-xs sm:text-sm bg-[#203c88] hover:bg-[#1a3170] text-white cursor-pointer"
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
                    <label htmlFor="forgot-identifier" className="block text-xs font-semibold text-slate-700 mb-1">
                      UPC or Mobile Number
                    </label>
                    <div className="relative">
                      <Smartphone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        id="forgot-identifier"
                        type="text"
                        value={otpIdentifier}
                        onChange={(e) => setOtpIdentifier(e.target.value)}
                        placeholder="Enter your UPC or 10-digit mobile"
                        required
                        className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-800 focus:outline-none font-mono"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    isLoading={isLoading}
                    className="w-full font-semibold text-xs sm:text-sm bg-[#203c88] hover:bg-[#1a3170] text-white cursor-pointer"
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
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                      Test mode: OTP is printed in the server console &amp; <span className="font-mono">.otp-dryrun.log</span>.
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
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
                      className="w-full px-3 py-2 text-sm tracking-[0.25em] bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-800 focus:outline-none font-mono"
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
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-800 focus:outline-none"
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
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-1 focus:ring-slate-800 focus:outline-none"
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    isLoading={isLoading}
                    className="w-full font-semibold text-xs sm:text-sm bg-[#203c88] hover:bg-[#1a3170] text-white cursor-pointer"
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
                    className="w-full font-semibold text-xs sm:text-sm bg-[#203c88] hover:bg-[#1a3170] text-white cursor-pointer"
                  >
                    Back to sign in
                  </Button>
                </div>
              )}
            </div>

            <div className="hidden sm:flex mt-6 pt-3 border-t border-slate-100 items-center justify-between text-[11px] text-slate-400">
              <span>Security: RESTRICTED</span>
              <span>CMS / ICJS Integrated</span>
            </div>
          </div>

          {showOfficerPicker && (
            <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-lg sm:p-7">
              <div>
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 className="text-base font-bold">Officer Login by District</h2>
                  <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">1-Click Login</span>
                </div>
                <>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      {officerDistricts.length > 0 && (
                        <select
                          aria-label="District"
                          value={officerDistrict || ""}
                          onChange={event => { setSelectedDistrict(event.target.value); setSelectedStation(""); }}
                          className="w-full sm:w-48 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#203c88] focus:bg-white focus:outline-none"
                        >
                          {officerDistricts.map(district => (
                            <option key={district} value={district}>{district}</option>
                          ))}
                        </select>
                      )}
                      <input
                        type="search"
                        aria-label="Search officer accounts"
                        value={officerSearch}
                        onChange={event => setOfficerSearch(event.target.value)}
                        placeholder="Search officer, role or station..."
                        className="w-full sm:flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#203c88] focus:bg-white focus:outline-none"
                      />
                    </div>
                    {stations.length > 0 && (
                      <select aria-label="Police station" value={station} onChange={event => setSelectedStation(event.target.value)}
                        className="mb-3 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs">
                        {stations.length > 1 && <option value="">All police stations</option>}
                        {stations.map(name => <option key={name} value={name}>{name}</option>)}
                      </select>
                    )}
                    <div aria-label="Officer accounts" className="grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5">
                      {visibleOfficers.map(officer => (
                        <button key={officer.id} type="button" disabled={isLoading} onClick={() => handleOfficerView(officer)}
                          className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-left hover:border-blue-300 hover:bg-blue-50 disabled:opacity-60">
                          <div>
                            <p className="text-xs font-semibold text-slate-800">{officer.name}</p>
                            <p className="mt-0.5 text-[10px] text-slate-500">
                              {officer.stationName ? `${officer.roleDisplay} · ${officer.stationName}` : officer.roleDisplay}
                              {officer.idLabel || officer.pno ? ` · ${officer.idLabel || officer.pno}` : ""}
                            </p>
                          </div>
                          <ArrowRight className="ml-2 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        </button>
                      ))}
                    </div>
                    {(loadingOfficers || officerLoadError || visibleOfficers.length === 0) && (
                      <p role="status" className="text-xs text-slate-600">
                        {loadingOfficers ? "Loading officer accounts…" : officerLoadError ? "Could not load officer accounts. Refresh to try again." : "No officer accounts found."}
                      </p>
                    )}
                  </>
              </div>
            </section>
          )}

        </div>

        {/* Security Notice */}
        <p className="text-center text-[11px] text-slate-200 mt-6 max-w-sm mx-auto">
          Authorized Haryana Police Personnel Only. Unauthorized access is punishable under IT Act 2000.
        </p>
      </div>
    </div>
  );
}
