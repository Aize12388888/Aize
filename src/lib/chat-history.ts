import type { ChatMessage, ConversationSummary } from "@/lib/types";

export type ConversationGroup = {
  label: string;
  items: ConversationSummary[];
};

export function groupConversationsByDate(
  conversations: ConversationSummary[],
  now = new Date(),
): ConversationGroup[] {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfRecent = new Date(startOfToday);
  startOfRecent.setDate(startOfRecent.getDate() - 6);

  const groups: ConversationGroup[] = [
    { label: "今天", items: [] },
    { label: "近 7 天", items: [] },
    { label: "更早", items: [] },
  ];

  for (const conversation of conversations) {
    const updatedAt = new Date(conversation.updatedAt);
    if (updatedAt >= startOfToday) groups[0].items.push(conversation);
    else if (updatedAt >= startOfRecent) groups[1].items.push(conversation);
    else groups[2].items.push(conversation);
  }

  return groups.filter((group) => group.items.length > 0);
}

export function previousUserContent(
  messages: ChatMessage[],
  index: number,
): string | null {
  for (let cursor = Math.min(index - 1, messages.length - 1); cursor >= 0; cursor -= 1) {
    if (messages[cursor]?.role === "user") return messages[cursor].content;
  }
  return null;
}
