import { useState, useMemo, useEffect, useRef } from "react";
import { format } from "date-fns";
import { useRoute, Link } from "wouter";
import { AppLayout } from "@/components/layout/AppLayout";
import { 
  useGetSession, 
  useListPlugins, 
  useListRuns, 
  useRunPlugin, 
  useGetRun,
  useGetSessionSummary,
  useDetectProfile,
  getGetSessionQueryKey,
  getListRunsQueryKey,
  getGetRunQueryKey,
  getGetSessionSummaryQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { 
  Terminal, 
  Play, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  ArrowLeft,
  Search,
  ChevronRight,
  ChevronDown,
  Info,
  Settings2,
  HardDrive,
  Activity,
  History,
  Download,
  BookOpen,
  Copy,
  Check,
  Code2,
  FileJson,
  FileText,
  Scan,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { getCategoryIcon } from "@/pages/Plugins";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PluginInfo, PluginRun } from "@workspace/api-client-react/src/generated/api.schemas";
import { cn } from "@/lib/utils";

const isVol3Plugin = (pluginName: string | null): boolean => {
  if (!pluginName) return false;
  return pluginName.includes(".") && (
    pluginName.startsWith("windows.") ||
    pluginName.startsWith("linux.") ||
    pluginName.startsWith("mac.")
  );
};

function buildCommandPreview(
  pluginName: string,
  fileName: string | null | undefined,
  profile: string | null | undefined,
  args: string
): string {
  const fileRef = fileName ? `"${fileName}"` : "<memory-image>";
  if (isVol3Plugin(pluginName)) {
    return `vol -f ${fileRef} ${pluginName}${args ? " " + args.trim() : ""}`;
  }
  const profileFlag = profile ? ` --profile=${profile}` : "";
  return `vol.py -f ${fileRef}${profileFlag} ${pluginName}${args ? " " + args.trim() : ""}`;
}

const exportAsCSV = (run: PluginRun) => {
  if (!run.output) return;
  const lines = run.output.split('\n').filter(l => l.trim() !== '');
  const isTable = lines.some(l => /\s{2,}/.test(l)) && lines.length > 2;
  let csvContent: string;
  if (isTable) {
    const rows = lines.map(line => {
      const cols = line.trim().split(/\s{2,}/);
      return cols.map(c => `"${c.replace(/"/g, '""')}"`).join(',');
    });
    csvContent = rows.join('\n');
  } else {
    csvContent = lines.map(l => `"${l.replace(/"/g, '""')}"`).join('\n');
  }
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${run.pluginName}_${run.id}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};

const exportAsJSON = (run: PluginRun) => {
  if (!run.output) return;
  const lines = run.output.split('\n').filter(l => l.trim() !== '');
  const data = {
    plugin: run.pluginName,
    runId: run.id,
    status: run.status,
    profile: run.profile,
    args: run.args,
    completedAt: run.completedAt,
    durationMs: run.durationMs,
    lines,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${run.pluginName}_${run.id}.json`;
  a.click();
  URL.revokeObjectURL(url);
};

const exportAsTimesketch = (run: PluginRun) => {
  if (!run.output) return;
  const lines = run.output.split('\n').filter(l => l.trim() !== '');
  const tsTimestamp = run.completedAt ? new Date(run.completedAt).toISOString() : new Date().toISOString();
  const jsonlLines = lines.map(line => JSON.stringify({
    datetime: tsTimestamp,
    timestamp_desc: run.pluginName,
    message: line.trim(),
    source: "VOLATILITY",
    source_long: `Volatility Plugin: ${run.pluginName}`,
    tag: [],
    __ts_label: "",
    data_type: `volatility:${run.pluginName}`,
  }));
  const blob = new Blob([jsonlLines.join('\n')], { type: 'application/x-ndjson' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${run.pluginName}_${run.id}_timesketch.jsonl`;
  a.click();
  URL.revokeObjectURL(url);
};

const ColorizedOutput = ({ text }: { text: string }) => {
  if (!text) return null;
  const lines = text.split('\n');
  return (
    <pre className="font-mono text-xs whitespace-pre-wrap break-all leading-relaxed p-4 bg-[#0a0f1a] text-gray-300 rounded-md border border-sidebar-border overflow-x-auto">
      {lines.map((line, i) => {
        let className = "text-gray-300";
        if (line.match(/^\[SUSPICIOUS\]/i) || line.match(/\[HOOKED\]/i)) {
          return (
            <div key={i} className="min-h-[1.2em] text-red-400 font-bold bg-red-950/30 px-1 rounded">
              {line}
            </div>
          );
        }
        if (line.match(/^(Process|Pid|Offset|Name|PID|PPID|Thds|Hnds|Time|Offset\(V\)|Variable|User|Proto)/i) || line.match(/^[=-]+$/)) {
          className = "text-cyan-400 font-bold";
        } else if (line.match(/0x[0-9a-fA-F]+/)) {
          const parts = line.split(/(0x[0-9a-fA-F]+)/g);
          return (
            <div key={i} className="min-h-[1.2em]">
              {parts.map((part, j) =>
                part.match(/0x[0-9a-fA-F]+/)
                  ? <span key={j} className="text-yellow-300">{part}</span>
                  : <span key={j}>{part}</span>
              )}
            </div>
          );
        } else if (line.match(/(injection|hollowing|HIDDEN|malware|hooked|unlinked|suspicious)/i)) {
          className = "text-orange-400 font-bold";
        } else if (line.match(/\d{4}-\d{2}-\d{2}[\sT]\d{2}:\d{2}:\d{2}/)) {
          className = "text-green-400";
          const parts = line.split(/(\d{4}-\d{2}-\d{2}[\sT]\d{2}:\d{2}:\d{2}(?:\sUTC)?)/g);
          return (
            <div key={i} className="min-h-[1.2em]">
              {parts.map((part, j) =>
                part.match(/\d{4}-\d{2}-\d{2}[\sT]\d{2}:\d{2}:\d{2}/)
                  ? <span key={j} className="text-green-400">{part}</span>
                  : <span key={j}>{part}</span>
              )}
            </div>
          );
        } else if (line.match(/^(Error|Exception|Failed|Traceback|WARNING|ERROR)/i)) {
          className = "text-red-500";
        } else if (line.match(/^(Volatility|INFO|DEBUG)\s/)) {
          className = "text-gray-500 italic";
        }
        return (
          <div key={i} className={cn("min-h-[1.2em]", className)}>
            {line}
          </div>
        );
      })}
    </pre>
  );
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-6 w-6 p-0 active:scale-95 transition-transform"
      onClick={handleCopy}
      title="Copy command"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
    </Button>
  );
}

export default function SessionWorkspace() {
  const [, params] = useRoute("/session/:id");
  const sessionId = params?.id ? parseInt(params.id) : 0;
  const queryClient = useQueryClient();

  const [selectedPlugin, setSelectedPlugin] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [pluginArgs, setPluginArgs] = useState("");
  const [activeRunId, setActiveRunId] = useState<number | null>(null);
  const [showDictionary, setShowDictionary] = useState(true);
  const [showCommandEditor, setShowCommandEditor] = useState(false);
  const [commandEditorValue, setCommandEditorValue] = useState("");
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const commandEditorRef = useRef<HTMLTextAreaElement>(null);

  const { data: session, isLoading: isLoadingSession } = useGetSession(sessionId, {
    query: {
      enabled: !!sessionId,
      queryKey: getGetSessionQueryKey(sessionId),
      refetchInterval: (data) => {
        if (data && !data.state?.data?.profile) return 3000;
        return false;
      },
    }
  });

  const { data: summary } = useGetSessionSummary(sessionId, {
    query: { enabled: !!sessionId, queryKey: getGetSessionSummaryQueryKey(sessionId) }
  });

  const { data: plugins } = useListPlugins();
  const { data: runs } = useListRuns(sessionId, {
    query: { enabled: !!sessionId, queryKey: getListRunsQueryKey(sessionId) }
  });

  const detectProfile = useDetectProfile();
  const runPlugin = useRunPlugin();

  const computedCommand = useMemo(() => {
    if (!selectedPlugin) return "";
    return buildCommandPreview(selectedPlugin, session?.fileName, session?.profile, pluginArgs);
  }, [selectedPlugin, session?.fileName, session?.profile, pluginArgs]);

  useEffect(() => {
    if (showCommandEditor && selectedPlugin) {
      setCommandEditorValue(computedCommand);
    }
  }, [showCommandEditor, computedCommand]);

  const parseArgsFromCommand = (cmd: string): string => {
    if (!selectedPlugin) return "";
    const idx = cmd.indexOf(selectedPlugin);
    if (idx === -1) return "";
    return cmd.slice(idx + selectedPlugin.length).trim();
  };

  const handleDetectProfile = async () => {
    try {
      const result = await detectProfile.mutateAsync({ id: sessionId });
      queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
      if (result.profile) {
        toast.success(`Profile detected: ${result.profile}`, {
          description: result.suggestions?.length > 1
            ? `Other suggestions: ${result.suggestions.slice(1, 4).join(', ')}`
            : result.confidence ?? undefined,
        });
      } else if (result.suggestions && result.suggestions.length > 0) {
        toast.warning("Could not determine a single profile", {
          description: `Suggestions: ${result.suggestions.join(', ')}`,
        });
      } else {
        toast.error("No profile detected", {
          description: "The image may be encrypted, corrupt, or Volatility 2 may not be available in this environment.",
        });
      }
    } catch (error) {
      toast.error("Profile detection failed", {
        description: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleRunPlugin = async () => {
    if (!selectedPlugin || !session) return;
    const argsToUse = showCommandEditor
      ? parseArgsFromCommand(commandEditorValue)
      : pluginArgs;
    try {
      const run = await runPlugin.mutateAsync({
        id: sessionId,
        data: {
          pluginName: selectedPlugin,
          profile: session.profile,
          args: argsToUse || undefined
        }
      });
      setActiveRunId(run.id);
      if (argsToUse) setPluginArgs(argsToUse);
      queryClient.invalidateQueries({ queryKey: getListRunsQueryKey(sessionId) });
    } catch (error) {
      toast.error("Failed to start plugin", {
        description: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const { data: activeRun } = useGetRun(sessionId, activeRunId || 0, {
    query: {
      enabled: !!activeRunId,
      queryKey: getGetRunQueryKey(sessionId, activeRunId || 0),
      refetchInterval: (data) => {
        if (data && (data.state?.data?.status === 'running' || data.state?.data?.status === 'pending')) {
          return 2000;
        }
        return false;
      }
    }
  });

  useEffect(() => {
    if (activeRun && (activeRun.status === 'success' || activeRun.status === 'error')) {
      queryClient.invalidateQueries({ queryKey: getListRunsQueryKey(sessionId) });
      queryClient.invalidateQueries({ queryKey: getGetSessionSummaryQueryKey(sessionId) });
      if (activeRun.status === 'success') {
        toast.success(`${activeRun.pluginName} completed`, {
          description: activeRun.durationMs ? `Finished in ${(activeRun.durationMs / 1000).toFixed(2)}s` : undefined,
        });
      } else {
        toast.error(`${activeRun.pluginName} failed`, {
          description: activeRun.output?.split('\n').filter(Boolean).slice(-2).join(' ') || "Check the output panel for details.",
        });
      }
    }
  }, [activeRun?.status, sessionId, queryClient]);

  const categories = useMemo(() => {
    if (!plugins) return {};
    const cats: Record<string, PluginInfo[]> = {};
    plugins.forEach(p => {
      if (!cats[p.category]) cats[p.category] = [];
      cats[p.category].push(p);
    });
    return Object.keys(cats).sort().reduce((obj, key) => {
      cats[key].sort((a, b) => a.name.localeCompare(b.name));
      obj[key] = cats[key];
      return obj;
    }, {} as Record<string, PluginInfo[]>);
  }, [plugins]);

  const toggleCategory = (cat: string) => {
    setExpandedCategories(prev => ({ ...prev, [cat]: !prev[cat] }));
  };

  useEffect(() => {
    if (Object.keys(categories).length > 0 && Object.keys(expandedCategories).length === 0) {
      const initial: Record<string, boolean> = {};
      Object.keys(categories).forEach(cat => initial[cat] = true);
      setExpandedCategories(initial);
    }
  }, [categories]);

  const selectedPluginInfo = useMemo(() =>
    plugins?.find(p => p.name === selectedPlugin),
    [plugins, selectedPlugin]);

  const selectedPluginRuns = useMemo(() =>
    runs?.filter(r => r.pluginName === selectedPlugin).sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    ),
    [runs, selectedPlugin]);

  const latestRun = selectedPluginRuns?.[0];
  const isRunning = activeRunId && activeRun?.status === 'running';
  const displayRun = isRunning && activeRun?.pluginName === selectedPlugin ? activeRun : latestRun;

  const isVol2ProfileRequired = !isVol3Plugin(selectedPlugin ?? "") && !session?.profile;

  return (
    <AppLayout>
      <div className="flex flex-col h-[calc(100vh)]">
        {/* Header */}
        <header className="flex-shrink-0 border-b border-border bg-sidebar px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href="/" className="text-muted-foreground hover:text-foreground transition-colors p-2 rounded-md hover:bg-sidebar-accent active:scale-95 active:bg-sidebar-accent transition-all">
              <ArrowLeft className="h-5 w-5" />
            </Link>

            {isLoadingSession ? (
              <div className="space-y-2">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-4 w-32" />
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-xl font-bold tracking-tight">{session?.name}</h1>
                  <Badge variant={
                    session?.status === 'error' ? 'destructive' :
                    session?.status === 'ready' ? 'default' : 'secondary'
                  }>
                    {session?.status}
                  </Badge>
                </div>
                <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground flex-wrap">
                  <span className="flex items-center gap-1.5" title="Memory Image File">
                    <HardDrive className="h-3.5 w-3.5" />
                    {session?.fileName || 'Unknown file'}
                  </span>
                  <span className="flex items-center gap-1.5" title="Detected OS Profile">
                    <Terminal className="h-3.5 w-3.5" />
                    {session?.profile ? (
                      <span className="text-primary font-mono">{session.profile}</span>
                    ) : (
                      <span className="text-amber-400">No profile detected</span>
                    )}
                  </span>
                  {!session?.profile && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-6 text-xs px-2 gap-1 active:scale-95 transition-transform border-amber-500/40 text-amber-400 hover:text-amber-300 hover:border-amber-400"
                      onClick={handleDetectProfile}
                      disabled={detectProfile.isPending}
                    >
                      {detectProfile.isPending
                        ? <><Loader2 className="h-3 w-3 animate-spin" /> Detecting...</>
                        : <><Scan className="h-3 w-3" /> Detect Profile</>
                      }
                    </Button>
                  )}
                  {session?.profile && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 text-xs px-2 gap-1 active:scale-95 transition-transform text-muted-foreground"
                      onClick={handleDetectProfile}
                      disabled={detectProfile.isPending}
                      title="Re-run profile detection"
                    >
                      {detectProfile.isPending
                        ? <Loader2 className="h-3 w-3 animate-spin" />
                        : <Scan className="h-3 w-3" />
                      }
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-4">
            <div className="flex flex-col items-end">
              <div className="text-sm font-medium">Session Stats</div>
              <div className="flex gap-3 text-xs text-muted-foreground mt-1">
                <span className="flex items-center gap-1"><Activity className="h-3.5 w-3.5" /> {summary?.totalRuns || 0} Runs</span>
                <span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" /> {summary?.successfulRuns || 0} OK</span>
                <span className="flex items-center gap-1 text-destructive"><AlertCircle className="h-3.5 w-3.5" /> {summary?.failedRuns || 0} Err</span>
              </div>
            </div>
            <Link href={`/session/${sessionId}/timeline`}>
              <Button variant="outline" size="sm" className="gap-2 active:scale-95 transition-transform">
                <History className="h-4 w-4" />
                Timeline
              </Button>
            </Link>
          </div>
        </header>

        {/* Main Workspace */}
        <div className="flex-1 flex overflow-hidden">

          {/* Left Sidebar: Plugin List */}
          <aside className="w-72 flex-shrink-0 border-r border-border bg-sidebar/50 flex flex-col">
            <div className="p-3 border-b border-border">
              <div className="relative">
                <Search className="absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Filter plugins..."
                  className="pl-8 h-8 text-sm bg-background"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
            </div>

            <ScrollArea className="flex-1">
              <div className="p-2 space-y-1">
                {Object.entries(categories).map(([category, catPlugins]) => {
                  const filtered = catPlugins.filter(p =>
                    p.name.toLowerCase().includes(search.toLowerCase()) ||
                    p.description.toLowerCase().includes(search.toLowerCase())
                  );
                  if (filtered.length === 0) return null;
                  const isExpanded = expandedCategories[category] !== false;
                  return (
                    <div key={category} className="mb-2">
                      <button
                        className="w-full flex items-center gap-2 px-2 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors uppercase tracking-wider active:scale-[0.98] active:text-foreground"
                        onClick={() => toggleCategory(category)}
                      >
                        {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                        {getCategoryIcon(category)}
                        <span className="flex-1 text-left">{category}</span>
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 min-w-5 justify-center">
                          {filtered.length}
                        </Badge>
                      </button>

                      {isExpanded && (
                        <div className="mt-1 space-y-0.5 pl-4">
                          {filtered.map(plugin => {
                            const pRuns = runs?.filter(r => r.pluginName === plugin.name) || [];
                            const pLatestRun = pRuns.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
                            const isSelected = selectedPlugin === plugin.name;
                            return (
                              <button
                                key={plugin.name}
                                className={cn(
                                  "w-full text-left px-2 py-1.5 rounded-md text-sm font-mono transition-all flex items-center justify-between group",
                                  "active:scale-[0.97]",
                                  isSelected
                                    ? "bg-primary/15 text-primary font-bold ring-1 ring-primary/30"
                                    : "text-sidebar-foreground hover:bg-sidebar-accent"
                                )}
                                onClick={() => {
                                  setSelectedPlugin(plugin.name);
                                  setPluginArgs("");
                                  setShowCommandEditor(false);
                                }}
                              >
                                <span className="truncate">{plugin.name}</span>
                                {pLatestRun && (
                                  <span className={cn(
                                    "h-2 w-2 rounded-full flex-shrink-0 ml-1",
                                    pLatestRun.status === 'success' ? "bg-success" :
                                    pLatestRun.status === 'error' ? "bg-destructive" :
                                    "bg-warning animate-pulse"
                                  )} title={`Last run: ${pLatestRun.status}`} />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          </aside>

          {/* Center Panel: Output */}
          <main className="flex-1 flex flex-col min-w-0 bg-background">
            {!selectedPlugin ? (
              <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground p-8 text-center">
                <Terminal className="h-16 w-16 mb-4 opacity-20" />
                <h2 className="text-xl font-medium text-foreground mb-2">No Plugin Selected</h2>
                <p>Select a plugin from the sidebar to configure and run it against this memory image.</p>
              </div>
            ) : (
              <>
                {/* Plugin Controls */}
                <div className="flex-shrink-0 p-4 border-b border-border flex flex-col gap-3 bg-sidebar/30">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-lg font-mono font-bold text-primary">
                        {selectedPlugin}
                        {isVol3Plugin(selectedPlugin) && (
                          <Badge className="ml-2 text-[10px] bg-violet-600/20 text-violet-400 border-violet-500/30 font-normal">vol3</Badge>
                        )}
                      </h2>
                      <p className="text-sm text-muted-foreground mt-0.5">
                        {selectedPluginInfo?.description}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowDictionary(!showDictionary)}
                      className={cn("active:scale-95 transition-transform", showDictionary && "bg-sidebar-accent")}
                    >
                      <Info className="h-4 w-4 mr-2" />
                      Info
                    </Button>
                  </div>

                  {/* Args / Command Editor */}
                  {!showCommandEditor ? (
                    <div className="flex gap-2">
                      <Input
                        placeholder="Additional arguments, e.g. --pid 1234 --output json"
                        className="font-mono text-sm"
                        value={pluginArgs}
                        onChange={e => setPluginArgs(e.target.value)}
                        disabled={!!isRunning || isVol2ProfileRequired}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex-shrink-0 gap-1.5 text-muted-foreground hover:text-foreground active:scale-95 transition-transform"
                        onClick={() => setShowCommandEditor(true)}
                        disabled={!!isRunning}
                        title="Open full command editor"
                      >
                        <Code2 className="h-4 w-4" />
                        Edit
                      </Button>
                      <Button
                        onClick={handleRunPlugin}
                        disabled={!!isRunning || isVol2ProfileRequired}
                        className={cn("min-w-24 flex-shrink-0 active:scale-95 transition-transform", isRunning && "opacity-80")}
                      >
                        {isRunning ? (
                          <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Running</>
                        ) : (
                          <><Play className="h-4 w-4 mr-2" /> Run</>
                        )}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                          <Code2 className="h-3.5 w-3.5" />
                          Command Editor
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 w-6 p-0 active:scale-95 transition-transform"
                          onClick={() => setShowCommandEditor(false)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="relative">
                        <Textarea
                          ref={commandEditorRef}
                          className="font-mono text-sm min-h-[80px] bg-[#0a0f1a] text-green-300 border-sidebar-border resize-none pr-10 focus:ring-primary/50"
                          value={commandEditorValue}
                          onChange={e => setCommandEditorValue(e.target.value)}
                          disabled={!!isRunning}
                          spellCheck={false}
                          placeholder="Edit the full command here..."
                        />
                        <div className="absolute top-2 right-2">
                          <CopyButton text={commandEditorValue} />
                        </div>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Edit the command above. Arguments after the plugin name will be extracted and sent to Volatility.
                      </p>
                      <div className="flex gap-2 justify-end">
                        <Button
                          variant="outline"
                          size="sm"
                          className="active:scale-95 transition-transform"
                          onClick={() => { setCommandEditorValue(computedCommand); setPluginArgs(""); }}
                          disabled={!!isRunning}
                        >
                          Reset
                        </Button>
                        <Button
                          size="sm"
                          onClick={handleRunPlugin}
                          disabled={!!isRunning || isVol2ProfileRequired}
                          className="gap-2 active:scale-95 transition-transform"
                        >
                          {isRunning
                            ? <><Loader2 className="h-4 w-4 animate-spin" /> Running</>
                            : <><Play className="h-4 w-4" /> Run Command</>
                          }
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Command Preview (when not in editor mode) */}
                  {!showCommandEditor && selectedPlugin && session?.fileName && (
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-[#0a0f1a] rounded border border-sidebar-border">
                      <span className="text-muted-foreground text-xs font-mono select-none">$</span>
                      <code className="text-xs font-mono text-green-300 flex-1 truncate" title={computedCommand}>
                        {computedCommand}
                      </code>
                      <CopyButton text={computedCommand} />
                    </div>
                  )}

                  {/* Warnings */}
                  {isVol2ProfileRequired && (
                    <div className="text-xs text-amber-400 flex items-center gap-1.5 bg-amber-950/30 px-3 py-2 rounded border border-amber-500/20">
                      <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
                      Volatility 2 plugins require a detected OS profile. Click <strong>"Detect Profile"</strong> above, or switch to Volatility 3 plugins (e.g. <code className="bg-black/30 px-1 rounded">windows.pslist</code>) which auto-detect the OS.
                    </div>
                  )}
                  {isVol3Plugin(selectedPlugin ?? "") && (
                    <div className="text-xs text-violet-400 flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5" />
                      Volatility 3 plugin — no OS profile required. Symbol tables are auto-resolved online.
                    </div>
                  )}
                </div>

                {/* Output Panel */}
                <div className="flex-1 p-4 overflow-hidden flex flex-col">
                  {isRunning ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground">
                      <Loader2 className="h-8 w-8 animate-spin mb-4 text-primary" />
                      <p className="font-mono text-sm animate-pulse">Executing {selectedPlugin}...</p>
                      <p className="text-xs text-muted-foreground/60 mt-2">This may take a moment for large memory images.</p>
                    </div>
                  ) : displayRun ? (
                    <div className="flex-1 flex flex-col h-full">
                      {/* Run Metadata */}
                      <div className="flex items-center justify-between mb-2 flex-shrink-0 flex-wrap gap-2">
                        <div className="flex items-center gap-3">
                          <Badge variant="outline" className={cn(
                            "font-mono",
                            displayRun.status === 'success' ? "text-success border-success/30" :
                            "text-destructive border-destructive/30"
                          )}>
                            {displayRun.status === 'success' ? <CheckCircle2 className="h-3 w-3 mr-1" /> : <AlertCircle className="h-3 w-3 mr-1" />}
                            {displayRun.status.toUpperCase()}
                          </Badge>
                          <span className="text-xs text-muted-foreground font-mono flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {displayRun.completedAt ? format(new Date(displayRun.completedAt), 'HH:mm:ss') : '...'}
                            {displayRun.durationMs && ` (${(displayRun.durationMs / 1000).toFixed(2)}s)`}
                          </span>
                          {displayRun.output && (
                            <span className="text-xs text-muted-foreground font-mono">
                              {displayRun.output.split('\n').filter(Boolean).length} lines
                            </span>
                          )}
                          {displayRun.args && (
                            <div className="text-xs font-mono text-muted-foreground bg-sidebar px-2 py-0.5 rounded border border-border">
                              {displayRun.args}
                            </div>
                          )}
                        </div>

                        {/* Export Buttons */}
                        {displayRun.output && displayRun.status === 'success' && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs gap-1.5 active:scale-95 transition-transform"
                              onClick={() => exportAsCSV(displayRun)}
                              title="Export as CSV"
                            >
                              <FileText className="h-3 w-3" />
                              CSV
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs gap-1.5 active:scale-95 transition-transform"
                              onClick={() => exportAsJSON(displayRun)}
                              title="Export as JSON"
                            >
                              <FileJson className="h-3 w-3" />
                              JSON
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs gap-1.5 active:scale-95 transition-transform text-violet-400 border-violet-500/30 hover:border-violet-400"
                              onClick={() => exportAsTimesketch(displayRun)}
                              title="Export as Timesketch JSONL for timeline analysis"
                            >
                              <Download className="h-3 w-3" />
                              Timesketch
                            </Button>
                          </div>
                        )}
                      </div>

                      {/* Output Content */}
                      <div className="flex-1 overflow-auto rounded-md border border-border">
                        {displayRun.status === 'error' ? (
                          <div className="p-4 bg-destructive/5 h-full flex flex-col gap-3">
                            <div className="flex items-center gap-2 text-destructive">
                              <AlertCircle className="h-4 w-4 flex-shrink-0" />
                              <span className="font-semibold text-sm">Plugin execution failed</span>
                            </div>
                            {displayRun.output && (
                              <pre className="font-mono text-xs whitespace-pre-wrap break-all text-red-300 bg-[#0a0f1a] p-3 rounded border border-red-900/30 flex-1 overflow-auto">
                                {displayRun.output}
                              </pre>
                            )}
                            {!displayRun.output && (
                              <p className="text-muted-foreground text-sm">
                                No error output was captured. The plugin may have crashed or timed out.
                                <br />
                                <span className="text-xs">Try checking system logs or running the command manually for more details.</span>
                              </p>
                            )}
                          </div>
                        ) : displayRun.output ? (
                          <ColorizedOutput text={displayRun.output} />
                        ) : (
                          <div className="p-8 text-center text-muted-foreground italic h-full flex items-center justify-center">
                            Plugin executed successfully but returned no output.
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground opacity-50">
                      <Terminal className="h-12 w-12 mb-4" />
                      <p>Plugin has not been run in this session.</p>
                      <p className="text-xs mt-1">Configure arguments above and click Run.</p>
                    </div>
                  )}
                </div>
              </>
            )}
          </main>

          {/* Right Sidebar: Plugin Reference */}
          {showDictionary && selectedPluginInfo && (
            <aside className="w-80 flex-shrink-0 border-l border-border bg-sidebar overflow-y-auto">
              <div className="p-4 space-y-6">
                <div>
                  <h3 className="text-lg font-semibold flex items-center gap-2 mb-2">
                    <BookOpen className="h-5 w-5 text-primary" />
                    Reference
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {selectedPluginInfo.description}
                  </p>
                </div>

                {selectedPluginInfo.usage && (
                  <div>
                    <h4 className="text-sm font-semibold text-foreground mb-2 flex items-center gap-2">
                      <Terminal className="h-4 w-4" /> Usage
                    </h4>
                    <div className="bg-background border border-border rounded-md p-3 relative group">
                      <code className="text-xs font-mono text-primary break-all">
                        {selectedPluginInfo.usage}
                      </code>
                      <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <CopyButton text={selectedPluginInfo.usage} />
                      </div>
                    </div>
                  </div>
                )}

                {selectedPluginInfo.parameters && selectedPluginInfo.parameters.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
                      <Settings2 className="h-4 w-4" /> Parameters
                    </h4>
                    <div className="space-y-3">
                      {selectedPluginInfo.parameters.map(param => (
                        <button
                          key={param.name}
                          className="w-full text-left text-sm border-l-2 border-sidebar-accent pl-3 hover:border-primary transition-colors active:scale-[0.98]"
                          title="Click to add this argument"
                          onClick={() => {
                            setPluginArgs(prev => (prev ? prev + " " + param.flag : param.flag).trim());
                            setShowCommandEditor(false);
                          }}
                        >
                          <div className="flex items-center gap-2 mb-1">
                            <code className="text-xs font-mono font-bold text-primary bg-primary/10 px-1 rounded">
                              {param.flag}
                            </code>
                            {param.required && <Badge variant="destructive" className="text-[9px] h-4 px-1">REQ</Badge>}
                          </div>
                          <p className="text-xs text-muted-foreground">{param.description}</p>
                          {param.default && (
                            <p className="text-[10px] text-muted-foreground mt-1">
                              Default: <code className="bg-background px-1 rounded">{param.default}</code>
                            </p>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h4 className="text-sm font-semibold text-foreground mb-2">Supported OS</h4>
                  <div className="flex flex-wrap gap-1">
                    {selectedPluginInfo.os?.map(os => (
                      <Badge key={os} variant="secondary" className="text-xs">
                        {os}
                      </Badge>
                    ))}
                  </div>
                </div>

                {/* Quick Run History */}
                {selectedPluginRuns && selectedPluginRuns.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold text-foreground mb-2 flex items-center gap-2">
                      <History className="h-4 w-4" /> Run History
                    </h4>
                    <div className="space-y-1.5">
                      {selectedPluginRuns.slice(0, 5).map((run) => (
                        <div key={run.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span className={cn(
                            "h-1.5 w-1.5 rounded-full flex-shrink-0",
                            run.status === 'success' ? "bg-success" : "bg-destructive"
                          )} />
                          <span className="font-mono">{format(new Date(run.createdAt), 'MM/dd HH:mm')}</span>
                          {run.args && <span className="truncate text-[10px] bg-background px-1 rounded">{run.args}</span>}
                          <span className={cn(run.status === 'success' ? "text-success" : "text-destructive")}>
                            {run.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
