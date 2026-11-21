import type { Project } from "@/lib/document/schema";
import { page, projectOf, rule, shape, text } from "./builder";

/**
 * Original starter templates, built from ordinary editable layers (text, shapes, lines).
 * They contain no images, so they never depend on uploaded files, and every colour and font
 * can be changed. Sample wording is placeholder text for people to replace.
 */

export type TemplateCategory = "Quote" | "Announcement" | "Scripture" | "Event" | "Education" | "Carousel";

export const TEMPLATE_CATEGORIES: readonly TemplateCategory[] = ["Quote", "Scripture", "Announcement", "Event", "Education", "Carousel"];

export interface StarterTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  description: string;
  width: number;
  height: number;
  pageCount: number;
  /** Builds a fresh document with new ids on every call. */
  build: () => Project;
}

const W = 1080;

function notebookQuestion(): Project {
  const H = 1350;
  const lines = Array.from({ length: 19 }, (_, i) => rule({ name: `Ruled line ${i + 1}`, x: 0, y: 170 + i * 54, w: W, color: "#b8c6da", thickness: 2 }));
  return projectOf({
    name: "Notebook question",
    width: W,
    height: H,
    pages: [
      page("#f7f2e5", [
        ...lines,
        shape({ name: "Margin line", x: 150, y: 0, w: 3, h: H, fill: "#e3a6a6" }),
        shape({ name: "Tape", x: 430, y: 52, w: 220, h: 58, fill: "#f2d98a", opacity: 0.85, rotation: -3 }),
        text({ name: "Label", text: "QUESTION OF THE DAY", x: 190, y: 150, w: 800, size: 28, weight: 600, color: "#6b7280", letterSpacing: 5 }),
        text({ name: "Question", text: "What does it look like to trust God when the answer is “not yet”?", x: 190, y: 224, w: 800, size: 90, font: "Caveat", weight: 700, color: "#1f2a44", lineHeight: 1.2 }),
        text({ name: "Byline", text: "Your name or ministry", x: 190, y: 1210, w: 800, size: 30, weight: 500, color: "#6b7280" }),
      ]),
    ],
  });
}

function darkEditorialQuote(): Project {
  const H = 1350;
  return projectOf({
    name: "Dark editorial quote",
    width: W,
    height: H,
    pages: [
      page("#111111", [
        text({ name: "Label", text: "QUOTE OF THE WEEK", x: 100, y: 100, w: 880, size: 28, weight: 600, color: "#bdb7aa", letterSpacing: 6 }),
        text({ name: "Quote mark", text: "“", x: 90, y: 190, w: 300, size: 340, font: "Playfair Display", weight: 700, color: "#c8a45c", lineHeight: 1 }),
        text({ name: "Quote", text: "Write the quote you want people to remember here. Keep it short enough to read at a glance.", x: 100, y: 470, w: 880, size: 68, font: "Playfair Display", weight: 600, color: "#f5f1ea", lineHeight: 1.25 }),
        shape({ name: "Accent rule", x: 100, y: 1060, w: 120, h: 4, fill: "#c8a45c" }),
        text({ name: "Attribution", text: "— SPEAKER NAME", x: 100, y: 1100, w: 880, size: 30, weight: 600, color: "#bdb7aa", letterSpacing: 3 }),
      ]),
    ],
  });
}

function blueEditorialQuote(): Project {
  const H = 1350;
  return projectOf({
    name: "Blue editorial quote",
    width: W,
    height: H,
    pages: [
      page("#1f3a8a", [
        shape({ name: "Frame", x: 48, y: 48, w: W - 96, h: H - 96, fill: "#00000000", stroke: "#ffffff", strokeWidth: 3, opacity: 0.4 }),
        text({ name: "Label", text: "WORD FOR TODAY", x: 120, y: 150, w: 840, size: 28, weight: 600, color: "#c7d4ff", letterSpacing: 6, align: "center" }),
        text({ name: "Quote", text: "Write the quote you want people to remember here.", x: 120, y: 420, w: 840, size: 88, font: "DM Serif Display", color: "#ffffff", align: "center", lineHeight: 1.2 }),
        rule({ name: "Divider", x: 480, y: 1000, w: 120, color: "#c7d4ff", thickness: 4 }),
        text({ name: "Attribution", text: "SPEAKER NAME", x: 120, y: 1040, w: 840, size: 30, font: "Montserrat", weight: 600, color: "#c7d4ff", letterSpacing: 4, align: "center" }),
      ]),
    ],
  });
}

