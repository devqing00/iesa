export interface ArticlePublic {
  _id: string;
  title: string;
  slug: string;
  excerpt?: string;
  content?: string;
  category: string;
  tags: string[];
  coverImageUrl?: string;
  authorName: string;
  authorProfilePicture?: string;
  viewCount: number;
  likeCount: number;
  publishedAt?: string;
  createdAt: string;
}

export const CURATED_PRESS_ARTICLES: ArticlePublic[] = [
  {
    _id: "press-systems-thinking-ipe",
    title: "What Factory Visits Taught Us That Lecture Notes Didn't",
    slug: "systems-thinking-modern-industrial-engineering",
    excerpt:
      "Notes from comparing UI Industrial Engineering classes with real production floors in Ibadan and Lagos.",
    category: "feature",
    tags: ["systems", "operations", "ui-ipe"],
    coverImageUrl: "/images/landing/innovation-team.jpg",
    authorName: "Toluwani Adeyemi",
    authorProfilePicture: "/images/landing/avatar-male-2.jpg",
    viewCount: 342,
    likeCount: 48,
    publishedAt: "2026-03-14T10:00:00.000Z",
    createdAt: "2026-03-14T10:00:00.000Z",
    content: `
      <p>Equations look neat on a chalkboard. On a busy factory floor, delays usually come from small things nobody wrote down: waiting for a signature, misplaced tools, or shift handoffs that drag on too long.</p>
      <h2>Small Delays Add Up Fast</h2>
      <p>During our student plant visits around Ibadan and Lagos, the best fixes rarely started with expensive machines. They started with watching how people actually moved, cutting wait times, and matching shifts to real order volume.</p>
      <blockquote>Fix the workflow first. Automation only helps once the steps make sense.</blockquote>
      <h3>Bringing It Back to Class</h3>
      <p>Through IESA workshops and IEPOD case challenges, students test scheduling ideas against real plant data before graduating into supply chain and operations jobs.</p>
    `,
  },
  {
    _id: "press-iepod-open-day-recap",
    title: "Inside IEPOD: Putting Student Ideas in Front of Real Plant Managers",
    slug: "inside-iepod-bridging-classroom-modeling-and-factory-floors",
    excerpt:
      "Highlights from students and guest engineers at UI's annual Industrial Engineering Open Day.",
    category: "event_coverage",
    tags: ["iepod", "industry", "summit"],
    coverImageUrl: "/images/landing/robotics-hardware.jpg",
    authorName: "Chidinma Okafor",
    authorProfilePicture: "/images/landing/avatar-female-1.jpg",
    viewCount: 289,
    likeCount: 39,
    publishedAt: "2026-02-22T09:30:00.000Z",
    createdAt: "2026-02-22T09:30:00.000Z",
    content: `
      <p>When visiting plant managers read your case slides during IEPOD, classwork gets very real. Budgets, delivery dates, and staff comfort suddenly matter as much as math.</p>
      <h2>Working Under Real Limits</h2>
      <p>Student teams tackled packaging line downtime, cleaner workstation layouts, and smarter stock levels, defending every number live on stage.</p>
    `,
  },
  {
    _id: "press-academic-drive-architecture",
    title: "How We Organized 100L–500L Past Questions in One Clean Drive",
    slug: "building-open-academic-archive-that-scales",
    excerpt:
      "No more digging through old WhatsApp chats. Here is how the chapter keeps notes and past questions easy to find.",
    category: "academic",
    tags: ["academics", "resources", "mentorship"],
    coverImageUrl: "/images/landing/lecture-seminar.jpg",
    authorName: "Ibrahim Musa",
    authorProfilePicture: "/images/landing/avatar-male-1.jpg",
    viewCount: 418,
    likeCount: 64,
    publishedAt: "2026-01-19T11:00:00.000Z",
    createdAt: "2026-01-19T11:00:00.000Z",
    content: `
      <p>Every new 100L class asks for the same mechanics, thermodynamics, and probability past questions. Putting checked notes in one shared drive saves everyone hours before exams.</p>
      <h2>Study Groups That Actually Meet</h2>
      <p>Pairing senior students with smaller tutorial groups helps newer students ask questions early instead of rushing the night before tests.</p>
    `,
  },
  {
    _id: "press-timp-peer-mentorship",
    title: "Why Having a 200L–500L Mentor Changes Your First Year in IPE",
    slug: "timp-mentorship-navigating-graduate-research-and-operations",
    excerpt:
      "How TIMP pairs newer students with senior UI IPE peers who have already passed the exact same courses.",
    category: "interview",
    tags: ["timp", "mentorship", "students"],
    coverImageUrl: "/images/landing/team-mentor.jpg",
    authorName: "Adebisi Folarin",
    authorProfilePicture: "/images/landing/avatar-female-1.jpg",
    viewCount: 256,
    likeCount: 31,
    publishedAt: "2025-12-08T14:00:00.000Z",
    createdAt: "2025-12-08T14:00:00.000Z",
    content: `
      <p>Starting engineering at UI is much easier when you can ask someone who already sat in the same lecture room. TIMP connects newer students directly with helpful 200L–500L peers.</p>
    `,
  },
  {
    _id: "press-python-simulation-labs",
    title: "Simple Python Models for Spotting Long Queues Before They Build Up",
    slug: "discrete-event-simulation-labs-for-student-queueing",
    excerpt:
      "A beginner guide from our studio labs on testing arrival times and reducing wait times with code.",
    category: "tech",
    tags: ["python", "simulation", "or"],
    coverImageUrl: "/images/landing/workshop-session.jpg",
    authorName: "Seyi Ogunleye",
    authorProfilePicture: "/images/landing/avatar-male-2.jpg",
    viewCount: 194,
    likeCount: 27,
    publishedAt: "2025-11-15T12:00:00.000Z",
    createdAt: "2025-11-15T12:00:00.000Z",
    content: `
      <p>People and orders rarely show up evenly. Running a quick simulation lets you see where lines pile up before you spend money changing a layout.</p>
    `,
  },
  {
    _id: "press-ergonomics-studio-notes",
    title: "Safer Layouts and Shorter Reaches in Nigerian Workshops",
    slug: "human-factors-workstation-flow-nigerian-workshops",
    excerpt:
      "Simple measurements showing how moving everyday tools closer cuts fatigue and speeds up work.",
    category: "opinion",
    tags: ["ergonomics", "lean", "safety"],
    coverImageUrl: "/images/landing/study-group.jpg",
    authorName: "Kemi Daramola",
    authorProfilePicture: "/images/landing/avatar-female-1.jpg",
    viewCount: 168,
    likeCount: 22,
    publishedAt: "2025-10-28T15:00:00.000Z",
    createdAt: "2025-10-28T15:00:00.000Z",
    content: `
      <p>Worker safety and steady output go together. Cutting unnecessary bending and long reaches keeps people fresher and makes daily work smoother.</p>
    `,
  },
  {
    _id: "press-chapter-culture-ui",
    title: "What Makes a Student Council Actually Work at UI",
    slug: "quiet-craft-shapes-student-leadership-faculty-of-technology",
    excerpt:
      "Clear dues receipts, honest updates, and keeping event dates on time do more than big speeches.",
    category: "campus_life",
    tags: ["chapter", "governance", "ui"],
    coverImageUrl: "/images/landing/hero-collaborate.jpg",
    authorName: "IESA Editorial Board",
    authorProfilePicture: "/images/landing/avatar-male-1.jpg",
    viewCount: 312,
    likeCount: 45,
    publishedAt: "2025-09-30T10:00:00.000Z",
    createdAt: "2025-09-30T10:00:00.000Z",
    content: `
      <p>Students trust leaders who follow through: posted timetables, clear receipts, and workshops that actually start when promised.</p>
    `,
  },
];
