import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse } from "axios";
import { Platform } from "react-native";
import {
  API_BASE_URL,
  checkInternetConnection,
  getAccessToken,
  getApiBearerToken,
} from "./api";
import {
  hairTryonEndpoints,
  socialMediaEndpoints,
  businessEndpoints,
  clientChatEndpoints,
  aiRequestsEndpoints,
} from "./endpoints";
import { ApiService } from "./api";
import Logger from "./logger";
import i18n from "i18next";
import {
  prepareImageForUpload,
  prepareImagesForUpload,
  prepareVideoForUpload,
} from "@/src/utils/prepareImageForUpload";

// Get AI Tool base URL from environment
const AI_TOOL_BASE_URL = process.env.EXPO_PUBLIC_AITOOL_API_BASE_URL || "";

// Create axios instance for AI tools with different baseURL
const aiToolClient: AxiosInstance = axios.create({
  baseURL: AI_TOOL_BASE_URL,
  timeout: 300000, // 5 minutes
  headers: {
    "Content-Type": "multipart/form-data",
  },
});

// The user's own login, read for every request: it changes on login, logout
// and account switch. The AI service refuses the guest token.
aiToolClient.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/**
 * Helper function to extract FormData contents for logging
 */
const extractFormDataForLogging = (formData: FormData): any => {
  const result: any = {};
  if (formData) {
    try {
      // Try to access FormData entries if available
      const formDataAny = formData as any;

      // Method 1: Try entries() if available
      if (formDataAny.entries) {
        for (const [key, value] of formDataAny.entries()) {
          if (!result[key]) {
            result[key] = [];
          }
          // Check if it's a file object
          if (value && typeof value === "object" && "uri" in value) {
            result[key].push({
              type: "file",
              uri: value.uri,
              name: value.name || "unknown",
              type_mime: value.type || "unknown",
            });
          } else {
            result[key].push(value);
          }
        }
        // Convert single item arrays to direct values for cleaner logs
        Object.keys(result).forEach((key) => {
          if (result[key].length === 1) {
            result[key] = result[key][0];
          }
        });
      } else if (formDataAny._parts) {
        // Method 2: React Native FormData uses _parts internally
        formDataAny._parts.forEach((part: any[]) => {
          const key = part[0];
          const value = part[1];

          if (!result[key]) {
            result[key] = [];
          }

          // Check if it's a file object
          if (value && typeof value === "object" && "uri" in value) {
            result[key].push({
              type: "file",
              uri: value.uri,
              name: value.name || "unknown",
              type_mime: value.type || "unknown",
            });
          } else {
            result[key].push(value);
          }
        });
        // Convert single item arrays to direct values for cleaner logs
        Object.keys(result).forEach((key) => {
          if (result[key].length === 1) {
            result[key] = result[key][0];
          }
        });
      } else {
        // Fallback: Just indicate FormData exists
        result._note = "FormData exists but cannot extract contents";
      }
    } catch (error) {
      result._error = "Failed to extract FormData contents";
    }
  }
  return result;
};

/**
 * Helper functions for API logging
 */
const logAiToolRequest = (
  method: string,
  endpoint: string,
  formData?: FormData,
) => {
  if (__DEV__) {
    const fullUrl = `${AI_TOOL_BASE_URL}${endpoint}`;
    const logData: any = {
      url: fullUrl,
      endpoint: endpoint,
      baseURL: AI_TOOL_BASE_URL,
    };

    if (formData) {
      logData.body = extractFormDataForLogging(formData);
    }

    Logger.log(
      `🚀 AI Tool ${method} Request:`,
      JSON.stringify(logData, null, 2),
    );
  }
};

const logAiToolResponse = (
  method: string,
  endpoint: string,
  status: number,
  data: any,
) => {
  if (__DEV__) {
    const fullUrl = `${AI_TOOL_BASE_URL}${endpoint}`;
    Logger.log(`✅ AI Tool ${method} Response:`, {
      url: fullUrl,
      status: status,
      data: JSON.stringify(data),
    });
  }
};

