"use client";

import { Brain, Pencil, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { MemoryItem } from "@/lib/types";

const categoryLabels: Record<MemoryItem["category"], string> = {
  preference: "偏好",
  profile: "个人信息",
  project: "项目",
  instruction: "长期指令",
};

export function MemoryPanel({
  memories,
  enabled,
  onClose,
  onToggleEnabled,
  onUpdate,
  onDelete,
}: {
  memories: MemoryItem[];
  enabled: boolean;
  onClose: () => void;
  onToggleEnabled: (enabled: boolean) => Promise<void>;
  onUpdate: (id: string, values: Partial<{ content: string; enabled: boolean }>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<Record<string, string>>({});

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="modal"
        onMouseDown={(event) => event.stopPropagation()}
        aria-label="长期记忆"
      >
        <header className="modal-header">
          <div>
            <h2>长期记忆</h2>
            <p>只从你的明确表达中提炼，内容始终可以修改或删除。</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭">
            <X size={15} />
          </button>
        </header>
        <div className="modal-body">
          <div className="toggle-row">
            <div>
              <strong>自动提炼记忆</strong>
              <span>关闭后已有记忆不会使用，也不会新增</span>
            </div>
            <button
              className={`switch ${enabled ? "on" : ""}`}
              onClick={() => void onToggleEnabled(!enabled)}
              aria-label={enabled ? "关闭自动记忆" : "开启自动记忆"}
            >
              <i />
            </button>
          </div>
          {memories.length ? (
            memories.map((memory) => {
              const value = editing[memory.id] ?? memory.content;
              return (
                <article className="memory-card" key={memory.id}>
                  <div className="memory-meta">
                    <span>{categoryLabels[memory.category]}</span>
                    <span>{memory.enabled ? "正在使用" : "已停用"}</span>
                  </div>
                  <textarea
                    className="memory-content"
                    rows={2}
                    value={value}
                    onChange={(event) =>
                      setEditing((current) => ({
                        ...current,
                        [memory.id]: event.target.value,
                      }))
                    }
                  />
                  <div className="memory-actions">
                    {value !== memory.content && (
                      <button
                        className="small-button"
                        onClick={() => {
                          void onUpdate(memory.id, { content: value }).then(() =>
                            setEditing((current) => {
                              const next = { ...current };
                              delete next[memory.id];
                              return next;
                            }),
                          );
                        }}
                      >
                        <Pencil size={9} /> 保存
                      </button>
                    )}
                    <button
                      className="small-button"
                      onClick={() =>
                        void onUpdate(memory.id, { enabled: !memory.enabled })
                      }
                    >
                      {memory.enabled ? "停用" : "启用"}
                    </button>
                    <button
                      className="small-button"
                      onClick={() => void onDelete(memory.id)}
                    >
                      <Trash2 size={9} /> 删除
                    </button>
                  </div>
                </article>
              );
            })
          ) : (
            <div className="empty-panel">
              <Brain size={26} style={{ margin: "0 auto 10px", display: "block" }} />
              完成几轮对话后，稳定的偏好和项目信息会出现在这里。
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

