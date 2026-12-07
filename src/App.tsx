import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Braces,
  ChartNoAxesCombined,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  Copy,
  Download,
  FileJson,
  Gauge,
  Layers3,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Trash2,
  TriangleAlert,
  Upload,
  Zap,
} from "lucide-react";
import {
  type ChangeEvent,
  type DragEvent,
  type RefObject,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  analyzeTrace,
  renderTraceReport,
  type Finding,
  type RateCard,
  type TraceReport,
} from "./traceAnalyzer";
import { SAMPLE_TRACE } from "./sample";

type DashboardTab = "signals" | "models" | "report";

interface HeaderBarProps {
  fileInputRef: RefObject<HTMLInputElement | null>;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onCopy: () => void;
  onDownload: () => void;
}

interface EditorPanelProps {
  content: string;
  fileName: string;
  notice: string;
  isDragging: boolean;
  errorLine?: number;
  editorRef: RefObject<HTMLTextAreaElement | null>;
  onContentChange: (value: string) => void;
  onLoadSample: () => void;
  onClear: () => void;
  onDragEnter: () => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
}

interface DashboardProps {
  report: TraceReport;
  markdown: string;
  rates: RateCard;
  tab: DashboardTab;
  onRateChange: (rates: RateCard) => void;
  onTabChange: (tab: DashboardTab) => void;
  onCopy: () => void;
}

const DEFAULT_RATES: RateCard = {
  inputPerMillion: 2,
  cachedPerMillion: 0.5,
  outputPerMillion: 8,
};

function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toLocaleString();
}

