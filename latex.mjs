import { escapeLatexText, parseFormula } from "./formula.mjs";

import { splitFrontMatter, forOutput, documentIndex, titleProfile } from "./model.mjs";

const line = value => escapeLatexText(String(value ?? "").trim().replace(/\s+/gu, " "));

const preamble = String.raw`% Сборка: latexmk -pdf report.tex (требуется пакет bmstu из CTAN).
\documentclass{bmstu}
\usepackage{longtable}
\newsavebox{\ListWideCaption}

% Общая шапка для всех видов документов, в том числе старых версий класса.
\renewcommand{\titlepageheader}[2]{%
  \begin{minipage}{0.14\linewidth}
    \includegraphics[width=0.93\linewidth]{bmstu-logo}
  \end{minipage}\hfill
  \begin{minipage}{0.84\linewidth}
    \centering\singlespacing\small
    Министерство науки и высшего образования Российской Федерации\par
    Федеральное государственное автономное образовательное учреждение высшего образования\par
    <<Московский государственный технический университет имени Н.~Э.~Баумана
    (национальный исследовательский университет)>>\par
    (МГТУ им. Н.~Э.~Баумана)
  \end{minipage}\par
  \vspace{4mm}\hrule height 0.8mm\vspace{1mm}\hrule\vspace{4mm}
  {\small\raggedright
    ФАКУЛЬТЕТ \longunderline{<<#1>>}\par\vspace{3mm}
    КАФЕДРА \longunderline{<<#2>>}\par}
}

% В «Листе» номера объектов сквозные, независимо от раздела.
\counterwithout{figure}{chapter}
\counterwithout{table}{chapter}
\counterwithout{equation}{chapter}
\setcounter{tocdepth}{2}

% Первый раздел может начинаться сразу после заголовка группы.
\newcommand{\ListChapterAfterHeading}[1]{%
  \let\ListSavedClearPage\clearpage
  \let\clearpage\relax
  \chapter{#1}%
  \let\clearpage\ListSavedClearPage
}
\makeatletter
\newcommand*\l@rootsection{\@dottedtocline{0}{0em}{0em}}
\newcommand*\toclevel@rootsection{0}
\makeatother

\DeclareUnicodeCharacter{00B5}{\ensuremath{\mu}}
\DeclareUnicodeCharacter{00B1}{\ensuremath{\pm}}
\DeclareUnicodeCharacter{03A9}{\ensuremath{\Omega}}
\DeclareUnicodeCharacter{03BC}{\ensuremath{\mu}}
\DeclareUnicodeCharacter{2212}{\ensuremath{-}}
\DeclareUnicodeCharacter{2248}{\ensuremath{\approx}}
\DeclareUnicodeCharacter{2264}{\ensuremath{\le}}
\DeclareUnicodeCharacter{2265}{\ensuremath{\ge}}
`;

function titlePage(doc) {
  const { meta } = doc;
  const profile = titleProfile(doc);
  const title = line(meta.title) || "Без названия";
  const faculty = line(meta.faculty);
  const department = line(meta.department);
  const student = `{${line(meta.author) || "~"}}/{${line(meta.group) || "~"}}`;
  const supervisor = line(meta.supervisor) || "~";
  const consultant = line(meta.consultant);
  const date = [line(meta.city) || "Москва", line(meta.year) || String.raw`\the\year`].join(" ");

  if (profile.kind === "manual") {
    return String.raw`\begin{titlepage}
\centering
\titlepageheader{${faculty}}{${department}}
\vfill
{\LARGE\bfseries ${line(profile.heading.toUpperCase())}\par}
\vspace{5mm}
{\Large <<${title}>>\par}
${meta.course ? String.raw`по дисциплине <<${line(meta.course)}>>\par` : ""}
${meta.group ? String.raw`Для ${line(meta.group)}\par` : ""}
\vfill
${profile.authors.length ? String.raw`${profile.authorLabel}\par ${profile.authors.map(line).join("\\par ")}\par` : ""}
\vfill
${date} г.
\end{titlepage}
\setcounter{page}{2}`;
  }

  let macro;
  let fields;
  if (profile.kind === "report") {
    macro = "makereporttitle";
    fields = [faculty, department, line(profile.subtitle.slice(3)), line(meta.course),
      title, line(meta.variant), student, supervisor];
  } else {
    macro = {
      coursework: "makecourseworktitle",
      research: "makeresearchtitle",
      thesis: "makethesistitle",
    }[profile.kind];
    fields = [faculty, department, title, student, supervisor, consultant];
    if (profile.kind === "thesis") fields.push(line(meta.reviewer));
  }

  const command = "\\" + macro;
  return String.raw`\newcommand{\ListTitleDate}{${date} г.}
\patchcmd{${command}}{{\the\year} г.}{\ListTitleDate}{}{}
${command}
  ${fields.map(field => "{" + field + "}").join("\n  ")}`;
}

