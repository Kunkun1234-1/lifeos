"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Code2,
  Command,
  FilePlus,
  FolderPlus,
  MoreHorizontal,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Trash2,
} from "lucide-react";
import { useNoteAutosave } from "./use-note-autosave";
import { useCompanionStore } from "@/stores/companion";
import { SidebarResize } from "./sidebar-resize";
import { PageTree } from "./page-tree";
import { useNoteScrollPosition } from "./use-note-scroll-position";
import { TrashPanel } from "./trash-panel";
import {
  CommandPalette,
  type CommandAction,
  RightSidebar,
  type RightPanelView,
  WorkspaceStatusBar,
} from "./workspace-chrome";
import {
  useNotesTree,
  useNotesTrash,
  useNote,
  noteQueryOptions,
  useCreateNote,
  useMoveNote,
  useDeleteNote,
  useGoals,
  useProjects,
} from "@/hooks/queries";
import { countNoteDescendants } from "@/lib/notes";
import type { NoteDTO, NoteTreeNodeDTO } from "@/lib/types";
import styles from "./notes-workspace.module.css";

const loadPageEditor = () => import("./page-editor").then((module) => module.PageEditor);

const PageEditor = dynamic(
  loadPageEditor,
  {
    ssr: false,
    loading: () => <div className={styles.editorLoading}>正在打开编辑器…</div>,
  },
);

type NotesWorkspaceProps = {
  initialId?: string | null;
  initialTrash?: boolean;
};

const EMPTY_NOTE_NODES: NoteTreeNodeDTO[] = [];
const LAST_NOTE_KEY = "lifeos-notes-last-id";

function readLastNoteId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const id = localStorage.getItem(LAST_NOTE_KEY)?.trim();
    return id || null;
  } catch {
    return null;
  }
}

function writeLastNoteId(id: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (id) localStorage.setItem(LAST_NOTE_KEY, id);
    else localStorage.removeItem(LAST_NOTE_KEY);
  } catch {
    /* Storage optional. */
  }
}

function valuesMatch(current: unknown, next: unknown) {
  if (Array.isArray(current) && Array.isArray(next)) {
    return current.length === next.length && current.every((value, index) => value === next[index]);
  }
  return Object.is(current, next);
}

