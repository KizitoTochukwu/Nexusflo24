import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useNavigate, useParams } from "@/lib/router-compat";
import { ArrowLeft, Save, Play, Pause, FlaskConical, Loader2, AlertTriangle, CheckCircle2, FileEdit, Archive, X, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Activity } from "lucide-react";
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap,
  useNodesState, useEdgesState, addEdge, type Connection, type Edge, type Node, MarkerType,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useWorkspaceId } from "@/hooks/useWorkspaceId";
import { useWorkflow, useUpdateWorkflow, useWorkflowDiagnostics } from "@/hooks/useWorkflows";
import { useLeadFolders } from "@/hooks/useLeadFolders";
import { TRIGGERS, ACTIONS, CONDITIONS, FLOW_NODES, findPaletteItem, type PaletteItem } from "@/lib/workflows/nodeLibrary";
import { validateWorkflow } from "@/lib/workflows/validation";
import type { WorkflowCanvasJSON, NodeData, WorkflowStatus } from "@/lib/workflows/types";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import {
  ENROLLMENT_OBJECTS, TRIGGER_SOURCES,
  configurationStatus, friendlyTriggerLabel, scopeSummary,
} from "@/lib/workflows/triggerCatalog";
import EnrollmentTriggerDrawer from "@/components/workflows/EnrollmentTriggerDrawer";
import AutomationEmailEditor from "@/components/automations/email-editor/AutomationEmailEditor";
import { DEFAULT_TEMPLATE_SETTINGS, type TemplateSettings } from "@/components/automations/email-editor/EmailTemplateSettings";
import DiagnosticsPanel from "@/components/workflows/DiagnosticsPanel";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";

