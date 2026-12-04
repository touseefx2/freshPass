import i18n from "i18next";
import { getVideoMetaData } from "react-native-compressor";
import {
  API_BASE_URL,
  ApiService,
  checkInternetConnection,
  getAccountSuspendedMessage,
  showToast,
  signOutSuspendedAccount,
} from "@/src/services/api";
import Logger from "@/src/services/logger";
import { store } from "@/src/state/store";
import { prepareVideoForUpload } from "@/src/utils/prepareImageForUpload";
import {
  isUploadCancelled,
  UploadCancelledError,
} from "@/src/utils/uploadCancel";

/**
 * Multipart video upload with real byte progress (XMLHttpRequest), for the
 * Ambassador program (shared reels, member reels). Transport only: callers
 * prepare the file with `prepareSharedVideo` first.
 *
 * Errors carry `status` and `data` (the parsed JSON body) like ApiService
 * errors, so `getApiFieldError(err, field)` and `err.message` (the server's
 * message) work the same way. `mediaLibraryService.uploadVideo` is untouched.
 */

export type UploadVideoFile = { uri: string; name: string; type: string };

export type UploadVideoMultipartParams = {
  /** API path ("/api/shared-reels") or a full URL */
  url: string;
  fields: Record<string, string>;
  file: UploadVideoFile;
  /** Multipart field name for the file (default "file") */
  fileField?: string;
  /** Upload progress, 0..1 */
  onProgress?: (ratio: number) => void;
  /** Abort → the request stops and the promise rejects with UploadCancelledError */
  signal?: AbortSignal;
  /** Default 10 minutes */
  timeoutMs?: number;
};

export type UploadError = Error & {
  status?: number;
  data?: unknown;
  isTooLarge?: boolean;
  isNoInternet?: boolean;
  isSessionExpired?: boolean;
  /** Network error right away, before any upload progress (safe to retry) */
  failedBeforeSending?: boolean;
};

const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

function getUserToken(): string | null {
  try {
    return store.getState().user?.accessToken || null;
  } catch {
    return null;
  }
}

function buildUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_BASE_URL}${url.startsWith("/") ? url : `/${url}`}`;
}

function makeError(
  message: string,
  extra?: Partial<Omit<UploadError, "message" | "name">>,
): UploadError {
  return Object.assign(new Error(message), extra ?? {}) as UploadError;
}

function firstFieldError(data: unknown): string | null {
  const errors = (data as { errors?: Record<string, unknown> } | null)?.errors;
  if (!errors || typeof errors !== "object") return null;
  for (const value of Object.values(errors)) {
    if (Array.isArray(value) && typeof value[0] === "string") return value[0];
    if (typeof value === "string" && value) return value;
  }
  return null;
}

/** True when the upload (or preparing the file) was stopped on purpose. */
export function isUploadAbort(err: unknown): boolean {
  return isUploadCancelled(err);
}

/**
 * POST multipart/form-data with the user's token. Resolves with the parsed
 * JSON body of a 2xx answer.
 */
export async function uploadVideoMultipart(
  params: UploadVideoMultipartParams,
): Promise<any> {
  try {
    return await uploadOnce(params);
  } catch (error) {
    // Android can fail the first request on a stale connection before a byte
    // is sent; one quiet retry fixes it (nothing reached the server)
    if (!(error as UploadError)?.failedBeforeSending || params.signal?.aborted) {
      throw error;
    }
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    if (params.signal?.aborted) throw new UploadCancelledError();
    return uploadOnce(params);
  }
}

const RETRY_DELAY_MS = 600;
const INSTANT_FAIL_MS = 3000;

function uploadOnce(params: UploadVideoMultipartParams): Promise<any> {
  const {
    url,
    fields,
    file,
    fileField = "file",
    onProgress,
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = params;

  return new Promise((resolve, reject) => {
    const run = async () => {
      if (signal?.aborted) {
        reject(new UploadCancelledError());
        return;
      }
      const hasInternet = await checkInternetConnection();
      if (!hasInternet) {
        reject(makeError(i18n.t("mediaLibNoInternet"), { isNoInternet: true }));
        return;
      }
      const token = getUserToken();
      if (!token) {
        reject(makeError(i18n.t("mediaLibNotAuthenticated"), { status: 401 }));
        return;
      }
      if (signal?.aborted) {
        reject(new UploadCancelledError());
        return;
      }

      const formData = new FormData();
      Object.entries(fields).forEach(([key, value]) => {
        formData.append(key, value);
      });
      formData.append(fileField, {
        uri: file.uri,
        type: file.type,
        name: file.name,
      } as any);

      const xhr = new XMLHttpRequest();
      xhr.open("POST", buildUrl(url), true);
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.setRequestHeader("Accept", "application/json");
      xhr.timeout = timeoutMs;

      let bytesSent = 0;
      xhr.upload.onprogress = (event) => {
        bytesSent = Math.max(bytesSent, event.loaded || 0);
        if (!event.lengthComputable || !onProgress || event.total <= 0) return;
        onProgress(Math.min(1, event.loaded / event.total));
      };

      xhr.onload = () => {
        const status = xhr.status;
        let json: unknown = null;
        let parsed = false;
        try {
          json = JSON.parse(xhr.responseText || "");
          parsed = true;
        } catch {
          parsed = false;
        }

        if (status >= 200 && status < 300) {
          onProgress?.(1);
          resolve(parsed ? json : {});
          return;
        }

        // nginx refuses big bodies with an HTML 413 before the API sees them
        if (status === 413) {
          reject(
            makeError(i18n.t("srVideoTooLarge"), {
              status,
              data: parsed ? json : undefined,
              isTooLarge: true,
            }),
          );
          return;
        }

        if (status === 401) {
          // Same as every other API call: a dead token signs the user out
          ApiService.logoutWithoutApi().catch(() => {});
          showToast(
            i18n.t("sessionExpiredTitle"),
            i18n.t("sessionExpiredMessage"),
            "error",
          );
          reject(
            makeError(i18n.t("apiSvcErrSessionExpired"), {
              status,
              data: parsed ? json : undefined,
              isSessionExpired: true,
            }),
          );
          return;
        }

        if (!parsed) {
          reject(
            makeError(i18n.t("mediaLibUploadFailedStatus", { status }), {
              status,
            }),
          );
          return;
        }

        const suspended = getAccountSuspendedMessage({ status, data: json });
        if (suspended) {
          signOutSuspendedAccount(suspended).catch(() => {});
          reject(makeError(suspended, { status, data: json }));
          return;
        }

        const body = json as { message?: unknown; error?: unknown } | null;
        const message =
          (typeof body?.message === "string" && body.message) ||
          (typeof body?.error === "string" && body.error) ||
          firstFieldError(json) ||
          i18n.t("mediaLibUploadFailedStatus", { status });
        reject(makeError(message, { status, data: json }));
      };

      xhr.onerror = () => {
        reject(
          makeError(i18n.t("mediaLibUploadNetworkError"), {
            // Some phones never report progress: also require an instant
            // failure so a body that did reach the server is never sent twice
            failedBeforeSending:
              bytesSent === 0 && Date.now() - startedAt < INSTANT_FAIL_MS,
          }),
        );
      };
      xhr.ontimeout = () => {
        reject(makeError(i18n.t("mediaLibUploadTimedOut")));
      };

      const onAbort = () => xhr.abort();
      signal?.addEventListener("abort", onAbort);
      xhr.onloadend = () => signal?.removeEventListener("abort", onAbort);
      xhr.onabort = () => reject(new UploadCancelledError());
      if (signal?.aborted) {
        reject(new UploadCancelledError());
        return;
      }
      const startedAt = Date.now();
      xhr.send(formData);
    };

    run().catch((error) => {
      Logger.error("uploadVideoMultipart failed:", error);
      reject(error);
    });
  });
}

export type PreparedSharedVideo = UploadVideoFile & {
  /** Size of the file being sent (after compression), when known */
  width: number | null;
  height: number | null;
  /** Length read from the file when the picker did not give one */
  durationSeconds: number | null;
};

/**
 * Mild compression before upload, the same step reels use
 * (`prepareVideoForUpload`). Falls back to the original file when compression
 * fails. Width / height follow the file actually sent, keeping the picked
 * video's orientation.
 */
export async function prepareSharedVideo(
  uri: string,
  options?: {
    fileName?: string | null;
    mimeType?: string | null;
    width?: number | null;
    height?: number | null;
    durationSeconds?: number | null;
    /** Compression progress, 0..1 */
    onProgress?: (ratio: number) => void;
    signal?: AbortSignal;
  },
): Promise<PreparedSharedVideo> {
  const prepared = await prepareVideoForUpload(uri, {
    fileName: options?.fileName,
    mimeType: options?.mimeType,
    onProgress: options?.onProgress
      ? (percent) => options.onProgress?.(Math.min(1, percent / 100))
      : undefined,
    signal: options?.signal,
  });
  if (options?.signal?.aborted) throw new UploadCancelledError();

  let width = options?.width ?? null;
  let height = options?.height ?? null;
  let durationSeconds =
    options?.durationSeconds != null && options.durationSeconds > 0
      ? options.durationSeconds
      : null;

  const changed = prepared.uri !== uri;
  if (changed || durationSeconds == null) {
    try {
      const meta = await getVideoMetaData(prepared.uri);
      const metaDuration = Number(meta?.duration);
      if (durationSeconds == null && metaDuration > 0) {
        durationSeconds = metaDuration;
      }
      if (changed) {
        let w = Math.round(Number(meta?.width));
        let h = Math.round(Number(meta?.height));
        if (w > 0 && h > 0) {
          const portrait = width != null && height != null && width < height;
          const landscape = width != null && height != null && width > height;
          if ((portrait && w > h) || (landscape && w < h)) [w, h] = [h, w];
          width = w;
          height = h;
        }
      }
    } catch (error) {
      Logger.warn("Could not read prepared video info:", error);
    }
  }

  return {
    uri: prepared.uri,
    name: prepared.name,
    type: prepared.type,
    width,
    height,
    durationSeconds,
  };
}
