import type { Metadata } from "next";
import { AssistantChat } from "@/components/assistant/assistant-chat";

export const metadata: Metadata = {
  title: "Bechedaw Assistant | Bechedaw.com",
  description: "Chat with Bechedaw Assistant to find suitable approved listings and get answers about buying and selling on Bechedaw.com.",
};

export default function AssistantPage() {
  return <AssistantChat />;
}