function formatCost(value: number): string {
  if (value > 0 && value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

function parseRate(value: string): number {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

async function readTraceFile(file: File): Promise<{ content: string; path: string }> {
  if (!/\.(?:json|jsonl|ndjson|log)$/i.test(file.name)) {
    throw new Error("Choose a .json, .jsonl, .ndjson, or .log file.");
  }
  const relativePath =
    (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
  return { content: await file.text(), path: relativePath };
}

function downloadText(fileName: string, content: string): void {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${fileName.replace(/\.(?:json|jsonl|ndjson|log)$/i, "") || "trace"}-ledger.md`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function HeaderBar({ fileInputRef, onFileChange, onCopy, onDownload }: HeaderBarProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark">
          <ChartNoAxesCombined size={22} aria-hidden="true" />
        </div>
        <div>
          <strong>LoopLedger</strong>
          <span>Agent trace budget</span>
        </div>
      </div>
      <div className="header-actions">
        <div className="local-chip">
          <span className="status-dot" />
          Local only
        </div>
        <button
          className="button button-quiet"
          type="button"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={16} aria-hidden="true" />
          <span>Open trace</span>
        </button>
        <button className="button button-quiet" type="button" onClick={onCopy}>
          <Copy size={16} aria-hidden="true" />
          <span>Copy report</span>
        </button>
        <button className="button button-primary" type="button" onClick={onDownload}>
          <Download size={16} aria-hidden="true" />
          <span>Download</span>
        </button>
        <input
          ref={fileInputRef}
          className="sr-only"
          type="file"
          accept=".json,.jsonl,.ndjson,.log,application/json,text/plain"
          onChange={onFileChange}
        />
      </div>
    </header>
  );
}

function EditorPanel({
  content,
  fileName,
  notice,
  isDragging,
  errorLine,
  editorRef,
  onContentChange,
  onLoadSample,
  onClear,
  onDragEnter,
  onDragLeave,
  onDrop,
}: EditorPanelProps) {
  const lines = content ? content.split(/\r?\n/).length : 0;
  return (
    <section
      className={`editor-panel ${isDragging ? "is-dragging" : ""}`}
      onDragEnter={(event) => {
        event.preventDefault();
        onDragEnter();
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onDragLeave();
        }
      }}
      onDrop={onDrop}
      aria-label="Trace editor"
    >
      <div className="editor-bar">
        <div className="file-label">
          <FileJson size={16} aria-hidden="true" />
          <span title={fileName}>{fileName || "pasted-trace.jsonl"}</span>
          <em>JSONL</em>
        </div>
        <div className="editor-actions">
          <button
            className="icon-button"
            type="button"
            onClick={onLoadSample}
            title="Load sample"
            aria-label="Load sample"
          >
            <RotateCcw size={16} aria-hidden="true" />
          </button>
          <button
            className="icon-button"
            type="button"
            onClick={onClear}
            title="Clear editor"
            aria-label="Clear editor"
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="editor-wrap">
        <textarea
          ref={editorRef}
          value={content}
          onChange={(event) => onContentChange(event.target.value)}
          spellCheck={false}
          aria-label="Agent trace content"
          placeholder="Paste JSON, JSONL, or NDJSON"
        />
        {isDragging ? (
          <div className="drop-overlay">
            <Upload size={24} aria-hidden="true" />
            <strong>Drop trace file</strong>
          </div>
        ) : null}
      </div>
      <div className="editor-footer">
        <div>
          <span>{lines} lines</span>
          {errorLine ? (
            <span className="parse-warning">
              <AlertCircle size={13} aria-hidden="true" />
              Invalid JSON at line {errorLine}
            </span>
          ) : null}
        </div>
        <span className="editor-notice" role="status">
          {notice}
        </span>
      </div>
    </section>
  );
}

function MetricStrip({ report }: { report: TraceReport }) {
  const cacheRate =
    report.totals.inputTokens > 0
      ? (report.totals.cachedTokens / report.totals.inputTokens) * 100
      : 0;
  return (
    <section className="metric-strip" aria-label="Trace metrics">
      <div className="cost-metric">
        <CircleDollarSign size={18} aria-hidden="true" />
        <span>Est. cost</span>
        <strong>{formatCost(report.totals.cost)}</strong>
      </div>
      <div>
        <Layers3 size={18} aria-hidden="true" />
        <span>Input</span>
        <strong>{formatTokens(report.totals.inputTokens)}</strong>
      </div>
      <div>
        <Zap size={18} aria-hidden="true" />
        <span>Cache hit</span>
        <strong>{cacheRate.toFixed(0)}%</strong>
      </div>
      <div>
        <Gauge size={18} aria-hidden="true" />
        <span>Signals</span>
        <strong>{report.findings.length}</strong>
      </div>
    </section>
  );
}

function RateCardBar({
  rates,
  onChange,
}: {
  rates: RateCard;
  onChange: (rates: RateCard) => void;
}) {
  const fields: Array<[keyof RateCard, string]> = [
    ["inputPerMillion", "Input $/M"],
    ["cachedPerMillion", "Cached $/M"],
    ["outputPerMillion", "Output $/M"],
  ];
  return (
    <section className="rate-card" aria-label="Custom rate card">
      <div className="rate-title">
        <Braces size={15} aria-hidden="true" />
        <span>Custom rate card</span>
      </div>
      <div className="rate-fields">
        {fields.map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={rates[key]}
              onChange={(event) =>
                onChange({ ...rates, [key]: parseRate(event.target.value) })
              }
            />
          </label>
        ))}
      </div>
    </section>
  );
}

function ContextChart({ series }: { series: number[] }) {
  const width = 640;
  const height = 178;
  const paddingX = 24;
  const paddingTop = 18;
  const paddingBottom = 30;
  const max = Math.max(...series, 1);
  const plotHeight = height - paddingTop - paddingBottom;
  const points = series.map((value, index) => {
    const x =
      series.length === 1
        ? width / 2
        : paddingX + (index / (series.length - 1)) * (width - paddingX * 2);
    const y = paddingTop + plotHeight - (value / max) * plotHeight;
    return { x, y, value, index };
  });
  const line = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area = `${paddingX},${height - paddingBottom} ${line} ` +
    `${width - paddingX},${height - paddingBottom}`;

  return (
    <section className="chart-section" aria-labelledby="context-chart-title">
      <div className="section-heading">
        <div>
          <span>Context growth</span>
          <h2 id="context-chart-title">Input tokens by call</h2>
        </div>
        {series.length > 1 ? (
          series.at(-1)! >= series[0] ? (
            <span className="trend-up">
              <ArrowUpRight size={15} aria-hidden="true" />
              {formatTokens(series.at(-1)! - series[0])}
            </span>
          ) : (
            <span className="trend-down">
              <ArrowDownRight size={15} aria-hidden="true" />
              {formatTokens(series[0] - series.at(-1)!)}
            </span>
          )
        ) : null}
      </div>
      <svg
        className="context-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby="context-chart-title context-chart-desc"
      >
        <desc id="context-chart-desc">
          Input tokens for {series.length} usage events.
        </desc>
        <line className="chart-axis" x1="24" y1="148" x2="616" y2="148" />
        <line className="chart-guide" x1="24" y1="83" x2="616" y2="83" />
        <polygon className="chart-area" points={area} />
        <polyline className="chart-line" points={line} fill="none" />
        {points.map((point) => (
          <g key={`${point.index}-${point.value}`}>
            <circle className="chart-point" cx={point.x} cy={point.y} r="5">
              <title>
                Call {point.index + 1}: {point.value.toLocaleString()} input tokens
              </title>
            </circle>
            <text className="chart-value" x={point.x} y={point.y - 12} textAnchor="middle">
              {formatTokens(point.value)}
            </text>
          </g>
        ))}
        <text className="chart-label" x="24" y="170">
          earlier
        </text>
        <text className="chart-label" x="616" y="170" textAnchor="end">
          latest
        </text>
      </svg>
    </section>
  );
}

function FindingRow({ finding }: { finding: Finding }) {
  return (
    <article className="finding-row">
      <span className="finding-icon">
        <TriangleAlert size={17} aria-hidden="true" />
      </span>
      <div>
        <div className="finding-heading">
          <h3>{finding.title}</h3>
          {finding.count ? <span>{finding.count}x</span> : null}
        </div>
        <p>{finding.detail}</p>
        <div className="finding-fix">{finding.suggestion}</div>
      </div>
    </article>
  );
}

function SignalsView({ report }: { report: TraceReport }) {
  return (
    <div className="signals-view" aria-live="polite">
      {report.findings.length ? (
        report.findings.map((finding, index) => (
          <FindingRow key={`${finding.id}-${index}`} finding={finding} />
        ))
      ) : (
        <div className="empty-state">
          <CheckCircle2 size={28} aria-hidden="true" />
          <strong>No loop signals detected</strong>
          <span>Context growth and repeated calls look stable in this trace.</span>
        </div>
      )}
    </div>
  );
}

function ModelsView({ report }: { report: TraceReport }) {
  return (
    <div className="models-view">
      <table>
        <thead>
          <tr>
            <th>Model</th>
            <th>Input</th>
            <th>Cached</th>
            <th>Output</th>
            <th>Cost</th>
          </tr>
        </thead>
        <tbody>
          {report.models.map((model) => (
            <tr key={model.model}>
              <td>{model.model}</td>
              <td>{formatTokens(model.inputTokens)}</td>
              <td>{formatTokens(model.cachedTokens)}</td>
              <td>{formatTokens(model.outputTokens)}</td>
              <td>{formatCost(model.cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportView({ markdown, onCopy }: { markdown: string; onCopy: () => void }) {
  return (
    <div className="report-view">
      <div className="report-toolbar">
        <div>
          <ClipboardCheck size={15} aria-hidden="true" />
          <span>Sanitized Markdown</span>
        </div>
        <button className="mini-button" type="button" onClick={onCopy}>
          <Copy size={14} aria-hidden="true" />
          Copy
        </button>
      </div>
      <pre aria-label="Markdown report preview">{markdown}</pre>
    </div>
  );
}

function Dashboard({
  report,
  markdown,
  rates,
  tab,
  onRateChange,
  onTabChange,
  onCopy,
}: DashboardProps) {
  return (
    <aside className="dashboard" aria-label="Trace dashboard">
      <RateCardBar rates={rates} onChange={onRateChange} />
      <MetricStrip report={report} />
      <ContextChart series={report.contextSeries} />
      <div className="dashboard-tabs" role="tablist" aria-label="Dashboard view">
        <button
          className={tab === "signals" ? "active" : ""}
          type="button"
          role="tab"
          aria-selected={tab === "signals"}
          onClick={() => onTabChange("signals")}
        >
          <Terminal size={15} aria-hidden="true" />
          Signals
        </button>
        <button
          className={tab === "models" ? "active" : ""}
          type="button"
          role="tab"
          aria-selected={tab === "models"}
          onClick={() => onTabChange("models")}
        >
          <Layers3 size={15} aria-hidden="true" />
          Models
        </button>
        <button
          className={tab === "report" ? "active" : ""}
          type="button"
          role="tab"
          aria-selected={tab === "report"}
          onClick={() => onTabChange("report")}
        >
          <ClipboardCheck size={15} aria-hidden="true" />
          Report
        </button>
      </div>
      <div className="dashboard-content">
        {tab === "signals" ? <SignalsView report={report} /> : null}
        {tab === "models" ? <ModelsView report={report} /> : null}
        {tab === "report" ? <ReportView markdown={markdown} onCopy={onCopy} /> : null}
      </div>
      <div className="dashboard-foot">
        <ShieldCheck size={14} aria-hidden="true" />
        Raw trace content stays in this browser
      </div>
    </aside>
  );
}

function useWorkspace() {
  const [content, setContent] = useState(SAMPLE_TRACE);
  const [fileName, setFileName] = useState("sample-agent.jsonl");
  const [rates, setRates] = useState<RateCard>(DEFAULT_RATES);
  const [tab, setTab] = useState<DashboardTab>("signals");
  const [notice, setNotice] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const report = useMemo(() => analyzeTrace(content, rates), [content, rates]);
  const markdown = useMemo(() => renderTraceReport(report, fileName), [report, fileName]);

  function loadFile(file: File): void {
    void readTraceFile(file)
      .then((loaded) => {
        setContent(loaded.content);
        setFileName(loaded.path);
        setTab("signals");
        setNotice("");
      })
      .catch((error: unknown) => {
        setNotice(error instanceof Error ? error.message : "Could not read that file.");
      });
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    if (file) loadFile(file);
    event.target.value = "";
  }

  function handleDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) loadFile(file);
  }

  function loadSample(): void {
    setContent(SAMPLE_TRACE);
    setFileName("sample-agent.jsonl");
    setTab("signals");
    setNotice("");
  }

  function clearEditor(): void {
    setContent("");
    setFileName("");
    setTab("signals");
    setNotice("");
    editorRef.current?.focus();
  }

  function copyReport(): void {
    void navigator.clipboard
      .writeText(markdown)
      .then(() => setNotice("Markdown copied."))
      .catch(() => setNotice("Clipboard access was blocked."));
  }

  function downloadReport(): void {
    downloadText(fileName || "trace.jsonl", markdown);
    setNotice("Markdown downloaded.");
  }

  return {
    content,
    fileName,
    rates,
    tab,
    notice,
    isDragging,
    fileInputRef,
    editorRef,
    report,
    markdown,
    setRates,
    setTab,
    setContent,
    setFileName,
    setNotice,
    setIsDragging,
    handleFileChange,
    handleDrop,
    loadSample,
    clearEditor,
    copyReport,
    downloadReport,
  };
}

export default function App() {
  const workspace = useWorkspace();
  return (
    <div className="app-shell">
      <HeaderBar
        fileInputRef={workspace.fileInputRef}
        onFileChange={workspace.handleFileChange}
        onCopy={workspace.copyReport}
        onDownload={workspace.downloadReport}
      />
      <main className="workspace">
        <EditorPanel
          content={workspace.content}
          fileName={workspace.fileName}
          notice={workspace.notice}
          isDragging={workspace.isDragging}
          errorLine={workspace.report.parseErrors[0]?.line}
          editorRef={workspace.editorRef}
          onContentChange={(value) => {
            workspace.setContent(value);
            workspace.setNotice("");
            if (!workspace.fileName) workspace.setFileName("pasted-trace.jsonl");
          }}
          onLoadSample={workspace.loadSample}
          onClear={workspace.clearEditor}
          onDragEnter={() => workspace.setIsDragging(true)}
          onDragLeave={() => workspace.setIsDragging(false)}
          onDrop={workspace.handleDrop}
        />
        <Dashboard
          report={workspace.report}
          markdown={workspace.markdown}
          rates={workspace.rates}
          tab={workspace.tab}
          onRateChange={workspace.setRates}
          onTabChange={workspace.setTab}
          onCopy={workspace.copyReport}
        />
      </main>
    </div>
  );
}
