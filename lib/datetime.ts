function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatDateTime(input: Date | string): string {
  const date = typeof input === "string" ? new Date(input) : input;

  if (Number.isNaN(date.getTime())) {
    return typeof input === "string" ? input : "";
  }

  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  ].join(" ");
}

export function formatDateTimeForFile(input: Date | string): string {
  return formatDateTime(input).replace(" ", "_").replaceAll(":", "-");
}

export function isNormalizedDateTime(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value);
}

export function normalizeDateTime(value: string): string {
  return isNormalizedDateTime(value) ? value : formatDateTime(value);
}

export function currentDateTime(): string {
  return formatDateTime(new Date());
}