function buildBreadcrumbs(nodes: NoteTreeNodeDTO[], selectedId: string | null) {
  if (!selectedId) return [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const crumbs: NoteTreeNodeDTO[] = [];
  const seen = new Set<string>();
  let cursor = byId.get(selectedId);

  while (cursor && !seen.has(cursor.id)) {
    crumbs.unshift(cursor);
    seen.add(cursor.id);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }

  return crumbs;
}

function EditorPaneHeader({
  breadcrumbs,
  reading,
  source,
  onSourceChange,
  onSelect,
  leftCollapsed,
  rightCollapsed,
  onReadingChange,
  onToggleLeft,
  onToggleRight,
  onOpenCommands,
  onDelete,
  deleting,
}: {
  breadcrumbs: NoteTreeNodeDTO[];
  reading: boolean;
  source: boolean;
  onSourceChange: () => void;
  onSelect: (id: string) => void;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  onReadingChange: (reading: boolean) => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenCommands: () => void;
  onDelete?: () => void;
  deleting: boolean;
}) {
  return (
    <div className={styles.editorPaneHeader}>
      <div className={styles.breadcrumbs} title={breadcrumbs.map((item) => item.title).join(" / ")}>
        {breadcrumbs.map((item, index) => (
          <span key={item.id}>
            {index > 0 ? <i>/</i> : null}
            <button type="button" onClick={() => onSelect(item.id)}>{item.title || (item.kind === "folder" ? "未命名文件夹" : "未命名页面")}</button>
          </span>
        ))}
      </div>
      <div className={styles.editorModes}>
        <button type="button" className={styles.askCat} title="问猫猫" aria-label="在知识库问猫猫"
          onClick={() => useCompanionStore.getState().setChatOpen(true)}>
          <MessageCircle size={16} /><span>问猫猫</span>
        </button>
        {onDelete ? (
          <button type="button" title="移入垃圾桶" aria-label="移入垃圾桶" disabled={deleting} onClick={onDelete}>
            <Trash2 size={16} />
          </button>
        ) : null}
        <button
          type="button"
          title={leftCollapsed ? "展开文件树" : "折叠文件树"}
          onClick={onToggleLeft}
        >
          {leftCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
        <button type="button" title={source ? "切换到可视化编辑" : "切换到 Markdown 源码"} aria-label="Markdown 源码" aria-pressed={source && !reading} className={source && !reading ? styles.editorModeActive : undefined} onClick={onSourceChange}><Code2 size={16} /></button>
        <button
          type="button"
          className={reading ? styles.editorModeActive : undefined}
          title={reading ? "切换到编辑视图" : "切换到阅读视图"}
          onClick={() => onReadingChange(!reading)}
        >
          <BookOpen size={16} />
        </button>
        <button
          type="button"
          title={rightCollapsed ? "展开侧边信息" : "折叠侧边信息"}
          onClick={onToggleRight}
        >
          {rightCollapsed ? <PanelRightOpen size={16} /> : <PanelRightClose size={16} />}
        </button>
        <button type="button" title="命令面板" aria-label="命令面板" onClick={onOpenCommands}>
          <MoreHorizontal size={17} />
        </button>
      </div>
    </div>
  );
}

export function NotesWorkspace({ initialId = null, initialTrash = false }: NotesWorkspaceProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showArchived, setShowArchived] = useState(false);
  const [showTrash, setShowTrash] = useState(initialTrash);
  const [selectedId, setSelectedId] = useState<string | null>(initialId);
  const [recentTabs, setRecentTabs] = useState<string[]>(initialId ? [initialId] : []);
  const [draft, setDraft] = useState<NoteDTO | null>(null);
  const { queue: saveQueue, enqueue, flush: flushSave, restore, saving, dirty, error: saveError } = useNoteAutosave();
  const [transitioning, setTransitioning] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [rightView, setRightView] = useState<RightPanelView>("links");
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(true);
  const [reading, setReading] = useState(false);
  const [source, setSource] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState(260);
  const [rightWidth, setRightWidth] = useState(260);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const transitioningRef = useRef(false);
  const autoOpenedRef = useRef(false);

  const archived = showArchived ? ("1" as const) : ("0" as const);
  const { data: treeData, isLoading: treeLoading, error: treeError, refetch: reloadTree } = useNotesTree(archived);
  const { data: trashedNotes } = useNotesTrash({ enabled: showTrash });
  const { data: note, error: noteError, refetch: reloadNote } = useNote(selectedId);
  const loadProperties = Boolean(selectedId) && !showTrash && !rightCollapsed && rightView === "properties";
  const { data: goals } = useGoals({ enabled: loadProperties });
  const { data: projects } = useProjects(undefined, { enabled: loadProperties });

  useEffect(() => {
    if (initialId || initialTrash || showTrash || showArchived) return;
    // Fetch only the last-opened document alongside the directory request.
    // The returned tree still decides whether the document may reopen.
    const last = readLastNoteId();
    if (last) void queryClient.prefetchQuery(noteQueryOptions(last));
  }, [initialId, initialTrash, queryClient, showArchived, showTrash]);

  useEffect(() => {
    // Download the editor bundle while the tree or document is loading.
    if (!initialTrash && !showTrash && (initialId || treeLoading || treeData?.nodes.length)) {
      void loadPageEditor().catch(() => { /* The lazy editor retains its normal error handling. */ });
    }
  }, [initialId, initialTrash, showTrash, treeLoading, treeData?.nodes.length]);

  const createNote = useCreateNote();
  const moveNote = useMoveNote();
  const deleteNote = useDeleteNote();

  const forest = treeData?.forest ?? EMPTY_NOTE_NODES;
  const flatNodes = treeData?.nodes ?? EMPTY_NOTE_NODES;
  const breadcrumbs = useMemo(
    () => buildBreadcrumbs(flatNodes, selectedId),
    [flatNodes, selectedId],
  );
  const registerRecent = useCallback((id: string) => {
    setRecentTabs((previous) => [id, ...previous.filter((item) => item !== id)]);
  }, []);

  useEffect(() => {
    setSelectedId(initialId);
    setShowTrash(initialTrash);
    if (initialId) {
      registerRecent(initialId);
      writeLastNoteId(initialId);
      autoOpenedRef.current = true;
    } else if (!initialTrash) {
      autoOpenedRef.current = false;
    }
    void flushSave();
  }, [initialId, initialTrash, registerRecent, flushSave]);

  useEffect(() => {
    if (initialId || initialTrash || showTrash || selectedId || treeLoading || autoOpenedRef.current) {
      return;
    }
    if (!flatNodes.length) return;
    const savedId = readLastNoteId();
    const target =
      (savedId ? flatNodes.find((node) => node.id === savedId) : null) ??
      flatNodes.find((node) => node.kind !== "folder") ??
      flatNodes[0];
    if (!target) return;
    autoOpenedRef.current = true;
    registerRecent(target.id);
    writeLastNoteId(target.id);
    setSelectedId(target.id);
    router.replace(`/notes/${target.id}`, { scroll: false });
  }, [initialId, initialTrash, showTrash, selectedId, treeLoading, flatNodes, registerRecent, router]);

  useEffect(() => {
    if (note && note.id === selectedId) {
      restore(note.id);
      setDraft({ ...note, ...saveQueue.patchFor(note.id) });
    } else {
      setDraft(null);
    }
  }, [note, selectedId, restore, saveQueue]);

  useEffect(() => {
    try {
      const prefs = JSON.parse(localStorage.getItem("lifeos-notes-layout") ?? "null");
      if (prefs) {
        if (typeof prefs.leftWidth === "number") setLeftWidth(Math.max(220, Math.min(400, prefs.leftWidth)));
        if (typeof prefs.rightWidth === "number") setRightWidth(Math.max(220, Math.min(400, prefs.rightWidth)));
        setLeftCollapsed(Boolean(prefs.leftCollapsed));
        setRightCollapsed(Boolean(prefs.rightCollapsed));
        setSource(Boolean(prefs.source));
      }
    } catch { /* Default layout. */ }
    if (window.innerWidth <= 820) { setLeftCollapsed(true); setRightCollapsed(true); }
    setPreferencesLoaded(true);
  }, []);

  useEffect(() => {
    if (!preferencesLoaded) return;
    try { localStorage.setItem("lifeos-notes-layout", JSON.stringify({ leftWidth, rightWidth, leftCollapsed, rightCollapsed, source })); } catch { /* Layout remains usable. */ }
  }, [leftWidth, rightWidth, leftCollapsed, rightCollapsed, source, preferencesLoaded]);

  const toggleLeft = useCallback(() => {
    setLeftCollapsed((value) => !value);
    if (window.innerWidth <= 820) setRightCollapsed(true);
  }, []);
  const toggleRight = useCallback(() => {
    setRightCollapsed((value) => !value);
    if (window.innerWidth <= 820) setLeftCollapsed(true);
  }, []);

  const selectPage = useCallback(async (id: string) => {
    if (id === selectedId) { if (window.innerWidth <= 820) setLeftCollapsed(true); return; }
    if (transitioningRef.current) return;
    transitioningRef.current = true;
    setTransitioning(true);
    // Start the read now; navigation still waits for pending edits to save.
    void queryClient.prefetchQuery(noteQueryOptions(id));
    try {
      if (!(await flushSave())) return;
      registerRecent(id);
      writeLastNoteId(id);
      setShowTrash(false);
      setSelectedId(id);
      setDraft(null);
      if (window.innerWidth <= 820) setLeftCollapsed(true);
      router.push(`/notes/${id}`, { scroll: false });
    } finally {
      transitioningRef.current = false;
      setTransitioning(false);
    }
  }, [flushSave, queryClient, registerRecent, router, selectedId]);

  const handleCreate = useCallback(
    async (parentId: string | null, kind: "note" | "folder" = "note") => {
      if (createNote.isPending || transitioningRef.current) return;
      setCreateError(null);
      try {
        const isFolder = kind === "folder";
        const res = await createNote.mutateAsync({
          title: isFolder ? "未命名文件夹" : "未命名页面",
          body: "",
          parentId,
          kind,
          icon: isFolder ? "📁" : null,
        });
        selectPage(res.note.id);
      } catch (err) {
        const message = err instanceof Error ? err.message : "创建失败";
        setCreateError(message);
        alert(message);
      }
    },
    [createNote, selectPage],
  );

  const handleMove = async (id: string, parentId: string | null, position: number) => {
    if (transitioningRef.current) return;
    try {
      await moveNote.mutateAsync({ id, parentId, position });
    } catch (err) {
      alert(err instanceof Error ? err.message : "移动失败");
    }
  };

  const handleDelete = async (id?: string) => {
    const target = id ? flatNodes.find((node) => node.id === id) : draft;
    if (!target || deleteNote.isPending || (!id && showTrash) || transitioningRef.current) return;
    const descendants = countNoteDescendants(flatNodes, target.id);
    const message =
      descendants > 0
        ? `将「${target.title}」及其 ${descendants} 个子项移入垃圾桶？之后可以从垃圾桶恢复。`
        : `将「${target.title}」移入垃圾桶？之后可以从垃圾桶恢复。`;
    if (!window.confirm(message)) return;
    transitioningRef.current = true;
    setTransitioning(true);
    try {
      if ((await flushSave()) === false) return;
      const result = await deleteNote.mutateAsync(target.id);
      const deletedIds = new Set(result.deletedIds);
      if (selectedId && deletedIds.has(selectedId)) {
        setDraft(null);
        const next = flatNodes.find((node) => !deletedIds.has(node.id));
        transitioningRef.current = false;
        if (next) selectPage(next.id);
        else {
          writeLastNoteId(null);
          setSelectedId(null);
          router.replace("/notes", { scroll: false });
        }
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "删除失败");
    } finally {
      transitioningRef.current = false;
      setTransitioning(false);
    }
  };

  const openTrash = useCallback(async () => {
    if (transitioningRef.current) return;
    transitioningRef.current = true;
    setTransitioning(true);
    try {
      if ((await flushSave()) === false) return;
      setShowTrash(true);
      setSelectedId(null);
      setDraft(null);
      setRightCollapsed(true);
      if (window.innerWidth < 820) setLeftCollapsed(true);
      router.replace("/notes/trash", { scroll: false });
    } catch (err) {
      alert(err instanceof Error ? err.message : "保存失败");
    } finally {
      transitioningRef.current = false;
      setTransitioning(false);
    }
  }, [flushSave, router]);

  const leaveTrash = () => {
    setShowTrash(false);
    router.push("/notes", { scroll: false });
  };

  const patchDraft = (patch: Partial<NoteDTO> & Record<string, unknown>) => {
    if (!draft || transitioningRef.current) return;
    const changedPatch = Object.fromEntries(
      Object.entries(patch).filter(
        ([key, value]) => !valuesMatch((draft as unknown as Record<string, unknown>)[key], value),
      ),
    );
    if (Object.keys(changedPatch).length === 0) return;

    setDraft((previous) => (previous ? { ...previous, ...changedPatch } : previous));
    const apiPatch: Record<string, unknown> = { ...changedPatch };
    delete apiPatch.id;
    delete apiPatch.createdAt;
    delete apiPatch.updatedAt;
    delete apiPatch.area;
    delete apiPatch.project;
    delete apiPatch.goal;
    enqueue(draft.id, apiPatch);
  };

  const showGraph = useCallback(() => {
    setRightView("graph");
    setRightCollapsed(false);
  }, []);

  const toggleArchived = useCallback(async () => {
    if (transitioningRef.current) return;
    transitioningRef.current = true;
    setTransitioning(true);
    try {
      if (!(await flushSave())) return;
      setShowArchived((value) => !value);
      setShowTrash(false);
      setSelectedId(null);
      setDraft(null);
      router.push("/notes", { scroll: false });
    } finally { transitioningRef.current = false; setTransitioning(false); }
  }, [flushSave, router]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      if (event.key === "Escape") {
        setQuickOpen(false); setCommandOpen(false);
        if (window.innerWidth <= 820) { setLeftCollapsed(true); setRightCollapsed(true); }
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "p") { event.preventDefault(); setCommandOpen(true); setQuickOpen(false); }
      if (key === "o") { event.preventDefault(); setQuickOpen(true); setCommandOpen(false); }
      if (key === "s") { event.preventDefault(); void flushSave(); }
      if (key === "b" && event.shiftKey) { event.preventDefault(); toggleLeft(); }
      if (key === "e") { event.preventDefault(); setReading((value) => !value); }
      if (key === "n") { event.preventDefault(); void handleCreate(null); }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [flushSave, handleCreate, toggleLeft]);

  const quickActions = useMemo<CommandAction[]>(() => {
    const recent = recentTabs;
    return [...flatNodes].sort((a, b) => {
      const rank = (id: string) => recent.includes(id) ? recent.indexOf(id) : recent.length;
      return rank(a.id) - rank(b.id) || b.updatedAt.localeCompare(a.updatedAt);
    }).map((node) => {
      const path = buildBreadcrumbs(flatNodes, node.id).slice(0, -1).map((item) => item.title).join(" / ") || "知识库";
      return {
        id: node.id,
        label: node.title || (node.kind === "folder" ? "未命名文件夹" : "未命名页面"),
        detail: node.kind === "folder" ? `${path} · 文件夹` : path,
        run: () => void selectPage(node.id),
      };
    });
  }, [flatNodes, recentTabs, selectPage]);

  const commands = useMemo<CommandAction[]>(
    () => [
      { id: "quick", label: "快速切换笔记", shortcut: "⌘ O", run: () => setQuickOpen(true) },
      { id: "save", label: "立即保存", shortcut: "⌘ S", run: () => void flushSave() },
      { id: "source", label: source ? "切换到可视化编辑" : "切换到 Markdown 源码", run: () => { setSource((value) => !value); setReading(false); } },

      {
        id: "trash",
        label: "打开垃圾桶",
        detail: "恢复或彻底删除页面和文件夹",
        run: () => void openTrash(),
      },
      {
        id: "new-note",
        label: "新建页面",
        detail: "在知识库根目录创建 Markdown 页面",
        shortcut: "⌘ N",
        run: () => void handleCreate(null, "note"),
      },
      {
        id: "new-folder",
        label: "新建文件夹",
        detail: "在知识库根目录创建文件夹",
        run: () => void handleCreate(null, "folder"),
      },
      {
        id: "toggle-left",
        label: leftCollapsed ? "展开左侧栏" : "折叠左侧栏",
        shortcut: "⌘ ⇧ B",
        run: toggleLeft,
      },
      {
        id: "toggle-right",
        label: rightCollapsed ? "展开右侧栏" : "折叠右侧栏",
        run: toggleRight,
      },
      {
        id: "reading-mode",
        label: reading ? "切换到编辑视图" : "切换到阅读视图",
        run: () => setReading((value) => !value),
      },
      {
        id: "graph",
        label: "打开本地关系图",
        run: showGraph,
      },
      {
        id: "archive",
        label: showArchived ? "查看活动页面" : "查看归档页面",
        run: () => void toggleArchived(),
      },
    ],
    [handleCreate, leftCollapsed, reading, rightCollapsed, showArchived, showGraph, openTrash, source, flushSave, toggleLeft, toggleRight, toggleArchived],
  );

  const empty = !treeLoading && !treeError && !selectedId && flatNodes.length === 0;
  const activeDocumentId = !showTrash && !empty && draft?.id === selectedId ? draft.id : null;
  const { paneRef, onEditorReady } = useNoteScrollPosition(activeDocumentId);
  const workspaceClassName = [
    styles.workspace,
    leftCollapsed ? styles.leftCollapsed : "",
    rightCollapsed ? styles.rightCollapsed : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={styles.page} data-obsidian-workspace>
      <div className={workspaceClassName} style={{ "--notes-left-width": `${leftWidth}px`, "--notes-right-width": `${rightWidth}px` } as CSSProperties}>
        {(!leftCollapsed || !rightCollapsed) && <button className={styles.sidebarBackdrop} aria-label="关闭侧边栏" onClick={() => { setLeftCollapsed(true); setRightCollapsed(true); }} />}
        {!leftCollapsed && <SidebarResize side="left" width={leftWidth} onChange={setLeftWidth} />}
        {!rightCollapsed && <SidebarResize side="right" width={rightWidth} onChange={setRightWidth} />}
        <PageTree
          collapsed={leftCollapsed}
          onQuickSwitch={() => setQuickOpen(true)}
          onRename={async (id, title) => {
            if (id === draft?.id) setDraft((value) => value ? { ...value, title } : value);
            enqueue(id, { title });
            await flushSave();
          }}
          forest={forest}
          flatNodes={flatNodes}
          selectedId={selectedId}
          showArchived={showArchived}
          showTrash={showTrash}
          trashCount={trashedNotes?.length ?? 0}
          onOpenTrash={() => void openTrash()}
          onOpenFiles={() => {
            if (showTrash) leaveTrash();
          }}
          onCollapse={() => setLeftCollapsed(true)}
          onSelect={selectPage}
          onCreateRoot={() => void handleCreate(null, "note")}
          onCreateFolderRoot={() => void handleCreate(null, "folder")}
          onCreateChild={(parentId) => void handleCreate(parentId, "note")}
          onCreateFolderChild={(parentId) => void handleCreate(parentId, "folder")}
          onDelete={(id) => void handleDelete(id)}
          deleting={deleteNote.isPending || transitioning}
          onMove={(id, parentId, position) => void handleMove(id, parentId, position)}
          onToggleArchived={() => void toggleArchived()}
        />

        <section className={styles.mainShell} aria-label="编辑工作区">
          <EditorPaneHeader
            breadcrumbs={breadcrumbs}
            source={source}
            onSourceChange={() => { setSource((value) => !value); setReading(false); }}
            onSelect={selectPage}
            reading={reading}
            leftCollapsed={leftCollapsed}
            rightCollapsed={rightCollapsed}
            onReadingChange={setReading}
            onToggleLeft={toggleLeft}
            onToggleRight={toggleRight}
            onOpenCommands={() => setCommandOpen(true)}
            onDelete={draft && !showTrash ? () => void handleDelete() : undefined}
            deleting={deleteNote.isPending || transitioning}
          />

          <main key={activeDocumentId ?? "no-document"} ref={paneRef} className={styles.main}>
            {treeError || noteError ? <div className={styles.loadError} role="alert">{treeError ? "知识库加载失败" : "页面加载失败"}<button onClick={() => { void reloadTree(); if (selectedId) void reloadNote(); }}>重新加载</button></div> : null}
            {showTrash ? (
              <TrashPanel onBack={leaveTrash} />
            ) : empty ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyMark}>
                  <FilePlus size={26} />
                </div>
                <h2>创建你的第一个知识节点</h2>
                <p>用文件夹、Markdown 页面和双向链接搭建属于你的 Game Life 知识网络。</p>
                <div className={styles.emptyActions}>
                  <button
                    type="button"
                    className={styles.emptyBtn}
                    disabled={createNote.isPending}
                    onClick={() => void handleCreate(null)}
                  >
                    <FilePlus size={16} />
                    {createNote.isPending ? "创建中…" : "新建页面"}
                  </button>
                  <button
                    type="button"
                    className={styles.emptyBtnSecondary}
                    disabled={createNote.isPending}
                    onClick={() => void handleCreate(null, "folder")}
                  >
                    <FolderPlus size={16} />
                    新建文件夹
                  </button>
                </div>
                {createError ? (
                  <p className={styles.createError} role="alert">
                    {createError}
                  </p>
                ) : null}
              </div>
            ) : !selectedId && treeLoading ? (
              <div className={styles.editorLoading}>正在打开知识库…</div>
            ) : !selectedId ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyMark}>
                  <Command size={26} />
                </div>
                <h2>没有打开的页面</h2>
                <p>
                  <span className={styles.hintDesktop}>从左侧文件树选择页面，或按 ⌘P 打开命令面板。</span>
                  <span className={styles.hintMobile}>从文件树选择页面</span>
                </p>
                <div className={`${styles.emptyActions} ${styles.treeAction}`}>
                  <button
                    type="button"
                    className={styles.emptyBtn}
                    onClick={toggleLeft}
                  >
                    <PanelLeftOpen size={16} />
                    打开文件树
                  </button>
                </div>
              </div>
            ) : !activeDocumentId && !noteError ? (
              <div className={styles.editorLoading}>正在打开笔记…</div>
            ) : draft && draft.id === activeDocumentId ? (
              <>
                {draft.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={draft.coverUrl} alt="" className={styles.cover} />
                ) : null}
                <PageEditor
                  key={draft.id}
                  source={source}
                  notes={flatNodes}
                  onSelectNote={selectPage}
                  noteId={draft.id}
                  onReady={onEditorReady}
                  title={draft.title}
                  body={draft.body}
                  titlePlaceholder={draft.kind === "folder" ? "未命名文件夹" : "未命名页面"}
                  placeholder={draft.kind === "folder" ? "输入文件夹说明或笔记内容，[[ 链接其他页面" : undefined}
                  reading={reading}
                  disabled={draft.archived || transitioning}
                  onTitleChange={(title) => patchDraft({ title })}
                  onBodyChange={(body) => patchDraft({ body })}
                />
              </>
            ) : (
              <div className={styles.emptyState}>
                <h2>页面不存在</h2>
                <p>它可能已被移动、归档或删除。</p>
              </div>
            )}
          </main>
        </section>

        <RightSidebar
          collapsed={rightCollapsed}
          note={showTrash ? null : draft}
          flatNodes={flatNodes}
          goals={goals ?? []}
          projects={projects ?? []}
          saving={saving}
          view={rightView}
          onViewChange={setRightView}
          onCollapse={() => setRightCollapsed(true)}
          onChange={(patch) => patchDraft(patch)}
          onTogglePin={() => draft && patchDraft({ pinned: !draft.pinned })}
          onToggleArchive={() => {
            if (!draft) return;
            const next = !draft.archived;
            patchDraft({ archived: next });
            if (next) {
              void flushSave().then((ok) => {
                if (!ok) return;
                setSelectedId(null);
                setDraft(null);
                router.replace("/notes", { scroll: false });
              });
            }
          }}
          onDelete={() => void handleDelete()}
          onSelectNote={selectPage}
        />

        <WorkspaceStatusBar note={draft} saving={saving} dirty={dirty} error={saveError} onRetry={() => void flushSave()} />
      </div>

      <CommandPalette open={quickOpen} label="快速切换" actions={quickActions} onClose={() => setQuickOpen(false)} />
      <CommandPalette
        open={commandOpen}
        actions={commands}
        onClose={() => setCommandOpen(false)}
      />
    </div>
  );
}
