import type { PolicyOptions, Severity } from "./types.js";

export interface Config {
  fields?: string[];
  idField?: string;
  failOn?: Severity | "never";
  policy?: PolicyOptions;
}

export const FAIL_ON = ["error", "warning", "info", "never"] as const;
const POLICY_KEYS: (keyof PolicyOptions)[] = [
  "anusvaraToAnusvara", "stripStrayZwnj", "stripZwsp", "fixSpacing",
];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fieldName(value: unknown, key: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${key}: expected a non-empty field name`);
  }
  return value;
}

export function parseConfig(text: string): Config {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("expected valid JSON");
  }
  if (!isObject(data)) throw new Error("expected a JSON object");

  const config: Config = {};
  for (const [key, value] of Object.entries(data)) {
    switch (key) {
      case "fields":
        if (!Array.isArray(value)) throw new Error("fields: expected an array of field names");
        config.fields = value.map((item, i) => fieldName(item, `fields[${i}]`));
        break;
      case "idField":
        config.idField = fieldName(value, key);
        break;
      case "failOn": {
        const level = FAIL_ON.find((option) => option === value);
        if (!level) throw new Error(`failOn: expected one of ${FAIL_ON.join(", ")}`);
        config.failOn = level;
        break;
      }
      case "policy":
        if (!isObject(value)) throw new Error("policy: expected an object of boolean options");
        config.policy = {};
        for (const [name, enabled] of Object.entries(value)) {
          const option = POLICY_KEYS.find((candidate) => candidate === name);
          if (!option) throw new Error(`policy.${name}: expected one of ${POLICY_KEYS.join(", ")}`);
          if (typeof enabled !== "boolean") throw new Error(`policy.${name}: expected true or false`);
          config.policy[option] = enabled;
        }
        break;
      default:
        throw new Error(`${key}: expected one of fields, idField, failOn, policy`);
    }
  }
  return config;
}