function figureSource(block, assets) {
  if (!block.src) return "";
  const asset = /^data:(image\/png|image\/jpeg|application\/pdf);base64,([A-Za-z\d+/=]+)$/u.exec(block.src);
  if (!asset) {
    throw new Error("Для экспорта LaTeX сохраните рисунок в формате PNG или JPEG.");
  }

  const extension = { "image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf" }[asset[1]];
  const name = `images/figure-${assets.length + 1}.${extension}`;
  assets.push({ name, data: Uint8Array.from(atob(asset[2]), char => char.charCodeAt(0)) });

  if (block.a3) {
    // Change the physical width only for this shipout. Measure the caption before scaling.
    return String.raw`\clearpage
\newgeometry{left=10mm,right=10mm,top=10mm,bottom=10mm,noheadfoot}
\begingroup
\pdfpagewidth=420mm
\pdfpageheight=297mm
\thispagestyle{empty}
\noindent\makebox[\linewidth][l]{%
\begin{minipage}{400mm}
\centering
\refstepcounter{figure}%
\setbox\ListWideCaption=\vbox{\hsize=400mm\centering Рисунок~\thefigure${line(block.caption) ? ' --- ' + line(block.caption) : ''}\par}%
\dimen0=\dimexpr 264mm-\ht\ListWideCaption-\dp\ListWideCaption\relax
\edef\ListImageHeight{\the\dimen0}%
\vbox to 267mm{\vfil
\hbox to 400mm{\hfil\includegraphics[width=400mm,height=\ListImageHeight,keepaspectratio]{${name}}\hfil}%
\vfil\vskip 3mm\box\ListWideCaption}%
\nointerlineskip
\vbox to 8mm{\vfil\hbox to 400mm{\hfil\small\thepage\hfil}}%
\end{minipage}}\par
\clearpage
\endgroup
\restoregeometry`;
  }

  return String.raw`\begin{figure}[H]
\centering
\includegraphics[width=.95\linewidth,height=.45\textheight,keepaspectratio]{${name}}
\caption{${line(block.caption)}}
\end{figure}`;
}

function formulaSource(block) {
  if (!block.expression?.trim()) return "";

  let math;
  try {
    math = parseFormula(block.expression, block.mode);
  } catch (error) {
    throw new Error(`Исправьте формулу «${block.expression}» перед экспортом. ${error.message}`, { cause: error });
  }

  const descriptions = block.explain
    ? (block.variables ?? []).filter(variable => variable.symbol?.trim())
    : [];
  const variables = descriptions.map(variable => {
    const symbol = line(variable.symbol);
    let variableMath = String.raw`\text{${symbol}}`;
    try {
      variableMath = parseFormula(variable.symbol, block.mode);
    } catch {
      // A manually added variable description can contain an ordinary text label.
    }
    return String.raw`\noindent \(${variableMath}\) --- ${line(variable.description)}\par`;
  });

  return String.raw`\begin{equation}
${math}
\end{equation}${variables.length ? "\n\\noindent где\\par\n" + variables.join("\n") : ""}`;
}

function tableSource(block) {
  const rows = block.rows ?? [];
  const columns = rows[0]?.length ?? 0;
  if (!columns) return "";

  const width = String.raw`\dimexpr(\linewidth-${2 * columns}\tabcolsep-${columns + 1}\arrayrulewidth)/${columns}\relax`;
  const spec = "|" + String.raw`>{\raggedright\arraybackslash}p{${width}}|`.repeat(columns);
  const row = cells => Array.from({ length: columns }, (_, index) => line(cells[index]))
    .join(" & ") + String.raw` \\ \hline`;
  const header = row(rows[0]);
  const body = rows.slice(1).map(row).join("\n");

  return String.raw`\begingroup
\small
\begin{longtable}{${spec}}
\caption{${line(block.caption)}}\\
\hline
${header}
\endfirsthead
\multicolumn{${columns}}{@{}l@{}}{Продолжение таблицы \thetable}\\
\hline
${header}
\endhead
${body}
\end{longtable}
\endgroup`;
}

function textSource(block) {
  return (block.text ?? "").split(/\r?\n/u).map(line).filter(Boolean).join("\n\n");
}

function codeSource(block) {
  if (!block.text.trim()) return "";
  const lines = block.text.replace(/\t/g, "    ").split(/\r\n?|\n/u).map(row => {
    const parts = row.match(/ +|[^ ]+/gu) ?? [];
    return parts.map(part => part.startsWith(" ")
      ? String.raw`\hspace*{${part.length * 0.525}em}\allowbreak{}`
      : Array.from(part, escapeLatexText).join(String.raw`\allowbreak{}`)).join("");
  });
  return String.raw`\par\begingroup
\small\ttfamily\raggedright
\setlength{\parindent}{0pt}
${lines.map(row => String.raw`\noindent\strut ${row}\par`).join("\n")}
\endgroup`;
}

