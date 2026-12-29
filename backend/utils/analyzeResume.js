import crypto from "crypto";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_ROOT = path.resolve(__dirname, "../uploads");
const MAX_INFLATED_STREAM_BYTES = 2 * 1024 * 1024;
const MAX_REMOTE_RESUME_BYTES = 10 * 1024 * 1024;

function isRemoteHttpUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch (_) {
    return false;
  }
}

function resolveResumeFilePath(resumeUrl) {
  if (!resumeUrl) return null;
  const cleanRel = String(resumeUrl).replace(/^\/+/, "");
  const relativeUnderUploads = cleanRel.replace(/^uploads\/+/i, "");
  const candidate = path.resolve(UPLOADS_ROOT, relativeUnderUploads);

  if (!candidate.startsWith(UPLOADS_ROOT + path.sep)) {
    return null;
  }
  return fs.existsSync(candidate) ? candidate : null;
}

async function fetchRemoteResumeBuffer(resumeUrl) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(resumeUrl, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_REMOTE_RESUME_BYTES) {
      throw new Error("Remote resume exceeds size limit");
    }
    return Buffer.from(arrayBuffer);
  } finally {
    clearTimeout(timeout);
  }
}

function inferExtension(resumeUrl, localPath) {
  if (localPath) return path.extname(localPath).toLowerCase();
  try {
    const pathname = new URL(resumeUrl).pathname;
    const ext = path.extname(pathname).toLowerCase();
    if (ext) return ext;
  } catch (_) {}
  return ".pdf";
}

function extractCompressedAndRawUris(buffer) {
  if (!Buffer.isBuffer(buffer)) return [];
  const uris = new Set();

  const addMatches = (str) => {
    const parenRegex = /\/URI\s*\(([^)]+)\)/gi;
    let m;
    while ((m = parenRegex.exec(str)) !== null) {
      const cleaned = m[1]
        .replace(/\\\r?\n/g, "")
        .replace(/\\([()\\])/g, "$1")
        .trim();
      if (cleaned) uris.add(cleaned);
    }

    const hexRegex = /\/URI\s*<([0-9a-fA-F\s]+)>/g;
    while ((m = hexRegex.exec(str)) !== null) {
      const hex = m[1].replace(/\s+/g, "");
      if (hex.length % 2 === 0) {
        const decoded = Buffer.from(hex, "hex").toString("utf8").trim();
        if (decoded) uris.add(decoded);
      }
    }

    const urlRegex = /https?:\/\/[^\s)<>\]"']+/gi;
    while ((m = urlRegex.exec(str)) !== null) {
      uris.add(m[0].replace(/\\([()\\])/g, "$1"));
    }
  };

  const raw = buffer.toString("latin1");
  addMatches(raw);

  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  let streamCount = 0;
  while ((match = streamRegex.exec(raw)) !== null && streamCount < 150) {
    streamCount += 1;
    try {
      const inflated = zlib.inflateSync(Buffer.from(match[1], "latin1"), {
        maxOutputLength: MAX_INFLATED_STREAM_BYTES,
      });
      addMatches(inflated.toString("latin1"));
    } catch (_) {}
  }

  return Array.from(uris);
}

async function extractPdfText(buffer) {
  const pdfModule = require("pdf-parse");

  if (typeof pdfModule === "function") {
    const parsed = await pdfModule(buffer);
    return parsed?.text || "";
  }

  if (pdfModule?.PDFParse) {
    const parser = new pdfModule.PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return result?.text || "";
    } finally {
      if (typeof parser.destroy === "function") {
        await parser.destroy();
      }
    }
  }

  return "";
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasSkillMatch(corpus, skill) {
  const normalized = String(skill).trim().toLowerCase();
  if (!normalized) return false;

  const aliases = {
    html: ["html", "html5"],
    html5: ["html5", "html"],
    css: ["css", "css3"],
    css3: ["css3", "css"],
    js: ["js", "javascript"],
    javascript: ["javascript", "js"],
    ts: ["ts", "typescript"],
    typescript: ["typescript", "ts"],
    node: ["node", "node.js", "nodejs"],
    "node.js": ["node.js", "nodejs", "node"],
    nodejs: ["nodejs", "node.js", "node"],
    react: ["react", "react.js", "reactjs"],
    "react.js": ["react.js", "reactjs", "react"],
    next: ["next", "next.js", "nextjs"],
    "next.js": ["next.js", "nextjs", "next"],
    express: ["express", "expressjs", "express.js"],
    mongodb: ["mongodb", "mongo"],
    postgres: ["postgres", "postgresql"],
    postgresql: ["postgresql", "postgres"],
  };

  const candidates = aliases[normalized] || [normalized];
  return candidates.some((term) => {
    const pattern = new RegExp(
      `(^|[^a-z0-9+#.])${escapeRegex(term)}(?=$|[^a-z0-9+#.])`,
      "i"
    );
    return pattern.test(corpus);
  });
}