function WorkflowEditorInner() {
  const { workflowId } = useParams<{ workflowId: string }>();
  const workspaceId = useWorkspaceId();
  const navigate = useNavigate();
  const { data: workflow, isLoading } = useWorkflow(workspaceId, workflowId);
  const update = useUpdateWorkflow(workspaceId);

  const [name, setName] = useState("");
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [pendingLeave, setPendingLeave] = useState(false);
  const hydratedRef = useRef(false);

  // Live diagnostics for per-node badges (refreshes every 15s while a workflow is open)
  const { data: diagnostics } = useWorkflowDiagnostics(workflowId);

  useEffect(() => {
    if (!workflow) return;
    setName(workflow.name);
    const c = workflow.canvas_json as WorkflowCanvasJSON;
    setNodes(
      (c.nodes || []).map((n) => ({
        id: n.id,
        type: "default",
        position: n.position,
        data: { ...n.data, _baseLabel: (n.data as any)?.label, label: (n.data as any)?.label } as any,
        style: nodeStyle(n.data.kind),
      }))
    );
    setEdges(
      (c.edges || []).map((e) => ({
        id: e.id, source: e.source, target: e.target,
        ...(e.sourceHandle !== undefined ? { sourceHandle: e.sourceHandle } : {}),
        ...(e.sourceHandle === "yes" ? { label: "YES" } : e.sourceHandle === "no" ? { label: "NO" } : {}),
        animated: true,
        markerEnd: { type: MarkerType.ArrowClosed },
        style: { stroke: e.sourceHandle === "no" ? "hsl(var(--destructive))" : e.sourceHandle === "yes" ? "hsl(var(--accent))" : "hsl(var(--primary))" },
      }))
    );
    setLastSavedAt(workflow.updated_at ? new Date(workflow.updated_at) : null);
    setDirty(false);
    hydratedRef.current = false;
    queueMicrotask(() => { hydratedRef.current = true; });
  }, [workflow, setNodes, setEdges]);

  // Decorate node labels with run badges based on live diagnostics
  useEffect(() => {
    if (!diagnostics?.perNode) return;
    setNodes((nds) =>
      nds.map((n) => {
        const stats = diagnostics.perNode[n.id];
        const baseLabel = (n.data as any)?._baseLabel ?? (n.data as any)?.label ?? "";
        let label = baseLabel;
        if (stats && stats.total > 0) {
          const failedSuffix = stats.failed > 0 ? ` · ${stats.failed} failed` : "";
          label = `${baseLabel}  •  ${stats.total} run${stats.total === 1 ? "" : "s"}${failedSuffix}`;
        }
        return {
          ...n,
          data: { ...(n.data as any), label },
          style: { ...(n.style || {}), ...nodeStyle((n.data as any)?.kind, stats) },
        };
      })
    );
    queueMicrotask(() => { hydratedRef.current = true; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagnostics?.perNode]);

  // Track unsaved changes after hydration
  useEffect(() => {
    if (hydratedRef.current) setDirty(true);
  }, [nodes, edges, name]);

  // Warn before unloading with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const buildCanvas = useCallback((): WorkflowCanvasJSON => ({
    nodes: nodes.map((n) => ({ id: n.id, type: (n.data as any).kind, position: n.position, data: n.data as any })),
    edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle as any })),
  }), [nodes, edges]);

  const liveIssues = useMemo(() => {
    if (!workflow) return [];
    return validateWorkflow(buildCanvas());
  }, [workflow, buildCanvas]);
  const errorCount = liveIssues.filter((i) => i.level === "error").length;
  const warningCount = liveIssues.filter((i) => i.level === "warning").length;

  const onConnect = useCallback(
    (params: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            id: `e-${params.source}-${params.target}-${Date.now()}`,
            animated: true,
            label: params.sourceHandle === "yes" ? "YES" : params.sourceHandle === "no" ? "NO" : undefined,
            markerEnd: { type: MarkerType.ArrowClosed },
            style: { stroke: params.sourceHandle === "no" ? "hsl(var(--destructive))" : "hsl(var(--accent))" },
          },
          eds
        )
      );
    },
    [setEdges]
  );

  const addNodeFromPalette = (item: PaletteItem) => {
    const id = `n-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const data: NodeData = { kind: item.kind, subType: item.subType, label: item.label, config: {} };
    setNodes((nds) => [
      ...nds,
      { id, type: "default", position: { x: 200 + Math.random() * 300, y: 100 + nds.length * 80 },
        data: data as any, style: nodeStyle(item.kind) },
    ]);
    setSelectedId(id);
  };

  const persist = useCallback(async (extraPatch: Record<string, unknown> = {}) => {
    if (!workflow) return false;
    const canvas = buildCanvas();
    await update.mutateAsync({ id: workflow.id, patch: { name: name.trim() || "Untitled workflow", canvas_json: canvas, ...extraPatch } as any });
    setDirty(false);
    setLastSavedAt(new Date());
    return true;
  }, [workflow, buildCanvas, name, update]);

  const handleSaveDraft = async () => {
    if (!workflow) return;
    setSaving(true);
    try {
      // Saving from a non-active state keeps it as draft; from active, we keep it active (just persist canvas).
      await persist(workflow.status === "active" ? {} : { status: "draft" });
      toast({ title: "Draft saved" });
    } catch (err: any) {
      toast({ title: "Could not save", description: err?.message || "Try again.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!workflow) return;
    if (errorCount > 0) {
      toast({
        title: `Cannot publish — ${errorCount} issue${errorCount === 1 ? "" : "s"} to fix`,
        description: liveIssues.find((i) => i.level === "error")?.message,
        variant: "destructive",
      });
      return;
    }
    setPublishing(true);
    try {
      await persist({ status: "active" });
      toast({ title: "Workflow published", description: "It's now live and will enroll matching leads." });
    } catch (err: any) {
      toast({ title: "Publish failed", description: err?.message || "Try again.", variant: "destructive" });
    } finally {
      setPublishing(false);
    }
  };

  const handleStatusChange = async (status: WorkflowStatus) => {
    if (!workflow) return;
    try {
      await update.mutateAsync({ id: workflow.id, patch: { status } });
      const labels: Record<WorkflowStatus, string> = {
        draft: "Workflow reverted to draft",
        active: "Workflow activated",
        paused: "Workflow paused — pending sends will hold",
        archived: "Workflow archived",
      };
      toast({ title: labels[status] });
    } catch (err: any) {
      toast({ title: "Status change failed", description: err?.message || "Try again.", variant: "destructive" });
    }
  };

  const selectedNode = nodes.find((n) => n.id === selectedId) ?? null;

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="flex h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>
      </DashboardLayout>
    );
  }

  const status = workflow?.status as WorkflowStatus | undefined;
  const statusBadgeVariant: "default" | "secondary" | "outline" =
    status === "active" ? "default" : status === "paused" ? "secondary" : "outline";
  const lastSavedLabel = lastSavedAt
    ? `Saved ${lastSavedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
    : "Not saved yet";

  return (
    <DashboardLayout>
      <div className="flex h-[calc(100vh-3.5rem)] flex-col">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b bg-card px-4 py-2">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => {
              if (dirty) { setPendingLeave(true); return; }
              navigate(`/dashboard/${workspaceId}/workflows`);
            }}>
              <ArrowLeft className="mr-1 h-4 w-4" /> Back
            </Button>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-72" />
            <Badge variant={statusBadgeVariant} className="capitalize">{status}</Badge>
            <span className="hidden text-xs text-muted-foreground md:inline">
              {dirty ? <span className="text-amber-600">● Unsaved changes</span> : lastSavedLabel}
            </span>
            {errorCount > 0 && (
              <Badge variant="destructive" className="gap-1">
                <AlertTriangle className="h-3 w-3" /> {errorCount} error{errorCount === 1 ? "" : "s"}
              </Badge>
            )}
            {errorCount === 0 && warningCount > 0 && (
              <Badge variant="outline" className="gap-1 border-amber-500/50 text-amber-700">
                <AlertTriangle className="h-3 w-3" /> {warningCount} warning{warningCount === 1 ? "" : "s"}
              </Badge>
            )}
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant={diagnosticsOpen ? "default" : "outline"} onClick={() => setDiagnosticsOpen((v) => !v)}>
              <Activity className="mr-1 h-4 w-4" /> Diagnostics
            </Button>
            <Button size="sm" variant="outline" onClick={handleSaveDraft} disabled={saving || publishing}>
              {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />}
              Save draft
            </Button>
            {status === "active" ? (
              <>
                <Button size="sm" variant="outline" onClick={() => handleStatusChange("paused")}>
                  <Pause className="mr-1 h-4 w-4" /> Pause
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleStatusChange("draft")}>
                  <FileEdit className="mr-1 h-4 w-4" /> Unpublish
                </Button>
              </>
            ) : status === "paused" ? (
              <>
                <Button size="sm" onClick={() => handleStatusChange("active")} disabled={errorCount > 0}>
                  <Play className="mr-1 h-4 w-4" /> Resume
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleStatusChange("archived")}>
                  <Archive className="mr-1 h-4 w-4" /> Archive
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                onClick={handlePublish}
                disabled={publishing || errorCount > 0}
                title={errorCount > 0 ? "Fix validation errors before publishing" : "Save & activate this workflow"}
              >
                {publishing ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />}
                Publish
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Palette */}
          {paletteOpen ? (
            <aside className="w-60 border-r bg-card flex flex-col">
              <div className="flex items-center justify-between border-b px-3 py-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Steps
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setPaletteOpen(false)}
                  aria-label="Collapse steps panel"
                  title="Collapse steps panel"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </Button>
              </div>
              <ScrollArea className="flex-1">
                <div className="space-y-4 p-3">
                  <PaletteSection title="Triggers" items={TRIGGERS} onAdd={addNodeFromPalette} />
                  <PaletteSection title="Actions" items={ACTIONS} onAdd={addNodeFromPalette} />
                  <PaletteSection title="Logic" items={CONDITIONS} onAdd={addNodeFromPalette} />
                  <PaletteSection title="Flow" items={FLOW_NODES} onAdd={addNodeFromPalette} />
                </div>
              </ScrollArea>
            </aside>
          ) : (
            <div className="flex w-9 flex-col items-center border-r bg-card py-2">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setPaletteOpen(true)}
                aria-label="Expand steps panel"
                title="Expand steps panel"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Canvas */}
          <div className="flex-1 bg-muted/20">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_, n) => setSelectedId(n.id)}
              onPaneClick={() => setSelectedId(null)}
              fitView
            >
              <Background gap={16} />
              <MiniMap pannable zoomable />
              <Controls />
            </ReactFlow>
          </div>

          {/* Inspector */}
          {inspectorOpen ? (
            <aside className="w-[880px] max-w-[60vw] border-l bg-card flex flex-col">
              <div className="flex items-center justify-between border-b px-3 py-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {selectedNode ? "Node settings" : "Workflow settings"}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setInspectorOpen(false)}
                  aria-label="Collapse settings panel"
                  title="Collapse settings panel"
                >
                  <PanelRightClose className="h-4 w-4" />
                </Button>
              </div>
              <ScrollArea className="flex-1">
                <div className="p-4">
                  {selectedNode ? (
                    <NodeInspector
                      node={selectedNode}
                      workspaceId={workspaceId}
                      onClose={() => setSelectedId(null)}
                      onChange={(data) => {
                        setNodes((nds) => nds.map((n) => (n.id === selectedNode.id ? { ...n, data } : n)));
                      }}
                      onDelete={() => {
                        setNodes((nds) => nds.filter((n) => n.id !== selectedNode.id));
                        setEdges((eds) => eds.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
                        setSelectedId(null);
                      }}
                    />
                  ) : (
                    <WorkflowSettings
                      workflow={workflow}
                      onUpdate={async (patch) => {
                        if (!workflow) return;
                        await update.mutateAsync({ id: workflow.id, patch });
                      }}
                    />
                  )}
                </div>
              </ScrollArea>
            </aside>
          ) : (
            <div className="flex w-9 flex-col items-center border-l bg-card py-2">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setInspectorOpen(true)}
                aria-label="Expand settings panel"
                title="Expand settings panel"
              >
                <PanelRightOpen className="h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Diagnostics slide-over */}
          {diagnosticsOpen && workflow && (
            <aside className="w-[420px] border-l shrink-0">
              <DiagnosticsPanel
                workflowId={workflow.id}
                workspaceId={workspaceId}
                workflowStatus={workflow.status}
                canvas={buildCanvas()}
                onClose={() => setDiagnosticsOpen(false)}
              />
            </aside>
          )}
        </div>
      </div>

      <AlertDialog open={pendingLeave} onOpenChange={setPendingLeave}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/10">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
              </div>
              <div className="flex-1">
                <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
              </div>
            </div>
            <AlertDialogDescription className="pt-2">
              You have unsaved changes to this workflow. If you leave now, your edits will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay on page</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={async () => {
                setPendingLeave(false);
                await handleSaveDraft();
                navigate(`/dashboard/${workspaceId}/workflows`);
              }}
              disabled={saving}
            >
              {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</> : <><Save className="mr-2 h-4 w-4" /> Save & leave</>}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setPendingLeave(false);
                navigate(`/dashboard/${workspaceId}/workflows`);
              }}
            >
              Discard changes
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}

