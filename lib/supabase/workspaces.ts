import type { LocalRecord } from "@/lib/crm/types";
import { createClient } from "@/lib/supabase/client";

type ActiveWorkspace = Pick<LocalRecord, "id" | "name">;

function sessionErrorMessage(message: string) {
  return /expired|refresh token|invalid.*token/i.test(message)
    ? "Your session has expired. Sign in again."
    : "Could not verify your session. Please sign in again.";
}

async function getAuthenticatedClient() {
  const supabase = createClient();
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw new Error(sessionErrorMessage(error.message));
  if (!session) throw new Error("Sign in to access your Workspaces.");
  return { supabase, userId: session.user.id };
}

export async function listUserWorkspaces(): Promise<LocalRecord[]> {
  const { supabase, userId } = await getAuthenticatedClient();
  const { data: memberships, error: membershipError } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .eq("is_active", true);
  if (membershipError) throw new Error("Could not load Workspace memberships.");

  const workspaceIds = Array.from(new Set((memberships ?? []).map(membership => membership.workspace_id)));
  if (workspaceIds.length === 0) return [];

  const { data, error } = await supabase
    .from("workspaces")
    .select("id, name, business_category, description, created_at, updated_at")
    .in("id", workspaceIds);
  if (error) throw new Error("Could not load Workspaces.");

  return (data ?? []).map(workspace => {
    const now = new Date().toISOString();
    return {
      id: workspace.id,
      module: "workspaces",
      name: workspace.name,
      fields: { category: workspace.business_category ?? "", description: workspace.description ?? "" },
      createdAt: workspace.created_at ?? now,
      updatedAt: workspace.updated_at ?? workspace.created_at ?? now,
    };
  });
}

export async function createUserWorkspace(name: string, description: string, category: string): Promise<ActiveWorkspace> {
  const { supabase } = await getAuthenticatedClient();
  const slug = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "workspace";
  const { data, error } = await supabase.rpc("create_workspace_with_owner", {
    workspace_name: name,
    workspace_slug: slug,
    workspace_description: description || null,
    workspace_category: category || null,
  });
  if (error) throw new Error("Could not create the Workspace.");

  const id = typeof data === "string" ? data.trim() : "";
  if (!id) throw new Error("Could not confirm the new Workspace.");
  return { id, name };
}
