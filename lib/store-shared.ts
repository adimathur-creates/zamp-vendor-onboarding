// Pure helpers about runs that are safe to use in the browser (no file system).
import type { Status } from "./types";
export const finalStatus = (r: { override?: { status: Status }; decision?: { status: Status } }): Status | undefined =>
  r.override?.status ?? r.decision?.status;
