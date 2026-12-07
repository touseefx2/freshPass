import { ApiService } from "@/src/services/api";
import { tutorialEndpoints } from "@/src/services/endpoints";

/**
 * Freshy tutorials: how-to videos the admin uploads for pros or customers.
 * Short list, no pages, already sorted by the server (keep its order).
 */

export type TutorialAudience = "pros" | "customers";

export type Tutorial = {
  id: string;
  title: string;
  /** "Browse by topic" chip, typed by the admin. "" = no topic. */
  topic: string;
  startHere: boolean;
  videoUrl: string;
  /** Which drawn phone to show (asked from backend Dec 7). "" until sent. */
  icon: string;
  durationSeconds: number | null;
};

const toTutorial = (raw: any): Tutorial | null => {
  const videoUrl = raw?.video?.playback_url;
  if (raw?.id == null || !videoUrl) return null;
  const seconds = Number(raw.video.duration_seconds);
  return {
    id: String(raw.id),
    title: String(raw.title ?? ""),
    topic: String(raw.topic ?? "").trim(),
    startHere: !!raw.start_here,
    videoUrl: String(videoUrl),
    icon: String(raw.icon ?? "").trim(),
    durationSeconds: seconds > 0 ? seconds : null,
  };
};

/** GET /api/tutorials?audience=pros|customers */
export async function fetchTutorials(
  audience: TutorialAudience,
): Promise<Tutorial[]> {
  const response = await ApiService.get<any>(tutorialEndpoints.list(audience));
  const list = Array.isArray(response?.data) ? response.data : [];
  return list.map(toTutorial).filter(Boolean) as Tutorial[];
}
