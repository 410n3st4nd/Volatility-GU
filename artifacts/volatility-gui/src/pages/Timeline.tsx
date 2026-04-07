import { useRoute } from "wouter";
import { AppLayout } from "@/components/layout/AppLayout";
import {
  useGetTimeline,
  getGetTimelineQueryKey
} from "@workspace/api-client-react";
import {
  Terminal,
  Network,
  Database,
  FileText,
  Shield,
  Cpu,
  AlertTriangle,
  Clock,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  Download,
  FileJson,
  Filter,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useState, useMemo } from "react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

const EVENT_TYPES = ["process", "network", "registry", "file", "malware", "memory", "other"] as const;

const getEventIcon = (eventType: string, source: string) => {
  const type = eventType.toLowerCase();
  const src = source.toLowerCase();
  if (type.includes('process') || src.includes('ps')) return <Terminal className="h-4 w-4 text-cyan-500" />;
  if (type.includes('network') || src.includes('conn') || src.includes('net') || src.includes('netscan')) return <Network className="h-4 w-4 text-blue-500" />;
  if (type.includes('registry') || src.includes('hivelist')) return <Database className="h-4 w-4 text-purple-500" />;
  if (type.includes('file') || src.includes('file')) return <FileText className="h-4 w-4 text-amber-500" />;
  if (type.includes('malware') || src.includes('malfind') || type.includes('suspicious')) return <Shield className="h-4 w-4 text-destructive" />;
  if (type.includes('memory') || src.includes('mem')) return <Cpu className="h-4 w-4 text-green-500" />;
  return <AlertTriangle className="h-4 w-4 text-muted-foreground" />;
};

const getEventColor = (eventType: string, source: string) => {
  const type = eventType.toLowerCase();
  const src = source.toLowerCase();
  if (type.includes('malware') || src.includes('malfind') || type.includes('suspicious')) return "border-destructive/50";
  if (type.includes('process') || src.includes('ps')) return "border-cyan-500/30";
  if (type.includes('network') || src.includes('net')) return "border-blue-500/30";
  if (type.includes('registry')) return "border-purple-500/30";
  if (type.includes('file')) return "border-amber-500/30";
  return "border-sidebar-border";
};

