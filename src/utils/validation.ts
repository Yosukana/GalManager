import { ValidationError } from "../errors";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function assertPositiveInteger(value: number, label: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${label}必须是正整数`);
  }
  return value;
}

export function validateRequiredString(
  value: string,
  label: string,
  maxLength = 500,
): string {
  const trimmed = value.trim();
  if (!trimmed) throw new ValidationError(`${label}不能为空`);
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${label}不能超过 ${maxLength} 个字符`);
  }
  return trimmed;
}

export function validateOptionalString(
  value: string | null | undefined,
  label: string,
  maxLength = 5000,
): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${label}不能超过 ${maxLength} 个字符`);
  }
  return trimmed;
}

export function validateDateString(
  value: string | null | undefined,
  label: string,
): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!DATE_PATTERN.test(trimmed)) {
    throw new ValidationError(`${label}必须是 YYYY-MM-DD 格式的日期`);
  }
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    throw new ValidationError(`${label}不是有效的日期`);
  }
  return trimmed;
}

export function validateIsoDateTime(
  value: string | null | undefined,
  label: string,
): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!ISO_DATETIME_PATTERN.test(trimmed) || Number.isNaN(Date.parse(trimmed))) {
    throw new ValidationError(`${label}必须是 ISO 8601 时间`);
  }
  return trimmed;
}

export function validateOptionalIntegerInRange(
  value: number | null | undefined,
  min: number,
  max: number,
  label: string,
): number | null {
  if (value == null) return null;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ValidationError(`${label}必须是 ${min}–${max} 之间的整数`);
  }
  return value;
}

export function validateOptionalNumber(
  value: number | null | undefined,
  label: string,
): number | null {
  if (value == null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ValidationError(`${label}必须是有效数字`);
  }
  return value;
}

/**
 * Normalizes a Windows path for storage and de-duplication:
 * forward slashes become backslashes, repeated separators collapse and
 * trailing separators are removed (drive roots such as `C:\` are preserved).
 */
export function normalizeWindowsPath(input: string, label = "路径"): string {
  const raw = input.trim();
  if (!raw) throw new ValidationError(`${label}不能为空`);
  if (raw.includes("\0")) throw new ValidationError(`${label}包含非法字符`);

  let path = raw.replace(/\//g, "\\");
  const isUnc = path.startsWith("\\\\");

  if (isUnc) {
    path = `\\\\${path.slice(2).replace(/\\{2,}/g, "\\")}`;
  } else {
    path = path.replace(/\\{2,}/g, "\\");
  }

  if (/^[A-Za-z]:\\$/.test(path)) return path;
  if (isUnc && /^\\\\[^\\]+\\[^\\]+\\?$/.test(path)) {
    return path.replace(/\\$/, "");
  }
  return path.replace(/\\+$/, "");
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export function sqlStringLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Case-insensitive storage key for Windows paths. Trailing separators are
 * already removed by `normalizeWindowsPath` except for drive roots.
 */
export function windowsPathKey(value: string): string {
  return normalizeWindowsPath(value).toLowerCase();
}

/** Returns the immediate parent path, or null for a drive/UNC root. */
export function getParentWindowsPath(value: string): string | null {
  const normalized = normalizeWindowsPath(value);
  if (/^[A-Za-z]:\\$/.test(normalized)) return null;
  if (/^\\\\[^\\]+\\[^\\]+$/.test(normalized)) return null;
  const index = normalized.lastIndexOf("\\");
  if (index < 0) return null;
  if (index === 2 && /^[A-Za-z]:\\/.test(normalized)) {
    return normalized.slice(0, 3);
  }
  if (index === 0) return null;
  return normalized.slice(0, index);
}

/** True when `child` is equal to or located below `parent`. */
export function isWindowsPathInside(parent: string, child: string): boolean {
  const parentKey = windowsPathKey(parent).replace(/\\+$/, "");
  const childKey = windowsPathKey(child).replace(/\\+$/, "");
  if (parentKey === childKey) return true;
  return childKey.startsWith(`${parentKey}\\`);
}
