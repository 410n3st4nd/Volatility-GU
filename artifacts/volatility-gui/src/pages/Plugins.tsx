import { useState, useMemo } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { useListPlugins } from "@workspace/api-client-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Search, BookOpen, Terminal, Network, Database, FileText, Shield, Cpu, AlertTriangle, ServerCog, Apple, MonitorCog, Layers, Users } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { PluginInfo } from "@workspace/api-client-react/src/generated/api.schemas";

export const getCategoryIcon = (category: string) => {
  const cat = category.toLowerCase();
  if (cat.includes('process')) return <Terminal className="h-4 w-4" />;
  if (cat.includes('network')) return <Network className="h-4 w-4" />;
  if (cat.includes('registry')) return <Database className="h-4 w-4" />;
  if (cat.includes('file')) return <FileText className="h-4 w-4" />;
  if (cat.includes('malware') || cat.includes('crypto')) return <Shield className="h-4 w-4 text-destructive" />;
  if (cat.includes('memory') || cat.includes('system')) return <Cpu className="h-4 w-4" />;
  if (cat === 'linux') return <ServerCog className="h-4 w-4 text-orange-400" />;
  if (cat === 'mac') return <Apple className="h-4 w-4 text-blue-400" />;
  if (cat === 'windows') return <MonitorCog className="h-4 w-4 text-sky-400" />;
  if (cat === 'vol3') return <Layers className="h-4 w-4 text-violet-400" />;
  if (cat === 'misc') return <Users className="h-4 w-4" />;
  return <AlertTriangle className="h-4 w-4" />;
};

export default function Plugins() {
  const { data: plugins, isLoading } = useListPlugins();
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const categories = useMemo(() => {
    if (!plugins) return [];
    return Array.from(new Set(plugins.map(p => p.category))).sort();
  }, [plugins]);

  const filteredPlugins = useMemo(() => {
    if (!plugins) return [];
    return plugins.filter(p => {
      const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase()) || 
                            p.description.toLowerCase().includes(search.toLowerCase());
      const matchesCategory = selectedCategory ? p.category === selectedCategory : true;
      return matchesSearch && matchesCategory;
    });
  }, [plugins, search, selectedCategory]);

  return (
    <AppLayout>
      <div className="p-8 max-w-7xl mx-auto w-full space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight mb-2 flex items-center gap-2">
              <BookOpen className="h-8 w-8 text-primary" />
              Plugin Dictionary
            </h1>
            <p className="text-muted-foreground">Reference for all available Volatility2 plugins.</p>
          </div>
          
          <div className="flex items-center gap-4 w-full md:w-auto">
            <div className="relative w-full md:w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search plugins..."
                className="pl-9 bg-sidebar border-sidebar-border"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="flex gap-2 flex-wrap pb-4 border-b border-border">
          <Badge 
            variant={selectedCategory === null ? "default" : "secondary"}
            className="cursor-pointer px-3 py-1"
            onClick={() => setSelectedCategory(null)}
          >
            All
          </Badge>
          {categories.map(category => (
            <Badge 
              key={category}
              variant={selectedCategory === category ? "default" : "secondary"}
              className="cursor-pointer px-3 py-1 flex items-center gap-1.5"
              onClick={() => setSelectedCategory(category)}
            >
              {getCategoryIcon(category)}
              {category}
            </Badge>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {isLoading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <Card key={i} className="bg-sidebar border-sidebar-border">
                <CardHeader>
                  <Skeleton className="h-6 w-1/2 mb-2" />
                  <Skeleton className="h-4 w-3/4" />
                </CardHeader>
                <CardContent className="space-y-2">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-4 w-1/4" />
                </CardContent>
              </Card>
            ))
          ) : filteredPlugins.length === 0 ? (
            <div className="col-span-full py-12 text-center text-muted-foreground">
              No plugins match your search criteria.
            </div>
          ) : (
            filteredPlugins.map((plugin: PluginInfo) => (
              <Card key={plugin.name} className="bg-sidebar border-sidebar-border flex flex-col">
                <CardHeader className="pb-3">
                  <div className="flex justify-between items-start mb-1">
                    <CardTitle className="text-lg font-mono text-primary">{plugin.name}</CardTitle>
                    <Badge variant="outline" className="flex items-center gap-1 text-xs">
                      {getCategoryIcon(plugin.category)}
                      {plugin.category}
                    </Badge>
                  </div>
                  <CardDescription className="line-clamp-2" title={plugin.description}>
                    {plugin.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col justify-end space-y-4">
                  {plugin.parameters && plugin.parameters.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Parameters</div>
                      <div className="text-xs space-y-1">
                        {plugin.parameters.slice(0, 3).map(p => (
                          <div key={p.name} className="grid grid-cols-12 gap-2">
                            <span className="col-span-3 font-mono text-muted-foreground">{p.flag}</span>
                            <span className="col-span-9 truncate text-foreground" title={p.description}>{p.description}</span>
                          </div>
                        ))}
                        {plugin.parameters.length > 3 && (
                          <div className="text-muted-foreground italic mt-1">
                            +{plugin.parameters.length - 3} more parameters
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  
                  <div className="flex flex-wrap gap-1 mt-auto pt-4 border-t border-sidebar-border">
                    {plugin.os && plugin.os.map(os => (
                      <Badge key={os} variant="secondary" className="text-[10px] bg-background">
                        {os}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </AppLayout>
  );
}