const logAiToolError = (method: string, endpoint: string, error: any) => {
  if (__DEV__) {
    const fullUrl = `${AI_TOOL_BASE_URL}${endpoint}`;
    Logger.error(`❌ AI Tool ${method} Error:`, {
      url: fullUrl,
      error: error.message,
      status: error.response?.status,
      data: error.response?.data,
    });
  }
};

/**
 * Get readable error message from API response
 */
const getErrorMessage = (error: any): string => {
  // Handle network errors
  if (!error.response) {
    if (error.code === "ECONNABORTED") {
      return i18n.t("apiSvcErrTimeout");
    }
    if (error.message === "Network Error") {
      return i18n.t("apiSvcErrNetwork");
    }
    return i18n.t("apiSvcErrCannotConnect");
  }

  const { status, data } = error.response;

  // Handle specific status codes
  switch (status) {
    case 400:
      return (
        data?.detail ||
        data?.message ||
        data?.error ||
        i18n.t("apiSvcErrInvalidRequest")
      );
    case 401:
      return i18n.t("apiSvcErrSessionExpired");
    case 403:
      return i18n.t("apiSvcErrNoPermission");
    case 404:
      return (
        data?.detail ||
        data?.message ||
        data?.error ||
        i18n.t("apiSvcErrNotFound")
      );
    case 422:
      // detail can be an object (e.g. beard_style 422 with the valid slugs)
      return (
        (typeof data?.detail === "string"
          ? data.detail
          : data?.detail?.message) ||
        data?.message ||
        data?.error ||
        i18n.t("apiSvcErrValidation")
      );
    case 429:
      return i18n.t("apiSvcErrTooManyRequests");
    case 500:
      return i18n.t("apiSvcErrServer");
    case 502:
      return i18n.t("apiSvcErrBadGateway");
    case 503:
      return i18n.t("apiSvcErrUnavailable");
    default:
      return (
        data?.detail ||
        data?.message ||
        data?.error ||
        i18n.t("apiSvcErrStatus", { status })
      );
  }
};

/** Service line item inside a generated subscription plan (api/subscription/generate). */
export interface GeneratedSubscriptionPlanService {
  id: number;
  name: string;
  description: string;
  count: number;
}

/** Single plan from api/subscription/generate after normalization. */
export interface GeneratedSubscriptionPlanNormalized {
  tier: string;
  name: string;
  monthly_price: number;
  currency: string;
  visits_included: number;
  services_included: GeneratedSubscriptionPlanService[];
  recommended_for: string;
}

export interface GenerateSubscriptionResponse {
  status: string;
  business_id?: number;
  generated_plans: GeneratedSubscriptionPlanNormalized[];
}

const normalizeGeneratedPlanService = (
  raw: any,
): GeneratedSubscriptionPlanService => {
  const id = Number(raw?.id);
  const countRaw =
    typeof raw?.count === "number"
      ? raw.count
      : typeof raw?.quantity === "number"
        ? raw.quantity
        : 1;
  const count = Number.isFinite(countRaw) && countRaw > 0 ? countRaw : 1;
  return {
    id: Number.isFinite(id) ? id : 0,
    name: String(raw?.name ?? ""),
    description: String(raw?.description ?? ""),
    count,
  };
};

const normalizeGeneratedPlan = (
  raw: any,
): GeneratedSubscriptionPlanNormalized => {
  const visitsRaw =
    raw?.visits_included ?? raw?.visits_per_month ?? raw?.visits;
  const visitsNum = Number(visitsRaw);
  const servicesRaw = raw?.services_included ?? raw?.services ?? [];
  return {
    tier: String(raw?.tier ?? ""),
    name: String(raw?.name ?? ""),
    monthly_price: Number(raw?.monthly_price ?? raw?.price ?? 0),
    currency: String(raw?.currency ?? "USD"),
    visits_included: Number.isFinite(visitsNum) ? visitsNum : 0,
    services_included: (Array.isArray(servicesRaw) ? servicesRaw : []).map(
      normalizeGeneratedPlanService,
    ),
    recommended_for: String(raw?.recommended_for ?? ""),
  };
};

