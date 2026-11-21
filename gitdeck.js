#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn, spawnSync } = require("node:child_process");
const { StringDecoder } = require("node:string_decoder");
const { version } = require("./package.json");

const isWin = process.platform === "win32";
const home = os.homedir();
const configDir = isWin
  ? path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "gitdeck")
  : path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "gitdeck");
const registryFile = path.join(configDir, "repositories.json");
const settingsFile = path.join(configDir, "settings.json");
const esc = "\x1b[";
const color = (code, value) => `${esc}${code}m${value}${esc}0m`;
const themes = {
  ocean: { name: "Ocean Blue", primary: "38;5;81", secondary: "38;5;45", success: "38;5;114", danger: "38;5;203", warning: "38;5;220", muted: "38;5;245", selection: "48;5;24;1" },
  emerald: { name: "Emerald", primary: "38;5;84", secondary: "38;5;49", success: "38;5;120", danger: "38;5;203", warning: "38;5;220", muted: "38;5;245", selection: "48;5;22;1" },
  violet: { name: "Violet", primary: "38;5;141", secondary: "38;5;213", success: "38;5;114", danger: "38;5;203", warning: "38;5;220", muted: "38;5;245", selection: "48;5;54;1" },
  amber: { name: "Amber", primary: "38;5;220", secondary: "38;5;208", success: "38;5;114", danger: "38;5;203", warning: "38;5;227", muted: "38;5;245", selection: "48;5;94;1" },
  terracotta: { name: "Terracotta Orange", primary: "38;2;224;136;103", secondary: "38;2;246;173;134", success: "38;5;114", danger: "38;5;203", warning: "38;5;220", muted: "38;5;248", selection: "48;2;86;47;36;1", logoShadow: "38;2;151;84;64" },
  monochrome: { name: "Monochrome", primary: "37", secondary: "97", success: "37", danger: "37", warning: "37", muted: "90", selection: "48;5;238;1" },
  red: { name: "Crimson Red", primary: "38;5;203", secondary: "38;5;210", success: "38;5;114", danger: "38;5;217", warning: "38;5;220", muted: "38;5;245", selection: "48;5;52;1", logoShadow: "38;5;124" },
  pink: { name: "Rose Pink", primary: "38;5;212", secondary: "38;5;218", success: "38;5;114", danger: "38;5;203", warning: "38;5;220", muted: "38;5;245", selection: "48;5;89;1", logoShadow: "38;5;126" },
  gradient: {
    name: "Gradient", primary: "38;2;106;214;255", secondary: "38;2;225;151;255",
    success: "38;5;114", danger: "38;5;203", warning: "38;5;220", muted: "38;5;245",
    selection: "48;2;53;42;89;1", logoShadow: "38;2;74;58;108",
    logoGradient: [[106, 214, 255], [245, 133, 221]],
  },
};

function readSettings() {
  try {
    const data = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
    return { theme: themes[data.theme] ? data.theme : "ocean" };
  } catch { return { theme: "ocean" }; }
}

let settings = readSettings();
const activeTheme = () => themes[settings.theme] || themes.ocean;
const cyan = (s) => color(activeTheme().primary, s);
const accent = (s) => color(activeTheme().secondary, s);
const dim = (s) => color(activeTheme().muted, s);
const green = (s) => color(activeTheme().success, s);
const red = (s) => color(activeTheme().danger, s);
const yellow = (s) => color(activeTheme().warning, s);
const bold = (s) => color("1", s);
const inverse = (s) => color(activeTheme().selection, s);
const nerdFont = process.env.GITDECK_NERD_FONT === "1";
// Git from the tmux plugin; folder and status glyphs from Programmew's dotfiles.
const projectIcons = nerdFont
  ? { project: "\ue702", folder: "\u{F0256}", branch: "\uf126", upstream: "\u{F06C3}", changes: "\u{F03EC}" }
  : { project: "◆", folder: "⌂", branch: "●", upstream: "↑", changes: "±" };

function projectPalette() {
  if (settings.theme === "monochrome") {
    const { primary, secondary, muted } = activeTheme();
    return { folder: primary, branch: secondary, upstream: muted, changes: primary, symbol: secondary };
  }
  return {
    folder: "38;2;196;165;242",
    branch: "38;2;154;220;175",
    upstream: "38;2;168;197;250",
    changes: "38;2;244;188;132",
    symbol: "38;2;226;155;207",
  };
}

function promptColor(ansi) {
  const [, mode, value, greenValue, blueValue] = ansi.split(";").map(Number);
  let rgb;
  if (mode === 2) rgb = [value, greenValue, blueValue];
  else if (mode === 5 && value >= 232) rgb = Array(3).fill(8 + (value - 232) * 10);
  else if (mode === 5) {
    const levels = [0, 95, 135, 175, 215, 255];
    const index = value - 16;
    rgb = [levels[Math.floor(index / 36)], levels[Math.floor(index / 6) % 6], levels[index % 6]];
  } else rgb = Array(3).fill(ansi === "97" ? 255 : ansi === "90" ? 128 : 205);
  return `#${Buffer.from(rgb).toString("hex")}`;
}

const glyphs = {
  G: [" ███ ", "█   █", "█    ", "█ ███", " ███ "],
  I: ["█████", "  █  ", "  █  ", "  █  ", "█████"],
  T: ["█████", "  █  ", "  █  ", "  █  ", "  █  "],
  D: ["████ ", "█   █", "█   █", "█   █", "████ "],
  E: ["█████", "█    ", "████ ", "█    ", "█████"],
  C: [" ████", "█    ", "█    ", "█    ", " ████"],
  K: ["█   █", "█  █ ", "███  ", "█  █ ", "█   █"],
};
const logo = Array.from({ length: 5 }, (_, row) =>
  [..."GITDECK"].map((letter) => glyphs[letter][row]).join("  ")
);

