/** Paths returned by the Rust `resolve_paths` command. */
export interface AppPaths {
  exeDir: string;
  dataDir: string;
  dbPath: string;
  imagesDir: string;
  iconsDir: string;
  backupsDir: string;
  logsDir: string;
  portable: boolean;
}

/** Account names used by the Rust `secret_*` commands (Windows Credential Manager). */
export const CREDENTIAL_ACCOUNTS = {
  vndbToken: "vndb_token",
} as const;

export type CredentialAccount =
  (typeof CREDENTIAL_ACCOUNTS)[keyof typeof CREDENTIAL_ACCOUNTS];
