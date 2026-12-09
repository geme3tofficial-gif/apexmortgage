export function isDemoModeEnabled(): boolean {
  return process.env.NODE_ENV !== "production";
}