function nodeStyle(kind: string, stats?: { failed: number; total: number }): React.CSSProperties {
  const base: React.CSSProperties = {
    border: "1px solid hsl(var(--border))",
    borderRadius: "8px",
    padding: "10px 14px",
    fontSize: "13px",
    fontWeight: 500,
    minWidth: "180px",
  };
  // Failure halo overrides border color
  if (stats && stats.failed > 0) {
    base.border = "2px solid hsl(var(--destructive))";
    base.boxShadow = "0 0 0 3px hsl(var(--destructive) / 0.15)";
  }
  if (kind === "trigger") return { ...base, background: "hsl(var(--accent))", color: "hsl(var(--accent-foreground))", borderColor: stats?.failed ? "hsl(var(--destructive))" : "hsl(var(--accent))" };
  if (kind === "condition") return { ...base, background: "hsl(var(--card))", borderColor: stats?.failed ? "hsl(var(--destructive))" : "hsl(var(--primary))", color: "hsl(var(--primary))" };
  if (kind === "delay") return { ...base, background: "hsl(var(--muted))", color: "hsl(var(--foreground))" };
  if (kind === "goal") return { ...base, background: "hsl(142 76% 36%)", color: "white", borderColor: stats?.failed ? "hsl(var(--destructive))" : "hsl(142 76% 36%)" };
  return { ...base, background: "hsl(var(--card))", color: "hsl(var(--foreground))" };
}

