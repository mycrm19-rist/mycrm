const avatarMaxBytes = 5 * 1024 * 1024;
const documentMaxBytes = 25 * 1024 * 1024;

const documentTypes: Record<string, string[]> = {
  pdf: ["application/pdf"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  webp: ["image/webp"],
  doc: ["application/msword"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xls: ["application/vnd.ms-excel", "application/octet-stream"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ppt: ["application/vnd.ms-powerpoint"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
};

export function validateAvatarFile(file: Pick<File, "type" | "size">): void {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPG, PNG, or WEBP image.");
  }
  if (file.size === 0 || file.size > avatarMaxBytes) {
    throw new Error("Profile photos must be smaller than 5 MB.");
  }
}

export function validateCustomerDocumentFile(file: Pick<File, "name" | "type" | "size">): string {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const acceptedTypes = documentTypes[extension];
  if (!acceptedTypes || (file.type && file.type !== "application/octet-stream" && !acceptedTypes.includes(file.type))) {
    throw new Error("Choose a supported PDF, image, Word, Excel, or PowerPoint file.");
  }
  if (file.size === 0 || file.size > documentMaxBytes) {
    throw new Error("Documents must be smaller than 25 MB.");
  }
  const mimeType = acceptedTypes.find(type => type !== "application/octet-stream");
  if (!mimeType) throw new Error("Could not determine this document's file type.");
  return mimeType;
}