function readRepos() {
  try {
    const data = JSON.parse(fs.readFileSync(registryFile, "utf8"));
    return Array.isArray(data) ? data.filter((r) => r && r.path) : [];
  } catch { return []; }
}

function saveRepos(repos) {
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(registryFile, `${JSON.stringify(repos, null, 2)}\n`, "utf8");
}

function saveSettings() {
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(settingsFile, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
}

function git(args, cwd, options = {}) {
  try {
    return spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true, ...options });
  } catch (error) {
    return { status: 1, stdout: "", stderr: error.message };
  }
}

function resolveRepoInput(value) {
  const unquoted = value.trim().replace(/^["']|["']$/g, "");
  return path.resolve(unquoted.replace(/^~(?=$|[\\/])/, home));
}

function repositoryRoot(dir) {
  try {
    if (!fs.statSync(dir).isDirectory()) return "";
  } catch { return ""; }
  const result = git(["rev-parse", "--show-toplevel"], dir);
  return result.status === 0 ? path.resolve(result.stdout.trim()) : "";
}

function branchAt(dir) {
  if (!fs.existsSync(dir)) return "path missing";
  const result = git(["branch", "--show-current"], dir);
  return result.status === 0 ? (result.stdout.trim() || "detached HEAD") : "not a repository";
}

function upstreamAt(dir) {
  if (!fs.existsSync(dir)) return "unavailable";
  const result = git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"], dir);
  return result.status === 0 ? result.stdout.trim() : "no upstream";
}

function branchLabel(dir) {
  return `${branchAt(dir)}  →  ${upstreamAt(dir)}`;
}

function workingTreeStatus(dir) {
  const result = git(["--no-optional-locks", "status", "--porcelain=v1", "-z", "--branch", "--ahead-behind", "-uall"], dir);
  if (result.status !== 0) return null;
  const [header, ...entries] = result.stdout.split("\0");
  let changed = 0;
  for (let i = 0; i < entries.length && entries[i]; i++) {
    changed++;
    if (/[RC]/.test(entries[i].slice(0, 2))) i++;
  }
  return { header, changed };
}

function projectHint(repo) {
  const root = repositoryRoot(repo.path);
  if (!root) return [{ text: "Path unavailable", paint: yellow }];
  const upstream = upstreamAt(root);
  const monochrome = settings.theme === "monochrome";
  const paintUpstream = monochrome ? dim : text => color("38;5;151", text);
  const paintPath = monochrome ? dim : text => color("38;5;253", text);
  const status = workingTreeStatus(root);
  let summary = "Status unavailable";
  let paintStatus = yellow;
  if (status) {
    const { header, changed } = status;
    const ahead = upstream === "no upstream" || header.endsWith(" [gone]")
      ? "–"
      : Number(header.match(/\[(?:ahead (\d+))(?:, behind \d+)?\]$/)?.[1] || 0);
    summary = `${changed} ${changed === 1 ? "file" : "files"} / ↑${ahead}`;
    paintStatus = monochrome ? bold : text => color("38;5;222", text);
  }
  return [
    { text: summary, paint: paintStatus, width: Math.max(18, summary.length + 2) },
    { text: branchAt(root), paint: accent, branchColumn: true },
    { text: " / " + upstream, paint: upstream === "no upstream" ? yellow : paintUpstream, branchColumn: true },
    { text: "  |  " + root, paint: paintPath, folder: root },
  ];
}

function repoName(repo) { return repo.name || path.basename(repo.path); }

function clear() { process.stdout.write(`${esc}2J${esc}H`); }

function visibleText(value) { return String(value).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, ""); }

function truncate(value, maxLength) {
  const chars = Array.from(visibleText(value));
  if (chars.length <= maxLength) return chars.join("");
  return `${chars.slice(0, Math.max(0, maxLength - 1)).join("")}…`;
}

function cursorRowAfter(output) { return 1 + (output.match(/\n/g) || []).length; }

function frame(title, subtitle = "", paintSubtitle = dim, backKey = "Esc", backHovered = false, write = process.stdout.write.bind(process.stdout)) {
  if (arguments.length < 6) clear();
  const width = Math.max(24, (process.stdout.columns || 80) - 5);
  const titleText = truncate(title, Math.max(12, width - 14));
  const subtitleText = truncate(subtitle, width);
  const output = `\n  ${(backHovered ? inverse : cyan)("\u2190 Back")} ${dim("[" + backKey + "]")}\n\n  ${cyan("◆")} ${bold("GITDECK")}  ${dim("/ ")} ${accent(titleText)}\n${subtitleText ? `  ${paintSubtitle(subtitleText)}\n` : ""}  ${dim("─".repeat(width))}\n\n`;
  write(output);
  return cursorRowAfter(output);
}

function renderWordmark(width, margin, scale) {
  const theme = activeTheme();
  const shadow = theme.logoShadow || theme.muted;
  const gradientColors = (length) => {
    const [start, end] = theme.logoGradient;
    return Array.from({ length }, (_, column) => {
      const progress = column / (length - 1);
      const rgb = start.map((channel, i) => Math.round(channel + (end[i] - channel) * progress));
      return `38;2;${rgb.join(";")}`;
    });
  };
  const face = logo.flatMap(line =>
    Array(scale).fill(Array.from(line, cell => cell.repeat(scale)).join("")),
  );
  const logoWidth = face[0].length + 1;
  const gradient = theme.logoGradient && gradientColors(logoWidth - 1);
  return width >= logoWidth
    ? [...face, ""].map((line, row) => margin + Array.from(
        { length: logoWidth },
        (_, column) => {
          if (line[column] === "\u2588") return color(gradient?.[column] || theme.primary, "\u2588");
          return face[row - 1]?.[column - 1] === "\u2588" ? color(shadow, "\u2592") : " ";
        },
      ).join(""))
    : [margin + (gradient
      ? gradientColors(7).map((code, i) => color(`1;${code}`, "GITDECK"[i])).join("")
      : cyan("GIT") + bold("DECK"))];
}

function mainFrame(subtitle, width, margin, write, heading = "Repositories") {
  const scale = width >= logo[0].length * 2 + 1 && (process.stdout.rows || 24) >= 24 ? 2 : 1;
  const wordmark = renderWordmark(width, margin, scale).join("\n");
  const output = `\n${wordmark}\n\n${margin}${cyan(heading)}\n${margin}${dim(truncate(subtitle, width))}\n\n`;
  write(output);
  return cursorRowAfter(output);
}

function prompt(label, initial = "", mouseBack = false) {
  return new Promise((resolve) => {
    process.stdin.setRawMode(false);
    process.stdin.pause();
    const readline = require("node:readline");
    const input = mouseBack ? new (require("node:stream").PassThrough)() : process.stdin;
    const rl = readline.createInterface({ input, output: process.stdout });
    let hovered = false;
    const mouseInput = chunk => {
      const report = /\x1b\[<(\d+);(\d+);(\d+)([Mm])/g;
      const text = chunk.toString();
      let offset = 0;
      for (const event of text.matchAll(report)) {
        input.write(text.slice(offset, event.index));
        offset = event.index + event[0].length;
        const [, button, column, row, state] = event;
        const onBack = Number(row) === 2 && Number(column) >= 3 && Number(column) <= 14;
        if (onBack && Number(button) === 0 && state === "M") {
          rl.close();
          return;
        }
        if (hovered !== onBack) {
          hovered = onBack;
          const back = (hovered ? inverse : cyan)("\u2190 Back");
          process.stdout.write(`\x1b7${esc}2;3H${back}\x1b8`);
        }
      }
      input.write(text.slice(offset));
    };
    if (mouseBack) {
      process.stdin.setRawMode(true);
      process.stdin.on("data", mouseInput);
      process.stdout.write("\x1b[?1003h\x1b[?1006h");
      process.stdin.resume();
    }
    const cancel = (_, key) => {
      if (key?.name === "escape") rl.close();
    };
    input.on("keypress", cancel);
    rl.once("close", () => {
      input.off("keypress", cancel);
      if (mouseBack) {
        process.stdin.off("data", mouseInput);
        process.stdin.pause();
        process.stdin.setRawMode(false);
        process.stdout.write("\x1b[?1006l\x1b[?1003l");
        input.end();
      }
      resolve("");
    });
    rl.question(`  ${label}${initial ? ` (${initial})` : ""}\n  › `, (answer) => {
      resolve(answer.trim() || initial);
      rl.close();
    });
  });
}

function waitKey(message = "Press any key to continue") {
  return new Promise((resolve) => {
    process.stdout.write(`\n  ${dim(message)} `);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.once("data", () => { process.stdin.pause(); resolve(); });
  });
}

async function choose(title, subtitle, items, selected = 0, isHome = false, confirmPreview = false) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("GitDeck requires an interactive terminal.");
  }
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdout.write("\x1b[?1003h\x1b[?1006h");
  return new Promise((resolve) => {
    const repoCount = isHome ? items.length - 3 : items.length;
    const itemIndices = Array.from({ length: repoCount }, (_, index) => index);
    let visibleItems = itemIndices;
    let searchQuery = null;
    let selectionBeforeSearch = selected;
    let itemRows = [];
    const folderLinks = new Map();
    let footerRow, footerLinks;
    let hover = "";
    let inputBuffer = "";
    const inputDecoder = new StringDecoder("utf8");
    const moveSelection = offset => {
      if (!visibleItems.length) return;
      const position = visibleItems.indexOf(selected);
      selected = visibleItems[(position + offset + visibleItems.length) % visibleItems.length];
    };
    const filterProjects = query => {
      searchQuery = query;
      const term = query.trim().toLowerCase();
      visibleItems = itemIndices.filter(index => items[index].label.toLowerCase().includes(term));
      selected = visibleItems[0] ?? -1;
      hover = "";
    };
    const finish = (choice) => {
      process.stdin.off("data", onData);
      process.stdout.off("resize", draw);
      process.stdout.write("\x1b[?1006l\x1b[?1003l");
      process.stdin.pause();
      resolve(choice);
    };
    let previousLines = [];
    const draw = (incremental = false) => {
      items[selected]?.preview?.();
      let screen = "";
      const write = text => { screen += text; };
      const columns = process.stdout.columns || 80;
      const width = Math.max(8, columns - 5);
      const margin = "  ";
      const searching = searchQuery !== null;
      let row = isHome || confirmPreview
        ? mainFrame(searching ? `Search projects: ${searchQuery}▏` : subtitle, width, margin, write, confirmPreview ? title : undefined)
        : frame(title, subtitle, dim, "Esc", hover === "back", write);
      itemRows = [];
      folderLinks.clear();
      const rows = process.stdout.rows || 24;
      const roomBelowHeader = rows - row;
      const previewSpacing = 2;
      const previewHeight = confirmPreview && width >= 24 && roomBelowHeader >= 3 + previewSpacing + 1
        ? (roomBelowHeader >= repoCount + 5 + previewSpacing ? 5 : 3)
        : 0;
      const reservedRows = previewHeight ? previewHeight + previewSpacing : 1;
      const capacity = Math.max(1, roomBelowHeader - reservedRows);
      const first = Math.max(0, visibleItems.indexOf(selected) - capacity + 1);
      const drawItem = (item, i) => {
        const rowForItem = row++;
        itemRows[i] = rowForItem;
        const shortcut = item.key ? item.key.toUpperCase() + " " : "  ";
        const room = width - 3 - shortcut.length;
        const repository = Array.isArray(item.hint);
        const nameWidth = Math.min(24, Math.max(8, Math.floor(room * 0.23)));
        const statusWidth = repository ? item.hint[0]?.width || 0 : 0;
        const branchWidth = Math.min(24, Math.max(6, Math.floor((room - statusWidth) * 0.22)));
        const name = truncate(item.label, Math.min(repository ? nameWidth : 32, room));
        const label = repository ? name.padEnd(Math.min(nameWidth, room)) : name;
        const hintRoom = room - label.length - 2;
        const parts = Array.isArray(item.hint) ? item.hint : [{ text: item.hint || "", paint: dim }];
        let remaining = Math.max(0, hintRoom);
        let hint = "", paintedHint = "";
        for (const { text, paint, folder, width: partWidth, branchColumn } of parts) {
          if (remaining < 4 || !text) break;
          const fixedWidth = partWidth || (branchColumn && branchWidth + (text.startsWith(" / ") ? 3 : 0));
          const column = Math.min(remaining, fixedWidth || remaining);
          const segment = fixedWidth
            ? truncate(text, column).padEnd(column)
            : truncate(text, column);
          if (isHome && folder) {
            const start = 1 + Array.from(margin + "   " + label + "  " + hint).length;
            folderLinks.set(itemRows[i], { start, end: start + Array.from(segment).length, folder });
          }
          hint += segment;
          paintedHint += folder && hover === "folder:" + rowForItem ? bold(yellow(segment)) : paint(segment);
          remaining -= Array.from(segment).length;
        }
        const gap = hint ? "  " : "";
        const padding = " ".repeat(Math.max(0, room - Array.from(label + gap + hint).length));
        const active = i === selected || hover === "row:" + rowForItem;
        const paintedLabel = item.paint ? item.paint(label) : Array.isArray(item.hint) ? bold(label) : label;
        const content = active
          ? inverse("  " + (paintedLabel + gap + paintedHint).replaceAll(esc + "0m", esc + "0;" + activeTheme().selection + "m") + padding + shortcut)
          : "  " + paintedLabel + gap + paintedHint + padding + accent(shortcut);
        write(margin + (active ? cyan("\u258c") : " ") + content + "\n");
      };
      visibleItems.slice(first, first + capacity).forEach(index => drawItem(items[index], index));
      if (searching && !visibleItems.length) {
        write(margin + dim(truncate("No matching projects", width)) + "\n");
        row++;
      }
      const shortcuts = searching
        ? [["Esc close search", "\x1b"], ["Enter shell", "\r"], ["Up/Down move"]]
        : isHome
        ? [["/ Search", "/"], ["A Add repo", "a"], ["E Edit", "e"], ["S Settings", "s"],
           ["Q Quit", "q"], ["Enter shell", "\r"], ["Up/Down move"]]
        : confirmPreview
          ? [["Enter to save", "\r"], ["Q Back", "q"], ["Up/Down preview"]]
          : [["Up/Down move"], ["Enter select", "\r"], ["Q Back", "q"]];
      footerLinks = [];
      const footerParts = [];
      const versionLabel = isHome ? `v${version}` : "";
      const footerWidth = versionLabel ? Math.max(0, width - versionLabel.length - 3) : width;
      let x = margin.length + 1;
      for (const [label, key] of shortcuts) {
        if (x + label.length > margin.length + footerWidth + 1) break;
        footerParts.push((key && hover === "key:" + key ? inverse : key === "a" ? green : key || confirmPreview ? accent : dim)(label));
        if (key) footerLinks.push({ start: x, end: x + label.length, key });
        x += label.length + 3;
      }
      let footerText = footerParts.join("   ");
      if (versionLabel) {
        const spacing = Math.max(0, width - visibleText(footerText).length - versionLabel.length);
        footerText += " ".repeat(spacing) + dim(versionLabel);
      }
      if (!previewHeight && row + 1 < rows) {
        write(margin + dim("\u2500".repeat(width)) + "\n");
        row++;
      }
      if (previewHeight) {
        const previewWidth = Math.min(width, 68);
        const monochrome = settings.theme === "monochrome";
        const diffLines = [
          ["-", "git status", activeTheme().danger, monochrome ? "48;5;235" : "48;5;52"],
          ["+", "git status --short", activeTheme().success, monochrome ? "48;5;238" : "48;5;22"],
        ];
        const previewLines = [
          `${cyan("Diff preview")}  ${dim("README.md")}`,
          ...(previewHeight === 5 ? [`${dim("1    ")}${accent(truncate("## Check your changes", previewWidth - 5))}`] : []),
          ...diffLines.map(([marker, content, foreground, background]) => {
            const prefix = `2 ${marker}  `;
            const body = content.padEnd(previewWidth - prefix.length);
            return color(`${background};${foreground}`, prefix) + color(`${background};97`, body);
          }),
          ...(previewHeight === 5 ? [dim("\u2500".repeat(previewWidth))] : []),
        ];
        write("\n".repeat(rows - row - previewHeight - 1));
        write(previewLines.map(line => margin + line + "\n").join(""));
        write("\n");
        row = rows;
      }
      footerRow = Math.max(rows, row);
      write("\n".repeat(Math.max(0, rows - row)) + margin + footerText);

      const lines = screen.split("\n");
      if (incremental && lines.length === previousLines.length) {
        const changes = lines.map((line, index) => line === previousLines[index]
          ? ""
          : `${esc}${index + 1};1H${line}${esc}K`).join("");
        if (changes) process.stdout.write(`\x1b7${changes}\x1b8`);
      } else {
        process.stdout.write(`${esc}2J${esc}H${screen}`);
      }
      previousLines = lines;
    };
    draw();
    const onInput = text => {
      inputBuffer += text;
      if (!inputBuffer) return;
      const mouseStart = inputBuffer.indexOf("\x1b[<");
      if (mouseStart >= 0) {
        const mouseEnd = inputBuffer.slice(mouseStart).search(/[Mm]/);
        if (mouseEnd < 0) return;
        const sequence = inputBuffer.slice(mouseStart, mouseStart + mouseEnd + 1);
        inputBuffer = inputBuffer.slice(0, mouseStart) + inputBuffer.slice(mouseStart + mouseEnd + 1);
        const mouse = sequence.match(/^\x1b\[<(\d+);(\d+);(\d+)([Mm])$/);
        if (mouse) {
          const button = Number(mouse[1]);
          const y = Number(mouse[3]);
          const x = Number(mouse[2]);
          if ((button & 32) !== 0) {
            const folder = folderLinks.get(y);
            const link = y === footerRow && footerLinks.find(({ start, end }) => x >= start && x < end);
            const target = !isHome && !confirmPreview && y === 2 && x >= 3 && x <= 14 ? "back"
              : folder && x >= folder.start && x < folder.end ? "folder:" + y
              : link ? "key:" + link.key : itemRows.includes(y) && x >= 3 && x <= (process.stdout.columns || 80) - 3
                ? "row:" + y : "";
            if (target !== hover) {
              hover = target;
              draw(true);
            }
          } else if ((button & 64) !== 0 && mouse[4] === "M") {
            moveSelection((button & 1) === 0 ? -1 : 1);
            draw(true);
          } else if ((button & 3) === 0 && mouse[4] === "M") {
            if (!isHome && !confirmPreview && y === 2 && x <= 14) {
              finish(-1);
              return;
            }
            if (y === footerRow) {
              const x = Number(mouse[2]);
              const link = footerLinks.find(({ start, end }) => x >= start && x < end);
              if (link) onInput(link.key);
              return;
            }
            const folderLink = folderLinks.get(y);
            const column = Number(mouse[2]);
            if (folderLink && column >= folderLink.start && column < folderLink.end) {
              finish({ folder: folderLink.folder });
              return;
            }
            const clicked = itemRows.indexOf(y);
            if (clicked >= 0) {
              if (items[clicked].preview) {
                selected = clicked;
                draw(true);
              } else finish(clicked);
              return;
            }
          }
        }
        if (inputBuffer) {
          const remaining = inputBuffer;
          inputBuffer = "";
          onInput(remaining);
        }
        return;
      }
      if (inputBuffer.startsWith("\x1b[<")) return;
      const key = inputBuffer;
      inputBuffer = "";
      const searching = searchQuery !== null;
      if (key === "\u001b[A" || (!searching && key === "k")) moveSelection(-1);
      else if (key === "\u001b[B" || (!searching && key === "j")) moveSelection(1);
      else if (searching && key === "\x1b") {
        searchQuery = null;
        visibleItems = itemIndices;
        selected = selectionBeforeSearch;
        hover = "";
      } else if (isHome && !searching && /^\/[^\p{Cc}]*$/u.test(key)) {
        selectionBeforeSearch = selected;
        filterProjects(key.slice(1));
      } else if (searching && (key === "\x7f" || key === "\b")) {
        filterProjects(Array.from(searchQuery).slice(0, -1).join(""));
      } else if (searching && /^[^\p{Cc}]+$/u.test(key)) {
        filterProjects(searchQuery + key);
      } else if (!searching && isHome && key.toLowerCase() === "e" && selected < repoCount) {
        finish({ edit: selected });
        return;
      }
      else if (!searching && items.some((item) => item.key && key.toLowerCase() === item.key)) {
        const shortcutItem = items.find((item) => item.key && key.toLowerCase() === item.key);
        finish(items.indexOf(shortcutItem));
        return;
      }
      else if (key === "\r" || key === "\n") {
        if (searching && selected < 0) return;
        if (items[selected]?.preview && !confirmPreview) return;
        finish(isHome && items.length === 3 ? items.findIndex(item => item.key === "a") : selected);
        return;
      } else if (key === "q" || key === "\u0003" || key === "\u001b") {
        finish(-1);
        return;
      }
      draw(true);
    };
    const onData = buffer => onInput(inputDecoder.write(buffer));
    process.stdin.on("data", onData);
    process.stdout.on("resize", draw);
  });
}

async function addRepo(repos) {
  let feedback = "";
  while (true) {
    frame("Add repository", "Register a local Git repository");
    if (feedback) process.stdout.write(`  ${feedback}\n\n`);
    process.stdout.write(`  ${dim("Paste a folder path. Press Enter on an empty line to go back.")}\n\n`);
    const entered = await prompt(cyan("Repository path"), "", true);
    if (!entered) return;

    const root = repositoryRoot(resolveRepoInput(entered));
    if (!root) {
      feedback = red("No Git repository found at that path. Check the folder and try again.");
      continue;
    }

    const pathKey = value => isWin ? path.resolve(value).toLowerCase() : path.resolve(value);
    const duplicate = repos.find(repo => pathKey(repo.path) === pathKey(root));
    if (duplicate) {
      feedback = yellow(`Already registered as ${repoName(duplicate)}.`);
      continue;
    }

    const repo = { path: root, name: path.basename(root) || root };
    try {
      saveRepos([...repos, repo]);
    } catch (error) {
      feedback = red(`Could not save the repository list (${error.code || "write failed"}).`);
      continue;
    }
    repos.push(repo);
    frame("Repository added", repoName(repo), green);
    process.stdout.write(`  ${cyan(root)}\n`);
    await waitKey();
    return;
  }
}

async function settingsMenu() {
  const previous = settings.theme;
  const themeItems = Object.entries(themes).map(([id, theme]) => ({
    label: theme.name,
    preview: () => { settings.theme = id; },
  }));
  await choose(
    "Color theme",
    "Preview with the arrows or mouse. Press Enter to save.",
    themeItems,
    Object.keys(themes).indexOf(previous),
    false,
    true,
  );
  if (settings.theme !== previous) saveSettings();
}

async function updateRepoPath(repo, repos, detectedUnavailable = false) {
  frame(detectedUnavailable ? "Project path unavailable" : "Update project path", `${repoName(repo)}  ·  Current: ${repo.path}`);
  if (detectedUnavailable) {
    process.stdout.write(`  ${yellow("The saved folder is missing or is no longer a Git repository.")}\n\n`);
  }
  const entered = await prompt("Enter the new repository path (blank to cancel)");
  if (!entered) return false;

  const root = repositoryRoot(resolveRepoInput(entered));
  if (!root) {
    frame("Path not updated");
    process.stdout.write(`  ${red("That folder is not an accessible Git repository.")}\n`);
    await waitKey();
    return false;
  }
  const duplicate = repos.find((item) => item !== repo && path.resolve(item.path).toLowerCase() === root.toLowerCase());
  if (duplicate) {
    frame("Path not updated");
    process.stdout.write(`  ${red(`That path is already registered as ${repoName(duplicate)}.`)}\n`);
    await waitKey();
    return false;
  }

  const oldPath = repo.path;
  repo.path = root;
  saveRepos(repos);
  frame("Project path changed", repoName(repo));
  process.stdout.write(`  ${dim("FROM")} ${oldPath}\n`);
  process.stdout.write(`  ${green("TO  ")} ${root}\n`);
  await waitKey();
  return true;
}

async function renameRepo(repo, repos) {
  frame("Rename project", `Current name: ${repoName(repo)}`);
  const entered = await prompt("New project name");
  const name = entered.trim();
  if (!name) return;
  repo.name = name;
  saveRepos(repos);
  frame("Project renamed", name);
  process.stdout.write(`  ${green("✓ Name updated.")}\n`);
  await waitKey();
}

async function showStatus(repo) {
  frame(repoName(repo), `${repo.path}  ·  ${branchAt(repo.path)}`);
  const result = git(["status", "--short", "--branch"], repo.path);
  if (result.status === 0) {
    const lines = result.stdout.trim().split(/\r?\n/);
    if (lines.length === 1 && lines[0].includes("##") && !lines[0].includes("...") && !lines[0].includes("ahead") && !lines[0].includes("behind")) {
      process.stdout.write(`  ${green("✓ Working tree clean.")}\n`);
    } else {
      lines.forEach((line) => process.stdout.write(`  ${line}\n`));
    }
  } else process.stdout.write(`  ${red(result.stderr.trim() || "Could not read repository status.")}\n`);
  await waitKey();
}

function renderProjectStatusBar(columns) {
  const now = new Date();
  const date = now.toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "short", year: "numeric" });
  const time = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const minutes = Math.floor(os.uptime() / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  let uptime = `${minutes % 60}m`;
  if (days) uptime = `${days}d ${hours % 24}h`;
  else if (hours) uptime = `${hours}h ${minutes % 60}m`;

  const uptimeLabel = `${nerdFont ? "\u{F0109}" : "Up"} ${uptime}`;
  const dateLabel = nerdFont ? `\u{F00ED} ${date}` : date;
  const section = "GitDeck / Project shell";
  const width = Math.max(time.length, columns - 4);
  const rightOptions = [`${uptimeLabel}  ${dateLabel} ${time}`, `${uptimeLabel}  ${time}`, time];
  const right = rightOptions.find(option => section.length + 2 + Array.from(option).length <= width) || time;
  const rightWidth = Array.from(right).length;
  const leftSpace = width - rightWidth - 2;
  const left = leftSpace >= section.length ? section : leftSpace > 0 ? truncate("GitDeck", leftSpace) : "";
  const padding = " ".repeat(width - left.length - rightWidth);
  const theme = activeTheme();
  const monochrome = settings.theme === "monochrome";
  const background = theme.selection.replace(/;1$/, "");
  const metadata = monochrome ? "37" : "38;2;217;205;235";
  return `${esc}${background}m${esc}2K  ${esc}1;97m${left}${esc}22;${metadata}m${padding}${right.slice(0, -time.length)}${esc}1;${theme.secondary}m${time}${esc}0m`;
}

