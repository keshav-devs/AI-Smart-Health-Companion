import apiClient from "@/api/client";

export interface HealthChatResponse {
  answer: string;
  key_points: string[];
  next_steps: string[];
  emergency: boolean;
  report_context_used?: boolean;
  reports_in_context?: number;
  disclaimer: string;
}

export interface HealthChatTurn {
  role: "user" | "assistant";
  content: string;
}

export async function sendHealthQuestion(
  message: string,
  includeConfirmedReports: boolean,
  history: HealthChatTurn[],
  profileId: string,
): Promise<HealthChatResponse> {
  const response = await apiClient.post<HealthChatResponse>("/chat", {
    message,
    include_confirmed_reports: includeConfirmedReports,
    history: history.slice(-8),
  }, { timeout: 60000, params: { profile_id: profileId } });
  return response.data;
}
