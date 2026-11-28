import type { LocalRecord } from "@/lib/crm/types";
import { getWorkspaceClient } from "@/lib/supabase/crm-repository";
import { createClient } from "@/lib/supabase/client";
import { isCustomerStatus } from "@/lib/crm/contact-links";
import { validateAvatarFile, validateCustomerDocumentFile } from "@/lib/crm/customer-asset-validation";

export const customerDocumentCategories = [
  "Agreement / Contract",
  "Quotation",
  "Purchase / Order",
  "Invoice",
  "Payment",
  "Identity",
  "Project Photos",
  "Other",
] as const;

export type CustomerDocumentCategory = typeof customerDocumentCategories[number];
export type CustomerDocument = {
  documentId: string;
  customerId: string;
  workspaceId: string;
  fileName: string;
  filePath: string;
  mimeType: string;
  fileSize: number;
  category: CustomerDocumentCategory;
  uploadedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

const bucket = "crm-private";

function validateWorkspacePathSegment(workspaceId: string) {
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(workspaceId)) {
    throw new Error("This workspace ID cannot be safely used as a Storage path.");
  }
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isCustomerAssetPath(workspaceId: string, customerId: string, path: string, folder: "avatars" | "documents") {
  const extensions = folder === "avatars" ? "jpg|jpeg|png|webp" : "pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx";
  return new RegExp(
    `^workspaces/${escapeRegex(workspaceId)}/${escapeRegex(customerId)}/${folder}/[0-9a-fA-F-]{36}\\.(${extensions})$`,
  ).test(path);
}

function isCustomer(record: Pick<LocalRecord, "fields">) {
  return isCustomerStatus(record.fields.status, record.fields.customerStatus);
}

function mapDocument(row: Record<string, unknown>): CustomerDocument {
  return {
    documentId: String(row.document_id),
    customerId: String(row.customer_id),
    workspaceId: String(row.workspace_id),
    fileName: String(row.file_name),
    filePath: String(row.file_path),
    mimeType: String(row.mime_type),
    fileSize: Number(row.file_size),
    category: row.category as CustomerDocumentCategory,
    uploadedBy: typeof row.uploaded_by === "string" ? row.uploaded_by : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function safeFileName(fileName: string) {
  return fileName.split(/[\\/]/).pop()?.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 255) || "document";
}

export async function uploadCustomerAvatar(
  customer: LocalRecord,
  workspaceId: string,
  file: File,
): Promise<string> {
  validateAvatarFile(file);
  if (!isCustomer(customer)) throw new Error("Only an active Customer can have a Customer 360 photo.");
  validateWorkspacePathSegment(workspaceId);
  const { supabase } = await getWorkspaceClient(workspaceId);
  const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
  const path = `workspaces/${workspaceId}/${customer.id}/avatars/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: file.type,
    cacheControl: "3600",
    upsert: false,
  });
  if (error) throw new Error(`Could not upload the customer photo: ${error.message}`);
  return path;
}

export async function getCustomerAvatarUrls(
  workspaceId: string,
  customers: LocalRecord[],
): Promise<Map<string, string>> {
  validateWorkspacePathSegment(workspaceId);
  const paths = customers
    .filter(customer => isCustomer(customer) && customer.fields.avatarPath)
    .flatMap(customer => {
      const path = customer.fields.avatarPath;
      return path && isCustomerAssetPath(workspaceId, customer.id, path, "avatars") ? [path] : [];
    });
  if (!paths.length) return new Map();
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
  if (error) throw new Error(`Could not load customer photos: ${error.message}`);
  const failed = data?.find(item => item.error);
  if (failed?.error) throw new Error(`Could not load a customer photo: ${failed.error}`);
  return new Map((data ?? []).flatMap(item => item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : []));
}

export async function getCustomerAvatarUrl(
  workspaceId: string,
  customerId: string,
  path: string,
): Promise<string> {
  validateWorkspacePathSegment(workspaceId);
  if (!isCustomerAssetPath(workspaceId, customerId, path, "avatars")) {
    throw new Error("The customer photo path does not match this Customer 360 profile.");
  }
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (error) throw new Error(`Could not load the customer photo: ${error.message}`);
  return data.signedUrl;
}

export async function removeCustomerAsset(workspaceId: string, customerId: string, path: string): Promise<void> {
  validateWorkspacePathSegment(workspaceId);
  if (!isCustomerAssetPath(workspaceId, customerId, path, "avatars")
    && !isCustomerAssetPath(workspaceId, customerId, path, "documents")) {
    throw new Error("The customer asset path does not match this Customer 360 profile.");
  }
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) throw new Error(`Could not remove the customer file: ${error.message}`);
}

export async function listCustomerDocuments(
  workspaceId: string,
  customerId: string,
): Promise<CustomerDocument[]> {
  validateWorkspacePathSegment(workspaceId);
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase
    .from("customer_documents")
    .select("document_id, customer_id, workspace_id, file_name, file_path, mime_type, file_size, category, uploaded_by, created_at, updated_at")
    .eq("workspace_id", workspaceId)
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load customer documents: ${error.message}`);
  return (data ?? []).map(row => mapDocument(row as Record<string, unknown>));
}

export async function uploadCustomerDocument(
  workspaceId: string,
  customerId: string,
  file: File,
  category: CustomerDocumentCategory,
): Promise<CustomerDocument> {
  validateWorkspacePathSegment(workspaceId);
  const mimeType = validateCustomerDocumentFile(file);
  if (!customerDocumentCategories.includes(category)) throw new Error("Choose a valid document category.");
  const { supabase, userId } = await getWorkspaceClient(workspaceId);
  const { data: customer, error: customerError } = await supabase
    .from("crm_records")
    .select("id, module, fields, deleted_at")
    .eq("id", customerId)
    .eq("workspace_id", workspaceId)
    .in("module", ["leads", "contacts"])
    .is("deleted_at", null)
    .maybeSingle();
  if (customerError) throw new Error(`Could not verify the customer: ${customerError.message}`);
  if (!customer || !isCustomer({ fields: Object.fromEntries(Object.entries(customer.fields ?? {}).map(([key, value]) => [key, String(value ?? "")])) })) {
    throw new Error("This active workspace record is not a Customer.");
  }

  const documentId = crypto.randomUUID();
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const filePath = `workspaces/${workspaceId}/${customerId}/documents/${documentId}.${extension}`;
  const { error: uploadError } = await supabase.storage.from(bucket).upload(filePath, file, {
    contentType: mimeType,
    cacheControl: "3600",
    upsert: false,
  });
  if (uploadError) throw new Error(`Could not upload the customer document: ${uploadError.message}`);

  const { data, error: metadataError } = await supabase
    .from("customer_documents")
    .insert({
      document_id: documentId,
      customer_id: customerId,
      workspace_id: workspaceId,
      file_name: safeFileName(file.name),
      file_path: filePath,
      mime_type: mimeType,
      file_size: file.size,
      category,
      uploaded_by: userId,
    })
    .select("document_id, customer_id, workspace_id, file_name, file_path, mime_type, file_size, category, uploaded_by, created_at, updated_at")
    .single();
  if (metadataError) {
    const { error: cleanupError } = await supabase.storage.from(bucket).remove([filePath]);
    if (cleanupError) {
      throw new Error(`Document metadata could not be saved (${metadataError.message}), and its uploaded file could not be cleaned up (${cleanupError.message}).`);
    }
    throw new Error(`Document metadata could not be saved; the uploaded file was removed. ${metadataError.message}`);
  }
  return mapDocument(data as Record<string, unknown>);
}

export async function updateCustomerDocument(
  workspaceId: string,
  customerId: string,
  documentId: string,
  fileName: string,
  category: CustomerDocumentCategory,
): Promise<CustomerDocument> {
  validateWorkspacePathSegment(workspaceId);
  const cleanName = safeFileName(fileName.trim());
  if (cleanName.length > 255 || !customerDocumentCategories.includes(category)) {
    throw new Error("Enter a valid file name and document category.");
  }
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data: existing, error: findError } = await supabase
    .from("customer_documents")
    .select("file_path")
    .eq("document_id", documentId)
    .eq("workspace_id", workspaceId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (findError) throw new Error(`Could not verify this customer document: ${findError.message}`);
  if (!existing || !isCustomerAssetPath(workspaceId, customerId, existing.file_path, "documents")) {
    throw new Error("This customer document could not be verified in the active workspace.");
  }
  const storedExtension = existing.file_path.split(".").pop()?.toLowerCase();
  const requestedExtension = cleanName.split(".").pop()?.toLowerCase();
  if (!storedExtension || requestedExtension !== storedExtension) {
    throw new Error(`Keep the original .${storedExtension ?? "file"} extension when renaming this document.`);
  }
  const { data, error } = await supabase
    .from("customer_documents")
    .update({ file_name: cleanName, category })
    .eq("document_id", documentId)
    .eq("workspace_id", workspaceId)
    .eq("customer_id", customerId)
    .select("document_id, customer_id, workspace_id, file_name, file_path, mime_type, file_size, category, uploaded_by, created_at, updated_at")
    .maybeSingle();
  if (error) throw new Error(`Could not update the customer document: ${error.message}`);
  if (!data) throw new Error("This customer document could not be found in the active workspace.");
  return mapDocument(data as Record<string, unknown>);
}

export async function getCustomerDocumentUrl(
  workspaceId: string,
  customerId: string,
  filePath: string,
  download: string | false = false,
): Promise<string> {
  validateWorkspacePathSegment(workspaceId);
  if (!isCustomerAssetPath(workspaceId, customerId, filePath, "documents")) {
    throw new Error("The document path does not match this Customer 360 profile.");
  }
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(
    filePath,
    300,
    download ? { download } : undefined,
  );
  if (error) throw new Error(`Could not open the customer document: ${error.message}`);
  return data.signedUrl;
}

export async function deleteCustomerDocument(
  workspaceId: string,
  customerId: string,
  documentId: string,
): Promise<void> {
  validateWorkspacePathSegment(workspaceId);
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data: document, error: findError } = await supabase
    .from("customer_documents")
    .select("document_id, customer_id, workspace_id, file_name, file_path, mime_type, file_size, category, uploaded_by, created_at, updated_at")
    .eq("document_id", documentId)
    .eq("workspace_id", workspaceId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (findError) throw new Error(`Could not verify this customer document: ${findError.message}`);
  if (!document) throw new Error("This customer document could not be found in the active workspace.");
  if (!isCustomerAssetPath(workspaceId, customerId, document.file_path, "documents")) {
    throw new Error("This customer document has an invalid Storage path and cannot be deleted.");
  }

  const { data: file, error: downloadError } = await supabase.storage.from(bucket).download(document.file_path);
  if (downloadError) throw new Error(`Could not read the customer document before deletion: ${downloadError.message}`);
  const { error: storageError } = await supabase.storage.from(bucket).remove([document.file_path]);
  if (storageError) throw new Error(`Could not remove the document file: ${storageError.message}`);

  const { data: deleted, error } = await supabase
    .from("customer_documents")
    .delete()
    .eq("document_id", documentId)
    .eq("workspace_id", workspaceId)
    .eq("customer_id", customerId)
    .select("document_id")
    .maybeSingle();
  if (error || !deleted) {
    const { error: restoreError } = await supabase.storage.from(bucket).upload(document.file_path, file, {
      contentType: document.mime_type,
      cacheControl: "3600",
      upsert: false,
    });
    if (restoreError) {
      throw new Error(`Could not delete the document record (${error?.message ?? "record not found"}), and its file could not be restored (${restoreError.message}).`);
    }
    if (error) throw new Error(`The document file was restored, but its record could not be deleted: ${error.message}`);
    throw new Error("The document file was restored because its record could not be deleted.");
  }
}

export async function getUserAvatarUrl(userId: string, path: string): Promise<string> {
  if (!path.startsWith(`users/${userId}/`)) throw new Error("The profile photo path does not belong to this user.");
  const { data, error } = await createClient().storage.from(bucket).createSignedUrl(path, 3600);
  if (error) throw new Error(`Could not load the profile photo: ${error.message}`);
  return data.signedUrl;
}

export async function uploadUserAvatar(file: File): Promise<{ path: string; userId: string }> {
  validateAvatarFile(file);
  const { supabase, userId } = await getWorkspaceClientForUser();
  const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
  const path = `users/${userId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: file.type,
    cacheControl: "3600",
    upsert: false,
  });
  if (error) throw new Error(`Could not upload the profile photo: ${error.message}`);
  return { path, userId };
}

async function getWorkspaceClientForUser() {
  const supabase = createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) throw new Error(`Could not verify your account: ${error.message}`);
  if (!user) throw new Error("Sign in before uploading a profile photo.");
  return { supabase, userId: user.id };
}

export async function removeUserAvatar(userId: string, path: string): Promise<void> {
  if (!path.startsWith(`users/${userId}/`)) throw new Error("The profile photo path does not belong to this user.");
  const { error } = await createClient().storage.from(bucket).remove([path]);
  if (error) throw new Error(`Could not remove the profile photo: ${error.message}`);
}

export async function logUserAvatarActivity(
  userId: string,
  action: "upload" | "change" | "remove",
): Promise<void> {
  const { error } = await createClient().from("user_avatar_activity").insert({ user_id: userId, action });
  if (error) throw new Error(`The profile photo was saved but its audit entry could not be recorded: ${error.message}`);
}