function startProjectStatusBar() {
  const output = process.stdout;
  if (!output.isTTY || process.env.TERM === "dumb") return () => {};

  let pinned = false;
  let timer;
  const draw = (resize = false) => {
    if (output.rows < 3 || output.columns < 9) {
      if (pinned) output.write(`${esc}r`);
      pinned = false;
      return;
    }
    // Keep the project header outside the region where shell output scrolls.
    const margins = resize || !pinned ? `${esc}2;${output.rows}r` : "";
    output.write(`\x1b7${margins}${esc}1;1H${renderProjectStatusBar(output.columns)}\x1b8`);
    pinned = true;
  };
  const onResize = () => draw(true);
  const schedule = () => {
    timer = setTimeout(() => {
      draw();
      schedule();
    }, 60_000 - Date.now() % 60_000);
    timer.unref();
  };
  draw();
  output.on("resize", onResize);
  schedule();
  return () => {
    clearTimeout(timer);
    output.off("resize", onResize);
    if (pinned) output.write(`${esc}r`);
  };
}

function renderProjectShell(repo) {
  const local = branchAt(repo.path);
  const upstream = upstreamAt(repo.path);
  const status = workingTreeStatus(repo.path);
  const palette = projectPalette();
  const muted = activeTheme().muted;
  let changes = "Unavailable";
  let changeColor = muted;
  if (status) {
    const { changed } = status;
    changes = changed ? `${changed} ${changed === 1 ? "file" : "files"} changed` : "Clean";
    changeColor = changed ? palette.changes : palette.branch;
  }
  const artwork = [
    `    ${dim("╭──────────╮")}`,
    `  ${cyan("╭──────────╮")} ${dim("│")}`,
    `  ${cyan("│")} ${accent("●──┬───●")} ${cyan("│")} ${dim("│")}`,
    `  ${cyan("│")}    ${green("╰─●")}   ${cyan("│")} ${dim("│")}`,
    `  ${cyan("│")}        ${accent(projectIcons.branch)} ${cyan("│")} ${dim("│")}`,
    `  ${cyan("╰──────────┴")}${dim("─╯")}`,
  ];
  const details = [
    [projectIcons.folder, "Folder", repo.path, palette.folder],
    [projectIcons.branch, "Branch", local, palette.branch],
    [projectIcons.upstream, "Upstream", upstream, upstream === "no upstream" ? muted : palette.upstream],
    [projectIcons.changes, "Changes", changes, changeColor],
  ];
  const columns = process.stdout.columns || 80;
  const terminalRows = process.stdout.rows || 24;
  let mascot = "";
  if (isWin && process.env.WT_SESSION && columns >= 74 && terminalRows >= 16) {
    try {
      mascot = fs.readFileSync(path.join(__dirname, "assets", "project-octocat.sixel"), "ascii");
    } catch { /* Keep the character artwork when the image asset is unavailable. */ }
  }
  const showArtwork = !mascot && columns >= 60 && terminalRows >= 12;
  let artWidth = 0;
  if (mascot) artWidth = 30;
  else if (showArtwork) artWidth = Math.max(...artwork.map(line => visibleText(line).length)) + 3;
  const labelWidth = Math.max(...details.map(([, label]) => label.length));
  const valueWidth = Math.max(1, columns - artWidth - labelWidth - 11);
  const rule = "─".repeat(labelWidth + 4);
  const card = [dim(`╭${rule}╮`)];
  for (const [icon, label, value, ansi] of details) {
    card.push(`${dim("│")} ${color(ansi, icon)} ${bold(label.padEnd(labelWidth))} ${dim("│")}  ${color(ansi, truncate(value, valueWidth))}`);
  }
  card.push(dim(`╰${rule}╯`));
  // Reserve eight rows for the 172 × 114 terminal image.
  if (mascot) card.push("", "");
  const rows = card.map((line, index) => {
    const art = showArtwork ? artwork[index] : "";
    return `  ${art}${" ".repeat(artWidth - visibleText(art).length)}${line}`;
  });
  const title = truncate(repoName(repo), Math.max(1, columns - 14));
  clear();
  const screen = `${renderProjectStatusBar(columns)}\n  ${cyan(projectIcons.project)} ${bold(title)}  ${dim("[exit]")}\n\n${rows.join("\n")}\n\n`;
  const image = mascot ? `${esc}4;3H${mascot}${esc}${rows.length + 5};1H` : "";
  return new Promise(resolve => process.stdout.write(screen + image, resolve));
}

