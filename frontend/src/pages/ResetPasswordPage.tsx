import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import apiClient from "@/api/client";
import type { ApiError } from "@/api/client";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export function ResetPasswordPage() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get("token") || "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (token) window.history.replaceState({}, document.title, window.location.pathname);
  }, [token]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!token) {
      setError("This reset link is missing its token. Request a new link.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setIsSubmitting(true);
    try {
      await apiClient.post("/auth/reset-password", { token, new_password: password });
      setComplete(true);
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError((err as ApiError).detail || "Unable to reset your password. Request a new link.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Choose a new password" subtitle="Use at least 8 characters for your new password.">
      {complete ? (
        <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          Password updated. You can now sign in.
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5">
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Input
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <Button type="submit" isLoading={isSubmitting} className="w-full">
            Update password
          </Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-gray-500">
        <Link to={complete ? "/login" : "/forgot-password"} className="font-medium text-primary-600 underline underline-offset-2">
          {complete ? "Go to sign in" : "Request another reset link"}
        </Link>
      </p>
    </AuthLayout>
  );
}
