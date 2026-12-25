/**
 * Zero-dependency RFC 5545 (.ics) calendar export helpers.
 * Supports exporting weekly class timetables and single exams/events.
 */

export interface IcsClassItem {
  _id: string;
  courseCode: string;
  courseTitle: string;
  day: string;
  startTime: string;
  endTime: string;
  venue: string;
  lecturer?: string;
  classType?: string;
  level?: number;
}

export interface IcsSingleEvent {
  uid: string;
  title: string;
  startDate: Date | string;
  endDate?: Date | string | null;
  location?: string;
  description?: string;
}

const DAY_INDEX: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

const DAY_RRULE: Record<string, string> = {
  Sunday: "SU",
  Monday: "MO",
  Tuesday: "TU",
  Wednesday: "WE",
  Thursday: "TH",
  Friday: "FR",
  Saturday: "SA",
};

function escapeIcsText(value: string): string {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatLocalFloating(dt: Date): string {
  return (
    `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}` +
    `T${pad2(dt.getHours())}${pad2(dt.getMinutes())}00`
  );
}

function formatUtcStamp(dt: Date): string {
  return (
    `${dt.getUTCFullYear()}${pad2(dt.getUTCMonth() + 1)}${pad2(dt.getUTCDate())}` +
    `T${pad2(dt.getUTCHours())}${pad2(dt.getUTCMinutes())}${pad2(dt.getUTCSeconds())}Z`
  );
}

function nextOccurrenceForDay(dayName: string): Date {
  const target = DAY_INDEX[dayName];
  const base = new Date();
  base.setHours(0, 0, 0, 0);
  if (target === undefined) return base;
  const diff = (target - base.getDay() + 7) % 7;
  base.setDate(base.getDate() + diff);
  return base;
}

export function buildTimetableIcs(
  classes: IcsClassItem[],
  opts?: { level?: number | string; semester?: number; weeks?: number },
): string {
  const weeks = opts?.weeks ?? 14;
  const stamp = formatUtcStamp(new Date());
  const calName = `IESA Timetable${opts?.level ? ` · ${opts.level}L` : ""}${
    opts?.semester ? ` Sem ${opts.semester}` : ""
  }`;

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//IESA UI//Student Portal//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    "X-WR-TIMEZONE:Africa/Lagos",
  ];

  for (const cls of classes) {
    const [sh, sm] = (cls.startTime || "08:00").split(":").map(Number);
    const [eh, em] = (cls.endTime || "09:00").split(":").map(Number);
    if (Number.isNaN(sh) || Number.isNaN(eh)) continue;

    const anchor = nextOccurrenceForDay(cls.day);
    const dtStart = new Date(anchor);
    dtStart.setHours(sh, sm || 0, 0, 0);
    const dtEnd = new Date(anchor);
    dtEnd.setHours(eh, em || 0, 0, 0);
    if (dtEnd <= dtStart) dtEnd.setHours(dtStart.getHours() + 1);

    const byDay = DAY_RRULE[cls.day];
    const descParts = [
      cls.courseTitle,
      cls.classType ? `Type: ${cls.classType}` : "",
      cls.lecturer ? `Lecturer: ${cls.lecturer}` : "",
    ].filter(Boolean);

    lines.push(
      "BEGIN:VEVENT",
      `UID:iesa-class-${cls._id}-${cls.day}@iesaui.org`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Africa/Lagos:${formatLocalFloating(dtStart)}`,
      `DTEND;TZID=Africa/Lagos:${formatLocalFloating(dtEnd)}`,
      ...(byDay ? [`RRULE:FREQ=WEEKLY;COUNT=${weeks};BYDAY=${byDay}`] : []),
      `SUMMARY:${escapeIcsText(`${cls.courseCode} · ${cls.courseTitle}`)}`,
      `LOCATION:${escapeIcsText(cls.venue || "")}`,
      `DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`,
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function buildSingleEventIcs(event: IcsSingleEvent): string {
  const start = typeof event.startDate === "string" ? new Date(event.startDate) : event.startDate;
  const endRaw = event.endDate
    ? typeof event.endDate === "string"
      ? new Date(event.endDate)
      : event.endDate
    : new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const end = endRaw > start ? endRaw : new Date(start.getTime() + 60 * 60 * 1000);
  const stamp = formatUtcStamp(new Date());

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//IESA UI//Student Portal//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(event.uid)}@iesaui.org`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${formatUtcStamp(start)}`,
    `DTEND:${formatUtcStamp(end)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `LOCATION:${escapeIcsText(event.location || "")}`,
    `DESCRIPTION:${escapeIcsText(event.description || "")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

export function downloadIcsFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".ics") ? filename : `${filename}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
