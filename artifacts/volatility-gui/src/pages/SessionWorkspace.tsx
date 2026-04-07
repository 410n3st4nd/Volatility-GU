import { useState, useMemo, useEffect } from "react";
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
  BookOpen
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { getCategoryIcon } from "@/pages/Plugins";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PluginInfo, PluginRun } from "@workspace/api-client-react/src/generated/api.schemas";
import { cn } from "@/lib/utils";

// Check if a plugin is a Volatility 3 plugin (no profile needed)
const isVol3Plugin = (pluginName: string | null): boolean => {
  if (!pluginName) return false;
  return pluginName.includes(".") && (
    pluginName.startsWith("windows.") ||
    pluginName.startsWith("linux.") ||
    pluginName.startsWith("mac.")
  );
};

// Export plugin output as CSV file
const exportAsCSV = (run: PluginRun) => {
  if (!run.output) return;

  const lines = run.output.split('\n').filter(l => l.trim() !== '');
  
  // Try to detect column-based table output
  // Most Volatility tables use multiple spaces as column separators
  const isTable = lines.some(l => /\s{2,}/.test(l)) && lines.length > 2;
  
  let csvContent: string;
  if (isTable) {
    // Split on 2+ spaces to get columns
    const rows = lines.map(line => {
      const cols = line.trim().split(/\s{2,}/);
      return cols.map(c => `"${c.replace(/"/g, '""')}"`).join(',');
    });
    csvContent = rows.join('\n');
  } else {
    // Plain text — wrap each line in a single column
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

// Helper to colorize terminal output
const ColorizedOutput = ({ text }: { text: string }) => {
  if (!text) return null;
  
  const lines = text.split('\n');
  
  return (
    <pre className="font-mono text-xs whitespace-pre-wrap break-all leading-relaxed p-4 bg-[#0a0f1a] text-gray-300 rounded-md border border-sidebar-border overflow-x-auto">
      {lines.map((line, i) => {
        let className = "text-gray-300";
        
        // Headers and process info
        if (line.match(/^(Process|Pid|Offset|Name|PID|PPID|Thds|Hnds|Time|Offset\(V\))/i) || line.match(/^[=-]+$/)) {
          className = "text-cyan-400 font-bold";
        }
        // Memory addresses
        else if (line.match(/0x[0-9a-fA-F]+/)) {
          className = "text-yellow-300";
          // We could use regex replace to just color the address, but for simplicity coloring the line or just using dangerouslySetInnerHTML
          // Let's do a basic regex replacement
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
        }
        // Suspicious keywords
        else if (line.match(/(injection|hollowing|HIDDEN|malware|hooked|unlinked|suspicious)/i)) {
          className = "text-red-500 font-bold";
        }
        // Timestamps
        else if (line.match(/\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}/)) {
          className = "text-green-400";
          const parts = line.split(/(\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}(?:\sUTC)?)/g);
          return (
            <div key={i} className="min-h-[1.2em]">
              {parts.map((part, j) => 
                part.match(/\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}/) 
                  ? <span key={j} className="text-green-400">{part}</span>
                  : <span key={j}>{part}</span>
              )}
            </div>
          );
        }
        // Errors
        else if (line.match(/^(Error|Exception|Failed)/i)) {
          className = "text-red-500";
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

export default function SessionWorkspace() {
  const [, params] = useRoute("/session/:id");
  const sessionId = params?.id ? parseInt(params.id) : 0;
  const queryClient = useQueryClient();

  const [selectedPlugin, setSelectedPlugin] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [pluginArgs, setPluginArgs] = useState("");
  const [activeRunId, setActiveRunId] = useState<number | null>(null);
  const [showDictionary, setShowDictionary] = useState(true);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});

  const { data: session, isLoading: isLoadingSession } = useGetSession(sessionId, {
    query: {
      enabled: !!sessionId,
      queryKey: getGetSessionQueryKey(sessionId),
      refetchInterval: (data) => {
        // Poll until profile is detected (up to ~30s)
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

  const handleDetectProfile = async () => {
    try {
      await detectProfile.mutateAsync({ id: sessionId });
      toast.success("Profile detection started");
      queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
    } catch (error) {
      toast.error("Failed to detect profile");
    }
  };

  const handleRunPlugin = async () => {
    if (!selectedPlugin || !session) return;
    
    try {
      const run = await runPlugin.mutateAsync({
        id: sessionId,
        data: {
          pluginName: selectedPlugin,
          profile: session.profile,
          args: pluginArgs || undefined
        }
      });
      
      setActiveRunId(run.id);
      toast.success(`Started plugin: ${selectedPlugin}`);
      queryClient.invalidateQueries({ queryKey: getListRunsQueryKey(sessionId) });
    } catch (error) {
      toast.error("Failed to start plugin");
    }
  };

  // Poll for active run status
  const { data: activeRun } = useGetRun(sessionId, activeRunId || 0, {
    query: {
      enabled: !!activeRunId,
      queryKey: getGetRunQueryKey(sessionId, activeRunId || 0),
      refetchInterval: (data) => {
        // Continue polling if running/pending
        if (data && (data.state?.data?.status === 'running' || data.state?.data?.status === 'pending')) {
          return 2000;
        }
        return false;
      }
    }
  });

  // Automatically refresh runs list when active run completes
  useEffect(() => {
    if (activeRun && (activeRun.status === 'success' || activeRun.status === 'error')) {
      queryClient.invalidateQueries({ queryKey: getListRunsQueryKey(sessionId) });
      queryClient.invalidateQueries({ queryKey: getGetSessionSummaryQueryKey(sessionId) });
      if (activeRun.status === 'success') {
        toast.success(`Plugin ${activeRun.pluginName} completed successfully`);
      } else {
        toast.error(`Plugin ${activeRun.pluginName} failed`);
      }
    }
  }, [activeRun?.status, sessionId, queryClient]);

  // View state derivation
  const categories = useMemo(() => {
    if (!plugins) return {};
    
    const cats: Record<string, PluginInfo[]> = {};
    plugins.forEach(p => {
      if (!cats[p.category]) cats[p.category] = [];
      cats[p.category].push(p);
    });
    
    // Sort keys
    return Object.keys(cats).sort().reduce((obj, key) => {
      cats[key].sort((a, b) => a.name.localeCompare(b.name));
      obj[key] = cats[key];
      return obj;
    }, {} as Record<string, PluginInfo[]>);
  }, [plugins]);

  const toggleCategory = (cat: string) => {
    setExpandedCategories(prev => ({ ...prev, [cat]: !prev[cat] }));
  };

  // Initialize expanded categories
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

  return (
    <AppLayout>
      <div className="flex flex-col h-[calc(100vh)]">
        {/* Top Header / Summary */}
        <header className="flex-shrink-0 border-b border-border bg-sidebar px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href="/" className="text-muted-foreground hover:text-foreground transition-colors p-2 rounded-md hover:bg-sidebar-accent">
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
                <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1.5" title="Memory Image File">
                    <HardDrive className="h-3.5 w-3.5" />
                    {session?.fileName || 'Unknown file'}
                  </span>
                  <span className="flex items-center gap-1.5" title="Detected Profile">
                    <Terminal className="h-3.5 w-3.5" />
                    {session?.profile ? (
                      <span className="text-primary font-mono">{session.profile}</span>
                    ) : (
                      <span className="text-warning">Profile not detected</span>
                    )}
                  </span>
                  {!session?.profile && (
                    <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={handleDetectProfile}>
                      Detect Profile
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
                <span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" /> {summary?.successfulRuns || 0} Success</span>
                <span className="flex items-center gap-1 text-destructive"><AlertCircle className="h-3.5 w-3.5" /> {summary?.failedRuns || 0} Failed</span>
              </div>
            </div>
            
            <Link href={`/session/${sessionId}/timeline`}>
              <Button variant="outline" size="sm" className="gap-2">
                <History className="h-4 w-4" />
                Timeline
              </Button>
            </Link>
          </div>
        </header>

        {/* Main Workspace */}
        <div className="flex-1 flex overflow-hidden">
          
          {/* Left Sidebar: Plugins */}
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
                        className="w-full flex items-center gap-2 px-2 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors uppercase tracking-wider"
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
                                  "w-full text-left px-2 py-1.5 rounded-md text-sm font-mono transition-colors flex items-center justify-between group",
                                  isSelected 
                                    ? "bg-primary/10 text-primary font-bold" 
                                    : "text-sidebar-foreground hover:bg-sidebar-accent"
                                )}
                                onClick={() => {
                                  setSelectedPlugin(plugin.name);
                                  setPluginArgs(""); // Reset args when switching
                                }}
                              >
                                <span className="truncate">{plugin.name}</span>
                                {pLatestRun && (
                                  <span className={cn(
                                    "h-2 w-2 rounded-full flex-shrink-0",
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

          {/* Center: Output / Run Panel */}
          <main className="flex-1 flex flex-col min-w-0 bg-background">
            {!selectedPlugin ? (
              <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground p-8 text-center">
                <Terminal className="h-16 w-16 mb-4 opacity-20" />
                <h2 className="text-xl font-medium text-foreground mb-2">No Plugin Selected</h2>
                <p>Select a plugin from the sidebar to configure and run it against this memory image.</p>
              </div>
            ) : (
              <>
                <div className="flex-shrink-0 p-4 border-b border-border flex flex-col gap-4 bg-sidebar/30">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-lg font-mono font-bold text-primary flex items-center gap-2">
                        {selectedPlugin}
                      </h2>
                      <p className="text-sm text-muted-foreground mt-1">
                        {selectedPluginInfo?.description}
                      </p>
                    </div>
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={() => setShowDictionary(!showDictionary)}
                      className={cn(showDictionary && "bg-sidebar-accent")}
                    >
                      <Info className="h-4 w-4 mr-2" />
                      Info
                    </Button>
                  </div>
                  
                  <div className="flex gap-3">
                    <Input 
                      placeholder="Plugin arguments (e.g., --pid 1234)" 
                      className="font-mono text-sm"
                      value={pluginArgs}
                      onChange={e => setPluginArgs(e.target.value)}
                      disabled={isRunning || (!session?.profile && !isVol3Plugin(selectedPlugin))}
                    />
                    <Button 
                      onClick={handleRunPlugin}
                      disabled={isRunning || (!session?.profile && !isVol3Plugin(selectedPlugin))}
                      className={cn("min-w-24", isRunning && "opacity-80")}
                    >
                      {isRunning ? (
                        <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Running</>
                      ) : (
                        <><Play className="h-4 w-4 mr-2" /> Run</>
                      )}
                    </Button>
                  </div>
                  
                  {!session?.profile && !isVol3Plugin(selectedPlugin ?? "") && (
                    <div className="text-xs text-warning flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Cannot run Volatility 2 plugins without a detected OS profile. Use "Detect Profile" above, or try Volatility 3 plugins which auto-detect the OS.
                    </div>
                  )}
                  {isVol3Plugin(selectedPlugin ?? "") && (
                    <div className="text-xs text-violet-400 flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5" />
                      Volatility 3 plugin — no profile required. Runs with: vol -f image {selectedPlugin}
                    </div>
                  )}
                </div>
                
                <div className="flex-1 p-4 overflow-hidden flex flex-col">
                  {isRunning ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground">
                      <Loader2 className="h-8 w-8 animate-spin mb-4 text-primary" />
                      <p className="font-mono text-sm animate-pulse">Executing {selectedPlugin}...</p>
                    </div>
                  ) : displayRun ? (
                    <div className="flex-1 flex flex-col h-full">
                      <div className="flex items-center justify-between mb-2 flex-shrink-0">
                        <div className="flex items-center gap-3">
                          <Badge variant="outline" className={cn(
                            "font-mono",
                            displayRun.status === 'success' ? "text-success border-success/30" : 
                            "text-destructive border-destructive/30"
                          )}>
                            {displayRun.status.toUpperCase()}
                          </Badge>
                          <span className="text-xs text-muted-foreground font-mono flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {displayRun.completedAt ? format(new Date(displayRun.completedAt), 'HH:mm:ss') : '...'} 
                            {displayRun.durationMs && ` (${(displayRun.durationMs / 1000).toFixed(2)}s)`}
                          </span>
                          {displayRun.output && (
                            <span className="text-xs text-muted-foreground font-mono">
                              {displayRun.output.split('\n').length} lines
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {displayRun.args && (
                            <div className="text-xs font-mono text-muted-foreground bg-sidebar px-2 py-1 rounded border border-border">
                              args: {displayRun.args}
                            </div>
                          )}
                          {displayRun.output && displayRun.status === 'success' && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs gap-1.5"
                              onClick={() => exportAsCSV(displayRun)}
                            >
                              <Download className="h-3.5 w-3.5" />
                              Export CSV
                            </Button>
                          )}
                        </div>
                      </div>
                      
                      <div className="flex-1 overflow-auto rounded-md border border-border">
                        {displayRun.status === 'error' ? (
                          <div className="p-4 bg-destructive/10 text-destructive-foreground font-mono text-sm h-full whitespace-pre-wrap">
                            {displayRun.output || "An unknown error occurred during execution."}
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
                    </div>
                  )}
                </div>
              </>
            )}
          </main>

          {/* Right Sidebar: Plugin Dictionary */}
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
                    <div className="bg-background border border-border rounded-md p-3">
                      <code className="text-xs font-mono text-primary break-all">
                        {selectedPluginInfo.usage}
                      </code>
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
                        <div key={param.name} className="text-sm border-l-2 border-sidebar-accent pl-3">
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
                        </div>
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
              </div>
            </aside>
          )}
        </div>
      </div>
    </AppLayout>
  );
}