export function buildLatex(doc) {
  doc=forOutput(doc);
  const assets = [];
  const pieces = [];
  const { labels } = documentIndex(doc);
  let followsStructuralHeading = false;

  function appendBlocks(blocks, frontMatter = false) {
    for (const block of blocks) {
      if (block.type === "section") {
        const name = line(block.title) || "Раздел";
        if (frontMatter) {
          pieces.push(String.raw`\chapter*{\MakeUppercase{${name}}}`);
        } else if (block.level === 1) {
          pieces.push(String.raw`\chapter*{\MakeUppercase{${name}}}
\phantomsection
\addcontentsline{toc}{rootsection}{${name}}`);
        } else {
          const chapter = followsStructuralHeading ? "ListChapterAfterHeading" : "chapter";
          const command = [chapter, "section", "subsection"][block.level - 2];
          if (command) pieces.push(`\\${command}{${name}}`);
        }
        followsStructuralHeading = block.level === 1;
        appendBlocks(block.blocks ?? [], frontMatter);
        continue;
      }

      let body;
      if (block.type === "text") body = textSource(block);
      if (block.type === "code") body = codeSource(block);
      if (block.type === "figure") body = figureSource(block, assets);
      if (block.type === "formula") body = formulaSource(block);
      if (block.type === "table") body = tableSource(block);
      if (body) {
        const counter = { figure: "figure", formula: "equation", table: "table" }[block.type];
        if (counter) pieces.push(String.raw`\setcounter{${counter}}{${Number(labels.get(block.id)) - 1}}`);
        pieces.push(body);
        followsStructuralHeading = false;
      }
    }
  }

  const {front, body} = splitFrontMatter(doc.blocks);
  appendBlocks(front, true);
  pieces.push(String.raw`\maketableofcontents
\clearpage`);
  followsStructuralHeading = false;
  appendBlocks(body);
  const source = [
    preamble,
    String.raw`\begin{document}`,
    titlePage(doc),
    ...pieces,
    String.raw`\end{document}`,
    "",
  ].join("\n\n");

  return { source, assets };
}

const crc32Table = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  }
  return value;
});

function crc32(data) {
  let checksum = 0xffffffff;
  for (const byte of data) {
    checksum = (checksum >>> 8) ^ crc32Table[(checksum ^ byte) & 0xff];
  }
  return (checksum ^ 0xffffffff) >>> 0;
}

export function buildLatexArchive(doc) {
  const { source, assets } = buildLatex(doc);
  const encoder = new TextEncoder();
  const instructions = [
    "Требуется LaTeX-пакет bmstu (версия 2.0.0): https://ctan.org/pkg/bmstu",
    "Исходный класс и примеры: https://github.com/Orianti/bmstu-latex-class",
    "Установите класс в свой дистрибутив TeX или загрузите проект в Overleaf с pdfLaTeX.",
    "Сборка локально: latexmk -pdf report.tex",
    "",
  ].join("\n");
  const files = [
    { name: "report.tex", data: encoder.encode(source) },
    { name: "README.txt", data: encoder.encode(instructions) },
    ...assets,
  ];
  return zipFiles(files);
}

export function zipFiles(entries) {
  const encoder = new TextEncoder();
  const files = entries.map(file => ({
    name: encoder.encode(file.name),
    data: file.data,
    checksum: crc32(file.data),
  }));
  const recordsLength = files.reduce((total, file) => total + 30 + file.name.length + file.data.length, 0);
  const directoryLength = files.reduce((total, file) => total + 46 + file.name.length, 0);
  const archive = new Uint8Array(recordsLength + directoryLength + 22);
  const view = new DataView(archive.buffer);
  const word = (offset, value) => view.setUint16(offset, value, true);
  const dword = (offset, value) => view.setUint32(offset, value, true);

  function writeFileFields(offset, file) {
    word(offset, 20); // ZIP 2.0
    word(offset + 2, 0x0800); // UTF-8 filenames
    word(offset + 8, 0x0021); // DOS date 1980-01-01
    dword(offset + 10, file.checksum);
    dword(offset + 14, file.data.length);
    dword(offset + 18, file.data.length);
    word(offset + 22, file.name.length);
  }

  let record = 0;
  let directory = recordsLength;
  for (const file of files) {
    dword(record, 0x04034b50);
    writeFileFields(record + 4, file);
    archive.set(file.name, record + 30);
    archive.set(file.data, record + 30 + file.name.length);

    dword(directory, 0x02014b50);
    word(directory + 4, 20);
    writeFileFields(directory + 6, file);
    dword(directory + 42, record);
    archive.set(file.name, directory + 46);

    record += 30 + file.name.length + file.data.length;
    directory += 46 + file.name.length;
  }

  dword(directory, 0x06054b50);
  word(directory + 8, files.length);
  word(directory + 10, files.length);
  dword(directory + 12, directoryLength);
  dword(directory + 16, recordsLength);
  return archive;
}
