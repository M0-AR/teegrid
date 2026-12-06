import { z } from "zod";

const truthy = new Set(["true", "1", "yes", "on"]);
const falsy = new Set(["false", "0", "no", "off"]);

export const booleanQuery = z.preprocess((value) => {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();

    if (truthy.has(normalized)) {
      return true;
    }

    if (falsy.has(normalized)) {
      return false;
    }
  }

  return value;
}, z.boolean().default(false));
