import React, { useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Trash2,
  CheckSquare,
  Square,
  Eye,
  ShieldCheck,
  Loader2,
  Plus,
} from 'lucide-react';
import type { AllowedModel, IngestedDocument } from '../types/magi';

interface DataIngestPanelProps {
  documents: IngestedDocument[];
  model: AllowedModel;
  onAddDocument: (doc: IngestedDocument) => void;
  onToggleDocument: (id: string) => void;
  onRemoveDocument: (id: string) => void;
  onToggleAll: (active: boolean) => void;
  onSendToAuditor: (doc: IngestedDocument) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DataIngestPanel: React.FC<DataIngestPanelProps> = ({
  documents,
  model,
  onAddDocument,
  onToggleDocument,
  onRemoveDocument,
  onToggleAll,
  onSendToAuditor,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [processingFiles, setProcessingFiles] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [inspectDocId, setInspectDocId] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteContent, setPasteContent] = useState('');

  const activeCount = documents.filter((d) => d.active).length;
  const inspectedDoc = documents.find((d) => d.id === inspectDocId) ?? documents[0] ?? null;

  const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;

  const ingestFile = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['pdf', 'docx', 'txt', 'md'].includes(ext)) {
      setErrorMsg(`REJECTED [${file.name}]: Supported formats are .pdf, .docx, .txt, .md`);
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setErrorMsg(
        `REJECTED [${file.name}]: File size (${formatBytes(file.size)}) exceeds the 20 MB tactical ingest limit.`
      );
      return;
    }

    setErrorMsg(null);
    setProcessingFiles((prev) => [...prev, file.name]);

