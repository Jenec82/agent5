import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";

// Kořen, mimo který agent nesmí zapisovat (složka, odkud se skript spouští)
const ROOT = process.cwd();

// Převede cestu od modelu na absolutní cestu uvnitř ROOT.
// "/test3/vtip.txt" i "test3/vtip.txt" -> <ROOT>/test3/vtip.txt
function resolveSafePath(filePath: string): string {
  const resolved = path.resolve(ROOT, filePath.replace(/^\/+/, ""));
  if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) {
    throw new Error(`Cesta ${filePath} vede mimo povolenou složku.`);
  }
  return resolved;
}

function createFile(filePath: string, fileText: string | undefined): string {
  if (fileText === undefined) {
    throw new Error("Příkaz create vyžaduje parametr file_text.");
  }
  const target = resolveSafePath(filePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, fileText, "utf8");
  return `Soubor ${filePath} vytvořen.`;
}

function insertText(filePath: string, insertLine: number | undefined, text: string | undefined): string {
  if (insertLine === undefined || text === undefined) {
    throw new Error("Příkaz insert vyžaduje parametry insert_line a insert_text.");
  }
  const target = resolveSafePath(filePath);
  if (!fs.existsSync(target)) {
    throw new Error(`Soubor ${filePath} neexistuje.`);
  }
  const lines = fs.readFileSync(target, "utf8").split("\n");
  if (insertLine < 0 || insertLine > lines.length) {
    throw new Error(`insert_line musí být mezi 0 a ${lines.length}.`);
  }
  // insert_line = 0 vloží text na začátek, N vloží za N-tý řádek
  lines.splice(insertLine, 0, ...text.split("\n"));
  fs.writeFileSync(target, lines.join("\n"), "utf8");
  return `Text vložen do ${filePath} za řádek ${insertLine}.`;
}

function viewPath(filePath: string, viewRange: [number, number] | undefined): string {
  const target = resolveSafePath(filePath);
  if (!fs.existsSync(target)) {
    throw new Error(`Cesta ${filePath} neexistuje.`);
  }

  // Složka: vypíšeme soubory a podsložky (2 úrovně, bez skrytých)
  if (fs.statSync(target).isDirectory()) {
    const entries: string[] = [];
    const walk = (dir: string, depth: number) => {
      for (const name of fs.readdirSync(dir).sort()) {
        if (name.startsWith(".") || name === "node_modules") continue;
        const full = path.join(dir, name);
        const isDir = fs.statSync(full).isDirectory();
        entries.push(path.relative(target, full) + (isDir ? "/" : ""));
        if (isDir && depth < 2) walk(full, depth + 1);
      }
    };
    walk(target, 1);
    return entries.length ? `Obsah ${filePath}:\n${entries.join("\n")}` : `Složka ${filePath} je prázdná.`;
  }

  // Soubor: vrátíme obsah s čísly řádků (od 1)
  const lines = fs.readFileSync(target, "utf8").split("\n");
  let start = 1;
  let end = lines.length;
  if (viewRange) {
    // view_range = [od, do], obojí včetně; do = -1 znamená do konce souboru
    start = viewRange[0];
    end = viewRange[1] === -1 ? lines.length : viewRange[1];
    if (start < 1 || start > lines.length || end < start || end > lines.length) {
      throw new Error(`view_range musí být v rozsahu 1 až ${lines.length}.`);
    }
  }
  return lines
    .slice(start - 1, end)
    .map((line, i) => `${start + i}: ${line}`)
    .join("\n");
}

function replaceText(filePath: string, oldStr: string | undefined, newStr: string | undefined): string {
  if (oldStr === undefined) {
    throw new Error("Příkaz str_replace vyžaduje parametr old_str.");
  }
  const target = resolveSafePath(filePath);
  if (!fs.existsSync(target)) {
    throw new Error(`Soubor ${filePath} neexistuje.`);
  }
  const content = fs.readFileSync(target, "utf8");
  // old_str musí být v souboru přesně jednou, jinak by nebylo jasné, co nahradit
  const count = content.split(oldStr).length - 1;
  if (count === 0) {
    throw new Error("Text old_str nebyl v souboru nalezen.");
  }
  if (count > 1) {
    throw new Error(`Text old_str je v souboru ${count}x, upřesni ho, aby byl jedinečný.`);
  }
  // Funkce místo řetězce, aby se $ v new_str nebralo jako speciální znak
  fs.writeFileSync(target, content.replace(oldStr, () => newStr ?? ""), "utf8");
  return `Text v ${filePath} nahrazen.`;
}

// Parametry, které text editor tool (text_editor_20250728) posílá v tool_use.input
type EditorInput = {
  command: "view" | "create" | "str_replace" | "insert";
  path: string;
  file_text?: string;      // create
  old_str?: string;        // str_replace
  new_str?: string;        // str_replace
  insert_line?: number;    // insert
  insert_text?: string;    // insert
  view_range?: [number, number]; // view
};

export default function handleEditorTool(toolCall: Anthropic.ToolUseBlock): string {
  // SDK typuje input jako unknown – tady říkáme, jaký tvar očekáváme
  const inputParams = toolCall.input as EditorInput;
  const command = inputParams.command;
  const filePath = inputParams.path;

  try {
    switch (command) {
      case "view":
        return viewPath(filePath, inputParams.view_range);
      case "str_replace":
        return replaceText(filePath, inputParams.old_str, inputParams.new_str);
      case "create":
        return createFile(filePath, inputParams.file_text);
      case "insert":
        return insertText(filePath, inputParams.insert_line, inputParams.insert_text);
      default:
        return `Chyba: neznámý příkaz ${command}`;
    }
  } catch (error) {
    // Chybu vrátíme jako text, aby ji model viděl a mohl na ni reagovat
    return `Chyba: ${(error as Error).message}`;
  }
}
