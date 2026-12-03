function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function mediaUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    return;
  }
}

export function getMessageAttachments(metadata: unknown, messageType?: string) {
  const { attachments, sticker, sticker_id } = record(metadata);
  const history = record(attachments).data;
  const entries = Array.isArray(attachments) ? attachments : Array.isArray(history) ? history : [];
  const items = entries.map((entry) => {
    const { image_data, video_data, name, type, file_url, payload } = record(entry);
    const photo = record(image_data);
    const video = record(video_data);
    const stickerId = record(payload).sticker_id ?? record(entry).sticker_id ?? sticker_id;
    const isSticker = type === "sticker" || (type === "image" || image_data) && (messageType === "STICKER" || photo.render_as_sticker === true || Boolean(stickerId));
    const kind = isSticker ? "sticker" : image_data ? "image" : video_data ? "video" : type;
    if (kind !== "image" && kind !== "sticker" && kind !== "video" && kind !== "audio"
        && kind !== "file" && !file_url) return null;
    const url = mediaUrl(photo.url ?? video.url ?? file_url ?? record(payload).url);
    if (!url) return null;
    const label = typeof name === "string" && name.trim() ? name : kind === "image" ? "Photo" :
      kind === "video" ? "Video" : kind === "sticker" ? "Sticker" : kind === "audio" ? "Audio" : "Attachment";
    return { kind, url, label, preview: mediaUrl(photo.preview_url ?? video.preview_url) };
  }).filter((item) => item !== null);
  const stickerUrl = mediaUrl(sticker);
  if (stickerUrl) {
    // Meta history can expose the same sticker under both sticker and image_data.
    return [
      { kind: "sticker", url: stickerUrl, label: "Sticker", preview: undefined },
      ...items.filter((item) => item.kind !== "sticker" && item.kind !== "image"),
    ];
  }
  return [...new Map(items.map((item) => [item.url, item])).values()];
}

export type Attachment = ReturnType<typeof getMessageAttachments>[number] & { caption?: string };