function announcement(): Project {
  return projectOf({
    name: "Announcement",
    width: W,
    height: W,
    pages: [
      page("#ffffff", [
        shape({ name: "Header band", x: 0, y: 0, w: W, h: 220, fill: "#0f172a" }),
        text({ name: "Label", text: "ANNOUNCEMENT", x: 80, y: 76, w: 920, size: 64, font: "Oswald", weight: 700, color: "#ffffff", letterSpacing: 8, align: "center" }),
        text({ name: "Headline", text: "BIG NEWS THIS SUNDAY", x: 80, y: 290, w: 920, size: 150, font: "Oswald", weight: 700, color: "#0f172a", lineHeight: 1.05 }),
        shape({ name: "Divider", x: 80, y: 650, w: 160, h: 8, fill: "#0f172a" }),
        text({ name: "When", text: "Sunday · 10:00 AM", x: 80, y: 700, w: 920, size: 48, weight: 600, color: "#0f172a" }),
        text({ name: "Where", text: "Venue name, City", x: 80, y: 770, w: 920, size: 42, weight: 400, color: "#475569" }),
        shape({ name: "Button", x: 80, y: 880, w: 560, h: 110, fill: "#0f172a", radius: 55 }),
        text({ name: "Button label", text: "Everyone is welcome", x: 80, y: 913, w: 560, size: 40, weight: 600, color: "#ffffff", align: "center" }),
      ]),
    ],
  });
}

function bibleVerse(): Project {
  return projectOf({
    name: "Bible verse",
    width: W,
    height: W,
    pages: [
      page("#eef2ee", [
        shape({ name: "Ornament", x: 500, y: 200, w: 80, h: 4, fill: "#4b6b5a" }),
        text({ name: "Verse", text: "Type the verse here. Keep the wording faithful to the translation you use.", x: 100, y: 290, w: 880, size: 62, font: "Lora", weight: 500, italic: true, color: "#1f2937", align: "center", lineHeight: 1.35 }),
        text({ name: "Reference", text: "BOOK 0:00", x: 100, y: 800, w: 880, size: 34, weight: 700, color: "#4b6b5a", letterSpacing: 5, align: "center" }),
        text({ name: "Translation", text: "Translation name", x: 100, y: 860, w: 880, size: 26, weight: 400, color: "#6b7280", align: "center" }),
      ]),
    ],
  });
}

function socialQuote(): Project {
  return projectOf({
    name: "Social quote",
    width: W,
    height: W,
    pages: [
      page("#fef3c7", [
        shape({ name: "Circle", x: 640, y: -200, w: 640, h: 640, fill: "#fbbf24", shape: "ellipse", opacity: 0.6 }),
        shape({ name: "Small circle", x: -120, y: 800, w: 360, h: 360, fill: "#f59e0b", shape: "ellipse", opacity: 0.35 }),
        text({ name: "Quote", text: "A short, bold line people will want to share.", x: 90, y: 300, w: 820, size: 90, font: "Montserrat", weight: 800, color: "#1c1917", lineHeight: 1.15 }),
        text({ name: "Author", text: "— Author name", x: 90, y: 760, w: 820, size: 36, font: "Montserrat", weight: 600, color: "#78716c" }),
      ]),
    ],
  });
}

function eventInvitation(): Project {
  const H = 1350;
  const row = (label: string, value: string, y: number) => [
    text({ name: `${label} label`, text: label.toUpperCase(), x: 110, y, w: 860, size: 24, weight: 600, color: "#94a3b8", letterSpacing: 5 }),
    text({ name: `${label} value`, text: value, x: 110, y: y + 40, w: 860, size: 48, weight: 500, color: "#ffffff" }),
  ];
  return projectOf({
    name: "Event invitation",
    width: W,
    height: H,
    pages: [
      page("#0f2a43", [
        text({ name: "Invitation", text: "You’re invited", x: 110, y: 130, w: 860, size: 110, font: "Playfair Display", weight: 700, italic: true, color: "#ffffff", lineHeight: 1.1 }),
        text({ name: "Event name", text: "EVENT NAME HERE", x: 110, y: 330, w: 860, size: 72, font: "Oswald", weight: 600, color: "#e5c07b", letterSpacing: 6 }),
        rule({ name: "Divider", x: 110, y: 470, w: 860, color: "#ffffff", thickness: 2, opacity: 0.25 }),
        ...row("Date", "Saturday, 00 Month", 540),
        ...row("Time", "0:00 PM", 740),
        ...row("Place", "Venue name, Street, City", 940),
        shape({ name: "RSVP outline", x: 110, y: 1160, w: 860, h: 100, fill: "#00000000", stroke: "#e5c07b", strokeWidth: 3, radius: 50 }),
        text({ name: "RSVP", text: "RSVP: name@example.com", x: 110, y: 1190, w: 860, size: 36, weight: 600, color: "#e5c07b", align: "center" }),
      ]),
    ],
  });
}