    try {
      let bodyPayload: Record<string, unknown>;
      if (ext === 'txt' || ext === 'md') {
        const textContent = await file.text();
        bodyPayload = { filename: file.name, textContent, model };
      } else {
        const base64Data = await readFileAsBase64(file);
        bodyPayload = { filename: file.name, base64Data, model };
      }

      const res = await fetch('/api/documents/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        document?: IngestedDocument;
        error?: string;
      };
      if (!res.ok || !data.document) {
        throw new Error(data.error || `Failed to ingest ${file.name} (HTTP ${res.status})`);
      }

      onAddDocument(data.document);
      setInspectDocId(data.document.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Document ingestion failed.');
    } finally {
      setProcessingFiles((prev) => prev.filter((name) => name !== file.name));
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    for (const file of files) {
      await ingestFile(file);
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteContent.trim()) return;
    const filename = `${(pasteTitle.trim() || 'tactical_memo').replace(/[^\w\-]+/g, '_')}.md`;
    setErrorMsg(null);
    setProcessingFiles((prev) => [...prev, filename]);
    try {
      const res = await fetch('/api/documents/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename, textContent: pasteContent.trim(), model }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        document?: IngestedDocument;
        error?: string;
      };
      if (!res.ok || !data.document) {
        throw new Error(data.error || `Failed to index pasted text (HTTP ${res.status}).`);
      }
      onAddDocument(data.document);
      setInspectDocId(data.document.id);
      setPasteTitle('');
      setPasteContent('');
      setShowPasteBox(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process memo.');
    } finally {
      setProcessingFiles((prev) => prev.filter((n) => n !== filename));
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left 7 cols: Dropzone + Context Selector List */}
      <div className="lg:col-span-7 space-y-4">
        <div className="border border-[#fca311] bg-[#0a0a0a] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#fca311]/35">
            <div>
              <h2 className="font-nerv-display text-2xl sm:text-3xl leading-none tracking-[0.08em] text-[#fca311]">
                DATA_INGEST // MULTIMODAL CONTEXT
              </h2>
              <p className="text-xs text-[#fca311]/75 mt-1">
                Upload PDF, DOCX, TXT, or Markdown files. Gemini extracts prose, tables, and citations
                directly into active MAGI memory.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPasteBox((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-[#fca311] text-xs tracking-[0.12em] uppercase hover:bg-[#fca311] hover:text-[#060606] cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {showPasteBox ? 'CLOSE MEMO INPUT' : 'PASTE TEXT MEMO'}
            </button>
          </div>

          {/* Drag and Drop Area */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`mt-4 border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-[#5bf794] bg-[#5bf794]/10 text-[#5bf794]'
                : 'border-[#fca311]/60 bg-[#060606] hover:border-[#fca311] hover:bg-[#fca311]/5'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md"
              className="hidden"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <Upload className="w-7 h-7 mx-auto mb-2 text-[#fca311]" />
            <div className="font-nerv-display text-2xl tracking-[0.08em] text-[#fca311]">
              DROP DOCUMENTS OR CLICK TO UPLOAD
            </div>
            <div className="text-xs text-[#fca311]/70 mt-1">
              ACCEPTED FORMATS: .PDF (MULTIMODAL TABLES + OCR) · .DOCX · .TXT · .MD (MAX 20 MB)
            </div>
            <div className="text-[11px] text-[#fca311]/55 mt-1">
              ACTIVE PARSER ENGINE: {model.toUpperCase()}
            </div>
          </div>

          {/* Optional Paste Text Memo Form */}
          {showPasteBox && (
            <form onSubmit={handlePasteSubmit} className="mt-4 border border-[#fca311]/50 p-3 bg-[#060606] space-y-2.5">
              <div className="text-xs tracking-[0.14em] uppercase text-[#fca311]">
                DIRECT TEXT / MARKDOWN INGEST
              </div>
              <input
                type="text"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                placeholder="Document title (e.g., Clinical_Trial_Summary_2025)"
                className="w-full bg-[#0c0c0c] border border-[#fca311]/50 px-3 py-2 text-xs text-[#ffe3b3] placeholder:text-[#fca311]/40 focus:outline-none focus:border-[#fca311]"
              />
              <textarea
                rows={4}
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder="Paste report text, Markdown tables, or references to index into MAGI context..."
                className="w-full bg-[#0c0c0c] border border-[#fca311]/50 px-3 py-2 text-xs text-[#ffe3b3] placeholder:text-[#fca311]/40 focus:outline-none focus:border-[#fca311]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteBox(false)}
                  className="px-3 py-1.5 border border-[#fca311]/50 text-xs uppercase cursor-pointer hover:bg-[#fca311]/10"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={!pasteContent.trim() || processingFiles.length > 0}
                  className="px-4 py-1.5 bg-[#fca311] text-[#060606] font-bold text-xs uppercase tracking-[0.12em] cursor-pointer disabled:opacity-40"
                >
                  INDEX DOCUMENT
                </button>
              </div>
            </form>
          )}

          {/* Processing Indicator */}
          {processingFiles.length > 0 && (
            <div className="mt-3 border border-[#ffb703] bg-[#ffb703]/10 px-3 py-2 flex items-center gap-2 text-xs text-[#ffb703]">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>
                PARSING MULTIMODAL PAYLOAD VIA {model.toUpperCase()}: {processingFiles.join(', ')}
              </span>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="mt-3 border border-[#ff1e38] bg-[#ff1e38]/10 px-3 py-2 text-xs text-[#ff6b7a]">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Context Selector List */}
        <div className="border border-[#fca311]/70 bg-[#0a0a0a] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#fca311]/30">
            <div className="text-xs tracking-[0.14em] uppercase">
              CONTEXT SELECTOR — <strong className="text-[#5bf794]">{activeCount}</strong> /{' '}
              {documents.length} ACTIVE FOR DELIBERATION
            </div>
            {documents.length > 0 && (
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => onToggleAll(true)}
                  className="underline hover:text-white cursor-pointer"
                >
                  SELECT ALL
                </button>
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => onToggleAll(false)}
                  className="underline hover:text-white cursor-pointer"
                >
                  CLEAR ALL
                </button>
              </div>
            )}
          </div>

          {documents.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#fca311]/60">
              NO DOCUMENTS LOADED. Upload files above to inject domain evidence, tables, or policy
              briefs into BALTHASAR, CASPER, and MELCHIOR.
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-[#fca311]/20">
              {documents.map((doc) => {
                const isInspected = inspectedDoc?.id === doc.id;
                return (
                  <li
                    key={doc.id}
                    className={`py-3 px-2 flex items-start justify-between gap-3 transition-colors ${
                      isInspected ? 'bg-[#fca311]/10' : 'hover:bg-[#fca311]/5'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onToggleDocument(doc.id)}
                        aria-label={`Toggle ${doc.filename} in active deliberation context`}
                        className="mt-0.5 text-[#fca311] hover:text-[#5bf794] cursor-pointer shrink-0"
                      >
                        {doc.active ? (
                          <CheckSquare className="w-4 h-4 text-[#5bf794]" />
                        ) : (
                          <Square className="w-4 h-4 text-[#fca311]/50" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-[#fca311]/80 shrink-0" />
                          <button
                            type="button"
                            onClick={() => setInspectDocId(doc.id)}
                            className="text-sm font-bold text-[#ffe3b3] hover:text-[#fca311] truncate cursor-pointer text-left"
                          >
                            {doc.filename}
                          </button>
                        </div>
                        <div className="text-[11px] text-[#fca311]/70 mt-0.5">
                          {doc.extension.toUpperCase()} · {formatBytes(doc.sizeBytes)} ·{' '}
                          {doc.wordCount.toLocaleString()} words · {doc.tablesCount} tables ·{' '}
                          <span className={doc.active ? 'text-[#5bf794]' : 'text-[#fca311]/50'}>
                            {doc.active ? 'INJECTED' : 'EXCLUDED'}
                          </span>
                        </div>
                        <p className="text-xs text-[#ffe3b3]/80 mt-1 line-clamp-2 leading-relaxed">
                          {doc.summary}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setInspectDocId(doc.id)}
                        title="Inspect extracted content"
                        className="p-1.5 border border-[#fca311]/40 hover:border-[#fca311] hover:bg-[#fca311]/15 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendToAuditor(doc)}
                        title="Audit citations in this document"
                        className="p-1.5 border border-[#5bf794]/50 text-[#5bf794] hover:bg-[#5bf794]/15 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveDocument(doc.id)}
                        title="Remove document"
                        className="p-1.5 border border-[#ff1e38]/50 text-[#ff6b7a] hover:bg-[#ff1e38]/15 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Right 5 cols: Extracted Document Inspector */}
      <div className="lg:col-span-5">
        <div className="border border-[#fca311]/70 bg-[#0a0a0a] p-4 h-full flex flex-col">
          <div className="pb-2.5 border-b border-[#fca311]/35 flex items-center justify-between gap-2">
            <h3 className="font-nerv-display text-2xl leading-none tracking-[0.08em]">
              DOCUMENT INSPECTOR
            </h3>
            {inspectedDoc && (
              <button
                type="button"
                onClick={() => onSendToAuditor(inspectedDoc)}
                className="px-2.5 py-1 border border-[#5bf794] text-[#5bf794] text-[11px] tracking-[0.1em] uppercase hover:bg-[#5bf794] hover:text-[#060606] cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                AUDIT CITATIONS
              </button>
            )}
          </div>

          {!inspectedDoc ? (
            <div className="flex-1 flex items-center justify-center py-12 text-xs text-[#fca311]/55 text-center">
              Select an ingested document to inspect its multimodal summary, detected topics, and
              extracted text/tables.
            </div>
          ) : (
            <div className="mt-3 space-y-3 flex-1 flex flex-col min-h-0">
              <div>
                <div className="text-sm font-bold text-[#ffe3b3] break-all">
                  {inspectedDoc.filename}
                </div>
                <div className="text-[11px] text-[#fca311]/70 mt-0.5">
                  MODEL: {inspectedDoc.modelUsed.toUpperCase()} · WORDS:{' '}
                  {inspectedDoc.wordCount.toLocaleString()} · TABLES: {inspectedDoc.tablesCount}
                </div>
              </div>

              <div className="border border-[#fca311]/35 bg-[#060606] p-3">
                <div className="text-[10px] tracking-[0.16em] text-[#fca311]/75 uppercase mb-1">
                  EXECUTIVE ABSTRACT
                </div>
                <p className="text-xs text-[#ffe3b3]/90 leading-relaxed">{inspectedDoc.summary}</p>
              </div>

              {inspectedDoc.keyTopics.length > 0 && (
                <div className="text-xs text-[#fca311]/85">
                  <span className="text-[#fca311]/60 uppercase text-[10px] tracking-[0.14em] mr-2">
                    TOPICS:
                  </span>
                  {inspectedDoc.keyTopics.join(' · ')}
                </div>
              )}

              <div className="flex-1 flex flex-col min-h-[240px]">
                <div className="text-[10px] tracking-[0.16em] text-[#fca311]/75 uppercase mb-1">
                  EXTRACTED PAYLOAD (INJECTED INTO MAGI CONTEXT)
                </div>
                <pre className="flex-1 overflow-auto max-h-[380px] border border-[#fca311]/30 bg-[#060606] p-3 text-[11px] text-[#ffe3b3]/85 whitespace-pre-wrap leading-relaxed font-nerv-mono">
                  {inspectedDoc.extractedText}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