async function openShell(repo) {
  process.stdin.setRawMode(false);
  await renderProjectShell(repo);

  let shell;
  let args = [];
  let env = process.env;
  if (isWin) {
    const pwsh = path.join(process.env.ProgramFiles || "C:/Program Files", "PowerShell", "7", "pwsh.exe");
    shell = fs.existsSync(pwsh) ? pwsh : "powershell.exe";
    const palette = projectPalette();
    env = {
      ...process.env,
      GITDECK_PROMPT_THEME: path.join(__dirname, "gitdeck.omp.json"),
      GITDECK_PROMPT_FOLDER: promptColor(palette.folder),
      GITDECK_PROMPT_BRANCH: promptColor(palette.branch),
      GITDECK_PROMPT_UPSTREAM: promptColor(palette.upstream),
      GITDECK_PROMPT_SYMBOL: promptColor(palette.symbol),
    };
    const promptScript = [
      "if ($PSVersionTable.PSVersion.Major -ge 7) {",
      "  try {",
      "    Import-Module PSReadLine -ErrorAction Stop",
      "    Set-PSReadLineOption -PredictionSource History -ErrorAction Stop",
      "  } catch { Write-Warning $_.Exception.Message }",
      "}",
      "function global:prompt {",
      "  $lastCommandSucceeded = $?",
      "  $folderName = Split-Path (Get-Location).Path -Leaf",
      "  if (-not $folderName) { $folderName = (Get-Location).Path }",
      "  $localBranch = (& git branch --show-current 2>$null | Out-String).Trim()",
      "  if (-not $localBranch) { $localBranch = 'detached HEAD' }",
      "  $upstreamBranch = (& git rev-parse --abbrev-ref --symbolic-full-name '@{upstream}' 2>$null | Out-String).Trim()",
      "  $escape = [char]27",
      `  $reset = "$escape[0m"`,
      `  $folderColor = "$escape[${palette.folder}m"`,
      `  $branchColor = "$escape[${palette.branch}m"`,
      `  $upstreamColor = "$escape[${palette.upstream}m"`,
      `  $symbolColor = "$escape[${palette.symbol}m"`,
      `  $muted = "$escape[${activeTheme().muted}m"`,
      `  $danger = "$escape[${activeTheme().danger}m"`,
      `  $status = if ($lastCommandSucceeded) { "$symbolColor○" } else { "$danger×" }`,
      `  $tracking = if ($upstreamBranch) { " $upstreamColor→ $upstreamBranch" } else { '' }`,
      `  return "$status $folderColor$folderName $muted git:($branchColor$localBranch$muted)$tracking $symbolColor❯$reset "`,
      "}",
      "function global:gll {",
      "  $listing = Get-Command eza -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1",
      "  if ($listing) {",
      "    $icons = if ($env:GITDECK_NERD_FONT -eq '1') { 'auto' } else { 'never' }",
      "    & $listing.Source --long --git \"--icons=$icons\" @args",
      "  } else { Get-ChildItem @args }",
      "}",
      "try {",
      "  $posh = Get-Command oh-my-posh -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1",
      "  if ($posh -and (Test-Path -LiteralPath $env:GITDECK_PROMPT_THEME -PathType Leaf)) {",
      "    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
      "    $init = & $posh.Source init pwsh --config $env:GITDECK_PROMPT_THEME 2>$null",
      "    if ($LASTEXITCODE -eq 0 -and $init) { Invoke-Expression ($init -join \"`n\") }",
      "  }",
      "} catch { }",
    ].join("\n");
    args = ["-NoLogo", "-NoExit", "-EncodedCommand", Buffer.from(promptScript, "utf16le").toString("base64")];
  } else {
    shell = process.env.SHELL || "bash";
  }
  const stopStatusBar = startProjectStatusBar();
  try {
    const child = spawn(shell, args, { cwd: repo.path, env, stdio: "inherit", windowsHide: false });
    await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", resolve);
    });
  } finally {
    stopStatusBar();
    process.stdin.pause();
  }
}