function computeResumeHash(buffer, job) {
  const hash = crypto.createHash("sha256");
  hash.update(buffer);
  hash.update(
    JSON.stringify({
      title: job?.title || "",
      description: job?.description || "",
      requiredSkills: Array.isArray(job?.requiredSkills) ? job.requiredSkills : [],
    })
  );
  return hash.digest("hex");
}

function extractCandidateJsonText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const rawText = parts
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("\n")
    .trim();

  if (!rawText) return "";

  const fenced = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const firstBrace = fenced.indexOf("{");
  const lastBrace = fenced.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return fenced.slice(firstBrace, lastBrace + 1);
  }

  return fenced;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function analyzeWithGemini({ resumeText, links, job, deterministic }) {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    console.warn("[analyzeWithGemini] GEMINI_API_KEY is missing; using deterministic mode.");
    return null;
  }
  if (!resumeText.trim()) {
    console.warn("[analyzeWithGemini] resumeText is empty; using deterministic mode.");
    return null;
  }

  const primaryModel = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  const fallbackModel = (process.env.GEMINI_FALLBACK_MODEL || "").trim();
  const models =
    fallbackModel && fallbackModel !== primaryModel
      ? [primaryModel, fallbackModel]
      : [primaryModel];

  const prompt = [
    "You are a technical hiring assistant reviewing a candidate resume against a job.",
    "Be grounded strictly in the provided resume text and links. Never invent skills, metrics, or experience.",
    "Return ONLY valid JSON matching the schema with no markdown fences.",
    `Job Title: ${job?.title || "N/A"}`,
    `Required Skills: ${(job?.requiredSkills || []).join(", ") || "N/A"}`,
    `Job Description: ${(job?.description || "").slice(0, 2000)}`,
    `Deterministic Matched Skills: ${deterministic.matchedSkills.join(", ") || "None"}`,
    `Deterministic Missing Skills: ${deterministic.missingSkills.join(", ") || "None"}`,
    `Extracted Links: ${links.slice(0, 15).join(", ") || "None"}`,
    `Resume Text:\n${resumeText.slice(0, 8000)}`,
  ].join("\n\n");

  const payload = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          aiFitScore: { type: "INTEGER" },
          summary: { type: "STRING" },
          strengths: { type: "ARRAY", items: { type: "STRING" } },
          gaps: { type: "ARRAY", items: { type: "STRING" } },
          interviewFocus: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["aiFitScore", "summary", "strengths", "gaps", "interviewFocus"],
      },
    },
  });

  const maxAttemptsPerModel = 3;

  for (const model of models) {
    for (let attempt = 1; attempt <= maxAttemptsPerModel; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);

      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: payload,
          }
        );

        if (!response.ok) {
          const errBody = await response.text();
          console.error(
            `[analyzeWithGemini] HTTP error (${model}, attempt ${attempt}/${maxAttemptsPerModel}):`,
            response.status,
            errBody.slice(0, 500)
          );

          if (
            (response.status === 429 || response.status === 503) &&
            attempt < maxAttemptsPerModel
          ) {
            const delayMs = 1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 400);
            await sleep(delayMs);
            continue;
          }
          break;
        }

        const data = await response.json();
        console.info(`[analyzeWithGemini] succeeded with ${model}`);

        const jsonText = extractCandidateJsonText(data);
        if (!jsonText) {
          console.error(
            "[analyzeWithGemini] Missing candidate text:",
            JSON.stringify(data).slice(0, 500)
          );
          return null;
        }

        let parsed;
        try {
          parsed = JSON.parse(jsonText);
        } catch (parseErr) {
          console.error(
            "[analyzeWithGemini] JSON parse failed:",
            parseErr?.message || parseErr,
            "| raw:",
            jsonText.slice(0, 500)
          );
          return null;
        }

        const clampScore = (val) =>
          typeof val === "number" && Number.isFinite(val)
            ? Math.max(0, Math.min(100, Math.round(val)))
            : null;

        const toStringArray = (val) =>
          Array.isArray(val)
            ? val.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 5)
            : [];

        return {
          aiFitScore: clampScore(parsed.aiFitScore),
          summary: String(parsed.summary || "").trim(),
          strengths: toStringArray(parsed.strengths),
          gaps: toStringArray(parsed.gaps),
          interviewFocus: toStringArray(parsed.interviewFocus),
        };
      } catch (err) {
        console.error(
          `[analyzeWithGemini] Request/parse failed (${model}, attempt ${attempt}/${maxAttemptsPerModel}):`,
          err?.name,
          err?.message || err
        );
        if (attempt < maxAttemptsPerModel) {
          await sleep(1000 * 2 ** (attempt - 1));
          continue;
        }
        break;
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  return null;
}