function keyTakeaways(): Project {
  const H = 1350;
  const item = (n: number, body: string, y: number) => [
    shape({ name: `Number badge ${n}`, x: 90, y, w: 120, h: 120, fill: "#2563eb", shape: "ellipse" }),
    text({ name: `Number ${n}`, text: String(n), x: 90, y: y + 28, w: 120, size: 60, font: "Poppins", weight: 700, color: "#ffffff", align: "center", lineHeight: 1.1 }),
    text({ name: `Point ${n}`, text: body, x: 250, y: y + 8, w: 740, size: 44, weight: 500, color: "#0f172a", lineHeight: 1.3 }),
  ];
  return projectOf({
    name: "Key takeaways",
    width: W,
    height: H,
    pages: [
      page("#ffffff", [
        shape({ name: "Side bar", x: 0, y: 0, w: 28, h: H, fill: "#2563eb" }),
        text({ name: "Label", text: "KEY TAKEAWAYS", x: 90, y: 110, w: 900, size: 28, font: "Montserrat", weight: 700, color: "#2563eb", letterSpacing: 6 }),
        text({ name: "Title", text: "Three things to remember", x: 90, y: 170, w: 900, size: 92, font: "Montserrat", weight: 800, color: "#0f172a", lineHeight: 1.1 }),
        ...item(1, "First key point, in one clear sentence.", 530),
        ...item(2, "Second key point, in one clear sentence.", 760),
        ...item(3, "Third key point, in one clear sentence.", 990),
      ]),
    ],
  });
}

function teachingCarousel(): Project {
  const H = 1350;
  const NAVY = "#14213d";
  const total = 5;
  const point = (n: number, heading: string, body: string) =>
    page("#fafaf5", [
      text({ name: "Numeral", text: String(n), x: 80, y: 90, w: 400, size: 340, font: "Playfair Display", weight: 700, color: "#e3e1d6", lineHeight: 1 }),
      text({ name: "Heading", text: heading, x: 80, y: 520, w: 920, size: 84, font: "Montserrat", weight: 800, color: NAVY, lineHeight: 1.1 }),
      text({ name: "Body", text: body, x: 80, y: 780, w: 920, size: 44, weight: 400, color: "#374151", lineHeight: 1.5 }),
      text({ name: "Page marker", text: `${n + 1} / ${total}`, x: 80, y: 1230, w: 920, size: 28, weight: 600, color: "#9ca3af", align: "right", letterSpacing: 2 }),
    ]);
  return projectOf({
    name: "Teaching carousel",
    width: W,
    height: H,
    kind: "carousel",
    pages: [
      page(NAVY, [
        text({ name: "Series label", text: "TEACHING SERIES", x: 80, y: 120, w: 920, size: 28, weight: 600, color: "#e5c07b", letterSpacing: 6 }),
        text({ name: "Title", text: "Your teaching title goes here", x: 80, y: 420, w: 920, size: 112, font: "Playfair Display", weight: 700, color: "#ffffff", lineHeight: 1.1 }),
        text({ name: "Swipe", text: "Swipe →", x: 80, y: 1200, w: 920, size: 36, weight: 600, color: "#e5c07b", align: "right" }),
      ]),
      point(1, "First main point", "Explain the first idea in two or three short sentences. One idea per slide keeps it readable."),
      point(2, "Second main point", "Explain the second idea in two or three short sentences. Use plain words."),
      point(3, "Third main point", "Explain the third idea in two or three short sentences, then lead into the closing slide."),
      page(NAVY, [
        text({ name: "Closing title", text: "Share this with someone who needs it", x: 80, y: 430, w: 920, size: 92, font: "Playfair Display", weight: 700, color: "#ffffff", lineHeight: 1.15 }),
        shape({ name: "Accent rule", x: 80, y: 900, w: 120, h: 6, fill: "#e5c07b" }),
        text({ name: "Handle", text: "@yourhandle", x: 80, y: 950, w: 920, size: 44, weight: 600, color: "#e5c07b" }),
        text({ name: "Page marker", text: `${total} / ${total}`, x: 80, y: 1230, w: 920, size: 28, weight: 600, color: "#9ca3af", align: "right", letterSpacing: 2 }),
      ]),
    ],
  });
}

function entry(
  id: string,
  category: TemplateCategory,
  description: string,
  build: () => Project,
): StarterTemplate {
  const sample = build();
  return {
    id,
    name: sample.name,
    category,
    description,
    width: sample.width,
    height: sample.height,
    pageCount: sample.pages.length,
    build,
  };
}

export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  entry("notebook-question", "Quote", "A question on ruled notebook paper, in handwriting.", notebookQuestion),
  entry("dark-editorial-quote", "Quote", "A large serif quote on a near-black page with a gold accent.", darkEditorialQuote),
  entry("blue-editorial-quote", "Quote", "A centred serif quote on deep blue inside a thin frame.", blueEditorialQuote),
  entry("social-quote", "Quote", "A bold sans-serif line on a warm square with soft circles.", socialQuote),
  entry("bible-verse", "Scripture", "A verse in italic serif with its reference below.", bibleVerse),
  entry("announcement", "Announcement", "A headline, date, place and call-out button.", announcement),
  entry("event-invitation", "Event", "Invitation with date, time, place and RSVP.", eventInvitation),
  entry("key-takeaways", "Education", "A title with three numbered points.", keyTakeaways),
  entry("teaching-carousel", "Carousel", "Five slides: cover, three points and a closing call to share.", teachingCarousel),
];

export const getStarterTemplate = (id: string) => STARTER_TEMPLATES.find((t) => t.id === id);
