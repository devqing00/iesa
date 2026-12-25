import { EventsPageView, type PublicEvent } from "@/components/events/EventsPageView";

interface PublicEventsResponse {
  upcoming: PublicEvent[];
  past: PublicEvent[];
  sessionName: string | null;
}

function getPublicApiBaseUrl(): string {
  const configured = (
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    "http://localhost:8000"
  ).replace(/\/$/, "");

  if (
    configured.startsWith("http://") &&
    !configured.startsWith("http://localhost") &&
    !configured.startsWith("http://127.0.0.1")
  ) {
    return configured.replace(/^http:\/\//, "https://");
  }

  return configured;
}

async function fetchPublicEvents(): Promise<PublicEventsResponse> {
  const apiUrl = getPublicApiBaseUrl();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(`${apiUrl}/api/v1/events/public`, {
      signal: controller.signal,
      next: { revalidate: 300 },
    });
    if (!res.ok) return { upcoming: [], past: [], sessionName: null };
    return res.json();
  } catch {
    return { upcoming: [], past: [], sessionName: null };
  } finally {
    clearTimeout(timeout);
  }
}

export default async function PublicEventsPage() {
  const { upcoming, past, sessionName } = await fetchPublicEvents();

  return (
    <EventsPageView
      upcoming={upcoming}
      past={past}
      sessionName={sessionName}
    />
  );
}