function EventNode({ event }: { event: any }) {
  const [expanded, setExpanded] = useState(false);
  const isSuspicious = event.eventType?.toLowerCase().includes('suspicious') ||
    event.description?.includes('[SUSPICIOUS]');

  return (
    <div className="relative pl-8 py-3 border-l-2 border-sidebar-accent last:border-transparent group">
      <div className="absolute -left-[11px] top-3.5 bg-background p-1 rounded-full border-2 border-sidebar-border group-hover:border-primary transition-colors">
        {getEventIcon(event.eventType, event.source)}
      </div>

      <div className={cn(
        "bg-sidebar border rounded-lg p-4 shadow-sm hover:border-sidebar-accent transition-colors",
        getEventColor(event.eventType, event.source),
        isSuspicious && "bg-red-950/20 border-destructive/40"
      )}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-sm font-bold text-primary">{event.source}</span>
            <Badge variant="outline" className="text-xs uppercase tracking-wider font-semibold">
              {event.eventType}
            </Badge>
            {isSuspicious && (
              <Badge variant="destructive" className="text-[10px] gap-0.5">
                <AlertTriangle className="h-2.5 w-2.5" /> Suspicious
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono flex-shrink-0">
            <Clock className="h-3 w-3" />
            {event.timestamp
              ? format(new Date(event.timestamp), 'yyyy-MM-dd HH:mm:ss')
              : <span className="italic">Unknown time</span>
            }
          </div>
        </div>

        <p className="text-sm text-foreground leading-relaxed">{event.description}</p>

        {event.data && (
          <div className="mt-3">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs -ml-2 text-muted-foreground hover:text-foreground active:scale-95 transition-transform"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <ChevronDown className="h-3 w-3 mr-1" /> : <ChevronRight className="h-3 w-3 mr-1" />}
              {expanded ? 'Hide' : 'Show'} Raw Data
            </Button>

            {expanded && (
              <div className="mt-2 bg-[#0a0f1a] p-3 rounded border border-border overflow-x-auto">
                <pre className="text-xs font-mono text-gray-300">
                  {typeof event.data === 'string' ? event.data : JSON.stringify(event.data, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Timeline() {
  const [, params] = useRoute("/session/:id/timeline");
  const sessionId = params?.id ? parseInt(params.id) : 0;
  const [filterType, setFilterType] = useState<string | null>(null);

  const { data: timeline, isLoading } = useGetTimeline(sessionId, {
    query: {
      enabled: !!sessionId,
      queryKey: getGetTimelineQueryKey(sessionId)
    }
  });

  const filteredTimeline = useMemo(() => {
    if (!timeline) return [];
    if (!filterType) return timeline;
    return timeline.filter(e =>
      e.eventType?.toLowerCase().includes(filterType) ||
      e.source?.toLowerCase().includes(filterType)
    );
  }, [timeline, filterType]);

  const suspiciousCount = useMemo(() =>
    timeline?.filter(e =>
      e.eventType?.toLowerCase().includes('suspicious') ||
      e.description?.includes('[SUSPICIOUS]')
    ).length ?? 0,
    [timeline]
  );

  const exportJSON = () => {
    if (!timeline || timeline.length === 0) return;
    const blob = new Blob([JSON.stringify(timeline, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `session_${sessionId}_timeline.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCSV = () => {
    if (!timeline || timeline.length === 0) return;
    const header = 'timestamp,event_type,source,description,data\n';
    const rows = timeline.map(e => [
      e.timestamp ?? '',
      e.eventType ?? '',
      e.source ?? '',
      `"${(e.description ?? '').replace(/"/g, '""')}"`,
      `"${(typeof e.data === 'string' ? e.data : JSON.stringify(e.data ?? '')).replace(/"/g, '""')}"`,
    ].join(',')).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `session_${sessionId}_timeline.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportTimesketch = () => {
    if (!timeline || timeline.length === 0) return;
    const jsonlLines = timeline.map(e => JSON.stringify({
      datetime: e.timestamp ?? new Date().toISOString(),
      timestamp_desc: e.eventType ?? "unknown",
      message: e.description ?? "",
      source: "VOLATILITY",
      source_long: `Volatility: ${e.source}`,
      tag: e.eventType?.toLowerCase().includes('suspicious') ? ["suspicious"] : [],
      __ts_label: "",
      data_type: `volatility:${(e.source ?? 'unknown').toLowerCase()}`,
      extra: e.data ?? null,
    }));
    const blob = new Blob([jsonlLines.join('\n')], { type: 'application/x-ndjson' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `session_${sessionId}_timesketch.jsonl`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppLayout>
      <div className="p-6 max-w-5xl mx-auto w-full space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href={`/session/${sessionId}`} className="text-muted-foreground hover:text-foreground transition-colors p-1.5 rounded hover:bg-sidebar-accent active:scale-95 active:bg-sidebar-accent transition-all">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Timeline Reconstruction</h1>
              <p className="text-muted-foreground text-sm">
                Chronological events extracted from plugin runs.
                {timeline && timeline.length > 0 && (
                  <> <span className="text-foreground font-medium">{timeline.length}</span> events total
                  {suspiciousCount > 0 && (
                    <>, <span className="text-destructive font-medium">{suspiciousCount}</span> suspicious</>
                  )}.</>
                )}
              </p>
            </div>
          </div>

          {/* Export Buttons */}
          {timeline && timeline.length > 0 && (
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="text-xs text-muted-foreground mr-1 hidden md:block">Export:</span>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 active:scale-95 transition-transform"
                onClick={exportCSV}
                title="Export timeline as CSV"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 active:scale-95 transition-transform"
                onClick={exportJSON}
                title="Export timeline as JSON"
              >
                <FileJson className="h-3.5 w-3.5" />
                JSON
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 active:scale-95 transition-transform text-violet-400 border-violet-500/30 hover:border-violet-400"
                onClick={exportTimesketch}
                title="Export as Timesketch JSONL for timeline analysis tools"
              >
                <Download className="h-3.5 w-3.5" />
                Timesketch
              </Button>
            </div>
          )}
        </div>

        {/* Filter Bar */}
        {timeline && timeline.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Filter className="h-3 w-3" /> Filter:
            </span>
            <Button
              variant={filterType === null ? "secondary" : "ghost"}
              size="sm"
              className="h-7 text-xs active:scale-95 transition-transform"
              onClick={() => setFilterType(null)}
            >
              All
            </Button>
            {["process", "network", "file", "registry", "malware", "suspicious"].map(type => {
              const count = timeline.filter(e =>
                e.eventType?.toLowerCase().includes(type) ||
                e.source?.toLowerCase().includes(type) ||
                e.description?.toLowerCase().includes(type)
              ).length;
              if (count === 0) return null;
              return (
                <Button
                  key={type}
                  variant={filterType === type ? "secondary" : "ghost"}
                  size="sm"
                  className={cn(
                    "h-7 text-xs gap-1.5 active:scale-95 transition-transform",
                    type === "suspicious" || type === "malware" ? "text-destructive hover:text-destructive" : ""
                  )}
                  onClick={() => setFilterType(filterType === type ? null : type)}
                >
                  {type}
                  <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4">{count}</Badge>
                </Button>
              );
            })}
          </div>
        )}

        {/* Timeline Events */}
        {isLoading ? (
          <div className="space-y-6 pl-4">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="flex gap-4">
                <Skeleton className="h-24 w-full bg-sidebar" />
              </div>
            ))}
          </div>
        ) : !filteredTimeline || filteredTimeline.length === 0 ? (
          <div className="text-center p-12 border border-dashed border-border rounded-lg text-muted-foreground">
            <Clock className="h-12 w-12 mx-auto mb-4 opacity-50" />
            {timeline && timeline.length > 0 ? (
              <>
                <p>No events match the current filter.</p>
                <Button variant="ghost" size="sm" className="mt-3 active:scale-95 transition-transform" onClick={() => setFilterType(null)}>
                  Clear filter
                </Button>
              </>
            ) : (
              <>
                <p className="font-medium">No timeline events yet.</p>
                <p className="text-sm mt-2">
                  Run plugins that produce timestamped data — such as
                  <code className="mx-1 px-1 bg-background rounded text-xs font-mono">windows.timeliner</code>,
                  <code className="mx-1 px-1 bg-background rounded text-xs font-mono">pslist</code>, or
                  <code className="mx-1 px-1 bg-background rounded text-xs font-mono">netscan</code> — to populate this view.
                </p>
                <Link href={`/session/${sessionId}`}>
                  <Button variant="outline" size="sm" className="mt-4 gap-2 active:scale-95 transition-transform">
                    <ArrowLeft className="h-4 w-4" />
                    Back to Workspace
                  </Button>
                </Link>
              </>
            )}
          </div>
        ) : (
          <div className="ml-4">
            {filteredTimeline.map((event, i) => (
              <EventNode key={event.id || i} event={event} />
            ))}
          </div>
        )}

        {/* Forensics Note */}
        {timeline && timeline.length > 0 && (
          <div className="mt-8 p-4 bg-sidebar border border-border rounded-lg text-sm text-muted-foreground">
            <p className="font-semibold text-foreground mb-1">Forensics Workflow Tip</p>
            <p>
              Export as <strong>Timesketch JSONL</strong> to import directly into{" "}
              <a href="https://timesketch.org" target="_blank" rel="noopener noreferrer" className="text-violet-400 hover:underline">Timesketch</a>
              {" "}or use the <strong>JSON</strong> export with{" "}
              <a href="https://log2timeline.net" target="_blank" rel="noopener noreferrer" className="text-violet-400 hover:underline">Plaso / log2timeline</a>.
              For DFIR investigations, pivot from suspicious process events to network connections to build a full attack timeline.
            </p>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
