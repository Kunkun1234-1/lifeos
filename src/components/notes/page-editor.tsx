"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import Vditor from "vditor";
import "vditor/dist/index.css";
import { api } from "@/lib/fetcher";
import type { NoteTreeNodeDTO } from "@/lib/types";
import styles from "./notes-workspace.module.css";

type PageEditorProps = {
  noteId: string;
  notes: NoteTreeNodeDTO[];
  onSelectNote: (id: string) => void;
  title: string;
  body: string;
  reading?: boolean;
  source?: boolean;
  showTitle?: boolean;
  outline?: boolean;
  titlePlaceholder?: string;
  placeholder?: string;
  onTitleChange: (title: string) => void;
  onBodyChange: (body: string) => void;
  onReady?: (noteId: string) => void;
  disabled?: boolean;
};

const VDITOR_CDN = "/vditor";
const VDITOR_TOOLBAR = [
  { name: "outline", tipPosition: "s" }, "|",
  { name: "headings", tipPosition: "s" },
  { name: "bold", tipPosition: "s" },
  { name: "italic", tipPosition: "s" },
  { name: "strike", tipPosition: "s" },
  { name: "link", tipPosition: "s" }, "|",
  { name: "list", tipPosition: "s" },
  { name: "ordered-list", tipPosition: "s" },
  { name: "check", tipPosition: "s" },
  { name: "outdent", tipPosition: "s" },
  { name: "indent", tipPosition: "s" }, "|",
  { name: "quote", tipPosition: "s" },
  { name: "line", tipPosition: "s" },
  { name: "code", tipPosition: "s" },
  { name: "inline-code", tipPosition: "s" },
  { name: "table", tipPosition: "s" },
  { name: "upload", tipPosition: "s" }, "|",
  { name: "undo", tipPosition: "s" },
  { name: "redo", tipPosition: "s" },
];

