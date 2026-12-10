"use client";

import { usePathname } from "next/navigation";
import { NotesWorkspace } from "@/components/notes/notes-workspace";

/** Keep the editor, drafts, navigation and sidebar state alive between notes. */
export default function NotesLayout() {
  const pathname = usePathname();
  const segment = pathname.split("/")[2];
  return <NotesWorkspace initialId={segment && segment !== "trash" ? decodeURIComponent(segment) : null} initialTrash={segment === "trash"} />;
}