async function repoMenu(repo, repos) {
  while (true) {
    const actions = [
      { label: "View status", paint: cyan, hint: "Changes and current branch", key: "s" },
      { label: "Pull updates", paint: cyan, hint: "git pull", key: "l" },
      { label: "Push changes", paint: green, hint: "git push", key: "u" },
      { label: "Rename project", paint: accent, hint: "Change its display name", key: "n" },
      { label: "Update project path", paint: accent, hint: "Relink a moved repository", key: "p" },
      { label: "Remove from list", paint: yellow, hint: "Repository files are kept", key: "r" },
      { label: "Back", key: "b" },
    ];
    const choice = await choose(`Edit repository / ${repoName(repo)}`, `${repo.path}  ·  ${branchLabel(repo.path)}`, actions);
    if (choice < 0 || choice === actions.length - 1) return;
    if (choice === 0) await showStatus(repo);
    if (choice === 1 || choice === 2) {
      const operation = choice === 1 ? "pull" : "push";
      frame(`${operation === "pull" ? "Pull updates" : "Push changes"}`, repoName(repo));
      const result = spawnSync("git", [operation], { cwd: repo.path, encoding: "utf8", stdio: "inherit", windowsHide: true });
      process.stdout.write(`\n  ${result.status === 0 ? green("Operation complete.") : red("Operation failed.")}\n`);
      await waitKey();
    }
    if (choice === 3) await renameRepo(repo, repos);
    if (choice === 4) await updateRepoPath(repo, repos);
    if (choice === 5) {
      const ok = await prompt("Type yes to remove this project from the list");
      if (ok.toLowerCase() === "yes") {
        saveRepos(repos.filter((r) => r !== repo));
        repos.splice(repos.indexOf(repo), 1);
        return;
      }
    }
  }
}