async function uploadEditorFile(file: File) {
  const form = new FormData();
  form.set("file", file);
  const { url } = await api<{ url: string }>("/api/upload", {
    method: "POST",
    body: form,
    backend: true,
  });
  return url;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function PageEditor({
  noteId,
  notes,
  onSelectNote,
  title,
  body,
  reading = false,
  source = false,
  showTitle = true,
  outline = true,
  titlePlaceholder,
  placeholder,
  onTitleChange,
  onBodyChange,
  onReady,
  disabled,
}: PageEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const toolbarSlotRef = useRef<HTMLDivElement>(null);
  const titleRowRef = useRef<HTMLDivElement>(null);
  const vditorRef = useRef<Vditor | null>(null);
  const readyRef = useRef(false);
  const lastBody = useRef<string | null>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const onBodyChangeRef = useRef(onBodyChange);
  onBodyChangeRef.current = onBodyChange;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const onSelectNoteRef = useRef(onSelectNote);
  onSelectNoteRef.current = onSelectNote;
  const lastImageRef = useRef<HTMLImageElement | null>(null);
  const readOnlyRef = useRef(false);
  readOnlyRef.current = Boolean(disabled || reading);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const host = container;
    let destroyed = false;
    let removeImgListener: (() => void) | null = null;
    let removeBlockListener: (() => void) | null = null;
    let frame: HTMLDivElement | null = null;
    let badge: HTMLSpanElement | null = null;
    let frameImg: HTMLImageElement | null = null;
    let dragging = false;
    let justDragged = false;
    let hideTimer: number | undefined;
    let imgObserver: MutationObserver | null = null;
    let blockHandle: HTMLButtonElement | null = null;
    let blockSelectionBox: HTMLDivElement | null = null;
    let blockDropLine: HTMLDivElement | null = null;
    let blockHideTimer: number | undefined;
    readyRef.current = false;
    lastBody.current = body;
    lastImageRef.current = null;
    const scrollEl = container.closest("main");

    const wysiwygEl = () =>
      vditor.vditor?.wysiwyg?.element as HTMLElement | undefined;

    const applyImageSizes = () => {
      const el = wysiwygEl();
      if (!el) return;
      for (const img of el.querySelectorAll("img")) {
        const match = (img.getAttribute("src") ?? "").match(/#w=(\d{1,3})$/);
        img.style.width = match
          ? `${Math.min(100, Math.max(10, parseInt(match[1], 10)))}%`
          : "";
      }
    };

    function repositionFrame() {
      if (!frame) return;
      if (!frameImg || !frameImg.isConnected) {
        frame.style.display = "none";
        frameImg = null;
        return;
      }
      const hostRect = host.getBoundingClientRect();
      const rect = frameImg.getBoundingClientRect();
      frame.style.display = "block";
      frame.style.left = `${rect.left - hostRect.left}px`;
      frame.style.top = `${rect.top - hostRect.top}px`;
      frame.style.width = `${rect.width}px`;
      frame.style.height = `${rect.height}px`;
    }

    const imgRO = new ResizeObserver(() => repositionFrame());

    const hideFrame = () => {
      if (frame) frame.style.display = "none";
      frameImg = null;
    };

    const scheduleHide = () => {
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        if (!dragging) hideFrame();
      }, 180);
    };

    const showFrame = (img: HTMLImageElement) => {
      if (!frame || readOnlyRef.current || dragging) return;
      window.clearTimeout(hideTimer);
      if (frameImg !== img) {
        imgRO.disconnect();
        imgRO.observe(img);
      }
      frameImg = img;
      repositionFrame();
    };

    const vditor = new Vditor(container, {
      mode: source ? "sv" : "wysiwyg",
      value: body,
      cdn: VDITOR_CDN,
      lang: "zh_CN",
      theme: "classic",
      cache: { enable: false },
      placeholder: placeholder ?? "输入内容，[[ 链接其他页面",
      toolbar: VDITOR_TOOLBAR,
      toolbarConfig: { pin: true },
      outline: { enable: outline, position: "left" },
      preview: {
        mode: source ? "editor" : "both",
        maxWidth: 820,
        theme: {
          current: "light",
          path: `${VDITOR_CDN}/dist/css/content-theme`,
        },
        hljs: {
          style: "github",
        },
      },
      link: {
        isOpen: false,
        click: (element) => {
          const href = element.getAttribute("href") ?? "";
          if (href.startsWith("/notes/")) {
            const id = href.split("/")[2]?.split("#")[0];
            if (id && notesRef.current.some((note) => note.id === id)) {
              onSelectNoteRef.current(id);
            }
          } else if (href) {
            window.open(href, "_blank", "noopener,noreferrer");
          }
        },
      },
      upload: {
        accept: "image/*,audio/*",
        handler: (async (files: File[]) => {
          try {
            for (const file of files) {
              const url = await uploadEditorFile(file);
              const name = file.name || "文件";
              const label = name.replace(/[\[\]]/g, "");
              vditor.insertMD(
                file.type.startsWith("image/")
                  ? `![${label}](${url})\n`
                  : `[${label}](${url})\n`,
              );
            }
            // execAfterRender fires options.input debounced; push immediately so
            // autosave always sees the inserted image even if the debounce is lost.
            lastBody.current = vditor.getValue();
            onBodyChangeRef.current(lastBody.current);
            return null;
          } catch (error) {
            return error instanceof Error ? error.message : "上传失败";
          }
        }) as unknown as (files: File[]) => Promise<string> | Promise<null>,
      },
      hint: {
        extend: [
          {
            key: "[[",
            hint: (query) =>
              notesRef.current
                .filter(
                  (note) =>
                    note.id !== noteId &&
                    note.title.toLowerCase().includes(query.toLowerCase()),
                )
                .slice(0, 20)
                .map((note) => ({
                  html: escapeHtml(note.title),
                  value: `[${note.title.replace(/]/g, "\\]")}](/notes/${note.id}) `,
                })),
          },
        ],
      },
      after: () => {
        if (destroyed) {
          try {
            vditor.destroy();
          } catch {
            // Already torn down.
          }
          return;
        }
        readyRef.current = true;
        // Move the toolbar into the slot above the title (Office Viewer layout).
        if (vditor.vditor.toolbar?.element && toolbarSlotRef.current) {
          toolbarSlotRef.current.appendChild(vditor.vditor.toolbar.element);
        }
        // The body effect skips setValue while init is in flight; catch up here.
        const pending = lastBody.current;
        if (pending !== null && pending.trimEnd() !== vditor.getValue().trimEnd()) {
          vditor.setValue(pending, true);
        }
        // Content for this note is in the DOM; let the scroll pane restore.
        onReadyRef.current?.(noteId);
        if (readOnlyRef.current) vditor.disabled();
        const wysiwygElement = wysiwygEl();
        if (wysiwygElement) {
          const onImgClick = (event: Event) => {
            if (justDragged) {
              justDragged = false;
              event.preventDefault();
              event.stopPropagation();
              return;
            }
            const target = event.target as HTMLElement | null;
            if (target?.tagName === "IMG") {
              lastImageRef.current = target as HTMLImageElement;
              showFrame(target as HTMLImageElement);
            }
          };
          wysiwygElement.addEventListener("click", onImgClick, true);
          const onOver = (event: Event) => {
            const target = event.target as HTMLElement | null;
            if (target?.tagName === "IMG") {
              showFrame(target as HTMLImageElement);
            }
          };
          const onOut = (event: Event) => {
            const target = event.target as HTMLElement | null;
            const related = (event as PointerEvent).relatedTarget as Node | null;
            if (
              target?.tagName === "IMG" &&
              (!frame || !related || !frame.contains(related))
            ) {
              scheduleHide();
            }
          };
          const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") hideFrame();
          };
          wysiwygElement.addEventListener("pointerover", onOver);
          wysiwygElement.addEventListener("pointerout", onOut);
          wysiwygElement.addEventListener("keydown", onKey);
          scrollEl?.addEventListener("scroll", repositionFrame, {
            passive: true,
          });
          window.addEventListener("resize", repositionFrame);

          // Overlay lives outside the contenteditable so handles are never
          // serialized into the markdown.
          frame = document.createElement("div");
          frame.className = styles.imgFrame;
          frame.style.display = "none";
          const handleR = document.createElement("span");
          handleR.className = `${styles.imgFrameHandle} ${styles.imgFrameHandleR}`;
          const handleBR = document.createElement("span");
          handleBR.className = `${styles.imgFrameHandle} ${styles.imgFrameHandleBR}`;
          badge = document.createElement("span");
          badge.className = styles.imgFrameBadge;
          frame.appendChild(handleR);
          frame.appendChild(handleBR);
          frame.appendChild(badge);
          container.appendChild(frame);
          frame.addEventListener("pointerenter", () =>
            window.clearTimeout(hideTimer),
          );
          frame.addEventListener("pointerleave", () => scheduleHide());

          const startDrag = (event: PointerEvent) => {
            const img = frameImg;
            const pre = wysiwygEl();
            if (!img || !pre || readOnlyRef.current) return;
            event.preventDefault();
            event.stopPropagation();
            dragging = true;
            const handle = event.currentTarget as HTMLElement;
            handle.setPointerCapture(event.pointerId);
            const startX = event.clientX;
            const startW = img.getBoundingClientRect().width;
            const cs = getComputedStyle(pre);
            const colW = Math.max(
              1,
              pre.clientWidth -
                parseFloat(cs.paddingLeft || "0") -
                parseFloat(cs.paddingRight || "0"),
            );
            document.body.style.userSelect = "none";
            badge?.classList.add(styles.imgFrameBadgeShow);
            const move = (ev: PointerEvent) => {
              const width = Math.min(
                colW,
                Math.max(colW * 0.1, startW + ev.clientX - startX),
              );
              img.style.width = `${width}px`;
              if (badge) {
                badge.textContent = `${Math.round((width / colW) * 100)}%`;
              }
              repositionFrame();
            };
            const finish = (ev: PointerEvent) => {
              handle.removeEventListener("pointermove", move);
              handle.removeEventListener("pointerup", finish);
              handle.removeEventListener("pointercancel", finish);
              const width = Math.min(
                colW,
                Math.max(colW * 0.1, startW + ev.clientX - startX),
              );
              let pct = Math.round((width / colW) * 100);
              for (const snap of [25, 50, 75, 100]) {
                if (Math.abs(pct - snap) <= 2) pct = snap;
              }
              const base = (img.getAttribute("src") ?? "").replace(
                /#w=\d+$/,
                "",
              );
              img.setAttribute(
                "src",
                pct >= 100 ? base : `${base}#w=${pct}`,
              );
              applyImageSizes();
              lastBody.current = vditor.getValue();
              onBodyChangeRef.current(lastBody.current);
              dragging = false;
              justDragged = true;
              document.body.style.userSelect = "";
              badge?.classList.remove(styles.imgFrameBadgeShow);
              repositionFrame();
            };
            handle.addEventListener("pointermove", move);
            handle.addEventListener("pointerup", finish);
            handle.addEventListener("pointercancel", finish);
          };
          handleR.addEventListener("pointerdown", startDrag);
          handleBR.addEventListener("pointerdown", startDrag);

          imgObserver = new MutationObserver(() => {
            applyImageSizes();
            repositionFrame();
          });
          imgObserver.observe(wysiwygElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["src"],
          });
          applyImageSizes();

          removeImgListener = () => {
            wysiwygElement.removeEventListener("click", onImgClick, true);
            wysiwygElement.removeEventListener("pointerover", onOver);
            wysiwygElement.removeEventListener("pointerout", onOut);
            wysiwygElement.removeEventListener("keydown", onKey);
          };

          // --- Notion-style left 6-dot block drag handle & keyboard Delete/Backspace ---
          let hoveredBlock: HTMLElement | null = null;
          let selectedBlock: HTMLElement | null = null;
          let pointerOnHandle = false;
          let draggingBlock: HTMLElement | null = null;
          let isBlockDragging = false;
          let dropBeforeNode: HTMLElement | null | undefined = undefined;

          blockHandle = document.createElement("button");
          blockHandle.type = "button";
          blockHandle.className = styles.blockHandle;
          blockHandle.setAttribute("aria-label", "拖动排序或选中删除块");
          blockHandle.title = "拖动排序 · 点击选中后按 Delete / Backspace 删除";
          blockHandle.innerHTML =
            '<svg width="14" height="16" viewBox="0 0 14 16" fill="currentColor" aria-hidden="true">' +
            '<circle cx="4.5" cy="3.5" r="1.35"/><circle cx="9.5" cy="3.5" r="1.35"/>' +
            '<circle cx="4.5" cy="8" r="1.35"/><circle cx="9.5" cy="8" r="1.35"/>' +
            '<circle cx="4.5" cy="12.5" r="1.35"/><circle cx="9.5" cy="12.5" r="1.35"/>' +
            "</svg>";

          blockSelectionBox = document.createElement("div");
          blockSelectionBox.className = styles.blockSelectionBox;
          blockDropLine = document.createElement("div");
          blockDropLine.className = styles.blockDropLine;

          host.appendChild(blockSelectionBox);
          host.appendChild(blockDropLine);
          host.appendChild(blockHandle);

          const getTopLevelBlocks = (): HTMLElement[] =>
            Array.from(wysiwygElement.children).filter(
              (child): child is HTMLElement => child instanceof HTMLElement,
            );

          const syncMarkdownFromDom = () => {
            try {
              const popover = vditor.vditor?.wysiwyg?.popover;
              if (popover) popover.style.display = "none";
              const nextValue = vditor.getValue();
              lastBody.current = nextValue;
              onBodyChangeRef.current(nextValue);
              applyImageSizes();
              vditor.vditor?.outline?.render?.(vditor.vditor);
              vditor.vditor?.undo?.addToUndoStack?.(vditor.vditor);
            } catch {
              // Editor may be tearing down.
            }
          };

          const getContentHorizontalBounds = () => {
            const wRect = wysiwygElement.getBoundingClientRect();
            const cs = getComputedStyle(wysiwygElement);
            const padL = parseFloat(cs.paddingLeft || "0") || 0;
            const padR = parseFloat(cs.paddingRight || "0") || 0;
            return {
              left: wRect.left + padL,
              right: wRect.right - padR,
              width: Math.max(120, wRect.width - padL - padR),
              bottom: wRect.bottom,
            };
          };

          const positionHandleForBlock = (block: HTMLElement | null) => {
            if (!blockHandle) return;
            if (!block || !block.isConnected || readOnlyRef.current) {
              blockHandle.style.display = "none";
              return;
            }
            const hostRect = host.getBoundingClientRect();
            const rect = block.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) {
              blockHandle.style.display = "none";
              return;
            }
            const handleLeft = Math.max(2, rect.left - hostRect.left - 28);
            const firstLineOffset =
              rect.height <= 36 ? Math.max(0, (rect.height - 26) / 2) : 3;
            blockHandle.style.display = "flex";
            blockHandle.style.left = `${handleLeft}px`;
            blockHandle.style.top = `${rect.top - hostRect.top + firstLineOffset}px`;
            blockHandle.classList.toggle(
              styles.blockHandleSelected,
              selectedBlock === block,
            );
          };

          const positionSelectionBox = () => {
            if (!blockSelectionBox) return;
            if (!selectedBlock || !selectedBlock.isConnected || readOnlyRef.current) {
              blockSelectionBox.style.display = "none";
              if (selectedBlock && !selectedBlock.isConnected) {
                selectedBlock = null;
              }
              return;
            }
            const hostRect = host.getBoundingClientRect();
            const rect = selectedBlock.getBoundingClientRect();
            blockSelectionBox.style.display = "block";
            blockSelectionBox.style.left = `${rect.left - hostRect.left - 6}px`;
            blockSelectionBox.style.top = `${rect.top - hostRect.top - 3}px`;
            blockSelectionBox.style.width = `${rect.width + 12}px`;
            blockSelectionBox.style.height = `${rect.height + 6}px`;
          };

          const clearBlockSelection = () => {
            selectedBlock = null;
            if (blockSelectionBox) blockSelectionBox.style.display = "none";
            blockHandle?.classList.remove(styles.blockHandleSelected);
          };

          const selectBlock = (block: HTMLElement | null) => {
            selectedBlock = block;
            hoveredBlock = block;
            positionSelectionBox();
            positionHandleForBlock(block);
            if (block && blockHandle) {
              wysiwygElement.blur();
              blockHandle.focus({ preventScroll: true });
            }
          };

          const deleteBlockElement = (block: HTMLElement) => {
            if (!block.isConnected || !wysiwygElement.contains(block)) return;
            const parent = block.parentElement;
            if (!parent) return;
            block.remove();
            if (wysiwygElement.children.length === 0) {
              const emptyP = document.createElement("p");
              emptyP.appendChild(document.createElement("br"));
              wysiwygElement.appendChild(emptyP);
            }
            hoveredBlock = null;
            clearBlockSelection();
            if (blockHandle) blockHandle.style.display = "none";
            syncMarkdownFromDom();
          };

          const findBlockAtPoint = (
            clientX: number,
            clientY: number,
          ): HTMLElement | null => {
            const bounds = getContentHorizontalBounds();
            if (clientX < bounds.left - 48 || clientX > bounds.right + 16) {
              return null;
            }
            const blocks = getTopLevelBlocks();
            for (const block of blocks) {
              const r = block.getBoundingClientRect();
              if (clientY >= r.top - 5 && clientY <= r.bottom + 5) {
                return block;
              }
            }
            return null;
          };

          const scheduleBlockHide = () => {
            window.clearTimeout(blockHideTimer);
            blockHideTimer = window.setTimeout(() => {
              if (isBlockDragging || pointerOnHandle || selectedBlock) return;
              hoveredBlock = null;
              if (blockHandle) blockHandle.style.display = "none";
            }, 180);
          };

          const onHostPointerMove = (event: PointerEvent) => {
            if (readOnlyRef.current || isBlockDragging || dragging) return;
            if (blockHandle && blockHandle.contains(event.target as Node)) return;
            const block = findBlockAtPoint(event.clientX, event.clientY);
            if (block) {
              window.clearTimeout(blockHideTimer);
              hoveredBlock = block;
              positionHandleForBlock(block);
            } else {
              scheduleBlockHide();
            }
          };

          const onHostPointerLeave = () => {
            if (!isBlockDragging && !selectedBlock) scheduleBlockHide();
          };

          const onHandleEnter = () => {
            pointerOnHandle = true;
            window.clearTimeout(blockHideTimer);
          };

          const onHandleLeave = () => {
            pointerOnHandle = false;
            if (!isBlockDragging && !selectedBlock) scheduleBlockHide();
          };

          const onHandlePointerDown = (event: PointerEvent) => {
            if (event.button !== 0 || readOnlyRef.current) return;
            const targetBlock = hoveredBlock ?? selectedBlock;
            if (!targetBlock || !targetBlock.isConnected) return;
            event.preventDefault();
            event.stopPropagation();

            const startX = event.clientX;
            const startY = event.clientY;
            draggingBlock = targetBlock;
            isBlockDragging = false;
            dropBeforeNode = undefined;
            blockHandle?.setPointerCapture(event.pointerId);

            const computeDropTarget = (clientY: number) => {
              const blocks = getTopLevelBlocks();
              const hostRect = host.getBoundingClientRect();
              const bounds = getContentHorizontalBounds();
              const lineLeft = Math.max(8, bounds.left - hostRect.left);
              const lineWidth = bounds.width;
              let chosenBefore: HTMLElement | null = null;
              let lineY = bounds.bottom - hostRect.top;

              for (const b of blocks) {
                const r = b.getBoundingClientRect();
                const mid = r.top + r.height / 2;
                if (clientY < mid) {
                  chosenBefore = b;
                  lineY = r.top - hostRect.top - 2;
                  break;
                }
                lineY = r.bottom - hostRect.top + 2;
              }
              dropBeforeNode = chosenBefore;
              if (blockDropLine) {
                blockDropLine.style.display = "block";
                blockDropLine.style.left = `${lineLeft}px`;
                blockDropLine.style.width = `${lineWidth}px`;
                blockDropLine.style.top = `${lineY}px`;
              }
            };

            const onDragMove = (ev: PointerEvent) => {
              if (!draggingBlock) return;
              const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
              if (!isBlockDragging && dist < 4) return;
              if (!isBlockDragging) {
                isBlockDragging = true;
                clearBlockSelection();
                draggingBlock.style.opacity = "0.4";
                blockHandle?.classList.add(styles.blockHandleDragging);
                document.body.style.userSelect = "none";
                document.body.style.cursor = "grabbing";
              }
              if (scrollEl) {
                const sr = scrollEl.getBoundingClientRect();
                if (ev.clientY < sr.top + 56) scrollEl.scrollTop -= 14;
                else if (ev.clientY > sr.bottom - 56) scrollEl.scrollTop += 14;
              }
              computeDropTarget(ev.clientY);
            };

            const onDragEnd = (ev: PointerEvent) => {
              blockHandle?.removeEventListener("pointermove", onDragMove);
              blockHandle?.removeEventListener("pointerup", onDragEnd);
              blockHandle?.removeEventListener("pointercancel", onDragEnd);
              if (blockHandle?.hasPointerCapture(ev.pointerId)) {
                blockHandle.releasePointerCapture(ev.pointerId);
              }
              if (blockDropLine) blockDropLine.style.display = "none";
              blockHandle?.classList.remove(styles.blockHandleDragging);
              document.body.style.userSelect = "";
              document.body.style.cursor = "";

              const movedBlock = draggingBlock;
              const wasDragging = isBlockDragging;
              const targetBefore = dropBeforeNode;
              draggingBlock = null;
              isBlockDragging = false;
              dropBeforeNode = undefined;

              if (!movedBlock || !movedBlock.isConnected) return;
              movedBlock.style.opacity = "";

              if (wasDragging) {
                const nextSib = movedBlock.nextElementSibling;
                const noOp =
                  targetBefore === undefined ||
                  targetBefore === movedBlock ||
                  targetBefore === nextSib;
                if (!noOp) {
                  if (targetBefore === null) {
                    wysiwygElement.appendChild(movedBlock);
                  } else {
                    wysiwygElement.insertBefore(movedBlock, targetBefore);
                  }
                  syncMarkdownFromDom();
                }
                hoveredBlock = movedBlock;
                positionHandleForBlock(movedBlock);
              } else {
                // Simple click on 6-dot handle -> toggle block selection for keyboard Delete/Backspace
                if (selectedBlock === movedBlock) {
                  clearBlockSelection();
                } else {
                  selectBlock(movedBlock);
                }
              }
            };

            blockHandle?.addEventListener("pointermove", onDragMove);
            blockHandle?.addEventListener("pointerup", onDragEnd);
            blockHandle?.addEventListener("pointercancel", onDragEnd);
          };

          const onDocumentPointerDown = (event: PointerEvent) => {
            if (!selectedBlock) return;
            const t = event.target as Node | null;
            if (t && blockHandle?.contains(t)) return;
            clearBlockSelection();
          };

          const onDocumentKeyDown = (event: KeyboardEvent) => {
            if (readOnlyRef.current) return;
            const active = document.activeElement as HTMLElement | null;
            const editingText =
              active &&
              (active.tagName === "INPUT" ||
                active.tagName === "TEXTAREA" ||
                wysiwygElement.contains(active));

            if (event.key === "Escape" && selectedBlock) {
              event.preventDefault();
              clearBlockSelection();
              return;
            }

            if (selectedBlock && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
              event.preventDefault();
              const blocks = getTopLevelBlocks();
              const idx = blocks.indexOf(selectedBlock);
              if (idx >= 0) {
                const nextIdx =
                  event.key === "ArrowUp"
                    ? Math.max(0, idx - 1)
                    : Math.min(blocks.length - 1, idx + 1);
                selectBlock(blocks[nextIdx] ?? selectedBlock);
              }
              return;
            }

            if (event.key === "Backspace" || event.key === "Delete") {
              if (selectedBlock && selectedBlock.isConnected) {
                event.preventDefault();
                event.stopPropagation();
                deleteBlockElement(selectedBlock);
                return;
              }
              if (
                pointerOnHandle &&
                hoveredBlock &&
                hoveredBlock.isConnected &&
                !editingText
              ) {
                event.preventDefault();
                event.stopPropagation();
                deleteBlockElement(hoveredBlock);
              }
            }
          };

          const onRepositionBlocks = () => {
            positionHandleForBlock(selectedBlock ?? hoveredBlock);
            positionSelectionBox();
          };

          host.addEventListener("pointermove", onHostPointerMove);
          host.addEventListener("pointerleave", onHostPointerLeave);
          blockHandle.addEventListener("pointerenter", onHandleEnter);
          blockHandle.addEventListener("pointerleave", onHandleLeave);
          blockHandle.addEventListener("pointerdown", onHandlePointerDown);
          document.addEventListener("pointerdown", onDocumentPointerDown, true);
          document.addEventListener("keydown", onDocumentKeyDown, true);
          scrollEl?.addEventListener("scroll", onRepositionBlocks, { passive: true });
          window.addEventListener("resize", onRepositionBlocks);

          removeBlockListener = () => {
            host.removeEventListener("pointermove", onHostPointerMove);
            host.removeEventListener("pointerleave", onHostPointerLeave);
            blockHandle?.removeEventListener("pointerenter", onHandleEnter);
            blockHandle?.removeEventListener("pointerleave", onHandleLeave);
            blockHandle?.removeEventListener("pointerdown", onHandlePointerDown);
            document.removeEventListener("pointerdown", onDocumentPointerDown, true);
            document.removeEventListener("keydown", onDocumentKeyDown, true);
            scrollEl?.removeEventListener("scroll", onRepositionBlocks);
            window.removeEventListener("resize", onRepositionBlocks);
          };
        }
      },
      input: (value) => {
        lastBody.current = value;
        onBodyChangeRef.current(value);
        applyImageSizes();
      },
      customWysiwygToolbar: (type, popoverElement) => {
        if (type !== "image") return;
        const img = lastImageRef.current;
        if (!img || !img.isConnected) return;
        const group = document.createElement("span");
        group.className = styles.imgSizeGroup;
        const frag = (img.getAttribute("src") ?? "").match(/#w=(\d+)$/)?.[1];
        const current =
          frag === undefined
            ? "100"
            : ["25", "50", "75", "100"].includes(frag)
              ? frag
              : "";
        for (const pct of ["25", "50", "75", "100"]) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `${styles.imgSizeBtn}${
            pct === current ? ` ${styles.imgSizeBtnActive}` : ""
          }`;
          btn.textContent = `${pct}%`;
          btn.onclick = (event) => {
            event.preventDefault();
            event.stopPropagation();
            const base = (img.getAttribute("src") ?? "").replace(/#w=\d+$/, "");
            img.setAttribute("src", pct === "100" ? base : `${base}#w=${pct}`);
            for (const other of group.querySelectorAll("button")) {
              other.classList.toggle(styles.imgSizeBtnActive, other === btn);
            }
            lastBody.current = vditor.getValue();
            onBodyChangeRef.current(lastBody.current);
          };
          group.appendChild(btn);
        }
        popoverElement.appendChild(group);
      },
    });
    vditorRef.current = vditor;

    return () => {
      destroyed = true;
      removeImgListener?.();
      removeBlockListener?.();
      imgObserver?.disconnect();
      imgRO.disconnect();
      window.clearTimeout(hideTimer);
      window.clearTimeout(blockHideTimer);
      scrollEl?.removeEventListener("scroll", repositionFrame);
      window.removeEventListener("resize", repositionFrame);
      frame?.remove();
      frame = null;
      frameImg = null;
      blockHandle?.remove();
      blockHandle = null;
      blockSelectionBox?.remove();
      blockSelectionBox = null;
      blockDropLine?.remove();
      blockDropLine = null;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      vditorRef.current = null;
      readyRef.current = false;
      // Vditor init is async (i18n script load); mark destroyed so a pending
      // init bails out instead of stomping the next instance's DOM.
      (vditor as unknown as { isDestroyed: boolean }).isDestroyed = true;
      // The toolbar was moved out of .vditor; destroy() won't clean it up.
      vditor.vditor?.toolbar?.element?.remove();
      try {
        vditor.destroy();
      } catch {
        // Init may still be in flight; after() cleans up instead.
      }
    };
    // Recreate the editor when the note or edit mode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId, source]);

  useEffect(() => {
    if (lastBody.current === body) return;
    lastBody.current = body;
    if (readyRef.current) vditorRef.current?.setValue(body, true);
  }, [body]);

  useEffect(() => {
    if (!readyRef.current) return;
    if (disabled || reading) vditorRef.current?.disabled();
    else vditorRef.current?.enable();
  }, [disabled, reading]);

  // iOS Safari ignores viewport `interactive-widget`; while the editor is
  // focused on a narrow screen, expose the on-screen keyboard height as
  // --keyboard-inset so the page can shrink above it (see the mobile block
  // in notes-workspace.module.css).
  useEffect(() => {
    const host = containerRef.current;
    const vv = window.visualViewport;
    if (!host || !vv) return;
    const narrow = window.matchMedia("(max-width: 820px)");
    let listening = false;
    const update = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty("--keyboard-inset", `${Math.round(inset)}px`);
    };
    const start = () => {
      if (listening || !narrow.matches) return;
      listening = true;
      vv.addEventListener("resize", update);
      vv.addEventListener("scroll", update);
      update();
    };
    const stop = () => {
      if (!listening) return;
      listening = false;
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      document.documentElement.style.removeProperty("--keyboard-inset");
    };
    host.addEventListener("focusin", start);
    host.addEventListener("focusout", stop);
    return () => {
      stop();
      host.removeEventListener("focusin", start);
      host.removeEventListener("focusout", stop);
    };
  }, []);

  useLayoutEffect(() => {
    const title = titleRef.current;
    if (!title) return;
    const resize = () => {
      title.style.height = "auto";
      title.style.height = `${title.scrollHeight}px`;
    };
    resize();
    let width = title.clientWidth;
    const observer = new ResizeObserver(() => {
      if (title.clientWidth === width) return;
      width = title.clientWidth;
      resize();
    });
    observer.observe(title);
    return () => observer.disconnect();
  }, [title]);

  useLayoutEffect(() => {
    const row = titleRowRef.current;
    const editor = editorRef.current;
    if (!row || !editor) return;
    const measure = () => editor.style.setProperty("--note-title-h", `${row.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={editorRef} className={`${styles.editor} ${reading ? styles.editorReading : ""}`} onClickCapture={(event) => {
      const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="/notes/"]');
      if (!anchor || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const id = anchor.getAttribute("href")?.split("/")[2]?.split("#")[0];
      if (id && notes.some((note) => note.id === id)) { event.preventDefault(); event.stopPropagation(); onSelectNote(id); }
    }}>
      <div ref={toolbarSlotRef} className={styles.toolbarSlot} />
      {showTitle ? (
      <div ref={titleRowRef} className={styles.titleRow}>
        <textarea
          ref={titleRef}
          rows={1}
          maxLength={200}
          aria-label="页面标题"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              vditorRef.current?.focus();
            }
          }}
          className={styles.titleInput}
          value={title}
          disabled={disabled || reading}
          placeholder={titlePlaceholder ?? "未命名页面"}
          onChange={(event) => onTitleChange(event.target.value)}
        />
      </div>
      ) : null}

      <div ref={containerRef} className={styles.vditorHost} data-testid="note-block-editor" />
    </div>
  );
}
