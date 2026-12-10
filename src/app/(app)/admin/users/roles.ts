import { ROLE_HELP, ROLE_LABEL } from "@/lib/format";

export const ROLE_OPTIONS = (["PROJECT_MANAGER", "SITE_STAFF", "ACCOUNTS", "DIRECTOR"] as const).map((role) => ({
  value: role,
  label: ROLE_LABEL[role],
  help: ROLE_HELP[role],
}));
