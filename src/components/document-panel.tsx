"use client";

import {
  Check,
  FileText,
  Loader2,
  Paperclip,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useRef } from "react";
import type { DocumentRecord, HealthState } from "@/lib/types";

const statusText: Record<DocumentRecord["status"], string> = {
  queued: "等待处理",
  processing: "正在解析",
  ready: "可以提问",
  failed: "处理失败",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function DocumentPanel({
  documents,
  health,
  onUpload,
  onDelete,
  onAttach,
  attachedIds,
  uploading,
}: {
  documents: DocumentRecord[];
  health: HealthState | null;
  onUpload: (file: File) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onAttach: (document: DocumentRecord) => void;
  attachedIds: string[];
  uploading: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <div className="panel-heading">
        <h3>资料库</h3>
        <span>{documents.filter((doc) => doc.status === "ready").length} 份可检索</span>
      </div>
      <input
        ref={inputRef}
        type="file"
        hidden
        accept=".pdf,.txt,.md,.markdown,.docx,.png,.jpg,.jpeg"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void onUpload(file);
          event.target.value = "";
        }}
      />
      <button
        className="upload-zone"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        style={{ width: "100%", cursor: uploading ? "wait" : "pointer" }}
      >
        {uploading ? <Loader2 className="spin" size={20} /> : <UploadCloud size={20} />}
        <strong>{uploading ? "正在上传..." : "添加资料"}</strong>
        PDF、Word、文本或扫描图片（仅识别文字），最大 25 MB
      </button>
      <div className="privacy-note">
        <ShieldCheck size={13} />
        <span>
          文件只保存在本机。提问时命中的片段会发送给所配置的模型服务，
          不会发送给搜索服务。
        </span>
      </div>
      {!health?.ocrReady && (
        <div className="warning-strip" style={{ margin: "0 0 12px" }}>
          扫描件暂不可处理，运行 <code>pnpm ocr:setup</code> 安装语言包。
        </div>
      )}
      {documents.length ? (
        documents.map((document) => (
          <div className="document-card" key={document.id}>
            <div className="document-row">
              <div className="document-icon">
                {document.status === "ready" ? (
                  <Check size={14} />
                ) : document.status === "processing" || document.status === "queued" ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <FileText size={14} />
                )}
              </div>
              <div className="document-copy">
                <div className="document-name" title={document.name}>
                  {document.name}
                </div>
                <div className="document-meta">
                  {statusText[document.status]} · {formatBytes(document.size)}
                  {document.pageCount ? ` · ${document.pageCount} 页` : ""}
                </div>
              </div>
              <button
                className={`quiet-icon attach-icon ${attachedIds.includes(document.id) ? "active" : ""}`}
                title={
                  attachedIds.includes(document.id)
                    ? "已附加到当前消息"
                    : "附加到当前消息"
                }
                onClick={() => onAttach(document)}
                disabled={attachedIds.includes(document.id)}
                aria-label={`附加资料：${document.name}`}
              >
                {attachedIds.includes(document.id) ? (
                  <Check size={13} />
                ) : (
                  <Paperclip size={13} />
                )}
              </button>
              <button
                className="quiet-icon"
                title="删除资料"
                onClick={() => void onDelete(document.id)}
                disabled={document.status === "processing"}
              >
                <Trash2 size={13} />
              </button>
            </div>
            {document.status === "processing" && (
              <div className="progress-track">
                <i style={{ width: `${document.progress}%` }} />
              </div>
            )}
            {document.error && document.status === "failed" && (
              <div className="document-meta" style={{ color: "#a44f42" }}>
                {document.error}
              </div>
            )}
          </div>
        ))
      ) : (
        <div className="empty-panel">
          还没有资料。上传一份 PDF 或扫描件，然后在对话里直接提问。
        </div>
      )}
    </>
  );
}

