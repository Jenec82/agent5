import { randomUUID } from "node:crypto";

// Událost, kterou model předá v send_email (parametr event)
export type IcsEvent = {
  summary: string;
  start: string; // ISO 8601 s časovou zónou, např. 2026-12-16T09:00:00+01:00
  end: string;
  location?: string;
  description?: string;
};

// Čas v UTC ve formátu iCalendar: 20261216T080000Z
// (UTC nepotřebuje blok VTIMEZONE, klient zákazníka si čas převede sám)
function toIcsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// Escapování textu podle RFC 5545
function escapeText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

// Řádky delší než 75 bajtů se musí zalomit; pokračování začíná mezerou.
// Počítáme bajty UTF-8, aby se nerozdělil znak s diakritikou.
function foldLine(line: string): string {
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    const limit = parts.length === 0 ? 75 : 74; // pokračovací řádek má navíc úvodní mezeru
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

// Sestaví obsah souboru .ics s jednou událostí (METHOD:PUBLISH = „přidej si do kalendáře“,
// bez odpovědí Přijmout/Odmítnout, které by chodily zpět do schránky maséra)
export function buildIcs(event: IcsEvent): string {
  if (!event.summary || !event.start || !event.end) {
    throw new Error("Událost (event) vyžaduje summary, start a end.");
  }
  const start = new Date(event.start);
  const end = new Date(event.end);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    throw new Error(`Neplatný začátek nebo konec události: ${event.start} – ${event.end}.`);
  }
  if (end <= start) {
    throw new Error("Konec události musí být později než začátek.");
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//agent1//rezervace//CS",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${randomUUID()}@agent1`,
    `DTSTAMP:${toIcsDate(new Date())}`,
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(end)}`,
    `SUMMARY:${escapeText(event.summary)}`
  ];
  if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
  if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  lines.push("END:VEVENT", "END:VCALENDAR");

  return lines.map(foldLine).join("\r\n") + "\r\n";
}
