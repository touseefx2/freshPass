import { ApiService } from "./api";
import i18n from "i18next";
import { jobEndpoints } from "./endpoints";
import { markGoldDone } from "@/src/utils/goldFrames";
import type {
  JobApplication,
  JobApplicationFilter,
  JobApplicationStatus,
  JobApplyForm,
  JobListMeta,
  JobPost,
  JobPostFilter,
  JobPostPayload,
  JobSearchParams,
} from "@/src/types/jobs";
import {
  normalizeJobApplication,
  normalizeJobPost,
} from "@/src/utils/jobHelpers";

/** Every job endpoint answers `{ success, message, data }`. */
interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

type Page = { data?: unknown[]; meta?: JobListMeta } | unknown[];

function unwrap<T>(response: ApiEnvelope<T>, fallback: string): T {
  if (response.success && response.data) {
    return response.data;
  }
  throw new Error(response.message || fallback);
}

function readPage(data: Page): { rows: unknown[]; meta: JobListMeta | null } {
  if (Array.isArray(data)) return { rows: data, meta: null };
  return {
    rows: Array.isArray(data.data) ? data.data : [],
    meta: data.meta ?? null,
  };
}

// ── Owner changes → open screens ────────────────────────────────────
// The editor / manage screen publishes the saved post; the owner list and
// the manage screen behind it patch their copy instead of reloading.

export type JobPostChange =
  { type: "saved"; post: JobPost } | { type: "deleted"; id: number };

type JobPostListener = (change: JobPostChange) => void;

const jobPostListeners = new Set<JobPostListener>();

export function subscribeToJobPostChanges(
  listener: JobPostListener,
): () => void {
  jobPostListeners.add(listener);
  return () => {
    jobPostListeners.delete(listener);
  };
}

function publishJobPostChange(change: JobPostChange): void {
  jobPostListeners.forEach((listener) => listener(change));
}

// ── Saved (bookmark) changes → open screens ─────────────────────────
// Find Jobs, Saved Jobs and the job detail all show the bookmark; a tap on
// one updates the others in place.

type JobSavedListener = (postId: number, isSaved: boolean) => void;

const jobSavedListeners = new Set<JobSavedListener>();

export function subscribeToJobSavedChanges(
  listener: JobSavedListener,
): () => void {
  jobSavedListeners.add(listener);
  return () => {
    jobSavedListeners.delete(listener);
  };
}

function publishJobSaved(postId: number, isSaved: boolean): void {
  jobSavedListeners.forEach((listener) => listener(postId, isSaved));
}

// ── Customer (user or public token) ─────────────────────────────────

/**
 * GET /api/job-posts — Find Jobs: open posts from every business. With a
 * location: within `radius_mi`, nearest first, each with `distance_mi`.
 */
export async function fetchJobPosts(
  params: JobSearchParams,
): Promise<{ posts: JobPost[]; meta: JobListMeta | null }> {
  const response = await ApiService.get<ApiEnvelope<Page>>(
    jobEndpoints.list({ ...params }),
  );
  const { rows, meta } = readPage(
    unwrap(response, i18n.t("jobSvcLoadJobsFailed")),
  );
  return { posts: rows.map(normalizeJobPost), meta };
}

/** GET /api/job-posts/saved — closed / expired posts stay with is_open false. */
export async function fetchSavedJobPosts(
  params: { page?: number; per_page?: number } = {},
): Promise<{ posts: JobPost[]; meta: JobListMeta | null }> {
  const response = await ApiService.get<ApiEnvelope<Page>>(
    jobEndpoints.saved(params),
  );
  const { rows, meta } = readPage(
    unwrap(response, i18n.t("findJobsSavedLoadFailed")),
  );
  return { posts: rows.map(normalizeJobPost), meta };
}

/** POST /api/job-posts/{id}/save — 404 when the post is no longer open. */
export async function saveJobPost(id: number): Promise<void> {
  const response = await ApiService.post<ApiEnvelope<unknown>>(
    jobEndpoints.save(id),
    {},
  );
  if (response && response.success === false) {
    throw new Error(response.message || i18n.t("findJobsSaveFailed"));
  }
  publishJobSaved(id, true);
}

