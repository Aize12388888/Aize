"use client";

import Image from "next/image";
import {
  Brain,
  CircleAlert,
  Copy,
  FileText,
  FolderKanban,
  FolderOpen,
  Globe2,
  Loader2,
  Menu,
  MessageSquare,
  PanelRight,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Telescope,
  Trash2,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import type {
  ChatEvent,
  ChatMessage,
  ConversationDetail,
  ConversationSummary,
  DocumentRecord,
  HealthState,
  MemoryItem,
  Source,
  ToolEvent,
} from "@/lib/types";
import {
  groupConversationsByDate,
  previousUserContent,
} from "@/lib/chat-history";
import { DocumentPanel } from "./document-panel";
import { MemoryPanel } from "./memory-panel";
import { MessageContent } from "./message-content";
import { SettingsPanel } from "./settings-panel";

type PanelTab = "documents" | "sources";

const COMPOSER_PROMPTS = {
  search:
    "请检索并核对最新公开信息，优先使用一手来源。请说明信息日期，区分事实、推断和未知项，并附上可核对来源。我的问题是：",
  project:
    "请结合本对话中已经提供的项目资料、约束和当前进展继续工作。先确认目标和已知条件；缺少关键信息时明确指出，不要自行补造。任务：",
  research:
    "请做一份可核对的深度研究。先界定问题与范围，再使用可用工具收集多方证据；比较不同观点，指出证据冲突、局限与不确定性，最后给出结论、风险和行动建议，并只引用工具提供的来源。研究问题：",
  reason:
    "请先拆解问题，列出关键约束、假设、可能的反例和错误来源，再给出结论。对不确定之处明确标注，不要为了完整而编造。问题：",
} as const;

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || `请求失败 (${response.status})`);
  return data;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function AgentApp() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversation, setConversation] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [tools, setTools] = useState<ToolEvent[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [health, setHealth] = useState<HealthState | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>("documents");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState("");
  const [booting, setBooting] = useState(true);
  const [composerMenuOpen, setComposerMenuOpen] = useState(false);
  const [conversationSearch, setConversationSearch] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [messageAttachmentIds, setMessageAttachmentIds] = useState<string[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const composerRootRef = useRef<HTMLDivElement>(null);
  const composerFileRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeSources = messages
    .flatMap((message) => message.sources)
    .filter(
      (source, index, all) =>
        all.findIndex(
          (candidate) =>
            candidate.kind === source.kind &&
            candidate.title === source.title &&
            candidate.url === source.url &&
            candidate.page === source.page,
        ) === index,
    )
    .slice(-30);

  function notify(message: string) {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4200);
  }

  async function refreshConversations(): Promise<ConversationSummary[]> {
    try {
      const data = await readJson<{ conversations: ConversationSummary[] }>(
        await fetch("/api/conversations", { cache: "no-store" }),
      );
      setConversations(data.conversations);
      return data.conversations;
    } catch {
      return [];
    }
  }

  async function refreshDocuments() {
    try {
      const data = await readJson<{ documents: DocumentRecord[] }>(
        await fetch("/api/documents", { cache: "no-store" }),
      );
      setDocuments(data.documents);
    } catch {
      // Polling failures are transient and should not interrupt chat.
    }
  }

  async function refreshMemories() {
    try {
      const data = await readJson<{
        enabled: boolean;
        memories: MemoryItem[];
      }>(await fetch("/api/memories", { cache: "no-store" }));
      setMemoryEnabled(data.enabled);
      setMemories(data.memories);
    } catch {
      // The memory UI remains usable with its last known local snapshot.
    }
  }

  async function refreshHealth() {
    try {
      setHealth(
        await readJson<HealthState>(
          await fetch("/api/health", { cache: "no-store" }),
        ),
      );
    } catch {
      setHealth(null);
    }
  }

  async function openConversation(id: string) {
    if (streaming) return;
    try {
      const detail = await readJson<ConversationDetail>(
        await fetch(`/api/conversations/${id}`, { cache: "no-store" }),
      );
      setConversationId(detail.id);
      setConversation(detail);
      setMessages(detail.messages);
      setTools([]);
      setSidebarOpen(false);
    } catch (error) {
      notify(error instanceof Error ? error.message : "无法打开对话");
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      const [conversationData] = await Promise.all([
        refreshConversations(),
        refreshDocuments(),
        refreshMemories(),
        refreshHealth(),
      ]);
      if (!cancelled && conversationData.length) {
        await openConversation(conversationData[0].id);
      }
      if (!cancelled) {
        setBooting(false);
        if (!localStorage.getItem("morrow-privacy-seen")) setPrivacyOpen(true);
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
    // Initial bootstrap only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const hasActiveDocuments = documents.some(
      (document) =>
        document.status === "queued" || document.status === "processing",
    );
    if (!hasActiveDocuments) return;
    const timer = setInterval(() => {
      void refreshDocuments();
    }, 1800);
    return () => clearInterval(timer);
  }, [documents]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streaming, tools]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "36px";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 130)}px`;
  }, [draft]);

  useEffect(() => {
    if (!composerMenuOpen) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!composerRootRef.current?.contains(event.target as Node)) {
        setComposerMenuOpen(false);
      }
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setComposerMenuOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [composerMenuOpen]);

  useEffect(() => {
    const focusSearch = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, []);

  function startNewConversation() {
    if (streaming) return;
    setConversationId(null);
    setConversation(null);
    setMessages([]);
    setTools([]);
    setDraft("");
    setMessageAttachmentIds([]);
    setComposerMenuOpen(false);
    setConversationSearch("");
    setSidebarOpen(false);
  }

  function updateLiveAssistant(
    updater: (message: ChatMessage) => ChatMessage,
    liveId: string,
  ) {
    setMessages((current) =>
      current.map((message) =>
        message.id === liveId ? updater(message) : message,
      ),
    );
  }

  async function consumeChatStream(response: Response, liveId: string) {
    if (!response.body) throw new Error("浏览器未能读取回答流");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let gotDone = false;

    const handleEvent = (event: ChatEvent) => {
      if (event.type === "conversation") {
        setConversationId(event.conversationId);
        setConversation((current) =>
          current
            ? { ...current, title: event.title }
            : {
                id: event.conversationId,
                title: event.title,
                summary: "",
                memoryEnabled: true,
                messages: [],
              },
        );
      } else if (event.type === "delta") {
        updateLiveAssistant(
          (message) => ({ ...message, content: message.content + event.text }),
          liveId,
        );
      } else if (event.type === "tool") {
        setTools((current) => {
          const found = current.some((tool) => tool.id === event.tool.id);
          return found
            ? current.map((tool) =>
                tool.id === event.tool.id ? event.tool : tool,
              )
            : [...current, event.tool];
        });
      } else if (event.type === "sources") {
        updateLiveAssistant(
          (message) => ({ ...message, sources: event.sources }),
          liveId,
        );
      } else if (event.type === "memory") {
        notify(`已记住：${event.content}`);
        void refreshMemories();
      } else if (event.type === "done") {
        gotDone = true;
        updateLiveAssistant(
          (message) => ({
            ...message,
            id: event.messageId,
            sources: event.sources,
            status: "complete",
          }),
          liveId,
        );
      } else if (event.type === "error") {
        updateLiveAssistant(
          (message) => ({
            ...message,
            content: message.content
              ? `${message.content}\n\n请求未完成：${event.message}`
              : `请求未完成：${event.message}`,
            status: "error",
          }),
          liveId,
        );
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() || "";
      for (const block of blocks) {
        const payload = block
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (!payload) continue;
        try {
          handleEvent(JSON.parse(payload) as ChatEvent);
        } catch {
          // Ignore malformed keep-alive data; the server sends complete events.
        }
      }
    }
    if (!gotDone) {
      updateLiveAssistant(
        (message) =>
          message.status === "error"
            ? message
            : {
                ...message,
                content:
                  message.content || "回答流意外结束，请重试这条消息。",
                status: "error",
              },
        liveId,
      );
    }
  }

  async function sendMessage(overrideText?: string) {
    const text = (overrideText ?? draft).trim();
    if (!text || streaming) return;
    const attachmentSnapshot = messageAttachmentIds
      .map((id) => documents.find((document) => document.id === id))
      .filter((document): document is DocumentRecord => Boolean(document));
    if (attachmentSnapshot.some((document) => document.status !== "ready")) {
      notify("请等待附件处理完成后再发送");
      return;
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setComposerMenuOpen(false);
    if (overrideText === undefined) {
      setDraft("");
      setMessageAttachmentIds([]);
    }
    setStreaming(true);
    setTools([]);
    const now = new Date().toISOString();
    const liveUserId = `local-user-${crypto.randomUUID()}`;
    const liveAssistantId = `local-assistant-${crypto.randomUUID()}`;
    setMessages((current) => [
      ...current,
      {
        id: liveUserId,
        role: "user",
        content: text,
        sources: [],
        attachments: attachmentSnapshot.map((document) => ({
          id: document.id,
          name: document.name,
        })),
        status: "complete",
        createdAt: now,
      },
      {
        id: liveAssistantId,
        role: "assistant",
        content: "",
        sources: [],
        status: "streaming",
        createdAt: now,
      },
    ]);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: conversationId || undefined,
          message: text,
          documentIds:
            attachmentSnapshot.length > 0
              ? attachmentSnapshot.map((document) => document.id)
              : undefined,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error || "请求未被接受");
      }
      await consumeChatStream(response, liveAssistantId);
      await refreshConversations();
      void refreshHealth();
    } catch (error) {
      const aborted = controller.signal.aborted;
      updateLiveAssistant(
        (message) => ({
          ...message,
          content: aborted
            ? `${message.content}${message.content ? "\n\n" : ""}已停止生成。`
            : message.content ||
              (error instanceof Error ? error.message : "发送失败，请重试"),
          status: aborted ? "complete" : "error",
        }),
        liveAssistantId,
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setStreaming(false);
    }
  }

  function stopStreaming() {
    abortControllerRef.current?.abort();
  }

  async function copyAssistantMessage(content: string) {
    try {
      await navigator.clipboard.writeText(content);
      notify("已复制回答");
    } catch {
      notify("复制失败，请手动选择文字");
    }
  }

  function onComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  async function uploadDocument(
    file: File,
    attachToMessage = false,
  ): Promise<DocumentRecord | null> {
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const data = await readJson<{ document: DocumentRecord }>(
        await fetch("/api/documents", { method: "POST", body: form }),
      );
      setDocuments((current) => [data.document, ...current]);
      if (attachToMessage) {
        setMessageAttachmentIds((current) =>
          current.includes(data.document.id)
            ? current
            : [...current, data.document.id],
        );
        notify("附件已添加到当前消息");
      } else {
        setPanelOpen(true);
        setPanelTab("documents");
        notify("资料已加入处理队列");
      }
      void refreshHealth();
      return data.document;
    } catch (error) {
      notify(error instanceof Error ? error.message : "上传失败");
      return null;
    } finally {
      setUploading(false);
    }
  }

  function attachDocumentToMessage(document: DocumentRecord) {
    setMessageAttachmentIds((current) =>
      current.includes(document.id) ? current : [...current, document.id],
    );
    setPanelOpen(false);
    notify("附件已添加到当前消息");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function removeMessageAttachment(id: string) {
    setMessageAttachmentIds((current) =>
      current.filter((attachmentId) => attachmentId !== id),
    );
  }

  async function deleteDocument(id: string) {
    const document = documents.find((item) => item.id === id);
    if (!document) return;
    if (!window.confirm(`删除“${document.name}”？相关检索索引也会清除。`)) return;
    try {
      const response = await fetch(`/api/documents/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error || "删除失败");
      }
      setDocuments((current) => current.filter((item) => item.id !== id));
      setMessageAttachmentIds((current) =>
        current.filter((attachmentId) => attachmentId !== id),
      );
      notify("资料已删除");
    } catch (error) {
      notify(error instanceof Error ? error.message : "删除失败");
    }
  }

  async function toggleMemory(enabled: boolean) {
    try {
      await readJson<{ enabled: boolean }>(
        await fetch("/api/memories", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled }),
        }),
      );
      setMemoryEnabled(enabled);
    } catch (error) {
      notify(error instanceof Error ? error.message : "无法更新记忆设置");
    }
  }

  async function updateMemory(
    id: string,
    values: Partial<{ content: string; enabled: boolean }>,
  ) {
    try {
      const updated = await readJson<MemoryItem>(
        await fetch(`/api/memories/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        }),
      );
      setMemories((current) =>
        current.map((memory) => (memory.id === id ? updated : memory)),
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : "更新记忆失败");
    }
  }

  async function deleteMemory(id: string) {
    try {
      const response = await fetch(`/api/memories/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("删除记忆失败");
      setMemories((current) => current.filter((memory) => memory.id !== id));
    } catch (error) {
      notify(error instanceof Error ? error.message : "删除记忆失败");
    }
  }

  async function renameConversationItem(
    id: string,
    currentTitle: string,
  ) {
    const nextTitle = window.prompt("重命名对话", currentTitle)?.trim();
    if (!nextTitle || nextTitle === currentTitle) return;
    try {
      const updated = await readJson<ConversationDetail>(
        await fetch(`/api/conversations/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: nextTitle }),
        }),
      );
      setConversations((current) =>
        current.map((item) =>
          item.id === id ? { ...item, title: updated.title } : item,
        ),
      );
      if (conversationId === id) {
        setConversation((current) =>
          current ? { ...current, title: updated.title } : current,
        );
      }
      notify("对话已重命名");
    } catch (error) {
      notify(error instanceof Error ? error.message : "重命名失败");
    }
  }

  async function deleteConversationItem(id: string, title: string) {
    if (!window.confirm(`删除对话“${title}”？此操作无法撤销。`)) return;
    try {
      const response = await fetch(`/api/conversations/${id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("删除对话失败");
      setConversations((current) => current.filter((item) => item.id !== id));
      if (conversationId === id) startNewConversation();
      notify("对话已删除");
    } catch (error) {
      notify(error instanceof Error ? error.message : "删除对话失败");
    }
  }

  const title = conversation?.title || "新对话";
  const primaryIssue = health?.issues[0];
  const normalizedSearch = conversationSearch.trim().toLocaleLowerCase("zh-CN");
  const visibleConversations = normalizedSearch
    ? conversations.filter((item) =>
        `${item.title} ${item.preview}`.toLocaleLowerCase("zh-CN").includes(normalizedSearch),
      )
    : conversations;
  const groupedConversations = groupConversationsByDate(visibleConversations);
  const attachedDocuments = messageAttachmentIds
    .map((id) => documents.find((document) => document.id === id))
    .filter((document): document is DocumentRecord => Boolean(document));
  const attachmentsReady = attachedDocuments.every(
    (document) => document.status === "ready",
  );

  function primeComposer(text: string) {
    setDraft(text);
    setComposerMenuOpen(false);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function renderComposer(variant: "empty" | "docked") {
    return (
      <div
        ref={composerRootRef}
        className={`composer-wrap ${variant}`}
      >
        <div
          className={`composer-shell ${composerMenuOpen ? "menu-open" : ""}`}
        >
          <input
            ref={composerFileRef}
            type="file"
            hidden
            accept=".pdf,.txt,.md,.markdown,.docx,.png,.jpg,.jpeg"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadDocument(file, true);
              event.target.value = "";
            }}
          />
          {attachedDocuments.length > 0 && (
            <div className="composer-attachments" aria-label="当前消息附件">
              {attachedDocuments.map((document) => (
                <span
                  className={`composer-attachment ${document.status}`}
                  key={document.id}
                  title={document.name}
                >
                  {document.status === "ready" ? (
                    <FileText size={13} />
                  ) : (
                    <Loader2 className="spin" size={13} />
                  )}
                  <span>{document.name}</span>
                  <button
                    type="button"
                    onClick={() => removeMessageAttachment(document.id)}
                    aria-label={`移除附件：${document.name}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="composer">
            <button
              type="button"
              className={`composer-plus ${composerMenuOpen ? "open" : ""}`}
              onClick={() => setComposerMenuOpen((open) => !open)}
              aria-expanded={composerMenuOpen}
              aria-haspopup="menu"
              aria-label={composerMenuOpen ? "关闭添加菜单" : "添加内容"}
            >
              <Plus size={19} strokeWidth={2} />
            </button>
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onComposerKeyDown}
              placeholder="问🐱耋一个问题，或让我去查资料…"
              aria-label="向耄耋提问"
              rows={1}
              disabled={streaming}
            />
            <button
              className={`send-button ${streaming ? "stop-button" : ""}`}
              onClick={() =>
                streaming ? stopStreaming() : void sendMessage()
              }
              disabled={!streaming && (!draft.trim() || !attachmentsReady)}
              aria-label={streaming ? "停止生成" : "发送"}
            >
              {streaming ? <Square size={12} fill="currentColor" /> : <Send size={15} />}
            </button>
          </div>

          {composerMenuOpen && (
            <div className="composer-menu" role="menu" aria-label="添加内容">
              <button
                type="button"
                role="menuitem"
                className="composer-menu-item"
                onClick={() => {
                  setComposerMenuOpen(false);
                  composerFileRef.current?.click();
                }}
              >
                <span className="composer-menu-icon">
                  <Paperclip size={18} />
                </span>
                <span className="composer-menu-copy">
                  <strong>添加照片和文件</strong>
                  <small>从计算机上传</small>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="composer-menu-item"
                onClick={() => {
                  setComposerMenuOpen(false);
                  setPanelOpen(true);
                  setPanelTab("documents");
                }}
              >
                <span className="composer-menu-icon">
                  <FolderOpen size={18} />
                </span>
                <span className="composer-menu-copy">
                  <strong>从资料库添加</strong>
                  <small>浏览并选择你的文件</small>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="composer-menu-item"
                onClick={() => primeComposer(COMPOSER_PROMPTS.search)}
              >
                <span className="composer-menu-icon">
                  <Globe2 size={18} />
                </span>
                <span className="composer-menu-copy">
                  <strong>网页搜索</strong>
                  <small>查找实时新闻和信息</small>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="composer-menu-item"
                onClick={() => primeComposer(COMPOSER_PROMPTS.project)}
              >
                <span className="composer-menu-icon">
                  <FolderKanban size={18} />
                </span>
                <span className="composer-menu-copy">
                  <strong>在项目中工作</strong>
                  <small>结合当前项目继续对话</small>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="composer-menu-item"
                onClick={() =>
                  primeComposer(COMPOSER_PROMPTS.research)
                }
              >
                <span className="composer-menu-icon">
                  <Telescope size={18} />
                </span>
                <span className="composer-menu-copy">
                  <strong>深度研究</strong>
                  <small>获取更完整的分析与报告</small>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="composer-menu-item"
                onClick={() => primeComposer(COMPOSER_PROMPTS.reason)}
              >
                <span className="composer-menu-icon">
                  <Brain size={18} />
                </span>
                <span className="composer-menu-copy">
                  <strong>思考一下</strong>
                  <small>让回答更有条理</small>
                </span>
              </button>
            </div>
          )}
        </div>
        {variant === "docked" && (
          <div className="composer-note">
            Enter 发送 · Shift + Enter 换行 · 回答可能出错，请核对引用来源
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="agent-shell">
      {sidebarOpen && (
        <button
          className="mobile-scrim"
          aria-label="关闭侧栏"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside className={`sidebar ${sidebarOpen ? "mobile-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <Image
              className="brand-avatar-image"
              src="/cat-avatar.png"
              alt=""
              width={160}
              height={160}
              priority
            />
          </div>
          <div>
            <div className="brand-name">🐱耋</div>
          </div>
        </div>
        <button className="new-chat" onClick={startNewConversation}>
          <Plus size={15} />
          新建对话
        </button>
        <div className="history-search" role="search">
          <Search size={14} aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            value={conversationSearch}
            onChange={(event) => setConversationSearch(event.target.value)}
            placeholder="搜索历史对话"
            aria-label="搜索历史对话"
          />
          {conversationSearch && (
            <button
              type="button"
              className="history-search-clear"
              onClick={() => setConversationSearch("")}
              aria-label="清空搜索"
            >
              <X size={13} />
            </button>
          )}
        </div>
        <div className="sidebar-label">
          <span>最近对话</span>
          <MessageSquare size={11} />
        </div>
        <div className="conversation-list">
          {groupedConversations.map((group) => (
            <section className="conversation-group" key={group.label}>
              <div className="conversation-group-label">{group.label}</div>
              {group.items.map((item) => (
                <div
                  className={`conversation-row ${item.id === conversationId ? "active" : ""}`}
                  key={item.id}
                >
                  <button
                    className="conversation-item"
                    onClick={() => void openConversation(item.id)}
                    disabled={streaming}
                  >
                    <MessageSquare size={13} />
                    <span className="conversation-copy">
                      <span className="conversation-title">{item.title}</span>
                      <span className="conversation-preview">
                        {item.preview || "开始对话"}
                      </span>
                    </span>
                  </button>
                  <div className="conversation-actions">
                    <button
                      type="button"
                      onClick={() =>
                        void renameConversationItem(item.id, item.title)
                      }
                      aria-label={`重命名对话：${item.title}`}
                      title="重命名"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void deleteConversationItem(item.id, item.title)
                      }
                      disabled={streaming && item.id === conversationId}
                      aria-label={`删除对话：${item.title}`}
                      title="删除"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </section>
          ))}
          {!visibleConversations.length && !booting && (
            <div className="empty-panel" style={{ padding: 18 }}>
              {normalizedSearch ? "没有找到匹配的历史对话" : "对话会安全地保存在本机"}
            </div>
          )}
        </div>
        <div className="sidebar-status">
          <i
            className={`status-dot ${health?.worker === "online" ? "online" : ""}`}
          />
          {health?.worker === "online" ? "本地服务在线" : "文档 worker 未连接"}
        </div>
        <div className="sidebar-footer">
          <button
            className="sidebar-tool"
            onClick={() => {
              setPanelOpen(true);
              setPanelTab("documents");
            }}
          >
            <FileText size={13} /> 资料库
          </button>
          <button className="sidebar-tool" onClick={() => setMemoryOpen(true)}>
            <Brain size={13} /> 记忆
          </button>
          <button className="sidebar-tool" onClick={() => setSettingsOpen(true)}>
            <Settings size={13} /> 设置
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            onClick={() => setSidebarOpen(true)}
            aria-label="打开侧栏"
            aria-expanded={sidebarOpen}
          >
            <Menu size={16} />
          </button>
          <div className="topbar-title">
            <h1>{title}</h1>
            <p>先判断需要哪类证据，再给出可核对的回答</p>
          </div>
          <div className="topbar-actions">
            <button
              className="icon-button"
              onClick={() => setMemoryOpen(true)}
              title="长期记忆"
              aria-label="长期记忆"
            >
              <Brain size={15} />
            </button>
            <button
              className="icon-button context-toggle"
              onClick={() => setPanelOpen((open) => !open)}
              title={panelOpen ? "收起资料与来源" : "打开资料与来源"}
              aria-label={panelOpen ? "收起资料与来源" : "打开资料与来源"}
              aria-expanded={panelOpen}
            >
              <PanelRight size={15} />
              <span>{panelOpen ? "收起面板" : "资料与来源"}</span>
            </button>
          </div>
        </header>

        <div className={`workspace ${panelOpen ? "with-panel" : ""}`}>
          <section className="chat-column">
            {primaryIssue && (
              <div className="warning-strip">
                <CircleAlert size={12} />
                <span>{primaryIssue}</span>
                {health && health.issues.length > 1 && (
                  <span>（另有 {health.issues.length - 1} 项提示）</span>
                )}
              </div>
            )}
            <div className="message-scroll">
              {!messages.length && !booting ? (
                <div className="empty-state">
                  <div className="empty-inner">
                    <div className="orb">
                      <Image
                        className="brand-avatar-image"
                        src="/cat-avatar.png"
                        alt=""
                        width={160}
                        height={160}
                      />
                    </div>
                    <h2>今天想弄明白什么？</h2>
                    {renderComposer("empty")}
                  </div>
                </div>
              ) : (
                <div className="message-list">
                  {messages.map((message, index) =>
                    message.role === "user" ? (
                      <article className="message user" key={message.id}>
                        <div className="user-bubble">
                          {message.content}
                          {message.attachments &&
                            message.attachments.length > 0 && (
                              <span className="user-attachment-list">
                                {message.attachments.map((attachment) => (
                                  <span
                                    className="user-attachment"
                                    key={attachment.id}
                                  >
                                    <FileText size={11} />
                                    {attachment.name}
                                  </span>
                                ))}
                              </span>
                            )}
                        </div>
                      </article>
                    ) : (
                      <article className="message assistant" key={message.id}>
                        <div className="assistant-mark">
                          <Image
                            className="brand-avatar-image"
                            src="/cat-avatar.png"
                            alt=""
                            width={160}
                            height={160}
                          />
                        </div>
                        <div className="assistant-body">
                          <div className="assistant-name">
                            <span>🐱耋</span>
                            {message.status === "complete" && (
                              <span>{formatTime(message.createdAt)}</span>
                            )}
                          </div>
                          {index === messages.length - 1 && tools.length > 0 && (
                            <div className="tool-stack">
                              {tools.map((tool) => (
                                <span
                                  className={`tool-chip ${tool.status}`}
                                  key={tool.id}
                                  title={tool.detail}
                                >
                                  {tool.status === "running" ? (
                                    <Search size={9} />
                                  ) : tool.status === "complete" ? (
                                    <Sparkles size={9} />
                                  ) : (
                                    <CircleAlert size={9} />
                                  )}
                                  {tool.label}
                                </span>
                              ))}
                            </div>
                          )}
                          {!message.content && message.status === "streaming" ? (
                            <div className="typing-dots">
                              <i />
                              <i />
                              <i />
                            </div>
                          ) : message.status === "error" && !message.sources.length ? (
                            <div className="error-card">{message.content}</div>
                          ) : (
                            <MessageContent
                              content={message.content}
                              sources={message.sources}
                            />
                          )}
                          {message.sources.length > 0 && (
                            <details className="inline-sources">
                              <summary>查看 {message.sources.length} 个来源</summary>
                              <div className="inline-source-list">
                                {message.sources.map((source) =>
                                  source.url ? (
                                    <a
                                      className="inline-source"
                                      key={`${source.id}-${source.url}`}
                                      href={source.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      <strong>[{source.id}]</strong>
                                      <span>
                                        {source.title}
                                        {source.page ? ` · 第 ${source.page} 页` : ""}
                                      </span>
                                    </a>
                                  ) : (
                                    <div
                                      className="inline-source"
                                      key={`${source.id}-${source.documentId}-${source.page}`}
                                    >
                                      <strong>[{source.id}]</strong>
                                      <span>
                                        {source.title}
                                        {source.page ? ` · 第 ${source.page} 页` : ""}
                                      </span>
                                    </div>
                                  ),
                                )}
                              </div>
                            </details>
                          )}
                          {message.status !== "streaming" &&
                            message.content && (
                              <div className="message-actions">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyAssistantMessage(message.content)
                                  }
                                >
                                  <Copy size={12} /> 复制
                                </button>
                                {previousUserContent(messages, index) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const text = previousUserContent(
                                        messages,
                                        index,
                                      );
                                      if (text) void sendMessage(text);
                                    }}
                                    disabled={streaming}
                                  >
                                    <RotateCcw size={12} /> 重新发送
                                  </button>
                                )}
                              </div>
                            )}
                        </div>
                      </article>
                    ),
                  )}
                  <div ref={bottomRef} />
                </div>
              )}
            </div>

            {messages.length > 0 && renderComposer("docked")}
          </section>

          {panelOpen && (
            <aside className="context-panel">
              <div className="panel-tabs">
                <button
                  className={`panel-tab ${panelTab === "documents" ? "active" : ""}`}
                  onClick={() => setPanelTab("documents")}
                >
                  <FileText size={12} /> 资料库
                </button>
                <button
                  className={`panel-tab ${panelTab === "sources" ? "active" : ""}`}
                  onClick={() => setPanelTab("sources")}
                >
                  <Globe2 size={12} /> 来源
                  {activeSources.length > 0 && ` ${activeSources.length}`}
                </button>
              </div>
              <div className="panel-scroll">
                {panelTab === "documents" ? (
                  <DocumentPanel
                    documents={documents}
                    health={health}
                    onUpload={async (file) => {
                      await uploadDocument(file);
                    }}
                    onDelete={deleteDocument}
                    onAttach={attachDocumentToMessage}
                    attachedIds={messageAttachmentIds}
                    uploading={uploading}
                  />
                ) : (
                  <SourceList sources={activeSources} />
                )}
              </div>
            </aside>
          )}
        </div>
      </main>

      {memoryOpen && (
        <MemoryPanel
          memories={memories}
          enabled={memoryEnabled}
          onClose={() => setMemoryOpen(false)}
          onToggleEnabled={toggleMemory}
          onUpdate={updateMemory}
          onDelete={deleteMemory}
        />
      )}

      {settingsOpen && (
        <SettingsPanel
          onClose={() => setSettingsOpen(false)}
          onSaved={() => void refreshHealth()}
        />
      )}

      {privacyOpen && (
        <div className="modal-backdrop">
          <section className="modal privacy-modal">
            <header className="modal-header">
              <div>
                <h2>开始前，先说清数据去哪</h2>
                <p>这是一套只在本机使用的单用户版本。</p>
              </div>
              <button
                className="icon-button"
                onClick={() => {
                  localStorage.setItem("morrow-privacy-seen", "1");
                  setPrivacyOpen(false);
                }}
              >
                <X size={15} />
              </button>
            </header>
            <div className="modal-body">
              <div className="privacy-flow">
                <div className="privacy-step">
                  <ShieldCheck size={16} />
                  <span>会话、记忆、上传文件和索引都保存在本机 SQLite 与 data 目录中。</span>
                </div>
                <div className="privacy-step">
                  <Globe2 size={16} />
                  <span>需要最新信息时，搜索问题会发送给 Tavily；公开网页内容会回到 Agent。</span>
                </div>
                <div className="privacy-step">
                  <Sparkles size={16} />
                  <span>问题与命中的资料片段会发送给你配置的模型接口；资料不会发送给搜索服务。</span>
                </div>
              </div>
              <button
                className="primary-button"
                onClick={() => {
                  localStorage.setItem("morrow-privacy-seen", "1");
                  setPrivacyOpen(false);
                }}
              >
                我知道了，开始使用
              </button>
            </div>
          </section>
        </div>
      )}

      {toast && (
        <div className="toast">
          <CheckMark />
          {toast}
        </div>
      )}
    </div>
  );
}

function CheckMark() {
  return (
    <span className="toast-check">✓</span>
  );
}

function SourceList({ sources }: { sources: Source[] }) {
  if (!sources.length) {
    return (
      <div className="empty-panel">
        当 Agent 查询网页或读取文档时，可核对来源会出现在这里。
      </div>
    );
  }
  return (
    <>
      <div className="panel-heading">
        <h3>本轮可用来源</h3>
        <span>{sources.length} 项</span>
      </div>
      {sources.map((source) => {
        const body = (
          <>
            <div className="source-kicker">
              {source.kind === "web" ? "网页" : "个人文档"} · {source.id}
            </div>
            <div className="source-title">
              {source.title}
              {source.page ? ` · 第 ${source.page} 页` : ""}
            </div>
            <div className="source-snippet">{source.snippet}</div>
          </>
        );
        return source.url ? (
          <a
            className="source-card"
            key={`${source.id}-${source.url}`}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {body}
          </a>
        ) : (
          <div
            className="source-card"
            key={`${source.id}-${source.documentId}-${source.page}`}
          >
            {body}
          </div>
        );
      })}
    </>
  );
}