async function main() {
  const repos = readRepos();
  while (true) {
    const projectItems = repos.map((repo) => ({
      label: repoName(repo),
      hint: projectHint(repo),
    }));
    const items = [
      ...projectItems,
      { label: "+ Add repository", paint: green, hint: "Choose a local folder", key: "a" },
      { label: "Settings", hint: `Change the app color theme · ${activeTheme().name}`, key: "s" },
      { label: "Quit", key: "q" },
    ];
    const choice = await choose("Your repositories", repos.length ? "Select a project to get started" : "Add your first local Git repository", items, 0, true);
    if (typeof choice === "object" && choice.folder) {
      try {
        if (!fs.statSync(choice.folder).isDirectory()) throw new Error("Folder unavailable");
        const opener = isWin ? "powershell.exe" : process.platform === "darwin" ? "open" : "xdg-open";
        const args = isWin
          ? [
            "-NoProfile", "-NonInteractive", "-Command",
            `Start-Process -FilePath explorer.exe -ArgumentList ('/n,"{0}"' -f $env:GITDECK_OPEN_FOLDER) -ErrorAction Stop`,
          ]
          : [choice.folder];
        const result = spawnSync(opener, args, {
          encoding: "utf8",
          env: { ...process.env, GITDECK_OPEN_FOLDER: choice.folder },
          windowsHide: true,
        });
        if (result.error || result.status !== 0) {
          throw result.error || new Error((result.stderr || "").trim() || "The file manager could not open the folder.");
        }
      } catch (error) {
        frame("Could not open folder", choice.folder);
        process.stdout.write(`  ${red(error.message)}\n`);
        await waitKey();
      }
      continue;
    }
    if (typeof choice === "object") {
      await repoMenu(repos[choice.edit], repos);
      continue;
    }
    if (choice < 0 || choice === items.length - 1) { clear(); return; }
    if (choice === projectItems.length) await addRepo(repos);
    else if (choice === projectItems.length + 1) await settingsMenu();
    else if (repos[choice]) {
      const repo = repos[choice];
      if (repositoryRoot(repo.path) || await updateRepoPath(repo, repos, true)) {
        await openShell(repo);
      }
    }
  }
}

main().catch((error) => {
  if (process.stdin.isTTY) { try { process.stdin.setRawMode(false); } catch {} }
  console.error(`\nGitDeck: ${error.message}`);
  process.exitCode = 1;
});