/** DELETE /api/job-posts/{id}/save — always 200, closed posts too. */
export async function unsaveJobPost(id: number): Promise<void> {
  const response = await ApiService.delete<ApiEnvelope<unknown>>(
    jobEndpoints.save(id),
  );
  if (response && response.success === false) {
    throw new Error(response.message || i18n.t("findJobsSaveFailed"));
  }
  publishJobSaved(id, false);
}

/** GET /api/businesses/{id}/job-posts — open posts only, newest first. */
export async function fetchBusinessJobPosts(
  businessId: string | number,
  params: { page?: number; per_page?: number } = {},
): Promise<{ posts: JobPost[]; meta: JobListMeta | null }> {
  const response = await ApiService.get<ApiEnvelope<Page>>(
    jobEndpoints.businessPosts(businessId, params),
  );
  const { rows, meta } = readPage(
    unwrap(response, i18n.t("jobSvcLoadJobsFailed")),
  );
  return { posts: rows.map(normalizeJobPost), meta };
}

// Last post seen on the detail screen, so Apply opens without a second load
let lastViewedJobPost: JobPost | null = null;

export function peekJobPost(id: string | number): JobPost | null {
  return lastViewedJobPost?.id === Number(id) ? lastViewedJobPost : null;
}

/** GET /api/job-posts/{id} — 404 once the post isn't open any more. */
export async function fetchJobPost(id: string | number): Promise<JobPost> {
  const response = await ApiService.get<ApiEnvelope<unknown>>(
    jobEndpoints.byId(id),
  );
  const post = normalizeJobPost(unwrap(response, i18n.t("jobSvcLoadJobFailed")));
  lastViewedJobPost = post;
  return post;
}

/**
 * POST /api/job-posts/{id}/apply (multipart). The server also sends the
 * application to the owner as the first chat message, resume attached.
 */
export async function applyToJobPost(
  id: string | number,
  form: JobApplyForm,
  onUploadProgress?: (percent: number) => void,
): Promise<JobApplication> {
  const body = new FormData();
  body.append("full_name", form.fullName.trim());
  body.append("phone", form.phone.trim());
  body.append("email", form.email.trim());
  body.append("years_experience", String(form.yearsExperience));
  body.append("has_license", form.hasLicense ? "1" : "0");
  if (form.hasLicense && form.licenseNumber.trim()) {
    body.append("license_number", form.licenseNumber.trim());
  }
  if (form.portfolioUrl.trim()) {
    body.append("portfolio_url", form.portfolioUrl.trim());
  }
  if (form.message.trim()) {
    body.append("message", form.message.trim());
  }
  if (form.resume) {
    body.append("resume", {
      uri: form.resume.uri,
      name: form.resume.name,
      type: form.resume.mimeType,
    } as any);
  }

  const response = await ApiService.post<ApiEnvelope<unknown>>(
    jobEndpoints.apply(id),
    body,
    {
      headers: { "Content-Type": "multipart/form-data" },
      // A 10 MB resume on a slow connection outlasts the default
      timeout: 3 * 60 * 1000,
      onUploadProgress: (event) => {
        if (!onUploadProgress || !event.total) return;
        onUploadProgress(
          Math.min(100, Math.round((event.loaded / event.total) * 100)),
        );
      },
    },
  );
  return normalizeJobApplication(
    unwrap(response, i18n.t("jobSvcSendApplicationFailed")),
  );
}

/** GET /api/job-applications/mine — each row has `job_post` with `business`. */
export async function fetchMyJobApplications(
  params: { page?: number; per_page?: number } = {},
): Promise<{ applications: JobApplication[]; meta: JobListMeta | null }> {
  const response = await ApiService.get<ApiEnvelope<Page>>(
    jobEndpoints.myApplications(params),
  );
  const { rows, meta } = readPage(
    unwrap(response, i18n.t("jobSvcLoadApplicationsFailed")),
  );
  return { applications: rows.map(normalizeJobApplication), meta };
}

