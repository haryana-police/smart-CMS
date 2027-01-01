"use client";

import React, { useState } from "react";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import { Shield, ShieldCheck, Lock, User, AlertCircle, Eye, EyeOff, Smartphone, KeyRound, CheckCircle2, FileText, BookOpen, MessageSquare, BarChart3, Fingerprint, ArrowRight } from "lucide-react";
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

export default function CmsLoginPage() {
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

  const resetToSignIn = (nextTab: "password" | "otp" = "otp") => {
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

  const inputClass =
    "w-full pl-10 pr-3.5 py-2.5 text-xs sm:text-sm bg-slate-50/80 border border-slate-200 text-slate-900 placeholder:text-slate-400 rounded-xl shadow-2xs hover:border-slate-300 focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#203c88]/10 focus:border-[#203c88] font-mono transition";

  const heading =
    step === "otp"
      ? "Enter verification code"
      : step === "forgot"
        ? "Reset your password"
        : step === "reset"
          ? "Set a new password"
          : step === "done"
            ? "Password updated"
            : "Sign in to CMS";

  const subHeading =
    step === "otp" && challenge
      ? `A 6-digit code was sent to ${challenge.mobileMasked}.`
      : step === "forgot"
        ? "Enter your UPC or registered mobile number to receive a reset code."
        : step === "reset" && challenge
          ? `Enter the code sent to ${challenge.mobileMasked}, then choose a new password.`
          : step === "done"
            ? "You can now sign in with your new password."
            : authTab === "otp"
              ? "Sign in with your UPC or registered mobile number using a 6-digit OTP."
              : "Enter your assigned UPC and PIN to continue.";

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0a1733] text-slate-900">
      {/* Layered navy backdrop with soft glows + dot grid */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(1100px_560px_at_88%_-12%,#22478f_0%,transparent_62%),radial-gradient(900px_520px_at_-12%_112%,#12306b_0%,transparent_60%)]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage: "radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
        }}
      />
      <div className="pointer-events-none absolute -right-24 top-1/2 hidden h-[520px] w-[520px] -translate-y-1/2 rounded-full border border-white/10 lg:block" />
      <div className="pointer-events-none absolute -right-10 top-1/2 hidden h-[340px] w-[340px] -translate-y-1/2 rounded-full border border-[#c59b27]/25 lg:block" />

      <div className="relative z-10 flex min-h-screen flex-col">
        {/* Gold authority hairline */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#8a6d12] via-[#e6c76a] to-[#8a6d12]" />

        <main className="flex flex-1 items-center px-5 py-8 sm:px-8 lg:py-10">
          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
            {/* Left: brand + capability panel */}
            <section className="lg:col-span-7 text-white">
              <div className="inline-flex items-center gap-3 rounded-2xl border border-white/15 bg-white/95 px-4 py-2.5 shadow-xl">
                <img
                  src="/cms-haryana-logo.png"
                  alt="CMS Case Management System - Haryana Police"
                  className="h-11 w-auto object-contain"
                />
                <div className="hidden border-l border-slate-200 pl-3 sm:block">
                  <div className="text-sm font-bold leading-tight tracking-tight text-slate-900">Haryana Police · CMS</div>
                  <div className="text-[11px] text-slate-500">Case Management &amp; General Diary System</div>
                </div>
              </div>

              <h1 className="mt-7 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                Smart Case Management
                <span className="block bg-gradient-to-r from-[#f4dd94] via-[#e6c76a] to-[#c59b27] bg-clip-text text-transparent">
                  for every police station.
                </span>
              </h1>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-300">
                One secure desk for FIR registers, General Diary entries, complaints, investigations and station-level
                reporting — built for Haryana Police personnel.
              </p>

              <div className="mt-7 grid max-w-xl grid-cols-2 gap-3">
                {[
                  { icon: FileText, label: "FIR & Case Registers" },
                  { icon: BookOpen, label: "General Diary (GD)" },
                  { icon: MessageSquare, label: "Complaints & Grievances" },
                  { icon: BarChart3, label: "Station Reports & TA/DA" },
                ].map(({ icon: Icon, label }) => (
                  <div
                    key={label}
                    className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-xs font-semibold text-slate-200 backdrop-blur-sm"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#c59b27]/15 text-[#e6c76a]">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    {label}
                  </div>
                ))}
              </div>

              <div className="mt-7 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                <ShieldCheck className="h-4 w-4 text-[#e6c76a]" />
                Cyber &amp; IT Wing · Haryana Police
              </div>
            </section>

            {/* Right: authentication card */}
            <section className="lg:col-span-5">
              <div className="rounded-2xl border border-white/70 bg-white shadow-[0_28px_70px_-24px_rgba(2,10,30,0.85)] sm:p-2">
                <div className="rounded-[14px] p-6 sm:p-7">
                  <div className="mb-5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#203c88]">
                      <Fingerprint className="h-3.5 w-3.5" />
                      <span>Personnel Portal</span>
                    </div>
                    <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">{heading}</h2>
                    <p className="mt-1.5 text-xs text-slate-500">{subHeading}</p>
                  </div>

                  {step === "creds" && (
                    <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-slate-100/90 p-1" role="tablist" aria-label="Sign in method">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={authTab === "otp"}
                        onClick={() => resetToSignIn("otp")}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                          authTab === "otp"
                            ? "bg-gradient-to-b from-[#27489c] to-[#18337a] text-white shadow-sm"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        UPC / Mobile OTP
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={authTab === "password"}
                        onClick={() => resetToSignIn("password")}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                          authTab === "password"
                            ? "bg-gradient-to-b from-[#27489c] to-[#18337a] text-white shadow-sm"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Password
                      </button>
                    </div>
                  )}

                  {error && (
                    <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
                      <span>{error}</span>
                    </div>
                  )}

                  {notice && (
                    <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                      <span>{notice}</span>
                    </div>
                  )}

                  {step === "creds" && authTab === "password" && (
                    <form onSubmit={handleSubmit} className="space-y-4">
                      <div>
                        <label htmlFor="login-pno" className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Permanent Police Number (UPC)
                        </label>
                        <div className="relative">
                          <User className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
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
                        <div className="mb-1.5 flex items-center justify-between">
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
                          <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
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

                      <label className="flex cursor-pointer select-none items-center gap-2 text-xs text-slate-600">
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
                        className="mt-1 w-full rounded-xl bg-gradient-to-b from-[#254594] to-[#18337a] text-xs font-semibold text-white shadow-md shadow-[#18337a]/25 hover:from-[#1e3a80] hover:to-[#102459] sm:text-sm cursor-pointer"
                      >
                        Sign In to CMS Portal
                      </Button>
                    </form>
                  )}

                  {step === "creds" && authTab === "otp" && (
                    <form onSubmit={(e) => void handleSendOtp(e, "login")} className="space-y-4">
                      <div>
                        <label htmlFor="otp-identifier" className="mb-1.5 block text-xs font-semibold text-slate-700">
                          UPC or Mobile Number
                        </label>
                        <div className="relative">
                          <Smartphone className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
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
                        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                          A 6-digit verification code will be sent by SMS to your registered mobile number.
                        </p>
                      </div>

                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        isLoading={isLoading}
                        className="w-full rounded-xl bg-gradient-to-b from-[#254594] to-[#18337a] text-xs font-semibold text-white shadow-md shadow-[#18337a]/25 hover:from-[#1e3a80] hover:to-[#102459] sm:text-sm cursor-pointer"
                      >
                        Send OTP
                      </Button>
                    </form>
                  )}

                  {step === "otp" && challenge && (
                    <form onSubmit={handleVerifyOtp} className="space-y-4">
                      {challenge.dryRun && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                          Test mode: OTP is printed in the server console &amp; <span className="font-mono">.otp-dryrun.log</span> (no SMS sent).
                        </div>
                      )}
                      <div className="flex items-center justify-between rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2.5 text-xs">
                        <span className="text-slate-600">
                          Sent to <strong className="font-mono text-slate-900">{challenge.mobileMasked}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => { setStep("creds"); setOtpCode(""); setError(null); setNotice(null); }}
                          className="font-semibold text-[#203c88] hover:underline cursor-pointer"
                        >
                          Change
                        </button>
                      </div>

                      <div>
                        <label htmlFor="otp-code" className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Verification code (6 digits)
                        </label>
                        <div className="relative">
                          <KeyRound className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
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
                        className="w-full rounded-xl bg-gradient-to-b from-[#254594] to-[#18337a] text-xs font-semibold text-white shadow-md shadow-[#18337a]/25 hover:from-[#1e3a80] hover:to-[#102459] sm:text-sm cursor-pointer"
                      >
                        Verify &amp; sign in
                      </Button>

                      <div className="flex items-center justify-between pt-1 text-xs">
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
                        <label htmlFor="forgot-identifier" className="mb-1.5 block text-xs font-semibold text-slate-700">
                          UPC or Mobile Number
                        </label>
                        <div className="relative">
                          <Smartphone className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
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
                        className="w-full rounded-xl bg-gradient-to-b from-[#254594] to-[#18337a] text-xs font-semibold text-white shadow-md shadow-[#18337a]/25 hover:from-[#1e3a80] hover:to-[#102459] sm:text-sm cursor-pointer"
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
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                          Test mode: OTP is printed in the server console &amp; <span className="font-mono">.otp-dryrun.log</span>.
                        </div>
                      )}
                      <div className="flex items-center justify-between rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2.5 text-xs">
                        <span className="text-slate-600">
                          Code sent to <strong className="font-mono text-slate-900">{challenge.mobileMasked}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={handleResendOtp}
                          disabled={isLoading}
                          className="font-semibold text-[#203c88] hover:underline cursor-pointer"
                        >
                          Resend
                        </button>
                      </div>

                      <div>
                        <label htmlFor="reset-otp" className="mb-1 block text-xs font-semibold text-slate-700">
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
                          className="w-full rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2 font-mono text-sm tracking-[0.25em] focus:border-[#203c88] focus:outline-none focus:ring-4 focus:ring-[#203c88]/10"
                        />
                      </div>
                      <div>
                        <label htmlFor="new-pw" className="mb-1 block text-xs font-semibold text-slate-700">
                          New password
                        </label>
                        <input
                          id="new-pw"
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="At least 4 characters"
                          required
                          className="w-full rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2 text-xs focus:border-[#203c88] focus:outline-none focus:ring-4 focus:ring-[#203c88]/10 sm:text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="confirm-pw" className="mb-1 block text-xs font-semibold text-slate-700">
                          Confirm new password
                        </label>
                        <input
                          id="confirm-pw"
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          required
                          className="w-full rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2 text-xs focus:border-[#203c88] focus:outline-none focus:ring-4 focus:ring-[#203c88]/10 sm:text-sm"
                        />
                      </div>

                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        isLoading={isLoading}
                        className="w-full rounded-xl bg-gradient-to-b from-[#254594] to-[#18337a] text-xs font-semibold text-white shadow-md shadow-[#18337a]/25 hover:from-[#1e3a80] hover:to-[#102459] sm:text-sm cursor-pointer"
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
                      <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                      <p className="text-xs text-slate-600">
                        Your password has been updated. Sign in with your new password.
                      </p>
                      <Button
                        type="button"
                        variant="primary"
                        size="lg"
                        onClick={() => resetToSignIn("password")}
                        className="w-full rounded-xl bg-gradient-to-b from-[#254594] to-[#18337a] text-xs font-semibold text-white shadow-md shadow-[#18337a]/25 hover:from-[#1e3a80] hover:to-[#102459] sm:text-sm cursor-pointer"
                      >
                        Back to sign in
                      </Button>
                    </div>
                  )}

                  <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-400">
                    <span>Security: RESTRICTED</span>
                    <span>CMS / ICJS Integrated</span>
                  </div>
                </div>
              </div>

              {showOfficerPicker && (
                <div className="mt-4 rounded-2xl border border-white/20 bg-white/95 p-4 shadow-[0_28px_70px_-24px_rgba(2,10,30,0.85)] backdrop-blur sm:p-5">
                  <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                    <h2 className="text-sm font-bold text-slate-900">Officer Login by District</h2>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">1-Click Login</span>
                  </div>
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    {officerDistricts.length > 0 && (
                      <select
                        aria-label="District"
                        value={officerDistrict || ""}
                        onChange={event => { setSelectedDistrict(event.target.value); setSelectedStation(""); }}
                        className="w-full sm:w-40 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#203c88] focus:bg-white focus:outline-none"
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
                      placeholder="Search officer or role..."
                      className="w-full sm:flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#203c88] focus:bg-white focus:outline-none"
                    />
                  </div>
                  {stations.length > 0 && (
                    <select
                      aria-label="Police station"
                      value={station}
                      onChange={event => setSelectedStation(event.target.value)}
                      className="mb-2.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#203c88] focus:bg-white focus:outline-none"
                    >
                      {stations.length > 1 && <option value="">All police stations</option>}
                      {stations.map(name => <option key={name} value={name}>{name}</option>)}
                    </select>
                  )}
                  <div aria-label="Officer accounts" className="grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5">
                    {visibleOfficers.map(officer => (
                      <button
                        key={officer.id}
                        type="button"
                        disabled={isLoading}
                        onClick={() => handleOfficerView(officer)}
                        className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-left transition hover:border-blue-300 hover:bg-blue-50 disabled:opacity-60"
                      >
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
                    <p role="status" className="mt-1.5 text-xs text-slate-600">
                      {loadingOfficers ? "Loading officer accounts…" : officerLoadError ? "Could not load officer accounts. Refresh to try again." : "No officer accounts found."}
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>
        </main>

        <footer className="border-t border-white/10 px-5 py-3 sm:px-8">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>Authorized Haryana Police Personnel Only. Unauthorized access is punishable under IT Act 2000.</span>
            <span className="font-medium text-slate-500">Haryana Police · Smart CMS</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