export const normalizeGenerateSubscriptionResponse = (
  raw: any,
): GenerateSubscriptionResponse => ({
  status: String(raw?.status ?? ""),
  business_id: raw?.business_id != null ? Number(raw.business_id) : undefined,
  generated_plans: Array.isArray(raw?.generated_plans)
    ? raw.generated_plans.map(normalizeGeneratedPlan)
    : [],
});

/** Category (+ gender for hair categories) chosen before a try-on */
export type TryOnChoice = {
  category?: string | null;
  gender?: "male" | "female" | null;
  /** Men on a hair category: beard slug when Beard & Mustache is checked */
  beardStyle?: string | null;
  /** Women on a hair category: makeup slug when Makeup is checked */
  makeupStyle?: string | null;
  /** false = beard / makeup only (Hairstyle unchecked) */
  includeHairstyle?: boolean;
};

const appendTryOnChoice = (formData: FormData, choice?: TryOnChoice) => {
  if (!choice?.category) return;
  formData.append("category", choice.category);
  if (choice.gender) formData.append("gender", choice.gender);
  if (choice.beardStyle) formData.append("beard_style", choice.beardStyle);
  if (choice.makeupStyle) formData.append("makeup_style", choice.makeupStyle);
  if (
    (choice.beardStyle || choice.makeupStyle) &&
    choice.includeHairstyle === false
  ) {
    formData.append("include_hairstyle", "false");
  }
};

/**
 * AI Tools Service
 * Handles API calls for AI tools (Hair Tryon, Generate Post, Collage, Reel)
 */
export class AiToolsService {
  /**
   * Start Hair Pipeline (background job for haircut recommendations)
   * @param sourceImageUri - URI of the source image
   * @param userId - User ID for tracking the request
   * @returns Promise with { status, job_id, message, estimated_time_minutes }
   */
  static async startHairPipeline(
    sourceImageUri: string,
    userId: number,
    choice?: TryOnChoice,
  ): Promise<{
    status: string;
    job_id: string;
    message: string;
    estimated_time_minutes: number;
  }> {
    const hasInternet = await checkInternetConnection();
    if (!hasInternet) {
      const error = new Error(i18n.t("apiSvcErrNoInternet"));
      (error as any).isNoInternet = true;
      logAiToolError("POST", hairTryonEndpoints.hairPipeline, error);
      throw error;
    }

    const endpoint = hairTryonEndpoints.hairPipeline;
    const formData = new FormData();

    const prepared = await prepareImageForUpload(
      sourceImageUri,
      "source_image",
    );
    formData.append("source_image", prepared as any);

    formData.append("user_id", userId.toString());
    appendTryOnChoice(formData, choice);

    logAiToolRequest("POST", endpoint, formData);

    try {
      const response: AxiosResponse = await aiToolClient.post(
        endpoint,
        formData,
      );
      logAiToolResponse("POST", endpoint, response.status, response.data);
      return response.data;
    } catch (error: any) {
      logAiToolError("POST", endpoint, error);
      const errorMessage = getErrorMessage(error);
      const customError = new Error(errorMessage);
      (customError as any).status = error.response?.status;
      (customError as any).data = error.response?.data;
      (customError as any).isNoInternet = error.isNoInternet;
      throw customError;
    }
  }

  /**
   * Get AI request by Job ID (main FreshPass API: GET /api/ai-requests/{job_id})
   * @param jobId - Job ID
   * @returns Promise with { data: { job_id, status, response?, ... } }
   */
  static async getAiRequestByJobId(jobId: string): Promise<{
    data: {
      job_id: string;
      status: string;
      response?: {
        images?: {
          front?: { url?: string };
          left?: { url?: string };
          right?: { url?: string };
          back?: { url?: string };
        };
        job_type?: string;
      };
      message?: string;
    };
  }> {
    const hasInternet = await checkInternetConnection();
    if (!hasInternet) {
      const error = new Error(i18n.t("apiSvcErrNoInternet"));
      (error as any).isNoInternet = true;
      throw error;
    }
    const endpoint = aiRequestsEndpoints.getByJobId(jobId);
    return ApiService.get(endpoint);
  }

