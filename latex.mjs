import { escapeLatexText, parseFormula } from "./formula.mjs";

const workTypes = {
  lab: "Лабораторная работа",
  hw: "Домашнее задание",
  nir: "Отчёт о научно-исследовательской работе",
  rpz: "Расчётно-пояснительная записка",
};

const line = value => escapeLatexText(String(value ?? "").trim().replace(/\s+/gu, " "));

const preamble = String.raw`% Сборка с содержанием: latexmk -xelatex report.tex
\documentclass[a4paper,14pt]{extarticle}
\usepackage[left=30mm,right=15mm,top=20mm,bottom=20mm]{geometry}
\usepackage{fontspec}
\IfFontExistsTF{Times New Roman}
  {\setmainfont{Times New Roman}}
  {\IfFontExistsTF{Liberation Serif}{\setmainfont{Liberation Serif}}{\setmainfont{Libertinus Serif}}}
\usepackage[english]{babel}
\babelprovide[import,main]{russian}
\addto\captionsrussian{%
  \renewcommand{\contentsname}{СОДЕРЖАНИЕ}%
  \renewcommand{\figurename}{Рисунок}%
  \renewcommand{\tablename}{Таблица}%
}
\usepackage{amsmath,amssymb}
\usepackage{indentfirst,setspace}
\usepackage{graphicx,float,array,longtable}
\usepackage{caption}
\usepackage{titlesec}
\usepackage[unicode,hidelinks]{hyperref}
\setlength{\parindent}{1.25cm}
\setlength{\parskip}{0pt}
\setlength{\emergencystretch}{3em}
\setcounter{tocdepth}{3}
\setcounter{secnumdepth}{3}
\onehalfspacing
\DeclareCaptionLabelSeparator{gostdash}{\space---\space}
\captionsetup{labelsep=gostdash,font=normalsize}
\captionsetup*[figure]{justification=centering,singlelinecheck=false}
\captionsetup*[table]{justification=raggedright,singlelinecheck=false,position=top}
\titleformat{\section}[block]{\normalfont\normalsize\bfseries}{\thesection}{.75em}{}
\titleformat{name=\section,numberless}[block]{\normalfont\normalsize\bfseries\centering}{}{0pt}{}
\titleformat{\subsection}[block]{\normalfont\normalsize\bfseries}{\thesubsection}{.75em}{}
\titleformat{\subsubsection}[block]{\normalfont\normalsize\bfseries}{\thesubsubsection}{.75em}{}
\makeatletter
\newcommand*\l@rootsection{\@dottedtocline{0}{0em}{0em}}
\newcommand*\toclevel@rootsection{0}
\renewcommand*\l@section{\@dottedtocline{1}{1em}{2.2em}}
\renewcommand*\l@subsection{\@dottedtocline{2}{2.6em}{3em}}
\renewcommand*\l@subsubsection{\@dottedtocline{3}{4.2em}{3.8em}}
\makeatother
`;

function titlePage(meta, template) {
  const number = ["lab", "hw"].includes(template) && line(meta.number);
  const title = line(meta.title) || "Без названия";
  const course = line(meta.course);
  const department = line(meta.department);
  const person = line(meta.author) || "\\rule{45mm}{.4pt}";
  const group = line(meta.group);
  const supervisor = line(meta.supervisor) || "\\rule{45mm}{.4pt}";
  const supervisorLabel = ["nir", "rpz"].includes(template) ? "Руководитель" : "Преподаватель";
  const city = line(meta.city) || "Москва";
  const year = line(meta.year);

  return String.raw`\begin{titlepage}
\thispagestyle{empty}
\centering
{\small
Министерство науки и высшего образования Российской Федерации\par
Московский государственный технический университет имени Н.~Э.~Баумана\par
(национальный исследовательский университет)\par
${department ? String.raw`\vspace{5mm}
Кафедра ${department}\par` : ""}
}
\vfill
{\bfseries ${workTypes[template] ?? workTypes.lab}${number ? ` №~${number}` : ""}\par}
\vspace{6mm}
${title}\par
${course ? `Дисциплина «${course}»\\par` : ""}
\vfill
\begin{flushright}
\begin{minipage}{.60\textwidth}
Студент \hfill ${person}\par
Группа \hfill ${group || "\\rule{45mm}{.4pt}"}\par
${supervisorLabel} \hfill ${supervisor}\par
\end{minipage}
\end{flushright}
\vfill
${city}${year ? ` ${year}` : ""}\par
\end{titlepage}
\setcounter{page}{2}
\tableofcontents
\clearpage`;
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

export function buildLatex(doc) {
  const assets = [];
  const pieces = [];
  const researchedWork = ["nir", "rpz"].includes(doc.template);
  let followsStructuralHeading = false;

  function appendBlocks(blocks) {
    for (const block of blocks) {
      if (block.type === "section") {
        const name = line(block.title) || "Раздел";
        if (block.level === 1) {
          if (researchedWork) pieces.push(String.raw`\clearpage`);
          pieces.push(String.raw`\section*{\MakeUppercase{${name}}}
\phantomsection
\addcontentsline{toc}{rootsection}{${name}}`);
        } else {
          const command = ["section", "subsection", "subsubsection"][block.level - 2];
          if (block.level === 2 && researchedWork && !followsStructuralHeading) {
            pieces.push(String.raw`\clearpage`);
          }
          if (command) pieces.push(`\\${command}{${name}}`);
        }
        followsStructuralHeading = block.level === 1;
        appendBlocks(block.blocks ?? []);
        continue;
      }

      let body;
      if (block.type === "text") body = textSource(block);
      if (block.type === "figure") body = figureSource(block, assets);
      if (block.type === "formula") body = formulaSource(block);
      if (block.type === "table") body = tableSource(block);
      if (body) {
        pieces.push(body);
        followsStructuralHeading = false;
      }
    }
  }

  appendBlocks(doc.blocks ?? []);
  const source = [
    preamble,
    String.raw`\begin{document}`,
    titlePage(doc.meta ?? {}, doc.template),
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
  const files = [{ name: "report.tex", data: encoder.encode(source) }, ...assets].map(file => ({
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
