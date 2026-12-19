// rezervacni system pro masera. Cteni zprav z e-mailove schranky a zapis do kaledarer. Manual loop.

import Anthropic from "@anthropic-ai/sdk";
import handleEmailTool, { emailToolDefinition } from "./tools/smtp";
import handleCalendarTool, { calendarToolDefinition } from "./tools/calendar";
import { google } from "googleapis";

process.loadEnvFile();

const auth = new google.auth.JWT({
  keyFile: "./test4/agent-tests-517415-9b3695697def.json",
  scopes: ["https://www.googleapis.com/auth/calendar"],
});
const calendar = google.calendar({ version: "v3", auth });
const CALENDAR_ID = process.env.GOOGLE_CALENDAR_ID!;

// SDK si klíč vezme z process.env.ANTHROPIC_API_KEY
const client = new Anthropic();

const messages: Anthropic.MessageParam[] = [
  {
    role: "user",
    content: "Jsi agent spravující rezervační systém pro maséra (jednoho). Jmenuje se Jan Drtihlav, adresa provozovny je Křiby 4710, Zlín. Masér poskytuje následující služby: Masáž zad (20 nebo 30 minut), Masáž šíje (krku) (20 minut), celotělová masáž (30 minut). Pracuje v pracovní dny (v České Republice) od 9 do 19 hodin s přestávkou na oběd od 12 do 13 hodin. Zkontroluj jeho e-mailovou schránku, přečti nepřečtené příchozí e-maily a analyzuj, zda se mezi nimi nachází objednávka na některou z pozkytovaných masáží. V případě že ano, proveď rezervaci a to tak, že v kalendáři založíš událost s názvem 'Masáž x minut' a to ve správné délce trvání, do poznámky uveď e-mailovou adresu odesílatele, případně i jeho jméno. Události se nesmí překrývat, takže nejprve zkontroluj, zda je termín volný a v případě že se kontrolu nepodaří provést se nepokoušej událost vložit. Následně na e-mail odpověz, sestav odpověď tak, aby obsahovala datum a čas objednávky a délku masáže. K odpovědi přilož pozvánku do kalendáře (parametr event u send_email) se stejným začátkem a koncem jako rezervace a s názvem pro zákazníka, např. 'Masáž zad 30 minut – Jan Drtihlav'. Pro výpis používej list_emails s unread_only: true. Každý přečtený e-mail nakonec uzavři příkazem finish_email: result=vyrizeno, pokud je rezervace založená a odpověď odeslaná, jinak result=nevyrizeno. Pokud v e-mailu budou chybět zásadní doplňující informace a nebudeš schopen vytvořit objednávku, tak se zákazníka na ty doplňující informace zeptej. V případě, že zákazník požaduje zrušení nebo změnu rezervace, proveď ji, avšak musíš se ujistit, že pracuješ s událostí, která danému zákazníkovi náleží, jeho e-mail musí souhlasit s e-mailem v poznámce události."
  }
];

// Pojistka proti nekonečné smyčce
const MAX_TURNS = 40;

for (let turn = 1; turn <= MAX_TURNS; turn++) {
  const response = await client.messages.create({
    model: "claude-sonnet-5-5",
    max_tokens: 16000, // do limitu se počítá i přemýšlení modelu
    tools: [
      ...emailToolDefinition,
      ...calendarToolDefinition
    ],
    tool_choice: { type: "auto", disable_parallel_tool_use: true },
    messages
  });

  // Odpověď modelu (celý content, včetně tool_use bloků) patří do historie
  messages.push({ role: "assistant", content: response.content });

  // Vypíšeme, co model napsal
  for (const block of response.content) {
    if (block.type === "text") {
      console.log(`[${turn}] Claude: ${block.text}`);
    }
  }

  // Model už nechce volat nástroj -> hotovo
  if (response.stop_reason !== "tool_use") {
    if (response.stop_reason !== "end_turn") {
      console.warn(`[${turn}] Konec s neočekávaným stop_reason: ${response.stop_reason}`);
    }
    break;
  }

  // Provedeme všechny tool_use bloky a výsledky pošleme zpět v jedné zprávě
  const toolResults: Anthropic.ToolResultBlockParam[] = [];
  for (const block of response.content) {
    if (block.type === "tool_use") {
      console.log(`[${turn}] Nástroj ${block.name}:`, block.input);
      let result: string;
      try {
        result = block.name === "email"
          ? await handleEmailTool(block)
          : await handleCalendarTool(block.name, block.input, CALENDAR_ID, calendar);
      } catch (e) {
        result = `Chyba: ${(e as Error).message}`;
      }
      console.log(`[${turn}] Výsledek: ${result}`);

      toolResults.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: result,
        is_error: result.startsWith("Chyba:")
      });
    }
  }
  messages.push({ role: "user", content: toolResults });

  if (turn === MAX_TURNS) {
    console.warn(`Agent nedokončil úkol ani po ${MAX_TURNS} kolech.`);
  }
}