  /**
   * Generate Hair Tryon
   * @param sourceImageUri - URI of the source image
   * @param prompt - Hairstyle description prompt
   * @param generateAllViews - Whether to generate all views (default: true)
   * @param userId - User ID for tracking the request
   * @returns Promise with response data
   */
  static async generateHairTryon(
    sourceImageUri: string,
    prompt: string,
    generateAllViews: boolean = true,
    userId: number,
    choice?: TryOnChoice,
  ): Promise<any> {
    // Check internet connection
    const hasInternet = await checkInternetConnection();
    if (!hasInternet) {
      const error = new Error(i18n.t("apiSvcErrNoInternet"));
      (error as any).isNoInternet = true;
      logAiToolError("POST", hairTryonEndpoints.generateWithReplicate, error);
      throw error;
    }

    const endpoint = hairTryonEndpoints.generateWithReplicate;
    const formData = new FormData();

    // Add source_image (JPEG-converted for iPhone HEIC)
    const prepared = await prepareImageForUpload(
      sourceImageUri,
      "source_image",
    );
    formData.append("source_image", prepared as any);

    // Add prompt
    formData.append("prompt", prompt.trim());

    // Add generate_all_views
    formData.append("generate_all_views", generateAllViews.toString());

    formData.append("user_id", userId.toString());
    appendTryOnChoice(formData, choice);

    logAiToolRequest("POST", endpoint, formData);

    try {
      const response: AxiosResponse = await aiToolClient.post(
        endpoint,
        formData,
      );
      logAiToolResponse("POST", endpoint, response.status, response.data);
      return response.data;
    } catch (error: any) {
      logAiToolError("POST", endpoint, error);
      const errorMessage = getErrorMessage(error);
      const customError = new Error(errorMessage);
      (customError as any).status = error.response?.status;
      (customError as any).data = error.response?.data;
      (customError as any).isNoInternet = error.isNoInternet;
      throw customError;
    }
  }

  /**
   * Generate Post
   * @param businessId - Business ID
   * @param imageUri - URI of the image
   * @param userId - User ID for tracking the request
   * @returns Promise with response data
   */
  static async generatePost(
    businessId: string,
    imageUri: string,
    userId: number,
  ): Promise<any> {
    // Check internet connection
    const hasInternet = await checkInternetConnection();
    if (!hasInternet) {
      const error = new Error(i18n.t("apiSvcErrNoInternet"));
      (error as any).isNoInternet = true;
      logAiToolError("POST", socialMediaEndpoints.generatePost, error);
      throw error;
    }

    const endpoint = socialMediaEndpoints.generatePost;
    const formData = new FormData();

    // Add business_id
    formData.append("business_id", businessId.toString());

    formData.append("user_id", userId.toString());

    // Add image (JPEG-converted for iPhone HEIC)
    const prepared = await prepareImageForUpload(imageUri, "post_image");
    formData.append("image", prepared as any);

    logAiToolRequest("POST", endpoint, formData);

    try {
      const response: AxiosResponse = await aiToolClient.post(
        endpoint,
        formData,
      );
      logAiToolResponse("POST", endpoint, response.status, response.data);
      return response.data;
    } catch (error: any) {
      logAiToolError("POST", endpoint, error);
      const errorMessage = getErrorMessage(error);
      const customError = new Error(errorMessage);
      (customError as any).status = error.response?.status;
      (customError as any).data = error.response?.data;
      (customError as any).isNoInternet = error.isNoInternet;
      throw customError;
    }
  }