export async function analyzeResumeAgainstJob(resumeUrl, job, options = {}) {
  const requiredSkills = Array.isArray(job?.requiredSkills)
    ? job.requiredSkills
    : [];

  let buffer = null;
  let ext = ".pdf";

  if (isRemoteHttpUrl(resumeUrl)) {
    try {
      buffer = await fetchRemoteResumeBuffer(resumeUrl);
      ext = inferExtension(resumeUrl, null);
    } catch (err) {
      return {
        mode: "deterministic",
        resumeHash: "",
        matchScore: 0,
        matchedSkills: [],
        missingSkills: requiredSkills,
        sections: [],
        hasGithub: false,
        hasLinkedin: false,
        extractedLinksCount: 0,
        summary: "",
        strengths: [],
        gaps: [],
        interviewFocus: [],
        note: `Could not fetch remote resume (${err?.message || "network error"}).`,
        analyzedAt: new Date(),
      };
    }
  } else {
    const filePath = resolveResumeFilePath(resumeUrl);
    if (!filePath) {
      return {
        mode: "deterministic",
        resumeHash: "",
        matchScore: 0,
        matchedSkills: [],
        missingSkills: requiredSkills,
        sections: [],
        hasGithub: false,
        hasLinkedin: false,
        extractedLinksCount: 0,
        summary: "",
        strengths: [],
        gaps: [],
        interviewFocus: [],
        note: "Resume file not found on server.",
        analyzedAt: new Date(),
      };
    }
    buffer = await fs.promises.readFile(filePath);
    ext = inferExtension(resumeUrl, filePath);
  }

  const resumeHash = computeResumeHash(buffer, job);

  const prev = options?.previousAnalysis;
  if (
    !options?.force &&
    prev &&
    prev.resumeHash === resumeHash &&
    prev.matchScore !== null &&
    (prev.mode === "hybrid" || prev.mode === "deterministic")
  ) {
    return {
      ...prev,
      resumeHash,
      analyzedAt: prev.analyzedAt || new Date(),
    };
  }

  let resumeText = "";
  let annotationUrls = [];

  if (ext === ".pdf") {
    resumeText = await extractPdfText(buffer);
    annotationUrls = extractCompressedAndRawUris(buffer);
  } else if (ext === ".txt" || ext === ".md") {
    resumeText = buffer.toString("utf8");
  } else {
    resumeText = "";
  }

  const linkCorpus = [resumeText, ...annotationUrls].join("\n");
  const corpus = `${resumeText}\n${annotationUrls.join(" ")}`;

  const matchedSkills = [];
  const missingSkills = [];

  for (const skill of requiredSkills) {
    const normalized = String(skill).trim();
    if (!normalized) continue;
    if (hasSkillMatch(corpus, normalized)) {
      matchedSkills.push(normalized);
    } else {
      missingSkills.push(normalized);
    }
  }

  const hasGithub = /github\.com\/[a-z0-9._-]+/i.test(linkCorpus);
  const hasLinkedin = /linkedin\.com\/(in|company)\/[a-z0-9._-]+/i.test(
    linkCorpus
  );

  const detectedSections = ["education", "skills", "projects", "experience"].filter(
    (sec) => new RegExp(`\\b${sec}\\b`, "i").test(resumeText)
  );

  const skillRatio =
    requiredSkills.length > 0 ? matchedSkills.length / requiredSkills.length : 0;
  const baseScore =
    requiredSkills.length > 0 ? Math.round(skillRatio * 80) : 50;
  const linkBonus =
    matchedSkills.length > 0
      ? (hasGithub ? 10 : 0) + (hasLinkedin ? 10 : 0)
      : 0;
  const deterministicScore = Math.min(100, baseScore + linkBonus);

  const deterministic = {
    matchedSkills,
    missingSkills,
    hasGithub,
    hasLinkedin,
  };

  const ai = await analyzeWithGemini({
    resumeText,
    links: annotationUrls,
    job,
    deterministic,
  });

  const notes = [];
  if (!resumeText.trim()) {
    notes.push("Could not extract readable text (may be scanned or DOC/DOCX)");
  }
  if (!hasGithub && !hasLinkedin) {
    notes.push("No GitHub/LinkedIn link");
  } else if (!hasGithub) {
    notes.push("No GitHub link");
  } else if (!hasLinkedin) {
    notes.push("No LinkedIn link");
  }

  const finalScore =
    ai?.aiFitScore !== null && ai?.aiFitScore !== undefined
      ? Math.round(deterministicScore * 0.4 + ai.aiFitScore * 0.6)
      : deterministicScore;

  return {
    mode: ai ? "hybrid" : "deterministic",
    resumeHash,
    matchScore: finalScore,
    matchedSkills,
    missingSkills,
    sections: detectedSections,
    hasGithub,
    hasLinkedin,
    extractedLinksCount: annotationUrls.length,
    summary: ai?.summary || "",
    strengths: ai?.strengths || [],
    gaps: ai?.gaps || [],
    interviewFocus: ai?.interviewFocus || [],
    note: notes.join(" • "),
    analyzedAt: new Date(),
  };
}