import { invoke } from "@tauri-apps/api/core";
import type { CredentialAccount } from "../types/app";

export async function getCredential(
  account: CredentialAccount,
): Promise<string | null> {
  return invoke<string | null>("secret_get", { account });
}

export async function setCredential(
  account: CredentialAccount,
  value: string,
): Promise<void> {
  await invoke("secret_set", { account, value });
}

export async function deleteCredential(account: CredentialAccount): Promise<void> {
  await invoke("secret_delete", { account });
}