  /**
   * Generate Collage
   * @param businessId - Business ID
   * @param imageUris - Array of image URIs
   * @param userId - User ID for tracking the request
   * @returns Promise with response data
   */
  static async generateCollage(
    businessId: string,
    imageUris: string[],
    userId: number,
  ): Promise<any> {
    // Check internet connection
    const hasInternet = await checkInternetConnection();
    if (!hasInternet) {
      const error = new Error(i18n.t("apiSvcErrNoInternet"));
      (error as any).isNoInternet = true;
      logAiToolError("POST", socialMediaEndpoints.generateCollage, error);
      throw error;
    }

    const endpoint = socialMediaEndpoints.generateCollage;
    const formData = new FormData();

    // Add business_id
    formData.append("business_id", businessId.toString());

    formData.append("user_id", userId.toString());

    // Add images (JPEG-converted for iPhone HEIC)
    const preparedImages = await prepareImagesForUpload(
      imageUris,
      "collage_image",
    );
    preparedImages.forEach((file) => {
      formData.append("images", file as any);
    });

    logAiToolRequest("POST", endpoint, formData);

    try {
      const response: AxiosResponse = await aiToolClient.post(
        endpoint,
        formData,
      );
      logAiToolResponse("POST", endpoint, response.status, response.data);
      return response.data;
    } catch (error: any) {
      logAiToolError("POST", endpoint, error);
      const errorMessage = getErrorMessage(error);
      const customError = new Error(errorMessage);
      (customError as any).status = error.response?.status;
      (customError as any).data = error.response?.data;
      (customError as any).isNoInternet = error.isNoInternet;
      throw customError;
    }
  }

  /**
   * Generate Reel
   * @param businessId - Business ID
   * @param mediaFiles - Array of media file objects with uri and type
   * @param userId - User ID for tracking the request
   * @param backgroundMusicUri - Optional background music URI
   * @param backgroundMusicName - Optional background music name
   * @returns Promise with response data
   */
  static async generateReel(
    businessId: string,
    mediaFiles: Array<{ uri: string; type: "image" | "video" }>,
    userId: number,
    backgroundMusicUri?: string,
    backgroundMusicName?: string,
  ): Promise<any> {
    // Check internet connection
    const hasInternet = await checkInternetConnection();
    if (!hasInternet) {
      const error = new Error(i18n.t("apiSvcErrNoInternet"));
      (error as any).isNoInternet = true;
      logAiToolError("POST", socialMediaEndpoints.generateReel, error);
      throw error;
    }

    const endpoint = socialMediaEndpoints.generateReel;
    const formData = new FormData();

    // Add business_id
    formData.append("business_id", businessId.toString());

    formData.append("user_id", userId.toString());

    // Images JPEG-converted; videos mildly compressed before upload
    for (let index = 0; index < mediaFiles.length; index++) {
      const media = mediaFiles[index];
      if (media.type === "video") {
        const prepared = await prepareVideoForUpload(media.uri, {
          fileName: `reel_video_${index}.mp4`,
        });
        formData.append("media_files", {
          uri: prepared.uri,
          type: prepared.type,
          name: prepared.name,
        } as any);
      } else {
        const prepared = await prepareImageForUpload(
          media.uri,
          `reel_image_${index}`,
        );
        formData.append("media_files", prepared as any);
      }
    }

    // Add background_music if provided
    if (backgroundMusicUri) {
      const fileExtension =
        backgroundMusicUri.split(".").pop()?.toLowerCase() || "mp3";
      const fileName =
        backgroundMusicName || `background_music.${fileExtension}`;
      const mimeType =
        fileExtension === "mp3"
          ? "audio/mpeg"
          : fileExtension === "wav"
            ? "audio/wav"
            : fileExtension === "m4a"
              ? "audio/mp4"
              : "audio/mpeg";

      formData.append("background_music", {
        uri: backgroundMusicUri,
        type: mimeType,
        name: fileName,
      } as any);
    }

    logAiToolRequest("POST", endpoint, formData);

    try {
      const response: AxiosResponse = await aiToolClient.post(
        endpoint,
        formData,
      );
      logAiToolResponse("POST", endpoint, response.status, response.data);
      return response.data;
    } catch (error: any) {
      logAiToolError("POST", endpoint, error);
      const errorMessage = getErrorMessage(error);
      const customError = new Error(errorMessage);
      (customError as any).status = error.response?.status;
      (customError as any).data = error.response?.data;
      (customError as any).isNoInternet = error.isNoInternet;
      throw customError;
    }
  }

