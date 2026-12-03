import type { ProjectDTO } from "@/lib/types";

// The project workshop and task board use the same default scope and options.
export const PROJECT_STATUS_FILTERS = [
  { value: "active", label: "进行中" },
  { value: "done", label: "完成" },
  { value: "all", label: "全部" },
] as const;
export type ProjectStatusFilter = (typeof PROJECT_STATUS_FILTERS)[number]["value"];
export const DEFAULT_PROJECT_STATUS_FILTER: ProjectStatusFilter = "active";

export function filterProjectsByStatus<T extends Pick<ProjectDTO, "status">>(
  projects: readonly T[],
  filter: ProjectStatusFilter = DEFAULT_PROJECT_STATUS_FILTER,
): T[] {
  return projects.filter((project) => filter === "all" || project.status === filter);
}
