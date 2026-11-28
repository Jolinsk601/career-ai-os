/**
 * 任务产出的前端校验占位值。
 *
 * TODO(接口契约)：等后端确认附件大小/格式限制后，把这里的值改成最终值；
 * 同时把二进制附件真正上传的方案接上（当前反馈链路只提交文件元信息）。
 * 这里的限制只负责在页面上提前拦截明显不合规的文件，不能当作安全边界。
 */
export const TASK_SUBMISSION_LIMITS = {
  /** 文本答案最大字符数。 */
  textMaxLength: 500,
  /** 单次提交最多几个附件。 */
  maxFiles: 3,
  image: {
    maxBytes: 5 * 1024 * 1024,
    maxBytesLabel: "5MB",
    extensions: [".png", ".jpg", ".jpeg", ".webp"],
    label: "PNG / JPG / WebP",
  },
  word: {
    maxBytes: 10 * 1024 * 1024,
    maxBytesLabel: "10MB",
    extensions: [".doc", ".docx"],
    label: "Word（.doc / .docx）",
  },
} as const;

export const TASK_SUBMISSION_ACCEPT = [
  ...TASK_SUBMISSION_LIMITS.image.extensions,
  ...TASK_SUBMISSION_LIMITS.word.extensions,
].join(",");

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function getExtension(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index >= 0 ? fileName.slice(index).toLocaleLowerCase() : "";
}

export interface SubmissionFileCheck {
  accepted: File[];
  errors: string[];
}

/**
 * 校验用户选择的图片 / Word 附件：格式、单文件大小、文件数量。
 * 返回可以保留的文件和需要提示给用户的错误文案。
 */
export function checkSubmissionFiles(
  incoming: File[],
  existing: File[],
): SubmissionFileCheck {
  const accepted: File[] = [];
  const errors: string[] = [];
  const seen = new Set(
    existing.map((file) => `${file.name}:${file.size}:${file.lastModified}`),
  );

  for (const file of incoming) {
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const extension = getExtension(file.name);
    const isImage = (TASK_SUBMISSION_LIMITS.image.extensions as readonly string[]).includes(
      extension,
    );
    const isWord = (TASK_SUBMISSION_LIMITS.word.extensions as readonly string[]).includes(
      extension,
    );

    if (!isImage && !isWord) {
      errors.push(
        `「${file.name}」格式不支持，仅支持 ${TASK_SUBMISSION_LIMITS.image.label} 图片或 ${TASK_SUBMISSION_LIMITS.word.label} 文档。`,
      );
      continue;
    }

    const limit = isImage
      ? TASK_SUBMISSION_LIMITS.image
      : TASK_SUBMISSION_LIMITS.word;
    if (file.size > limit.maxBytes) {
      errors.push(
        `「${file.name}」${formatFileSize(file.size)}，超过${limit.maxBytesLabel}上限。`,
      );
      continue;
    }
    if (file.size === 0) {
      errors.push(`「${file.name}」是空文件，请重新选择。`);
      continue;
    }

    accepted.push(file);
  }

  if (existing.length + accepted.length > TASK_SUBMISSION_LIMITS.maxFiles) {
    return {
      accepted: accepted.slice(
        0,
        Math.max(0, TASK_SUBMISSION_LIMITS.maxFiles - existing.length),
      ),
      errors: [
        ...errors,
        `一次最多上传 ${TASK_SUBMISSION_LIMITS.maxFiles} 个附件。`,
      ],
    };
  }

  return { accepted, errors };
}
