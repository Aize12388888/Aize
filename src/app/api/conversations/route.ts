import {
  createConversation,
  listConversations,
} from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ conversations: listConversations() });
}

export async function POST(request: Request) {
  let title = "新对话";
  try {
    const body = (await request.json()) as { title?: string };
    if (typeof body.title === "string" && body.title.trim()) {
      title = body.title.trim().slice(0, 80);
    }
  } catch {
    // An empty body creates a conversation with the default title.
  }
  return Response.json(createConversation(title), { status: 201 });
}

