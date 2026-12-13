import { z } from "zod";

export function noteValidationError(error: z.ZodError) {
  const issue = error.issues.find(({ path }) => path.length > 0);
  return {
    error: issue ? `${String(issue.path[0])}: ${issue.message}` : "Invalid body",
    details: z.flattenError(error),
  };
}
