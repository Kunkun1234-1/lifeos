"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import {
  Archive,
  ChevronRight,
  ChevronDown,
  FilePlus,
  FileText,
  Files,
  Folder,
  FolderPlus,
  PanelLeftClose,
  Search,
  Trash2,
  MoreHorizontal,
  Pencil,
} from "lucide-react";
import type { NoteTreeNodeDTO } from "@/lib/types";
import styles from "./notes-workspace.module.css";

const EXPANDED_FOLDERS_KEY = "lifeos:notes:expanded-folders:v1";

function readExpandedFolders(): Set<string> {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(EXPANDED_FOLDERS_KEY) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function writeExpandedFolders(ids: Set<string>) {
  try {
    window.localStorage.setItem(EXPANDED_FOLDERS_KEY, JSON.stringify([...ids]));
  } catch {
    // The tree remains usable if browser storage is disabled or full.
  }
}

type DropTarget = { id: string | null; placement: "inside" | "before" };

type PageTreeProps = {
  collapsed: boolean;
  onQuickSwitch: () => void;
  forest: NoteTreeNodeDTO[];
  flatNodes: NoteTreeNodeDTO[];
  selectedId: string | null;
  showArchived: boolean;
  showTrash: boolean;
  trashCount: number;
  onOpenTrash: () => void;
  onOpenFiles: () => void;
  onCollapse: () => void;
  onSelect: (id: string) => void;
  onCreateRoot: () => void;
  onCreateFolderRoot: () => void;
  onCreateChild: (parentId: string) => void;
  onCreateFolderChild: (parentId: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void;
  deleting: boolean;
  onMove: (id: string, parentId: string | null, position: number) => void;
  onToggleArchived: () => void;
};

function TreeNode({
  node,
  depth,
  selectedId,
  expanded,
  onToggle,
  onSelect,
  onCreateChild,
  onCreateFolderChild,
  onDelete,
  onRename,
  deleting,
  onDragStart,
  onDragEnd,
  draggedId,
  dropTarget,
  onDragOver,
  onDragLeave,
  onDropOn,
  onDropBefore,
}: {
  node: NoteTreeNodeDTO;
  depth: number;
  selectedId: string | null;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  onCreateChild: (parentId: string) => void;
  onCreateFolderChild: (parentId: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void;
  deleting: boolean;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  draggedId: string | null;
  dropTarget: DropTarget | null;
  onDragOver: (id: string, placement: DropTarget["placement"]) => boolean;
  onDragLeave: (id: string) => void;
  onDropOn: (targetId: string, draggedId: string) => void;
  onDropBefore: (targetId: string, draggedId: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(node.title);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const rename = () => {
    setMenuOpen(false);
    setName(node.title);
    setRenaming(true);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (menuRef.current?.contains(target) || menuPanelRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const onScrollOrResize = () => setMenuOpen(false);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [menuOpen]);

  const toggleMenu = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const menuHeight = 196;
    const menuWidth = 180;
    const top = Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - menuHeight));
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    setMenuPos({ top, left });
    setMenuOpen(true);
  };
  const hasChildren = (node.children?.length ?? 0) > 0 || node.childCount > 0;
  const isOpen = expanded.has(node.id);
  const active = selectedId === node.id;
  const isFolder = node.kind === "folder";
  const defaultTitle = isFolder ? "未命名文件夹" : "未命名页面";
  const hasCustomIcon = Boolean(node.icon && node.icon !== "📁" && node.icon !== "📄");
  const dropInside = dropTarget?.id === node.id && dropTarget.placement === "inside";
  const dropBefore = dropTarget?.id === node.id && dropTarget.placement === "before";
  const rowClassName = [
    styles.treeRow,
    active ? styles.treeRowActive : "",
    draggedId === node.id ? styles.treeRowDragging : "",
    dropInside ? styles.treeRowDropInside : "",
    dropBefore ? styles.treeRowDropBefore : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={styles.treeNode}>
      <div
        className={rowClassName}
        data-note-id={node.id}
        data-drop-placement={dropInside ? "inside" : dropBefore ? "before" : undefined}
        style={{ paddingLeft: 8 + depth * 14 }}
        draggable={!deleting && !renaming}
        onDragStart={(e) => {
          e.dataTransfer.setData("application/x-note-id", node.id);
          e.dataTransfer.effectAllowed = "move";
          onDragStart(node.id);
        }}
        onDragEnd={onDragEnd}
        onDragOver={(e) => {
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          const placement = e.clientY < rect.top + rect.height * 0.35 ? "before" : "inside";
          if (onDragOver(node.id, placement)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          } else {
            e.dataTransfer.dropEffect = "none";
          }
        }}
        onDragLeave={(e) => {
          if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
          onDragLeave(node.id);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const sourceId = e.dataTransfer.getData("application/x-note-id") || draggedId;
          onDragEnd();
          if (!sourceId || sourceId === node.id) return;
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const before = e.clientY < rect.top + rect.height * 0.35;
          if (before) onDropBefore(node.id, sourceId);
          else onDropOn(node.id, sourceId);
        }}
      >
        <button
          type="button"
          className={styles.treeChevron}
          onClick={(e) => {
            e.stopPropagation();
            onToggle(node.id);
          }}
          aria-label={`${isOpen ? "折叠" : "展开"} ${node.title}`}
          aria-expanded={hasChildren ? isOpen : undefined}
          tabIndex={hasChildren ? 0 : -1}
          disabled={!hasChildren}
        >
          {hasChildren ? (
            isOpen ? (
              <ChevronDown size={14} />
            ) : (
              <ChevronRight size={14} />
            )
          ) : (
            <span className={styles.treeChevronSpacer} />
          )}
        </button>
        {renaming ? <input className={styles.renameInput} aria-label="重命名" autoFocus value={name} maxLength={200} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setName(event.target.value)} onBlur={() => { setRenaming(false); if (name.trim() && name.trim() !== node.title) onRename(node.id, name.trim()); }} onKeyDown={(event) => { if (event.nativeEvent.isComposing) return; if (event.key === "Enter") event.currentTarget.blur(); if (event.key === "Escape") { event.preventDefault(); setRenaming(false); } }} /> : <button
          type="button"
          className={styles.treeLabel}
          title={node.title}
          data-tree-label
          aria-current={active ? "page" : undefined}
          onDoubleClick={rename}
          onKeyDown={(event) => {
            if (event.key === "F2") { event.preventDefault(); rename(); }
            if (event.key === "ArrowRight") { event.preventDefault(); if (hasChildren && !isOpen) onToggle(node.id); }
            if (event.key === "ArrowLeft") { event.preventDefault(); if (hasChildren && isOpen) onToggle(node.id); else if (node.parentId) document.querySelector<HTMLElement>(`[data-note-id="${CSS.escape(node.parentId)}"] [data-tree-label]`)?.focus(); }
            if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
              event.preventDefault();
              const labels = Array.from(event.currentTarget.closest('[data-tree-list]')?.querySelectorAll<HTMLElement>('[data-tree-label]') ?? []);
              const current = labels.indexOf(event.currentTarget);
              const next = event.key === "Home" ? 0 : event.key === "End" ? labels.length - 1 : current + (event.key === "ArrowDown" ? 1 : -1);
              labels[Math.max(0, Math.min(labels.length - 1, next))]?.focus();
            }
          }}
          onClick={() => {
            if (isFolder) {
              if (active && hasChildren) {
                onToggle(node.id);
              } else {
                if (hasChildren && !isOpen) onToggle(node.id);
                onSelect(node.id);
              }
            } else {
              onSelect(node.id);
            }
          }}
        >
          <span className={styles.treeIcon}>
            {hasCustomIcon ? (
              node.icon
            ) : isFolder ? (
              <Folder size={15} />
            ) : (
              <FileText size={14} />
            )}
          </span>
          <span className={styles.treeTitle}>
            {node.title || defaultTitle}
            {node.pinned ? <em className={styles.pinMark}>★</em> : null}
          </span>
        </button>}
        {dropInside ? <span className={styles.treeDropHint}>移入</span> : null}
        <button
          type="button"
          className={`${styles.treeAddChild} ${styles.treeDelete}`}
          title="移入垃圾桶"
          aria-label={`将 ${node.title || defaultTitle} 移入垃圾桶`}
          disabled={deleting}
          onClick={(event) => {
            event.stopPropagation();
            setMenuOpen(false);
            onDelete(node.id);
          }}
        >
          <Trash2 size={13} />
        </button>
        <div ref={menuRef} className={styles.treeMenu} data-open={menuOpen ? "true" : undefined}>
          <button
            type="button"
            className={styles.treeMenuTrigger}
            aria-label={`${node.title || defaultTitle} 的操作`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="更多操作"
            onClick={toggleMenu}
          >
            <MoreHorizontal size={15} />
          </button>
          {menuOpen && menuPos && typeof document !== "undefined"
            ? createPortal(
                <div
                  ref={menuPanelRef}
                  role="menu"
                  className={styles.treeMenuPanel}
                  style={{ top: menuPos.top, left: menuPos.left }}
                  onClick={(event) => event.stopPropagation()}
                >
                  <button type="button" role="menuitem" disabled={deleting} onClick={rename}>
                    <Pencil size={13} />重命名 <small>F2</small>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={deleting}
                    onClick={() => {
                      setMenuOpen(false);
                      onCreateChild(node.id);
                    }}
                  >
                    <FilePlus size={13} />新建子页面
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={deleting}
                    onClick={() => {
                      setMenuOpen(false);
                      onCreateFolderChild(node.id);
                    }}
                  >
                    <FolderPlus size={13} />新建子文件夹
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.treeMenuDanger}
                    disabled={deleting}
                    onClick={() => {
                      setMenuOpen(false);
                      onDelete(node.id);
                    }}
                  >
                    <Trash2 size={13} />移入垃圾桶
                  </button>
                </div>,
                document.body,
              )
            : null}
        </div>
      </div>
      {isOpen &&
        (node.children ?? []).map((child) => (
          <TreeNode
            key={child.id}
            node={child}
            depth={depth + 1}
            selectedId={selectedId}
            expanded={expanded}
            onToggle={onToggle}
            onSelect={onSelect}
            onCreateChild={onCreateChild}
            onCreateFolderChild={onCreateFolderChild}
            onRename={onRename}
            onDelete={onDelete}
            deleting={deleting}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            draggedId={draggedId}
            dropTarget={dropTarget}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDropOn={onDropOn}
            onDropBefore={onDropBefore}
          />
        ))}
    </div>
  );
}

export function PageTree({
  collapsed,
  onQuickSwitch,
  forest,
  flatNodes,
  selectedId,
  showArchived,
  showTrash,
  trashCount,
  onOpenTrash,
  onOpenFiles,
  onCollapse,
  onSelect,
  onCreateRoot,
  onCreateFolderRoot,
  onCreateChild,
  onCreateFolderChild,
  onDelete,
  onRename,
  deleting,
  onMove,
  onToggleArchived,
}: PageTreeProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [restoredExpansion, setRestoredExpansion] = useState(false);

  // Load after hydration, not during the server render. Don't overwrite the
  // saved state with the initial empty set before it has been restored.
  useEffect(() => {
    setExpanded(readExpandedFolders());
    setRestoredExpansion(true);
  }, []);

  useEffect(() => {
    if (restoredExpansion) writeExpandedFolders(expanded);
  }, [expanded, restoredExpansion]);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const byId = useMemo(() => new Map(flatNodes.map((node) => [node.id, node])), [flatNodes]);
  const visible = forest;
  const previousSelection = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedId || !byId.has(selectedId)) return;
    const ancestors = new Set<string>();
    let parent = byId.get(selectedId)?.parentId;
    while (parent && !ancestors.has(parent)) { ancestors.add(parent); parent = byId.get(parent)?.parentId; }
    const path = [selectedId, ...ancestors].join("/");
    if (previousSelection.current === path) return;
    previousSelection.current = path;
    setExpanded((previous) => new Set([...previous, ...ancestors]));
  }, [selectedId, byId]);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const ensureExpanded = (id: string) => {
    setExpanded((prev) => new Set(prev).add(id));
  };

  const endDrag = () => {
    setDraggedId(null);
    setDropTarget(null);
  };

  const canMoveTo = (sourceId: string, parentId: string | null) => {
    if (deleting || !byId.has(sourceId)) return false;
    const seen = new Set<string>();
    let current = parentId;
    while (current) {
      if (current === sourceId || seen.has(current)) return false;
      seen.add(current);
      current = byId.get(current)?.parentId ?? null;
    }
    return true;
  };

  const highlightDrop = (id: string | null, placement: DropTarget["placement"]) => {
    const target = id ? byId.get(id) : null;
    const parentId = placement === "before" ? target?.parentId ?? null : id;
    if (!draggedId || id === draggedId || (id && !target) || !canMoveTo(draggedId, parentId)) {
      setDropTarget(null);
      return false;
    }
    setDropTarget((previous) => previous?.id === id && previous.placement === placement ? previous : { id, placement });
    return true;
  };

  const clearDrop = (id: string | null) => {
    setDropTarget((previous) => previous?.id === id ? null : previous);
  };

  const handleDropOn = (targetId: string, draggedId: string) => {
    if (!byId.has(targetId) || !canMoveTo(draggedId, targetId)) return;
    const siblings = flatNodes.filter(
      (n) => n.parentId === targetId && n.id !== draggedId,
    );
    onMove(draggedId, targetId, siblings.length);
    ensureExpanded(targetId);
  };

  const handleDropBefore = (targetId: string, draggedId: string) => {
    const target = byId.get(targetId);
    if (!target || targetId === draggedId || !canMoveTo(draggedId, target.parentId)) return;
    onMove(draggedId, target.parentId, target.position);
  };

  return (
    <aside className={styles.tree} aria-label="文件导航" inert={collapsed} aria-hidden={collapsed}>
      <div className={styles.treeHead}>
        <div className={styles.explorerTitle}>
          <strong>知识库</strong>
          <button type="button" title="折叠左侧栏" onClick={onCollapse}>
            <PanelLeftClose size={17} />
          </button>
        </div>
        <button type="button" className={styles.quickSwitch} onClick={onQuickSwitch}><Search size={14} /><span>快速切换笔记</span><kbd>⌘ O</kbd></button>
        <div className={styles.treeActions}>
          <button
            type="button"
            title="文件"
            className={!showTrash ? styles.treeActionOn : undefined}
            onClick={onOpenFiles}
          >
            <Files size={16} />
          </button>
          <button type="button" title="新建页面" onClick={onCreateRoot}>
            <FilePlus size={16} />
          </button>
          <button type="button" title="新建文件夹" onClick={onCreateFolderRoot}>
            <FolderPlus size={16} />
          </button>
          <button
            type="button"
            title={showArchived ? "查看活动页面" : "查看归档"}
            className={showArchived ? styles.treeActionOn : undefined}
            onClick={onToggleArchived}
          >
            <Archive size={16} />
          </button>
        </div>
      </div>

      <div className={styles.treeSectionTitle}>
        <span>{showArchived ? "归档" : "文件"}</span>
      </div>

      <div
        data-tree-list
        className={`${styles.treeList}${dropTarget?.id === null ? ` ${styles.treeListDropActive}` : ""}`}
        data-drop-placement={dropTarget?.id === null ? "root" : undefined}
        onDragOver={(e) => {
          if (highlightDrop(null, "inside")) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          } else {
            e.dataTransfer.dropEffect = "none";
          }
        }}
        onDragLeave={(e) => {
          if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
          clearDrop(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const sourceId = e.dataTransfer.getData("application/x-note-id") || draggedId;
          endDrag();
          if (!sourceId || !canMoveTo(sourceId, null)) return;
          const roots = flatNodes.filter(
            (n) => n.parentId === null && n.id !== sourceId,
          );
          onMove(sourceId, null, roots.length);
        }}
      >
        {visible.length === 0 ? (
          <div className={styles.treeEmpty}>
            {showArchived ? "没有归档页面" : "还没有内容，点击上方新建文件夹或页面"}
          </div>
        ) : (
          visible.map((node) => (
            <TreeNode
              key={node.id}
              node={node}
              depth={0}
              selectedId={selectedId}
              expanded={expanded}
              onToggle={toggle}
              onSelect={onSelect}
              onCreateChild={(parentId) => {
                ensureExpanded(parentId);
                onCreateChild(parentId);
              }}
              onCreateFolderChild={(parentId) => {
                ensureExpanded(parentId);
                onCreateFolderChild(parentId);
              }}
              onRename={onRename}
            onDelete={onDelete}
              deleting={deleting}
              onDragStart={(id) => {
                setDraggedId(id);
                setDropTarget(null);
              }}
              onDragEnd={endDrag}
              draggedId={draggedId}
              dropTarget={dropTarget}
              onDragOver={highlightDrop}
              onDragLeave={clearDrop}
              onDropOn={handleDropOn}
              onDropBefore={handleDropBefore}
            />
          ))
        )}
        {dropTarget?.id === null ? <div className={styles.treeRootDropHint}>移动到知识库根目录</div> : null}
      </div>
      <button
        type="button"
        className={`${styles.trashEntry}${showTrash ? ` ${styles.treeActionOn}` : ""}`}
        aria-pressed={showTrash}
        onClick={onOpenTrash}
      >
        <Trash2 size={16} />
        <span>垃圾桶</span>
        {trashCount > 0 ? <small>{trashCount}</small> : null}
      </button>
    </aside>
  );
}