function PaletteSection({ title, items, onAdd }: { title: string; items: PaletteItem[]; onAdd: (i: PaletteItem) => void }) {
  return (
    <div>
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h4>
      <div className="space-y-1">
        {items.map((it) => (
          <button
            key={it.subType}
            onClick={() => onAdd(it)}
            className="flex w-full items-start gap-2 rounded-md border bg-background p-2 text-left text-xs transition-colors hover:border-accent hover:bg-accent/5"
          >
            <it.icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium text-foreground">{it.label}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function NodeInspector({ node, workspaceId, onChange, onDelete, onClose }: { node: Node; workspaceId: string; onChange: (d: any) => void; onDelete: () => void; onClose: () => void }) {
  const data = node.data as unknown as NodeData;
  const palette = findPaletteItem(data.subType || "");
  const { data: folders = [] } = useLeadFolders(workspaceId);
  const updateConfig = (key: string, value: any) => {
    onChange({ ...data, config: { ...(data.config || {}), [key]: value } });
  };
  const updateLabel = (label: string) => onChange({ ...data, label });

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        <Button
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Close inspector"
          className="h-8 w-8 shrink-0 -ml-1"
        >
          <X className="h-4 w-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <Badge variant="outline" className="mb-2 capitalize">{data.kind}</Badge>
          <h3 className="text-base font-semibold">{palette?.label || data.label}</h3>
          <p className="text-xs text-muted-foreground">{palette?.description}</p>
        </div>
      </div>

      <div>
        <label className="text-xs font-medium text-muted-foreground">Label</label>
        <Input value={(data.label as string) || ""} onChange={(e) => updateLabel(e.target.value)} className="mt-1" />
      </div>

      {(data.subType === "lead_added_to_folder" || data.subType === "move_to_folder") && (
        <div>
          <label className="text-xs font-medium text-muted-foreground">Folder</label>
          <select
            value={(data.config?.["folder_id"] as string) || ""}
            onChange={(e) => updateConfig("folder_id", e.target.value)}
            className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm"
          >
            <option value="">Select a folder…</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
          {!data.config?.["folder_id"] && (
            <p className="mt-1 text-[11px] text-destructive">Pick a folder for this {data.kind === "trigger" ? "trigger" : "action"} to work.</p>
          )}
        </div>
      )}

      {/* Email config — full block editor (HubSpot-style) */}
      {data.subType === "send_email" && (
        <div className="rounded-md border bg-background p-2">
          <AutomationEmailEditor
            isEmail
            subject={(data.config?.["subject"] as string) || ""}
            message={(data.config?.["body"] as string) || ""}
            onSubjectChange={(v) => updateConfig("subject", v)}
            onMessageChange={(v) => updateConfig("body", v)}
            templateSettings={(data.config?.["templateSettings"] as TemplateSettings) || DEFAULT_TEMPLATE_SETTINGS}
            onTemplateSettingsChange={(s) => updateConfig("templateSettings", s)}
          />
        </div>
      )}

      {(data.subType === "send_sms" || data.subType === "send_whatsapp") && (
        <div className="rounded-md border bg-background p-2">
          <AutomationEmailEditor
            isEmail={false}
            channel={data.subType === "send_whatsapp" ? "whatsapp" : "sms"}
            subject=""
            message={(data.config?.["message"] as string) || ""}
            onSubjectChange={() => {}}
            onMessageChange={(v) => updateConfig("message", v)}
          />
        </div>
      )}

      {data.subType === "wait_delay" && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Duration</label>
            <Input type="number" value={(data.config?.["duration"] as number) || 1} onChange={(e) => updateConfig("duration", Number(e.target.value))} className="mt-1" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Unit</label>
            <select
              value={(data.config?.["unit"] as string) || "days"}
              onChange={(e) => updateConfig("unit", e.target.value)}
              className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm"
            >
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
              <option value="days">Days</option>
              <option value="weeks">Weeks</option>
            </select>
          </div>
        </div>
      )}

      {(data.subType === "add_tag" || data.subType === "remove_tag") && (
        <div>
          <label className="text-xs font-medium text-muted-foreground">Tag</label>
          <Input value={(data.config?.["tag"] as string) || ""} onChange={(e) => updateConfig("tag", e.target.value)} className="mt-1" />
        </div>
      )}

      {(data.subType === "increase_score" || data.subType === "decrease_score") && (
        <div>
          <label className="text-xs font-medium text-muted-foreground">Score change</label>
          <Input type="number" value={(data.config?.["delta"] as number) || 10} onChange={(e) => updateConfig("delta", Number(e.target.value))} className="mt-1" />
        </div>
      )}

      {data.subType === "if_has_tag" || data.subType === "if_not_has_tag" ? (
        <div>
          <label className="text-xs font-medium text-muted-foreground">Tag to check</label>
          <Input value={(data.config?.["tag"] as string) || ""} onChange={(e) => updateConfig("tag", e.target.value)} className="mt-1" />
        </div>
      ) : null}

      {(data.subType === "if_score_gt" || data.subType === "if_score_lt") && (
        <div>
          <label className="text-xs font-medium text-muted-foreground">Score value</label>
          <Input type="number" value={(data.config?.["value"] as number) || 50} onChange={(e) => updateConfig("value", Number(e.target.value))} className="mt-1" />
        </div>
      )}

      {(data.subType === "if_source_equals" || data.subType === "if_status_equals") && (
        <div>
          <label className="text-xs font-medium text-muted-foreground">Equals</label>
          <Input value={(data.config?.["value"] as string) || ""} onChange={(e) => updateConfig("value", e.target.value)} className="mt-1" />
        </div>
      )}

      {data.subType === "if_no_activity" && (
        <div>
          <label className="text-xs font-medium text-muted-foreground">Days inactive</label>
          <Input type="number" value={(data.config?.["days"] as number) || 7} onChange={(e) => updateConfig("days", Number(e.target.value))} className="mt-1" />
        </div>
      )}

      {data.subType === "webhook" && (
        <div>
          <label className="text-xs font-medium text-muted-foreground">Webhook URL</label>
          <Input value={(data.config?.["url"] as string) || ""} onChange={(e) => updateConfig("url", e.target.value)} className="mt-1" placeholder="https://..." />
        </div>
      )}

      {data.kind === "condition" && (
        <Card className="bg-accent/5 p-3 text-xs text-muted-foreground">
          Connect this node's <strong className="text-accent">YES</strong> handle for the matched path
          and <strong className="text-destructive">NO</strong> for the negative path.
        </Card>
      )}

      <Button variant="destructive" size="sm" onClick={onDelete} className="w-full">
        Delete node
      </Button>
    </div>
  );
}

function WorkflowSettings({ workflow, onUpdate }: { workflow: any; onUpdate: (p: any) => Promise<void> }) {
  const workspaceId = workflow?.workspace_id;
  const { data: folders = [] } = useLeadFolders(workspaceId || "");
  const [description, setDescription] = useState<string>(workflow?.description || "");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  if (!workflow) return null;
  const issues = validateWorkflow(workflow.canvas_json);
  const enrollmentObject = (workflow.enrollment_object_type || "lead") as any;
  const status = configurationStatus(workflow);
  const friendly = friendlyTriggerLabel(workflow.trigger_source, workflow.trigger_event);
  const scope = scopeSummary(workflow);

  const runTest = async () => {
    setTesting(true);
    try {
      const { data, error } = await supabase.functions.invoke("test-workflow-trigger", {
        body: {
          workflow_id: workflow.id,
          trigger_source: workflow.trigger_source,
          trigger_event: workflow.trigger_event,
          trigger_config: workflow.trigger_config || {},
          filter_groups: workflow.filter_groups || [],
        },
      });
      if (error) throw error;
      toast({
        title: data?.passed ? "Test passed" : "Test ran — filters did not pass",
        description: data?.sample_payload ? "See details in the trigger drawer." : undefined,
      });
    } catch (e: any) {
      toast({ title: "Test failed", description: e?.message || "Try again", variant: "destructive" });
    } finally {
      setTesting(false);
    }
  };

  const statusPill =
    status === "configured"
      ? <Badge className="bg-green-600 hover:bg-green-600">Configured</Badge>
      : status === "error"
        ? <Badge variant="destructive">Error</Badge>
        : <Badge variant="outline" className="border-amber-500/60 text-amber-700">Incomplete</Badge>;

  return (
    <div className="space-y-5">
      <h3 className="text-base font-semibold text-primary">Workflow details</h3>

      {/* Description */}
      <div>
        <label className="text-xs font-medium text-muted-foreground">Description</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={async () => {
            if (description !== workflow.description) await onUpdate({ description });
          }}
          rows={2}
          className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
          placeholder="What does this workflow do?"
        />
      </div>

      {/* Enrollment object */}
      <div>
        <label className="text-xs font-medium text-muted-foreground">Enrollment object</label>
        <select
          value={enrollmentObject}
          onChange={async (e) => await onUpdate({ enrollment_object_type: e.target.value })}
          className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
        >
          {ENROLLMENT_OBJECTS.map((o) => (
            <option key={o.key} value={o.key}>{o.label}</option>
          ))}
        </select>
        <p className="mt-1 text-[11px] text-muted-foreground">Controls which records can enter this workflow.</p>
      </div>

      {/* Folder */}
      <div>
        <label className="text-xs font-medium text-muted-foreground">Folder</label>
        <select
          value={workflow.folder_id || ""}
          onChange={async (e) => await onUpdate({ folder_id: e.target.value || null })}
          className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
        >
          <option value="">Unfiled</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
      </div>

      {/* Enrollment trigger card */}
      <div className="rounded-md border p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold uppercase tracking-wide text-primary">Enrollment trigger</div>
          {statusPill}
        </div>
        <div>
          <div className="text-sm font-medium">{friendly}</div>
          <div className="text-xs text-muted-foreground">
            {ENROLLMENT_OBJECTS.find((o) => o.key === enrollmentObject)?.label} ·{" "}
            {workflow.trigger_source ? (TRIGGER_SOURCES.find((s) => s.key === workflow.trigger_source)?.label ?? workflow.trigger_source) : "No source"}
          </div>
          {scope && <div className="mt-1 text-[11px] text-muted-foreground">{scope}</div>}
          <div className="mt-1 text-[11px] text-muted-foreground">
            Re-enrollment: {workflow.reenrollment_config?.mode || "never"}
          </div>
          {workflow.trigger_summary && (
            <p className="mt-2 text-xs italic text-foreground/80">"{workflow.trigger_summary}"</p>
          )}
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="flex-1" onClick={() => setDrawerOpen(true)}>
            Edit trigger
          </Button>
          <Button size="sm" variant="ghost" onClick={runTest} disabled={testing || !workflow.trigger_event}>
            {testing ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="mr-1 h-3.5 w-3.5" />}
            Test
          </Button>
        </div>
      </div>

      {/* Suppression tags */}
      <div className="rounded-md border p-3 space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-primary">Suppression tags</div>
        <p className="text-[11px] text-muted-foreground">
          Leads with any of these tags will be skipped when this workflow tries to enroll them.
        </p>
        <Input
          defaultValue={(workflow.suppression_config?.tags || []).join(", ")}
          placeholder="e.g. unsubscribed, do-not-contact"
          onBlur={async (e) => {
            const tags = e.target.value
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
            const current = workflow.suppression_config || { tags: [], lifecycleStages: [], smartListIds: [] };
            const next = { ...current, tags };
            if (JSON.stringify(current.tags || []) !== JSON.stringify(tags)) {
              await onUpdate({ suppression_config: next });
              toast({ title: "Suppression tags saved" });
            }
          }}
        />
      </div>


      {/* Validation card */}
      <div className="rounded-md border p-3">
        <div className="mb-2 flex items-center gap-2">
          {issues.filter(i => i.level === "error").length === 0
            ? <><CheckCircle2 className="h-4 w-4 text-accent" /><span className="text-sm font-medium">Ready to publish</span></>
            : <><AlertTriangle className="h-4 w-4 text-destructive" /><span className="text-sm font-medium">Fix before publishing</span></>}
        </div>
        {issues.length === 0 ? (
          <p className="text-xs text-muted-foreground">No issues found.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {issues.map((i, idx) => (
              <li key={idx} className={i.level === "error" ? "text-destructive" : "text-amber-600"}>• {i.message}</li>
            ))}
          </ul>
        )}
      </div>

      <EnrollmentTriggerDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        workflow={workflow}
        enrollmentObject={enrollmentObject}
        onSave={async (patch) => {
          await onUpdate(patch);
        }}
      />
    </div>
  );
}

export default function WorkflowEditor() {
  return (
    <ReactFlowProvider>
      <WorkflowEditorInner />
    </ReactFlowProvider>
  );
}
