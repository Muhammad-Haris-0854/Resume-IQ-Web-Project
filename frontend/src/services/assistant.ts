import { request } from "@/lib/api";
import type { AssistantChatResponse, AssistantMessage } from "@/types";

export const assistantApi = {
  chat: (
    payload: {
      message: string;
      history: Array<Pick<AssistantMessage, "role" | "content">>;
      current_path?: string;
    },
    authenticated: boolean,
  ) =>
    request<AssistantChatResponse>("/v1/assistant/chat", {
      method: "POST",
      body: payload,
      auth: authenticated,
    }),
};
