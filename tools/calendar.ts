import type Anthropic from "@anthropic-ai/sdk";
import type { calendar_v3 } from "googleapis";

// Definice nástrojů pro Clauda
export const calendarToolDefinition: Anthropic.Tool[] = [
  {
    name: "list_events",
    description: "Vrátí události v kalendáři v daném časovém rozsahu (včetně id, které potřebuje update_event a delete_event).",
    input_schema: {
      type: "object",
      properties: {
        timeMin: { type: "string", description: "ISO 8601 začátek" },
        timeMax: { type: "string", description: "ISO 8601 konec" },
      },
      required: ["timeMin", "timeMax"],
    },
  },
  {
    name: "create_event",
    description: "Vytvoří novou událost v kalendáři.",
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string" },
        start: { type: "string", description: "ISO 8601, např. 2026-12-12T10:00:00+01:00" },
        end: { type: "string" },
        description: { type: "string", description: "Volitelná poznámka k události (zobrazí se v popisu události)" },
      },
      required: ["summary", "start", "end"],
    },
  },
  {
    name: "update_event",
    description:
      "Upraví existující událost podle id (z list_events nebo create_event). " +
      "Změní jen zadané položky, ostatní zůstanou. Při změně času nejprve přes list_events ověř, že nový termín je volný.",
    input_schema: {
      type: "object",
      properties: {
        eventId: { type: "string", description: "id události" },
        summary: { type: "string" },
        start: { type: "string", description: "ISO 8601, např. 2026-12-12T10:00:00+01:00" },
        end: { type: "string", description: "ISO 8601" },
        description: { type: "string", description: "Nová poznámka (nahradí původní)" },
      },
      required: ["eventId"],
    },
  },
  {
    name: "delete_event",
    description: "Smaže událost podle id (z list_events nebo create_event). Smazání nejde vrátit.",
    input_schema: {
      type: "object",
      properties: {
        eventId: { type: "string", description: "id události" },
      },
      required: ["eventId"],
    },
  },
];


export default async function handleCalendarTool(name: string, input: any, CALENDAR_ID: string, calendar: calendar_v3.Calendar): Promise<string> {
  if (name === "list_events") {
    const res = await calendar.events.list({
      calendarId: CALENDAR_ID,
      timeMin: input.timeMin,
      timeMax: input.timeMax,
      singleEvents: true,
      orderBy: "startTime",
    });
    return JSON.stringify(
      (res.data.items ?? []).map(e => ({
        id: e.id,
        summary: e.summary,
        start: e.start,
        end: e.end,
        description: e.description,
      }))
    );
  }
  if (name === "create_event") {
    const res = await calendar.events.insert({
      calendarId: CALENDAR_ID,
      requestBody: {
        summary: input.summary,
        start: { dateTime: input.start },
        end: { dateTime: input.end },
        description: input.description,
      },
    });
    return `Vytvořeno: id=${res.data.id}, ${res.data.htmlLink}`;
  }
  if (name === "update_event") {
    if (!input.eventId) return "Chyba: update_event vyžaduje eventId.";
    // Začátek a konec se mění jen společně, aby se nedala omylem vytvořit událost s koncem před začátkem
    if (Boolean(input.start) !== Boolean(input.end)) {
      return "Chyba: při změně času zadej start i end.";
    }
    // patch = změní jen poslané položky (update by ostatní smazal)
    const requestBody: calendar_v3.Schema$Event = {};
    if (input.summary !== undefined) requestBody.summary = input.summary;
    if (input.description !== undefined) requestBody.description = input.description;
    if (input.start) {
      requestBody.start = { dateTime: input.start };
      requestBody.end = { dateTime: input.end };
    }
    if (Object.keys(requestBody).length === 0) {
      return "Chyba: update_event nedostal nic ke změně.";
    }
    const res = await calendar.events.patch({
      calendarId: CALENDAR_ID,
      eventId: input.eventId,
      requestBody,
    });
    return `Upraveno: id=${res.data.id}, ${res.data.summary}, ${res.data.start?.dateTime} – ${res.data.end?.dateTime}`;
  }
  if (name === "delete_event") {
    if (!input.eventId) return "Chyba: delete_event vyžaduje eventId.";
    await calendar.events.delete({ calendarId: CALENDAR_ID, eventId: input.eventId });
    return `Smazáno: id=${input.eventId}`;
  }
  return `Neznámý nástroj: ${name}`;
}