// ── Owner (business mode) ───────────────────────────────────────────

export async function fetchMyJobPosts(
  params: { status?: JobPostFilter; page?: number; per_page?: number } = {},
): Promise<{ posts: JobPost[]; meta: JobListMeta | null }> {
  const response = await ApiService.get<ApiEnvelope<Page>>(
    jobEndpoints.mine({
      status:
        params.status && params.status !== "all" ? params.status : undefined,
      page: params.page,
      per_page: params.per_page,
    }),
  );
  const { rows, meta } = readPage(
    unwrap(response, i18n.t("jobSvcLoadPostsFailed")),
  );
  return { posts: rows.map(normalizeJobPost), meta };
}

export async function fetchMyJobPost(id: string | number): Promise<JobPost> {
  const response = await ApiService.get<ApiEnvelope<unknown>>(
    jobEndpoints.mineById(id),
  );
  return normalizeJobPost(unwrap(response, i18n.t("jobSvcLoadPostFailed")));
}

/** GET /api/job-posts/mine/{id}/applications — rows have `applicant`. */
export async function fetchJobPostApplications(
  id: string | number,
  params: {
    status?: JobApplicationFilter;
    page?: number;
    per_page?: number;
  } = {},
): Promise<{ applications: JobApplication[]; meta: JobListMeta | null }> {
  const response = await ApiService.get<ApiEnvelope<Page>>(
    jobEndpoints.applications(id, {
      status:
        params.status && params.status !== "all" ? params.status : undefined,
      page: params.page,
      per_page: params.per_page,
    }),
  );
  const { rows, meta } = readPage(
    unwrap(response, i18n.t("jobSvcLoadApplicantsFailed")),
  );
  return { applications: rows.map(normalizeJobApplication), meta };
}

/**
 * PATCH /api/job-posts/mine/{post}/applications/{application} — Shortlisted,
 * Hired and Not selected notify the applicant; back to New sends nothing.
 */
export async function updateJobApplicationStatus(
  postId: string | number,
  applicationId: number,
  status: JobApplicationStatus,
): Promise<JobApplication> {
  const response = await ApiService.patch<ApiEnvelope<unknown>>(
    jobEndpoints.applicationStatus(postId, applicationId),
    { status },
  );
  return normalizeJobApplication(
    unwrap(response, i18n.t("jobAppStatusSaveFailed")),
  );
}

/** POST /api/job-posts — live straight away; the business becomes `is_hiring`. */
export async function createJobPost(payload: JobPostPayload): Promise<JobPost> {
  const response = await ApiService.post<ApiEnvelope<unknown>>(
    jobEndpoints.create,
    payload,
  );
  const post = normalizeJobPost(unwrap(response, i18n.t("jobSvcPostJobFailed")));
  publishJobPostChange({ type: "saved", post });
  markGoldDone("hiring");
  return post;
}

/** PUT /api/job-posts/{id} — only the fields sent change (also close / reopen / extend). */
export async function updateJobPost(
  id: string | number,
  payload: JobPostPayload,
): Promise<JobPost> {
  const response = await ApiService.put<ApiEnvelope<unknown>>(
    jobEndpoints.update(id),
    payload,
  );
  const post = normalizeJobPost(
    unwrap(response, i18n.t("jobSvcSavePostFailed")),
  );
  publishJobPostChange({ type: "saved", post });
  return post;
}

/** DELETE /api/job-posts/{id} — hidden for everyone; sent applications stay in chat. */
export async function deleteJobPost(id: string | number): Promise<void> {
  const response = await ApiService.delete<ApiEnvelope<unknown>>(
    jobEndpoints.delete(id),
  );
  if (response && response.success === false) {
    throw new Error(response.message || i18n.t("jobSvcDeletePostFailed"));
  }
  publishJobPostChange({ type: "deleted", id: Number(id) });
}