  /**
   * Generate Subscription Plans
   * @param businessId - Business ID
   * @returns Promise with response data
   */
  static async generateSubscription(
    businessId: number,
  ): Promise<GenerateSubscriptionResponse> {
    // Check internet connection
    const hasInternet = await checkInternetConnection();
    if (!hasInternet) {
      const error = new Error(i18n.t("apiSvcErrNoInternet"));
      (error as any).isNoInternet = true;
      logAiToolError("POST", businessEndpoints.generateSubscription, error);
      throw error;
    }

    const endpoint = businessEndpoints.generateSubscription;
    const formData = new FormData();

    // Add business_id
    formData.append("business_id", businessId.toString());

    logAiToolRequest("POST", endpoint, formData);

    try {
      const response: AxiosResponse = await aiToolClient.post(
        endpoint,
        formData,
      );
      logAiToolResponse("POST", endpoint, response.status, response.data);
      return normalizeGenerateSubscriptionResponse(response.data);
    } catch (error: any) {
      logAiToolError("POST", endpoint, error);
      const errorMessage = getErrorMessage(error);
      const customError = new Error(errorMessage);
      (customError as any).status = error.response?.status;
      (customError as any).data = error.response?.data;
      (customError as any).isNoInternet = error.isNoInternet;
      throw customError;
    }
  }

