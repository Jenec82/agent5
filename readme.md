# AI rezervační agent pro maséra

Autonomní agent postavený na **Claude API (Anthropic SDK)**, který vyřizuje objednávky na masáže přímo z e-mailové schránky. Přečte nové e-maily, pozná v nich objednávku, ověří volný termín v Google Kalendáři, založí rezervaci a zákazníkovi odpoví potvrzením s pozvánkou do kalendáře (.ics).

Projekt vznikl jako součást mé výuky tvorby AI agentů. Agentní smyčku jsem napsal sám, nástroje napsal Claude, bez frameworků typu LangChain, abych rozuměl tomu, co se v agentovi doopravdy děje. Agent nikde on-line neběží.

## Co agent umí

- **Čte poštu přes IMAP**: vypíše nepřečtené zprávy a načte jejich obsah (MIME, diakritika, přílohy).
- **Rozpozná objednávku**: určí službu (masáž zad 20/30 min, šíje 20 min, celotělová 30 min), datum a čas.
- **Hlídá kalendář**: rezervace se nesmí překrývat a musí být v pracovní době (Po–Pá 9–19, oběd 12–13). Když se dostupnost nepodaří ověřit, událost nezaloží.
- **Spravuje rezervace**: vytváří, mění a ruší události v Google Kalendáři. Změnit nebo zrušit může jen rezervaci, jejíž e-mail v poznámce odpovídá odesílateli.
- **Odpovídá zákazníkovi přes SMTP**: potvrzení s datem, časem a délkou masáže, s přiloženou pozvánkou `.ics`.
- **Doptá se**: když v e-mailu chybí důležité údaje, zeptá se zákazníka.
- **Třídí schránku**: každý zpracovaný e-mail přesune do složky „Vyřízeno“ nebo „K ručnímu vyřízení“, takže člověk hned vidí, co zbývá.

## Technologie

TypeScript · Node.js · [Anthropic SDK](https://github.com/anthropics/anthropic-sdk-typescript) (Claude, tool use) · Google Calendar API (`googleapis`) · IMAP (`imapflow`, `mailparser`) · SMTP (`nodemailer`)

## Spuštění

Potřebuješ Node.js 22+, API klíč Anthropic, e-mailovou schránku s IMAP/SMTP a Google Cloud service account s přístupem ke kalendáři (kalendář musí být sdílený s e-mailem service accountu).

```bash
npm install
```

Vytvoř soubor `.env`:

```bash
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_CALENDAR_ID=...@group.calendar.google.com

SMTP_HOST_INCOMING=imap.example.com   # IMAP server
SMTP_PORT_INCOMING=993
SMTP_HOST_OUTGOING=smtp.example.com
SMTP_PORT_OUTGOING=465
SMTP_USER=rezervace@example.com
SMTP_PASS=...
SMTP_FROM="Masáže <rezervace@example.com>"   # volitelné

MAILBOX_DONE=Vyřízeno                  # volitelné
MAILBOX_FAILED=K ručnímu vyřízení      # volitelné
```

JSON klíč service accountu ulož do kořene projektu a jeho název uveď v [agent5.ts](agent5.ts) (`keyFile`).

```bash
npx tsx agent5.ts
```

Agent zpracuje všechny nepřečtené e-maily a průběh (volané nástroje a jejich výsledky) vypisuje do konzole.

### Trvalý běh (IMAP IDLE)

```bash
npx tsx agent5.ts --watch
```

Agent nejdřív zpracuje nepřečtenou poštu a pak drží spojení se schránkou v režimu IMAP IDLE. Server mu sám oznámí novou zprávu v INBOXu a agent se během pár sekund spustí. Běží vždy nejvýš jeden běh agenta: pošta, která přijde mezitím, se zpracuje hned po něm. Po výpadku spojení se watcher znovu připojí (s rostoucí prodlevou) a zkontroluje, co mezitím přišlo. Ukončení: Ctrl+C (počká na doběhnutí agenta).

Potvrzování odeslání e-mailu v konzoli (`confirmSend` v [tools/smtp.ts](tools/smtp.ts)) musí být v tomto režimu vypnuté, jinak by agent čekal na odpověď z klávesnice.

## Možná rozšíření

- Spouštění v intervalu (cron) nebo při příchodu nové pošty (IMAP IDLE)
- Business pravidla (pracovní doba, svátky) kontrolovat v kódu, ne jen v promptu
- HTML e-mail se standartním podpisem
