"use client";

import {
  Activity,
  CheckCircle2,
  Globe2,
  KeyRound,
  Loader2,
  Server,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

type SettingsState = {
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  hasTavilyApiKey: boolean;
  searchConfigured: boolean;
  configured: boolean;
};

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || `请求失败 (${response.status})`);
  return data;
}

export function SettingsPanel({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [tavilyApiKey, setTavilyApiKey] = useState("");
  const [hasApiKey, setHasApiKey] = useState(false);
  const [hasTavilyApiKey, setHasTavilyApiKey] = useState(false);
  const [searchConfigured, setSearchConfigured] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<"model" | "search" | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadSettings() {
      try {
        const data = await readJson<SettingsState>(
          await fetch("/api/settings", { cache: "no-store" }),
        );
        if (cancelled) return;
        setBaseUrl(data.baseUrl);
        setModel(data.model);
        setHasApiKey(data.hasApiKey);
        setHasTavilyApiKey(data.hasTavilyApiKey);
        setSearchConfigured(data.searchConfigured);
        setConfigured(data.configured);
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "无法读取模型设置",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    void loadSettings();
    return () => {
      cancelled = true;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const data = await readJson<SettingsState>(
        await fetch("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            baseUrl,
            model,
            apiKey: apiKey || undefined,
            tavilyApiKey: tavilyApiKey || undefined,
          }),
        }),
      );
      setBaseUrl(data.baseUrl);
      setModel(data.model);
      setHasApiKey(data.hasApiKey);
      setHasTavilyApiKey(data.hasTavilyApiKey);
      setSearchConfigured(data.searchConfigured);
      setConfigured(data.configured);
      setApiKey("");
      setTavilyApiKey("");
      setMessage("设置已保存，并已应用到当前会话");
      onSaved();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "无法保存模型设置",
      );
    } finally {
      setSaving(false);
    }
  }

  async function testConnection(mode: "model" | "search") {
    setTesting(mode);
    setTestResult(null);
    try {
      const result = await readJson<{ ok: boolean; message: string }>(
        await fetch("/api/settings/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode }),
        }),
      );
      setTestResult(result);
    } catch (testError) {
      setTestResult({
        ok: false,
        message:
          testError instanceof Error ? testError.message : "连接测试失败",
      });
    } finally {
      setTesting(null);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="modal settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-header settings-header">
          <div>
            <div className="settings-title-row">
              <h2 id="settings-title">模型服务设置</h2>
              <span
                className={`settings-status ${configured ? "ready" : "demo"}`}
              >
                {configured ? "真实模型已配置" : "当前为本地演示"}
              </span>
              <span
                className={`settings-status ${searchConfigured ? "ready" : "demo"}`}
              >
                {searchConfigured ? "联网搜索已配置" : "联网搜索未配置"}
              </span>
            </div>
            <p>配置以后，聊天会自动切换到真实模型服务。</p>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="关闭设置"
          >
            <X size={15} />
          </button>
        </header>

        <form className="modal-body settings-form" onSubmit={saveSettings}>
          {loading ? (
            <div className="settings-loading" role="status">
              <Loader2 className="spin" size={18} />
              正在读取设置…
            </div>
          ) : (
            <>
              <label className="settings-field">
                <span className="settings-label">
                  <Server size={14} /> 模型接口地址
                </span>
                <input
                  type="url"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="https://api.deepseek.com/v1"
                  required
                  autoFocus
                  spellCheck={false}
                />
                <small>OpenAI 兼容接口地址，通常以 /v1 结尾。</small>
              </label>

              <label className="settings-field">
                <span className="settings-label">
                  <KeyRound size={14} /> API Key
                </span>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={
                    hasApiKey ? "已保存，留空表示保持不变" : "输入 API Key"
                  }
                  autoComplete="new-password"
                  spellCheck={false}
                />
                <small>
                  Key 只保存在本机，设置接口不会把明文 Key 返回给浏览器。
                </small>
              </label>

              <label className="settings-field">
                <span className="settings-label">模型名称</span>
                <input
                  type="text"
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  placeholder="deepseek-chat"
                  required
                  spellCheck={false}
                />
                <small>
                  纯文本模型只能读取图片中经本机 OCR 提取出的文字，不能理解人物、物体或画面布局。
                </small>
              </label>

              <label className="settings-field">
                <span className="settings-label">
                  <Globe2 size={14} /> Tavily API Key
                </span>
                <input
                  type="password"
                  value={tavilyApiKey}
                  onChange={(event) => setTavilyApiKey(event.target.value)}
                  placeholder={
                    hasTavilyApiKey
                      ? "已保存，留空表示保持不变"
                      : "输入 TAVILY_API_KEY"
                  }
                  autoComplete="new-password"
                  spellCheck={false}
                />
                <small>
                  用于网页搜索和实时信息核验，只保存在本机，不会返回明文。
                </small>
              </label>

              <div className="settings-test-actions">
                <button
                  type="button"
                  className="settings-test-button"
                  onClick={() => void testConnection("model")}
                  disabled={testing !== null || loading || saving}
                >
                  {testing === "model" ? (
                    <Loader2 className="spin" size={14} />
                  ) : (
                    <Activity size={14} />
                  )}
                  测试模型
                </button>
                <button
                  type="button"
                  className="settings-test-button"
                  onClick={() => void testConnection("search")}
                  disabled={testing !== null || loading || saving}
                >
                  {testing === "search" ? (
                    <Loader2 className="spin" size={14} />
                  ) : (
                    <Globe2 size={14} />
                  )}
                  测试搜索
                </button>
              </div>

              {testResult && (
                <div
                  className={`settings-message ${testResult.ok ? "success" : "error"}`}
                  aria-live="polite"
                >
                  {testResult.ok && <CheckCircle2 size={14} />}
                  {testResult.message}
                </div>
              )}

              {message && (
                <div className="settings-message success" aria-live="polite">
                  <CheckCircle2 size={14} /> {message}
                </div>
              )}
              {error && (
                <div className="settings-message error" aria-live="polite">
                  {error}
                </div>
              )}

              <button
                className="primary-button"
                type="submit"
                disabled={saving || loading}
              >
                {saving ? "正在保存…" : "保存设置"}
              </button>
              <p className="settings-footnote">
                设置文件保存在本机 data 目录。也可以继续使用手动配置的
                .env.local，环境变量具有更高优先级。
              </p>
            </>
          )}
        </form>
      </section>
    </div>
  );
}