  /**
   * Stream Chat with AI Assistant
   * @param sessionId - Session ID for the chat
   * @param message - User message
   * @param businessId - Optional Business ID
   * @param onToken - Callback function called for each token received
   * @param onComplete - Callback function called when stream is complete
   * @param onError - Callback function called on error
   * @returns Promise that resolves when stream is complete
   */
  static async streamChat(
    sessionId: string,
    message: string,
    businessId: string | null,
    latitude: number | null,
    longitude: number | null,
    onToken: (token: string) => void,
    onComplete: (fullResponse: string, newSessionId: string) => void,
    onError: (error: Error) => void,
  ): Promise<void> {
    // Check internet connection
    const hasInternet = await checkInternetConnection();
    if (!hasInternet) {
      const error = new Error(i18n.t("apiSvcErrNoInternet"));
      (error as any).isNoInternet = true;
      onError(error);
      return;
    }

    const endpoint = clientChatEndpoints.chatStream;
    // Fix double slash in URL
    // Goes through the Laravel proxy (not the AI API) so the server fills
    // user_id/user_name from the user's own token — they can't be faked.
    const baseUrl = API_BASE_URL;
    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const fullUrl = `${baseUrl}${cleanEndpoint}`;

    // Prepare request body as URL-encoded form data
    const formData = new URLSearchParams();
    formData.append("session_id", sessionId);
    formData.append("message", message);

    // Add business_id only if provided and not null
    if (businessId && businessId.trim() !== "") {
      formData.append("business_id", businessId);
    }

    // Saved app location (same as Home/Deals) — never asks permission here
    const hasLocation = latitude != null && longitude != null;
    if (hasLocation) {
      formData.append("latitude", String(latitude));
      formData.append("longitude", String(longitude));
    }

    if (__DEV__) {
      const bodyObj: any = {
        session_id: sessionId,
        message: message,
      };
      if (businessId && businessId.trim() !== "") {
        bodyObj.business_id = businessId;
      }
      if (hasLocation) {
        bodyObj.latitude = latitude;
        bodyObj.longitude = longitude;
      }
      Logger.log(
        `🚀 AI Stream Chat Request:`,
        JSON.stringify({ url: fullUrl, body: bodyObj }, null, 2),
      );
    }

    try {
      // Use XMLHttpRequest for React Native (React Native doesn't support ReadableStream)
      // This mimics the web fetch + ReadableStream pattern but uses XMLHttpRequest
      return new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        let fullResponse = "";
        let newSessionId = sessionId;
        let processedLength = 0;
        let buffer = "";
        let hasReceivedData = false;
        const startTime = Date.now();
        const TIMEOUT_MS = 30000; // 30 seconds timeout

        xhr.open("POST", fullUrl, true);
        xhr.setRequestHeader(
          "Content-Type",
          "application/x-www-form-urlencoded",
        );
        xhr.setRequestHeader("Accept", "text/event-stream");
        xhr.setRequestHeader("Authorization", `Bearer ${getApiBearerToken()}`);
        xhr.responseType = "text";

        // Polling interval to check for new data (React Native doesn't support streaming events)
        let pollingInterval: ReturnType<typeof setInterval> | null = null;
        let isComplete = false;

        const processSSEEvents = (text: string) => {
          buffer += text;
          // Normalize newlines
          buffer = buffer.replace(/\r\n/g, "\n");

          // Process events separated by \n\n (SSE format)
          let eventEnd: number;
          while ((eventEnd = buffer.indexOf("\n\n")) !== -1) {
            const rawEvent = buffer.slice(0, eventEnd);
            buffer = buffer.slice(eventEnd + 2);

            if (!rawEvent.trim()) continue;

            const lines = rawEvent.split("\n");
            for (const line of lines) {
              if (!line.trim()) continue;

              if (__DEV__) {
                Logger.log("SSE line:", line);
              }

              // Handle both "data: " and "data: data: " prefixes
              let dataStr = "";
              if (line.startsWith("data: data: ")) {
                dataStr = line.slice(12).trim();
              } else if (line.startsWith("data: ")) {
                dataStr = line.slice(6).trim();
              } else {
                continue;
              }

              if (!dataStr) continue;

              try {
                const parsed = JSON.parse(dataStr);

                if (__DEV__) {
                  Logger.log("Parsed SSE data:", parsed);
                }

                // 1) Token chunks during streaming
                if (parsed.token) {
                  fullResponse += parsed.token;
                  onToken(parsed.token);
                  hasReceivedData = true;
                }

                // 2) Completion event: done === true
                if (parsed.done) {
                  // Update session id from completion event
                  if (parsed.session_id) {
                    newSessionId = parsed.session_id;
                  }

                  // Ensure full response is reflected if provided
                  if (parsed.full_response) {
                    fullResponse =
                      typeof parsed.full_response === "string"
                        ? parsed.full_response
                        : fullResponse;
                  }

                  isComplete = true;
                  if (pollingInterval) {
                    clearInterval(pollingInterval);
                    pollingInterval = null;
                  }

                  if (__DEV__) {
                    Logger.log(`✅ AI Stream Chat Complete:`, {
                      fullResponse,
                      newSessionId,
                    });
                  }

                  onComplete(fullResponse, newSessionId);
                  resolve();
                  return;
                }

                // 3) Session ID may also arrive independently
                if (parsed.session_id && !parsed.done) {
                  newSessionId = parsed.session_id;
                }

                // 4) Error event inside stream
                if (parsed.error || parsed.detail) {
                  const errorMessage =
                    parsed.detail ||
                    parsed.message ||
                    parsed.error ||
                    i18n.t("anErrorOccurred");
                  if (__DEV__) {
                    Logger.error("AI API error:", parsed);
                  }
                  isComplete = true;
                  if (pollingInterval) {
                    clearInterval(pollingInterval);
                    pollingInterval = null;
                  }
                  const error = new Error(errorMessage);
                  (error as any).status = xhr.status || 500;
                  reject(error);
                  return;
                }
              } catch (e) {
                // If not JSON, treat as plain text token (fallback)
                if (dataStr.trim()) {
                  if (__DEV__) {
                    Logger.log("Non-JSON data:", dataStr);
                  }
                  fullResponse += dataStr;
                  onToken(dataStr);
                  hasReceivedData = true;
                }
              }
            }
          }
        };

        const checkForNewData = () => {
          if (isComplete) return;

          // Check for timeout
          if (Date.now() - startTime > TIMEOUT_MS && !hasReceivedData) {
            if (__DEV__) {
              Logger.error("Stream timeout - no data received");
            }
            isComplete = true;
            if (pollingInterval) {
              clearInterval(pollingInterval);
              pollingInterval = null;
            }
            const error = new Error(i18n.t("apiSvcErrStreamTimeout"));
            (error as any).status = 408;
            reject(error);
            return;
          }

          try {
            if (xhr.responseText && typeof xhr.responseText === "string") {
              const currentLength = xhr.responseText.length;
              if (currentLength > processedLength) {
                const newData = xhr.responseText.substring(processedLength);
                processedLength = currentLength;
                processSSEEvents(newData);
              }
            }
          } catch (e) {
            if (__DEV__) {
              Logger.log("Error checking for new data:", e);
            }
          }
        };

        // Start polling for new data
        pollingInterval = setInterval(checkForNewData, 50); // Check every 50ms

        xhr.onreadystatechange = () => {
          checkForNewData();

          if (xhr.readyState === XMLHttpRequest.DONE || xhr.readyState === 4) {
            // Stop polling
            if (pollingInterval) {
              clearInterval(pollingInterval);
              pollingInterval = null;
            }
            isComplete = true;

            // Process any remaining data
            checkForNewData();

            if (xhr.status >= 200 && xhr.status < 300) {
              if (!hasReceivedData) {
                if (__DEV__) {
                  Logger.warn("Stream ended without receiving any data");
                }
                // Still complete with empty response
                onComplete(
                  fullResponse || i18n.t("apiSvcErrNoResponse"),
                  newSessionId,
                );
                resolve();
              } else if (!isComplete) {
                // If not already completed, complete now
                onComplete(fullResponse, newSessionId);
                resolve();
              }
            } else {
              // Handle HTTP error
              let errorMessage = i18n.t("apiSvcErrChatHttp", {
                status: xhr.status,
              });
              try {
                const errorData = xhr.responseText;
                if (errorData) {
                  const json = JSON.parse(errorData);
                  errorMessage =
                    json.detail || json.message || json.error || errorMessage;
                }
              } catch (e) {
                // If parsing fails, use default message
              }

              if (__DEV__) {
                Logger.error(
                  "Stream response error:",
                  xhr.status,
                  xhr.responseText,
                );
              }

              const error = new Error(errorMessage);
              (error as any).status = xhr.status;
              reject(error);
            }
          }
        };

        xhr.onerror = () => {
          // Stop polling on error
          if (pollingInterval) {
            clearInterval(pollingInterval);
            pollingInterval = null;
          }
          isComplete = true;
          const error = new Error(i18n.t("apiSvcErrNetworkOccurred"));
          (error as any).status = 0;
          reject(error);
        };

        xhr.send(formData.toString());
      }).catch((error: any) => {
        // Handle Promise rejection (async errors from XMLHttpRequest)
        if (__DEV__) {
          Logger.error(`❌ AI Stream Chat Error:`, error);
        }
        const errorMessage = error.message || getErrorMessage(error);
        const customError = new Error(errorMessage);
        (customError as any).status = error.status || error.response?.status;
        onError(customError);
      });
    } catch (error: any) {
      // Handle synchronous errors
      if (__DEV__) {
        Logger.error(`❌ AI Stream Chat Error:`, error);
      }
      const errorMessage = error.message || getErrorMessage(error);
      const customError = new Error(errorMessage);
      (customError as any).status = error.status || error.response?.status;
      onError(customError);
    }
  }
}
