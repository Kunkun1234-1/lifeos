import { z } from "zod";

/**
 * McpServer only exports top-level ZodObject schemas; intersections/unions
 * otherwise silently become an empty object in tools/list. Publish their input
 * fields as an object and keep the original schema.parse in every handler for
 * cross-field refinements and discriminated-union validation.
 */
export function mcpInputSchema(schema: z.core.$ZodType): z.ZodObject {
  if (schema instanceof z.ZodObject) return schema;
  if (schema instanceof z.ZodIntersection) {
    const left = mcpInputSchema(schema.def.left).shape;
    const right = mcpInputSchema(schema.def.right).shape;
    const shape: Record<string, z.core.$ZodType> = { ...left };
    for (const [key, value] of Object.entries(right)) {
      shape[key] = left[key] && left[key] !== value ? z.intersection(left[key], value) : value;
    }
    return z.object(shape);
  }
  if (schema instanceof z.ZodDiscriminatedUnion || schema instanceof z.ZodUnion) {
    const branches = schema.options.map((option) => mcpInputSchema(option).shape);
    const shape: Record<string, z.core.$ZodType> = {};
    for (const key of new Set(branches.flatMap((branch) => Object.keys(branch)))) {
      const values = [...new Set(branches.map((branch) => branch[key]).filter(Boolean))];
      const field = values.length === 1 ? values[0] : z.union(values);
      shape[key] = branches.every((branch) => key in branch) ? field : z.optional(field);
    }
    return z.object(shape);
  }
  throw new Error(`Unsupported MCP input schema: ${schema._zod.def.type}`);
}
