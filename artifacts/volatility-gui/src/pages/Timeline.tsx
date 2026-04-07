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
  ChevronDown
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

const getEventIcon = (eventType: string, source: string) => {
  const type = eventType.toLowerCase();
  const src = source.toLowerCase();
  
  if (type.includes('process') || src.includes('ps')) return <Terminal className="h-5 w-5 text-cyan-500" />;
  if (type.includes('network') || src.includes('conn') || src.includes('net')) return <Network className="h-5 w-5 text-blue-500" />;
  if (type.includes('registry') || src.includes('hivelist')) return <Database className="h-5 w-5 text-purple-500" />;
  if (type.includes('file') || src.includes('file')) return <FileText className="h-5 w-5 text-amber-500" />;
  if (type.includes('malware') || src.includes('malfind') || type.includes('suspicious')) return <Shield className="h-5 w-5 text-destructive" />;
  if (type.includes('memory') || src.includes('mem')) return <Cpu className="h-5 w-5 text-green-500" />;
  return <AlertTriangle className="h-5 w-5 text-muted-foreground" />;
};

function EventNode({ event }: { event: any }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="relative pl-8 py-4 border-l-2 border-sidebar-accent last:border-transparent group">
      <div className="absolute -left-[11px] top-4 bg-background p-1 rounded-full border-2 border-sidebar-border group-hover:border-primary transition-colors">
        {getEventIcon(event.eventType, event.source)}
      </div>
      
      <div className="bg-sidebar border border-sidebar-border rounded-lg p-4 shadow-sm hover:border-sidebar-accent transition-colors">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold text-primary">{event.source}</span>
            <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold bg-background px-2 py-0.5 rounded">
              {event.eventType}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
            <Clock className="h-3.5 w-3.5" />
            {event.timestamp ? format(new Date(event.timestamp), 'yyyy-MM-dd HH:mm:ss.SSS') : 'Unknown Time'}
          </div>
        </div>
        
        <p className="text-foreground">{event.description}</p>
        
        {event.data && (
          <div className="mt-3">
            <Button 
              variant="ghost" 
              size="sm" 
              className="h-8 px-2 text-xs -ml-2 text-muted-foreground hover:text-foreground"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <ChevronDown className="h-3 w-3 mr-1" /> : <ChevronRight className="h-3 w-3 mr-1" />}
              {expanded ? 'Hide Details' : 'Show Details'}
            </Button>
            
            {expanded && (
              <div className="mt-2 bg-background p-3 rounded border border-border overflow-x-auto">
                <pre className="text-xs font-mono text-muted-foreground">
                  {JSON.stringify(event.data, null, 2)}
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

  const { data: timeline, isLoading } = useGetTimeline(sessionId, {
    query: {
      enabled: !!sessionId,
      queryKey: getGetTimelineQueryKey(sessionId)
    }
  });

  return (
    <AppLayout>
      <div className="p-8 max-w-4xl mx-auto w-full space-y-6">
        <div className="flex items-center gap-4 mb-8">
          <Link href={`/session/${sessionId}`} className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Timeline Reconstruction</h1>
            <p className="text-muted-foreground">Chronological events extracted from plugin analysis.</p>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-8 pl-4">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="flex gap-4">
                <div className="w-8 flex flex-col items-center">
                  <div className="h-6 w-6 rounded-full bg-sidebar-border" />
                  <div className="w-0.5 h-full bg-sidebar-border mt-2" />
                </div>
                <Skeleton className="h-24 w-full bg-sidebar" />
              </div>
            ))}
          </div>
        ) : !timeline || timeline.length === 0 ? (
          <div className="text-center p-12 border border-dashed border-border rounded-lg text-muted-foreground">
            <Clock className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No timeline events available.</p>
            <p className="text-sm mt-1">Run timeline-related plugins (like timeliner) to populate this view.</p>
          </div>
        ) : (
          <div className="ml-4">
            {timeline.map((event, i) => (
              <EventNode key={event.id || i} event={event} />
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}