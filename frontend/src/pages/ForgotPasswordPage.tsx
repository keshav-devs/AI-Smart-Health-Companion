import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import apiClient from "@/api/client";
import type { ApiError } from "@/api/client";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await apiClient.post("/auth/forgot-password", { email });
      setSubmitted(true);
    } catch (err) {
      setError((err as ApiError).detail || "Unable to request a reset link. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Reset your password" subtitle="We’ll email you a secure link if an account matches.">
      {submitted ? (
        <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          If an account exists for that email, password reset instructions will be sent. Check your inbox.
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5">
          <Input
            label="Email address"
            type="email"
            autoComplete="email"
            required
            maxLength={320}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <Button type="submit" isLoading={isSubmitting} className="w-full">
            Send reset link
          </Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-gray-500">
        Remembered it? <Link to="/login" className="font-medium text-primary-600 underline underline-offset-2">Back to sign in</Link>
      </p>
    </AuthLayout>
  );
}
